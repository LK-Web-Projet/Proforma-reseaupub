import { Prisma, StatusFacture } from "@prisma/client";
import { versFcfa } from "@/lib/devises";
import { bornesJourBenin } from "@/lib/crmActivites";
import { ETAPES_CLIENT, type EtapeClient } from "@/lib/crmEtapes";
import { reglagesCrm, VENTE } from "@/lib/crmEtapesServeur";
import { periodePredefinie, previsionPonderee } from "@/lib/crmRapports";
import { construireRapport, type Perimetre } from "@/lib/crmRapportsServeur";
import { devisSansReponse, filtreMesClients, filtreMesProformas } from "@/lib/crmSuiviServeur";

/**
 * Tableau de bord commercial (CRM, étape 3) : la page d'accueil d'un commercial. Chiffres du mois face
 * aux objectifs, ce qu'il faut faire aujourd'hui (activités du jour et en retard, devis à relancer),
 * pipeline par étape, clients à réactiver, dernières ventes, classement de l'équipe et ventes sur
 * douze mois. Même périmètre que les rapports : soi-même, ou toute l'équipe / un commercial avec le
 * droit « rapports de toute l'équipe ».
 */

type Db = Prisma.TransactionClient;

const JOUR = 86_400_000;
/** Un client sans vente depuis ce nombre de jours, et sans rien de prévu, est « à réactiver ». */
export const JOURS_SANS_VENTE_A_REACTIVER = 365;
const NB_LISTE = 8;

/**
 * Périmètre des chiffres : toute l'équipe, un commercial choisi (droit « rapports de toute l'équipe »),
 * ou soi-même. `null` si le commercial choisi n'existe pas.
 */
export async function perimetreCommercial(
  db: Db,
  opts: { equipe: boolean; choix: string; compte: { userId: string; email: string | null }; moi: string | null }
): Promise<Perimetre | null> {
  if (opts.equipe && opts.choix === "tous") return { proformas: {}, clients: {}, activites: {}, gestionnaireIds: null };
  if (opts.equipe && opts.choix !== "moi") {
    const g = await db.gestionnaire.findUnique({ where: { id: opts.choix }, select: { id: true, userId: true } });
    if (!g) return null;
    return {
      proformas: { gestionnaires: { some: { gestionnaireId: g.id } } },
      clients: { responsableId: g.id },
      activites: { assigneId: g.userId ?? "__aucun__" },
      gestionnaireIds: [g.id],
    };
  }
  // Ses propres chiffres : ses proformas, ses clients, ses activités.
  return {
    proformas: filtreMesProformas(opts.compte),
    clients: filtreMesClients(opts.compte),
    activites: { assigneId: opts.compte.userId },
    gestionnaireIds: opts.moi ? [opts.moi] : [],
  };
}

/** Somme des objectifs des commerciaux présentés (null si aucun n'en a pour cet indicateur). */
function sommeObjectifs(lignes: { objectifs: Record<string, number | null> | null }[]) {
  const cles = ["montantVentes", "nbVentes", "nbNouveauxClients", "nbActivites"] as const;
  const r = {} as Record<(typeof cles)[number], number | null>;
  for (const k of cles) {
    const valeurs = lignes.map((l) => l.objectifs?.[k]).filter((v): v is number => typeof v === "number");
    r[k] = valeurs.length ? valeurs.reduce((s, v) => s + v, 0) : null;
  }
  return r;
}

