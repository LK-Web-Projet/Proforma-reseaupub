/**
 * Débuts des messages ajoutés d'office au fil d'une ligne de budget (sans dépendance serveur :
 * l'écran s'en sert pour signaler une demande de modification en attente).
 */
export const PREFIXES_DISCUSSION = {
  CORRECTION: "Correction demandée : ",
  REDUCTION: "Montant réduit",
  RETRAIT: "Ligne retirée : ",
  DEMANDE_MODIFICATION: "Demande de modification : ",
} as const;

/** Une demande de modification attend-elle une réponse ? (aucun renvoi en correction depuis) */
export function modificationDemandee(commentaires: { contenu: string }[]): boolean {
  const derniers = commentaires.filter(
    (c) => c.contenu.startsWith(PREFIXES_DISCUSSION.DEMANDE_MODIFICATION) || c.contenu.startsWith(PREFIXES_DISCUSSION.CORRECTION)
  );
  return !!derniers.length && derniers[derniers.length - 1].contenu.startsWith(PREFIXES_DISCUSSION.DEMANDE_MODIFICATION);
}
