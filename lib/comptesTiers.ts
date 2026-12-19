/** Créances et dettes par ancienneté : types et tranches communs à l'écran et au serveur. */

export const TRANCHES = [
  { cle: "t0", libelle: "0 à 30 jours", max: 30 },
  { cle: "t31", libelle: "31 à 60 jours", max: 60 },
  { cle: "t61", libelle: "61 à 90 jours", max: 90 },
  { cle: "t91", libelle: "Plus de 90 jours", max: Infinity },
] as const;
export type CleTranche = (typeof TRANCHES)[number]["cle"];

export const trancheDe = (jours: number): CleTranche => TRANCHES.find((t) => jours <= t.max)!.cle;

export interface PieceDue {
  id: string;
  href: string;
  numero: string;
  objet: string;
  /** Date d'où part l'ancienneté (AAAA-MM-JJ). */
  date: string;
  jours: number;
  total: number;
  reste: number;
  tranche: CleTranche;
}

export interface CompteTiers extends Record<CleTranche, number> {
  id: string;
  nom: string;
  total: number;
  pieces: PieceDue[];
}

export interface BalanceAgee {
  type: "clients" | "prestataires";
  dateArret: string;
  comptes: CompteTiers[];
  totaux: Record<CleTranche, number> & { total: number };
}
