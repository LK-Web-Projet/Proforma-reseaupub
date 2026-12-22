import { Prisma, StatusFacture } from "@prisma/client";
import { versFcfa } from "@/lib/devises";
import { ETAPES_FIL, type EtapeClient } from "@/lib/crmEtapes";
import { bornesJourBenin, TYPES_ACTIVITE, type TypeActivite } from "@/lib/crmActivites";
import { LIBELLES_MOTIF_PERTE, MOTIFS_PERTE } from "@/lib/motifPerte";
import { LIBELLES_ORIGINE, ORIGINES_CLIENT } from "@/lib/crmEtapes";
import { reglagesCrm, VENTE } from "@/lib/crmEtapesServeur";
import {
  avancement,
  cleMois,
  douzeMoisJusqua,
  entonnoir,
  joursEntre,
  minuitBenin,
  moisDeLaPeriode,
  moyenne,
  previsionPonderee,
  taux,
  type Periode,
} from "@/lib/crmRapports";

/**
 * Rapports du suivi commercial (CRM, étape 2), calculés en base pour une période et un périmètre :
 * toute l'équipe (droit « rapports de l'équipe »), un commercial choisi, ou soi-même.
 * Montants en FCFA (proformas en devise converties). Ventes : mêmes critères que les chiffres
 * (validée, payée, soldée, ou archivée entièrement payée), datées du jour de validation.
 */

type Db = Prisma.TransactionClient;

/** Périmètre : les filtres des proformas, des clients et des activités à appliquer. */
export interface Perimetre {
  proformas: Prisma.InvoiceWhereInput;
  clients: Prisma.ClientWhereInput;
  activites: Prisma.ActiviteCommercialeWhereInput;
  /** Commerciaux présentés ligne par ligne (null = tous ceux qui ont des chiffres ou sont actifs). */
  gestionnaireIds: string[] | null;
}

const dans = (p: Periode) => ({ gte: p.debut, lt: p.fin });
const fcfa = (p: { totalTTC: unknown; devise: string | null }) => versFcfa(Number(p.totalTTC), p.devise);
const ET = (...w: (Prisma.InvoiceWhereInput | undefined)[]): Prisma.InvoiceWhereInput => ({ AND: w.filter(Boolean) as Prisma.InvoiceWhereInput[] });

/** Ventes de la période : date de validation, ou de création pour les anciennes proformas sans cette date. */
const ventesDe = (p: Periode): Prisma.InvoiceWhereInput => ({
  AND: [VENTE, { OR: [{ dateValidation: dans(p) }, { dateValidation: null, dateCreation: dans(p) }] }],
});

const SELECT_PROFORMA = {
  id: true,
  totalTTC: true,
  devise: true,
  statut: true,
  resteAPayer: true,
  dateCreation: true,
  dateValidation: true,
  motifPerte: true,
  client: { select: { origine: true } },
  gestionnaires: { select: { gestionnaireId: true } },
} satisfies Prisma.InvoiceSelect;

type ProformaLue = Prisma.InvoiceGetPayload<{ select: typeof SELECT_PROFORMA }>;

const totaux = (l: ProformaLue[]) => ({ nb: l.length, montant: Math.round(l.reduce((s, p) => s + fcfa(p), 0)) });

const VENTE_STATUTS = new Set<string>([StatusFacture.Valider, StatusFacture.Payer, StatusFacture.Solde]);

/** Même règle que VENTE (lib/crmEtapesServeur.ts), sur une proforma déjà lue. */
const estVente = (p: ProformaLue) =>
  VENTE_STATUTS.has(p.statut) || (p.statut === StatusFacture.Archiver && Number(p.resteAPayer) <= 0 && Number(p.totalTTC) > 0);

/** Perdue : annulée, ou archivée sans avoir été payée. */
const estPerdue = (p: ProformaLue) => p.statut === StatusFacture.Annuler || (p.statut === StatusFacture.Archiver && !estVente(p));

