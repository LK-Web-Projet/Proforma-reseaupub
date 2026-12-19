import { randomUUID } from "crypto";
import { CategorieDepense, OperationType, Prisma } from "@prisma/client";
import { safeCreatedById } from "@/lib/authz";
import { clotureEnCours, refusPeriodeClose } from "@/lib/cloturePeriode";

/** Refus métier d'une opération de caisse (solde insuffisant, période clôturée…) → 400, message tel quel. */
export class CaisseError extends Error {}

/**
 * Verrouille la caisse jusqu'à la fin de la transaction (SELECT … FOR UPDATE) et renvoie son solde.
 * Le solde de la caisse (CashRegister.balance) est LE point de départ de toute nouvelle écriture :
 * jamais celui d'une écriture du journal, qui dépend de l'ordre dans lequel on les lit. Sans verrou,
 * deux écritures simultanées partiraient du même solde et l'une effacerait l'autre. Sans effet hors
 * transaction ; ré-entrant. Pour plusieurs caisses, verrouiller par id croissant (évite les blocages).
 */
export async function lockCashRegister(tx: Prisma.TransactionClient, cashRegisterId: number) {
  const [caisse] = await tx.$queryRaw<{ id: number; name: string; balance: number }[]>`
    SELECT id, name, balance FROM "CashRegister" WHERE id = ${cashRegisterId} FOR UPDATE`;
  if (!caisse) throw new CaisseError("Caisse introuvable.");
  return caisse;
}

interface RecordCashMovementInput {
  cashRegisterId: number;
  type: typeof OperationType.RECETTE | typeof OperationType.DEPENSE;
  montant: number;
  libelle: string;
  date_operation: Date;
  isApportDeCaisse?: boolean;
  createdById?: string | null;
  /** Catégorie d'une sortie (ligne de budget payée, ou choisie à la saisie). */
  categorie?: CategorieDepense | null;
  /** Les deux côtés d'un transfert entre caisses partagent la même valeur. */
  transfertId?: string | null;
  /** Contre-écriture : écriture annulée, et pourquoi. */
  ecritureAnnuleeId?: number | null;
  motifAnnulation?: string | null;
}

/** Message d'une sortie non couverte par le solde. */
export function messageSoldeInsuffisant(nomCaisse: string | null | undefined, solde: number): string {
  return `Solde insuffisant dans la caisse "${nomCaisse ?? "?"}". Solde actuel: ${solde.toLocaleString("fr-FR")} FCFA.`;
}

/** Vrai pour un refus métier de la caisse : les routes répondent 400 avec le message. */
export function isErreurCaisse(error: unknown): error is CaisseError {
  return error instanceof CaisseError;
}

/**
 * Enregistre un mouvement de caisse (RECETTE ou DEPENSE) : seule fonction qui écrit au journal.
 * Verrouille la caisse, refuse une date dans une période clôturée et une sortie que le solde ne couvre
 * pas (quel que soit le chemin : saisie manuelle, CampTrack, budget, proforma, annulation), crée
 * l'écriture avec le nouveau solde et met à jour la caisse.
 * Doit être appelé à l'intérieur d'une transaction Prisma pour rester atomique.
 */
