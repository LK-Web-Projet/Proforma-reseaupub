import { ETAPES_FIL, rangEtape, type EtapeClient } from "@/lib/crmEtapes";

/**
 * Rapports du suivi commercial (CRM, étape 2) : périodes au Bénin, entonnoir de conversion, taux,
 * prévision pondérée. Calculs purs, utilisables à l'écran et côté serveur (lib/crmRapportsServeur.ts).
 */

const DECALAGE = 60 * 60_000; // Bénin = UTC+1, sans heure d'été
const JOUR = 86_400_000;

export interface Periode {
  debut: Date;
  /** Exclue : la période va jusqu'à la veille de `fin`. */
  fin: Date;
}

/** Minuit (heure du Bénin) du jour `jour` du mois `mois` (0-11) de l'année `annee`, en UTC. */
export const minuitBenin = (annee: number, mois: number, jour = 1) => new Date(Date.UTC(annee, mois, jour) - DECALAGE);

/** Année, mois (0-11) et jour au Bénin d'un instant. */
export function dateBenin(d: Date) {
  const l = new Date(d.getTime() + DECALAGE);
  return { annee: l.getUTCFullYear(), mois: l.getUTCMonth(), jour: l.getUTCDate() };
}

export const PERIODES = {
  mois: "Ce mois-ci",
  moisPrecedent: "Le mois dernier",
  trimestre: "Ce trimestre",
  annee: "Cette année",
  douzeMois: "Les 12 derniers mois",
} as const;
export type ClePeriode = keyof typeof PERIODES;

/** Période prédéfinie contenant `maintenant` (mois, trimestre, année civils au Bénin). */
export function periodePredefinie(cle: ClePeriode, maintenant = new Date()): Periode {
  const { annee, mois } = dateBenin(maintenant);
  switch (cle) {
    case "moisPrecedent":
      return { debut: minuitBenin(annee, mois - 1), fin: minuitBenin(annee, mois) };
    case "trimestre": {
      const m = mois - (mois % 3);
      return { debut: minuitBenin(annee, m), fin: minuitBenin(annee, m + 3) };
    }
    case "annee":
      return { debut: minuitBenin(annee, 0), fin: minuitBenin(annee + 1, 0) };
    case "douzeMois":
      return { debut: minuitBenin(annee, mois - 11), fin: minuitBenin(annee, mois + 1) };
    case "mois":
    default:
      return { debut: minuitBenin(annee, mois), fin: minuitBenin(annee, mois + 1) };
  }
}

/** Période libre « du … au … » (jours inclus, au format AAAA-MM-JJ). Null si invalide. */
export function periodeLibre(du: string, au: string): Periode | null {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(du);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(au);
  if (!m1 || !m2) return null;
  const debut = minuitBenin(+m1[1], +m1[2] - 1, +m1[3]);
  const fin = minuitBenin(+m2[1], +m2[2] - 1, +m2[3] + 1);
  if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || fin <= debut) return null;
  if (fin.getTime() - debut.getTime() > 3 * 366 * JOUR) return null;
  return { debut, fin };
}

/** Mois (année, mois 1-12) couverts, même en partie, par la période — pour additionner les objectifs. */
export function moisDeLaPeriode(p: Periode): { annee: number; mois: number }[] {
  const r: { annee: number; mois: number }[] = [];
  const d = dateBenin(p.debut);
  let a = d.annee;
  let m = d.mois;
  while (minuitBenin(a, m) < p.fin && r.length < 60) {
    r.push({ annee: a, mois: m + 1 });
    m++;
    if (m === 12) {
      m = 0;
      a++;
    }
  }
  return r;
}

/** Clé « AAAA-MM » du mois (au Bénin) d'un instant. */
export const cleMois = (d: Date) => {
  const { annee, mois } = dateBenin(d);
  return `${annee}-${String(mois + 1).padStart(2, "0")}`;
};

/** Les 12 clés de mois qui se terminent avec le mois de la fin de période. */
export function douzeMoisJusqua(p: Periode): string[] {
  const { annee, mois } = dateBenin(new Date(p.fin.getTime() - 1));
  return Array.from({ length: 12 }, (_, i) => cleMois(minuitBenin(annee, mois - 11 + i)));
}

export const libelleMois = (cle: string) => {
  const [a, m] = cle.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" });
};

// ─── Entonnoir ─────────────────────────────────────────────────────────────────────────────

