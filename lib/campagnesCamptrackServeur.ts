import { Prisma, type EnvoiCampagneCamptrack } from "@prisma/client";
import prisma from "@/lib/prisma";
import { envoyerCampagneCamptrack, type EnvoiCampagnePayload } from "@/lib/camptrackClient";
import {
  cleEnvoi,
  debutIso,
  finIso,
  libelleDuree,
  nomsCampagnes,
  refusLignesCampagne,
  type LigneCampagne,
} from "@/lib/campagnesCamptrack";
import { journaliserProforma, type AuteurHistorique } from "@/lib/proformaHistoriqueServeur";

/**
 * Campagnes envoyées à CampTrack pour une proforma validée (étape 4 du plan :
 * docs/plan-campagnes-camptrack.md). Les fiches d'envoi sont enregistrées avec la validation (ou par
 * « Créer dans CampTrack »), puis envoyées. Un envoi qui échoue faute de réponse est refait par le
 * planificateur ; un refus de CampTrack (données) attend une correction et « Renvoyer ».
 */

type Db = Prisma.TransactionClient;

/** Statuts où une proforma peut envoyer ses campagnes (validée, payée en partie ou soldée). */
export const STATUTS_ENVOI_CAMPTRACK = ["Valider", "Payer", "Solde"] as const;

/**
 * Vérifie les campagnes saisies : règles de la fenêtre, services connus. Un service retiré de CampTrack
 * n'est accepté que s'il était déjà sur la proforma (CampTrack le refusera sans doute : le message le dira).
 */
export async function verifierLignesCampagne(
  db: Db,
  invoiceId: string,
  lignes: LigneCampagne[]
): Promise<{ refus: string } | { services: Map<string, { id: string; nom: string }> }> {
  const refus = refusLignesCampagne(lignes);
  if (refus) return { refus };
  const ids = [...new Set(lignes.map((l) => l.serviceId))];
  const trouves = await db.serviceCampagne.findMany({
    where: { id: { in: ids } },
    select: { id: true, nom: true, actif: true, proformas: { where: { invoiceId }, select: { invoiceId: true } } },
  });
  if (trouves.length !== ids.length) return { refus: "Un des services choisis n'existe plus : rechargez la page." };
  const inactif = trouves.find((s) => !s.actif && s.proformas.length === 0);
  if (inactif) return { refus: `Le service « ${inactif.nom} » n'existe plus dans CampTrack : choisissez-en un autre.` };
  return { services: new Map(trouves.map((s) => [s.id, { id: s.id, nom: s.nom }])) };
}

/**
 * Enregistre (ou met à jour, même service et même durée) les fiches d'envoi d'une proforma, et ajoute
 * leurs services à la proforma s'ils n'y sont pas. Renvoie les identifiants des fiches, à envoyer après
 * l'enregistrement.
 */
export async function enregistrerFichesEnvoi(
  tx: Db,
  invoiceId: string,
  nomCampagne: string,
  lignes: LigneCampagne[],
  services: Map<string, { id: string; nom: string }>,
  auteur: AuteurHistorique | null
): Promise<string[]> {
  if (lignes.length === 0) return [];
  const noms = nomsCampagnes(nomCampagne, lignes, (id) => services.get(id)?.nom ?? "");
  const ids: string[] = [];
  for (const [i, l] of lignes.entries()) {
    const valeurs = {
      serviceId: l.serviceId,
      nomCampagne: noms[i].slice(0, 250),
      quantite: l.quantite,
      nbPrestataires: l.nbPrestataires,
      typeCampagne: l.typeCampagne!,
      dureeValeur: l.duree?.valeur ?? null,
      dureeUnite: l.duree?.unite ?? null,
      dateDebut: l.dateDebut ? new Date(debutIso(l.dateDebut)) : null,
      dateFin: l.dateFin ? new Date(finIso(l.dateFin)) : null,
      etat: "A_ENVOYER" as const,
      erreur: null,
    };
    const fiche = await tx.envoiCampagneCamptrack.upsert({
      where: { cle: cleEnvoi(invoiceId, l.serviceId, l.duree) },
      create: { ...valeurs, invoiceId, cle: cleEnvoi(invoiceId, l.serviceId, l.duree), creeParNom: auteur?.nom ?? auteur?.email ?? null },
      update: valeurs,
      select: { id: true },
    });
    ids.push(fiche.id);
  }
  await tx.invoiceServiceCampagne.createMany({
    data: [...new Set(lignes.map((l) => l.serviceId))].map((serviceId) => ({ invoiceId, serviceId })),
    skipDuplicates: true,
  });
  await journaliserProforma(
    tx,
    invoiceId,
    "CAMPTRACK",
    `Campagnes à créer dans CampTrack : ${detailsCampagnes(noms, lignes).join(" ; ")}`,
    auteur,
    { campagnes: lignes.map((l, i) => ({ ...l, nom: noms[i] })) } as unknown as Prisma.InputJsonValue
  );
  return ids;
}

/** « Nom (Service) (1 mois) » : la durée s’ajoute quand le nom ne la porte pas déjà. */
function detailsCampagnes(noms: string[], lignes: LigneCampagne[]): string[] {
  return lignes.map((l, i) => {
    const d = libelleDuree(l.duree);
    return d && !noms[i].endsWith(d) ? `${noms[i]} (${d})` : noms[i];
  });
}

type FicheAvecProforma = EnvoiCampagneCamptrack & {
  invoice: { id: string; numero: string; client: { id: string; nom: string; email: string | null; telephone: string | null; adresse: string | null } | null };
};

