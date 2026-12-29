// Champs d'un décaissement renvoyés aux écrans (liste des demandes, fiche budget, page Décaissements).

/** Champs renvoyés à l'écran pour un décaissement. */
export const SELECT_DECAISSEMENT = {
  id: true,
  numero: true,
  montant: true,
  objet: true,
  beneficiaireNom: true,
  beneficiaireTelephone: true,
  statut: true,
  horsBudget: true,
  raisonHorsBudget: true,
  categorie: true,
  bloquee: true,
  demandeParEmail: true,
  demandeParNom: true,
  createdAt: true,
  motifRefus: true,
  payeAt: true,
  justifieAt: true,
  motifPreuveRefusee: true,
  ligne: { select: { id: true, designation: true } },
  demandeBudget: { select: { id: true, numero: true } },
  departement: { select: { id: true, nom: true } },
  cashRegister: { select: { id: true, name: true } },
  moyenPaiement: { select: { code: true, nom: true } },
} as const;
