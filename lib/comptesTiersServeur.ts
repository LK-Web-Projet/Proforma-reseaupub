import { PaiementType, Prisma, StatusFacture, StatutFactureFournisseur } from "@prisma/client";
import { TRANCHES, trancheDe, type BalanceAgee, type CompteTiers, type PieceDue } from "@/lib/comptesTiers";
import { paiementEnFcfa, versFcfa } from "@/lib/devises";

type Db = Prisma.TransactionClient;
const JOUR = 86_400_000;
const jourIso = (d: Date) => d.toISOString().slice(0, 10);
const ecartJours = (d: Date, arret: Date) => Math.max(Math.floor((arret.getTime() - d.getTime()) / JOUR), 0);

/** Ventes réelles : proformas acceptées par le client. */
export const STATUTS_VENTE: StatusFacture[] = [StatusFacture.Valider, StatusFacture.Payer, StatusFacture.Solde];

/** Les mêmes, plus les proformas entièrement payées puis archivées : ranger une vente ne l'efface pas des chiffres. */
export const EST_VENTE: Prisma.InvoiceWhereInput = {
  OR: [{ statut: { in: STATUTS_VENTE } }, { statut: StatusFacture.Archiver, resteAPayer: { lte: 0 }, totalTTC: { gt: 0 } }],
};
export const estVente = (p: { statut: StatusFacture; resteAPayer: unknown; totalTTC: unknown }) =>
  STATUTS_VENTE.includes(p.statut) || (p.statut === StatusFacture.Archiver && Number(p.resteAPayer) <= 0 && Number(p.totalTTC) > 0);

/** Ventes d'une période, à la date de validation (à défaut, de création). */
export const ventesDeLaPeriode = (periode: { gte: Date; lte: Date }): Prisma.InvoiceWhereInput => ({
  AND: [EST_VENTE, { OR: [{ dateValidation: periode }, { dateValidation: null, dateCreation: periode }] }],
});

function regrouper(type: BalanceAgee["type"], arret: Date, pieces: (PieceDue & { tiersId: string; tiersNom: string })[]): BalanceAgee {
  const zero = () => ({ t0: 0, t31: 0, t61: 0, t91: 0, total: 0 });
  const comptes = new Map<string, CompteTiers>();
  const totaux = zero();
  for (const { tiersId, tiersNom, ...p } of pieces) {
    const c = comptes.get(tiersId) ?? { id: tiersId, nom: tiersNom, ...zero(), pieces: [] };
    c[p.tranche] += p.reste;
    c.total += p.reste;
    totaux[p.tranche] += p.reste;
    totaux.total += p.reste;
    c.pieces.push(p);
    comptes.set(tiersId, c);
  }
  return {
    type,
    dateArret: jourIso(arret),
    comptes: [...comptes.values()].map((c) => ({ ...c, pieces: c.pieces.sort((a, b) => b.jours - a.jours) })).sort((a, b) => b.total - a.total),
    totaux,
  };
}

/**
 * Ce que les clients doivent : proformas validées ou en paiement avec un reste à payer. L'ancienneté
 * part de la dernière facture normalisée jointe, sinon de la validation, sinon de la création.
 */
export async function creancesClients(db: Db, portee: Prisma.InvoiceWhereInput | null = null): Promise<BalanceAgee> {
  const arret = new Date();
  const where: Prisma.InvoiceWhereInput = { statut: { in: STATUTS_VENTE }, resteAPayer: { gt: 0 } };
  const proformas = await db.invoice.findMany({
    where: portee ? { AND: [where, portee] } : where,
    select: {
      id: true, numero: true, objet: true, devise: true, totalTTC: true, resteAPayer: true, dateCreation: true, dateValidation: true,
      client: { select: { id: true, nom: true } },
      documents: { where: { type: "FACTURE_NORMALISEE", dateEmission: { not: null } }, orderBy: { dateEmission: "desc" }, take: 1, select: { dateEmission: true } },
    },
  });
  return regrouper(
    "clients",
    arret,
    proformas.map((p) => {
      const date = p.documents[0]?.dateEmission ?? p.dateValidation ?? p.dateCreation;
      const jours = ecartJours(date, arret);
      return {
        tiersId: p.client.id, tiersNom: p.client.nom, id: p.id, href: `/facture/${p.id}`, numero: p.numero, objet: p.objet,
        date: jourIso(date), jours, tranche: trancheDe(jours),
        total: versFcfa(Number(p.totalTTC), p.devise), reste: versFcfa(Number(p.resteAPayer), p.devise),
      };
    })
  );
}

