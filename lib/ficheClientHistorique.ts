import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Historique de la fiche client (ClientFicheHistorique) : un champ modifié par ligne, ancienne → nouvelle
 * valeur, source et auteur — sur le modèle de la fiche prestataire (lib/ficheFournisseurHistorique.ts).
 * Libellés utilisables à l'écran ; l'écriture reçoit la base (ou la transaction) en paramètre.
 */

export const CHAMPS_FICHE_CLIENT = {
  nom: "Nom",
  type: "Type de client",
  secteur: "Secteur d'activité",
  ifu: "IFU",
  rccm: "RCCM",
  email: "E-mail",
  telephone: "Téléphone",
  adresse: "Adresse",
  ville: "Ville",
  remarques: "Remarques",
  echeancierHabituel: "Délai de paiement habituel",
  contacts: "Personnes à contacter",
  responsable: "Commercial attitré",
  origine: "Origine",
  potentiel: "Potentiel estimé",
  besoin: "Besoin",
  contact: "Contact",
  etiquettes: "Étiquettes",
  fusion: "Fusion de doublons",
} as const;

export type ChampFicheClient = keyof typeof CHAMPS_FICHE_CLIENT;

export const SOURCES_FICHE_CLIENT = {
  SAISIE: "Modification à la main",
  FACTURE: "D'après une facture normalisée",
  PROFORMA: "D'après une proforma",
  IMPORT: "Import Excel",
  FUSION: "Fusion de doublons",
} as const;

export type SourceFicheClient = keyof typeof SOURCES_FICHE_CLIENT;

export const libelleChampFicheClient = (champ: string) => (CHAMPS_FICHE_CLIENT as Record<string, string>)[champ] ?? champ;
export const libelleSourceFicheClient = (source: string) => (SOURCES_FICHE_CLIENT as Record<string, string>)[source] ?? source;

/** Valeur comparable et lisible : texte vide → null. Les valeurs arrivent déjà mises en forme. */
function valeur(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t ? t : null;
}

export interface ChangementFicheClient {
  champ: ChampFicheClient;
  ancienneValeur: string | null;
  nouvelleValeur: string | null;
}

/** Champs suivis qui ont changé entre deux états lisibles de la fiche (seuls les champs présents dans `apres`). */
export function differencesFicheClient(
  avant: Partial<Record<ChampFicheClient, unknown>>,
  apres: Partial<Record<ChampFicheClient, unknown>>
): ChangementFicheClient[] {
  const changements: ChangementFicheClient[] = [];
  for (const champ of Object.keys(CHAMPS_FICHE_CLIENT) as ChampFicheClient[]) {
    if (!(champ in apres)) continue;
    const a = valeur(avant[champ]);
    const b = valeur(apres[champ]);
    if (a !== b) changements.push({ champ, ancienneValeur: a, nouvelleValeur: b });
  }
  return changements;
}

export async function journaliserFicheClient(
  db: Prisma.TransactionClient | PrismaClient,
  clientId: string,
  changements: { champ: string; ancienneValeur: string | null; nouvelleValeur: string | null }[],
  trace: { source: SourceFicheClient; reference?: string | null; auteurEmail?: string | null; auteurNom?: string | null }
) {
  if (changements.length === 0) return;
  await db.clientFicheHistorique.createMany({
    data: changements.map((c) => ({
      clientId,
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
