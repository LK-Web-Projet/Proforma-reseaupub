/**
 * Décaissements (docs/plan-decaissements-budget.md) : opérations en base, sur budget et hors budget.
 * Chaque fonction s'appelle dans une transaction Prisma ; les règles (étapes, droits, moyen proposé,
 * blocage) sont dans lib/decaissements/regles.ts.
 *
 * Le changement d'étape se fait par une mise à jour conditionnelle (« seulement si l'étape est
 * encore X ») : deux clics simultanés ne font jamais deux paiements ni deux décisions.
 */
import { ActionBudget, CategorieDepense, NatureDepense, OperationType, PaiementType, Prisma, SourceDepense, StatutFactureFournisseur, StatutLigneBudget } from "@prisma/client";
import { BUDGET_EPSILON, etatDepensable, getLigneDisponible, logBudget, recalculerStatutBudget } from "@/lib/budgetSuivi";
import { recordCashMovement } from "@/lib/cashJournal";
import { safeCreatedById } from "@/lib/authz";
import { verrouillerProforma } from "@/lib/annulationEcriture";
import { journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { budgetsDeLaProforma, enregistrerDepense } from "@/lib/depenses/enregistrerDepense";
import { controlerPaiementCommande, controlerPaiementFacture, controlerPaiementFactureSansBudget, PaiementCommandeError } from "@/lib/commandeFournisseurSuivi";
import { exigeBonDeCommande } from "@/lib/typeFournisseur";
import { erreurMoyenEtCaisse } from "@/lib/moyensPaiementServeur";
import type { SavedFile } from "@/lib/uploadDemandeBudget";
import { PAYEUR_POSSIBLE } from "@/lib/decaissements/payeurs";
import {
  ETAPE_ARRIVEE,
  etatPreuve,
  ETAPES_DE_DEPART,
  peutOrienter,
  peutRefuser,
  peutRefuserPreuve,
  prochainNumeroDecaissement,
  referenceRequise,
  refusAnnulation,
  refusDemande,
  refusDemandeHorsBudget,
  refusEtape,
  refusPaiement,
  refusPreuve,
  refusValidationHorsBudget,
  refusReliquat,
  type ActionChangeantEtape,
  type CompteDecaissement,
  type StatutDecaissementValue,
} from "@/lib/decaissements/regles";

type Db = Prisma.TransactionClient;

/** Refus métier → réponse 400 (ou `status`) avec le message tel quel. */
export class DecaissementError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** Compte qui agit, tel que le serveur le connaît. */
export interface CompteServeurDecaissement extends CompteDecaissement {
  userId: string;
  nom: string | null;
}

const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} FCFA`;
const texte = (v: string | null | undefined) => (v ?? "").trim();

/**
 * Caisses sur lesquelles un compte peut payer les décaissements : celles où il figure dans « Qui peut
 * payer sur cette caisse », à condition que son rôle ait le droit « Saisir au journal de caisse ». Sans
 * ce droit, la liste ne lui donne rien (le comptable, lui, paie sur toutes les caisses).
 */
export async function caissesPayeesDuCompte(db: Db, userId: string): Promise<number[]> {
  const liens = await db.caissePayeur.findMany({ where: { userId, user: PAYEUR_POSSIBLE }, select: { cashRegisterId: true } });
  return liens.map((l) => l.cashRegisterId);
}

async function trouver(db: Db, id: string) {
  const d = await db.decaissementBudget.findUnique({
    where: { id },
    include: { ligne: { select: { designation: true } }, departement: { select: { nom: true } } },
  });
  if (!d) throw new DecaissementError("Décaissement introuvable.", 404);
  return d;
}

/** Ce qui est décaissé : la ligne de budget, ou « hors budget — département ». */
const libelleObjet = (d: { horsBudget: boolean; ligne: { designation: string } | null; departement: { nom: string } | null }) =>
  d.horsBudget ? `hors budget — ${d.departement?.nom ?? "département ?"}` : d.ligne?.designation ?? "ligne ?";

/**
 * Passe le décaissement à l'étape d'arrivée de `action`, seulement s'il est encore à une étape de
 * départ autorisée. Sinon (déjà traité entre-temps par quelqu'un d'autre) : refus.
 */
async function changerEtape(
  db: Db,
  d: { id: string; statut: StatutDecaissementValue },
  action: ActionChangeantEtape,
  data: Prisma.DecaissementBudgetUncheckedUpdateManyInput
) {
  const refus = refusEtape(d.statut, action);
  if (refus) throw new DecaissementError(refus, 409);
  const { count } = await db.decaissementBudget.updateMany({
    where: { id: d.id, statut: { in: [...ETAPES_DE_DEPART[action]] } },
    data: { ...data, statut: ETAPE_ARRIVEE[action] },
  });
  if (count === 0) throw new DecaissementError("Ce décaissement vient d'être traité par quelqu'un d'autre : rechargez la page.", 409);
}

/** Historique du décaissement, et de son budget s'il en a un. */
async function journal(
  db: Db,
  d: { id: string; numero: string; demandeBudgetId: string | null },
  c: CompteServeurDecaissement,
  action: ActionBudget,
  details: string,
  montant?: number
) {
  await db.historiqueDecaissement.create({
    data: { decaissementId: d.id, action, details, montant: montant ?? null, auteurEmail: c.email, auteurNom: c.nom },
  });
  if (d.demandeBudgetId) {
    await logBudget(db, { demandeBudgetId: d.demandeBudgetId, action, auteurEmail: c.email, auteurNom: c.nom, details: `${d.numero} — ${details}`, montant: montant ?? null });
  }
}

// ── Demandes ─────────────────────────────────────────────────────────────────────────────────

/** Prestataire payé (facultatif) : par son bon de commande, sa facture en attente, ou sur devis. */
export interface PrestataireDemande {
  fournisseurId: string;
  commandeId?: string | null;
  natureCommande?: "AVANCE" | "SOLDE" | null;
  factureFournisseurId?: string | null;
}

interface EntreeCommune {
  /** Identifiant donné d'avance (devis enregistrés sous ce nom avant la transaction). */
  id?: string;
  montant: number;
  objet: string;
  beneficiaireNom: string;
  beneficiaireTelephone?: string | null;
  prestataire?: PrestataireDemande | null;
  /** Devis ou proforma du prestataire, déjà enregistrés (paiement sur devis). */
  devis?: SavedFile[];
}

export interface EntreeDemandeDecaissement extends EntreeCommune {
  ligneId: string;
  /** Budget lié à plusieurs proformas : celle à laquelle imputer (une seule : d'office). */
  invoiceId?: string | null;
}

export interface EntreeDemandeHorsBudget extends EntreeCommune {
  /** Campagne sans budget : sa proforma (département alors facultatif). Sinon hors budget pur. */
  invoiceId?: string | null;
  departementId?: string | null;
  categorie: CategorieDepense;
  raisonHorsBudget: string;
}

function controlerEntree(e: EntreeCommune) {
  if (!(e.montant > 0)) throw new DecaissementError("Le montant doit être supérieur à 0.");
  const objet = texte(e.objet);
  const beneficiaireNom = texte(e.beneficiaireNom);
  if (objet.length < 3) throw new DecaissementError("Indiquez l'objet du décaissement (3 caractères au moins).");
  if (beneficiaireNom.length < 2) throw new DecaissementError("Indiquez à qui remettre l'argent.");
  return { objet, beneficiaireNom, beneficiaireTelephone: texte(e.beneficiaireTelephone) || null };
}

/** Un refus des règles des bons et factures devient un refus de décaissement (message tel quel). */
async function regleFournisseur<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof PaiementCommandeError) throw new DecaissementError(e.message);
    throw e;
  }
}

/**
 * Prestataire payé : avance ou solde de son bon de commande, ou sa facture en attente (contrôles des
 * bons et factures, réservations comprises) ; sinon paiement sur devis, et sa facture sera attendue
 * après le paiement. Un « Fournisseur » passe toujours par un bon de commande.
 */
async function controlerPrestataire(
  db: Db,
  p: PrestataireDemande,
  ctx: { ligneId: string | null; invoiceId: string | null; montant: number; nbDevis: number }
) {
  const f = await db.fournisseur.findUnique({ where: { id: p.fournisseurId }, select: { id: true, entreprise: true, typeFournisseur: true, actif: true } });
  if (!f || !f.actif) throw new DecaissementError("Prestataire introuvable ou désactivé.");

  if (p.commandeId) {
    const nature = p.natureCommande === "SOLDE" ? NatureDepense.SOLDE : NatureDepense.AVANCE;
    const commande = await db.commandeFournisseur.findUnique({
      where: { id: p.commandeId },
      select: { fournisseurId: true, factures: { where: { status: StatutFactureFournisseur.EN_ATTENTE }, select: { id: true } } },
    });
    if (!commande || commande.fournisseurId !== f.id) throw new DecaissementError("Ce bon de commande n'est pas celui de ce prestataire.");
    // Solde : la facture en attente du bon, d'office s'il n'y en a qu'une.
    const factureId = nature === NatureDepense.SOLDE ? p.factureFournisseurId ?? (commande.factures.length === 1 ? commande.factures[0].id : null) : null;
    await regleFournisseur(() =>
      controlerPaiementCommande(db, { commandeId: p.commandeId!, ligneBudgetId: ctx.ligneId, invoiceId: ctx.invoiceId, nature, montant: ctx.montant, factureFournisseurId: factureId })
    );
    return { fournisseurId: f.id, commandeId: p.commandeId, natureCommande: nature, factureFournisseurId: factureId, factureAttendue: false };
  }

  if (p.factureFournisseurId) {
    const { facture } = await regleFournisseur(() =>
      ctx.ligneId
        ? controlerPaiementFacture(db, { factureFournisseurId: p.factureFournisseurId!, ligneBudgetId: ctx.ligneId, montant: ctx.montant })
        : controlerPaiementFactureSansBudget(db, { factureFournisseurId: p.factureFournisseurId!, montant: ctx.montant })
    );
    if (facture.fournisseurId !== f.id) throw new DecaissementError("Cette facture n'est pas celle de ce prestataire.");
    return { fournisseurId: f.id, commandeId: null, natureCommande: null, factureFournisseurId: facture.id, factureAttendue: false };
  }

  if (exigeBonDeCommande(f.typeFournisseur)) {
    throw new DecaissementError(`${f.entreprise} est un fournisseur : son paiement passe par un bon de commande.`);
  }
  if (ctx.nbDevis === 0) throw new DecaissementError("Joignez le devis (ou la proforma) du prestataire.");
  return { fournisseurId: f.id, commandeId: null, natureCommande: null, factureFournisseurId: null, factureAttendue: true };
}

const SANS_PRESTATAIRE = { fournisseurId: null, commandeId: null, natureCommande: null, factureFournisseurId: null, factureAttendue: false };

/** Numéro de l'année : verrou le temps de la transaction, pour que deux demandes n'aient pas le même. */
async function nouveauNumero(db: Db, maintenant: Date) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('numero-decaissement'))`;
  const annee = maintenant.getFullYear();
  const existants = await db.decaissementBudget.findMany({ where: { numero: { startsWith: `DEC-${annee}-` } }, select: { numero: true } });
  return prochainNumeroDecaissement(annee, existants.map((x) => x.numero));
}

