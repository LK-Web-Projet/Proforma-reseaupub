import type { PrismaClient } from "@prisma/client";

/**
 * Suivi de lecture des discussions de lignes de budget : pour chaque personne et chaque ligne, la
 * date jusqu'à laquelle elle a lu les messages (table BudgetLigneLecture). Les messages des autres
 * écrits après cette date sont « non lus » ; sans lecture enregistrée, tous les messages des autres
 * le sont. Ses propres messages ne comptent jamais comme non lus.
 *
 * Les fonctions de calcul n'utilisent pas la base : l'écran s'en sert aussi.
 */

type Db = Pick<PrismaClient, "budgetLigneLecture">;

const meme = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Messages non lus par ce compte dans la discussion d'une ligne. */
export function nbNonLus(
  commentaires: { auteurEmail: string; createdAt: string | Date }[],
  email: string | null | undefined,
  luAt: string | Date | null | undefined
): number {
  const depuis = luAt ? new Date(luAt).getTime() : -Infinity;
  return commentaires.filter((c) => !meme(c.auteurEmail, email) && new Date(c.createdAt).getTime() > depuis).length;
}

/** Date de lecture de ce compte pour chaque ligne demandée : { [ligneId]: date ISO }. */
export async function lecturesDuCompte(db: Db, email: string, ligneIds: string[]): Promise<Record<string, string>> {
  if (!ligneIds.length) return {};
  const lectures = await db.budgetLigneLecture.findMany({
    where: { userEmail: email.trim().toLowerCase(), ligneId: { in: ligneIds } },
    select: { ligneId: true, luAt: true },
  });
  return Object.fromEntries(lectures.map((l) => [l.ligneId, l.luAt.toISOString()]));
}

/**
 * Enregistre la lecture de la discussion d'une ligne jusqu'à `jusqua` (date du dernier message
 * affiché, jamais dans le futur). Une lecture plus ancienne ne fait jamais reculer la date déjà
 * enregistrée : un message arrivé entre-temps reste non lu.
 */
export async function marquerLu(db: Db, ligneId: string, email: string, jusqua?: Date | null): Promise<Date> {
  const maintenant = new Date();
  const luAt = jusqua && !Number.isNaN(jusqua.getTime()) && jusqua < maintenant ? jusqua : maintenant;
  const userEmail = email.trim().toLowerCase();
  await db.budgetLigneLecture.upsert({
    where: { ligneId_userEmail: { ligneId, userEmail } },
    create: { ligneId, userEmail, luAt },
    update: {},
  });
  await db.budgetLigneLecture.updateMany({ where: { ligneId, userEmail, luAt: { lt: luAt } }, data: { luAt } });
  return luAt;
}
