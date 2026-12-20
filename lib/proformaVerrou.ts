/**
 * Verrou d'une proforma (écran et serveur) : dès qu'elle engage l'entreprise — bon de commande du client
 * ou facture normalisée joint, argent reçu — son contenu chiffré ne change plus. Pour corriger : annuler
 * l'encaissement ou retirer la pièce, ou faire une nouvelle proforma. Le statut, le commercial, les
 * notes et le nom de campagne restent modifiables. Renvoie le motif, ou null.
 */
export function verrouProforma(p: { statut: string; documents?: { type: string }[]; aRecette?: boolean }): string | null {
  if (p.aRecette || p.statut === "Payer" || p.statut === "Solde") {
    return "Cette proforma a déjà reçu un paiement : son contenu ne peut plus être modifié.";
  }
  if (p.documents?.some((d) => d.type === "FACTURE_NORMALISEE")) {
    return "Une facture normalisée est jointe : le contenu de la proforma ne peut plus être modifié.";
  }
  if (p.documents?.some((d) => d.type === "BON_COMMANDE")) {
    return "Le bon de commande du client est joint : le contenu de la proforma ne peut plus être modifié.";
  }
  if (p.statut === "Annuler" || p.statut === "Archiver") {
    return "Cette proforma est annulée ou archivée : changez d'abord son statut pour la modifier.";
  }
  return null;
}

import type { Echeance } from "@/lib/echeancier";

/** Copie du contenu d'une proforma, gardée dans l'historique avant chaque modification. */
export interface VersionProforma {
  objet: string;
  devise: string;
  totalHT: number;
  remise: number;
  tva: number;
  totalTTC: number;
  lignes: { designation: string; quantite: number; prixUnitaire: number; duree: number; uniteDuree: string; includeduree: boolean; montantTotal: number }[];
  // Depuis le 20/12/2026 (absents des copies plus anciennes) : de quoi refaire le PDF de cette version.
  version?: number;
  paymentConditionPercentage?: number | null;
  isTaxExempt?: boolean;
  discountType?: string;
  discountValue?: number;
  info?: string | null;
  dateValidite?: string | null;
  echeancier?: Echeance[];
}