/** Devis joints à la demande. */
async function enregistrerDevis(db: Db, decaissementId: string, devis: SavedFile[] | undefined, email: string) {
  if (!devis || devis.length === 0) return;
  await db.pieceDecaissement.createMany({ data: devis.map((f) => ({ decaissementId, ...f, ajouteParEmail: email.toLowerCase() })) });
}

/**
 * Demande de décaissement sur une ligne accordée : réserve le montant (verrou sur la ligne, pour que
 * deux demandes simultanées ne la dépassent pas). Jamais bloquée : un demandeur en retard de preuves
 * est seulement averti (ajout du 30/12/2026).
 */
export async function demanderDecaissement(db: Db, c: CompteServeurDecaissement, e: EntreeDemandeDecaissement, maintenant = new Date()) {
  const saisie = controlerEntree(e);
  const ligne = await db.demandeBudgetLigne.findUnique({ where: { id: e.ligneId }, include: { demandeBudget: { include: { proformas: true } } } });
  if (!ligne) throw new DecaissementError("Ligne de budget introuvable.", 404);
  const demande = ligne.demandeBudget;
  const refus = refusDemande(c, { departementId: ligne.departementId, demandeurBudgetEmail: demande.requesterEmail });
  if (refus) throw new DecaissementError(refus, 403);
  if (ligne.statutValidation !== StatutLigneBudget.ACCORDEE) {
    throw new DecaissementError(ligne.statutValidation === StatutLigneBudget.RETIREE ? "Cette ligne a été retirée du budget." : "Cette ligne n'est pas encore accordée.");
  }
  const etat = await etatDepensable(db, demande, ligne);
  if (!etat.depensable) throw new DecaissementError(etat.motif!);

  // Proforma imputée : celle du budget s'il n'y en a qu'une, sinon celle choisie.
  const proformas = (demande.proformas ?? []).map((p) => p.invoiceId);
  const invoiceId = proformas.length === 1 ? proformas[0] : proformas.length === 0 ? null : e.invoiceId ?? null;
  if (proformas.length > 1 && (!invoiceId || !proformas.includes(invoiceId))) {
    throw new DecaissementError("Ce budget couvre plusieurs proformas : choisissez celle de ce décaissement.");
  }

  await db.$queryRaw`SELECT id FROM "DemandeBudgetLigne" WHERE id = ${ligne.id} FOR UPDATE`;
  const dispo = await getLigneDisponible(db, ligne);
  if (e.montant > dispo.reste + BUDGET_EPSILON) {
    throw new DecaissementError(
      `Il reste ${fcfa(Math.max(dispo.reste, 0))} disponibles sur la ligne « ${ligne.designation} »${dispo.reserve > BUDGET_EPSILON ? ` (${fcfa(dispo.reserve)} déjà réservés par d'autres demandes)` : ""}.`
    );
  }
  const prestataire = e.prestataire
    ? await controlerPrestataire(db, e.prestataire, { ligneId: ligne.id, invoiceId, montant: e.montant, nbDevis: e.devis?.length ?? 0 })
    : SANS_PRESTATAIRE;

  const numero = await nouveauNumero(db, maintenant);
  const d = await db.decaissementBudget.create({
    data: {
      ...(e.id ? { id: e.id } : {}),
      numero,
      demandeBudgetId: demande.id,
      ligneId: ligne.id,
      departementId: ligne.departementId,
      categorie: ligne.categorie,
      invoiceId,
      montant: e.montant,
      ...saisie,
      ...prestataire,
      demandeParEmail: c.email.toLowerCase(),
      demandeParNom: c.nom,
    },
  });
  await enregistrerDevis(db, d.id, e.devis, c.email);
  await journal(db, d, c, ActionBudget.DECAISSEMENT_DEMANDE, `${ligne.designation} — ${saisie.objet} — pour ${saisie.beneficiaireNom}`, e.montant);
  return d;
}

/**
 * Demande « À valider » (comptable ou administrateur), sans ligne de budget : pour une campagne SANS
 * budget (sa proforma : la dépense compte dans sa marge ; département facultatif), ou hors budget pur
 * pour un de ses départements. Une campagne qui a un budget passe par ce budget (ligne, dépassement
 * ou nouvelle ligne). Pas de réservation sur une ligne.
 */
export async function demanderDecaissementHorsBudget(db: Db, c: CompteServeurDecaissement, e: EntreeDemandeHorsBudget, maintenant = new Date()) {
  const saisie = controlerEntree(e);
  const invoiceId = e.invoiceId || null;
  const departementId = e.departementId || null;
  if (invoiceId) {
    const proforma = await db.invoice.findUnique({ where: { id: invoiceId }, select: { numero: true } });
    if (!proforma) throw new DecaissementError("Proforma introuvable.", 404);
    const budgets = await budgetsDeLaProforma(db, invoiceId);
    if (budgets.length > 0) {
      throw new DecaissementError(
        `Cette campagne a un budget (${budgets.map((b) => b.numero).join(", ")}) : demandez le décaissement sur une de ses lignes, ou un dépassement ou une nouvelle ligne.`
      );
    }
  }
  if (!invoiceId || departementId) {
    const refus = refusDemandeHorsBudget(c, departementId);
    if (refus) throw new DecaissementError(refus, 403);
  }
  const raison = texte(e.raisonHorsBudget);
  if (raison.length < 5) throw new DecaissementError("Expliquez pourquoi cette dépense n'est pas dans un budget (5 caractères au moins).");
  const departement = departementId ? await db.departement.findUnique({ where: { id: departementId }, select: { nom: true, actif: true } }) : null;
  if (departementId && (!departement || !departement.actif)) throw new DecaissementError("Département introuvable ou désactivé.");
  const prestataire = e.prestataire
    ? await controlerPrestataire(db, e.prestataire, { ligneId: null, invoiceId, montant: e.montant, nbDevis: e.devis?.length ?? 0 })
    : SANS_PRESTATAIRE;

  const numero = await nouveauNumero(db, maintenant);
  const d = await db.decaissementBudget.create({
    data: {
      ...(e.id ? { id: e.id } : {}),
      numero,
      horsBudget: true,
      statut: "A_VALIDER",
      departementId,
      invoiceId,
      categorie: e.categorie,
      raisonHorsBudget: raison,
      montant: e.montant,
      ...saisie,
      ...prestataire,
      demandeParEmail: c.email.toLowerCase(),
      demandeParNom: c.nom,
    },
  });
  await enregistrerDevis(db, d.id, e.devis, c.email);
  await journal(db, d, c, ActionBudget.DECAISSEMENT_DEMANDE, `${invoiceId ? "campagne sans budget" : `hors budget — ${departement?.nom ?? ""}`} — ${saisie.objet} — pour ${saisie.beneficiaireNom}`, e.montant);
  return d;
}

/** Ce que le demandeur a payé sans preuve depuis 72 h ouvrées ou plus (avertissement ⚠, jamais un blocage). */
export async function retardsDuDemandeur(db: Db, email: string, maintenant = new Date()) {
  const payes = await db.decaissementBudget.findMany({
    where: { demandeParEmail: { equals: email.trim(), mode: "insensitive" }, statut: "PAYEE" },
    select: { statut: true, payeAt: true, preuveRefuseeAt: true, montant: true },
  });
  const enRetard = payes.filter((d) => etatPreuve(d, maintenant) === "RETARD");
  return { nb: enRetard.length, montant: enRetard.reduce((s, d) => s + Number(d.montant), 0) };
}

// ── Validation (hors budget), orientation, refus, annulation ─────────────────────────────────

/** Validation d'une demande hors budget par un administrateur : elle va au comptable pour l'orientation. */
export async function validerDecaissement(db: Db, c: CompteServeurDecaissement, id: string) {
  const d = await trouver(db, id);
  const refus = refusValidationHorsBudget(c, d);
  if (refus) throw new DecaissementError(refus, 403);
  await changerEtape(db, d, "valider", { valideParEmail: c.email, valideParNom: c.nom, valideAt: new Date() });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_ORIENTE, "hors budget validé", Number(d.montant));
  return d;
}

