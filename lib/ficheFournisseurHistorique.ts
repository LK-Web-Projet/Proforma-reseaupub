import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Historique de la fiche prestataire (FournisseurFicheHistorique) : un champ modifié par ligne,
 * ancienne → nouvelle valeur, source et auteur. Libellés utilisables à l'écran ; l'écriture reçoit la
 * base (ou la transaction) en paramètre.
 */

export const CHAMPS_FICHE_FOURNISSEUR = {
  entreprise: "Entreprise / nom",
  nom: "Nom",
  prenom: "Prénom",
  ifu: "IFU",
  contact: "Téléphone",
  email: "E-mail",
  adresse: "Adresse",
  domaineActivite: "Domaine d'activité",
  typeFournisseur: "Type",
  dateDebutContrat: "Début de contrat",
  dateFinContrat: "Fin de contrat",
} as const;

export type ChampFicheFournisseur = keyof typeof CHAMPS_FICHE_FOURNISSEUR;

export const SOURCES_FICHE_FOURNISSEUR = {
  CREATION: "Création de la fiche",
  SAISIE: "Modification à la main",
  FACTURE: "D'après une facture normalisée",
} as const;

export type SourceFicheFournisseur = keyof typeof SOURCES_FICHE_FOURNISSEUR;

export const libelleChampFicheFournisseur = (champ: string) => (CHAMPS_FICHE_FOURNISSEUR as Record<string, string>)[champ] ?? champ;
export const libelleSourceFicheFournisseur = (source: string) => (SOURCES_FICHE_FOURNISSEUR as Record<string, string>)[source] ?? source;

/** Valeur comparable et lisible : date → AAAA-MM-JJ, texte vide → null. */
function valeur(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const t = String(v).trim();
  return t ? t : null;
}

export interface ChangementFiche {
  champ: ChampFicheFournisseur;
  ancienneValeur: string | null;
  nouvelleValeur: string | null;
}

/** Champs suivis qui ont changé entre deux états de la fiche. */
export function differencesFiche(avant: Partial<Record<ChampFicheFournisseur, unknown>>, apres: Partial<Record<ChampFicheFournisseur, unknown>>): ChangementFiche[] {
  const changements: ChangementFiche[] = [];
  for (const champ of Object.keys(CHAMPS_FICHE_FOURNISSEUR) as ChampFicheFournisseur[]) {
    if (!(champ in apres)) continue;
    const a = valeur(avant[champ]);
    const b = valeur(apres[champ]);
    if (a !== b) changements.push({ champ, ancienneValeur: a, nouvelleValeur: b });
  }
  return changements;
}

/** Colonnes de la fiche à relire avant une modification. */
export const SELECT_FICHE_FOURNISSEUR = Object.fromEntries(Object.keys(CHAMPS_FICHE_FOURNISSEUR).map((c) => [c, true])) as Record<ChampFicheFournisseur, true>;

export async function journaliserFicheFournisseur(
  db: Prisma.TransactionClient | PrismaClient,
  fournisseurId: string,
  changements: { champ: string; ancienneValeur: string | null; nouvelleValeur: string | null }[],
  trace: { source: SourceFicheFournisseur; reference?: string | null; auteurEmail?: string | null; auteurNom?: string | null }
) {
  if (changements.length === 0) return;
  await db.fournisseurFicheHistorique.createMany({
    data: changements.map((c) => ({
      fournisseurId,
      champ: c.champ,
      ancienneValeur: c.ancienneValeur?.slice(0, 500) ?? null,
      nouvelleValeur: c.nouvelleValeur?.slice(0, 500) ?? null,
      source: trace.source,
      reference: trace.reference ?? null,
      auteurEmail: trace.auteurEmail?.toLowerCase() ?? null,
      auteurNom: trace.auteurNom ?? null,
    })),
  });
}
