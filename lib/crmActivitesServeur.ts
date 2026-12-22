import { Prisma, type TypeActivite } from "@prisma/client";
import { estEchange, estNote, objetParDefaut, type ModifActivite, type NouvelleActivite } from "@/lib/crmActivites";
import { DELAI_RATTACHEMENT_HEURES, estCanalOuverture } from "@/lib/crmPreuves";

/**
 * Activités commerciales côté serveur (règles : lib/crmActivites.ts). Les fonctions reçoivent la base
 * (ou la transaction) : aucune notification ici, la route s'en charge après l'enregistrement.
 */

type Db = Prisma.TransactionClient;

/** Refus métier (contact d'un autre client, personne inconnue…) → 400/409 dans la route. */
export class RefusActivite extends Error {}

export const SELECT_ACTIVITE = {
  id: true,
  clientId: true,
  type: true,
  statut: true,
  objet: true,
  dateDebut: true,
  dureeMinutes: true,
  lieu: true,
  resultat: true,
  compteRendu: true,
  faiteLe: true,
  automatique: true,
  createdAt: true,
  updatedAt: true,
  assigneId: true,
  createdById: true,
  client: { select: { id: true, nom: true, statut: true, telephone: true } },
  assigne: { select: { id: true, nom: true } },
  createdBy: { select: { id: true, nom: true } },
  contact: { select: { id: true, nom: true, fonction: true, telephone: true, email: true } },
  invoice: { select: { id: true, numero: true, statut: true, totalTTC: true } },
  // Preuves de l'échange (lib/crmPreuves.ts).
  ouvertures: { select: { id: true, canal: true, numero: true, createdAt: true }, orderBy: { createdAt: "asc" } },
  preuves: { select: { id: true, nomFichier: true, typeFichier: true, createdAt: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.ActiviteCommercialeSelect;

export type ActiviteLue = Prisma.ActiviteCommercialeGetPayload<{ select: typeof SELECT_ACTIVITE }>;

export interface AuteurActivite {
  userId: string;
  email: string;
  nom: string | null;
}

/** Contrôle les liens d'une activité : contact et proforma du même client, personne assignée active. */
async function verifierLiens(db: Db, clientId: string, liens: { contactId?: string | null; invoiceId?: string | null; assigneId?: string | null }) {
  if (liens.contactId) {
    const c = await db.contactClient.findFirst({ where: { id: liens.contactId, clientId }, select: { id: true } });
    if (!c) throw new RefusActivite("Ce contact n'est pas une personne à contacter de ce client.");
  }
  if (liens.invoiceId) {
    const p = await db.invoice.findFirst({ where: { id: liens.invoiceId, clientId }, select: { id: true } });
    if (!p) throw new RefusActivite("Cette proforma n'est pas une proforma de ce client.");
  }
  if (liens.assigneId) {
    const u = await db.user.findUnique({ where: { id: liens.assigneId }, select: { active: true } });
    if (!u?.active) throw new RefusActivite("La personne choisie n'a pas de compte actif.");
  }
}

/**
 * Rattache à une activité faite le WhatsApp ou l'appel lancé depuis l'application dont elle rend compte :
 * l'ouverture indiquée (celle de l'auteur, même client, pas encore rattachée — par exemple une relance
 * faite par WhatsApp), sinon, pour un appel ou un WhatsApp noté, la dernière ouverture libre de l'auteur
 * pour ce client et ce canal, dans les 12 heures (lib/crmPreuves.ts).
 */
async function rattacherOuverture(
  db: Db,
  a: { id: string; clientId: string; type: string; statut: string },
  ouvertureId: string | null | undefined,
  auteur: AuteurActivite,
  maintenant = new Date()
) {
  if (a.statut !== "FAITE" || estNote(a.type as NouvelleActivite["type"])) return false;
  const libre = { clientId: a.clientId, userId: auteur.userId, activiteId: null };
  let cible: { id: string } | null = null;
  if (ouvertureId) {
    cible = await db.ouvertureContact.findFirst({ where: { id: ouvertureId, ...libre }, select: { id: true } });
  } else if (estCanalOuverture(a.type)) {
    const depuis = new Date(maintenant.getTime() - DELAI_RATTACHEMENT_HEURES * 3_600_000);
    cible = await db.ouvertureContact.findFirst({
      where: { ...libre, canal: a.type as TypeActivite, createdAt: { gte: depuis, lte: maintenant } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
  }
  if (!cible) return false;
  await db.ouvertureContact.update({ where: { id: cible.id }, data: { activiteId: a.id } });
  return true;
}

/** Le client est un prospect et l'activité faite est un vrai échange : proposer « En discussion ». */
async function proposeDiscussion(db: Db, clientId: string, type: NouvelleActivite["type"], statut: string) {
  if (statut !== "FAITE" || !estEchange(type)) return false;
  const c = await db.client.findUnique({ where: { id: clientId }, select: { statut: true } });
  return c?.statut === "PROSPECT";
}

/** Crée la « suite » prévue d'une activité faite, pour la même personne. */
async function creerSuite(db: Db, base: { clientId: string; contactId: string | null; invoiceId: string | null; assigneId: string | null }, suite: NonNullable<NouvelleActivite["suite"]>, auteur: AuteurActivite) {
  return db.activiteCommerciale.create({
    data: {
      clientId: base.clientId,
      type: suite.type,
      statut: "PLANIFIEE",
      objet: objetParDefaut(suite.type, suite.objet),
      dateDebut: suite.dateDebut,
      contactId: base.contactId,
      invoiceId: base.invoiceId,
      assigneId: base.assigneId ?? auteur.userId,
      createdById: auteur.userId,
    },
    select: SELECT_ACTIVITE,
  });
}

/**
 * Nouvelle activité d'un client : prévue (date, personne assignée — soi par défaut) ou déjà faite
 * (« noter un appel » : maintenant par défaut). Une note est toujours « faite ». Renvoie aussi la suite
 * créée et si l'étape « En discussion » est à proposer.
 */
export async function creerActivite(db: Db, clientId: string, a: NouvelleActivite, auteur: AuteurActivite) {
  const statut = estNote(a.type) ? "FAITE" : a.statut;
  const assigneId = a.assigneId ?? auteur.userId;
  await verifierLiens(db, clientId, { contactId: a.contactId, invoiceId: a.invoiceId, assigneId });
  const maintenant = new Date();
  let activite = await db.activiteCommerciale.create({
    data: {
      clientId,
      type: a.type,
      statut,
      objet: objetParDefaut(a.type, a.objet),
      dateDebut: a.dateDebut ?? maintenant,
      dureeMinutes: a.dureeMinutes ?? null,
      lieu: a.lieu,
      resultat: statut === "FAITE" ? a.resultat ?? null : null,
      compteRendu: a.compteRendu,
      faiteLe: statut === "FAITE" ? maintenant : null,
      assigneId,
      contactId: a.contactId,
      invoiceId: a.invoiceId,
      createdById: auteur.userId,
    },
    select: SELECT_ACTIVITE,
  });
  if (await rattacherOuverture(db, { id: activite.id, clientId, type: a.type, statut }, a.ouvertureId, auteur, maintenant)) {
    activite = await db.activiteCommerciale.findUniqueOrThrow({ where: { id: activite.id }, select: SELECT_ACTIVITE });
  }
  const suite =
    statut === "FAITE" && a.suite
      ? await creerSuite(db, { clientId, contactId: a.contactId ?? null, invoiceId: a.invoiceId ?? null, assigneId }, a.suite, auteur)
      : null;
  return { activite, suite, proposerDiscussion: await proposeDiscussion(db, clientId, a.type, statut) };
}

/**
 * Modifie une activité : la marquer faite (heure de réalisation, résultat, compte rendu, suite), la
 * décaler (le rappel repartira), la réassigner, l'annuler. Une activité faite ou annulée peut encore
 * recevoir un compte rendu, mais ne se décale plus.
 */
export async function modifierActivite(db: Db, id: string, m: ModifActivite, auteur: AuteurActivite) {
  const avant = await db.activiteCommerciale.findUnique({ where: { id }, select: { clientId: true, statut: true, type: true, dateDebut: true } });
  if (!avant) throw new RefusActivite("Activité introuvable.");
  await verifierLiens(db, avant.clientId, { contactId: m.contactId, assigneId: m.assigneId });
  const statut = m.statut ?? avant.statut;
  const devientFaite = statut === "FAITE" && avant.statut !== "FAITE";
  if (m.dateDebut && avant.statut !== "PLANIFIEE" && !devientFaite) throw new RefusActivite("Une activité faite ou annulée ne se décale plus : prévoyez-en une nouvelle.");
  const decalee = !!m.dateDebut && m.dateDebut.getTime() !== avant.dateDebut.getTime();

  let activite = await db.activiteCommerciale.update({
    where: { id },
    data: {
      statut,
      ...(m.objet !== undefined ? { objet: objetParDefaut(avant.type, m.objet) } : {}),
      ...(m.dateDebut ? { dateDebut: m.dateDebut } : {}),
      ...(m.dureeMinutes !== undefined ? { dureeMinutes: m.dureeMinutes } : {}),
      ...(m.lieu !== undefined ? { lieu: m.lieu } : {}),
      ...(m.compteRendu !== undefined ? { compteRendu: m.compteRendu } : {}),
      ...(m.assigneId !== undefined ? { assigneId: m.assigneId ?? auteur.userId } : {}),
      ...(m.contactId !== undefined ? { contactId: m.contactId } : {}),
      ...(statut === "FAITE" && m.resultat !== undefined ? { resultat: m.resultat } : {}),
      ...(devientFaite ? { faiteLe: new Date() } : {}),
      ...(statut !== "FAITE" ? { resultat: null, faiteLe: null } : {}),
      // Décalée ou réassignée : le rappel repartira à la nouvelle heure.
      ...(decalee || m.assigneId !== undefined ? { rappelNotifieAt: null } : {}),
    },
    select: SELECT_ACTIVITE,
  });
  if (devientFaite && (await rattacherOuverture(db, { id, clientId: avant.clientId, type: avant.type, statut }, m.ouvertureId, auteur))) {
    activite = await db.activiteCommerciale.findUniqueOrThrow({ where: { id }, select: SELECT_ACTIVITE });
  }
  const suite =
    statut === "FAITE" && m.suite
      ? await creerSuite(
          db,
          { clientId: avant.clientId, contactId: activite.contact?.id ?? null, invoiceId: activite.invoice?.id ?? null, assigneId: activite.assigneId },
          m.suite,
          auteur
        )
      : null;
  return { activite, suite, proposerDiscussion: devientFaite && (await proposeDiscussion(db, avant.clientId, avant.type, statut)) };
}

/** Peut modifier l'activité : la personne assignée, celle qui l'a créée, ou qui voit tous les clients. */
export const peutModifierActivite = (a: { assigneId: string | null; createdById: string | null }, userId: string, voitTout: boolean) =>
  voitTout || a.assigneId === userId || a.createdById === userId;