/**
 * Moyen et caisse choisis par le comptable (ou la direction) : la demande passe « À payer ». Hors
 * budget pas encore validée : le comptable la valide en même temps (jamais sa propre demande).
 */
export async function orienterDecaissement(
  db: Db,
  c: CompteServeurDecaissement,
  id: string,
  o: { modePaiement: string; cashRegisterId: number; note?: string | null }
) {
  if (!peutOrienter(c)) throw new DecaissementError("Réservé au comptable et à la direction.", 403);
  const d = await trouver(db, id);
  const validationEnMemeTemps = d.statut === "A_VALIDER";
  if (validationEnMemeTemps) {
    const refus = refusValidationHorsBudget(c, d);
    if (refus) throw new DecaissementError(refus, 403);
  }
  const erreur = await erreurMoyenEtCaisse(db, o.modePaiement, o.cashRegisterId);
  if (erreur) throw new DecaissementError(erreur);

  const maintenant = new Date();
  await changerEtape(db, d, "orienter", {
    modePaiement: o.modePaiement,
    cashRegisterId: o.cashRegisterId,
    noteOrientation: texte(o.note) || null,
    orienteParEmail: c.email,
    orienteParNom: c.nom,
    orienteAt: maintenant,
    ...(validationEnMemeTemps ? { valideParEmail: c.email, valideParNom: c.nom, valideAt: maintenant } : {}),
  });
  await journal(
    db,
    d,
    c,
    ActionBudget.DECAISSEMENT_ORIENTE,
    [validationEnMemeTemps ? "hors budget validé" : null, `moyen ${o.modePaiement}`, `caisse n° ${o.cashRegisterId}`]
      .filter(Boolean)
      .join(" — "),
    Number(d.montant)
  );
  return { decaissement: d, valideEnMemeTemps: validationEnMemeTemps };
}

