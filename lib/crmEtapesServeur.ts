import { Prisma, StatusFacture, type MotifPerte } from "@prisma/client";
import {
  etapeApresEvenement,
  evenementDuStatut,
  LIBELLES_ETAPE,
  SEUIL_FIDELISATION_DEFAUT,
  type EtapeClient,
  type FaitsClient,
} from "@/lib/crmEtapes";
import { journaliserFicheClient } from "@/lib/ficheClientHistorique";
import { lireSequence, type EtapeRelance } from "@/lib/crmRelances";
import { lireProbabilites, type Probabilites } from "@/lib/crmRapports";
import { filtreCommercialDuCompte } from "@/lib/commercialDuCompte";

/**
 * Étapes du client côté serveur (règle : lib/crmEtapes.ts). Tout passe par changerEtapeClient, qui
 * garde une ligne d'historique par changement. Appelé dans la transaction de l'action qui le justifie.
 */

type Db = Prisma.TransactionClient;

export interface AuteurEtape {
  email?: string | null;
  nom?: string | null;
}

/** Ventes : mêmes critères que les chiffres (lib/comptesTiersServeur.ts, EST_VENTE). */
export const VENTE: Prisma.InvoiceWhereInput = {
  OR: [
    { statut: { in: [StatusFacture.Valider, StatusFacture.Payer, StatusFacture.Solde] } },
    { statut: StatusFacture.Archiver, resteAPayer: { lte: 0 }, totalTTC: { gt: 0 } },
  ],
};

/** Ce que les proformas du client prouvent (nombre de ventes, devis ouvert). */
export async function faitsClient(db: Db, clientId: string): Promise<FaitsClient> {
  const [nbVentes, nbEnvoyees] = await Promise.all([
    db.invoice.count({ where: { AND: [{ clientId }, VENTE] } }),
    db.invoice.count({ where: { clientId, statut: StatusFacture.Envoyer } }),
  ]);
  return { nbVentes, devisEnCours: nbEnvoyees > 0 };
}

/** Réglages du suivi commercial (Paramètres), avec leurs valeurs par défaut. */
export async function reglagesCrm(
  db: Db
): Promise<{ seuilFidelisation: number; delaiRelanceDevis: number; probabilites: Probabilites; sequence: EtapeRelance[] }> {
  const c = await db.entrepriseConfig.findUnique({
    where: { id: "singleton" },
    select: { seuilFidelisation: true, probabilitesEtapes: true, sequenceRelanceDevis: true },
  });
  const sequence = lireSequence(c?.sequenceRelanceDevis);
  return {
    seuilFidelisation: c?.seuilFidelisation ?? SEUIL_FIDELISATION_DEFAUT,
    // Un devis est « sans réponse » dès la première relance de la suite.
    delaiRelanceDevis: sequence[0].jours,
    probabilites: lireProbabilites(c?.probabilitesEtapes),
    sequence,
  };
}

/**
 * Change l'étape d'un client et l'inscrit dans son historique. Le motif de perte n'est gardé sur la
 * fiche que pour l'étape « Perdu ». Ne fait rien si l'étape ne change pas.
 */
export async function changerEtapeClient(
  db: Db,
  clientId: string,
  nouvelle: EtapeClient,
  trace: {
    automatique: boolean;
    motif?: string | null;
    motifPerte?: MotifPerte | null;
    motifPerteDetail?: string | null;
    reference?: string | null;
    auteur?: AuteurEtape | null;
  }
) {
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId }, select: { statut: true } });
  if (client.statut === nouvelle) return false;
  const perdu = nouvelle === "PERDU";
  await db.client.update({
    where: { id: clientId },
    data: {
      statut: nouvelle,
      statutDepuis: new Date(),
      motifPerte: perdu ? trace.motifPerte ?? null : null,
      motifPerteDetail: perdu ? trace.motifPerteDetail?.trim() || null : null,
    },
  });
  await db.clientEtapeHistorique.create({
    data: {
      clientId,
      ancienne: client.statut,
      nouvelle,
      automatique: trace.automatique,
      motif: trace.motif?.slice(0, 1000) ?? null,
      motifPerte: perdu ? trace.motifPerte ?? null : null,
      reference: trace.reference ?? null,
      auteurEmail: trace.auteur?.email?.toLowerCase() ?? null,
      auteurNom: trace.auteur?.nom ?? null,
    },
  });
  return true;
}

