/**
 * Versions d'une proforma (écran et serveur). Tant que le client n'a pas vu la proforma, on la corrige
 * librement. Une fois envoyée (e-mail, statut « Envoyée ») ou validée, toute modification du contenu
 * chiffré crée une nouvelle version (v2, v3…) avec un motif ; l'ancienne est copiée dans l'historique
 * (PDF téléchargeable) et la proforma repasse en brouillon, à renvoyer ou faire valider de nouveau.
 */

/** « RP-PRO-26/12-0191 », puis « RP-PRO-26/12-0191 v2 » à partir de la deuxième version. */
export function numeroAvecVersion(numero: string, version?: number | null): string {
  return version && version > 1 ? `${numero} v${version}` : numero;
}

/** Vrai si une modification du contenu doit créer une nouvelle version. */
export function versionVueParLeClient(p: { statut: string; versionPartagee?: boolean | null }): boolean {
  return !!p.versionPartagee || p.statut === "Envoyer" || p.statut === "Valider";
}

export const MOTIF_REVISION_MIN = 3;
