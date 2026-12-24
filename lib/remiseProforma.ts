/**
 * Remise encadrée des proformas (écran et serveur). Réglages dans Paramètres → Rôles → « Remises » :
 * - au-dessus du seuil, un motif est demandé et la remise attend l'accord d'un responsable
 *   (droit « Approuver les remises ») avant que la proforma puisse être envoyée ou validée ;
 * - au-dessus du plafond, la remise est refusée ;
 * - le droit « Accorder une remise hors limite » dispense du seuil et du plafond (motif demandé quand même).
 * Le taux contrôlé est le taux « effectif » : remise de la proforma + baisses des prix unitaires sous le
 * prix du catalogue (si le réglage le prévoit ; proformas en FCFA seulement, le catalogue étant en FCFA).
 */

export type AccordRemise = "EN_ATTENTE" | "ACCORDEE" | "REFUSEE";

export interface ReglesRemise {
  /** Au-delà (en %), motif + accord. */
  seuil: number;
  /** Au-delà (en %), refusé ; null = pas de plafond. */
  plafond: number | null;
  /** Les prix baissés sous le catalogue comptent comme une remise. */
  compterBaissePrix: boolean;
}

// Prix baissés non comptés par défaut : seule la remise du bouton « Remise » compte (un prix divisé
// pour une période plus courte n'est pas une remise). Le réglage peut les réactiver.
export const REGLES_REMISE_DEFAUT: ReglesRemise = { seuil: 10, plafond: 30, compterBaissePrix: false };
export const MOTIF_REMISE_MIN = 3;

export const ACCORDS_REMISE: Record<AccordRemise, { label: string; couleur: string }> = {
  EN_ATTENTE: { label: "Remise à approuver", couleur: "bg-amber-100 text-amber-800 border-amber-200" },
  ACCORDEE: { label: "Remise accordée", couleur: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  REFUSEE: { label: "Remise refusée", couleur: "bg-red-100 text-red-800 border-red-200" },
};

/** La proforma ne peut être ni envoyée, ni validée, ni envoyée par e-mail. */
export const remiseBloquante = (a: string | null | undefined) => a === "EN_ATTENTE" || a === "REFUSEE";

export interface LigneRemise {
  quantite?: unknown;
  prixUnitaire?: unknown;
  duree?: unknown;
  includeduree?: boolean | null;
  /** Prix du catalogue du produit (FCFA) ; null ou 0 = pas de référence. */
  prixCatalogue: number | null;
}

export interface CalculRemise {
  /** Taux effectif en % (2 décimales). */
  taux: number;
  /** Montant de la remise de la proforma. */
  remise: number;
  /** Montant des baisses de prix sous le catalogue (0 si non compté). */
  baissePrix: number;
  /** Base : lignes au prix du catalogue (ou au prix saisi s'il est plus haut). */
  base: number;
}

const arrondi = (n: number) => Math.round(n * 100) / 100;
const facteur = (l: LigneRemise) => (Number(l.quantite) || 0) * (l.includeduree ? Number(l.duree) || 1 : 1);

/** Montant de la remise de la proforma (bornée au total HT), comme au calcul des totaux. */
export function montantRemise(totalHT: number, active: boolean | null | undefined, type: string | null | undefined, valeur: unknown): number {
  if (!active) return 0;
  const v = Number(valeur) || 0;
  return Math.max(0, Math.min(type === "MONTANT" ? v : totalHT * (v / 100), totalHT));
}

export function calculerRemise(
  lignes: LigneRemise[],
  remise: { active: boolean | null | undefined; type: string | null | undefined; valeur: unknown },
  regles: Pick<ReglesRemise, "compterBaissePrix">,
  devise: string = "XOF"
): CalculRemise {
  const avecCatalogue = regles.compterBaissePrix && devise === "XOF";
  let totalHT = 0;
  let base = 0;
  let baissePrix = 0;
  for (const l of lignes) {
    const prix = Number(l.prixUnitaire) || 0;
    const f = facteur(l);
    totalHT += prix * f;
    const ref = avecCatalogue && l.prixCatalogue && l.prixCatalogue > 0 ? l.prixCatalogue : null;
    if (ref !== null && prix < ref) {
      base += ref * f;
      baissePrix += (ref - prix) * f;
    } else {
      base += prix * f;
    }
  }
  const r = montantRemise(totalHT, remise.active, remise.type, remise.valeur);
  return { taux: base > 0 ? arrondi(((r + baissePrix) / base) * 100) : 0, remise: arrondi(r), baissePrix: arrondi(baissePrix), base: arrondi(base) };
}

export type DecisionRemise =
  /** Sous le seuil : rien à faire. */
  | "LIBRE"
  /** Au-dessus du seuil : motif + accord d'un responsable. */
  | "ACCORD"
  /** Au-dessus du seuil, droit hors limite : motif, accordée d'office. */
  | "HORS_LIMITE"
  /** Au-dessus du plafond, sans droit hors limite : refusée. */
  | "PLAFOND";

export function deciderRemise(taux: number, regles: ReglesRemise, horsLimite: boolean): DecisionRemise {
  if (taux <= regles.seuil + 0.001) return "LIBRE";
  if (horsLimite) return "HORS_LIMITE";
  if (regles.plafond !== null && taux > regles.plafond + 0.001) return "PLAFOND";
  return "ACCORD";
}

export const pourcent = (n: number) => `${arrondi(n).toLocaleString("fr-FR")} %`;

export const messagePlafond = (taux: number, regles: ReglesRemise) =>
  `Remise de ${pourcent(taux)} : au-dessus du plafond de ${pourcent(regles.plafond ?? 100)}. Seul un compte autorisé à accorder une remise hors limite peut aller au-delà.`;

/** « Remise 15 % (dont 5 % de prix baissés sous le catalogue) ». */
export function detailRemise(c: CalculRemise): string {
  if (c.baissePrix <= 0 || c.base <= 0) return `Remise ${pourcent(c.taux)}`;
  return `Remise ${pourcent(c.taux)} (dont ${pourcent((c.baissePrix / c.base) * 100)} de prix baissés sous le catalogue)`;
}
