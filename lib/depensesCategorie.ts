// Rapport « Dépenses par catégorie » : toutes les sorties du journal de caisse (dépenses de budget,
// factures de prestataires, dépenses de campagne, paiements CampTrack, dépenses libres), rangées
// par catégorie — les mêmes catégories que les lignes de budget. Module sans accès à la base :
// utilisé par la page et par lib/depensesCategorieServeur.ts.
//
// Catégorie d'une sortie : celle de sa ligne de budget si elle en a une, sinon celle choisie à la
// saisie (ou ajoutée ensuite). Sans les deux : « Non catégorisée ». Ne comptent pas : les
// transferts entre caisses, les apports, les dépenses de budget annulées.

import { CATEGORIE_DEPENSE_VALUES, categorieLabel, cleCategorie, SANS_CATEGORIE } from "@/lib/budgetTypes";
import { COULEUR_AUTRES, PALETTE_DEPARTEMENTS } from "@/lib/depensesDepartement";

export type OrigineDepenseCaisse = "BUDGET" | "FACTURE" | "CAMPAGNE" | "CAMPTRACK" | "LIBRE";

export const ORIGINES_DEPENSE_CAISSE: OrigineDepenseCaisse[] = ["BUDGET", "FACTURE", "CAMPAGNE", "CAMPTRACK", "LIBRE"];

export const LIBELLES_ORIGINE_CAISSE: Record<OrigineDepenseCaisse, string> = {
  BUDGET: "Ligne de budget",
  FACTURE: "Facture de prestataire",
  CAMPAGNE: "Dépense de campagne",
  CAMPTRACK: "Paiement CampTrack",
  LIBRE: "Dépense libre",
};

export interface DepenseCaisse {
  id: number;
  date: string;
  mois: string;
  /** Catégorie retenue (celle de la ligne de budget en priorité). */
  categorie: string | null;
  /** Catégorie de la ligne de budget, si elle en a une : elle ne se change pas depuis la caisse. */
  categorieLigne: string | null;
  montant: number;
  libelle: string;
  cashRegisterId: number;
  caisse: string;
  origine: OrigineDepenseCaisse;
  /** Budget, facture ou proforma d'où vient la sortie. */
  lien: { href: string; label: string } | null;
}

export interface RapportDepensesCategorie {
  from: string;
  to: string;
  mois: string[];
  caisses: { id: number; name: string }[];
  depenses: DepenseCaisse[];
  /** L'utilisateur peut classer les sorties non catégorisées. */
  peutClasser: boolean;
}

export interface LigneCategorieCaisse {
  /** Catégorie, ou SANS_CATEGORIE. */
  cle: string;
  label: string;
  total: number;
  part: number;
  nb: number;
  parMois: Map<string, number>;
}

export interface SyntheseCategories {
  total: number;
  nb: number;
  lignes: LigneCategorieCaisse[];
  nonCategorise: { montant: number; nb: number };
  parOrigine: { origine: OrigineDepenseCaisse; montant: number; nb: number; part: number }[];
}

/** Totaux par catégorie (et par mois) et par origine des sorties données. */
export function syntheseCategories(depenses: DepenseCaisse[]): SyntheseCategories {
  const parCle = new Map<string, LigneCategorieCaisse>();
  const parOrigine = new Map<OrigineDepenseCaisse, { montant: number; nb: number }>();
  let total = 0;
  for (const d of depenses) {
    total += d.montant;
    const cle = cleCategorie(d.categorie);
    const l = parCle.get(cle) ?? { cle, label: libelleCategorie(cle), total: 0, part: 0, nb: 0, parMois: new Map<string, number>() };
    l.total += d.montant;
    l.nb += 1;
    l.parMois.set(d.mois, (l.parMois.get(d.mois) ?? 0) + d.montant);
    parCle.set(cle, l);
    const o = parOrigine.get(d.origine) ?? { montant: 0, nb: 0 };
    o.montant += d.montant;
    o.nb += 1;
    parOrigine.set(d.origine, o);
  }
  const lignes = [...parCle.values()]
    .map((l) => ({ ...l, part: total > 0 ? l.total / total : 0 }))
    // Les plus grosses d'abord ; « Non catégorisée » toujours à la fin.
    .sort((a, b) => Number(a.cle === SANS_CATEGORIE) - Number(b.cle === SANS_CATEGORIE) || b.total - a.total || rangCategorie(a.cle) - rangCategorie(b.cle));
  const sans = parCle.get(SANS_CATEGORIE);
  return {
    total,
    nb: depenses.length,
    lignes,
    nonCategorise: { montant: sans?.total ?? 0, nb: sans?.nb ?? 0 },
    parOrigine: ORIGINES_DEPENSE_CAISSE.filter((o) => parOrigine.has(o)).map((o) => {
      const v = parOrigine.get(o)!;
      return { origine: o, ...v, part: total > 0 ? v.montant / total : 0 };
    }),
  };
}

export const AUTRES_CATEGORIES = "Autres catégories";
export const NON_CATEGORISEE = "Non catégorisée";
const COULEUR_NON_CATEGORISEE = "#cbd5e1";

export function libelleCategorie(cle: string): string {
  return cle === SANS_CATEGORIE ? NON_CATEGORISEE : categorieLabel(cle);
}

function rangCategorie(cle: string): number {
  const i = (CATEGORIE_DEPENSE_VALUES as readonly string[]).indexOf(cle);
  return i >= 0 ? i : CATEGORIE_DEPENSE_VALUES.length;
}

/**
 * Séries du graphique mois par mois : les 7 plus grosses catégories gardent chacune leur couleur
 * (attribuée dans l'ordre de la liste des catégories, donc stable), les autres sont regroupées dans
 * « Autres catégories », et les sorties non catégorisées forment une série grise à part.
 * `cles` donne, pour chaque série, les catégories qu'elle regroupe.
 */
export function seriesCategories(lignes: LigneCategorieCaisse[]): { nom: string; couleur: string; cles: string[] }[] {
  const classees = lignes.filter((l) => l.cle !== SANS_CATEGORIE && l.total > 0);
  const gardees = [...classees]
    .sort((a, b) => b.total - a.total || rangCategorie(a.cle) - rangCategorie(b.cle))
    .slice(0, PALETTE_DEPARTEMENTS.length)
    .sort((a, b) => rangCategorie(a.cle) - rangCategorie(b.cle));
  const series = gardees.map((l, i) => ({ nom: l.label, couleur: PALETTE_DEPARTEMENTS[i], cles: [l.cle] }));
  const autres = classees.filter((l) => !gardees.includes(l)).map((l) => l.cle);
  if (autres.length > 0) series.push({ nom: AUTRES_CATEGORIES, couleur: COULEUR_AUTRES, cles: autres });
  if (lignes.some((l) => l.cle === SANS_CATEGORIE && l.total > 0)) series.push({ nom: NON_CATEGORISEE, couleur: COULEUR_NON_CATEGORISEE, cles: [SANS_CATEGORIE] });
  return series;
}
