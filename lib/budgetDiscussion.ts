import type { StatutDemandeBudget, StatutLigneBudget, TypeBudget } from "@prisma/client";
import { isImpliqueBudget, refusValidation, type BudgetCapabilities } from "@/lib/budgetAuth";
import { estAuteurLigne, estConcerneLigne, estResponsable, ligneVisible, voitToutLeBudget, type BudgetVisible, type LigneVisible } from "@/lib/budgetPortee";
import { moisMensuelAccepte } from "@/lib/budgetSchema";

/**
 * Qui peut quoi sur une ligne de budget (discussion, correction, nouvelle ligne). Calculé ici UNE
 * seule fois : les routes s'en servent pour refuser, et GET /api/demandes-budget/[id] l'envoie à
 * l'écran. Avant, l'écran avait sa propre règle et cachait la réponse à qui avait saisi la ligne.
 */

/** Débuts des messages ajoutés d'office au fil d'une ligne (motifs et demandes). */
export { PREFIXES_DISCUSSION } from "@/lib/budgetDiscussionPrefixes";

type Budget = BudgetVisible & {
  statut: StatutDemandeBudget | string;
  type: TypeBudget;
  montantTotal: unknown;
};
type Ligne = LigneVisible & { statutValidation: StatutLigneBudget | string };

const EN_VALIDATION = ["SOUMISE", "VALIDATION_PARTIELLE"];

/** Comptable : droit de payer, ou droit « Préparer et soumettre » dans un budget collectif. */
export function estComptabilite(c: { canPay: boolean; preparer: boolean }, b: { collectif?: boolean | null }): boolean {
  return c.canPay || (!!b.collectif && c.preparer);
}

export interface DroitsLigne {
  /** Ouvrir la discussion et y répondre (à toutes les étapes). */
  commenter: boolean;
  /** Renvoyer la ligne en correction : valideur, ou comptable (jamais sur une ligne qu'il a saisie). */
  renvoyer: boolean;
  /** Modifier ou retirer la ligne renvoyée en correction. */
  corriger: boolean;
  /** Demander à modifier sa ligne soumise (l'admin ou le comptable la renvoie alors en correction). */
  demanderModification: boolean;
}

export function droitsLigne(caps: BudgetCapabilities, b: Budget, l: Ligne): DroitsLigne {
  if (!ligneVisible(caps, b, l)) return { commenter: false, renvoyer: false, corriger: false, demanderModification: false };
  const concerne = estConcerneLigne(caps, b, l);
  const enValidation = EN_VALIDATION.includes(b.statut);
  const enAttente = enValidation && l.statutValidation === "EN_ATTENTE";
  const renvoyer = enAttente && (refusValidation(caps, b) === null || (estComptabilite(caps, b) && !estAuteurLigne(caps, b, l)));
  return {
    commenter: concerne || isImpliqueBudget(caps) || estComptabilite(caps, b),
    renvoyer,
    corriger: enValidation && l.statutValidation === "A_CORRIGER" && (concerne || caps.canPay),
    demanderModification: enAttente && concerne && !renvoyer,
  };
}

// ── Nouvelle ligne demandée après la soumission ───────────────────────────────────────────────

type BudgetAvecDates = Budget & { clotureeAt: Date | null; periodeMois: Date | null; nbDepenses: number };

/** Le budget accepte-t-il encore une nouvelle ligne sur demande ? Motif du refus, ou null. */
export function refusBudgetNouvelleLigne(b: BudgetAvecDates): string | null {
  if (b.statut === "EN_PREPARATION") return "Ce budget est en préparation : ajoutez la ligne directement.";
  if (b.statut === "REJETEE") return "Ce budget est rejeté : ajoutez la ligne en le corrigeant.";
  if (b.clotureeAt) return "Ce budget est clôturé : aucune ligne ne peut y être ajoutée.";
  // Ancien budget payé hors suivi par dépenses : il n'est jamais rouvert.
  if (b.statut === "PAYEE" && b.nbDepenses === 0) return "Ce budget est soldé : aucune ligne ne peut y être ajoutée.";
  if (b.type === "MENSUEL" && b.periodeMois && !moisMensuelAccepte(b.periodeMois)) return "Le mois de ce budget est terminé : aucune ligne ne peut y être ajoutée.";
  return null;
}

/** Peut demander une ligne pour n'importe quel département (sinon : les siens, budget collectif). */
export function demandeLigneTousDepartements(caps: BudgetCapabilities, b: Budget): boolean {
  if (estResponsable(caps, b) || caps.email.toLowerCase() === b.requesterEmail.toLowerCase()) return true;
  return voitToutLeBudget(caps, b) && (caps.canValidateMensuel || estComptabilite(caps, b));
}

/**
 * Peut demander l'ajout d'une ligne : demandeur, responsable, comptable et administrateur pour tout
 * département ; dans un budget collectif auquel on a accès, chacun pour ses départements
 * (`departementId` null = pour au moins un). Motif du refus, ou null.
 */
export function refusDemanderLigne(caps: BudgetCapabilities, b: BudgetAvecDates, departementId: string | null): string | null {
  const refus = refusBudgetNouvelleLigne(b);
  if (refus) return refus;
  if (demandeLigneTousDepartements(caps, b)) return null;
  if (!b.collectif) return "Seuls le demandeur du budget, le comptable et l'administrateur peuvent demander une nouvelle ligne.";
  const ok = departementId ? caps.departementIds.includes(departementId) : caps.departementIds.length > 0;
  return ok ? null : "Vous ne pouvez demander une ligne que pour vos départements (Paramètres → Utilisateurs).";
}

/** Le montant de cette nouvelle ligne peut-il être accordé par ce compte ? Motif du refus, ou null. */
export function refusAccorderNouvelleLigne(caps: BudgetCapabilities, b: Budget, d: { montant: unknown; demandeParEmail: string }): string | null {
  if (d.demandeParEmail.toLowerCase() === caps.email.toLowerCase()) return "Vous avez demandé cette ligne : une autre personne doit en accorder le montant.";
  return refusValidation(caps, { ...b, montantTotal: Number(b.montantTotal) + Number(d.montant) });
}

/**
 * Peut accepter ou refuser une demande de ligne : comptable, administrateur ou valideur du budget, s'il
 * voit tout le budget — jamais l'auteur de la demande. Motif du refus, ou null.
 */
export function refusDeciderDemandeLigne(caps: BudgetCapabilities, b: Budget, d: { montant: unknown; demandeParEmail: string }): string | null {
  if (!voitToutLeBudget(caps, b)) return "Accès refusé à cette demande.";
  if (d.demandeParEmail.toLowerCase() === caps.email.toLowerCase()) return "Vous avez fait cette demande : une autre personne doit y répondre.";
  if (estComptabilite(caps, b) || caps.canValidateMensuel || refusAccorderNouvelleLigne(caps, b, d) === null) return null;
  return "Seuls le comptable et l'administrateur peuvent répondre à une demande de nouvelle ligne.";
}
