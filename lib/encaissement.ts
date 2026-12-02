// Encaissement d'un client sur une proforma : nature du paiement (libellés communs à l'écran et au
// serveur). Chaque encaissement est rattaché à la facture normalisée qu'il règle (obligatoire).

export const NATURE_ENCAISSEMENT_VALUES = ["PAIEMENT_TOTAL", "ACOMPTE", "TRANCHE_1", "TRANCHE_2", "TRANCHE_3", "SOLDE"] as const;
export type NatureEncaissementValue = (typeof NATURE_ENCAISSEMENT_VALUES)[number];

export const NATURE_ENCAISSEMENT_LABELS: Record<NatureEncaissementValue, string> = {
  PAIEMENT_TOTAL: "Paiement total",
  ACOMPTE: "Acompte",
  TRANCHE_1: "1re tranche",
  TRANCHE_2: "2e tranche",
  TRANCHE_3: "3e tranche",
  SOLDE: "Solde",
};

export function isNatureEncaissement(v: unknown): v is NatureEncaissementValue {
  return typeof v === "string" && (NATURE_ENCAISSEMENT_VALUES as readonly string[]).includes(v);
}

export function natureEncaissementLabel(v: string | null | undefined): string | null {
  return v && isNatureEncaissement(v) ? NATURE_ENCAISSEMENT_LABELS[v] : null;
}

/** Ces natures règlent tout ce qui reste : le montant doit être égal au reste à payer. */
export function natureRegleLeReste(v: string | null | undefined): boolean {
  return v === "PAIEMENT_TOTAL" || v === "SOLDE";
}

/** Écart toléré entre le montant et le reste à payer (arrondis). */
export const TOLERANCE_ENCAISSEMENT = 1;

/**
 * Contrôle de la nature et du montant d'un encaissement (écran et serveur). Renvoie le message
 * d'erreur, ou null. `dejaEncaisse` : la proforma a déjà au moins un encaissement.
 */
export function erreurNatureEncaissement(
  nature: string | null | undefined,
  montant: number,
  reste: number,
  dejaEncaisse: boolean
): string | null {
  if (!isNatureEncaissement(nature)) return "Choisissez la nature de l'encaissement (paiement total, acompte, tranche ou solde).";
  if (!(montant > 0)) return "Le montant doit être supérieur à 0.";
  if (montant > reste + TOLERANCE_ENCAISSEMENT) return "Le montant dépasse le reste à payer.";
  if (nature === "PAIEMENT_TOTAL" && dejaEncaisse) return "Cette proforma a déjà un encaissement : choisissez « Solde » pour le dernier paiement.";
  if (natureRegleLeReste(nature) && Math.abs(montant - reste) > TOLERANCE_ENCAISSEMENT) {
    return `« ${NATURE_ENCAISSEMENT_LABELS[nature]} » règle tout le reste à payer : le montant doit être de ${Math.round(reste).toLocaleString("fr-FR")}.`;
  }
  return null;
}
