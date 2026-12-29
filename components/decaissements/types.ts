import type { StatutDecaissementValue } from '@/lib/decaissements/regles';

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
  demandeParEmail: string;
  demandeParNom: string | null;
  createdAt: string;
  motifRefus: string | null;
  payeAt: string | null;
  justifieAt: string | null;
  motifPreuveRefusee: string | null;
  ligne: { id: string; designation: string } | null;
  demandeBudget: { id: string; numero: string } | null;
  departement: { id: string; nom: string } | null;
  cashRegister: { id: number; name: string } | null;
  moyenPaiement: { code: string; nom: string } | null;
}