/**
 * Après un changement du seuil « Fidélisé » (Paramètres) : les clients qui l'atteignent passent tout de
 * suite. Un seuil relevé ne fait reculer personne (une étape gagnée ne recule pas toute seule). Renvoie
 * le nombre de clients passés.
 */
export async function appliquerSeuilFidelisation(db: Db, seuil: number, auteur?: AuteurEtape | null): Promise<number> {
  const ventes = await db.invoice.groupBy({
    by: ["clientId"],
    where: { AND: [VENTE, { client: { statut: { in: ["CLIENT"] } } }] },
    _count: { _all: true },
  });
  let n = 0;
  for (const v of ventes) {
    if (v._count._all < seuil) continue;
    const passe = await changerEtapeClient(db, v.clientId, "FIDELE", {
      automatique: true,
      motif: `${v._count._all} proformas validées (nouveau seuil : ${seuil})`,
      auteur,
    });
    if (passe) n++;
  }
  return n;
}

/** Première ligne d'historique d'un client tout juste créé (étape Prospect). */
export async function journaliserCreationClient(db: Db, clientId: string, auteur: AuteurEtape | null | undefined, motif = "Création de la fiche") {
  await db.clientEtapeHistorique.create({
    data: {
      clientId,
      ancienne: null,
      nouvelle: "PROSPECT",
      automatique: false,
      motif,
      auteurEmail: auteur?.email?.toLowerCase() ?? null,
      auteurNom: auteur?.nom ?? null,
    },
  });
}

/** Commercial actif de l'utilisateur (relié à son compte, ou à défaut même e-mail), ou null. */
export async function gestionnaireDuCompte(db: Db, compte: { userId?: string | null; email?: string | null }): Promise<string | null> {
  if (!compte.userId && !compte.email) return null;
  const g = await db.gestionnaire.findFirst({
    where: { AND: [filtreCommercialDuCompte({ userId: compte.userId ?? "", email: compte.email }), { actif: true }] },
    orderBy: { userId: { sort: "asc", nulls: "last" } },
    select: { id: true },
  });
  return g?.id ?? null;
}

/** « Ahouansou Marc » */
export const nomGestionnaire = (g: { nom: string; prenom: string } | null | undefined) => (g ? `${g.nom} ${g.prenom}`.trim() : null);

/**
 * Après un changement de statut d'une proforma (appelé par journaliserProforma) : fait avancer l'étape
 * du client si les proformas le prouvent, et lui donne un commercial attitré s'il n'en a pas (celui de la
 * proforma, quand elle n'en a qu'un).
 */
export async function suivreProformaPourCrm(db: Db, invoiceId: string, auteur?: AuteurEtape | null) {
  const inv = await db.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      numero: true,
      statut: true,
      clientId: true,
      client: { select: { statut: true, responsableId: true } },
      gestionnaires: { select: { gestionnaire: { select: { id: true, nom: true, prenom: true, actif: true } } } },
    },
  });
  if (!inv) return;

  const evenement = evenementDuStatut(inv.statut);
  const [faits, reglages] = await Promise.all([faitsClient(db, inv.clientId), reglagesCrm(db)]);
  const cible = etapeApresEvenement(inv.client.statut, faits, reglages.seuilFidelisation, evenement);
  if (cible) {
    const quoi = evenement === "ENVOI" ? "envoyée" : evenement === "VALIDATION" ? "validée" : "mise à jour";
    await changerEtapeClient(db, inv.clientId, cible, {
      automatique: true,
      reference: inv.numero,
      motif:
        cible === "FIDELE"
          ? `${faits.nbVentes} proformas validées (seuil : ${reglages.seuilFidelisation})`
          : `Proforma ${inv.numero} ${quoi}${inv.client.statut === "PERDU" ? ` — le client repart (était « ${LIBELLES_ETAPE.PERDU} »)` : ""}`,
      auteur,
    });
  }

  const commerciaux = inv.gestionnaires.map((x) => x.gestionnaire).filter((g) => g.actif);
  if (!inv.client.responsableId && commerciaux.length === 1) {
    const g = commerciaux[0];
    await db.client.update({ where: { id: inv.clientId }, data: { responsableId: g.id } });
    await journaliserFicheClient(db, inv.clientId, [{ champ: "responsable", ancienneValeur: null, nouvelleValeur: nomGestionnaire(g) }], {
      source: "PROFORMA",
      reference: inv.numero,
      auteurEmail: auteur?.email,
      auteurNom: auteur?.nom,
    });
  }
}
