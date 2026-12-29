/**
 * Décaissements (docs/plan-decaissements-budget.md) : opérations en base, sur budget et hors budget.
 * Chaque fonction s'appelle dans une transaction Prisma ; les règles (étapes, droits, moyen proposé,
 * blocage) sont dans lib/decaissements/regles.ts.
 *
 * Le changement d'étape se fait par une mise à jour conditionnelle (« seulement si l'étape est
 * encore X ») : deux clics simultanés ne font jamais deux paiements ni deux décisions.
 */
import { ActionBudget, CategorieDepense, Prisma, SourceDepense, StatutLigneBudget } from "@prisma/client";
import { BUDGET_EPSILON, etatDepensable, getLigneDisponible, logBudget } from "@/lib/budgetSuivi";
import { enregistrerDepense } from "@/lib/depenses/enregistrerDepense";
import { erreurMoyenEtCaisse } from "@/lib/moyensPaiementServeur";
import type { SavedFile } from "@/lib/uploadDemandeBudget";
import {
  demandeurBloque,
  ETAPE_ARRIVEE,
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
  type ActionDecaissement,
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

/** Caisses sur lesquelles un compte peut payer les décaissements (Finance → Caisses). */
export async function caissesPayeesDuCompte(db: Db, userId: string): Promise<number[]> {
  const liens = await db.caissePayeur.findMany({ where: { userId }, select: { cashRegisterId: true } });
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
  action: ActionDecaissement,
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

interface EntreeCommune {
  montant: number;
  objet: string;
  beneficiaireNom: string;
  beneficiaireTelephone?: string | null;
}

export interface EntreeDemandeDecaissement extends EntreeCommune {
  ligneId: string;
}

export interface EntreeDemandeHorsBudget extends EntreeCommune {
  departementId: string;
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

/** Demandeur en retard de preuves (plus de 72 h ouvrées) : sa nouvelle demande arrive « bloquée ». */
async function estBloque(db: Db, email: string, maintenant: Date) {
  const sesPaiements = await db.decaissementBudget.findMany({
    where: { demandeParEmail: email.toLowerCase(), statut: "PAYEE" },
    select: { statut: true, payeAt: true, preuveRefuseeAt: true },
  });
  return demandeurBloque(sesPaiements, maintenant);
}

/** Numéro de l'année : verrou le temps de la transaction, pour que deux demandes n'aient pas le même. */
async function nouveauNumero(db: Db, maintenant: Date) {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('numero-decaissement'))`;
  const annee = maintenant.getFullYear();
  const existants = await db.decaissementBudget.findMany({ where: { numero: { startsWith: `DEC-${annee}-` } }, select: { numero: true } });
  return prochainNumeroDecaissement(annee, existants.map((x) => x.numero));
}

/**
 * Demande de décaissement sur une ligne accordée : réserve le montant (verrou sur la ligne, pour que
 * deux demandes simultanées ne la dépassent pas). Demandeur en retard de preuves : la demande est
 * enregistrée mais « bloquée » (le comptable doit la débloquer pour l'orienter).
 */
export async function demanderDecaissement(db: Db, c: CompteServeurDecaissement, e: EntreeDemandeDecaissement, maintenant = new Date()) {
  const saisie = controlerEntree(e);
  const ligne = await db.demandeBudgetLigne.findUnique({ where: { id: e.ligneId }, include: { demandeBudget: true } });
  if (!ligne) throw new DecaissementError("Ligne de budget introuvable.", 404);
  const demande = ligne.demandeBudget;
  const refus = refusDemande(c, { departementId: ligne.departementId, demandeurBudgetEmail: demande.requesterEmail });
  if (refus) throw new DecaissementError(refus, 403);
  if (ligne.statutValidation !== StatutLigneBudget.ACCORDEE) {
    throw new DecaissementError(ligne.statutValidation === StatutLigneBudget.RETIREE ? "Cette ligne a été retirée du budget." : "Cette ligne n'est pas encore accordée.");
  }
  const etat = await etatDepensable(db, demande, ligne);
  if (!etat.depensable) throw new DecaissementError(etat.motif!);

  await db.$queryRaw`SELECT id FROM "DemandeBudgetLigne" WHERE id = ${ligne.id} FOR UPDATE`;
  const dispo = await getLigneDisponible(db, ligne);
  if (e.montant > dispo.reste + BUDGET_EPSILON) {
    throw new DecaissementError(
      `Il reste ${fcfa(Math.max(dispo.reste, 0))} disponibles sur la ligne « ${ligne.designation} »${dispo.reserve > BUDGET_EPSILON ? ` (${fcfa(dispo.reserve)} déjà réservés par d'autres demandes)` : ""}.`
    );
  }

  const bloquee = await estBloque(db, c.email, maintenant);
  const numero = await nouveauNumero(db, maintenant);
  const d = await db.decaissementBudget.create({
    data: {
      numero,
      demandeBudgetId: demande.id,
      ligneId: ligne.id,
      departementId: ligne.departementId,
      categorie: ligne.categorie,
      montant: e.montant,
      ...saisie,
      demandeParEmail: c.email.toLowerCase(),
      demandeParNom: c.nom,
      bloquee,
    },
  });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_DEMANDE, `${ligne.designation} — ${saisie.objet} — pour ${saisie.beneficiaireNom}${bloquee ? " — BLOQUÉE (preuves en retard)" : ""}`, e.montant);
  return d;
}

/**
 * Demande hors budget (sans ligne), pour un des départements du demandeur : « À valider » par le
 * comptable ou un administrateur. Pas de réservation ; même règle de blocage.
 */
export async function demanderDecaissementHorsBudget(db: Db, c: CompteServeurDecaissement, e: EntreeDemandeHorsBudget, maintenant = new Date()) {
  const saisie = controlerEntree(e);
  const refus = refusDemandeHorsBudget(c, e.departementId);
  if (refus) throw new DecaissementError(refus, 403);
  const raison = texte(e.raisonHorsBudget);
  if (raison.length < 5) throw new DecaissementError("Expliquez pourquoi cette dépense n'est pas dans un budget (5 caractères au moins).");
  const departement = await db.departement.findUnique({ where: { id: e.departementId }, select: { nom: true, actif: true } });
  if (!departement || !departement.actif) throw new DecaissementError("Département introuvable ou désactivé.");

  const bloquee = await estBloque(db, c.email, maintenant);
  const numero = await nouveauNumero(db, maintenant);
  const d = await db.decaissementBudget.create({
    data: {
      numero,
      horsBudget: true,
      statut: "A_VALIDER",
      departementId: e.departementId,
      categorie: e.categorie,
      raisonHorsBudget: raison,
      montant: e.montant,
      ...saisie,
      demandeParEmail: c.email.toLowerCase(),
      demandeParNom: c.nom,
      bloquee,
    },
  });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_DEMANDE, `hors budget — ${departement.nom} — ${saisie.objet} — pour ${saisie.beneficiaireNom}${bloquee ? " — BLOQUÉE (preuves en retard)" : ""}`, e.montant);
  return d;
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
  o: { modePaiement: string; cashRegisterId: number; note?: string | null; motifDeblocage?: string | null }
) {
  if (!peutOrienter(c)) throw new DecaissementError("Réservé au comptable et à la direction.", 403);
  const d = await trouver(db, id);
  const validationEnMemeTemps = d.statut === "A_VALIDER";
  if (validationEnMemeTemps) {
    const refus = refusValidationHorsBudget(c, d);
    if (refus) throw new DecaissementError(refus, 403);
  }
  const motifDeblocage = texte(o.motifDeblocage);
  if (d.bloquee && !d.motifDeblocage && motifDeblocage.length < 3) {
    throw new DecaissementError("Le demandeur a des preuves en retard (plus de 72 h) : indiquez le motif du déblocage pour orienter cette demande.");
  }
  const erreur = await erreurMoyenEtCaisse(db, o.modePaiement, o.cashRegisterId);
  if (erreur) throw new DecaissementError(erreur);

  const maintenant = new Date();
  const debloque = d.bloquee && !d.motifDeblocage;
  await changerEtape(db, d, "orienter", {
    modePaiement: o.modePaiement,
    cashRegisterId: o.cashRegisterId,
    noteOrientation: texte(o.note) || null,
    orienteParEmail: c.email,
    orienteParNom: c.nom,
    orienteAt: maintenant,
    ...(debloque ? { motifDeblocage, debloqueParEmail: c.email } : {}),
    ...(validationEnMemeTemps ? { valideParEmail: c.email, valideParNom: c.nom, valideAt: maintenant } : {}),
  });
  await journal(
    db,
    d,
    c,
    ActionBudget.DECAISSEMENT_ORIENTE,
    [validationEnMemeTemps ? "hors budget validé" : null, `moyen ${o.modePaiement}`, `caisse n° ${o.cashRegisterId}`, debloque ? `débloquée : ${motifDeblocage}` : null]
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
    justificatifs,
    motifSansJustificatif: `Preuve attendue (décaissement ${d.numero})`,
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
      ...(justificatifs.length > 0 ? { statut: "JUSTIFIEE", justifieAt: maintenant } : {}),
    },
  });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_PAYE, [`pour ${d.beneficiaireNom}`, reference ? `réf. ${reference}` : null, justificatifs.length > 0 ? "preuve jointe" : "preuve attendue"].filter(Boolean).join(" — "), montant);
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
  await changerEtape(db, d, "refuserPreuve", { justifieAt: null, motifPreuveRefusee: m, preuveRefuseeAt: new Date() });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_PREUVE_REFUSEE, m);
}
