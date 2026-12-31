import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { relanceDue, type RelanceDecaissement } from "@/lib/decaissements/regles";
import { chargerDecaissementPourEmail, notifierPreuveEnRetard, notifierRappelPreuve, notifierRelanceFacture } from "@/lib/email/decaissement";

/**
 * Relances des décaissements payés (docs/plan-decaissements-budget.md, étape 4), lancées par la
 * minuterie interne (lib/taches/planificateur.ts) les jours ouvrés :
 * - preuve : rappel à 24 h ouvrées, retard à 72 h (une fois chacun ; un refus de preuve les remet à zéro) ;
 * - facture du prestataire payé sur devis : tous les 3 jours ouvrés tant qu'elle manque.
 * Jamais de blocage : ce sont des avertissements ⚠. Chaque relance est d'abord « prise » en base
 * (mise à jour conditionnelle) : envoyée une seule fois, même avec plusieurs instances.
 */

const CHAMP: Record<RelanceDecaissement, "rappelPreuveAt" | "alertePreuveAt" | "relanceFactureAt"> = {
  RAPPEL: "rappelPreuveAt",
  RETARD: "alertePreuveAt",
  FACTURE: "relanceFactureAt",
};

const ENVOI: Record<RelanceDecaissement, (d: Awaited<ReturnType<typeof chargerDecaissementPourEmail>>) => Promise<void>> = {
  RAPPEL: notifierRappelPreuve,
  RETARD: notifierPreuveEnRetard,
  FACTURE: notifierRelanceFacture,
};

export async function envoyerRelancesDecaissements(maintenant = new Date()): Promise<string> {
  const payes = await prisma.decaissementBudget.findMany({
    where: { statut: "PAYEE" },
    select: {
      id: true,
      numero: true,
      statut: true,
      payeAt: true,
      preuveRefuseeAt: true,
      factureAttendue: true,
      factureFournisseurId: true,
      rappelPreuveAt: true,
      alertePreuveAt: true,
      relanceFactureAt: true,
    },
  });
  const bilan: Record<RelanceDecaissement, number> = { RAPPEL: 0, RETARD: 0, FACTURE: 0 };
  for (const d of payes) {
    const relance = relanceDue(d, maintenant);
    if (!relance) continue;
    const champ = CHAMP[relance];
    // Le retard vaut aussi rappel : pas de rappel « 24 h » envoyé après l'alerte « 72 h ».
    const data: Prisma.DecaissementBudgetUpdateManyMutationInput =
      relance === "RETARD" ? { alertePreuveAt: maintenant, rappelPreuveAt: d.rappelPreuveAt ?? maintenant } : { [champ]: maintenant };
    const { count } = await prisma.decaissementBudget.updateMany({
      where: { id: d.id, statut: "PAYEE", [champ]: d[champ] } as Prisma.DecaissementBudgetWhereInput,
      data,
    });
    if (count === 0) continue; // déjà prise par une autre instance, ou la preuve vient d'arriver
    try {
      await ENVOI[relance](await chargerDecaissementPourEmail(d.id));
      bilan[relance] += 1;
    } catch (error) {
      console.error(`[décaissements] Relance ${relance} de ${d.numero} en échec :`, error);
    }
  }
  return `${bilan.RAPPEL} rappel(s) de preuve, ${bilan.RETARD} preuve(s) en retard, ${bilan.FACTURE} relance(s) de facture`;
}
