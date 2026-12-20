import { Prisma } from "@prisma/client";
import type { FicheClient } from "@/lib/ficheClient";

/** Refus métier lors de l'enregistrement d'une fiche client (doublon de nom ou d'IFU) → 409. */
export class RefusFicheClient extends Error {}

export const INCLURE_CONTACTS = { contacts: { orderBy: { ordre: "asc" } } } satisfies Prisma.ClientInclude;

/**
 * Crée (id null) ou modifie une fiche client. Seuls les champs présents dans `fiche` changent ; la liste
 * des contacts, si elle est envoyée, remplace l'ancienne. Refuse un nom ou un IFU déjà pris par un autre
 * client (le nom sans tenir compte des majuscules).
 */
export async function enregistrerFicheClient(db: Prisma.TransactionClient, id: string | null, fiche: Partial<FicheClient>) {
  const autre = id ? { NOT: { id } } : {};

  if (fiche.nom !== undefined) {
    const actuel = id ? await db.client.findUnique({ where: { id }, select: { nom: true } }) : null;
    if (!actuel || actuel.nom.toLowerCase() !== fiche.nom.toLowerCase()) {
      const homonyme = await db.client.findFirst({ where: { nom: { equals: fiche.nom, mode: "insensitive" }, ...autre }, select: { nom: true } });
      if (homonyme) throw new RefusFicheClient(`Un client « ${homonyme.nom} » existe déjà.`);
    }
  }
  if (fiche.ifu) {
    const memeIfu = await db.client.findFirst({ where: { ifu: fiche.ifu, ...autre }, select: { nom: true } });
    if (memeIfu) throw new RefusFicheClient(`L'IFU ${fiche.ifu} est déjà celui du client « ${memeIfu.nom} ».`);
  }

  const { contacts, echeancierHabituel, ...champs } = fiche;
  const data = {
    ...champs,
    ...(echeancierHabituel !== undefined ? { echeancierHabituel: echeancierHabituel ?? Prisma.DbNull } : {}),
  };

  const client = id ? await db.client.update({ where: { id }, data }) : await db.client.create({ data: { nom: fiche.nom ?? "", ...data } });

  if (contacts !== undefined) {
    await db.contactClient.deleteMany({ where: { clientId: client.id } });
    if (contacts.length > 0) {
      await db.contactClient.createMany({ data: contacts.map((c, i) => ({ ...c, clientId: client.id, ordre: i + 1 })) });
    }
  }

  return db.client.findUniqueOrThrow({ where: { id: client.id }, include: INCLURE_CONTACTS });
}

/** Réponse d'erreur d'enregistrement : doublon → 409 avec le message, nom unique en base (course) → 409. */
export function messageRefusFiche(e: unknown): string | null {
  if (e instanceof RefusFicheClient) return e.message;
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    const cible = String((e.meta as { target?: unknown } | undefined)?.target ?? "");
    return cible.includes("ifu") ? "Cet IFU est déjà celui d'un autre client." : "Un client porte déjà ce nom.";
  }
  return null;
}
