import { cache } from "react";
import { cookies, headers } from "next/headers";
import prisma from "@/lib/prisma";
import { COOKIE_SESSION, optionsCookie } from "@/lib/auth/jeton";
import { lireSession } from "@/lib/auth/session";

/**
 * Utilisateur connecté, côté serveur (routes, composants serveur). Remplace `auth()` et
 * `currentUser()` de Clerk, avec la même forme : `const { userId } = await auth()`.
 * Lu une fois par requête. Quand le jeton est réémis (sections à jour, échéance repoussée), le cookie
 * est remis à jour si la réponse le permet (routes API, oui ; affichage d'une page, non : la route
 * API suivante le fera).
 */
export const auth = cache(async (): Promise<{ userId: string | null; sessionId: string | null; doitChangerMotDePasse: boolean }> => {
  const magasin = await cookies();
  const brut = magasin.get(COOKIE_SESSION)?.value;
  const session = await lireSession(brut);
  if (!session) {
    // Session coupée ou expirée : cookie retiré (sinon la page de connexion renverrait à l'accueil).
    if (brut) {
      try {
        magasin.delete(COOKIE_SESSION);
      } catch {
        // Affichage d'une page : la prochaine route API s'en charge.
      }
    }
    return { userId: null, sessionId: null, doitChangerMotDePasse: false };
  }
  if (session.nouveauJeton) {
    try {
      magasin.set(COOKIE_SESSION, session.nouveauJeton.jeton, optionsCookie(session.nouveauJeton.dureeSecondes));
    } catch {
      // Affichage d'une page : cookie non modifiable ici, la prochaine route API s'en charge.
    }
  }
  return { userId: session.userId, sessionId: session.sessionId, doitChangerMotDePasse: session.doitChangerMotDePasse };
});

/** Compte connecté (e-mail, nom), ou null. */
export const utilisateurConnecte = cache(async () => {
  const { userId } = await auth();
  if (!userId) return null;
  return prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, nom: true, active: true } });
});

/** Adresse IP et appareil de la requête (journal des sessions, limite des essais). */
export async function origineRequete(): Promise<{ ip: string | null; appareil: string | null }> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  return { ip, appareil: h.get("user-agent") };
}
