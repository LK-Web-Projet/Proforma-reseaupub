import prisma from "@/lib/prisma";

// Destinataires des notifications selon les droits cochés sur les rôles. Module volontairement
// SANS dépendance à la session de la requête (next/headers) : il est chargé par la minuterie interne
// (lib/taches/planificateur.ts, démarrée par instrumentation.ts), hors de toute requête. Réexporté
// par lib/budgetAuth.ts pour les appelants existants.

export type BudgetFlag = "canValidateBudgetMensuel" | "canValidateBudget" | "canPayBudget" | "canSaisirCaisse";

/** Emails des utilisateurs actifs dont le rôle porte le droit demandé (destinataires des notifications). */
export async function getBudgetRecipients(flag: BudgetFlag): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { active: true, role: { [flag]: true } },
    select: { email: true },
  });
  return Array.from(new Set(users.map((u) => u.email)));
}