/** Refus avant paiement (comptable, direction ; hors budget à valider : administrateurs aussi), avec motif. */
export async function refuserDecaissement(db: Db, c: CompteServeurDecaissement, id: string, motif: string) {
  const m = texte(motif);
  if (m.length < 3) throw new DecaissementError("Indiquez le motif du refus (3 caractères au moins).");
  const d = await trouver(db, id);
  if (!peutRefuser(c, d)) throw new DecaissementError("Réservé au comptable et aux administrateurs.", 403);
  await changerEtape(db, d, "refuser", { motifRefus: m, refuseParEmail: c.email, refuseAt: new Date() });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_REFUSE, m, Number(d.montant));
  return d;
}

/** Annulation par le demandeur, avant paiement : la réservation éventuelle est libérée. */
export async function annulerDecaissement(db: Db, c: CompteServeurDecaissement, id: string) {
  const d = await trouver(db, id);
  const refus = refusAnnulation(c, d);
  if (refus) throw new DecaissementError(refus, 403);
  await changerEtape(db, d, "annuler", { annuleAt: new Date() });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_ANNULE, "annulée par le demandeur", Number(d.montant));
  return d;
}

// ── Caisse : payer ───────────────────────────────────────────────────────────────────────────

/**
 * Paiement : la demande passe « Payée » (une seule fois), puis la sortie de caisse est enregistrée
 * dans la même transaction (lib/depenses/enregistrerDepense.ts : solde de la caisse ; sur budget,
 * budget ouvert, plafond, séparation des tâches et dépense sur la ligne ; hors budget, sortie de
 * caisse seule avec sa catégorie). Avec une preuve : directement « Justifiée ».
 */