export async function construireRapport(db: Db, periode: Periode, perimetre: Perimetre, maintenant = new Date()) {
  const reglages = await reglagesCrm(db);
  const douzeMois = douzeMoisJusqua(periode);
  const [annee0, mois0] = douzeMois[0].split("-").map(Number);
  const debut12 = minuitBenin(annee0, mois0 - 1);

  const [emises, ventes, ventes12, emises12, cohorte, activites, perdus, enCours, portefeuille, gestionnaires, enRetard, objectifs, passagesClient] =
    await Promise.all([
      // Proformas émises (hors brouillons) dans la période.
      db.invoice.findMany({ where: ET(perimetre.proformas, { dateCreation: dans(periode), statut: { not: StatusFacture.Brouillon } }), select: SELECT_PROFORMA }),
      db.invoice.findMany({ where: ET(perimetre.proformas, ventesDe(periode)), select: SELECT_PROFORMA }),
      db.invoice.findMany({ where: ET(perimetre.proformas, ventesDe({ debut: debut12, fin: periode.fin })), select: SELECT_PROFORMA }),
      db.invoice.findMany({
        where: ET(perimetre.proformas, { dateCreation: { gte: debut12, lt: periode.fin }, statut: { not: StatusFacture.Brouillon } }),
        select: { id: true, dateCreation: true },
      }),
      // Cohorte : clients et prospects créés dans la période, avec les étapes par lesquelles ils sont passés.
      db.client.findMany({
        where: { AND: [perimetre.clients, { createdAt: dans(periode) }] },
        select: { id: true, statut: true, origine: true, responsableId: true, createdAt: true, etapesHistorique: { select: { nouvelle: true } } },
      }),
      db.activiteCommerciale.findMany({
        where: { AND: [perimetre.activites, { statut: "FAITE", dateDebut: dans(periode) }] },
        select: { type: true, assigneId: true, resultat: true },
      }),
      db.clientEtapeHistorique.findMany({
        where: { nouvelle: "PERDU", createdAt: dans(periode), client: perimetre.clients },
        select: { motifPerte: true, clientId: true },
      }),
      // Devis en cours (prévision) et portefeuille actuel (pas de période : c'est l'état d'aujourd'hui).
      db.invoice.findMany({ where: ET(perimetre.proformas, { statut: StatusFacture.Envoyer }), select: SELECT_PROFORMA }),
      db.client.findMany({
        where: perimetre.clients,
        select: { id: true, statut: true, potentiel: true, responsableId: true, origine: true, factures: { where: { statut: StatusFacture.Envoyer }, select: { totalTTC: true, devise: true } } },
      }),
      db.gestionnaire.findMany({
        where: perimetre.gestionnaireIds ? { id: { in: perimetre.gestionnaireIds } } : {},
        orderBy: [{ actif: "desc" }, { nom: "asc" }],
        select: { id: true, nom: true, prenom: true, actif: true, userId: true, user: { select: { nom: true } } },
      }),
      db.activiteCommerciale.groupBy({
        by: ["assigneId"],
        where: { AND: [perimetre.activites, { statut: "PLANIFIEE", dateDebut: { lt: bornesJourBenin(maintenant).debut } }] },
        _count: { _all: true },
      }),
      db.objectifCommercial.findMany({
        where: {
          OR: moisDeLaPeriode(periode).map((m) => ({ annee: m.annee, mois: m.mois })),
          ...(perimetre.gestionnaireIds ? { gestionnaireId: { in: perimetre.gestionnaireIds } } : {}),
        },
      }),
      // Passages à l'étape Client dans la période (hors reprise du 21/12/2026) : durée du cycle.
      db.clientEtapeHistorique.findMany({
        where: {
          nouvelle: "CLIENT",
          createdAt: dans(periode),
          client: perimetre.clients,
          NOT: { motif: { startsWith: "Reprise" } },
        },
        select: { createdAt: true, client: { select: { createdAt: true, responsableId: true } } },
      }),
    ]);

  // ─── Par commercial ──────────────────────────────────────────────────────────────────────
  const deG = (l: ProformaLue[], gid: string) => l.filter((p) => p.gestionnaires.some((g) => g.gestionnaireId === gid));
  const retardParUser = new Map(enRetard.map((r) => [r.assigneId, r._count._all]));
  const objectifsParG = new Map<string, { montantVentes: number; nbVentes: number; nbNouveauxClients: number; nbActivites: number; defini: Set<string> }>();
  for (const o of objectifs) {
    const cur = objectifsParG.get(o.gestionnaireId) ?? { montantVentes: 0, nbVentes: 0, nbNouveauxClients: 0, nbActivites: 0, defini: new Set<string>() };
    if (o.montantVentes !== null) {
      cur.montantVentes += Number(o.montantVentes);
      cur.defini.add("montantVentes");
    }
    for (const k of ["nbVentes", "nbNouveauxClients", "nbActivites"] as const) {
      if (o[k] !== null) {
        cur[k] += o[k]!;
        cur.defini.add(k);
      }
    }
    objectifsParG.set(o.gestionnaireId, cur);
  }

  const lignes = gestionnaires
    .map((g) => {
      const e = deG(emises, g.id);
      const v = deG(ventes, g.id);
      const ventesCohorte = e.filter(estVente);
      const acts = g.userId ? activites.filter((a) => a.assigneId === g.userId) : [];
      const nouveaux = cohorte.filter((c) => c.responsableId === g.id).length;
      const clientsG = portefeuille.filter((c) => c.responsableId === g.id);
      const prev = previsionPonderee(
        clientsG.map((c) => ({ statut: c.statut as EtapeClient, potentiel: c.potentiel === null ? null : Number(c.potentiel), devisEnCours: c.factures.reduce((s, f) => s + fcfa(f), 0) })),
        reglages.probabilites
      );
      const obj = objectifsParG.get(g.id);
      const tv = totaux(v);
      return {
        gestionnaire: { id: g.id, nom: g.nom, prenom: g.prenom, actif: g.actif, compteRelie: !!g.userId },
        nouveauxClients: nouveaux,
        activites: { total: acts.length, parType: compterParType(acts.map((a) => a.type as TypeActivite)) },
        enRetard: g.userId ? retardParUser.get(g.userId) ?? 0 : 0,
        devisEmis: totaux(e),
        ventes: tv,
        tauxTransformation: taux(ventesCohorte.length, e.length),
        delaiSignature: moyenne(v.filter((p) => p.dateValidation).map((p) => joursEntre(p.dateCreation, p.dateValidation!))),
        devisPerdus: e.filter(estPerdue).length,
        portefeuille: Object.fromEntries(ETAPES_FIL.map((s) => [s, clientsG.filter((c) => c.statut === s).length])) as Record<string, number>,
        prevision: prev.montant,
        objectifs: obj
          ? {
              montantVentes: obj.defini.has("montantVentes") ? obj.montantVentes : null,
              nbVentes: obj.defini.has("nbVentes") ? obj.nbVentes : null,
              nbNouveauxClients: obj.defini.has("nbNouveauxClients") ? obj.nbNouveauxClients : null,
              nbActivites: obj.defini.has("nbActivites") ? obj.nbActivites : null,
            }
          : null,
        avancement: obj
          ? {
              montantVentes: obj.defini.has("montantVentes") ? avancement(tv.montant, obj.montantVentes) : null,
              nbVentes: obj.defini.has("nbVentes") ? avancement(tv.nb, obj.nbVentes) : null,
              nbNouveauxClients: obj.defini.has("nbNouveauxClients") ? avancement(nouveaux, obj.nbNouveauxClients) : null,
              nbActivites: obj.defini.has("nbActivites") ? avancement(acts.length, obj.nbActivites) : null,
            }
          : null,
      };
    })
    // Sans filtre : on montre les commerciaux actifs, et les inactifs qui ont des chiffres sur la période.
    .filter((l) => perimetre.gestionnaireIds || l.gestionnaire.actif || l.devisEmis.nb + l.ventes.nb + l.activites.total > 0);

  // ─── Ensemble ────────────────────────────────────────────────────────────────────────────
  const prevision = previsionPonderee(
    portefeuille.map((c) => ({ statut: c.statut as EtapeClient, potentiel: c.potentiel === null ? null : Number(c.potentiel), devisEnCours: c.factures.reduce((s, f) => s + fcfa(f), 0) })),
    reglages.probabilites
  );
  const transformees = emises.filter(estVente);

  const motifsPerte = MOTIFS_PERTE.map((m) => {
    const proformas = emises.filter((p) => estPerdue(p) && p.motifPerte === m);
    return {
      motif: m,
      libelle: LIBELLES_MOTIF_PERTE[m],
      nbClients: perdus.filter((x) => x.motifPerte === m).length,
      nbProformas: proformas.length,
      montantProformas: Math.round(proformas.reduce((s, p) => s + fcfa(p), 0)),
    };
  }).filter((m) => m.nbClients + m.nbProformas > 0);

  const origines = [...ORIGINES_CLIENT, null].map((o) => {
    const clients = cohorte.filter((c) => c.origine === o);
    const v = ventes.filter((p) => p.client.origine === o);
    return {
      origine: o,
      libelle: o ? LIBELLES_ORIGINE[o] : "Non renseignée",
      nbClients: clients.length,
      devenusClients: clients.filter((c) => c.statut === "CLIENT" || c.statut === "FIDELE" || c.etapesHistorique.some((h) => h.nouvelle === "CLIENT")).length,
      ventes: totaux(v),
    };
  }).filter((o) => o.nbClients + o.ventes.nb > 0);

  const evolution = douzeMois.map((mois) => {
    const v = ventes12.filter((p) => cleMois(p.dateValidation ?? p.dateCreation) === mois);
    return { mois, ventes: totaux(v), devisEmis: emises12.filter((p) => cleMois(p.dateCreation) === mois).length };
  });

  return {
    periode,
    probabilites: reglages.probabilites,
    synthese: {
      nouveauxClients: cohorte.length,
      activitesFaites: activites.length,
      devisEmis: totaux(emises),
      ventes: totaux(ventes),
      tauxTransformation: taux(transformees.length, emises.length),
      delaiSignature: moyenne(ventes.filter((p) => p.dateValidation).map((p) => joursEntre(p.dateCreation, p.dateValidation!))),
      cycleProspectClient: moyenne(passagesClient.map((h) => joursEntre(h.client.createdAt, h.createdAt))),
      clientsPerdus: perdus.length,
      devisEnCours: totaux(enCours),
      prevision,
      enRetard: enRetard.reduce((s, r) => s + r._count._all, 0),
    },
    entonnoir: entonnoir(cohorte.map((c) => ({ statut: c.statut as EtapeClient, etapes: c.etapesHistorique.map((h) => h.nouvelle as EtapeClient) }))),
    activitesParType: compterParType(activites.map((a) => a.type as TypeActivite)),
    parCommercial: lignes,
    motifsPerte,
    origines,
    evolution,
  };
}

