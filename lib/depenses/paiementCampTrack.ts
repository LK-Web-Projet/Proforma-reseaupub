import { CategorieDepense, Prisma } from "@prisma/client";
import { z } from "zod";

/**
 * Protection contre le double paiement des paiements INDIVIDUELS de CampTrack
 * (POST /api/integration/cash-journal/depenses, `referencePaiement`). Les lots ont la leur
 * (LotPaiement.reference). À utiliser dans cet ordre, dans une même transaction : verrou, recherche
 * de la référence, puis seulement les contrôles, l'enregistrement et la mémorisation.
 * Une référence a une seule issue, définitive : payée, ou refusée (retenirRefusCampTrack). Sinon un
 * premier envoi retardé par le réseau pourrait être payé APRÈS le refus d'un nouvel essai.
 */

type Db = Prisma.TransactionClient;

/**
 * Catégorie de la sortie de caisse d'un paiement CampTrack (individuel ou lot). CampTrack paie des
 * prestataires : « Prestation / sous-traitance » quand la catégorie n'est pas envoyée (versions de
 * CampTrack antérieures au 2026-12-21) ou n'est pas une catégorie connue — un paiement n'est jamais
 * refusé pour sa catégorie. Une ligne de budget catégorisée garde la sienne (enregistrerDepense).
 */
export const categorieCampTrackSchema = z.enum(CategorieDepense).optional().catch(undefined);

export function categorieCampTrack(categorie?: CategorieDepense | null): CategorieDepense {
  return categorie ?? CategorieDepense.PRESTATION;
}

/** Refus : rien n'est enregistré (400 ou 404). */
export class RefusPaiementCampTrack extends Error {
  constructor(message: string, readonly status: 400 | 404) {
    super(message);
  }
}

/** La référence est déjà enregistrée mais ne peut pas être rejouée (409). */
export class ConflitPaiementCampTrack extends Error {
  constructor(message: string, readonly code: "PAIEMENT_ANNULE" | "DONNEES_DIFFERENTES") {
    super(message);
  }
}

/** Ce qui identifie le paiement : identique à chaque nouvel essai de la même référence. */
interface DonneesPaiement {
  montant: number;
  cashRegisterId: number;
  proformaId?: string;
  ligneBudgetId?: string;
}

/**
 * Verrou sur la référence jusqu'à la fin de la transaction. Un second envoi simultané attend la fin
 * du premier : il ne peut ni payer en double, ni être refusé (plafond, solde…) à cause du premier.
 */
export async function verrouillerReferencePaiement(tx: Db, reference: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`camptrack:${reference}`}, 0))`;
}

/**
 * Paiement déjà enregistré sous cette référence (mêmes informations qu'à la première réponse, à
 * jour), ou null. RefusPaiementCampTrack si elle a déjà été refusée. ConflitPaiementCampTrack si
 * les données ne sont pas les mêmes (`donnees` null = données invalides), ou si la dépense a été
 * annulée depuis : l'argent est revenu en caisse, dire « déjà payé » serait faux.
 */
export async function paiementCampTrackExistant(tx: Db, reference: string, donnees: DonneesPaiement | null) {
  const p = await tx.paiementCampTrack.findUnique({
    where: { reference },
    include: { cashJournalEntry: { include: { paiement: true, budgetDepense: { select: { id: true, annuleeAt: true } } } } },
  });
  if (!p) return null;
  if (!p.cashJournalEntry) throw new RefusPaiementCampTrack(p.refus ?? "Paiement refusé.", 400);
  const { paiement, budgetDepense, ...cashJournalEntry } = p.cashJournalEntry;

  const memes =
    !!donnees &&
    Math.abs(Number(p.montant) - donnees.montant) < 0.01 &&
    p.cashRegisterId === donnees.cashRegisterId &&
    p.proformaId === (donnees.proformaId || null) &&
    p.ligneBudgetId === (donnees.ligneBudgetId || null);
  if (!memes) {
    throw new ConflitPaiementCampTrack(
      `Cette référence correspond déjà à un paiement de ${Number(p.montant).toLocaleString("fr-FR")} FCFA enregistré dans Proforma avec d'autres informations ` +
        `(écriture de caisse n° ${cashJournalEntry.id}). Rien de nouveau n'a été payé : vérifiez cette écriture avant de refaire le paiement.`,
      "DONNEES_DIFFERENTES"
    );
  }
  if (budgetDepense?.annuleeAt) {
    throw new ConflitPaiementCampTrack(
      `Ce paiement a été enregistré puis annulé dans Proforma (écriture de caisse n° ${cashJournalEntry.id}) : l'argent est revenu en caisse. ` +
        "S'il faut toujours payer ce prestataire, faites un nouveau paiement.",
      "PAIEMENT_ANNULE"
    );
  }
  return {
    ...(paiement ? { paiement } : {}),
    cashJournalEntry,
    budgetDepenseId: budgetDepense?.id ?? null,
    aRattacher: paiement?.aRattacherBudget ?? false,
  };
}

/** Retient la référence (unique en base) : payée (écriture de caisse) ou refusée (message). */
export async function memoriserPaiementCampTrack(
  tx: Db,
  reference: string,
  d: DonneesPaiement,
  issue: { cashJournalEntryId: number } | { refus: string }
) {
  await tx.paiementCampTrack.create({
    data: {
      reference,
      montant: d.montant,
      cashRegisterId: d.cashRegisterId,
      proformaId: d.proformaId || null,
      ligneBudgetId: d.ligneBudgetId || null,
      ...issue,
    },
  });
}

/**
 * Rend un refus définitif, dans une nouvelle transaction (celle du paiement refusé a été annulée).
 * Renvoie le paiement si un autre envoi de la même référence a réussi entre-temps : il l'emporte.
 */
export async function retenirRefusCampTrack(tx: Db, reference: string, d: DonneesPaiement, refus: string) {
  await verrouillerReferencePaiement(tx, reference);
  const existant = await paiementCampTrackExistant(tx, reference, d);
  if (!existant) await memoriserPaiementCampTrack(tx, reference, d, { refus });
  return existant;
}
