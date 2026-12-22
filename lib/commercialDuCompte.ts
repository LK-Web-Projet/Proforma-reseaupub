import type { Prisma } from "@prisma/client";

/**
 * « Ce commercial est l'utilisateur connecté » : relié à son compte, ou — pour un commercial pas encore
 * relié à un compte — même e-mail (comportement d'avant le lien). Sert à la portée des proformas et des
 * clients, et au commercial attitré par défaut.
 */
export function filtreCommercialDuCompte(compte: { userId: string; email: string | null | undefined }): Prisma.GestionnaireWhereInput {
  const parEmail: Prisma.GestionnaireWhereInput[] = compte.email
    ? [{ userId: null, email: { equals: compte.email, mode: "insensitive" } }]
    : [];
  return { OR: [{ userId: compte.userId }, ...parEmail] };
}
