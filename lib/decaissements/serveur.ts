/**
 * Décaissements de budget (docs/plan-decaissements-budget.md) : opérations en base. Chaque fonction
 * s'appelle dans une transaction Prisma ; les règles (étapes, droits, moyen proposé, blocage) sont
 * dans lib/decaissements/regles.ts.
 *
 * Le changement d'étape se fait par une mise à jour conditionnelle (« seulement si l'étape est
 * encore X ») : deux clics simultanés ne font jamais deux paiements ni deux décisions.
 */
import { ActionBudget, Prisma, SourceDepense, StatutLigneBudget, type DecaissementBudget } from "@prisma/client";
import { BUDGET_EPSILON, etatDepensable, getLigneDisponible, logBudget } from "@/lib/budgetSuivi";
import { enregistrerDepense } from "@/lib/depenses/enregistrerDepense";
import { erreurMoyenEtCaisse } from "@/lib/moyensPaiementServeur";
import type { SavedFile } from "@/lib/uploadDemandeBudget";
import {
  demandeurBloque,
  ETAPE_ARRIVEE,
  ETAPES_DE_DEPART,
  peutOrienter,
  peutRefuserPreuve,
  prochainNumeroDecaissement,
  referenceRequise,
  refusAnnulation,
  refusDemande,
  refusEtape,
  refusPaiement,
  refusPreuve,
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
  const d = await db.decaissementBudget.findUnique({ where: { id }, include: { ligne: { select: { designation: true } } } });
  if (!d) throw new DecaissementError("Décaissement introuvable.", 404);
  return d;
}

/**
 * Passe le décaissement à l'étape d'arrivée de `action`, seulement s'il est encore à une étape de
 * départ autorisée. Sinon (déjà traité entre-temps par quelqu'un d'autre) : refus.
 */
async function changerEtape(db: Db, d: { id: string; statut: StatutDecaissementValue }, action: ActionDecaissement, data: Prisma.DecaissementBudgetUncheckedUpdateManyInput) {
  const refus = refusEtape(d.statut, action);
  if (refus) throw new DecaissementError(refus, 409);
  const { count } = await db.decaissementBudget.updateMany({
    where: { id: d.id, statut: { in: [...ETAPES_DE_DEPART[action]] } },
    data: { ...data, statut: ETAPE_ARRIVEE[action] },
  });
  if (count === 0) throw new DecaissementError("Ce décaissement vient d'être traité par quelqu'un d'autre : rechargez la page.", 409);
}

function journal(db: Db, d: Pick<DecaissementBudget, "demandeBudgetId" | "numero">, c: CompteServeurDecaissement, action: ActionBudget, details: string, montant?: number) {
  return logBudget(db, { demandeBudgetId: d.demandeBudgetId, action, auteurEmail: c.email, auteurNom: c.nom, details: `${d.numero} — ${details}`, montant: montant ?? null });
}

// ── Demande ──────────────────────────────────────────────────────────────────────────────────

export interface EntreeDemandeDecaissement {
  ligneId: string;
  montant: number;
  objet: string;
  beneficiaireNom: string;
  beneficiaireTelephone?: string | null;
}

/**
 * Demande de décaissement sur une ligne accordée : réserve le montant (verrou sur la ligne, pour que
 * deux demandes simultanées ne la dépassent pas). Demandeur en retard de preuves : la demande est
 * enregistrée mais « bloquée » (le comptable doit la débloquer pour l'orienter).
 */