export interface ClientCohorte {
  statut: EtapeClient;
  /** Étapes par lesquelles le client est passé (historique des étapes). */
  etapes: EtapeClient[];
}

export interface MarcheEntonnoir {
  etape: (typeof ETAPES_FIL)[number];
  nb: number;
  /** Part de ceux de la marche précédente arrivés jusqu'ici (null pour la première). */
  tauxEtape: number | null;
  /** Part de toute la cohorte. */
  tauxGlobal: number | null;
}

/** Étape la plus avancée atteinte (« Perdu » ne compte pas : on garde où il était arrivé). */
export function rangMaxAtteint(c: ClientCohorte): number {
  return Math.max(0, rangEtape(c.statut), ...c.etapes.map(rangEtape));
}

/**
 * Entonnoir d'une cohorte (les clients créés pendant la période) : combien sont arrivés au moins à chaque
 * étape. Un client qui a sauté une étape (proforma envoyée sans « En discussion ») la compte comme passée.
 */
export function entonnoir(cohorte: ClientCohorte[]): MarcheEntonnoir[] {
  const rangs = cohorte.map(rangMaxAtteint);
  const total = cohorte.length;
  let precedent: number | null = null;
  return ETAPES_FIL.map((etape, i) => {
    const nb = rangs.filter((r) => r >= i).length;
    const m = { etape, nb, tauxEtape: precedent === null ? null : taux(nb, precedent), tauxGlobal: taux(nb, total) };
    precedent = nb;
    return m;
  });
}

/** Pourcentage arrondi à l'unité ; null quand il n'y a rien à diviser. */
export const taux = (part: number, total: number): number | null => (total > 0 ? Math.round((part / total) * 100) : null);

export const moyenne = (valeurs: number[]): number | null => (valeurs.length ? Math.round((valeurs.reduce((s, v) => s + v, 0) / valeurs.length) * 10) / 10 : null);

/** Jours entre deux dates (arrondis au dixième, jamais négatifs). */
export const joursEntre = (a: Date, b: Date) => Math.max(0, Math.round(((b.getTime() - a.getTime()) / JOUR) * 10) / 10);

// ─── Prévision pondérée ────────────────────────────────────────────────────────────────────

export const ETAPES_PONDEREES = ["PROSPECT", "DISCUSSION", "DEVIS"] as const;
export type EtapePonderee = (typeof ETAPES_PONDEREES)[number];
export type Probabilites = Record<EtapePonderee, number>;

/** Chance de signer par défaut, selon l'étape (en %). */
export const PROBABILITES_DEFAUT: Probabilites = { PROSPECT: 10, DISCUSSION: 25, DEVIS: 50 };

/** Probabilités des réglages (JSON), complétées et bornées (0-100) ; défaut pour ce qui manque. */
export function lireProbabilites(v: unknown): Probabilites {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const r = { ...PROBABILITES_DEFAUT };
  for (const e of ETAPES_PONDEREES) {
    const n = Number(o[e]);
    if (o[e] !== undefined && o[e] !== null && Number.isFinite(n)) r[e] = Math.min(100, Math.max(0, Math.round(n)));
  }
  return r;
}

/**
 * Prévision pondérée : chaque devis en cours compte pour son montant × la chance de l'étape « Devis » ;
 * un prospect ou un client en discussion, pour son potentiel estimé × la chance de son étape. Un client
 * qui a des devis en cours n'est compté que par ses devis (pas deux fois).
 */
export function previsionPonderee(
  clients: { statut: EtapeClient; potentiel: number | null; devisEnCours: number }[],
  p: Probabilites
): { montant: number; devis: number; potentiels: number } {
  let devis = 0;
  let potentiels = 0;
  for (const c of clients) {
    if (c.devisEnCours > 0) devis += (c.devisEnCours * p.DEVIS) / 100;
    else if ((c.statut === "PROSPECT" || c.statut === "DISCUSSION") && c.potentiel) potentiels += (c.potentiel * p[c.statut]) / 100;
  }
  return { montant: Math.round(devis + potentiels), devis: Math.round(devis), potentiels: Math.round(potentiels) };
}

/** Avancement vers un objectif, en % (null sans objectif). */
export const avancement = (realise: number, objectif: number | null | undefined): number | null =>
  objectif && objectif > 0 ? Math.round((realise / objectif) * 100) : null;
