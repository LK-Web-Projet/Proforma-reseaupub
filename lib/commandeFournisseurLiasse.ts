// Liasse d'un bon de commande fournisseur (procédure de paiement, section 4) — calculs purs,
// importables côté navigateur. Pièces de la liasse :
//   1. le bon de commande signé par la DG (requis : aucun paiement sans lui) ;
//   2. la proforma fournisseur (attendue, en rouge si absente, mais ne bloque pas le paiement) :
//      jointe au bon, ou reprise des proformas fournisseur jointes au budget ;
//   3. le BAT signé (facultatif) ;
//   4. le bordereau de livraison signé OU l'attestation de service fait (requis pour le solde) ;
//   5. la facture (facture fournisseur rattachée avec sa pièce, ou document « Facture ») (requise
//      pour le solde) ;
//   + autant de documents « Autre » que nécessaire (libellé précisé). Le rapport n'est plus demandé.
// L'avance est versée sur BC signé ; elle reste « non justifiée » (rouge) tant que les pièces
// requises du solde manquent, et le solde n'est payable qu'avec elles (réglage « liasse exigée »).

/** Types proposés à l'ajout d'une pièce (RAPPORT n'est plus proposé). */
export const TYPES_DOCUMENT_COMMANDE = [
  "BC_SIGNE",
  "PROFORMA_FOURNISSEUR",
  "BAT_SIGNE",
  "BORDEREAU_LIVRAISON",
  "ATTESTATION_SERVICE_FAIT",
  "FACTURE",
  "AUTRE",
] as const;
export type TypeDocumentCommandeValue = (typeof TYPES_DOCUMENT_COMMANDE)[number] | "RAPPORT";

export const TYPE_DOCUMENT_COMMANDE_LABELS: Record<TypeDocumentCommandeValue, string> = {
  BC_SIGNE: "Bon de commande signé (DG)",
  PROFORMA_FOURNISSEUR: "Proforma fournisseur",
  BAT_SIGNE: "BAT signé",
  BORDEREAU_LIVRAISON: "Bordereau de livraison signé",
  ATTESTATION_SERVICE_FAIT: "Attestation de service fait",
  FACTURE: "Facture",
  RAPPORT: "Rapport (ancien)",
  AUTRE: "Autre document",
};

/** Libellé affiché d'une pièce : son type, précisé par le libellé pour « Autre ». */
export function libellePiece(d: { kind: string; libelle?: string | null }): string {
  const type = TYPE_DOCUMENT_COMMANDE_LABELS[d.kind as TypeDocumentCommandeValue] ?? d.kind;
  return d.libelle ? (d.kind === "AUTRE" ? d.libelle : `${type} — ${d.libelle}`) : type;
}

/** Statuts suivants autorisés d'un bon de commande (aucun retour en arrière). VALIDEE = signé par la DG. */
export const TRANSITIONS_COMMANDE: Record<string, readonly string[]> = {
  BROUILLON: ["VALIDEE", "ANNULEE"],
  VALIDEE: ["LIVREE", "ANNULEE"],
  LIVREE: [],
  PAYEE: [], // posé automatiquement au dernier paiement (jamais à la main)
  ANNULEE: [],
};

export const NATURE_DEPENSE_LABELS: Record<string, string> = {
  NORMALE: "Dépense",
  AVANCE: "Avance",
  SOLDE: "Solde",
};

export interface EtatLiasse {
  bcSigne: boolean;
  proformaFournisseur: boolean;
  bat: boolean; // facultatif
  livraison: boolean; // bordereau signé OU attestation de service fait
  facture: boolean;
  /** Pièces requises pour le solde présentes : BC signé, livraison, facture. */
  complete: boolean;
  /** Pièces attendues présentes (BC signé, proforma fournisseur, livraison, facture), sur NB_PIECES_ATTENDUES. */
  nbPieces: number;
  /** Pièces requises pour le solde qui manquent (messages de blocage). */
  manquantes: string[];
  /** Toutes les pièces attendues qui manquent (y compris la proforma fournisseur) : rappels en rouge. */
  aJoindre: string[];
}