export async function construireTableauDeBord(db: Db, perimetre: Perimetre, maintenant = new Date()) {
  const periode = periodePredefinie("mois", maintenant);
  const { debut, fin } = bornesJourBenin(maintenant);
  const depuis12Mois = new Date(maintenant.getTime() - JOURS_SANS_VENTE_A_REACTIVER * JOUR);
  const activitesDuPerimetre = (w: Prisma.ActiviteCommercialeWhereInput): Prisma.ActiviteCommercialeWhereInput => ({ AND: [perimetre.activites, w] });

  // Client « à réactiver » : client ou fidélisé, sans vente depuis un an, et rien de prévu avec lui.
  const filtreAReactiver: Prisma.ClientWhereInput = {
    AND: [
      perimetre.clients,
      { statut: { in: ["CLIENT", "FIDELE"] } },
      { activites: { none: { statut: "PLANIFIEE" } } },
      {
        factures: {
          none: { AND: [VENTE, { OR: [{ dateValidation: { gte: depuis12Mois } }, { dateValidation: null, dateCreation: { gte: depuis12Mois } }] }] },
        },
      },
    ],
  };

  const [rapport, reglages, aFaire, nbEnRetard, nbAujourdhui, parEtape, enCours, aReactiver, nbAReactiver, dernieresVentes] = await Promise.all([
    construireRapport(db, periode, perimetre, maintenant),
    reglagesCrm(db),
    db.activiteCommerciale.findMany({
      where: activitesDuPerimetre({ statut: "PLANIFIEE", dateDebut: { lt: fin } }),
      orderBy: { dateDebut: "asc" },
      take: NB_LISTE,
      select: {
        id: true,
        type: true,
        objet: true,
        dateDebut: true,
        automatique: true,
        client: { select: { id: true, nom: true, telephone: true } },
        assigne: { select: { nom: true } },
      },
    }),
    db.activiteCommerciale.count({ where: activitesDuPerimetre({ statut: "PLANIFIEE", dateDebut: { lt: debut } }) }),
    db.activiteCommerciale.count({ where: activitesDuPerimetre({ statut: "PLANIFIEE", dateDebut: { gte: debut, lt: fin } }) }),
    db.client.groupBy({ by: ["statut"], where: perimetre.clients, _count: { _all: true } }),
    // Montants du pipeline : potentiel des prospects et clients en discussion, devis envoyés en cours.
    db.client.findMany({
      where: { AND: [perimetre.clients, { OR: [{ statut: { in: ["PROSPECT", "DISCUSSION"] } }, { factures: { some: { statut: StatusFacture.Envoyer } } }] }] },
      select: { statut: true, potentiel: true, factures: { where: { statut: StatusFacture.Envoyer }, select: { totalTTC: true, devise: true } } },
    }),
    db.client.findMany({
      where: filtreAReactiver,
      orderBy: { statutDepuis: "asc" },
      take: NB_LISTE,
      select: {
        id: true,
        nom: true,
        statut: true,
        telephone: true,
        responsable: { select: { nom: true, prenom: true } },
        factures: {
          where: VENTE,
          orderBy: [{ dateValidation: { sort: "desc", nulls: "last" } }, { dateCreation: "desc" }],
          take: 1,
          select: { dateValidation: true, dateCreation: true },
        },
      },
    }),
    db.client.count({ where: filtreAReactiver }),
    db.invoice.findMany({
      where: { AND: [perimetre.proformas, VENTE] },
      orderBy: [{ dateValidation: { sort: "desc", nulls: "last" } }, { dateCreation: "desc" }],
      take: 5,
      select: { id: true, numero: true, objet: true, totalTTC: true, devise: true, dateValidation: true, dateCreation: true, client: { select: { id: true, nom: true } } },
    }),
  ]);

  const devis = await devisSansReponse(db, { filtre: perimetre.proformas, delaiJours: reglages.delaiRelanceDevis, maintenant });

  // ─── Pipeline par étape ──────────────────────────────────────────────────────────────────
  const nbParEtape = new Map(parEtape.map((g) => [g.statut, g._count._all]));
  const pipeline = ETAPES_CLIENT.map((etape) => {
    const clients = enCours
      .filter((c) => (etape === "DEVIS" ? c.factures.length > 0 : c.statut === etape && c.factures.length === 0))
      .map((c) => ({
        statut: (etape === "DEVIS" ? "DEVIS" : c.statut) as EtapeClient,
        potentiel: c.potentiel === null ? null : Number(c.potentiel),
        devisEnCours: c.factures.reduce((s, f) => s + versFcfa(Number(f.totalTTC), f.devise), 0),
      }));
    const montant = Math.round(clients.reduce((s, c) => s + (c.devisEnCours > 0 ? c.devisEnCours : (c.potentiel ?? 0)), 0));
    return {
      etape,
      nbClients: nbParEtape.get(etape) ?? 0,
      // Prospects et clients en discussion : potentiel estimé ; « Devis » : tous les devis envoyés en cours.
      montant: etape === "PROSPECT" || etape === "DISCUSSION" || etape === "DEVIS" ? montant : null,
      pondere: etape === "PROSPECT" || etape === "DISCUSSION" || etape === "DEVIS" ? previsionPonderee(clients, reglages.probabilites).montant : null,
    };
  });

  const objectifs = sommeObjectifs(rapport.parCommercial);
  const s = rapport.synthese;
  const avancementDe = (realise: number, objectif: number | null) => (objectif && objectif > 0 ? Math.round((realise / objectif) * 100) : null);

  return {
    periode,
    mois: {
      ventes: s.ventes,
      devisEmis: s.devisEmis,
      nouveauxClients: s.nouveauxClients,
      activitesFaites: s.activitesFaites,
      tauxTransformation: s.tauxTransformation,
      objectifs,
      avancement: {
        montantVentes: avancementDe(s.ventes.montant, objectifs.montantVentes),
        nbVentes: avancementDe(s.ventes.nb, objectifs.nbVentes),
        nbNouveauxClients: avancementDe(s.nouveauxClients, objectifs.nbNouveauxClients),
        nbActivites: avancementDe(s.activitesFaites, objectifs.nbActivites),
      },
    },
    devisEnCours: s.devisEnCours,
    prevision: s.prevision,
    probabilites: reglages.probabilites,
    aujourdhui: { enRetard: nbEnRetard, aujourdhui: nbAujourdhui, activites: aFaire },
    devisARelancer: {
      nb: devis.length,
      delaiJours: reglages.delaiRelanceDevis,
      liste: devis.slice(0, 5).map((d) => ({ id: d.id, numero: d.numero, client: d.client, totalTTC: d.totalTTC, devise: d.devise, joursSansReponse: d.joursSansReponse, actionPrevue: !!d.actionPrevue })),
    },
    pipeline,
    aReactiver: {
      nb: nbAReactiver,
      liste: aReactiver.map(({ factures, ...c }) => ({ ...c, derniereVente: factures[0] ? (factures[0].dateValidation ?? factures[0].dateCreation) : null })),
    },
    dernieresVentes: dernieresVentes.map((v) => ({ ...v, totalTTC: Number(v.totalTTC), le: v.dateValidation ?? v.dateCreation })),
    classement: [...rapport.parCommercial]
      .filter((l) => l.gestionnaire.actif)
      .sort((a, b) => b.ventes.montant - a.ventes.montant || b.ventes.nb - a.ventes.nb)
      .map((l) => ({ gestionnaire: l.gestionnaire, ventes: l.ventes, devisEmis: l.devisEmis, activites: l.activites.total, avancement: l.avancement?.montantVentes ?? null, avancementNb: l.avancement?.nbVentes ?? null })),
    evolution: rapport.evolution,
  };
}

