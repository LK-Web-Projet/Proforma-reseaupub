/**
 * Décaissements (docs/plan-decaissements-budget.md) : règles pures, sans accès à la base,
 * utilisables à l'écran comme sur le serveur.
 *
 * Sur budget : Demandée → À payer (le comptable choisit le moyen et la caisse) → Payée (sortie de
 * caisse faite, preuve attendue) → Justifiée (preuve jointe). Avant paiement : Refusée (comptable)
 * ou Annulée (demandeur). « Demandée » et « À payer » réservent le montant sur la ligne.
 * Hors budget (sans ligne) : d'abord « À valider » (comptable ou administrateur), puis le même
 * parcours, sans réservation.
 */
import { echeanceJustificatif } from "@/lib/justificatifs";
import { CODE_ESPECES, type MoyenPaiementOption } from "@/lib/moyensPaiement";

export const STATUTS_DECAISSEMENT = ["A_VALIDER", "DEMANDEE", "A_PAYER", "PAYEE", "JUSTIFIEE", "REFUSEE", "ANNULEE"] as const;
export type StatutDecaissementValue = (typeof STATUTS_DECAISSEMENT)[number];

/** Étapes qui réservent le montant sur la ligne (il n'est plus disponible pour une autre dépense). */
export const STATUTS_RESERVANT = ["DEMANDEE", "A_PAYER"] as const satisfies readonly StatutDecaissementValue[];

/** Étapes encore ouvertes avant paiement (la demande peut être annulée ou refusée). */
export const STATUTS_AVANT_PAIEMENT = ["A_VALIDER", "DEMANDEE", "A_PAYER"] as const satisfies readonly StatutDecaissementValue[];

export const LIBELLES_STATUT_DECAISSEMENT: Record<StatutDecaissementValue, string> = {
  A_VALIDER: "À valider",
  DEMANDEE: "Demandée",
  A_PAYER: "À payer",
  PAYEE: "Payée, preuve attendue",
  JUSTIFIEE: "Justifiée",
  REFUSEE: "Refusée",
  ANNULEE: "Annulée",
};

/** Délais de la preuve, en heures ouvrées (lundi → vendredi) après le paiement. */
export const HEURES_RAPPEL_PREUVE = 24;
export const HEURES_RETARD_PREUVE = 72;
/** Facture d'un prestataire payé sur devis : relance tous les 3 jours ouvrés tant qu'elle manque. */
export const HEURES_RELANCE_FACTURE = 72;

export const CODE_MOBILE_MONEY = "MOBILE_MONEY";
export const CODE_CHEQUE = "CHEQUE";
export const CODE_VIREMENT = "VIREMENT";

// ── Étapes ───────────────────────────────────────────────────────────────────────────────────

export type ActionDecaissement = "valider" | "orienter" | "refuser" | "annuler" | "payer" | "joindrePreuve" | "refuserPreuve" | "reliquat";

/** Actions qui font changer d'étape (le retour de reliquat laisse la demande où elle est). */
export type ActionChangeantEtape = Exclude<ActionDecaissement, "reliquat">;

/** Étapes depuis lesquelles chaque action est possible. */
export const ETAPES_DE_DEPART: Record<ActionDecaissement, readonly StatutDecaissementValue[]> = {
  // Hors budget : l'administrateur valide (la demande va ensuite au comptable) ; le comptable valide
  // et oriente en une fois (orienter depuis « À valider »).
  valider: ["A_VALIDER"],
  // Orienter à nouveau (autre caisse, autre moyen) reste possible tant que ce n'est pas payé.
  orienter: ["A_VALIDER", "DEMANDEE", "A_PAYER"],
  refuser: STATUTS_AVANT_PAIEMENT,
  annuler: STATUTS_AVANT_PAIEMENT,
  payer: ["A_PAYER"],
  // Une preuve de plus peut s'ajouter à une demande déjà justifiée.
  joindrePreuve: ["PAYEE", "JUSTIFIEE"],
  refuserPreuve: ["JUSTIFIEE"],
  // Argent rendu à la caisse (facture plus petite que le montant remis), une fois payé.
  reliquat: ["PAYEE", "JUSTIFIEE"],
};

