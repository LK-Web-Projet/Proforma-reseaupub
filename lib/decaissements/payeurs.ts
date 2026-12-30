import type { Prisma } from "@prisma/client";

/**
 * Compte qui peut figurer parmi les payeurs d'une caisse (« Qui peut payer sur cette caisse ») : actif,
 * et dont le rôle a le droit « Saisir au journal de caisse » (décision du 30/12/2026). Le comptable
 * (« Dépenser / payer ») paie, lui, sur toutes les caisses. Module sans dépendance serveur : utilisé
 * aussi par les notifications et la minuterie interne.
 */
export const PAYEUR_POSSIBLE = { active: true, role: { canSaisirCaisse: true } } satisfies Prisma.UserWhereInput;