export async function demanderDecaissement(db: Db, c: CompteServeurDecaissement, e: EntreeDemandeDecaissement, maintenant = new Date()) {
  if (!(e.montant > 0)) throw new DecaissementError("Le montant doit être supérieur à 0.");
  const objet = texte(e.objet);
  const beneficiaireNom = texte(e.beneficiaireNom);
  if (objet.length < 3) throw new DecaissementError("Indiquez l'objet du décaissement (3 caractères au moins).");
  if (beneficiaireNom.length < 2) throw new DecaissementError("Indiquez à qui remettre l'argent.");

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

  const sesPaiements = await db.decaissementBudget.findMany({
    where: { demandeParEmail: c.email.toLowerCase(), statut: "PAYEE" },
    select: { statut: true, payeAt: true, preuveRefuseeAt: true },
  });
  const bloquee = demandeurBloque(sesPaiements, maintenant);

  // Numéro de l'année : verrou le temps de la transaction, pour que deux demandes n'aient pas le même.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('numero-decaissement'))`;
  const annee = maintenant.getFullYear();
  const existants = await db.decaissementBudget.findMany({ where: { numero: { startsWith: `DEC-${annee}-` } }, select: { numero: true } });
  const numero = prochainNumeroDecaissement(annee, existants.map((x) => x.numero));

  const d = await db.decaissementBudget.create({
    data: {
      numero,
      demandeBudgetId: demande.id,
      ligneId: ligne.id,
      montant: e.montant,
      objet,
      beneficiaireNom,
      beneficiaireTelephone: texte(e.beneficiaireTelephone) || null,
      demandeParEmail: c.email.toLowerCase(),
      demandeParNom: c.nom,
      bloquee,
    },
  });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_DEMANDE, `${ligne.designation} — ${objet} — pour ${beneficiaireNom}${bloquee ? " — BLOQUÉE (preuves en retard)" : ""}`, e.montant);
  return d;
}

// ── Comptable : orienter, refuser ────────────────────────────────────────────────────────────

/** Moyen et caisse choisis par le comptable (ou la direction) : la demande passe « À payer ». */
export async function orienterDecaissement(
  db: Db,
  c: CompteServeurDecaissement,
  id: string,
  o: { modePaiement: string; cashRegisterId: number; note?: string | null; motifDeblocage?: string | null }
) {
  if (!peutOrienter(c)) throw new DecaissementError("Réservé au comptable et à la direction.", 403);
  const d = await trouver(db, id);
  const motifDeblocage = texte(o.motifDeblocage);
  if (d.bloquee && !d.motifDeblocage && motifDeblocage.length < 3) {
    throw new DecaissementError("Le demandeur a des preuves en retard (plus de 72 h) : indiquez le motif du déblocage pour orienter cette demande.");
  }
  const erreur = await erreurMoyenEtCaisse(db, o.modePaiement, o.cashRegisterId);
  if (erreur) throw new DecaissementError(erreur);

  const deblocage = d.bloquee && !d.motifDeblocage ? { motifDeblocage, debloqueParEmail: c.email } : {};
  await changerEtape(db, d, "orienter", {
    modePaiement: o.modePaiement,
    cashRegisterId: o.cashRegisterId,
    noteOrientation: texte(o.note) || null,
    orienteParEmail: c.email,
    orienteParNom: c.nom,
    orienteAt: new Date(),
    ...deblocage,
  });
  await journal(
    db,
    d,
    c,
    ActionBudget.DECAISSEMENT_ORIENTE,
    [`moyen ${o.modePaiement}`, `caisse n° ${o.cashRegisterId}`, "motifDeblocage" in deblocage ? `débloquée : ${motifDeblocage}` : null].filter(Boolean).join(" — "),
    Number(d.montant)
  );
}

/** Refus avant paiement (comptable ou direction), avec motif : la réservation est libérée. */
export async function refuserDecaissement(db: Db, c: CompteServeurDecaissement, id: string, motif: string) {
  if (!peutOrienter(c)) throw new DecaissementError("Réservé au comptable et à la direction.", 403);
  const m = texte(motif);
  if (m.length < 3) throw new DecaissementError("Indiquez le motif du refus (3 caractères au moins).");
  const d = await trouver(db, id);
  await changerEtape(db, d, "refuser", { motifRefus: m, refuseParEmail: c.email, refuseAt: new Date() });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_REFUSE, m, Number(d.montant));
}