export const NB_PIECES_ATTENDUES = 4;

export function etatLiasse(
  documents: { kind: string }[],
  factures: { pieceJointe: string | null; status?: string }[] = []
): EtatLiasse {
  const a = (kind: string) => documents.some((d) => d.kind === kind);
  const bcSigne = a("BC_SIGNE");
  const proformaFournisseur = a("PROFORMA_FOURNISSEUR");
  const bat = a("BAT_SIGNE");
  const livraison = a("BORDEREAU_LIVRAISON") || a("ATTESTATION_SERVICE_FAIT");
  const facture = a("FACTURE") || factures.some((f) => !!f.pieceJointe && f.status !== "ANNULEE");
  const manquantes = [
    !bcSigne && "bon de commande signé",
    !livraison && "bordereau de livraison signé ou attestation de service fait",
    !facture && "facture",
  ].filter(Boolean) as string[];
  const aJoindre = [
    !bcSigne && "bon de commande signé",
    !proformaFournisseur && "proforma fournisseur",
    !livraison && "bordereau de livraison signé ou attestation de service fait",
    !facture && "facture",
  ].filter(Boolean) as string[];
  return {
    bcSigne,
    proformaFournisseur,
    bat,
    livraison,
    facture,
    complete: manquantes.length === 0,
    nbPieces: NB_PIECES_ATTENDUES - aJoindre.length,
    manquantes,
    aJoindre,
  };
}

/** Somme payée sur un BC (dépenses non annulées). */
export function payeSurCommande(depenses: { montant: number | string | { toString(): string }; annuleeAt?: Date | string | null }[]): number {
  return depenses.filter((d) => !d.annuleeAt).reduce((s, d) => s + Number(d.montant), 0);
}

// ── Lignes de produit d'un bon de commande : part, payé, reste ─────────────────────────────────
// La part d'une ligne dans le montant net du bon = montant net × prix total de la ligne / total HT
// (TVA et AIB répartis au même prorata). Le payé vient des imputations non annulées.

export interface LigneCommandePart {
  id: string;
  designation: string;
  part: number;
  paye: number;
  reste: number;
}

const arrondi = (n: number) => Math.round(n * 100) / 100;

export function partsLignesCommande(c: {
  montantNet: number | string | { toString(): string };
  totalHT: number | string | { toString(): string };
  lignes: { id: string; designation: string; prixTotal: number | string | { toString(): string } }[];
  imputations: { ligneCommandeId: string; montant: number | string | { toString(): string }; annuleeAt?: Date | string | null }[];
}): LigneCommandePart[] {
  const net = Number(c.montantNet);
  const ht = Number(c.totalHT);
  let cumul = 0;
  return c.lignes.map((l, i) => {
    const derniere = i === c.lignes.length - 1;
    const part = derniere ? arrondi(net - cumul) : arrondi(ht > 0 ? (net * Number(l.prixTotal)) / ht : net / c.lignes.length);
    cumul += part;
    const paye = c.imputations
      .filter((x) => x.ligneCommandeId === l.id && !x.annuleeAt)
      .reduce((s, x) => s + Number(x.montant), 0);
    return { id: l.id, designation: l.designation, part, paye: arrondi(paye), reste: arrondi(part - paye) };
  });
}

/**
 * Répartit un paiement « tout le bon » sur les lignes de produit, au prorata de leur reste (une
 * ligne déjà soldée ne reçoit rien). La dernière ligne servie absorbe l'arrondi : la somme est exacte.
 */
export function repartirAuProrata(montant: number, parts: LigneCommandePart[]): { ligneCommandeId: string; montant: number }[] {
  const servies = parts.filter((p) => p.reste > 0.004);
  const resteTotal = servies.reduce((s, p) => s + p.reste, 0);
  if (servies.length === 0 || resteTotal <= 0) return [];
  let cumul = 0;
  return servies.map((p, i) => {
    const m = i === servies.length - 1 ? arrondi(montant - cumul) : arrondi((montant * p.reste) / resteTotal);
    cumul += m;
    return { ligneCommandeId: p.id, montant: m };
  });
}

