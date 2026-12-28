import { SignJWT, jwtVerify } from "jose";

/**
 * Jeton de session de la connexion interne (docs/plan-auth-interne.md), dans un cookie httpOnly.
 * Sans accès à la base : utilisable par le middleware. Il dit qui est connecté (session, compte) et ses
 * sections, pour le contrôle par page. Les routes relisent la session en base (lib/auth/session.ts) :
 * une session coupée l'est tout de suite pour elles.
 */

export const COOKIE_SESSION = "proforma_session";
/** Sans venir pendant ce temps : déconnecté. */
export const DUREE_SESSION_JOURS = 7;
/** Compte « connexion sans expiration » (agent IA) : session d'un an, renouvelée à l'usage. */
export const DUREE_SESSION_SANS_EXPIRATION_JOURS = 365;
/** Jeton réémis (sections à jour, échéance repoussée) quand il a plus de ce temps. */
export const RENOUVELER_APRES_SECONDES = 5 * 60;

const JOUR_S = 24 * 60 * 60;

export interface ContenuJeton {
  /** Id de la session (SessionUtilisateur). */
  sid: string;
  /** Id du compte (User). */
  uid: string;
  /** Sections autorisées (contrôle par page dans le middleware). */
  pages: string[];
  /** Mot de passe provisoire à changer avant d'aller plus loin. */
  changerMdp?: boolean;
}

export interface JetonLu extends ContenuJeton {
  /** Émis le (secondes). */
  iat: number;
  /** Expire le (secondes). */
  exp: number;
}

export function dureeSessionSecondes(sansExpiration: boolean): number {
  return (sansExpiration ? DUREE_SESSION_SANS_EXPIRATION_JOURS : DUREE_SESSION_JOURS) * JOUR_S;
}

function cle(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET manquant ou trop court (32 caractères au moins) : connexion impossible.");
  }
  return new TextEncoder().encode(secret);
}

export async function signerJeton(contenu: ContenuJeton, dureeSecondes: number, maintenant = Date.now()): Promise<string> {
  const iat = Math.floor(maintenant / 1000);
  return new SignJWT({ sid: contenu.sid, uid: contenu.uid, pages: contenu.pages, ...(contenu.changerMdp ? { changerMdp: true } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(iat)
    .setExpirationTime(iat + dureeSecondes)
    .sign(cle());
}

/** Contenu du jeton s'il est intact et pas expiré, sinon null. */
export async function lireJeton(jeton: string | null | undefined, maintenant = Date.now()): Promise<JetonLu | null> {
  if (!jeton) return null;
  // Hors du try : sans AUTH_SECRET, l'erreur doit se voir (et pas déconnecter tout le monde en silence).
  const secret = cle();
  try {
    const { payload } = await jwtVerify(jeton, secret, { algorithms: ["HS256"], currentDate: new Date(maintenant) });
    if (typeof payload.sid !== "string" || typeof payload.uid !== "string" || typeof payload.iat !== "number" || typeof payload.exp !== "number") return null;
    const pages = Array.isArray(payload.pages) ? payload.pages.filter((p): p is string => typeof p === "string") : [];
    return { sid: payload.sid, uid: payload.uid, pages, changerMdp: payload.changerMdp === true, iat: payload.iat, exp: payload.exp };
  } catch {
    return null;
  }
}

/** Vrai si le jeton doit être réémis (assez ancien). */
export function aRenouveler(jeton: Pick<JetonLu, "iat">, maintenant = Date.now()): boolean {
  return Math.floor(maintenant / 1000) - jeton.iat >= RENOUVELER_APRES_SECONDES;
}

/** Options du cookie de session. */
export function optionsCookie(dureeSecondes: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: dureeSecondes,
  };
}
