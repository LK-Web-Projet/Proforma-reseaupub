import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";

/**
 * Mots de passe de la connexion interne (docs/plan-auth-interne.md), chiffrés en bcrypt : le même
 * format que Clerk, ce qui permet de reprendre les mots de passe de son export sans que personne ne
 * change le sien.
 */

export const MOT_DE_PASSE_MIN = 8;
/** bcrypt ne lit que les 72 premiers octets : au-delà, la fin serait ignorée sans le dire. */
export const MOT_DE_PASSE_MAX_OCTETS = 72;
// Même coût que Clerk et CampTrack : environ 0,1 s par vérification.
const COUT = 10;

/** Message de refus d'un nouveau mot de passe, ou null s'il convient. */
export function refusMotDePasse(motDePasse: string): string | null {
  if (motDePasse.length < MOT_DE_PASSE_MIN) return `Le mot de passe doit contenir au moins ${MOT_DE_PASSE_MIN} caractères.`;
  if (Buffer.byteLength(motDePasse, "utf8") > MOT_DE_PASSE_MAX_OCTETS) return "Le mot de passe est trop long (72 caractères au plus, moins avec des accents).";
  if (!motDePasse.trim()) return "Le mot de passe ne peut pas être fait que d'espaces.";
  return null;
}

/** Hash bcrypt reconnu ($2a$, $2b$ ou $2y$, comme ceux de l'export Clerk). */
export function estHashBcrypt(hash: string | null | undefined): hash is string {
  return !!hash && /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash);
}

export async function chiffrerMotDePasse(motDePasse: string): Promise<string> {
  return bcrypt.hash(motDePasse, COUT);
}

// Hash d'un mot de passe que personne ne connaît : la vérification prend le même temps qu'un compte
// existe ou non (on ne devine pas les e-mails à la durée de la réponse).
const HASH_FACTICE = "$2b$10$zH6YNpEf5RhyMVg9bC2vuegfB5LUKVsJmUqgJ5PuOH6L5camYkmN6";

/** Vrai si le mot de passe correspond. Sans hash (compte pas encore repris) : toujours faux, en temps constant. */
export async function verifierMotDePasse(motDePasse: string, hash: string | null | undefined): Promise<boolean> {
  const cible = estHashBcrypt(hash) ? hash.replace(/^\$2y\$/, () => "$2b$") : HASH_FACTICE;
  const ok = await bcrypt.compare(motDePasse, cible);
  return ok && cible !== HASH_FACTICE;
}

// Sans caractères faciles à confondre (0/O, 1/l/I) : il est lu puis tapé par l'utilisateur.
const ALPHABET_PROVISOIRE = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Mot de passe provisoire (donné par l'admin, à changer à la connexion suivante) : 12 caractères. */
export function motDePasseProvisoire(): string {
  let mdp = "";
  for (let i = 0; i < 12; i++) mdp += ALPHABET_PROVISOIRE[randomInt(ALPHABET_PROVISOIRE.length)];
  return mdp;
}
