/**
 * Suivi commercial (CRM) — étapes du client, le « fil d'Ariane » (docs/plan-crm.md) :
 *
 *   Prospect → En discussion → Devis envoyé → Client → Fidélisé        (et « Perdu », à part)
 *
 * - Les étapes que l'application peut prouver avancent toutes seules avec les proformas : une proforma
 *   envoyée → Devis ; une vente (validée, payée, soldée, ou archivée payée) → Client ; N ventes → Fidélisé.
 * - Une étape gagnée ne recule jamais toute seule. « Perdu » se pose à la main (avec motif) ; une nouvelle
 *   proforma envoyée ou validée fait repartir le client.
 * - À la main : on ne peut pas dépasser ce que les proformas prouvent (pas « Client » sans vente), ni
 *   descendre en dessous ; reculer demande un droit à part.
 *
 * Fichier utilisable côté écran et côté serveur (aucune dépendance à la base).
 */

export const ETAPES_CLIENT = ["PROSPECT", "DISCUSSION", "DEVIS", "CLIENT", "FIDELE", "PERDU"] as const;
export type EtapeClient = (typeof ETAPES_CLIENT)[number];

/** Les étapes du fil d'Ariane, dans l'ordre (« Perdu » n'en fait pas partie). */
export const ETAPES_FIL = ["PROSPECT", "DISCUSSION", "DEVIS", "CLIENT", "FIDELE"] as const;
export type EtapeFil = (typeof ETAPES_FIL)[number];

export const LIBELLES_ETAPE: Record<EtapeClient, string> = {
  PROSPECT: "Prospect",
  DISCUSSION: "En discussion",
  DEVIS: "Devis envoyé",
  CLIENT: "Client",
  FIDELE: "Fidélisé",
  PERDU: "Perdu",
};

export const DESCRIPTIONS_ETAPE: Record<EtapeClient, string> = {
  PROSPECT: "Repéré, pas encore de vrai échange.",
  DISCUSSION: "Premier échange réel (appel, rendez-vous) ; un devis peut être préparé.",
  DEVIS: "Une proforma lui a été envoyée.",
  CLIENT: "A validé au moins une proforma.",
  FIDELE: "Commande régulièrement.",
  PERDU: "Prospect ou devis sans suite.",
};

export const estEtapeClient = (e: unknown): e is EtapeClient => typeof e === "string" && (ETAPES_CLIENT as readonly string[]).includes(e);

export const libelleEtape = (e: string | null | undefined) => (e && estEtapeClient(e) ? LIBELLES_ETAPE[e] : "—");

/** Rang dans le fil d'Ariane (0 = Prospect … 4 = Fidélisé) ; -1 pour « Perdu ». */
export const rangEtape = (e: EtapeClient): number => (ETAPES_FIL as readonly string[]).indexOf(e);

export const ORIGINES_CLIENT = [
  "RECOMMANDATION",
  "EVENEMENT",
  "RESEAUX_SOCIAUX",
  "SITE_WEB",
  "PROSPECTION",
  "APPEL_ENTRANT",
  "ANCIEN_CLIENT",
  "AUTRE",
] as const;
export type OrigineClient = (typeof ORIGINES_CLIENT)[number];

export const LIBELLES_ORIGINE: Record<OrigineClient, string> = {
  RECOMMANDATION: "Recommandation",
  EVENEMENT: "Salon / événement",
  RESEAUX_SOCIAUX: "Réseaux sociaux",
  SITE_WEB: "Site web",
  PROSPECTION: "Prospection terrain",
  APPEL_ENTRANT: "Appel entrant",
  ANCIEN_CLIENT: "Ancien client",
  AUTRE: "Autre",
};

export const libelleOrigine = (o: string | null | undefined) => (o ? LIBELLES_ORIGINE[o as OrigineClient] ?? o : null);

export const SEUIL_FIDELISATION_DEFAUT = 3;

/** Ce que les proformas du client prouvent. */
export interface FaitsClient {
  /** Ventes : proformas validées, payées, soldées, ou archivées entièrement payées. */
  nbVentes: number;
  /** Au moins une proforma « Envoyée » (encore ouverte). */
  devisEnCours: boolean;
}

