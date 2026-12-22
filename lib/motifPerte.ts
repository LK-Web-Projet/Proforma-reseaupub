/**
 * Motif de perte d'une proforma : demandé quand elle est archivée ou annulée sans avoir été soldée
 * (archiver une proforma soldée la range, ce n'est pas une perte). Sert au suivi des affaires perdues.
 * Fichier utilisable côté écran et côté serveur.
 */

export const MOTIFS_PERTE = ["PRIX", "DELAI", "CONCURRENT", "SANS_REPONSE", "ABANDON", "ERREUR", "AUTRE"] as const;
export type MotifPerte = (typeof MOTIFS_PERTE)[number];

export const LIBELLES_MOTIF_PERTE: Record<MotifPerte, string> = {
  PRIX: "Prix trop élevé",
  DELAI: "Délai ne convient pas",
  CONCURRENT: "Concurrent retenu",
  SANS_REPONSE: "Sans réponse du client",
  ABANDON: "Projet abandonné ou reporté",
  ERREUR: "Erreur ou doublon",
  AUTRE: "Autre",
};

/** Aide affichée sous le choix, et libellé du champ de précision. */
export const PRECISION_MOTIF_PERTE: Partial<Record<MotifPerte, string>> = {
  CONCURRENT: "Nom du concurrent (si connu)",
  AUTRE: "Précisez le motif",
};

export const PRECISION_MIN = 3;

export const libelleMotifPerte = (m: string | null | undefined) =>
  m ? LIBELLES_MOTIF_PERTE[m as MotifPerte] ?? m : "Non renseigné";

export const estMotifPerte = (m: unknown): m is MotifPerte => typeof m === "string" && (MOTIFS_PERTE as readonly string[]).includes(m);

/** Le passage de `actuel` à `cible` est-il une perte (motif demandé) ? */
export function perteDemandee(actuel: string, cible: string | null | undefined): boolean {
  if (!cible || cible === actuel) return false;
  if (cible === "Annuler") return true;
  // Archivée depuis Soldée : proforma terminée et payée, rangée.
  if (cible === "Archiver") return actuel !== "Solde" && actuel !== "Annuler";
  return false;
}

/** Message de refus si le motif donné n'est pas complet, sinon null. */
export function refusMotifPerte(motif: unknown, precision: string | null | undefined): string | null {
  if (!estMotifPerte(motif)) return "Choisissez le motif de la perte.";
  if (motif === "AUTRE" && (precision ?? "").trim().length < PRECISION_MIN) return "Précisez le motif (3 caractères au moins).";
  return null;
}

/** « Concurrent retenu (Agence X) » */
export function resumeMotifPerte(motif: string | null | undefined, precision: string | null | undefined): string {
  const p = (precision ?? "").trim();
  return p ? `${libelleMotifPerte(motif)} (${p})` : libelleMotifPerte(motif);
}
