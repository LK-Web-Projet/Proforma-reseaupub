import { jourBenin } from "@/lib/cloturePeriode";
import { libelleJour, lireJour } from "@/lib/validiteProforma";

/**
 * Échéancier de paiement d'une proforma (écran et serveur) : tranches dans l'ordre, en pourcentage
 * du total TTC (somme = 100 %). Les encaissements remplissent les tranches dans l'ordre ; une tranche
 * dont l'échéance est passée sans être payée est « en retard ». Les dates se gardent à minuit UTC du
 * jour, comme la date de validité.
 */

export type TypeEcheance = "COMMANDE" | "JOURS_APRES_VALIDATION" | "FIN_PRESTATION" | "DATE_FIXE";

export const TYPES_ECHEANCE: { value: TypeEcheance; label: string }[] = [
  { value: "COMMANDE", label: "À la commande" },
  { value: "JOURS_APRES_VALIDATION", label: "X jours après validation" },
  { value: "FIN_PRESTATION", label: "Fin de prestation + X jours" },
  { value: "DATE_FIXE", label: "Date fixe" },
];

// Type (et non interface) : la copie d'un échéancier s'enregistre telle quelle dans l'historique (JSON).
export type Echeance = {
  libelle: string;
  pourcentage: number;
  type: TypeEcheance;
  jours: number;
  /** « AAAA-MM-JJ » pour une date fixe, sinon null. */
  dateFixe: string | null;
};

export const MAX_TRANCHES = 6;
/** Écart toléré (FCFA) : en dessous, une tranche est considérée comme payée. */
const TOLERANCE = 1;

/** Échéancier tiré du seul pourcentage d'acompte (proformas d'avant l'échéancier, nouvelle proforma). */
export function echeancierParDefaut(acompte: number | null | undefined): Echeance[] {
  const a = Number(acompte) || 0;
  if (a >= 100) return [{ libelle: "Paiement intégral", pourcentage: 100, type: "COMMANDE", jours: 0, dateFixe: null }];
  if (a <= 0) return [{ libelle: "Paiement", pourcentage: 100, type: "FIN_PRESTATION", jours: 0, dateFixe: null }];
  return [
    { libelle: "Acompte", pourcentage: a, type: "COMMANDE", jours: 0, dateFixe: null },
    { libelle: "Solde", pourcentage: 100 - a, type: "FIN_PRESTATION", jours: 0, dateFixe: null },
  ];
}

/** Lignes de la base (ou du JSON reçu) → échéancier propre. */
export function lireEcheancier(
  lignes: { libelle: string; pourcentage: unknown; type: string; jours?: number | null; dateFixe?: Date | string | null; ordre?: number }[]
): Echeance[] {
  return [...lignes]
    .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
    .map((l) => ({
      libelle: String(l.libelle ?? "").trim(),
      pourcentage: Math.round(Number(l.pourcentage) * 100) / 100,
      type: l.type as TypeEcheance,
      jours: Math.max(0, Math.round(Number(l.jours) || 0)),
      // Date de la base (minuit UTC) ou « AAAA-MM-JJ » / date ISO reçue de l'écran : on garde le jour.
      dateFixe: l.type === "DATE_FIXE" && l.dateFixe ? (l.dateFixe instanceof Date ? jourBenin(l.dateFixe) : String(l.dateFixe).slice(0, 10)) : null,
    }));
}

/** Message de refus si l'échéancier n'est pas valable, sinon null. */
export function refusEcheancier(e: Echeance[]): string | null {
  if (e.length === 0) return "L'échéancier doit avoir au moins une tranche.";
  if (e.length > MAX_TRANCHES) return `L'échéancier ne peut pas dépasser ${MAX_TRANCHES} tranches.`;
  for (const [i, t] of e.entries()) {
    const n = `Tranche ${i + 1}`;
    if (!t.libelle) return `${n} : donnez-lui un nom (ex. Acompte, Solde).`;
    if (!TYPES_ECHEANCE.some((x) => x.value === t.type)) return `${n} : type d'échéance inconnu.`;
    if (!(t.pourcentage > 0) || t.pourcentage > 100) return `${n} : le pourcentage doit être entre 0 et 100.`;
    if (!Number.isInteger(t.jours) || t.jours < 0 || t.jours > 365) return `${n} : le nombre de jours doit être entre 0 et 365.`;
    if (t.type === "DATE_FIXE" && !lireJour(t.dateFixe)) return `${n} : choisissez la date de l'échéance.`;
  }
  const total = e.reduce((s, t) => s + t.pourcentage, 0);
  if (Math.abs(total - 100) > 0.01) return `Le total des tranches doit faire 100 % (actuellement ${arrondi(total)} %).`;
  return null;
}

