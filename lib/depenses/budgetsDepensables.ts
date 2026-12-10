import { Prisma } from "@prisma/client";
import { etatDepensable, getLigneDisponible, lignesASignerBloquees, messageLigneASigner } from "@/lib/budgetSuivi";
import { facturesPrestatairesPayables } from "@/lib/commandeFournisseurSuivi";
import { commandesDeLaLigne } from "@/lib/commandeFournisseurLiasse";

type Db = Prisma.TransactionClient;

/** Bon de commande financé par une ligne (avance / solde) : ce que la fenêtre de dépense affiche. */
export const commandeSelect = {
  id: true,
  numero: true,
  statut: true,
  montantNet: true,
  totalHT: true,
  ligneBudgetId: true,
  fournisseurId: true,
  fournisseur: { select: { entreprise: true } },
  documents: { select: { kind: true } },
  factures: { select: { id: true, reference: true, montant: true, status: true, pieceJointe: true } },
  depenses: { select: { montant: true, annuleeAt: true, nature: true } },
  lignes: {
    select: { id: true, designation: true, prixTotal: true, budgets: { select: { ligneBudgetId: true, montantHT: true } } },
    orderBy: { id: "asc" as const },
  },
  imputations: { select: { ligneCommandeId: true, ligneBudgetId: true, montant: true, annuleeAt: true } },
} satisfies Prisma.CommandeFournisseurSelect;

/** Bons d'une ligne : entiers sur la ligne (anciens) ou dont une part est financée par elle (répartition). */
export const commandesLigneInclude = {
  commandes: { where: { statut: { not: "ANNULEE" as const } }, select: commandeSelect },
  partsCommandes: {
    where: { ligneCommande: { commande: { statut: { not: "ANNULEE" as const } } } },
    select: { ligneCommande: { select: { commande: { select: commandeSelect } } } },
  },
} satisfies Prisma.DemandeBudgetLigneInclude;

/**
 * Budgets choisis par `where`, avec leurs lignes accordées et le reste de chacune — de quoi choisir
 * la ligne d'une dépense (fiche proforma, journal de caisse). Un budget fermé, ou dont le scan signé
 * manque, est renvoyé sans ligne avec son motif ; les lignes ajoutées après coup et pas encore
 * couvertes par un budget signé sont écartées. Renvoie aussi les factures de prestataires internes /
 * externes payables sur ces lignes.
 */
export async function budgetsDepensables(db: Db, where: Prisma.DemandeBudgetWhereInput, orderBy: Prisma.DemandeBudgetOrderByWithRelationInput = { createdAt: "asc" }) {
  const budgets = await db.demandeBudget.findMany({
    where,
    orderBy,
    select: {
      id: true,
      numero: true,
      type: true,
      statut: true,
      validatedAt: true,
      modePaiement: true,
      contexteMotivation: true,
      periodeMois: true,
      lignes: {
        where: { statutValidation: "ACCORDEE" },
        orderBy: { designation: "asc" },
        include: commandesLigneInclude,
      },
    },
  });

  const budgetsAvecReste = [];
  for (const b of budgets) {
    // Budget ouvert ET, une fois toutes ses lignes décidées, budget signé joint s'il est exigé.
    const etat = await etatDepensable(db, b);
    const { depensable } = etat;
    let { motif } = etat;
    const lignes = [];
    if (depensable) {
      const aSigner = await lignesASignerBloquees(db, b);
      const bloquees = b.lignes.filter((l) => aSigner.has(l.id));
      if (bloquees.length > 0 && bloquees.length === b.lignes.length) motif = messageLigneASigner(bloquees.map((l) => l.designation).join(", "));
      for (const l of b.lignes) {
        if (aSigner.has(l.id)) continue;
        const d = await getLigneDisponible(db, l);
        lignes.push({
          id: l.id,
          designation: l.designation,
          modePaiement: l.modePaiement,
          categorie: l.categorie,
          reste: Math.max(d.reste, 0),
          commandes: commandesDeLaLigne(l.id, [...l.commandes, ...l.partsCommandes.map((p) => p.ligneCommande.commande)]),
        });
      }
    }
    budgetsAvecReste.push({
      id: b.id,
      numero: b.numero,
      type: b.type,
      statut: b.statut,
      modePaiement: b.modePaiement,
      contexte: b.contexteMotivation,
      periodeMois: b.periodeMois,
      depensable,
      motif,
      lignes,
    });
  }

  const facturesPrestataires = budgets.length
    ? await facturesPrestatairesPayables(db, budgetsAvecReste.flatMap((b) => b.lignes.map((l) => l.id)))
    : [];

  return { budgets: budgetsAvecReste, facturesPrestataires };
}