/** Étape atteinte après chaque action. */
export const ETAPE_ARRIVEE: Record<ActionChangeantEtape, StatutDecaissementValue> = {
  valider: "DEMANDEE",
  orienter: "A_PAYER",
  refuser: "REFUSEE",
  annuler: "ANNULEE",
  payer: "PAYEE",
  joindrePreuve: "JUSTIFIEE",
  refuserPreuve: "PAYEE",
};

/** Motif de refus si l'action n'est pas possible depuis cette étape, sinon null. */
export function refusEtape(statut: StatutDecaissementValue, action: ActionDecaissement): string | null {
  if (ETAPES_DE_DEPART[action].includes(statut)) return null;
  const etape = LIBELLES_STATUT_DECAISSEMENT[statut].toLowerCase();
  const deja = "Ce décaissement est déjà " + etape;
  switch (action) {
    case "valider":
      return statut === "DEMANDEE" || statut === "A_PAYER" ? "Cette demande hors budget est déjà validée." : deja + " : il ne peut plus être validé.";
    case "orienter":
      return deja + " : il ne peut plus être orienté.";
    case "refuser":
      return deja + " : il ne peut plus être refusé.";
    case "annuler":
      return deja + " : il ne peut plus être annulé.";
    case "payer":
      if (statut === "A_VALIDER") return "Cette demande hors budget n'est pas encore validée.";
      if (statut === "DEMANDEE") return "Ce décaissement n'a pas encore été orienté par le comptable (moyen de paiement et caisse).";
      return deja + " : il ne peut pas être payé.";
    case "joindrePreuve":
      return "La preuve se joint une fois le décaissement payé.";
    case "refuserPreuve":
      return "Aucune preuve à refuser : le décaissement n'est pas justifié.";
    case "reliquat":
      return "Le reliquat se rend une fois le décaissement payé.";
  }
}

// ── Moyen de paiement proposé ────────────────────────────────────────────────────────────────

/**
 * Moyen et caisse proposés au comptable : jusqu'au plafond des petites dépenses → espèces ; au-delà
 * → Mobile Money, sinon chèque, sinon virement. Un moyen n'est retenu que s'il est actif et lié à au
 * moins une caisse visible (la première par ordre alphabétique est proposée). À défaut : le premier
 * moyen actif qui a une caisse, sinon rien.
 */
export function proposerPaiement(opts: {
  montant: number;
  plafondPetiteDepense: number;
  moyens: readonly Pick<MoyenPaiementOption, "code" | "actif" | "ordre" | "caisses">[];
}): { modePaiement: string | null; cashRegisterId: number | null } {
  const caisseDe = (m: (typeof opts.moyens)[number]) =>
    (m.caisses ?? []).filter((c) => c.view).sort((a, b) => a.name.localeCompare(b.name, "fr"))[0] ?? null;
  const utilisables = opts.moyens.filter((m) => m.actif && caisseDe(m));
  const preferes = opts.montant <= opts.plafondPetiteDepense + 0.005 ? [CODE_ESPECES] : [CODE_MOBILE_MONEY, CODE_CHEQUE, CODE_VIREMENT];
  const choisi =
    preferes.map((code) => utilisables.find((m) => m.code === code)).find(Boolean) ??
    [...utilisables].sort((a, b) => a.ordre - b.ordre)[0] ??
    null;
  return choisi ? { modePaiement: choisi.code, cashRegisterId: caisseDe(choisi)!.id } : { modePaiement: null, cashRegisterId: null };
}

/** Référence du paiement exigée (n° de transaction, de chèque, de virement) : tout sauf les espèces. */
export const referenceRequise = (modePaiement: string | null | undefined): boolean => !!modePaiement && modePaiement !== CODE_ESPECES;

// ── Preuve et relances ───────────────────────────────────────────────────────────────────────

export type EtatPreuve = "SANS_OBJET" | "JUSTIFIEE" | "ATTENDUE" | "RAPPEL" | "RETARD";

/**
 * Où en est la preuve d'un décaissement :
 * - SANS_OBJET : pas encore payé (ou refusé, annulé) ;
 * - JUSTIFIEE  : preuve jointe ;
 * - ATTENDUE   : payé depuis moins de 24 h ouvrées ;
 * - RAPPEL     : payé depuis 24 h ouvrées ou plus (rappel au demandeur et au payeur) ;
 * - RETARD     : payé depuis 72 h ouvrées ou plus (alerte au comptable ; avertissement ⚠, jamais de blocage).
 * Après une preuve refusée, le délai repart du refus.
 */
