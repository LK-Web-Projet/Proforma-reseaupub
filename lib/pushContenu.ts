/**
 * Notifications sur l'appareil (PWA) : contenu envoyé et règles simples, sans dépendance au serveur
 * (testées dans tests/push.test.ts). L'envoi est dans lib/push.ts, l'affichage dans public/sw.js.
 */

/** Durée pendant laquelle le service de notifications garde un message pour un appareil éteint ou sans réseau. */
export const DUREE_CONSERVATION_S = 24 * 3600;

/** Au-delà de ce nombre d'échecs d'envoi d'affilée (hors abonnement périmé), l'abonnement est retiré. */
export const ECHECS_MAX = 5;

export interface ChargePush {
  titre: string;
  message: string;
  /** Chemin interne ouvert au toucher (jamais une adresse extérieure). */
  lien: string;
  /** Regroupe les notifications d'une même chose : une nouvelle remplace l'ancienne. */
  tag?: string;
  /** Nombre de non lues, pour la pastille de l'icône. */
  nonLues?: number;
  envoyeLe: number;
}

/** Garde un chemin interne (« /client/123 ») ; toute autre adresse mène à la page des notifications. */
export function lienInterne(lien: string | null | undefined): string {
  const l = (lien ?? "").trim();
  if (!l.startsWith("/") || l.startsWith("//") || l.startsWith("/\\") || l.length > 500) return "/notifications";
  return l;
}

const couper = (t: string, max: number) => {
  const net = t.replace(/\s+/g, " ").trim();
  return net.length > max ? `${net.slice(0, max - 1)}…` : net;
};

/** Contenu d'une notification : textes raccourcis (les appareils coupent vite), lien interne. */
export function construireCharge(n: { titre: string; message: string; lien?: string | null; tag?: string; nonLues?: number }, maintenant = Date.now()): ChargePush {
  return {
    titre: couper(n.titre, 80) || "Reseaupub",
    message: couper(n.message, 240),
    lien: lienInterne(n.lien),
    ...(n.tag ? { tag: n.tag.slice(0, 64) } : {}),
    ...(typeof n.nonLues === "number" ? { nonLues: Math.max(0, Math.floor(n.nonLues)) } : {}),
    envoyeLe: maintenant,
  };
}

/** L'abonnement est périmé (appareil désabonné, application désinstallée) : on le supprime. */
export const abonnementPerime = (statut: number | undefined) => statut === 404 || statut === 410;

/** Nom lisible de l'appareil, d'après le navigateur (affiché dans la liste « Mes appareils »). */
export function nomAppareil(ua: string | null | undefined): string {
  const u = ua ?? "";
  const systeme = /iPad/.test(u)
    ? "iPad"
    : /iPhone/.test(u)
      ? "iPhone"
      : /Android/.test(u)
        ? /Mobile/.test(u)
          ? "Téléphone Android"
          : "Tablette Android"
        : /Windows/.test(u)
          ? "PC Windows"
          : /Macintosh|Mac OS X/.test(u)
            ? "Mac"
            : /Linux/.test(u)
              ? "Linux"
              : "Appareil";
  const navigateur = /Edg\//.test(u)
    ? "Edge"
    : /SamsungBrowser/.test(u)
      ? "Samsung Internet"
      : /OPR\/|Opera/.test(u)
        ? "Opera"
        : /Firefox\//.test(u)
          ? "Firefox"
          : /Chrome\//.test(u)
            ? "Chrome"
            : /Safari\//.test(u)
              ? "Safari"
              : "";
  return navigateur ? `${systeme} · ${navigateur}` : systeme;
}