export async function payerDecaissement(
  db: Db,
  c: CompteServeurDecaissement,
  id: string,
  p: { reference?: string | null; justificatifs?: SavedFile[] } = {}
) {
  const d = await trouver(db, id);
  const refusEtat = refusEtape(d.statut, "payer");
  if (refusEtat) throw new DecaissementError(refusEtat, 409);
  if (!d.modePaiement || d.cashRegisterId === null) throw new DecaissementError("Le comptable doit d'abord choisir le moyen de paiement et la caisse.");
  const refus = refusPaiement(c, d);
  if (refus) throw new DecaissementError(refus, 403);
  const reference = texte(p.reference);
  if (referenceRequise(d.modePaiement) && !reference) {
    throw new DecaissementError("Indiquez la référence du paiement (n° de transaction, de chèque ou de virement).");
  }

  const maintenant = new Date();
  // D'abord l'étape (libère la réservation de cette demande), puis la sortie qui la remplace.
  await changerEtape(db, d, "payer", { payeParEmail: c.email, payeParNom: c.nom, payeAt: maintenant, referencePaiement: reference || null });
  const justificatifs = p.justificatifs ?? [];
  const montant = Number(d.montant);
  // Facture du prestataire déjà là (facture réglée, ou solde d'un bon) : elle fait preuve.
  const factureDejaLa = !!d.factureFournisseurId;
  const quoi = libelleObjet(d);
  const { budgetDepense, cashJournalEntry } = await enregistrerDepense(db, {
    source: SourceDepense.MANUEL,
    auteur: { userId: c.userId, email: c.email, name: c.nom },
    montant,
    dateDepense: maintenant,
    cashRegisterId: d.cashRegisterId,
    nomReceveur: d.beneficiaireNom,
    modePaiement: d.modePaiement,
    notes: `Décaissement ${d.numero} — ${d.objet}`,
    ...(d.horsBudget ? { sansBudget: true, categorie: d.categorie } : { ligneBudgetId: d.ligneId, demandeBudgetId: d.demandeBudgetId }),
    invoiceId: d.invoiceId,
    commandeId: d.commandeId,
    nature: d.natureCommande ?? undefined,
    factureFournisseurId: d.factureFournisseurId,
    justificatifs,
    justifieAilleurs: factureDejaLa,
    motifSansJustificatif: d.factureAttendue ? `Facture du prestataire attendue (décaissement ${d.numero})` : `Preuve attendue (décaissement ${d.numero})`,
    libelle: `Décaissement ${d.numero} — ${quoi} — ${d.beneficiaireNom}`,
    methode: d.modePaiement,
    reference: reference || d.numero,
  });
  if (!d.horsBudget && !budgetDepense) throw new DecaissementError("La dépense n'a pas pu être enregistrée sur la ligne.");
  // Hors budget : les pièces jointes au paiement vont sur l'écriture de caisse.
  if (d.horsBudget && justificatifs.length > 0) {
    await db.cashJournalAttachment.createMany({ data: justificatifs.map((f) => ({ cashJournalId: cashJournalEntry.id, ...f })) });
  }
  await db.decaissementBudget.update({
    where: { id: d.id },
    data: {
      ...(budgetDepense ? { budgetDepenseId: budgetDepense.id } : { cashJournalEntryId: cashJournalEntry.id }),
      ...(justificatifs.length > 0 || factureDejaLa ? { statut: "JUSTIFIEE", justifieAt: maintenant } : {}),
    },
  });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_PAYE, [`pour ${d.beneficiaireNom}`, reference ? `réf. ${reference}` : null, justificatifs.length > 0 || factureDejaLa ? "preuve jointe" : d.factureAttendue ? "facture du prestataire attendue" : "preuve attendue"].filter(Boolean).join(" — "), montant);
  return { decaissement: d, budgetDepense, cashJournalEntry };
}

