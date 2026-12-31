import { OperationType, PaiementType, Prisma, StatusFacture } from "@prisma/client";
import { CaisseError, lockCashRegister, recordCashMovement } from "@/lib/cashJournal";
import { annulerImputations } from "@/lib/commandeFournisseurSuivi";
import { journaliserProforma, type AuteurHistorique } from "@/lib/proformaHistoriqueServeur";
import { fcfa, libelleStatutProforma } from "@/lib/proformaHistorique";
import { safeCreatedById } from "@/lib/authz";

type Db = Prisma.TransactionClient;

/**
 * Encaissements réellement reçus d'une proforma : ni annulés, ni lignes d'annulation. À utiliser pour
 * COMPTER les encaissements (les sommes, elles, sont déjà justes : l'annulation est une ligne négative).
 */
export const ENCAISSEMENT_ACTIF = {
  type: PaiementType.PAIEMENT,
  paiementAnnuleId: null,
  annulation: { is: null },
} satisfies Prisma.PaiementWhereInput;

/** Verrouille une proforma jusqu'à la fin de la transaction (encaissement, annulation, modification). */
export async function verrouillerProforma(tx: Db, invoiceId: string) {
  await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;
}

/**
 * Reste à payer et statut d'une proforma, recalculés depuis ses encaissements. Le statut ne change que
 * s'il dépend des encaissements (Validée / Payée / Soldée) ; sans encaissement, une proforma payée
 * redevient validée. À appeler sous verrouillerProforma.
 */
export async function recalculerResteProforma(tx: Db, invoiceId: string, auteur: AuteurHistorique | null, motif: string) {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, select: { totalTTC: true, statut: true } });
  const recu = Number(
    (await tx.paiement.aggregate({ where: { invoiceId, type: PaiementType.PAIEMENT }, _sum: { montant: true } }))._sum.montant ?? 0
  );
  let reste = Math.round((Number(invoice.totalTTC) - recu) * 100) / 100;
  if (reste < 1) reste = 0;
  let statut = invoice.statut;
  if (statut === StatusFacture.Payer || statut === StatusFacture.Solde || statut === StatusFacture.Valider) {
    statut = recu < 1 ? StatusFacture.Valider : reste <= 0 ? StatusFacture.Solde : StatusFacture.Payer;
  }
  const maj = await tx.invoice.update({ where: { id: invoiceId }, data: { resteAPayer: reste, statut } });
  if (statut !== invoice.statut) {
    await journaliserProforma(
      tx,
      invoiceId,
      "STATUT",
      `Statut : ${libelleStatutProforma(invoice.statut)} → ${libelleStatutProforma(statut)} (${motif})`,
      auteur,
      { ancien: invoice.statut, nouveau: statut, automatique: true }
    );
  }
  return maj;
}

/** Ce qu'il faut savoir d'une écriture pour dire si elle s'annule ici. */
const SELECT_ANNULATION = {
  id: true,
  type: true,
  montant: true,
  libelle: true,
  cashRegisterId: true,
  transfertId: true,
  ecritureAnnuleeId: true,
  annulation: { select: { id: true } },
  paiement: { select: { id: true, invoiceId: true, montant: true, montantFcfa: true, type: true, methode: true, reference: true, natureEncaissement: true } },
  budgetDepense: { select: { demandeBudget: { select: { numero: true } } } },
  budgetDepenseAnnulee: { select: { id: true } },
  lotPaiement: { select: { id: true } },
  paiementCampTrack: { select: { reference: true } },
  facturePayee: { select: { id: true } },
  decaissement: { select: { numero: true, montantReliquat: true } },
  decaissementReliquat: { select: { numero: true } },
} satisfies Prisma.CashJournalSelect;
type EcritureAAnnuler = Prisma.CashJournalGetPayload<{ select: typeof SELECT_ANNULATION }>;

/** Motif pour lequel une écriture ne s'annule pas depuis le journal de caisse, ou null. */
export function refusAnnulationEcriture(e: EcritureAAnnuler): string | null {
  if (e.annulation) return `Cette écriture est déjà annulée (contre-écriture n° ${e.annulation.id}).`;
  if (e.ecritureAnnuleeId || e.budgetDepenseAnnulee) return "Cette écriture est elle-même une annulation. Saisissez de nouveau l'opération si elle était juste.";
  if (e.decaissementReliquat) return `Ce retour de reliquat (décaissement ${e.decaissementReliquat.numero}) ne s'annule pas.`;
  if (e.decaissement?.montantReliquat != null) return `Le reliquat du décaissement ${e.decaissement.numero} a déjà été rendu : ce paiement ne s'annule plus.`;
  if (e.budgetDepense) return `Cette dépense vient du budget ${e.budgetDepense.demandeBudget.numero} : annulez-la depuis la fiche du budget, pour que la ligne retrouve son montant.`;
  if (e.lotPaiement || e.paiementCampTrack) return "Cette écriture vient de CampTrack : l'annuler ici laisserait les deux applications en désaccord.";
  if (e.type !== OperationType.RECETTE && e.type !== OperationType.DEPENSE) return "Cette ancienne écriture ne peut pas être annulée automatiquement.";
  return null;
}