/** Étape la plus haute que les proformas prouvent, ou null (rien au-delà de Prospect / Discussion). */
export function etapeProuvee(f: FaitsClient, seuilFidelisation: number): "DEVIS" | "CLIENT" | "FIDELE" | null {
  const seuil = Math.max(1, Math.floor(seuilFidelisation) || SEUIL_FIDELISATION_DEFAUT);
  if (f.nbVentes >= seuil) return "FIDELE";
  if (f.nbVentes >= 1) return "CLIENT";
  if (f.devisEnCours) return "DEVIS";
  return null;
}

/** Ce qui vient d'arriver à une proforma du client. */
export type EvenementProforma = "ENVOI" | "VALIDATION" | "AUTRE";

/** Événement correspondant au nouveau statut d'une proforma. */
export function evenementDuStatut(statut: string): EvenementProforma {
  if (statut === "Envoyer") return "ENVOI";
  if (statut === "Valider" || statut === "Payer" || statut === "Solde") return "VALIDATION";
  return "AUTRE";
}

/**
 * Nouvelle étape du client après un événement sur l'une de ses proformas, ou null si elle ne change pas.
 * N'avance que vers une étape prouvée et plus haute ; un client « Perdu » ne repart que sur un envoi ou
 * une validation (pas parce qu'une autre proforma a été archivée).
 */
export function etapeApresEvenement(
  actuelle: EtapeClient,
  faits: FaitsClient,
  seuilFidelisation: number,
  evenement: EvenementProforma
): EtapeClient | null {
  const cible = etapeProuvee(faits, seuilFidelisation);
  if (!cible) return null;
  if (actuelle === "PERDU") return evenement === "ENVOI" || evenement === "VALIDATION" ? cible : null;
  return rangEtape(cible) > rangEtape(actuelle) ? cible : null;
}

/**
 * Refus d'un changement d'étape à la main (message en français), ou null s'il est permis.
 * - « Perdu » : seulement avant toute vente (un client qui a commandé n'est pas perdu).
 * - Pas au-dessus de ce que les proformas prouvent (« En discussion » est toujours atteignable).
 * - Pas en dessous de ce qu'elles prouvent (l'étape repasserait toute seule au prochain événement).
 * - Reculer (hors reprise d'un client perdu) demande le droit « Faire reculer l'étape ».
 */
export function refusChangementEtape(
  actuelle: EtapeClient,
  cible: EtapeClient,
  opts: { faits: FaitsClient; seuilFidelisation: number; peutReculer: boolean }
): string | null {
  if (cible === actuelle) return `Le client est déjà à l'étape « ${LIBELLES_ETAPE[cible]} ».`;
  const prouvee = etapeProuvee(opts.faits, opts.seuilFidelisation);

  if (cible === "PERDU") {
    if (prouvee === "CLIENT" || prouvee === "FIDELE") {
      return "Ce client a déjà validé une proforma : il ne peut pas être marqué perdu. Une proforma perdue se note sur la proforma.";
    }
    return null;
  }

  const plafond = Math.max(prouvee ? rangEtape(prouvee) : 0, rangEtape("DISCUSSION"));
  if (rangEtape(cible) > plafond) {
    if (cible === "DEVIS") return "L'étape « Devis envoyé » se pose toute seule quand une proforma est envoyée au client.";
    if (cible === "CLIENT") return "L'étape « Client » se pose toute seule quand une proforma est validée.";
    return `L'étape « Fidélisé » se pose toute seule à partir de ${opts.seuilFidelisation} proformas validées.`;
  }
  if (prouvee && rangEtape(cible) < rangEtape(prouvee)) {
    return `Les proformas de ce client prouvent l'étape « ${LIBELLES_ETAPE[prouvee]} » : impossible de descendre en dessous.`;
  }
  if (actuelle !== "PERDU" && rangEtape(cible) < rangEtape(actuelle) && !opts.peutReculer) {
    return "Faire reculer l'étape d'un client demande un droit à part (Paramètres → Rôles).";
  }
  return null;
}

/** Étapes qu'on peut choisir à la main depuis l'étape actuelle (pour l'écran). */
export function etapesPermises(
  actuelle: EtapeClient,
  opts: { faits: FaitsClient; seuilFidelisation: number; peutReculer: boolean }
): EtapeClient[] {
  return ETAPES_CLIENT.filter((e) => e !== actuelle && refusChangementEtape(actuelle, e, opts) === null);
}