/** Ce que CampTrack reçoit pour une fiche (contrat : docs/INTEGRATION_CAMPAGNES_PROFORMA.md, CampTrack). */
export function payloadEnvoi(f: FicheAvecProforma): EnvoiCampagnePayload | null {
  const c = f.invoice.client;
  if (!c) return null;
  return {
    cle: f.cle,
    proforma: { id: f.invoice.id, numero: f.invoice.numero },
    client: { id: c.id, nom: c.nom, email: c.email, telephone: c.telephone, adresse: c.adresse },
    id_service: f.serviceId,
    nom_campagne: f.nomCampagne,
    quantite_service: f.quantite,
    nbr_prestataire: f.nbPrestataires,
    type_campagne: f.typeCampagne,
    duree: f.dureeValeur && f.dureeUnite ? { valeur: f.dureeValeur, unite: f.dureeUnite } : null,
    date_debut: f.dateDebut ? f.dateDebut.toISOString() : null,
    date_fin: f.dateFin ? f.dateFin.toISOString() : null,
  };
}

const INCLURE_PROFORMA = {
  invoice: { select: { id: true, numero: true, client: { select: { id: true, nom: true, email: true, telephone: true, adresse: true } } } },
} as const;

/** Envoie une fiche à CampTrack et enregistre la réponse. Ne lève jamais d'exception. */
export async function envoyerFiche(id: string): Promise<{ etat: "ENVOYEE" | "A_ENVOYER" | "ERREUR"; erreur?: string }> {
  try {
    const fiche = await prisma.envoiCampagneCamptrack.findUnique({ where: { id }, include: INCLURE_PROFORMA });
    if (!fiche) return { etat: "ERREUR", erreur: "Fiche introuvable." };
    const payload = payloadEnvoi(fiche);
    const maintenant = new Date();
    if (!payload) {
      const erreur = "La proforma n'a pas de client : impossible de créer la campagne.";
      await prisma.envoiCampagneCamptrack.update({ where: { id }, data: { etat: "ERREUR", erreur, dernierEssaiLe: maintenant, tentatives: { increment: 1 } } });
      return { etat: "ERREUR", erreur };
    }
    const r = await envoyerCampagneCamptrack(payload);
    if (r.ok) {
      await prisma.envoiCampagneCamptrack.update({
        where: { id },
        data: {
          etat: "ENVOYEE",
          resultat: r.data.resultat ?? null,
          erreur: r.data.message ?? null,
          // « À planifier » : pas encore de campagne. Sinon, la campagne créée ou mise à jour.
          campagneId: r.data.campagne?.id ?? (r.data.resultat === "A_PLANIFIER" ? null : fiche.campagneId),
          campagneNumero: r.data.campagne?.numero ?? (r.data.resultat === "A_PLANIFIER" ? null : fiche.campagneNumero),
          dernierEssaiLe: maintenant,
          envoyeLe: maintenant,
          tentatives: { increment: 1 },
        },
      });
      return { etat: "ENVOYEE" };
    }
    const etat = r.temporaire ? "A_ENVOYER" : "ERREUR";
    await prisma.envoiCampagneCamptrack.update({
      where: { id },
      data: { etat, erreur: r.erreur.slice(0, 500), dernierEssaiLe: maintenant, tentatives: { increment: 1 } },
    });
    return { etat, erreur: r.erreur };
  } catch (error) {
    console.error("[camptrack] envoi d'une campagne :", error);
    return { etat: "A_ENVOYER", erreur: "Erreur interne pendant l'envoi : il sera refait." };
  }
}

export interface BilanEnvoi {
  envoyees: number;
  enAttente: number;
  refusees: number;
  erreurs: string[];
}

/** Envoie les fiches une à une (CampTrack ne crée jamais deux fois la même clé). */
export async function envoyerFiches(ids: string[]): Promise<BilanEnvoi> {
  const bilan: BilanEnvoi = { envoyees: 0, enAttente: 0, refusees: 0, erreurs: [] };
  for (const id of ids) {
    const r = await envoyerFiche(id);
    if (r.etat === "ENVOYEE") bilan.envoyees++;
    else if (r.etat === "A_ENVOYER") bilan.enAttente++;
    else bilan.refusees++;
    if (r.erreur && !bilan.erreurs.includes(r.erreur)) bilan.erreurs.push(r.erreur);
  }
  return bilan;
}

/** Message court pour l'écran après un envoi. */
export function messageBilan(b: BilanEnvoi): string {
  const total = b.envoyees + b.enAttente + b.refusees;
  if (total === 0) return "";
  if (b.envoyees === total) return total > 1 ? `${total} campagnes envoyées à CampTrack.` : "Campagne envoyée à CampTrack.";
  const parts: string[] = [];
  if (b.envoyees) parts.push(`${b.envoyees} envoyée(s)`);
  if (b.enAttente) parts.push(`${b.enAttente} en attente (envoi refait automatiquement)`);
  if (b.refusees) parts.push(`${b.refusees} refusée(s)`);
  return `Campagnes CampTrack : ${parts.join(", ")}.${b.erreurs[0] ? ` ${b.erreurs[0]}` : ""}`;
}

/**
 * Reprise par le planificateur (toutes les 5 minutes) des fiches restées « à envoyer » : chaque passage
 * pendant la première heure, puis une fois par heure. 20 fiches au plus par passage.
 */
export async function reprendreEnvoisEnAttente(maintenant = new Date()): Promise<BilanEnvoi> {
  const ilYa = (min: number) => new Date(maintenant.getTime() - min * 60_000);
  const fiches = await prisma.envoiCampagneCamptrack.findMany({
    where: {
      etat: "A_ENVOYER",
      OR: [
        { dernierEssaiLe: null },
        { tentatives: { lt: 12 }, dernierEssaiLe: { lt: ilYa(4) } },
        { dernierEssaiLe: { lt: ilYa(60) } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: { id: true },
  });
  return envoyerFiches(fiches.map((f) => f.id));
}