export type TableauDeBordCrm = Awaited<ReturnType<typeof construireTableauDeBord>>;

/**
 * Tableau de bord sans montants (rôle sans « Voir les montants des statistiques ») : nombres de
 * ventes, de devis, de clients ; montants à zéro, pipeline sans montants, classement par nombre
 * de ventes et avancement sur l'objectif en nombre.
 */
export function sansMontantsTableau(t: TableauDeBordCrm) {
  return {
    ...t,
    montantsMasques: true as const,
    mois: {
      ...t.mois,
      ventes: { ...t.mois.ventes, montant: 0 },
      objectifs: { ...t.mois.objectifs, montantVentes: null },
      avancement: { ...t.mois.avancement, montantVentes: null },
    },
    devisEnCours: { ...t.devisEnCours, montant: 0 },
    prevision: { ...t.prevision, montant: 0, devis: 0, potentiels: 0 },
    devisARelancer: { ...t.devisARelancer, liste: t.devisARelancer.liste.map((d) => ({ ...d, totalTTC: 0 })) },
    pipeline: t.pipeline.map((p) => ({ ...p, montant: null, pondere: null })),
    dernieresVentes: t.dernieresVentes.map((v) => ({ ...v, totalTTC: 0 })),
    classement: [...t.classement]
      .sort((a, b) => b.ventes.nb - a.ventes.nb || b.activites - a.activites)
      .map((l) => ({ ...l, ventes: { ...l.ventes, montant: 0 }, avancement: l.avancementNb })),
    evolution: t.evolution.map((m) => ({ ...m, ventes: { ...m.ventes, montant: 0 } })),
  };
}
