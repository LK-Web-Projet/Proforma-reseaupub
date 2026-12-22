/**
 * Échange en cours (côté écran) : quand le commercial touche « WhatsApp » ou « Appeler », l'application
 * retient avec qui, enregistre la trace sur le serveur, puis, à son retour dans l'application, lui propose
 * de noter l'échange (components/crm/SuiviEchange.tsx). Gardé dans l'onglet (sessionStorage).
 */
import { useEffect } from "react";
import { DELAI_RATTACHEMENT_HEURES, type CanalOuverture } from "@/lib/crmPreuves";

export type SuiviContact = {
  clientId: string;
  clientNom: string;
  contactId?: string | null;
  contactNom?: string | null;
  /** Activité prévue dont cet échange rend compte (relance, appel prévu…). */
  activiteId?: string | null;
};

export type EchangeEnCours = SuiviContact & {
  canal: CanalOuverture;
  numero: string;
  /** Heure du lancement (ms). */
  at: number;
  /** Trace enregistrée sur le serveur (null si l'envoi a échoué). */
  ouvertureId: string | null;
  /** L'utilisateur a bien quitté l'application (WhatsApp ou le téléphone s'est ouvert). */
  quitte: boolean;
  /** « Plus tard » : le point reste à faire, rappelé par un bandeau en bas de l'écran. */
  reporte?: boolean;
};

const CLE = "crm:echange-en-cours";
export const EVENEMENT_ECHANGE = "crm:echange-lance";
/** Émis quand un échange vient d'être noté depuis le rappel : les écrans ouverts se rechargent. */
export const EVENEMENT_ECHANGE_NOTE = "crm:echange-note";

/** Recharge un écran quand un échange vient d'être noté depuis le rappel de retour. */
export function useApresEchangeNote(recharger: () => void) {
  useEffect(() => {
    window.addEventListener(EVENEMENT_ECHANGE_NOTE, recharger);
    return () => window.removeEventListener(EVENEMENT_ECHANGE_NOTE, recharger);
  }, [recharger]);
}

export function lireEchange(): EchangeEnCours | null {
  if (typeof window === "undefined") return null;
  try {
    const brut = window.sessionStorage.getItem(CLE);
    if (!brut) return null;
    const e = JSON.parse(brut) as EchangeEnCours;
    if (!e || typeof e.at !== "number" || Date.now() - e.at > DELAI_RATTACHEMENT_HEURES * 3_600_000) {
      window.sessionStorage.removeItem(CLE);
      return null;
    }
    return e;
  } catch {
    return null;
  }
}

export function ecrireEchange(e: EchangeEnCours | null) {
  if (typeof window === "undefined") return;
  try {
    if (e) window.sessionStorage.setItem(CLE, JSON.stringify(e));
    else window.sessionStorage.removeItem(CLE);
  } catch {
    /* stockage indisponible (navigation privée) : on se passe du rappel */
  }
}

/**
 * Le commercial vient de toucher « WhatsApp » ou « Appeler » : retient l'échange et enregistre la trace
 * (envoi qui survit à l'ouverture de WhatsApp).
 */
export function lancerEchange(suivi: SuiviContact, canal: CanalOuverture, numero: string) {
  const e: EchangeEnCours = { ...suivi, canal, numero, at: Date.now(), ouvertureId: null, quitte: false };
  ecrireEchange(e);
  window.dispatchEvent(new Event(EVENEMENT_ECHANGE));
  fetch(`/api/clients/${suivi.clientId}/ouvertures`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ canal, numero, contactId: suivi.contactId ?? null }),
    keepalive: true,
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { id?: string } | null) => {
      const actuel = lireEchange();
      if (d?.id && actuel && actuel.at === e.at) ecrireEchange({ ...actuel, ouvertureId: d.id });
    })
    .catch(() => {
      /* sans trace, l'échange sera simplement « déclaré » */
    });
}
