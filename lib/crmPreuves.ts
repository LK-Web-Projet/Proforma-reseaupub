/**
 * Preuves des échanges avec les clients (CRM). Sans l'interface officielle de WhatsApp Business,
 * l'application ne peut pas lire les conversations : elle garde donc ce qu'elle peut vérifier.
 *
 *   - « Capture jointe »  : une capture d'écran de la discussion (ou une photo) est attachée à l'activité ;
 *   - « Lancé depuis l'application » : le commercial a ouvert WhatsApp ou lancé l'appel depuis un bouton de
 *     l'application (heure et numéro enregistrés automatiquement) ;
 *   - « Déclaré » : l'échange est seulement noté à la main.
 *
 * Fichier utilisable côté écran et côté serveur (aucune dépendance à la base).
 */

/** Canaux dont l'ouverture depuis l'application est enregistrée. */
export const CANAUX_OUVERTURE = ["WHATSAPP", "APPEL"] as const;
export type CanalOuverture = (typeof CANAUX_OUVERTURE)[number];
export const estCanalOuverture = (t: string): t is CanalOuverture => (CANAUX_OUVERTURE as readonly string[]).includes(t);

/** Activités qui peuvent recevoir une capture ou une photo (toutes, sauf la note). */
export const acceptePreuve = (type: string) => type !== "NOTE";

export const MAX_PREUVES_PAR_ACTIVITE = 3;
export const TAILLE_MAX_PREUVE = 8 * 1024 * 1024; // 8 Mo
export const EXTENSIONS_PREUVE = ["jpg", "jpeg", "png", "webp", "heic", "heif", "pdf"] as const;

/**
 * Une ouverture (WhatsApp, appel) sans activité est rattachée tout seule à l'échange que le même commercial
 * note ensuite, s'il est du même canal, pour le même client, et noté dans ce délai.
 */
export const DELAI_RATTACHEMENT_HEURES = 12;

/** Compte rendu d'un échange fait : longueur minimale. */
export const MIN_POINT_ECHANGE = 15;

/**
 * Tout échange marqué fait (appel, WhatsApp, e-mail, rendez-vous, visite, relance) demande un compte rendu
 * d'au moins 15 caractères, sauf « Pas de réponse » (la note a sa propre règle). Au retour de WhatsApp ou
 * d'un appel lancé depuis l'application (trace donnée), le résultat est aussi obligatoire.
 * Renvoie le message de refus, ou null.
 */
export function refusPointEchange(a: {
  type?: string;
  statut?: string | null;
  resultat?: string | null;
  compteRendu?: string | null;
  ouvertureId?: string | null;
}): string | null {
  if (a.statut !== "FAITE" || a.type === "NOTE") return null;
  if (a.ouvertureId && !a.resultat) return "Choisissez le résultat de l'échange.";
  if (a.resultat === "PAS_DE_REPONSE") return null;
  if ((a.compteRendu ?? "").trim().length < MIN_POINT_ECHANGE) {
    return `Écrivez le compte rendu de l'échange : ce qui a été dit, ce que le client attend, la suite (${MIN_POINT_ECHANGE} caractères au moins).`;
  }
  return null;
}

export type NiveauPreuve = "CAPTURE" | "LANCE" | "DECLARE";

export const LIBELLES_NIVEAU_PREUVE: Record<NiveauPreuve, string> = {
  CAPTURE: "Capture jointe",
  LANCE: "Lancé depuis l'application",
  DECLARE: "Déclaré",
};

export const EXPLICATIONS_NIVEAU_PREUVE: Record<NiveauPreuve, string> = {
  CAPTURE: "Une capture d'écran ou une photo de l'échange est jointe.",
  LANCE: "WhatsApp ou l'appel a été ouvert depuis l'application (heure et numéro enregistrés), mais rien ne montre le contenu de l'échange.",
  DECLARE: "Échange seulement noté à la main : aucune trace ni capture.",
};

/**
 * Niveau de preuve d'une activité faite (null pour une activité prévue, annulée ou une note).
 * Une rencontre (rendez-vous, visite) sans photo est « déclarée ». Une relance faite par WhatsApp ou par
 * téléphone depuis l'application est « lancée » (la trace dit par quel canal).
 */
export function niveauPreuve(a: { type: string; statut: string; nbPreuves: number; nbOuvertures: number }): NiveauPreuve | null {
  if (a.statut !== "FAITE" || !acceptePreuve(a.type)) return null;
  if (a.nbPreuves > 0) return "CAPTURE";
  if (a.nbOuvertures > 0) return "LANCE";
  return "DECLARE";
}

/** Ouverture qui peut être rattachée à un échange noté à `noteLe` (même canal, délai, pas encore rattachée). */
export function ouvertureRattachable(
  o: { canal: string; createdAt: Date; activiteId: string | null },
  canal: string,
  noteLe: Date
): boolean {
  if (o.activiteId || o.canal !== canal) return false;
  const ecart = noteLe.getTime() - o.createdAt.getTime();
  return ecart >= 0 && ecart <= DELAI_RATTACHEMENT_HEURES * 3_600_000;
}

/** Extension d'un nom de fichier (minuscules, sans le point). */
export const extensionFichier = (nom: string) => (nom.includes(".") ? nom.split(".").pop()!.toLowerCase() : "");

/** Contrôle d'une capture envoyée : format et taille. Renvoie le message de refus, ou null. */
export function refusPreuve(f: { name: string; size: number }): string | null {
  if (!(EXTENSIONS_PREUVE as readonly string[]).includes(extensionFichier(f.name))) {
    return `« ${f.name} » : seules les images (JPG, PNG, WEBP, HEIC) et les PDF sont acceptés.`;
  }
  if (f.size <= 0) return `« ${f.name} » est vide.`;
  if (f.size > TAILLE_MAX_PREUVE) return `« ${f.name} » dépasse 8 Mo.`;
  return null;
}

/**
 * Lien qui ouvre WhatsApp. Sur tablette ou téléphone : l'application WhatsApp directement
 * (« whatsapp:// ») ; sur ordinateur : la page wa.me, qui propose WhatsApp Desktop ou WhatsApp Web.
 */
export function lienWhatsApp(numeroInternational: string, appli: boolean): string {
  return appli ? `whatsapp://send?phone=${numeroInternational}` : `https://wa.me/${numeroInternational}`;
}

/**
 * Sur Android : ouvre l'application WhatsApp (ou WhatsApp Business) directement ; si aucune n'est installée,
 * le navigateur se rabat tout seul sur la page wa.me.
 */
export function lienWhatsAppAndroid(numeroInternational: string): string {
  const repli = encodeURIComponent(`https://wa.me/${numeroInternational}`);
  return `intent://send?phone=${numeroInternational}#Intent;scheme=whatsapp;S.browser_fallback_url=${repli};end`;
}