// ── Preuve ───────────────────────────────────────────────────────────────────────────────────

/**
 * Preuve jointe (demandeur, payeur ou comptable) : sur la dépense de la ligne (budget) ou sur
 * l'écriture de caisse (hors budget) ; la demande passe « Justifiée ».
 */
export async function joindrePreuveDecaissement(db: Db, c: CompteServeurDecaissement, id: string, fichiers: SavedFile[]) {
  if (fichiers.length === 0) throw new DecaissementError("Joignez au moins un fichier.");
  const d = await trouver(db, id);
  const refus = refusPreuve(c, d);
  if (refus) throw new DecaissementError(refus, 403);
  if (!d.budgetDepenseId && !d.cashJournalEntryId) throw new DecaissementError(refusEtape(d.statut, "joindrePreuve") ?? "Ce décaissement n'a pas encore été payé.", 409);
  if (d.factureAttendue && !d.factureFournisseurId) throw new DecaissementError("Joignez la facture du prestataire (numéro, date, montant).");
  await changerEtape(db, d, "joindrePreuve", { justifieAt: new Date(), motifPreuveRefusee: null });
  if (d.budgetDepenseId) {
    await db.demandeBudgetAttachment.createMany({
      data: fichiers.map((f) => ({ demandeBudgetId: d.demandeBudgetId!, depenseId: d.budgetDepenseId!, kind: "PREUVE_PAIEMENT" as const, ...f })),
    });
    await db.budgetDepense.update({ where: { id: d.budgetDepenseId }, data: { sansJustificatif: false, motifSansJustificatif: null } });
  } else {
    await db.cashJournalAttachment.createMany({ data: fichiers.map((f) => ({ cashJournalId: d.cashJournalEntryId!, ...f })) });
  }
  await journal(db, d, c, ActionBudget.DECAISSEMENT_PREUVE, fichiers.map((f) => f.fileName).join(", "));
}

/** Preuve refusée (illisible, ne correspond pas), avec motif : retour à « Payée, preuve attendue ». */
export async function refuserPreuveDecaissement(db: Db, c: CompteServeurDecaissement, id: string, motif: string) {
  if (!peutRefuserPreuve(c)) throw new DecaissementError("Réservé au comptable et à la direction.", 403);
  const m = texte(motif);
  if (m.length < 3) throw new DecaissementError("Indiquez pourquoi la preuve est refusée (3 caractères au moins).");
  const d = await trouver(db, id);
  // Facture de prestataire jointe par le décaissement (paiement sur devis) : retirée, une autre est attendue.
  const factureARetirer = d.factureAttendue ? d.factureFournisseurId : null;
  await changerEtape(db, d, "refuserPreuve", {
    justifieAt: null,
    motifPreuveRefusee: m,
    preuveRefuseeAt: new Date(),
    // Les relances repartent du refus (rappel 24 h, retard 72 h, facture tous les 3 jours ouvrés).
    rappelPreuveAt: null,
    alertePreuveAt: null,
    relanceFactureAt: null,
    ...(factureARetirer ? { factureFournisseurId: null } : {}),
  });
  if (factureARetirer) {
    if (d.budgetDepenseId) await db.budgetDepense.update({ where: { id: d.budgetDepenseId }, data: { factureFournisseurId: null } });
    await db.factureFournisseur.delete({ where: { id: factureARetirer } });
  }
  await journal(db, d, c, ActionBudget.DECAISSEMENT_PREUVE_REFUSEE, m);
}