/** Annulation par le demandeur, avant paiement : la réservation est libérée. */
export async function annulerDecaissement(db: Db, c: CompteServeurDecaissement, id: string) {
  const d = await trouver(db, id);
  const refus = refusAnnulation(c, d);
  if (refus) throw new DecaissementError(refus, 403);
  await changerEtape(db, d, "annuler", { annuleAt: new Date() });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_ANNULE, "annulée par le demandeur", Number(d.montant));
}

// ── Caisse : payer ───────────────────────────────────────────────────────────────────────────

/**
 * Paiement : la demande passe « Payée » (une seule fois), puis la sortie de caisse et la dépense
 * sur la ligne sont enregistrées dans la même transaction (lib/depenses/enregistrerDepense.ts :
 * budget ouvert, plafond, solde de la caisse, séparation des tâches). Avec une preuve : directement
 * « Justifiée ».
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
  // D'abord l'étape (libère la réservation de cette demande), puis la dépense qui la remplace.
  await changerEtape(db, d, "payer", { payeParEmail: c.email, payeParNom: c.nom, payeAt: maintenant, referencePaiement: reference || null });
  const justificatifs = p.justificatifs ?? [];
  const montant = Number(d.montant);
  const { budgetDepense } = await enregistrerDepense(db, {
    source: SourceDepense.MANUEL,
    auteur: { userId: c.userId, email: c.email, name: c.nom },
    montant,
    dateDepense: maintenant,
    cashRegisterId: d.cashRegisterId,
    nomReceveur: d.beneficiaireNom,
    modePaiement: d.modePaiement,
    notes: `Décaissement ${d.numero} — ${d.objet}`,
    ligneBudgetId: d.ligneId,
    demandeBudgetId: d.demandeBudgetId,
    justificatifs,
    motifSansJustificatif: `Preuve attendue (décaissement ${d.numero})`,
    libelle: `Décaissement ${d.numero} — ${d.ligne.designation} — ${d.beneficiaireNom}`,
    methode: d.modePaiement,
    reference: reference || d.numero,
  });
  if (!budgetDepense) throw new DecaissementError("La dépense n'a pas pu être enregistrée sur la ligne.");
  await db.decaissementBudget.update({
    where: { id: d.id },
    data: { budgetDepenseId: budgetDepense.id, ...(justificatifs.length > 0 ? { statut: "JUSTIFIEE", justifieAt: maintenant } : {}) },
  });
  await journal(db, d, c, ActionBudget.DECAISSEMENT_PAYE, [`pour ${d.beneficiaireNom}`, reference ? `réf. ${reference}` : null, justificatifs.length > 0 ? "preuve jointe" : "preuve attendue"].filter(Boolean).join(" — "), montant);
  return { budgetDepense };
}

// ── Preuve ───────────────────────────────────────────────────────────────────────────────────

/** Preuve jointe (demandeur, payeur ou comptable) : rattachée à la dépense, la demande passe « Justifiée ». */
export async function joindrePreuveDecaissement(db: Db, c: CompteServeurDecaissement, id: string, fichiers: SavedFile[]) {
  if (fichiers.length === 0) throw new DecaissementError("Joignez au moins un fichier.");
  const d = await trouver(db, id);
  const refus = refusPreuve(c, d);
  if (refus) throw new DecaissementError(refus, 403);
  if (!d.budgetDepenseId) throw new DecaissementError(refusEtape(d.statut, "joindrePreuve") ?? "Ce décaissement n'a pas de dépense.", 409);
  await changerEtape(db, d, "joindrePreuve", { justifieAt: new Date(), motifPreuveRefusee: null });
  await db.demandeBudgetAttachment.createMany({
    data: fichiers.map((f) => ({ demandeBudgetId: d.demandeBudgetId, depenseId: d.budgetDepenseId!, kind: "PREUVE_PAIEMENT" as const, ...f })),
  });
  await db.budgetDepense.update({ where: { id: d.budgetDepenseId }, data: { sansJustificatif: false, motifSansJustificatif: null } });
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