/** Ce qui est dû aux prestataires : factures en attente, moins ce qui est déjà payé (avances comprises). */
export async function dettesPrestataires(db: Db): Promise<BalanceAgee> {
  const arret = new Date();
  const factures = await db.factureFournisseur.findMany({
    where: { status: StatutFactureFournisseur.EN_ATTENTE },
    select: {
      id: true, reference: true, montant: true, date: true,
      fournisseur: { select: { id: true, entreprise: true } },
      depenses: { where: { annuleeAt: null, commandeId: null }, select: { montant: true } },
      commande: { select: { numero: true, imputations: { where: { annuleeAt: null }, select: { montant: true } } } },
    },
  });
  return regrouper(
    "prestataires",
    arret,
    factures
      .map((f) => {
        const paye = [...f.depenses, ...(f.commande?.imputations ?? [])].reduce((s, d) => s + Number(d.montant), 0);
        const jours = ecartJours(f.date, arret);
        return {
          tiersId: f.fournisseur.id, tiersNom: f.fournisseur.entreprise, id: f.id, href: `/fournisseur/${f.fournisseur.id}`,
          numero: f.reference, objet: f.commande ? `Bon de commande ${f.commande.numero}` : "Facture sans bon de commande",
          date: jourIso(f.date), jours, tranche: trancheDe(jours), total: Number(f.montant), reste: Math.max(Number(f.montant) - paye, 0),
        };
      })
      .filter((p) => p.reste > 0.5)
  );
}

export interface MouvementCompte {
  date: Date;
  piece: string;
  libelle: string;
  debit: number;
  credit: number;
}

export interface ReleveCompte {
  nom: string;
  coordonnees: [string, string | null][];
  soldeInitial: number;
  mouvements: (MouvementCompte & { solde: number })[];
  totalDebit: number;
  totalCredit: number;
  soldeFinal: number;
}

/** Solde d'ouverture, mouvements de la période et solde progressif. `sens` : 1 client (débit − crédit), −1 prestataire. */
function etablirReleve(
  tiers: Pick<ReleveCompte, "nom" | "coordonnees">,
  mouvements: MouvementCompte[],
  periode: { du: Date | null; au: Date },
  sens: 1 | -1
): ReleveCompte {
  const tries = mouvements.filter((m) => m.date <= periode.au).sort((a, b) => a.date.getTime() - b.date.getTime());
  const effet = (m: MouvementCompte) => sens * (m.debit - m.credit);
  const soldeInitial = tries.filter((m) => periode.du && m.date < periode.du).reduce((s, m) => s + effet(m), 0);
  let solde = soldeInitial;
  const dans = tries.filter((m) => !periode.du || m.date >= periode.du).map((m) => ({ ...m, solde: (solde += effet(m)) }));
  return {
    ...tiers,
    soldeInitial,
    mouvements: dans,
    totalDebit: dans.reduce((s, m) => s + m.debit, 0),
    totalCredit: dans.reduce((s, m) => s + m.credit, 0),
    soldeFinal: solde,
  };
}

/** Relevé d'un client : ses ventes au débit, ses paiements au crédit ; le solde est ce qu'il doit. */
export async function releveClient(
  db: Db,
  clientId: string,
  periode: { du: Date | null; au: Date },
  portee: Prisma.InvoiceWhereInput | null = null
): Promise<ReleveCompte | null> {
  const client = await db.client.findUnique({ where: { id: clientId } });
  if (!client) return null;
  const where: Prisma.InvoiceWhereInput = { AND: [{ clientId }, EST_VENTE] };
  const proformas = await db.invoice.findMany({
    where: portee ? { AND: [where, portee] } : where,
    select: {
      numero: true, objet: true, devise: true, totalTTC: true, dateCreation: true, dateValidation: true,
      paiements: {
        where: { type: PaiementType.PAIEMENT, paiementAnnuleId: null, annulation: { is: null } },
        select: { type: true, montant: true, montantFcfa: true, datePaiement: true, reference: true, cashJournalEntryId: true },
      },
    },
  });
  const mouvements: MouvementCompte[] = proformas.flatMap((p) => [
    { date: p.dateValidation ?? p.dateCreation, piece: p.numero, libelle: p.objet, debit: versFcfa(Number(p.totalTTC), p.devise), credit: 0 },
    ...p.paiements.map((x) => ({
      date: x.datePaiement,
      piece: x.cashJournalEntryId ? `Écriture ${x.cashJournalEntryId}` : "Paiement",
      libelle: `Paiement de ${p.numero}${x.reference ? ` — ${x.reference}` : ""}`,
      debit: 0,
      credit: paiementEnFcfa(x, p.devise),
    })),
  ]);
  return etablirReleve(
    { nom: client.nom, coordonnees: [["IFU", client.ifu], ["RCCM", client.rccm], ["Adresse", client.adresse], ["Téléphone", client.telephone], ["E-mail", client.email]] },
    mouvements,
    periode,
    1
  );
}

