import prisma from "@/lib/prisma";
import type { BudgetCapabilities } from "@/lib/budgetAuth";
import { caissesPayeesDuCompte, type CompteServeurDecaissement } from "@/lib/decaissements/serveur";

/** Compte connecté, pour les décaissements : droits du rôle, départements, caisses où il paie. */
export async function compteDecaissement(caps: BudgetCapabilities): Promise<CompteServeurDecaissement> {
  return {
    userId: caps.userId,
    nom: caps.name,
    email: caps.email,
    departementIds: caps.departementIds,
    canPay: caps.canPay,
    canValidateMensuel: caps.canValidateMensuel,
    canManageUsers: caps.canManageUsers,
    caissesPayees: await caissesPayeesDuCompte(prisma, caps.userId),
  };
}
