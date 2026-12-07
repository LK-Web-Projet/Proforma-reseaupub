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