/** Relevé d'un prestataire : ses factures au crédit, nos paiements au débit ; le solde est ce qu'on lui doit. */
export async function relevePrestataire(db: Db, fournisseurId: string, periode: { du: Date | null; au: Date }): Promise<ReleveCompte | null> {
  const f = await db.fournisseur.findUnique({
    where: { id: fournisseurId },
    select: {
      entreprise: true, nom: true, prenom: true, contact: true, adresse: true, email: true,
      factures: {
        where: { status: { not: StatutFactureFournisseur.ANNULEE } },
        select: {
          reference: true, montant: true, date: true, status: true, commandeId: true,
          paiementManuelDate: true, paiementManuelReference: true,
          depenses: { where: { annuleeAt: null, commandeId: null }, select: { montant: true, dateDepense: true, cashJournalEntryId: true } },
          paiementCaisse: { select: { id: true, montant: true, date_operation: true } },
          commande: { select: { _count: { select: { imputations: { where: { annuleeAt: null } } } } } },
        },
      },
      // Paiements sur bon de commande, avances comprises (même avant la facture).
      commandes: {
        select: {
          numero: true,
          imputations: { where: { annuleeAt: null }, select: { montant: true, nature: true, cashJournalEntry: { select: { id: true, date_operation: true } } } },
        },
      },
    },
  });
  if (!f) return null;

  const mouvements: MouvementCompte[] = [];
  for (const x of f.factures) {
    const montant = Number(x.montant);
    mouvements.push({ date: x.date, piece: x.reference, libelle: "Facture", debit: 0, credit: montant });
    const surBon = (x.commande?._count.imputations ?? 0) > 0;
    let trace = surBon;
    for (const d of x.depenses) {
      trace = true;
      mouvements.push({ date: d.dateDepense, piece: `Écriture ${d.cashJournalEntryId}`, libelle: `Paiement de la facture ${x.reference}`, debit: Number(d.montant), credit: 0 });
    }
    if (!surBon && x.paiementCaisse) {
      trace = true;
      mouvements.push({ date: x.paiementCaisse.date_operation, piece: `Écriture ${x.paiementCaisse.id}`, libelle: `Paiement de la facture ${x.reference}`, debit: x.paiementCaisse.montant, credit: 0 });
    }
    // Payée sans écriture de caisse : à la main (hors plateforme), ou avant le suivi des paiements.
    if (!trace && x.status === StatutFactureFournisseur.PAYEE) {
      mouvements.push({
        date: x.paiementManuelDate ?? x.date,
        piece: x.paiementManuelReference ?? "Hors plateforme",
        libelle: `Paiement de la facture ${x.reference} (sans écriture de caisse)`,
        debit: montant,
        credit: 0,
      });
    }
  }
  for (const c of f.commandes) {
    const parEcriture = new Map<number, MouvementCompte>();
    for (const i of c.imputations) {
      const m = parEcriture.get(i.cashJournalEntry.id) ?? {
        date: i.cashJournalEntry.date_operation, piece: `Écriture ${i.cashJournalEntry.id}`,
        libelle: `${i.nature === "AVANCE" ? "Avance" : "Paiement"} — bon ${c.numero}`, debit: 0, credit: 0,
      };
      m.debit += Number(i.montant);
      parEcriture.set(i.cashJournalEntry.id, m);
    }
    mouvements.push(...parEcriture.values());
  }
  return etablirReleve(
    {
      nom: f.entreprise,
      coordonnees: [["Contact", [f.prenom, f.nom].filter(Boolean).join(" ") || null], ["Adresse", f.adresse], ["Téléphone", f.contact], ["E-mail", f.email]],
    },
    mouvements,
    periode,
    -1
  );
}

/** Période d'un relevé (?du=AAAA-MM-JJ&au=AAAA-MM-JJ). Par défaut : depuis le début, jusqu'à aujourd'hui. */
export function periodeReleve(params: URLSearchParams): { du: Date | null; au: Date } {
  const lire = (v: string | null, fin: boolean) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const d = new Date(`${v}T${fin ? "23:59:59.999" : "00:00:00.000"}Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  return { du: lire(params.get("du"), false), au: lire(params.get("au"), true) ?? new Date() };
}

export { TRANCHES };
