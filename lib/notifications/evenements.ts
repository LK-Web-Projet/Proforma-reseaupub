// Catalogue des événements notifiés (sans dépendance serveur : importable côté navigateur).
// Pour chacun, l'admin choisit le canal dans Paramètres > Notifications : email, application ou
// les deux (table NotificationPreference). Par défaut : les deux — l'email part comme avant et la
// notification apparaît aussi dans la cloche de l'application.

export const CANAUX_NOTIFICATION = ["EMAIL", "APP", "LES_DEUX"] as const;
export type CanalNotificationValue = (typeof CANAUX_NOTIFICATION)[number];

export const CANAL_LABELS: Record<CanalNotificationValue, string> = {
  EMAIL: "Email",
  APP: "Application",
  LES_DEUX: "Les deux",
};

export const CANAL_PAR_DEFAUT: CanalNotificationValue = "LES_DEUX";

interface EvenementMeta {
  groupe: string;
  libelle: string;
  destinataires: string;
}

/** Jamais celui qui vient d'agir ; seulement ceux qui ont le droit de voir la ligne. */
const PARTICIPANTS_LIGNE = "Auteur de la ligne (et son département), demandeur, comptables, valideurs et participants à la discussion";

export const EVENEMENTS_NOTIFICATION = {
  BUDGET_SOUMIS: { groupe: "Budgets", libelle: "Budget soumis à validation", destinataires: "Valideurs compétents (selon le type et le plafond)" },
  BUDGET_SIGNE_A_JOINDRE: { groupe: "Budgets", libelle: "Budget signé à joindre (lignes accordées)", destinataires: "Demandeur et responsable" },
  BUDGET_VALIDE: { groupe: "Budgets", libelle: "Budget validé", destinataires: "Comptables, valideurs et personnes concernées (chacun ses lignes)" },
  BUDGET_REJETE: { groupe: "Budgets", libelle: "Budget rejeté", destinataires: "Demandeur, comptables, valideurs et personnes concernées (chacun ses lignes)" },
  BUDGET_COLLECTIF_INVITATION: { groupe: "Budgets", libelle: "Budget collectif : invitation à saisir ses lignes", destinataires: "Membres des départements invités" },
  BUDGET_COLLECTIF_RAPPEL: { groupe: "Budgets", libelle: "Budget collectif : date limite de saisie demain", destinataires: "Membres des départements invités" },
  BUDGET_COLLECTIF_CORRECTION: { groupe: "Budgets", libelle: "Budget collectif : ligne à corriger ou retirée (préparation)", destinataires: "Auteur de la ligne, son département, comptables et participants à la discussion" },
  BUDGET_COLLECTIF_PRET: { groupe: "Budgets", libelle: "Budget collectif prêt à soumettre", destinataires: "Comptables (droit « Préparer et soumettre les budgets collectifs »)" },
  LIGNE_A_CORRIGER: { groupe: "Budgets", libelle: "Ligne renvoyée en correction", destinataires: PARTICIPANTS_LIGNE },
  LIGNE_CORRIGEE: { groupe: "Budgets", libelle: "Ligne corrigée", destinataires: PARTICIPANTS_LIGNE },
  LIGNE_RETIREE: { groupe: "Budgets", libelle: "Ligne retirée d'un budget soumis", destinataires: PARTICIPANTS_LIGNE },
  LIGNE_REDUITE: { groupe: "Budgets", libelle: "Montant d'une ligne réduit", destinataires: PARTICIPANTS_LIGNE },
  COMMENTAIRE_LIGNE: { groupe: "Budgets", libelle: "Commentaire ou réponse sur une ligne", destinataires: PARTICIPANTS_LIGNE },
  LIGNE_MODIFICATION_DEMANDEE: { groupe: "Budgets", libelle: "Demande de modification d'une ligne soumise", destinataires: PARTICIPANTS_LIGNE },
  LIGNE_AJOUT_DEMANDE: { groupe: "Budgets", libelle: "Nouvelle ligne demandée (budget soumis ou validé)", destinataires: PARTICIPANTS_LIGNE },
  LIGNE_AJOUT_DECIDE: { groupe: "Budgets", libelle: "Nouvelle ligne ajoutée, accordée ou refusée", destinataires: PARTICIPANTS_LIGNE },
  DEPASSEMENT_DEMANDE: { groupe: "Budgets", libelle: "Demande de dépassement", destinataires: "Direction (valide les budgets mensuels)" },
  DEPASSEMENT_DECIDE: { groupe: "Budgets", libelle: "Dépassement approuvé ou refusé", destinataires: "Auteur du dépassement et demandeur" },
  ALERTE_CONSOMMATION: { groupe: "Budgets", libelle: "Ligne consommée à 80 % / 100 %", destinataires: "Demandeur et direction" },
  DECAISSEMENT_DEMANDE: { groupe: "Décaissements", libelle: "Décaissement demandé sur une ligne de budget", destinataires: "Comptables, responsable du département, demandeur du budget" },
  DECAISSEMENT_HORS_BUDGET_A_VALIDER: { groupe: "Décaissements", libelle: "Décaissement hors budget à valider", destinataires: "Comptables, administrateurs (direction, gestion des comptes), responsable du département" },
  DECAISSEMENT_HORS_BUDGET_VALIDE: { groupe: "Décaissements", libelle: "Décaissement hors budget validé", destinataires: "Par le comptable : administrateurs (information). Par un administrateur : comptables et demandeur" },
  DECAISSEMENT_A_PAYER: { groupe: "Décaissements", libelle: "Décaissement à payer (envoyé à la caisse)", destinataires: "Personnes autorisées sur la caisse (à défaut, comptables)" },
  DECAISSEMENT_REFUSE: { groupe: "Décaissements", libelle: "Décaissement refusé", destinataires: "Demandeur" },
  DECAISSEMENT_PAYE: { groupe: "Décaissements", libelle: "Décaissement payé, preuve attendue", destinataires: "Demandeur, responsable du département" },
  DECAISSEMENT_PREUVE_REFUSEE: { groupe: "Décaissements", libelle: "Preuve de décaissement refusée", destinataires: "Demandeur, payeur" },
  DECAISSEMENT_RAPPEL_PREUVE: { groupe: "Décaissements", libelle: "Rappel : preuve attendue (24 h ouvrées après le paiement)", destinataires: "Demandeur, payeur" },
  DECAISSEMENT_PREUVE_EN_RETARD: { groupe: "Décaissements", libelle: "Preuve en retard (72 h ouvrées après le paiement)", destinataires: "Comptables, demandeur, payeur" },
  DECAISSEMENT_FACTURE_ATTENDUE: { groupe: "Décaissements", libelle: "Facture du prestataire attendue (relance tous les 3 jours ouvrés)", destinataires: "Demandeur, payeur, comptables" },
  DECAISSEMENT_RELIQUAT: { groupe: "Décaissements", libelle: "Reliquat rendu à la caisse", destinataires: "Demandeur, comptables" },
  DEPENSE_ANNULEE: { groupe: "Budgets", libelle: "Dépense annulée (contre-écriture)", destinataires: "Demandeur et comptables" },
  ETAT_DU_SOIR: { groupe: "Pilotage", libelle: "État du soir (campagnes, justificatifs, avances)", destinataires: "Direction, comptables en copie" },
  PROFORMA_VALIDEE: { groupe: "Proformas", libelle: "Proforma validée", destinataires: "Liste de diffusion commerciale et finance" },
  PROFORMA_ENCAISSEMENT: { groupe: "Proformas", libelle: "Encaissement sur une proforma", destinataires: "Administrateurs" },
  PROFORMA_REMISE_A_APPROUVER: { groupe: "Proformas", libelle: "Remise au-dessus du seuil à approuver", destinataires: "Personnes autorisées à approuver les remises" },
  PROFORMA_REMISE_DECIDEE: { groupe: "Proformas", libelle: "Remise accordée ou refusée", destinataires: "Auteur de la demande de remise" },
  PROFORMA_RELANCE_PAIEMENT: { groupe: "Proformas", libelle: "Paiement client à réclamer (échéance de la facture normalisée atteinte)", destinataires: "Comptables et direction" },
  CRM_RAPPEL_ACTIVITE: { groupe: "Suivi commercial", libelle: "Rappel d'un appel ou rendez-vous (15 minutes avant)", destinataires: "Personne assignée à l'activité" },
  CRM_ACTIVITE_ASSIGNEE: { groupe: "Suivi commercial", libelle: "Activité confiée par un collègue", destinataires: "Personne assignée (si ce n'est pas elle qui l'a créée)" },
  CRM_RELANCE_ALERTE: { groupe: "Suivi commercial", libelle: "Devis toujours sans réponse à une relance « prévenir la direction »", destinataires: "Direction commerciale (rapports de toute l'équipe), commercial du devis en copie" },
  CRM_RESUME_MATIN: { groupe: "Suivi commercial", libelle: "Résumé du matin : activités du jour, en retard, devis à relancer", destinataires: "Chaque personne qui a des activités ce jour-là" },
  BC_CREE: { groupe: "Fournisseurs", libelle: "Bon de commande créé (à signer)", destinataires: "Direction (valide les budgets mensuels)" },
  BC_VALIDE: { groupe: "Fournisseurs", libelle: "Bon de commande signé et validé", destinataires: "Comptables" },
  BC_EMIS: { groupe: "Fournisseurs", libelle: "Bon de commande émis sur une ligne de budget (validé d'office)", destinataires: "Demandeur du budget, comptables et direction" },
  BC_SCAN_A_JOINDRE: { groupe: "Fournisseurs", libelle: "Scan du bon de commande signé à joindre", destinataires: "Demandeur du budget et direction" },
  FACTURE_PRESTATAIRE_RETARD: { groupe: "Fournisseurs", libelle: "Facture prestataire en retard de paiement (délai dépassé)", destinataires: "Comptables et direction" },
} as const satisfies Record<string, EvenementMeta>;

export type EvenementNotification = keyof typeof EVENEMENTS_NOTIFICATION;

export function isEvenementNotification(value: string): value is EvenementNotification {
  return value in EVENEMENTS_NOTIFICATION;
}