export async function recordCashMovement(
  tx: Prisma.TransactionClient,
  {
    cashRegisterId, type, montant, libelle, date_operation, isApportDeCaisse, createdById, categorie,
    transfertId, ecritureAnnuleeId, motifAnnulation,
  }: RecordCashMovementInput
) {
  if (!(montant > 0)) throw new CaisseError("Le montant doit être supérieur à 0.");
  if (Number.isNaN(date_operation.getTime())) throw new CaisseError("La date de l'opération n'est pas valide.");
  const caisse = await lockCashRegister(tx, cashRegisterId);
  const refusDate = refusPeriodeClose(date_operation, (await clotureEnCours(tx))?.dateVerrouillage);
  if (refusDate) throw new CaisseError(refusDate);
  if (type === OperationType.DEPENSE && montant > caisse.balance) {
    throw new CaisseError(messageSoldeInsuffisant(caisse.name, caisse.balance));
  }

  // Arrondi au centime : pas de résidu de calcul dans le solde.
  const solde = Math.round((caisse.balance + (type === OperationType.RECETTE ? montant : -montant)) * 100) / 100;

  const ecriture = await tx.cashJournal.create({
    data: {
      libelle,
      type,
      montant,
      date_operation,
      solde,
      cashRegisterId,
      isApportDeCaisse: type === OperationType.RECETTE ? (isApportDeCaisse || false) : false,
      categorie: type === OperationType.DEPENSE ? (categorie ?? null) : null,
      createdById: await safeCreatedById(tx, createdById),
      transfertId: transfertId ?? null,
      ecritureAnnuleeId: ecritureAnnuleeId ?? null,
      motifAnnulation: motifAnnulation ?? null,
    },
  });
  await tx.cashRegister.update({ where: { id: cashRegisterId }, data: { balance: solde } });
  return ecriture;
}

/**
 * Transfert entre deux caisses : une sortie et une entrée liées (même transfertId). Les deux caisses
 * sont verrouillées par id croissant. Renvoie l'écriture d'entrée.
 */
export async function transfererEntreCaisses(
  tx: Prisma.TransactionClient,
  t: { sourceId: number; destinationId: number; montant: number; libelle: string; date_operation: Date; createdById?: string | null }
) {
  if (!t.destinationId || t.sourceId === t.destinationId) throw new CaisseError("Choisissez une caisse d'arrivée différente de la caisse de départ.");
  for (const id of [t.sourceId, t.destinationId].sort((a, b) => a - b)) await lockCashRegister(tx, id);
  const commun = { montant: t.montant, date_operation: t.date_operation, createdById: t.createdById, transfertId: randomUUID() };
  await recordCashMovement(tx, {
    ...commun,
    cashRegisterId: t.sourceId,
    type: OperationType.DEPENSE,
    libelle: `Transfert vers caisse ID ${t.destinationId}: ${t.libelle}`,
  });
  return recordCashMovement(tx, {
    ...commun,
    cashRegisterId: t.destinationId,
    type: OperationType.RECETTE,
    libelle: `Transfert depuis caisse ID ${t.sourceId}: ${t.libelle}`,
    isApportDeCaisse: true,
  });
}

/**
 * Recalcule le solde de chaque écriture d'une caisse et celui de la caisse, dans l'ordre de SAISIE
 * (numéro d'écriture) : c'est l'ordre des soldes affichés, et une écriture antidatée ne décale donc
 * rien. En une seule requête, sous verrou : tout est recalculé, ou rien.
 */
export async function recalculerSoldesCaisse(tx: Prisma.TransactionClient, cashRegisterId: number) {
  const avant = await lockCashRegister(tx, cashRegisterId);
  const corrigees = await tx.$executeRaw`
    UPDATE "CashJournal" AS c
    SET "solde" = t.solde
    FROM (
      SELECT id, round(sum(CASE "type" WHEN 'RECETTE' THEN "montant" WHEN 'DEPENSE' THEN -"montant" ELSE 0 END)
        OVER (ORDER BY id)::numeric, 2)::double precision AS solde
      FROM "CashJournal" WHERE "cashRegisterId" = ${cashRegisterId}
    ) AS t
    WHERE c.id = t.id AND abs(c."solde" - t.solde) > 0.004`;
  const derniere = await tx.cashJournal.findFirst({ where: { cashRegisterId }, orderBy: { id: "desc" }, select: { solde: true } });
  const solde = derniere?.solde ?? 0;
  await tx.cashRegister.update({ where: { id: cashRegisterId }, data: { balance: solde } });
  return { id: cashRegisterId, nom: avant.name, soldeAvant: avant.balance, soldeApres: solde, ecrituresCorrigees: corrigees };
}