export function etatPreuve(
  d: { statut: StatutDecaissementValue; payeAt?: Date | string | null; preuveRefuseeAt?: Date | string | null },
  maintenant: Date = new Date()
): EtatPreuve {
  if (d.statut === "JUSTIFIEE") return "JUSTIFIEE";
  if (d.statut !== "PAYEE" || !d.payeAt) return "SANS_OBJET";
  const depuis = d.preuveRefuseeAt ?? d.payeAt;
  const t = maintenant.getTime();
  if (t >= echeanceJustificatif(depuis, HEURES_RETARD_PREUVE).getTime()) return "RETARD";
  if (t >= echeanceJustificatif(depuis, HEURES_RAPPEL_PREUVE).getTime()) return "RAPPEL";
  return "ATTENDUE";
}

/** Décaissement tel que la minuterie des relances le lit. */
export interface DecaissementPourRelance {
  statut: StatutDecaissementValue;
  payeAt?: Date | string | null;
  preuveRefuseeAt?: Date | string | null;
  factureAttendue?: boolean;
  factureFournisseurId?: string | null;
  rappelPreuveAt?: Date | string | null;
  alertePreuveAt?: Date | string | null;
  relanceFactureAt?: Date | string | null;
}

export type RelanceDecaissement = "RAPPEL" | "RETARD" | "FACTURE";

/** Facture du prestataire encore attendue (payé sur devis, facture pas encore jointe). */
export const factureManquante = (d: { statut: StatutDecaissementValue; factureAttendue?: boolean; factureFournisseurId?: string | null }) =>
  d.statut === "PAYEE" && !!d.factureAttendue && !d.factureFournisseurId;

/**
 * Relance à envoyer maintenant, ou null :
 * - FACTURE : facture du prestataire attendue, tous les 3 jours ouvrés depuis le paiement (ou le refus
 *   de la facture), puis depuis la dernière relance ;
 * - RETARD  : preuve en retard (72 h ouvrées), une seule fois ;
 * - RAPPEL  : preuve attendue depuis 24 h ouvrées, une seule fois (pas si le retard est déjà là).
 * Un refus de preuve remet les relances à zéro : le délai repart du refus.
 */
export function relanceDue(d: DecaissementPourRelance, maintenant: Date = new Date()): RelanceDecaissement | null {
  if (d.statut !== "PAYEE" || !d.payeAt) return null;
  if (d.factureAttendue) {
    if (d.factureFournisseurId) return null;
    const depuis = d.relanceFactureAt ?? d.preuveRefuseeAt ?? d.payeAt;
    return maintenant.getTime() >= echeanceJustificatif(depuis, HEURES_RELANCE_FACTURE).getTime() ? "FACTURE" : null;
  }
  const etat = etatPreuve(d, maintenant);
  if (etat === "RETARD") return d.alertePreuveAt ? null : "RETARD";
  if (etat === "RAPPEL") return d.rappelPreuveAt ? null : "RAPPEL";
  return null;
}

// ── Qui peut faire quoi ──────────────────────────────────────────────────────────────────────

/** Compte qui agit : droits du rôle, départements et caisses sur lesquelles il peut payer. */
export interface CompteDecaissement {
  email: string;
  /** Départements du compte (Paramètres → Utilisateurs). */
  departementIds: readonly string[];
  /** Droit « Dépenser / payer » (comptable). */
  canPay: boolean;
  /** Droit « Valider au niveau direction ». */
  canValidateMensuel: boolean;
  /** Administrateur des comptes (valide aussi les décaissements hors budget). */
  canManageUsers: boolean;
  /** Caisses sur lesquelles le compte est autorisé à payer (Finance → Caisses). */
  caissesPayees: readonly number[];
}

const memeEmail = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Demander un décaissement sur une ligne : membre du département de la ligne, ou demandeur du budget. */
export function refusDemande(c: Pick<CompteDecaissement, "email" | "departementIds">, ligne: { departementId: string | null; demandeurBudgetEmail: string }): string | null {
  if (memeEmail(c.email, ligne.demandeurBudgetEmail)) return null;
  if (ligne.departementId && c.departementIds.includes(ligne.departementId)) return null;
  return "Seuls les membres du département de la ligne et la personne qui a demandé le budget peuvent demander un décaissement.";
}