// ── Lignes de budget d'un bon de commande ──────────────────────────────────────────────────────
// Règle du 2026-12-10 : un bon peut être réparti sur plusieurs lignes d'un MÊME budget, un même
// produit aussi (part H.T. de chaque produit sur chaque ligne). Une « part » = un produit × une ligne
// de budget. Sa part nette = montant net × part H.T. / total H.T. (TVA et AIB au même prorata, la
// dernière part absorbe l'arrondi). Le payé d'une part vient des imputations de ce produit sur cette
// ligne (ancien paiement sans ligne : compté sur la première ligne du produit).

type Nombre = number | string | { toString(): string };

export interface PartBudgetCommande {
  ligneCommandeId: string;
  designation: string;
  /** Ligne de budget de la part (null : bon sans budget). */
  ligneBudgetId: string | null;
  part: number;
  paye: number;
  reste: number;
}

export function partsBudgetCommande(c: {
  montantNet: Nombre;
  totalHT: Nombre;
  /** Ligne du bon : finance les produits sans répartition (bon sans budget : null). */
  ligneBudgetId: string | null;
  lignes: { id: string; designation: string; prixTotal: Nombre; budgets?: { ligneBudgetId: string; montantHT: Nombre }[] }[];
  imputations: { ligneCommandeId: string; ligneBudgetId?: string | null; montant: Nombre; annuleeAt?: Date | string | null }[];
}): PartBudgetCommande[] {
  const net = Number(c.montantNet);
  const ht = Number(c.totalHT);
  const unites = [...c.lignes]
    .sort((a, b) => a.id.localeCompare(b.id))
    .flatMap((l) => {
      const budgets = l.budgets && l.budgets.length > 0 ? l.budgets : [{ ligneBudgetId: c.ligneBudgetId, montantHT: l.prixTotal }];
      return budgets.map((b, k) => ({ l, ligneBudgetId: b.ligneBudgetId, ht: Number(b.montantHT), premiere: k === 0 }));
    });
  let cumul = 0;
  return unites.map((u, i) => {
    const derniere = i === unites.length - 1;
    const part = derniere ? arrondi(net - cumul) : arrondi(ht > 0 ? (net * u.ht) / ht : net / unites.length);
    cumul += part;
    const paye = c.imputations
      .filter((x) => !x.annuleeAt && x.ligneCommandeId === u.l.id && (x.ligneBudgetId ? x.ligneBudgetId === u.ligneBudgetId : u.premiere))
      .reduce((s, x) => s + Number(x.montant), 0);
    return { ligneCommandeId: u.l.id, designation: u.l.designation, ligneBudgetId: u.ligneBudgetId, part, paye: arrondi(paye), reste: arrondi(part - paye) };
  });
}

export interface PartLigneBudget {
  ligneBudgetId: string;
  part: number;
  paye: number;
  reste: number;
  parts: PartBudgetCommande[];
}

/** Parts du bon regroupées par ligne de budget (ordre de première apparition). Parts sans ligne ignorées. */
export function partsParLigneBudget(parts: PartBudgetCommande[]): PartLigneBudget[] {
  const map = new Map<string, PartLigneBudget>();
  for (const p of parts) {
    if (!p.ligneBudgetId) continue;
    const g = map.get(p.ligneBudgetId) ?? { ligneBudgetId: p.ligneBudgetId, part: 0, paye: 0, reste: 0, parts: [] };
    g.part = arrondi(g.part + p.part);
    g.paye = arrondi(g.paye + p.paye);
    g.reste = arrondi(g.reste + p.reste);
    g.parts.push(p);
    map.set(p.ligneBudgetId, g);
  }
  return [...map.values()];
}