/** Clé de comparaison (détecter un changement). */
export function cleEcheancier(e: Echeance[]): string {
  return e.map((t) => [t.libelle, t.pourcentage, t.type, t.type === "DATE_FIXE" ? 0 : t.jours, t.dateFixe ?? ""].join("|")).join("\n");
}

/** Pourcentage payé à la commande (repris dans l'ancien champ « acompte » de la proforma). */
export function acompteDe(e: Echeance[]): number {
  return Math.round(e.filter((t) => t.type === "COMMANDE").reduce((s, t) => s + t.pourcentage, 0));
}

const arrondi = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number) => `${arrondi(n).toLocaleString("fr-FR")} %`;

/** « À la commande », « 30 jours après validation », « À la fin de la prestation », « Le 15/02/2027 ». */
export function libelleEcheance(t: Pick<Echeance, "type" | "jours" | "dateFixe">): string {
  switch (t.type) {
    case "COMMANDE":
      return "À la commande";
    case "JOURS_APRES_VALIDATION":
      return t.jours > 0 ? `${t.jours} jours après validation` : "À la validation";
    case "FIN_PRESTATION":
      return t.jours > 0 ? `${t.jours} jours après la fin de prestation` : "À la fin de la prestation";
    case "DATE_FIXE":
      return t.dateFixe ? `Le ${libelleJour(lireJour(t.dateFixe)!)}` : "Date à choisir";
  }
}

const plusJours = (d: Date, n: number) => {
  const j = lireJour(jourBenin(d))!;
  j.setUTCDate(j.getUTCDate() + n);
  return j;
};

/** Date d'échéance d'une tranche, ou null si elle n'est pas encore connue (pas validée, fin de prestation non saisie). */
export function dateEcheance(t: Echeance, p: { dateValidation?: Date | string | null; dateFinPrestation?: Date | string | null }): Date | null {
  switch (t.type) {
    case "COMMANDE":
      return p.dateValidation ? plusJours(new Date(p.dateValidation), 0) : null;
    case "JOURS_APRES_VALIDATION":
      return p.dateValidation ? plusJours(new Date(p.dateValidation), t.jours) : null;
    case "FIN_PRESTATION":
      return p.dateFinPrestation ? plusJours(new Date(p.dateFinPrestation), t.jours) : null;
    case "DATE_FIXE":
      return lireJour(t.dateFixe);
  }
}

export type StatutTranche = "PAYEE" | "PARTIELLE" | "A_VENIR" | "EN_RETARD" | "A_PRECISER";

export const STATUTS_TRANCHE: Record<StatutTranche, { label: string; couleur: string }> = {
  PAYEE: { label: "Payée", couleur: "bg-green-100 text-green-700" },
  PARTIELLE: { label: "Payée en partie", couleur: "bg-blue-100 text-blue-700" },
  A_VENIR: { label: "À venir", couleur: "bg-slate-100 text-slate-700" },
  EN_RETARD: { label: "En retard", couleur: "bg-red-100 text-red-700" },
  A_PRECISER: { label: "Date à préciser", couleur: "bg-amber-100 text-amber-700" },
};

export interface TrancheCalculee extends Echeance {
  montant: number;
  paye: number;
  reste: number;
  date: Date | null;
  statut: StatutTranche;
  joursRetard: number;
}

/** Statuts pour lesquels un retard compte (proforma acceptée par le client, pas soldée). */
const STATUTS_EXIGIBLES = ["Valider", "Payer"];