/** Demander hors budget : pour un de ses départements. */
export function refusDemandeHorsBudget(c: CompteDecaissement, departementId: string | null | undefined): string | null {
  if (c.departementIds.length === 0) return "Votre compte n'est rattaché à aucun département : demandez à l'administrateur de vous en attribuer un.";
  if (!departementId || !c.departementIds.includes(departementId)) return "Choisissez un de vos départements.";
  return null;
}

/** Administrateur au sens des décaissements hors budget : direction ou gestion des comptes. */
export const estAdministrateur = (c: CompteDecaissement): boolean => c.canValidateMensuel || c.canManageUsers;

/**
 * Valider une demande hors budget : le comptable ou un administrateur ; jamais sa propre demande
 * (un autre regard, puisqu'aucun budget ne l'a autorisée avant).
 */
export function refusValidationHorsBudget(c: CompteDecaissement, d: { demandeParEmail: string }): string | null {
  if (!c.canPay && !estAdministrateur(c)) return "Réservé au comptable et aux administrateurs.";
  if (memeEmail(c.email, d.demandeParEmail)) return "Vous ne pouvez pas valider votre propre demande hors budget : un administrateur doit le faire.";
  return null;
}

/** Orienter (moyen, caisse) : le comptable ou la direction, y compris pour sa propre demande sur budget. */
export const peutOrienter = (c: CompteDecaissement): boolean => c.canPay || c.canValidateMensuel;

/** Refuser une demande : comme l'orientation ; hors budget à valider, les administrateurs aussi. */
export const peutRefuser = (c: CompteDecaissement, d: { statut: StatutDecaissementValue }): boolean =>
  peutOrienter(c) || (d.statut === "A_VALIDER" && estAdministrateur(c));

/** Payer : le comptable (toute caisse) ou une personne autorisée sur la caisse ; jamais sa propre demande. */
export function refusPaiement(c: CompteDecaissement, d: { cashRegisterId: number | null; demandeParEmail: string }): string | null {
  if (memeEmail(c.email, d.demandeParEmail)) return "Vous ne pouvez pas payer votre propre demande : une autre personne autorisée sur la caisse doit le faire.";
  if (c.canPay) return null;
  if (d.cashRegisterId !== null && c.caissesPayees.includes(d.cashRegisterId)) return null;
  return "Vous n'êtes pas autorisé à payer sur cette caisse.";
}

/**
 * Retour de reliquat (argent rendu à la caisse) : enregistré par qui reçoit l'argent — une personne
 * autorisée sur la caisse du paiement, ou le comptable —, jamais par le demandeur lui-même. Une seule
 * fois par décaissement, et pas avec un bon de commande (la différence se règle sur le bon).
 */
export function refusReliquat(
  c: CompteDecaissement,
  d: { cashRegisterId: number | null; demandeParEmail: string; montantReliquat?: unknown; commandeId?: string | null }
): string | null {
  if (d.montantReliquat != null) return "Le reliquat de ce décaissement est déjà rendu.";
  if (d.commandeId) return "Avec un bon de commande, la différence se règle sur le bon.";
  if (memeEmail(c.email, d.demandeParEmail)) return "Vous ne pouvez pas enregistrer le retour de votre propre décaissement : la personne qui reçoit l'argent à la caisse le fait.";
  if (c.canPay) return null;
  if (d.cashRegisterId !== null && c.caissesPayees.includes(d.cashRegisterId)) return null;
  return "Seuls le comptable et les personnes autorisées sur cette caisse enregistrent un retour de reliquat.";
}

/** Annuler : le demandeur seul, avant paiement (le comptable, lui, refuse avec un motif). */
export function refusAnnulation(c: CompteDecaissement, d: { demandeParEmail: string }): string | null {
  return memeEmail(c.email, d.demandeParEmail) ? null : "Seule la personne qui a fait la demande peut l'annuler.";
}

