import { OperationType, Prisma } from "@prisma/client";
import { isEcritureBudgetAnnulee, isInternalTransferOut } from "@/lib/dashboardReporting";
import { listeMois, moisCle, decalerMois } from "@/lib/depensesDepartement";
import type { DepenseCaisse, OrigineDepenseCaisse, RapportDepensesCategorie } from "@/lib/depensesCategorie";

type Db = Prisma.TransactionClient;

const debutMois = (cle: string) => {
  const [a, m] = cle.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, 1));
};

const ECRITURE_SELECT = {
  id: true,
  libelle: true,
  montant: true,
  date_operation: true,
  isApportDeCaisse: true,
  categorie: true,
  cashRegisterId: true,
  cashRegister: { select: { name: true } },
  budgetDepense: {
    select: { annuleeAt: true, demandeBudget: { select: { id: true, numero: true } }, ligne: { select: { designation: true, categorie: true } } },
  },
  budgetDepenseAnnulee: { select: { id: true } },
  facturePayee: { select: { reference: true, fournisseur: { select: { id: true, entreprise: true } } } },
  paiement: { select: { invoice: { select: { id: true, numero: true } } } },
  lotPaiement: { select: { reference: true, campagneNom: true, proformaId: true } },
  paiementCampTrack: { select: { reference: true, proformaId: true } },
} satisfies Prisma.CashJournalSelect;

type Ecriture = Prisma.CashJournalGetPayload<{ select: typeof ECRITURE_SELECT }>;

/** D'où vient la sortie, et le lien vers ce qui l'a provoquée. */
function origine(e: Ecriture): { origine: OrigineDepenseCaisse; lien: DepenseCaisse["lien"] } {
  if (e.budgetDepense) {
    const b = e.budgetDepense.demandeBudget;
    return { origine: "BUDGET", lien: { href: `/budget/demandes/${b.id}`, label: `Budget ${b.numero} · ${e.budgetDepense.ligne.designation}` } };
  }
  if (e.facturePayee) {
    const f = e.facturePayee;
    return { origine: "FACTURE", lien: { href: `/fournisseur/${f.fournisseur.id}`, label: `${f.fournisseur.entreprise} — facture ${f.reference}` } };
  }
  if (e.paiement) {
    return { origine: "CAMPAGNE", lien: { href: `/facture/${e.paiement.invoice.id}`, label: `Proforma ${e.paiement.invoice.numero}` } };
  }
  const camptrack = e.lotPaiement ?? e.paiementCampTrack;
  if (camptrack) {
    const nom = e.lotPaiement?.campagneNom ?? camptrack.reference;
    return { origine: "CAMPTRACK", lien: camptrack.proformaId ? { href: `/facture/${camptrack.proformaId}`, label: `CampTrack · ${nom}` } : null };
  }
  return { origine: "LIBRE", lien: null };
}

/**
 * Données du rapport « Dépenses par catégorie » de `from` à `to` ("yyyy-MM", déjà contrôlés et
 * bornés par l'appelant), pour toutes les caisses ou une seule. Les sorties sont comptées à leur
 * date d'écriture au journal de caisse.
 */
export async function chargerRapportDepensesCategorie(
  db: Db,
  from: string,
  to: string,
  options: { cashRegisterId?: number | null; peutClasser?: boolean } = {}
): Promise<RapportDepensesCategorie> {
  const periode = { gte: debutMois(from), lt: debutMois(decalerMois(to, 1)) };
  const [ecritures, caisses] = await Promise.all([
    db.cashJournal.findMany({
      where: {
        type: OperationType.DEPENSE,
        date_operation: periode,
        ...(options.cashRegisterId ? { cashRegisterId: options.cashRegisterId } : {}),
      },
      orderBy: [{ date_operation: "asc" }, { id: "asc" }],
      select: ECRITURE_SELECT,
    }),
    db.cashRegister.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  // Ni transfert vers une autre caisse, ni apport, ni dépense de budget annulée.
  const toutesCaisses = new Set(caisses.map((c) => c.id));
  const depenses: DepenseCaisse[] = [];
  for (const e of ecritures) {
    if (isEcritureBudgetAnnulee(e) || e.isApportDeCaisse || isInternalTransferOut(e.libelle, toutesCaisses)) continue;
    const categorieLigne = e.budgetDepense?.ligne.categorie ?? null;
    depenses.push({
      id: e.id,
      date: e.date_operation.toISOString(),
      mois: moisCle(e.date_operation),
      categorie: categorieLigne ?? e.categorie ?? null,
      categorieLigne,
      montant: Number(e.montant),
      libelle: e.libelle,
      cashRegisterId: e.cashRegisterId,
      caisse: e.cashRegister.name,
      ...origine(e),
    });
  }

  return { from, to, mois: listeMois(from, to), caisses, depenses, peutClasser: !!options.peutClasser };
}