export type RapportCrm = Awaited<ReturnType<typeof construireRapport>>;

function compterParType(types: TypeActivite[]): Record<TypeActivite, number> {
  return Object.fromEntries(TYPES_ACTIVITE.map((t) => [t, types.filter((x) => x === t).length])) as Record<TypeActivite, number>;
}

/**
 * Rapport sans montants (rôle sans « Voir les montants des statistiques ») : les nombres restent,
 * les montants passent à zéro et les objectifs en FCFA disparaissent.
 */
export function sansMontantsRapport(r: RapportCrm) {
  const z = <T extends { montant: number }>(t: T): T => ({ ...t, montant: 0 });
  return {
    ...r,
    montantsMasques: true as const,
    synthese: {
      ...r.synthese,
      devisEmis: z(r.synthese.devisEmis),
      ventes: z(r.synthese.ventes),
      devisEnCours: z(r.synthese.devisEnCours),
      prevision: { montant: 0, devis: 0, potentiels: 0 },
    },
    parCommercial: r.parCommercial.map((l) => ({
      ...l,
      devisEmis: z(l.devisEmis),
      ventes: z(l.ventes),
      prevision: 0,
      objectifs: l.objectifs ? { ...l.objectifs, montantVentes: null } : null,
      avancement: l.avancement ? { ...l.avancement, montantVentes: null } : null,
    })),
    motifsPerte: r.motifsPerte.map((m) => ({ ...m, montantProformas: 0 })),
    origines: r.origines.map((o) => ({ ...o, ventes: z(o.ventes) })),
    evolution: r.evolution.map((m) => ({ ...m, ventes: z(m.ventes) })),
  };
}