/** Joindre une preuve : le demandeur, la personne qui a payé, ou le comptable. */
export function refusPreuve(c: CompteDecaissement, d: { demandeParEmail: string; payeParEmail: string | null }): string | null {
  if (c.canPay || memeEmail(c.email, d.demandeParEmail) || memeEmail(c.email, d.payeParEmail)) return null;
  return "Seuls le demandeur, la personne qui a payé et le comptable peuvent joindre la preuve.";
}

/** Refuser une preuve (illisible, ne correspond pas) : le comptable ou la direction. */
export const peutRefuserPreuve = (c: CompteDecaissement): boolean => c.canPay || c.canValidateMensuel;

// ── Numéro ───────────────────────────────────────────────────────────────────────────────────

/** « DEC-2026-0007 » : numéro suivant de l'année, à partir des numéros existants de cette année. */
export function prochainNumeroDecaissement(annee: number, existants: readonly string[]): string {
  const prefixe = `DEC-${annee}-`;
  const max = existants.reduce((m, n) => (n.startsWith(prefixe) ? Math.max(m, parseInt(n.slice(prefixe.length), 10) || 0) : m), 0);
  return `${prefixe}${String(max + 1).padStart(4, "0")}`;
}

// ── Ce que le compte peut faire sur une demande, onglets de la page ──────────────────────────

/** Décaissement tel que les règles d'écran le lisent. */
export interface DecaissementPourDroits {
  statut: StatutDecaissementValue;
  demandeParEmail: string;
  payeParEmail: string | null;
  cashRegisterId: number | null;
  montantReliquat?: unknown; // Decimal, nombre ou null : seule sa présence compte
  commandeId?: string | null;
}

/** Actions que ce compte peut faire sur cette demande, à son étape actuelle (boutons à afficher). */
export function actionsPossibles(c: CompteDecaissement, d: DecaissementPourDroits): ActionDecaissement[] {
  const ok = (a: ActionDecaissement, droit: boolean) => (droit && !refusEtape(d.statut, a) ? [a] : []);
  const valideOk = !refusValidationHorsBudget(c, d);
  return [
    ...ok("valider", valideOk),
    // Hors budget pas encore validée : orienter = valider en même temps (jamais sa propre demande).
    ...ok("orienter", peutOrienter(c) && (d.statut !== "A_VALIDER" || valideOk)),
    ...ok("refuser", peutRefuser(c, d)),
    ...ok("annuler", !refusAnnulation(c, d)),
    ...ok("payer", !refusPaiement(c, d)),
    ...ok("joindrePreuve", !refusPreuve(c, d)),
    ...ok("refuserPreuve", peutRefuserPreuve(c)),
    ...ok("reliquat", !refusReliquat(c, d)),
  ];
}

export const ONGLETS_DECAISSEMENT = ["mes", "a-valider", "a-orienter", "a-payer", "preuve-attendue", "en-retard", "historique"] as const;
export type OngletDecaissement = (typeof ONGLETS_DECAISSEMENT)[number];

export const LIBELLES_ONGLET_DECAISSEMENT: Record<OngletDecaissement, string> = {
  mes: "Mes demandes",
  "a-valider": "À valider",
  "a-orienter": "À orienter",
  "a-payer": "À payer",
  "preuve-attendue": "Preuve attendue",
  "en-retard": "En retard",
  historique: "Historique",
};

/** Suivi de tous les décaissements : le comptable et la direction. */
export const suitTout = (c: CompteDecaissement): boolean => c.canPay || c.canValidateMensuel;

/**
 * Onglets visibles : chacun voit ses demandes ; « À valider » pour le comptable et les
 * administrateurs ; « À orienter » pour le comptable et la direction ; « À payer » et les preuves
 * pour eux et les personnes autorisées sur une caisse ; l'historique complet pour le comptable, la
 * direction et les administrateurs.
 */
export function ongletsVisibles(c: CompteDecaissement): OngletDecaissement[] {
  const payeur = suitTout(c) || c.caissesPayees.length > 0;
  return ONGLETS_DECAISSEMENT.filter((o) => {
    switch (o) {
      case "mes":
        return true;
      case "a-valider":
        return c.canPay || estAdministrateur(c);
      case "a-orienter":
        return peutOrienter(c);
      case "a-payer":
      case "preuve-attendue":
      case "en-retard":
        return payeur;
      case "historique":
        return suitTout(c) || estAdministrateur(c);
    }
  });
}
