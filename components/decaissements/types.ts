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
  /** Page Décaissements : boutons à afficher pour ce compte (calculés par le serveur). */
  actions?: ActionDecaissement[];
  /** Page Décaissements : où en est la preuve (payée). */
  etatPreuve?: 'SANS_OBJET' | 'JUSTIFIEE' | 'ATTENDUE' | 'RAPPEL' | 'RETARD';
}
