import prisma from "@/lib/prisma";
import { isPageKey } from "@/lib/permissions";
import { aRenouveler, dureeSessionSecondes, lireJeton, signerJeton, type JetonLu } from "@/lib/auth/jeton";

/**
 * Sessions de la connexion interne (docs/plan-auth-interne.md). Une ligne SessionUtilisateur par
 * connexion ; le cookie porte un jeton signé (lib/auth/jeton.ts) avec l'id de la session.
 * - ouvrirSession : après un mot de passe juste.
 * - lireSession : à chaque route ; refuse une session coupée, expirée ou d'un compte désactivé, et
 *   repousse l'échéance à l'usage (7 jours sans venir, ou 1 an pour un compte sans expiration).
 * - fermerSession / fermerSessionsDuCompte : déconnexion, compte désactivé, mot de passe changé.
 */

const ACTIVITE_MIN_MS = 5 * 60 * 1000;

interface Origine {
  ip?: string | null;
  appareil?: string | null;
  /** Faux quand la session remplace celle en cours (mot de passe changé) : ce n'est pas une nouvelle connexion. */
  nouvelleConnexion?: boolean;
}

async function pagesDuCompte(userId: string): Promise<string[]> {
  const pages = await prisma.rolePage.findMany({ where: { role: { users: { some: { id: userId } } } }, select: { page: true } });
  return pages.map((p) => p.page).filter(isPageKey);
}

/** Nouvelle session pour ce compte : jeton à mettre dans le cookie, et sa durée. */
export async function ouvrirSession(
  user: { id: string; sessionSansExpiration: boolean; doitChangerMotDePasse: boolean },
  origine: Origine = {},
  maintenant = Date.now()
): Promise<{ jeton: string; dureeSecondes: number }> {
  const dureeSecondes = dureeSessionSecondes(user.sessionSansExpiration);
  const [session, pages] = await Promise.all([
    prisma.sessionUtilisateur.create({
      data: {
        userId: user.id,
        expireLe: new Date(maintenant + dureeSecondes * 1000),
        ip: origine.ip?.slice(0, 100) ?? null,
        appareil: origine.appareil?.slice(0, 300) ?? null,
      },
      select: { id: true },
    }),
    pagesDuCompte(user.id),
  ]);
  if (origine.nouvelleConnexion !== false) {
    // La dernière connexion devient la précédente (page Profil : repérer une connexion qui ne vient pas de soi).
    await prisma.$executeRaw`UPDATE "User" SET "connexionPrecedente" = "derniereConnexion", "derniereConnexion" = ${new Date(maintenant)} WHERE "id" = ${user.id}`;
  }
  const jeton = await signerJeton({ sid: session.id, uid: user.id, pages, changerMdp: user.doitChangerMotDePasse }, dureeSecondes, maintenant);
  return { jeton, dureeSecondes };
}

export interface SessionLue {
  userId: string;
  sessionId: string;
  doitChangerMotDePasse: boolean;
  /** Jeton réémis (sections à jour, échéance repoussée) à remettre dans le cookie, si besoin. */
  nouveauJeton: { jeton: string; dureeSecondes: number } | null;
}

/** Session valide du jeton, ou null (absente, coupée, expirée, compte désactivé ou inconnu). */
export async function lireSession(jetonBrut: string | null | undefined, maintenant = Date.now()): Promise<SessionLue | null> {
  const jeton: JetonLu | null = await lireJeton(jetonBrut, maintenant);
  if (!jeton) return null;
  const session = await prisma.sessionUtilisateur.findUnique({
    where: { id: jeton.sid },
    select: {
      id: true,
      userId: true,
      expireLe: true,
      derniereActivite: true,
      user: { select: { active: true, sessionSansExpiration: true, doitChangerMotDePasse: true } },
    },
  });
  if (!session || session.userId !== jeton.uid || session.expireLe.getTime() <= maintenant || !session.user.active) return null;

  const dureeSecondes = dureeSessionSecondes(session.user.sessionSansExpiration);
  if (maintenant - session.derniereActivite.getTime() >= ACTIVITE_MIN_MS) {
    await prisma.sessionUtilisateur.update({
      where: { id: session.id },
      data: { derniereActivite: new Date(maintenant), expireLe: new Date(maintenant + dureeSecondes * 1000) },
    });
  }
  const changer = session.user.doitChangerMotDePasse;
  const nouveauJeton =
    aRenouveler(jeton, maintenant) || changer !== !!jeton.changerMdp
      ? {
          jeton: await signerJeton({ sid: session.id, uid: session.userId, pages: await pagesDuCompte(session.userId), changerMdp: changer }, dureeSecondes, maintenant),
          dureeSecondes,
        }
      : null;
  return { userId: session.userId, sessionId: session.id, doitChangerMotDePasse: changer, nouveauJeton };
}

export async function fermerSession(sessionId: string): Promise<void> {
  await prisma.sessionUtilisateur.deleteMany({ where: { id: sessionId } });
}

/** Coupe toutes les sessions du compte (sauf, au besoin, celle en cours). */
export async function fermerSessionsDuCompte(userId: string, sauf?: string): Promise<number> {
  const { count } = await prisma.sessionUtilisateur.deleteMany({ where: { userId, ...(sauf ? { id: { not: sauf } } : {}) } });
  return count;
}

/** Ménage des sessions expirées (planificateur). */
export async function purgerSessionsExpirees(maintenant = Date.now()): Promise<number> {
  const { count } = await prisma.sessionUtilisateur.deleteMany({ where: { expireLe: { lt: new Date(maintenant) } } });
  return count;
}
