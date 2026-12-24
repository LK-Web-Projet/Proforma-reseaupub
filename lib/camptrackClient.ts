export type CamptrackCampagne = {
  id: string;
  nom: string;
  numero: string;
  statut: string;
  dateDebut: string;
  dateFin: string;
};

/**
 * Récupère les campagnes camptrack liées à une proforma, en appelant l'API
 * d'intégration de camptrack (GET /api/integration/campagnes?id_proforma=).
 * Ne lève jamais d'exception : retourne un tableau vide si camptrack est
 * injoignable, mal configuré, ou répond en erreur (pour ne jamais faire
 * planter une page/API de cette app à cause d'un souci côté camptrack).
 */
export async function getCampagnesForProforma(
  proformaId: string
): Promise<CamptrackCampagne[]> {
  const baseUrl = process.env.CAMPTRACK_API_URL;
  const apiKey = process.env.CAMPTRACK_INTEGRATION_API_KEY;

  if (!baseUrl || !apiKey) {
    console.error(
      "CAMPTRACK_API_URL ou CAMPTRACK_INTEGRATION_API_KEY non configurée."
    );
    return [];
  }

  try {
    const url = `${baseUrl.replace(/\/$/, "")}/api/integration/campagnes?id_proforma=${encodeURIComponent(
      proformaId
    )}`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
    });

    if (!res.ok) {
      console.error(
        `Erreur camptrack (${res.status}) lors de la récupération des campagnes pour la proforma ${proformaId}`
      );
      return [];
    }

    return (await res.json()) as CamptrackCampagne[];
  } catch (error) {
    console.error("Erreur réseau lors de l'appel à camptrack:", error);
    return [];
  }
}

export type CamptrackService = { id_service: string; nom: string; description?: string | null };

/**
 * Liste des services de CampTrack (GET /api/integration/services), seule source des services de
 * campagne d'une proforma. Renvoie null si CampTrack est injoignable, mal configuré ou en erreur (la
 * copie gardée dans Proforma sert alors telle quelle). Abandon au bout de 8 secondes.
 */