/**
 * Montant, part payée, date et état de chaque tranche. Ce qui a été encaissé (total TTC − reste à payer)
 * remplit les tranches dans l'ordre ; la dernière tranche absorbe les arrondis.
 */
export function calculerEcheancier(
  e: Echeance[],
  p: { totalTTC: unknown; resteAPayer: unknown; statut: string; dateValidation?: Date | string | null; dateFinPrestation?: Date | string | null },
  maintenant: Date = new Date()
): TrancheCalculee[] {
  const total = Number(p.totalTTC) || 0;
  let encaisse = Math.max(0, total - (Number(p.resteAPayer) || 0));
  if (p.statut === "Solde") encaisse = total;
  const aujourdhui = jourBenin(maintenant);
  let cumul = 0;
  return e.map((t, i) => {
    const montant = i === e.length - 1 ? arrondi(total - cumul) : Math.round((total * t.pourcentage) / 100);
    cumul += montant;
    const paye = Math.min(montant, encaisse);
    encaisse -= paye;
    const reste = arrondi(montant - paye);
    const date = dateEcheance(t, p);
    const joursRetard = date ? Math.round((Date.parse(`${aujourdhui}T00:00:00Z`) - date.getTime()) / 86_400_000) : 0;
    const statut: StatutTranche =
      reste <= TOLERANCE
        ? "PAYEE"
        : STATUTS_EXIGIBLES.includes(p.statut) && date && joursRetard > 0
          ? "EN_RETARD"
          : !date
            ? "A_PRECISER"
            : paye > 0
              ? "PARTIELLE"
              : "A_VENIR";
    return { ...t, montant, paye, reste: reste <= TOLERANCE ? 0 : reste, date, statut, joursRetard: statut === "EN_RETARD" ? joursRetard : 0 };
  });
}

/** Phrase des conditions de paiement du PDF (« Acompte de 50 % à la commande, soit 100 300 XOF — … »). */
export function texteEcheancierPdf(tranches: TrancheCalculee[], devise: string, format: (n: number) => string): string {
  const quand = (t: TrancheCalculee) => {
    switch (t.type) {
      case "COMMANDE":
        return "à la commande (condition de démarrage)";
      case "JOURS_APRES_VALIDATION":
        return t.jours > 0 ? `à ${t.jours} jours après la validation du devis` : "à la validation du devis";
      case "FIN_PRESTATION":
        return t.jours > 0 ? `à ${t.jours} jours après la fin de la prestation (rapport d'exécution)` : "à la fin de la prestation (sur rapport d'exécution)";
      case "DATE_FIXE":
        return t.dateFixe ? `au plus tard le ${libelleJour(lireJour(t.dateFixe)!)}` : "";
    }
  };
  return tranches.map((t) => `${t.libelle} de ${pct(t.pourcentage)} ${quand(t)}, soit ${format(t.montant)} ${devise}`).join(" — ") + ".";
}

// ─── Encaissements attendus (Rapports) : types communs à l'écran et au serveur ─────────────────

export const PERIODES_ATTENDUES = [
  { cle: "retard", libelle: "En retard" },
  { cle: "j30", libelle: "Dans les 30 jours" },
  { cle: "j60", libelle: "31 à 60 jours" },
  { cle: "j90", libelle: "61 à 90 jours" },
  { cle: "plus", libelle: "Au-delà de 90 jours" },
  { cle: "aPreciser", libelle: "Date à préciser" },
] as const;
export type ClePeriode = (typeof PERIODES_ATTENDUES)[number]["cle"];

export interface TrancheAttendue {
  proformaId: string;
  numero: string;
  objet: string;
  libelle: string;
  echeance: string;
  date: string | null;
  joursRetard: number;
  reste: number;
  periode: ClePeriode;
}

export interface ClientAttendu extends Record<ClePeriode, number> {
  id: string;
  nom: string;
  total: number;
  tranches: TrancheAttendue[];
}

export interface EncaissementsAttendus {
  dateArret: string;
  clients: ClientAttendu[];
  totaux: Record<ClePeriode, number> & { total: number };
}