/**
 * Montant net d'un futur bon par ligne de budget, avant son enregistrement (contrôle de ce qui reste à
 * engager). Les produits reçoivent un identifiant d'ordre (ordre de saisie).
 */
export function montantsParLigneBudget(
  montantNet: number,
  lignes: { prixTotal: number; budgets: { ligneBudgetId: string; montantHT: number }[] }[]
): { ligneBudgetId: string; montant: number }[] {
  const totalHT = lignes.reduce((s, l) => s + l.prixTotal, 0);
  const parts = partsBudgetCommande({
    montantNet,
    totalHT,
    ligneBudgetId: null,
    lignes: lignes.map((l, i) => ({ id: String(i).padStart(6, "0"), designation: "", prixTotal: l.prixTotal, budgets: l.budgets })),
    imputations: [],
  });
  return partsParLigneBudget(parts).map((g) => ({ ligneBudgetId: g.ligneBudgetId, montant: g.part }));
}

/**
 * Répartit un paiement entre des parts, au prorata de leur reste (une part soldée ne reçoit rien). La
 * dernière servie absorbe l'arrondi : la somme est exacte.
 */
function repartirSurRestes<T extends { reste: number }>(montant: number, items: T[]): { item: T; montant: number }[] {
  const servis = items.filter((p) => p.reste > 0.004);
  const resteTotal = servis.reduce((s, p) => s + p.reste, 0);
  if (servis.length === 0 || resteTotal <= 0) return [];
  let cumul = 0;
  return servis
    .map((p, i) => {
      const m = i === servis.length - 1 ? arrondi(montant - cumul) : arrondi((montant * p.reste) / resteTotal);
      cumul += m;
      return { item: p, montant: m };
    })
    .filter((r) => r.montant > 0.004);
}

/** Paiement réparti sur des parts (produit × ligne de budget) : une imputation par part servie. */
export function repartirSurParts(
  montant: number,
  parts: PartBudgetCommande[]
): { ligneCommandeId: string; ligneBudgetId: string | null; montant: number }[] {
  return repartirSurRestes(montant, parts).map((r) => ({ ligneCommandeId: r.item.ligneCommandeId, ligneBudgetId: r.item.ligneBudgetId, montant: r.montant }));
}

/** Paiement « tout le bon » réparti entre ses lignes de budget, au prorata de leur reste. */
export function repartirParLigneBudget(montant: number, groupes: PartLigneBudget[]): { ligneBudgetId: string; montant: number }[] {
  return repartirSurRestes(montant, groupes).map((r) => ({ ligneBudgetId: r.item.ligneBudgetId, montant: r.montant }));
}

/**
 * Bons de commande d'une ligne de budget (fiche budget, choix de ligne d'une dépense) : ceux dont une
 * part est financée par la ligne, plus les anciens bons entiers sur la ligne, sans doublon. Chacun avec
 * sa part sur CETTE ligne (`partLigne`, `resteLigne`) et `plusieursLignes` s'il est réparti.
 */
export function commandesDeLaLigne<
  C extends {
    id: string;
    montantNet: Nombre;
    totalHT: Nombre;
    ligneBudgetId: string | null;
    lignes: { id: string; designation: string; prixTotal: Nombre; budgets?: { ligneBudgetId: string; montantHT: Nombre }[] }[];
    imputations: { ligneCommandeId: string; ligneBudgetId?: string | null; montant: Nombre; annuleeAt?: Date | string | null }[];
  },
>(ligneId: string, commandes: C[]): (C & { partLigne: number; resteLigne: number; plusieursLignes: boolean })[] {
  const vus = new Map<string, C>();
  for (const c of commandes) if (!vus.has(c.id)) vus.set(c.id, c);
  return [...vus.values()].map((c) => {
    const groupes = partsParLigneBudget(partsBudgetCommande(c));
    const g = groupes.find((x) => x.ligneBudgetId === ligneId);
    return { ...c, partLigne: g?.part ?? 0, resteLigne: Math.max(g?.reste ?? 0, 0), plusieursLignes: groupes.length > 1 };
  });
}