// ── Facture du prestataire (paiement sur devis) ──────────────────────────────────────────────

/**
 * Facture du prestataire jointe après un paiement sur devis (depuis le décaissement ou la fiche du
 * prestataire) : elle devient une facture « payée » du prestataire, réglée par ce paiement, ET la
 * preuve du décaissement (qui passe « Justifiée »). Saisie une seule fois. Montant au plus égal au
 * montant payé ; en dessous, l'écart est un reliquat à rendre.
 */
export async function joindreFacturePrestataire(
  db: Db,
  c: CompteServeurDecaissement,
  id: string,
  e: { reference: string; date: Date; montant: number; fichier: SavedFile }
) {
  const d = await trouver(db, id);
  const refus = refusPreuve(c, d);
  if (refus) throw new DecaissementError(refus, 403);
  if (!d.factureAttendue || !d.fournisseurId) throw new DecaissementError("Ce décaissement n'attend pas de facture de prestataire.");
  if (d.factureFournisseurId) throw new DecaissementError("La facture du prestataire est déjà jointe.", 409);
  const reference = texte(e.reference);
  if (reference.length < 1) throw new DecaissementError("Indiquez le numéro de la facture.");
  if (!(e.montant > 0)) throw new DecaissementError("Indiquez le montant de la facture.");
  if (Number.isNaN(e.date.getTime())) throw new DecaissementError("Indiquez la date de la facture.");
  const paye = Number(d.montant);
  if (e.montant > paye + BUDGET_EPSILON) {
    throw new DecaissementError(`La facture (${fcfa(e.montant)}) dépasse le montant payé (${fcfa(paye)}) : voyez le comptable pour régler la différence.`);
  }
  const doublon = await db.factureFournisseur.findFirst({ where: { fournisseurId: d.fournisseurId, reference }, select: { id: true } });
  if (doublon) throw new DecaissementError(`Ce prestataire a déjà une facture n° ${reference}.`);

  await changerEtape(db, d, "joindrePreuve", { justifieAt: new Date(), motifPreuveRefusee: null });
  const facture = await db.factureFournisseur.create({
    data: {
      reference,
      montant: e.montant,
      date: e.date,
      pieceJointe: e.fichier.url,
      status: StatutFactureFournisseur.PAYEE,
      fournisseurId: d.fournisseurId,
      createdById: c.userId,
      ligneBudgetId: d.ligneId,
      // Sans dépense de budget (hors budget, campagne sans budget) : l'écriture de caisse qui l'a payée.
      paiementCaisseId: d.budgetDepenseId ? null : d.cashJournalEntryId,
    },
  });
  await db.decaissementBudget.update({ where: { id: d.id }, data: { factureFournisseurId: facture.id } });
  if (d.budgetDepenseId) {
    await db.demandeBudgetAttachment.create({
      data: { demandeBudgetId: d.demandeBudgetId!, depenseId: d.budgetDepenseId, kind: "FACTURE", ...e.fichier },
    });
    await db.budgetDepense.update({ where: { id: d.budgetDepenseId }, data: { factureFournisseurId: facture.id, sansJustificatif: false, motifSansJustificatif: null } });
  } else if (d.cashJournalEntryId) {
    await db.cashJournalAttachment.create({ data: { cashJournalId: d.cashJournalEntryId, ...e.fichier } });
  }
  const ecart = paye - e.montant;
  await journal(
    db,
    d,
    c,
    ActionBudget.DECAISSEMENT_PREUVE,
    `facture ${reference} du prestataire (${fcfa(e.montant)})${ecart > BUDGET_EPSILON ? ` — écart de ${fcfa(ecart)} à rendre (reliquat)` : ""}`
  );
  return { facture, ecart: ecart > BUDGET_EPSILON ? ecart : 0 };
}

// ── Retour de reliquat ───────────────────────────────────────────────────────────────────────

/**
 * Retour de reliquat : une partie de l'argent remis revient à la caisse (ex. 50 000 donnés, facture de
 * 45 000 → 5 000 rendus). Enregistré par qui reçoit l'argent (personne autorisée sur la caisse, ou le
 * comptable), une seule fois, au plus le montant payé :
 * - entrée (RECETTE) dans la caisse du paiement, avec la catégorie de la sortie ;
 * - sur budget : dépense négative sur la même ligne, adossée à cette entrée — la ligne récupère le
 *   montant (le consommé est la somme des dépenses) ;
 * - campagne : la dépense imputée à la proforma diminue d'autant (paiement négatif).
 * Ne s'annule pas (lib/annulationEcriture.ts, annulation des dépenses de budget).
 */
