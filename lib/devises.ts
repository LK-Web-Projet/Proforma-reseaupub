/**
 * Taux de conversion vers le FCFA, pour additionner des montants de devises différentes dans les
 * rapports. EUR : parité fixe. USD : valeur indicative — un encaissement, lui, entre toujours en caisse
 * pour le montant FCFA réellement reçu (Paiement.montantFcfa).
 */
export const TAUX_VERS_FCFA: Record<string, number> = { XOF: 1, EUR: 655.957, USD: 615 };

export const versFcfa = (montant: number, devise: string | null | undefined) => montant * (TAUX_VERS_FCFA[devise ?? "XOF"] ?? 1);

/** Montant FCFA d'un paiement de proforma : les dépenses sont toujours en FCFA. */
export function paiementEnFcfa(p: { type: string; montant: unknown; montantFcfa?: unknown }, devise: string | null | undefined): number {
  if (p.montantFcfa !== null && p.montantFcfa !== undefined) return Number(p.montantFcfa);
  return p.type === "DEPENSE" ? Number(p.montant) : versFcfa(Number(p.montant), devise);
}
