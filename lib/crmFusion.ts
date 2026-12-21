import { rangEtape, type EtapeClient } from "@/lib/crmEtapes";
import { doublonsProbables, type CandidatDoublon } from "@/lib/doublonsClient";

/**
 * Fusion de deux fiches du même client (CRM, étape 3) : quelle valeur garder champ par champ, quelle
 * étape après la fusion, et la liste des doublons probables de toute la base. Calculs purs, utilisables
 * à l'écran et côté serveur (lib/crmFusionServeur.ts).
 */

export const CHAMPS_FUSION = [
  "nom",
  "type",
  "telephone",
  "email",
  "adresse",
  "ville",
  "secteur",
  "ifu",
  "rccm",
  "origine",
  "potentiel",
  "besoin",
  "responsableId",
  "echeancierHabituel",
] as const;
export type ChampFusion = (typeof CHAMPS_FUSION)[number];

export const LIBELLES_CHAMP_FUSION: Record<ChampFusion, string> = {
  nom: "Nom",
  type: "Type",
  telephone: "Téléphone",
  email: "E-mail",
  adresse: "Adresse",
  ville: "Ville",
  secteur: "Secteur",
  ifu: "IFU",
  rccm: "RCCM",
  origine: "Origine",
  potentiel: "Potentiel",
  besoin: "Besoin",
  responsableId: "Commercial attitré",
  echeancierHabituel: "Délai de paiement habituel",
};

/** Côté d'où vient la valeur : la fiche gardée ou celle qui disparaît. */
export type CoteFusion = "garde" | "absorbe";
export type ChoixFusion = Partial<Record<ChampFusion, CoteFusion>>;
export type FicheFusion = Partial<Record<ChampFusion, unknown>> & { remarques?: string | null };

export const estVide = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const memeValeur = (a: unknown, b: unknown) => (estVide(a) && estVide(b)) || JSON.stringify(a) === JSON.stringify(b);

/** Champs dont les deux fiches ont des valeurs différentes (et toutes deux remplies) : ceux à choisir. */
export function champsEnConflit(garde: FicheFusion, absorbe: FicheFusion): ChampFusion[] {
  return CHAMPS_FUSION.filter((c) => !estVide(garde[c]) && !estVide(absorbe[c]) && !memeValeur(garde[c], absorbe[c]));
}

/** Par défaut : la valeur de la fiche gardée, sauf si elle est vide et que l'autre est remplie. */
export function choixParDefaut(garde: FicheFusion, absorbe: FicheFusion): Record<ChampFusion, CoteFusion> {
  return Object.fromEntries(CHAMPS_FUSION.map((c) => [c, estVide(garde[c]) && !estVide(absorbe[c]) ? "absorbe" : "garde"])) as Record<ChampFusion, CoteFusion>;
}

/** Valeurs de la fiche après fusion, selon les choix (un choix manquant = choix par défaut). */
export function valeursFusionnees(garde: FicheFusion, absorbe: FicheFusion, choix: ChoixFusion = {}): Record<ChampFusion, unknown> {
  const defaut = choixParDefaut(garde, absorbe);
  return Object.fromEntries(
    CHAMPS_FUSION.map((c) => {
      const cote = choix[c] ?? defaut[c];
      const v = cote === "absorbe" ? absorbe[c] : garde[c];
      return [c, estVide(v) ? null : v];
    })
  ) as Record<ChampFusion, unknown>;
}

/** Remarques : les deux sont gardées (sans répéter un texte identique). */
export function remarquesFusionnees(garde: string | null | undefined, absorbe: string | null | undefined, nomAbsorbe: string): string | null {
  const a = garde?.trim() || "";
  const b = absorbe?.trim() || "";
  if (!b || a === b) return a || null;
  if (!a) return b;
  return `${a}\n\n— Repris de la fiche « ${nomAbsorbe} » : ${b}`.slice(0, 2000);
}

/**
 * Étape après fusion : la plus avancée des deux fiches (« Perdu » ne compte que si les deux le sont),
 * et jamais en dessous de ce que prouvent les proformas réunies.
 */
export function etapeApresFusion(a: EtapeClient, b: EtapeClient, prouvee: EtapeClient | null): EtapeClient {
  const vivantes = [a, b, ...(prouvee ? [prouvee] : [])].filter((e) => e !== "PERDU");
  if (vivantes.length === 0) return "PERDU";
  return vivantes.reduce((m, e) => (rangEtape(e) > rangEtape(m) ? e : m));
}

/** Clé d'une paire, indépendante de l'ordre. */
export const clePaire = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface PaireDoublon {
  a: { id: string; nom: string };
  b: { id: string; nom: string };
  raisons: string[];
  score: number;
}

/**
 * Doublons probables de toute la base (mêmes règles que l'alerte à la création : IFU, téléphone, e-mail,
 * nom ressemblant), une ligne par paire, les plus probables d'abord. `exclues` : paires déjà marquées
 * « pas un doublon ».
 */
export function pairesDoublons(clients: CandidatDoublon[], exclues: Set<string> = new Set(), max = 200): PaireDoublon[] {
  const vues = new Map<string, PaireDoublon>();
  for (const c of clients) {
    const autres = doublonsProbables({ nom: c.nom, ifu: c.ifu, telephone: c.telephone, email: c.email }, clients, c.id);
    for (const d of autres) {
      const cle = clePaire(c.id, d.id);
      if (exclues.has(cle)) continue;
      const deja = vues.get(cle);
      if (!deja || d.score > deja.score) {
        const [premier, second] = c.id < d.id ? [{ id: c.id, nom: c.nom }, { id: d.id, nom: d.nom }] : [{ id: d.id, nom: d.nom }, { id: c.id, nom: c.nom }];
        vues.set(cle, { a: premier, b: second, raisons: d.raisons, score: d.score });
      }
    }
  }
  return [...vues.values()].sort((x, y) => y.score - x.score || x.a.nom.localeCompare(y.a.nom, "fr")).slice(0, max);
}
