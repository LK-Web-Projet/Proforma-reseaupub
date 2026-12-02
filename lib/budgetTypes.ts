// Types de budget — libellés et couleurs partagés par les écrans budget (aucune dépendance
// serveur : importable côté client). Voir l'enum TypeBudget dans prisma/schema.prisma.
// Ordre d'affichage (cartes du formulaire, filtres, rapports) : Mensuel, Campagne, Ponctuel, Tiers.
export const TYPE_BUDGET_VALUES = ['MENSUEL', 'CAMPAGNE', 'PONCTUEL', 'TIERS'] as const;
export type TypeBudgetValue = (typeof TYPE_BUDGET_VALUES)[number];

/**
 * Types qu'on ne peut pas choisir pour un NOUVEAU budget pour le moment (carte grisée, refus du
 * serveur). Les budgets déjà enregistrés de ce type restent consultables et peuvent être resoumis.
 */
export const TYPES_BUDGET_INDISPONIBLES: readonly TypeBudgetValue[] = ['TIERS'];

export function typeBudgetDisponible(type: string): boolean {
  return !(TYPES_BUDGET_INDISPONIBLES as readonly string[]).includes(type);
}

export const TYPE_BUDGET_META: Record<TypeBudgetValue, { label: string; description: string; className: string }> = {
  MENSUEL: {
    label: 'Mensuel',
    description: "Budget prévisionnel d'un service pour un mois (validé par l'administrateur).",
    className: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  PONCTUEL: {
    label: 'Ponctuel',
    description: 'Dépense interne imprévue (achat d’équipement, besoin non prévu au budget du mois…).',
    className: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  CAMPAGNE: {
    label: 'Campagne',
    description: 'Budget d’une campagne client : sa proforma liée, les dépenses lui sont imputées (validé par l’administrateur).',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  TIERS: {
    label: 'Tiers',
    description: 'Pour le compte d’une entreprise ou d’un client sans proforma (proforma facultative).',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
};

/**
 * Types de budget qui peuvent financer un bon de commande « Hors campagne » (validés et ouverts),
 * qu'ils soient liés à une proforma ou non. Pour en ouvrir un autre, l'ajouter ici : la liste
 * proposée et le contrôle du serveur suivent (lib/commandeFournisseurSuivi.ts).
 */
export const TYPES_BUDGET_BON_HORS_CAMPAGNE: TypeBudgetValue[] = ['MENSUEL', 'PONCTUEL'];

/**
 * Types toujours validés au niveau administrateur (« Valider les budgets mensuels, de campagne et
 * au-dessus du plafond »), quel que soit le montant. Les autres (ponctuel, tiers) peuvent l'être
 * par le rôle délégué jusqu'au plafond. Partagé par le serveur (lib/budgetAuth.ts) et l'écran.
 */
export const TYPES_VALIDATION_ADMIN: readonly TypeBudgetValue[] = ['MENSUEL', 'CAMPAGNE'];

export function typeValideParAdmin(type: string): boolean {
  return (TYPES_VALIDATION_ADMIN as readonly string[]).includes(type);
}

/**
 * Nom du receveur d'une dépense : facultatif pour les budgets mensuels et de campagne (la dépense
 * est déjà rattachée au service ou à la campagne), obligatoire pour les autres types.
 */
export const TYPES_RECEVEUR_FACULTATIF: readonly TypeBudgetValue[] = ['MENSUEL', 'CAMPAGNE'];

export function receveurObligatoire(type: string | null | undefined): boolean {
  return !(TYPES_RECEVEUR_FACULTATIF as readonly string[]).includes(type ?? '');
}

/** Libellé enregistré quand le receveur n'est pas indiqué (budget mensuel ou de campagne). */
export const RECEVEUR_NON_PRECISE = 'Non précisé';

export function typeBudgetLabel(type: string | null | undefined): string {
  return TYPE_BUDGET_META[type as TypeBudgetValue]?.label ?? 'Ponctuel';
}

// Catégories de dépense normalisées (enum CategorieDepense) — servent à comparer les budgets
// d'un mois à l'autre dans le rapport « Suivi budgétaire ».
export const CATEGORIE_DEPENSE_VALUES = [
  'CARBURANT',
  'TRANSPORT',
  'LOYER_CHARGES',
  'COMMUNICATION',
  'ABONNEMENT',
  'FOURNITURES',
  'EQUIPEMENT',
  'MAINTENANCE',
  'IMPRESSION',
  'PRESTATION',
  'SALAIRES',
  'COTISATION_CNSS',
  'PERSONNEL',
  'RESTAURATION',
  'AUTRE',
] as const;
export type CategorieDepenseValue = (typeof CATEGORIE_DEPENSE_VALUES)[number];

export const CATEGORIE_DEPENSE_LABELS: Record<CategorieDepenseValue, string> = {
  CARBURANT: 'Carburant',
  TRANSPORT: 'Transport / déplacements',
  LOYER_CHARGES: 'Loyer & charges (eau, électricité)',
  COMMUNICATION: 'Téléphone & internet',
  ABONNEMENT: 'Abonnements (IA, logiciels, outils en ligne…)',
  FOURNITURES: 'Fournitures de bureau',
  EQUIPEMENT: 'Équipement / matériel',
  MAINTENANCE: 'Entretien & réparations',
  IMPRESSION: 'Impression & supports',
  PRESTATION: 'Prestations / sous-traitance',
  SALAIRES: 'Salaires',
  COTISATION_CNSS: 'Cotisations CNSS (employés déclarés)',
  PERSONNEL: 'Primes, per diem, missions',
  RESTAURATION: 'Restauration',
  AUTRE: 'Autre',
};

export function categorieLabel(value: string | null | undefined): string {
  return value ? CATEGORIE_DEPENSE_LABELS[value as CategorieDepenseValue] ?? value : 'Non catégorisé';
}

/** Clé du groupe des anciennes lignes sans catégorie. */
export const SANS_CATEGORIE = 'SANS_CATEGORIE';

export const cleCategorie = (categorie: string | null | undefined): string => categorie || SANS_CATEGORIE;

export interface CategorieGroupee<L> {
  cle: string;
  label: string;
  lignes: L[];
}

/**
 * Lignes d'un budget rangées par catégorie (affichage et PDF ; rien n'est enregistré). L'ordre est
 * celui de la liste des catégories, puis les lignes sans catégorie : une décision ou une correction
 * ne déplace jamais un groupe. Dans un groupe : par département, puis par désignation.
 */
export function lignesParCategorie<L extends { categorie?: string | null; designation?: string; departement?: { nom: string } | null }>(
  lignes: readonly L[]
): CategorieGroupee<L>[] {
  const groupes = new Map<string, L[]>();
  for (const l of lignes) {
    const cle = cleCategorie(l.categorie);
    groupes.set(cle, [...(groupes.get(cle) ?? []), l]);
  }
  const rang = (cle: string) => {
    const i = (CATEGORIE_DEPENSE_VALUES as readonly string[]).indexOf(cle);
    return i >= 0 ? i : cle === SANS_CATEGORIE ? CATEGORIE_DEPENSE_VALUES.length + 1 : CATEGORIE_DEPENSE_VALUES.length;
  };
  return [...groupes.entries()]
    .sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b))
    .map(([cle, contenu]) => ({
      cle,
      label: categorieLabel(cle === SANS_CATEGORIE ? null : cle),
      lignes: [...contenu].sort(
        (a, b) =>
          Number(!a.departement) - Number(!b.departement) ||
          (a.departement?.nom ?? '').localeCompare(b.departement?.nom ?? '', 'fr') ||
          (a.designation ?? '').localeCompare(b.designation ?? '', 'fr')
      ),
    }));
}

/**
 * Totaux de lignes déjà suivies (fiche du budget), lignes retirées exclues. `reste` additionne le
 * reste de chaque ligne : il n'est pas partagé, une ligne ne peut pas utiliser celui d'une autre.
 */
export function totauxLignesBudget(
  lignes: readonly {
    statutValidation: string;
    demandeLigne: number;
    prevu: number;
    depassementApprouve: number;
    plafond: number;
    consomme: number;
    reste: number;
  }[]
) {
  const t = { nbLignes: 0, nbAccordees: 0, demande: 0, accorde: 0, depassement: 0, plafond: 0, consomme: 0, reste: 0 };
  for (const l of lignes) {
    if (l.statutValidation === 'RETIREE') continue;
    t.nbLignes += 1;
    if (l.statutValidation === 'ACCORDEE') t.nbAccordees += 1;
    t.demande += l.demandeLigne;
    t.accorde += l.prevu;
    t.depassement += l.depassementApprouve;
    t.plafond += l.plafond;
    t.consomme += l.consomme;
    t.reste += l.reste;
  }
  return t;
}

/** Montants saisis par catégorie (préparation et formulaire), sans les catégories à zéro. */
export function montantsParCategorie(lignes: readonly { montant: number; categorie?: string | null }[]): { cle: string; label: string; montant: number }[] {
  return lignesParCategorie(lignes)
    .map((g) => ({ cle: g.cle, label: g.label, montant: g.lignes.reduce((s, l) => s + l.montant, 0) }))
    .filter((x) => x.montant > 0);
}

// Les 6 moyens de paiement d'origine. Depuis le 2026-11-24 la liste est gérée en base (Finance →
// Moyens de paiement, lib/moyensPaiement.ts) : ces libellés ne servent plus que de repli quand la
// liste n'est pas chargée. L'ordre suit la procédure de paiement : espèces (petite caisse), MoMo
// (personnes), chèque / virement (entreprises), carte (achats en ligne).
export const MODE_PAIEMENT_VALUES = ['ESPECES', 'MOBILE_MONEY', 'CHEQUE', 'VIREMENT', 'CARTE', 'AUTRE'] as const;
export type ModePaiementValue = (typeof MODE_PAIEMENT_VALUES)[number];

export const MODE_PAIEMENT_LABELS: Record<ModePaiementValue, string> = {
  ESPECES: 'Espèces',
  MOBILE_MONEY: 'Mobile Money',
  CHEQUE: 'Chèque',
  VIREMENT: 'Virement bancaire',
  CARTE: 'Carte bancaire',
  AUTRE: 'Autre',
};

export const MODE_PAIEMENT_OPTIONS = MODE_PAIEMENT_VALUES.map((value) => ({ value, label: MODE_PAIEMENT_LABELS[value] }));

export function modePaiementLabel(value: string | null | undefined): string {
  if (!value) return '—';
  return MODE_PAIEMENT_LABELS[value as ModePaiementValue] ?? value;
}

/**
 * Total prévu par moyen de paiement (procédure, section 4 : « le total prévu par moyen de
 * paiement est connu dès le départ »). Une ligne sans moyen prend celui de la demande ; les
 * lignes retirées ne comptent pas. `accorde` = montant accordé (0 tant que la ligne ne l'est pas).
 * `moyens` (liste gérée, dans l'ordre d'affichage) donne les noms et l'ordre ; à défaut, les libellés
 * d'origine.
 */
export function totauxParModePaiement(
  lignes: { montant: number | string; modePaiement?: string | null; statutValidation?: string; montantAccorde?: number | string | null }[],
  modeParDefaut: string,
  moyens?: readonly { code: string; nom: string }[]
): { mode: string; label: string; demande: number; accorde: number }[] {
  const totaux = new Map<string, { demande: number; accorde: number }>();
  for (const l of lignes) {
    if (l.statutValidation === 'RETIREE') continue;
    const mode = l.modePaiement || modeParDefaut;
    const t = totaux.get(mode) ?? { demande: 0, accorde: 0 };
    t.demande += Number(l.montant);
    if (l.statutValidation === 'ACCORDEE') t.accorde += Number(l.montantAccorde ?? l.montant);
    totaux.set(mode, t);
  }
  const connus: readonly string[] = moyens && moyens.length > 0 ? moyens.map((m) => m.code) : MODE_PAIEMENT_VALUES;
  const ordre = [
    ...connus.filter((m) => totaux.has(m)),
    ...Array.from(totaux.keys()).filter((m) => !connus.includes(m)),
  ];
  const libelle = (mode: string) => moyens?.find((m) => m.code === mode)?.nom ?? modePaiementLabel(mode);
  return ordre.map((mode) => ({ mode, label: libelle(mode), ...totaux.get(mode)! }));
}
