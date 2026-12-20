import { jourBenin } from "@/lib/cloturePeriode";

/**
 * Date de validité d'une proforma (offre valable jusqu'au jour indiqué, inclus).
 * Elle ne concerne que les proformas pas encore validées (Brouillon, Envoyée) : le jour suivant
 * leur date, elles sont archivées automatiquement (lib/archive-service.ts), avec une trace dans
 * l'historique. La date se garde à minuit UTC du jour choisi, comme la date de clôture.
 */
export const DUREE_VALIDITE_JOURS = 30;

/** Statuts pour lesquels la date de validité compte (offre en attente de réponse du client). */
export const STATUTS_EN_ATTENTE_CLIENT = ["Brouillon", "Envoyer"] as const;

export function enAttenteClient(statut: string): boolean {
  return (STATUTS_EN_ATTENTE_CLIENT as readonly string[]).includes(statut);
}

/** « AAAA-MM-JJ » → minuit UTC de ce jour, ou null si la date est invalide. */
export function lireJour(jour: string | null | undefined): Date | null {
  if (!jour || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) return null;
  const d = new Date(`${jour}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== jour ? null : d;
}

/** Date de validité par défaut : 30 jours après le jour donné (aujourd'hui par défaut, heure du Bénin). */
export function dateValiditeParDefaut(depuis: Date = new Date()): Date {
  const d = lireJour(jourBenin(depuis))!;
  d.setUTCDate(d.getUTCDate() + DUREE_VALIDITE_JOURS);
  return d;
}

/** Date de validité en vigueur (les proformas sans date valent 30 jours après leur création). */
export function validiteEffective(p: { dateValidite?: Date | string | null; dateCreation: Date | string }): Date {
  return p.dateValidite ? new Date(p.dateValidite) : dateValiditeParDefaut(new Date(p.dateCreation));
}

/** Vrai si le jour de validité est passé (le jour même, l'offre est encore valable). */
export function estExpiree(dateValidite: Date | string, maintenant: Date = new Date()): boolean {
  return jourBenin(new Date(dateValidite)) < jourBenin(maintenant);
}

/** Jour de validité au format « AAAA-MM-JJ » (pour un champ date). */
export function jourValidite(dateValidite: Date | string): string {
  return jourBenin(new Date(dateValidite));
}

/** « 19/01/2027 ». */
export function libelleJour(d: Date | string): string {
  return new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" });
}

/** Refus si la nouvelle date de validité est déjà passée, sinon null. */
export function refusDateValidite(d: Date | null): string | null {
  if (!d) return "Date de validité invalide.";
  if (estExpiree(d)) return "La date de validité ne peut pas être déjà passée.";
  return null;
}