export async function getServicesCamptrack(): Promise<CamptrackService[] | null> {
  const baseUrl = process.env.CAMPTRACK_API_URL;
  const apiKey = process.env.CAMPTRACK_INTEGRATION_API_KEY;
  if (!baseUrl || !apiKey) {
    console.error("CAMPTRACK_API_URL ou CAMPTRACK_INTEGRATION_API_KEY non configurée.");
    return null;
  }
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/integration/services`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`Erreur camptrack (${res.status}) lors de la récupération des services`);
      return null;
    }
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return null;
    return data.filter(
      (s): s is CamptrackService => !!s && typeof s.id_service === "string" && typeof s.nom === "string" && s.nom.trim() !== ""
    );
  } catch (error) {
    console.error("Erreur réseau lors de la récupération des services camptrack:", error);
    return null;
  }
}

// ---------- Campagnes créées depuis Proforma (étape 4 du plan : docs/plan-campagnes-camptrack.md) ----------
// Contrat côté CampTrack : docs/INTEGRATION_CAMPAGNES_PROFORMA.md (dépôt CampTrack).

/** Campagne CampTrack telle que la liste d'intégration la renvoie (champs historiques + nouveaux). */
export type CampagneCamptrackDetail = CamptrackCampagne & {
  idProforma?: string | null;
  cle?: string | null;
  service?: { id: string; nom: string } | null;
  quantite?: number | null;
  nbPrestataires?: number | null;
  type?: string | null;
  duree?: { valeur: number; unite: string } | null;
  a_planifier?: boolean;
};

/** Ce que Proforma envoie pour une campagne (POST /api/integration/campagnes). */
export interface EnvoiCampagnePayload {
  cle: string;
  proforma: { id: string; numero: string | null };
  client: { id: string; nom: string; email?: string | null; telephone?: string | null; adresse?: string | null };
  id_service: string;
  nom_campagne: string;
  quantite_service: number | null;
  nbr_prestataire: number | null;
  type_campagne: "MASSE" | "PROXIMITE";
  duree: { valeur: number; unite: "JOUR" | "SEMAINE" | "MOIS" } | null;
  date_debut: string | null;
  date_fin: string | null;
}

export type ReponseEnvoiCampagne = {
  resultat: string;
  campagne?: { id: string; numero: string | null; nom: string; statut: string; date_debut?: string; date_fin?: string };
  a_planifier?: { id: string };
  message?: string;
};

/**
 * Réponse d'un appel à CampTrack. `temporaire` : CampTrack injoignable, en panne, ou clé refusée (à
 * corriger côté configuration) → l'envoi sera refait. Sinon, refus des données : à corriger puis renvoyer.
 */
export type ResultatAppelCamptrack<T> = { ok: true; data: T } | { ok: false; temporaire: boolean; erreur: string };

async function appelCamptrack<T>(chemin: string, init: RequestInit = {}, delaiMs = 15000): Promise<ResultatAppelCamptrack<T>> {
  const baseUrl = process.env.CAMPTRACK_API_URL;
  const apiKey = process.env.CAMPTRACK_INTEGRATION_API_KEY;
  if (!baseUrl || !apiKey) {
    return { ok: false, temporaire: true, erreur: "Liaison avec CampTrack non configurée (adresse ou clé manquante)." };
  }
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}${chemin}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      cache: "no-store",
      signal: AbortSignal.timeout(delaiMs),
    });
    const data: unknown = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: data as T };
    const message = data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string" ? (data as { error: string }).error : "";
    if (res.status === 401 || res.status === 403) {
      return { ok: false, temporaire: true, erreur: `CampTrack refuse la clé de Proforma (${res.status})${message ? ` : ${message}` : ""}. À voir avec l’administrateur.` };
    }
    if (res.status >= 500 || res.status === 429) {
      return { ok: false, temporaire: true, erreur: `CampTrack est en erreur (${res.status})${message ? ` : ${message}` : ""}.` };
    }
    return { ok: false, temporaire: false, erreur: message || `CampTrack a refusé la demande (${res.status}).` };
  } catch (error) {
    const delai = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return { ok: false, temporaire: true, erreur: delai ? "CampTrack ne répond pas (délai dépassé)." : "CampTrack est injoignable." };
  }
}

/** Crée (ou met à jour, même clé) une campagne dans CampTrack. */
export function envoyerCampagneCamptrack(payload: EnvoiCampagnePayload) {
  return appelCamptrack<ReponseEnvoiCampagne>("/api/integration/campagnes", { method: "POST", body: JSON.stringify(payload) });
}

/**
 * Campagnes CampTrack d'une proforma (avec celles encore « à planifier »), d'un client Proforma, ou
 * dont le numéro ou le nom contient un texte.
 */
export async function listerCampagnesCamptrack(filtre: { idProforma: string } | { idClientProforma: string } | { recherche: string }) {
  const params = new URLSearchParams();
  if ("idProforma" in filtre) {
    params.set("id_proforma", filtre.idProforma);
    params.set("avec_a_planifier", "1");
  } else if ("idClientProforma" in filtre) params.set("id_client_proforma", filtre.idClientProforma);
  else params.set("recherche", filtre.recherche);
  const r = await appelCamptrack<unknown>(`/api/integration/campagnes?${params}`, {}, 8000);
  if (!r.ok) return r;
  return { ok: true as const, data: (Array.isArray(r.data) ? r.data : []) as CampagneCamptrackDetail[] };
}

/** Relie une campagne CampTrack existante à une proforma (« Joindre à une campagne existante »). */
export function joindreCampagneCamptrack(idCampagne: string, corps: { id_proforma: string; client?: EnvoiCampagnePayload["client"] }) {
  return appelCamptrack<{ campagne: CampagneCamptrackDetail & { id_proforma_precedente?: string | null } }>(
    `/api/integration/campagnes/${encodeURIComponent(idCampagne)}/proforma`,
    { method: "POST", body: JSON.stringify(corps) }
  );
}