export async function retournerReliquatDecaissement(db: Db, c: CompteServeurDecaissement, id: string, e: { montant: number; note?: string | null }) {
  const d = await trouver(db, id);
  const refusE = refusEtape(d.statut, "reliquat");
  if (refusE) throw new DecaissementError(refusE, 409);
  const refus = refusReliquat(c, d);
  if (refus) throw new DecaissementError(refus, d.montantReliquat !== null ? 409 : 403);
  const montant = Math.round(e.montant * 100) / 100;
  const paye = Number(d.montant);
  if (!(montant > 0)) throw new DecaissementError("Indiquez le montant rendu.");
  if (montant > paye + BUDGET_EPSILON) throw new DecaissementError(`Le montant rendu (${fcfa(montant)}) dépasse le montant payé (${fcfa(paye)}).`);

  // Écriture du paiement : sa caisse, sa catégorie, et la dépense sur la proforma s'il y en a une.
  const depense = d.budgetDepenseId
    ? await db.budgetDepense.findUnique({
        where: { id: d.budgetDepenseId },
        select: { cashJournalEntryId: true, modePaiement: true, invoiceId: true, ligneId: true, demandeBudgetId: true, annuleeAt: true },
      })
    : null;
  const ecritureId = depense?.cashJournalEntryId ?? d.cashJournalEntryId;
  if (!ecritureId) throw new DecaissementError("Ce décaissement n'a pas encore été payé.", 409);
  if (depense?.annuleeAt) throw new DecaissementError("La dépense de ce décaissement a été annulée : il n'y a rien à rendre.", 409);
  const ecriture = await db.cashJournal.findUnique({
    where: { id: ecritureId },
    select: { cashRegisterId: true, categorie: true, annulation: { select: { id: true } }, paiement: { select: { invoiceId: true, methode: true } } },
  });
  if (!ecriture) throw new DecaissementError("Écriture du paiement introuvable.");
  if (ecriture.annulation) throw new DecaissementError("Le paiement de ce décaissement a été annulé : il n'y a rien à rendre.", 409);

  const maintenant = new Date();
  // Une seule fois, même à deux en même temps.
  const { count } = await db.decaissementBudget.updateMany({
    where: { id: d.id, montantReliquat: null, statut: { in: ["PAYEE", "JUSTIFIEE"] } },
    data: { montantReliquat: montant, reliquatAt: maintenant, reliquatParEmail: c.email, reliquatParNom: c.nom },
  });
  if (count === 0) throw new DecaissementError("Ce décaissement vient d'être traité par quelqu'un d'autre : rechargez la page.", 409);

  // Toujours la proforma avant la caisse (même ordre que les autres mouvements) : pas de blocage croisé.
  const p = ecriture.paiement;
  if (p) await verrouillerProforma(db, p.invoiceId);
  const note = texte(e.note);
  const libelle = `Retour de reliquat — décaissement ${d.numero} — ${libelleObjet(d)} — ${d.beneficiaireNom}`;
  const entree = await recordCashMovement(db, {
    cashRegisterId: ecriture.cashRegisterId,
    type: OperationType.RECETTE,
    montant,
    libelle: note ? `${libelle} — ${note}` : libelle,
    date_operation: maintenant,
    createdById: c.userId,
    categorie: ecriture.categorie,
  });

  if (p) {
    await db.paiement.create({
      data: {
        invoiceId: p.invoiceId,
        montant: -montant,
        type: PaiementType.DEPENSE,
        datePaiement: maintenant,
        methode: p.methode,
        reference: d.numero,
        notes: `Retour de reliquat — décaissement ${d.numero}`,
        cashJournalEntryId: entree.id,
        createdById: await safeCreatedById(db, c.userId),
      },
    });
    await journaliserProforma(
      db,
      p.invoiceId,
      "DEPENSE",
      `Retour de reliquat de ${fcfa(montant)} (décaissement ${d.numero}) : la dépense diminue d'autant`,
      { email: c.email, nom: c.nom },
      { montant: -montant, ecriture: entree.id }
    );
  }

  if (depense) {
    await db.budgetDepense.create({
      data: {
        demandeBudgetId: depense.demandeBudgetId,
        ligneId: depense.ligneId,
        montant: -montant,
        dateDepense: maintenant,
        nomReceveur: d.beneficiaireNom,
        modePaiement: depense.modePaiement,
        notes: `Retour de reliquat — décaissement ${d.numero}${note ? ` — ${note}` : ""}`,
        cashRegisterId: ecriture.cashRegisterId,
        cashJournalEntryId: entree.id,
        invoiceId: depense.invoiceId,
        sansJustificatif: false,
        source: SourceDepense.MANUEL,
        createdByEmail: c.email,
      },
    });
    await recalculerStatutBudget(db, depense.demandeBudgetId);
  }

  await db.decaissementBudget.update({ where: { id: d.id }, data: { reliquatEcritureId: entree.id } });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_RELIQUAT, `${fcfa(montant)} rendus à la caisse (écriture n° ${entree.id})${note ? ` — ${note}` : ""}`, montant);
  return { decaissement: d, montant, ecriture: entree };
}