/**
 * Annule une écriture de caisse. Rien n'est effacé : une contre-écriture du même montant, datée du jour,
 * est passée dans la même caisse, et tout ce que l'opération avait changé revient en arrière —
 * - encaissement d'un client : reste à payer et statut de la proforma recalculés ;
 * - dépense d'une campagne sans budget : marge de la proforma, bon de commande, facture du prestataire ;
 * - facture de prestataire payée par la caisse : de nouveau à payer ;
 * - transfert : les deux caisses.
 * Annuler une recette fait sortir l'argent : refusé si la caisse ne l'a plus. À appeler dans une transaction.
 */
export async function annulerEcriture(
  tx: Db,
  opts: { ecritureId: number; motif: string; auteur: { userId: string | null; email: string; nom: string | null } }
) {
  // Verrou : deux annulations simultanées ne peuvent pas créer deux contre-écritures.
  await tx.$queryRaw`SELECT id FROM "CashJournal" WHERE id = ${opts.ecritureId} FOR UPDATE`;
  const ecriture = await tx.cashJournal.findUnique({ where: { id: opts.ecritureId }, select: SELECT_ANNULATION });
  if (!ecriture) throw new CaisseError("Écriture introuvable.");
  const refus = refusAnnulationEcriture(ecriture);
  if (refus) throw new CaisseError(refus);

  // Transfert : la sortie et l'entrée s'annulent ensemble (l'argent repart d'abord de la caisse d'arrivée).
  let aAnnuler = [ecriture];
  if (ecriture.transfertId || /^Transfert (vers|depuis) caisse ID \d+/i.test(ecriture.libelle)) {
    const cotes = ecriture.transfertId
      ? await tx.cashJournal.findMany({ where: { transfertId: ecriture.transfertId, ecritureAnnuleeId: null }, select: SELECT_ANNULATION })
      : [];
    if (cotes.length !== 2) throw new CaisseError("L'autre côté de cet ancien transfert est introuvable : faites un transfert en sens inverse.");
    aAnnuler = cotes.sort((a, b) => Number(b.type === OperationType.RECETTE) - Number(a.type === OperationType.RECETTE));
    // Les deux caisses se verrouillent par numéro croissant, comme au transfert : pas de blocage croisé.
    for (const id of [...new Set(cotes.map((c) => c.cashRegisterId))].sort((x, y) => x - y)) await lockCashRegister(tx, id);
  }

  const p = ecriture.paiement;
  // Toujours la proforma avant la caisse (même ordre que l'encaissement) : pas de blocage croisé.
  if (p) await verrouillerProforma(tx, p.invoiceId);

  const now = new Date();
  const auteur = { email: opts.auteur.email, nom: opts.auteur.nom };
  const contreEcritures: { id: number; montant: number; cashRegisterId: number }[] = [];
  for (const e of aAnnuler) {
    const contre = await recordCashMovement(tx, {
      cashRegisterId: e.cashRegisterId,
      type: e.type === OperationType.RECETTE ? OperationType.DEPENSE : OperationType.RECETTE,
      montant: e.montant,
      libelle: `Annulation de l'écriture n° ${e.id} — ${e.libelle}`,
      date_operation: now,
      createdById: opts.auteur.userId,
      ecritureAnnuleeId: e.id,
      motifAnnulation: opts.motif,
    });
    contreEcritures.push({ id: contre.id, montant: contre.montant, cashRegisterId: contre.cashRegisterId });
  }
  const contre = contreEcritures[0];

  if (p) {
    await tx.paiement.create({
      data: {
        invoiceId: p.invoiceId,
        montant: p.montant.negated(),
        montantFcfa: p.montantFcfa?.negated() ?? null,
        type: p.type,
        datePaiement: now,
        methode: p.methode,
        reference: p.reference,
        notes: `Annulation (écriture n° ${ecriture.id}) — ${opts.motif}`,
        natureEncaissement: p.natureEncaissement,
        cashJournalEntryId: contre.id,
        paiementAnnuleId: p.id,
        createdById: await safeCreatedById(tx, opts.auteur.userId),
      },
    });
    const recette = p.type === PaiementType.PAIEMENT;
    await journaliserProforma(
      tx,
      p.invoiceId,
      recette ? "ENCAISSEMENT_ANNULE" : "DEPENSE_ANNULEE",
      `${recette ? "Encaissement" : "Dépense"} de ${fcfa(ecriture.montant)} annulé${recette ? "" : "e"} (contre-écriture n° ${contre.id}) — ${opts.motif}`,
      auteur,
      { montant: ecriture.montant, ecriture: ecriture.id, contreEcriture: contre.id }
    );
    if (recette) await recalculerResteProforma(tx, p.invoiceId, auteur, "encaissement annulé");
  }

  if (ecriture.type === OperationType.DEPENSE) {
    // Bon de commande : imputations annulées, facture et bon de nouveau à payer.
    await annulerImputations(tx, ecriture.id);
    // Facture payée par la caisse, sans budget : de nouveau à payer, et détachée de cette écriture.
    if (ecriture.facturePayee) {
      await tx.factureFournisseur.update({ where: { id: ecriture.facturePayee.id }, data: { status: "EN_ATTENTE", paiementCaisseId: null } });
    }
  }
  return { ecriture, contreEcritures };
}
