import type { ActionDecaissement, StatutDecaissementValue } from '@/lib/decaissements/regles';

/** Décaissement tel que les écrans le reçoivent (lib/decaissements/select.ts). */
export interface DecaissementEcran {
  id: string;
  numero: string;
  montant: number | string;
  objet: string;
  beneficiaireNom: string;
  beneficiaireTelephone: string | null;
  statut: StatutDecaissementValue;
  horsBudget: boolean;
  raisonHorsBudget: string | null;
  categorie: string | null;
  bloquee: boolean;
  motifDeblocage?: string | null;
  demandeParEmail: string;
  demandeParNom: string | null;
  createdAt: string;
  valideParNom?: string | null;
  valideAt?: string | null;
  modePaiement?: string | null;
  cashRegisterId?: number | null;
  noteOrientation?: string | null;
  orienteParNom?: string | null;
  orienteAt?: string | null;
  motifRefus: string | null;
  payeParEmail?: string | null;
  payeParNom?: string | null;
  payeAt: string | null;
  referencePaiement?: string | null;
  justifieAt: string | null;
  motifPreuveRefusee: string | null;
  preuveRefuseeAt?: string | null;
  ligne: { id: string; designation: string } | null;
  demandeBudget: { id: string; numero: string } | null;
  departement: { id: string; nom: string } | null;
  cashRegister: { id: number; name: string } | null;
  moyenPaiement: { code: string; nom: string } | null;
  invoice?: { id: string; numero: string; nomCampagne: string | null; objet: string; client: { nom: string } | null } | null;
  fournisseur?: { id: string; entreprise: string } | null;
  commande?: { id: string; numero: string } | null;
  natureCommande?: 'NORMALE' | 'AVANCE' | 'SOLDE' | null;
  factureFournisseur?: { id: string; reference: string } | null;
  /** Paiement sur devis : la facture du prestataire est attendue après le paiement. */
  factureAttendue?: boolean;
  /** Devis ou proforma du prestataire joints à la demande. */
  pieces?: { id: string; url: string; fileName: string }[];
  commandeId?: string | null;
  /** Retour de reliquat : montant rendu à la caisse, quand et par qui. */
  montantReliquat?: number | string | null;
  reliquatAt?: string | null;
  reliquatParNom?: string | null;
  /** Le demandeur a des preuves en retard (plus de 72 h) : avertissement ⚠. */
  demandeurEnRetard?: boolean;
  /** Page Décaissements : boutons à afficher pour ce compte (calculés par le serveur). */
  actions?: ActionDecaissement[];
  /** Page Décaissements : où en est la preuve (payée). */
  etatPreuve?: 'SANS_OBJET' | 'JUSTIFIEE' | 'ATTENDUE' | 'RAPPEL' | 'RETARD';
}
