import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getServicesCamptrack } from "@/lib/camptrackClient";
import { normaliserNomCampagne, NOM_CAMPAGNE_MAX, NOM_CAMPAGNE_MIN, SERVICES_CAMPAGNE_MAX, trierServices } from "@/lib/campagneProforma";

type Db = Prisma.TransactionClient;

/** La copie des services est relue chez CampTrack quand elle date de plus de 10 minutes. */
const FRAICHEUR_MS = 10 * 60 * 1000;

export type ResultatSynchro =
  | { ok: true; ajoutes: number; modifies: number; retires: number; total: number }
  | { ok: false; erreur: string };

/**
 * Met à jour la copie des services de campagne depuis CampTrack (seule source) : ajoute les
 * nouveaux, reprend les noms et descriptions, retire (actif = false) ceux qui n'existent plus dans
 * CampTrack. Un service retiré n'est jamais supprimé : il reste affiché sur les proformas qui l'ont.
 * Sans `force`, ne fait rien (null) si la dernière mise à jour date de moins de 10 minutes.
 */
export async function synchroniserServicesCampagne(force = false): Promise<ResultatSynchro | null> {
  if (!force) {
    const dernier = await prisma.serviceCampagne.aggregate({ _max: { synchroniseLe: true } });
    const le = dernier._max.synchroniseLe;
    if (le && Date.now() - le.getTime() < FRAICHEUR_MS) return null;
  }
  const recus = await getServicesCamptrack();
  if (!recus) return { ok: false, erreur: "CampTrack ne répond pas : la liste des services n'a pas pu être mise à jour." };
  // Liste vide : sans doute un incident côté CampTrack ; on ne retire rien.
  if (recus.length === 0) return { ok: false, erreur: "CampTrack n'a renvoyé aucun service : la liste n'a pas été modifiée." };

  return prisma.$transaction((tx) => appliquerServicesCamptrack(tx, recus), { timeout: 30000 });
}

/** Applique à la copie la liste reçue de CampTrack (non vide). Séparé pour être vérifiable seul. */
export async function appliquerServicesCamptrack(
  db: Db,
  recus: { id_service: string; nom: string; description?: string | null }[]
): Promise<Extract<ResultatSynchro, { ok: true }>> {
  const maintenant = new Date();
  const existants = await db.serviceCampagne.findMany({ select: { id: true, nom: true, description: true, actif: true } });
  const parId = new Map(existants.map((s) => [s.id, s]));
  const idsRecus = new Set(recus.map((r) => r.id_service));
  let ajoutes = 0;
  let modifies = 0;
  for (const r of recus) {
    const nom = normaliserNomCampagne(r.nom).slice(0, 120);
    const description = r.description?.trim() || null;
    const avant = parId.get(r.id_service);
    if (!avant) ajoutes++;
    else if (avant.nom !== nom || avant.description !== description || !avant.actif) modifies++;
    await db.serviceCampagne.upsert({
      where: { id: r.id_service },
      create: { id: r.id_service, nom, description, synchroniseLe: maintenant },
      update: { nom, description, actif: true, synchroniseLe: maintenant },
    });
  }
  // Plus dans CampTrack : n'est plus proposé (jamais supprimé, il reste sur les proformas qui l'ont).
  await db.serviceCampagne.updateMany({ where: { id: { notIn: [...idsRecus] } }, data: { actif: false, synchroniseLe: maintenant } });
  const retires = existants.filter((s) => s.actif && !idsRecus.has(s.id)).length;
  return { ok: true, ajoutes, modifies, retires, total: recus.length };
}

/**
 * Nom et services de campagne envoyés avec une proforma (validation ou correction). `undefined` =
 * non envoyé (rien ne change). Renvoie un message de refus, ou les valeurs à enregistrer.
 */
export async function verifierCampagneProforma(
  db: Db,
  invoiceId: string,
  saisie: { nomCampagne?: string | null; servicesCampagneIds?: string[] },
  validationEnCours: boolean
): Promise<
  | { refus: string }
  | {
      nom: string | null;
      serviceIds: string[];
      nomChange: boolean;
      servicesChangent: boolean;
      avant: { nom: string | null; services: string[] };
      apres: { nom: string | null; services: string[] };
    }
> {
  const actuelle = await db.invoice.findUnique({
    where: { id: invoiceId },
    select: { nomCampagne: true, servicesCampagne: { select: { service: { select: { id: true, nom: true } } } } },
  });
  if (!actuelle) return { refus: "Proforma introuvable." };
  const servicesAvant = trierServices(actuelle.servicesCampagne.map((s) => s.service));

  const nomEnvoye = saisie.nomCampagne === undefined || saisie.nomCampagne === null ? undefined : normaliserNomCampagne(saisie.nomCampagne);
  if (nomEnvoye !== undefined) {
    if (nomEnvoye.length < NOM_CAMPAGNE_MIN) return { refus: "Le nom de la campagne est obligatoire (3 caractères au moins)." };
    if (nomEnvoye.length > NOM_CAMPAGNE_MAX) return { refus: `Le nom de la campagne fait ${NOM_CAMPAGNE_MAX} caractères au plus.` };
  }
  const nom = nomEnvoye ?? actuelle.nomCampagne;

  let serviceIds = servicesAvant.map((s) => s.id);
  let servicesApres = servicesAvant;
  if (saisie.servicesCampagneIds !== undefined) {
    const ids = Array.from(new Set(saisie.servicesCampagneIds.filter(Boolean)));
    if (ids.length === 0) return { refus: "Choisissez au moins un service pour la campagne." };
    if (ids.length > SERVICES_CAMPAGNE_MAX) return { refus: `${SERVICES_CAMPAGNE_MAX} services au plus par campagne.` };
    const trouves = await db.serviceCampagne.findMany({ where: { id: { in: ids } }, select: { id: true, nom: true, actif: true } });
    if (trouves.length !== ids.length) return { refus: "Un des services choisis n'existe plus : rechargez la page." };
    // Un service retiré de CampTrack n'est plus proposé, sauf s'il était déjà sur la proforma.
    const inactif = trouves.find((s) => !s.actif && !servicesAvant.some((a) => a.id === s.id));
    if (inactif) return { refus: `Le service « ${inactif.nom} » n'existe plus dans CampTrack : choisissez-en un autre.` };
    serviceIds = ids;
    servicesApres = trierServices(trouves);
  }

  if (validationEnCours && (!nom || serviceIds.length === 0)) {
    return { refus: "Pour valider la proforma, indiquez le nom de la campagne et au moins un service." };
  }
  const nomsAvant = servicesAvant.map((s) => s.nom);
  const nomsApres = servicesApres.map((s) => s.nom);
  return {
    nom,
    serviceIds,
    nomChange: nom !== actuelle.nomCampagne,
    servicesChangent: [...nomsAvant].sort().join("|") !== [...nomsApres].sort().join("|"),
    avant: { nom: actuelle.nomCampagne, services: nomsAvant },
    apres: { nom, services: nomsApres },
  };
}
