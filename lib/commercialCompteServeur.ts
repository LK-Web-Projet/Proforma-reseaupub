import type { Prisma } from "@prisma/client";

/**
 * Lien commercial ↔ compte utilisateur : contrôles avant d'enregistrer (compte existant et actif, pas
 * déjà relié à un autre commercial). Renvoie le message de refus, ou null.
 */
export async function refusLienCompte(
  db: Prisma.TransactionClient,
  userId: string | null | undefined,
  gestionnaireId: string | null
): Promise<string | null> {
  if (!userId) return null;
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { active: true, nom: true, commercial: { select: { id: true, nom: true, prenom: true } } },
  });
  if (!u) return "Ce compte utilisateur n'existe pas.";
  if (!u.active) return `Le compte de ${u.nom} est désactivé.`;
  if (u.commercial && u.commercial.id !== gestionnaireId) {
    return `Le compte de ${u.nom} est déjà relié au commercial ${u.commercial.nom} ${u.commercial.prenom}.`;
  }
  return null;
}
