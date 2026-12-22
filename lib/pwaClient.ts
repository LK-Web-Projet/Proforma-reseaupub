"use client";

/**
 * Application installable (PWA), côté écran : installation (bouton « Installer », mode d'emploi iPhone /
 * iPad) et notifications sur l'appareil (activer, désactiver, état). Le service d'arrière-plan est
 * public/sw.js ; l'envoi, lib/push.ts.
 */
import { useEffect, useState } from "react";

// ─── Appareil ───────────────────────────────────────────────────────────────────────────────

/** L'application est ouverte depuis son icône (installée), pas dans un onglet du navigateur. */
export function estInstallee(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** iPhone ou iPad (un iPad récent se présente comme un Mac tactile). */
export function estIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

// ─── Installation ───────────────────────────────────────────────────────────────────────────

interface InvitationInstallation extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let invitation: InvitationInstallation | null = null;
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((f) => f());

/** À appeler au plus tôt (components/pwa/ServiceArrierePlan.tsx) : le navigateur ne propose l'installation qu'une fois. */
export function ecouterInstallation() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    invitation = e as InvitationInstallation;
    prevenir();
  });
  window.addEventListener("appinstalled", () => {
    invitation = null;
    prevenir();
  });
}

/**
 * État de l'installation : `peutInstaller` (Android, PC : le navigateur le propose), `ios` (mode
 * d'emploi à montrer), `installee`.
 */
export function useInstallation() {
  const [, rafraichir] = useState(0);
  const [installee, setInstallee] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    setInstallee(estInstallee());
    setIos(estIOS());
    const f = () => rafraichir((n) => n + 1);
    abonnes.add(f);
    return () => {
      abonnes.delete(f);
    };
  }, []);
  return {
    installee,
    ios: ios && !installee,
    peutInstaller: !!invitation && !installee,
    installer: async () => {
      if (!invitation) return false;
      await invitation.prompt();
      const { outcome } = await invitation.userChoice;
      invitation = null;
      prevenir();
      return outcome === "accepted";
    },
  };
}

// ─── Notifications sur l'appareil ───────────────────────────────────────────────────────────

export type EtatPush =
  | "chargement"
  | "non-supporte" // navigateur trop ancien
  | "installer-ios" // iPhone / iPad : installer d'abord l'application sur l'écran d'accueil
  | "non-configure" // clés absentes sur le serveur
  | "refuse" // l'utilisateur a bloqué les notifications pour ce site
  | "inactif"
  | "actif";

const pushSupporte = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function versOctets(base64: string): Uint8Array<ArrayBuffer> {
  const rembourre = "=".repeat((4 - (base64.length % 4)) % 4);
  const brut = atob((base64 + rembourre).replace(/-/g, "+").replace(/_/g, "/"));
  const octets = new Uint8Array(new ArrayBuffer(brut.length));
  for (let i = 0; i < brut.length; i++) octets[i] = brut.charCodeAt(i);
  return octets;
}

async function enregistrement(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }));
}

async function cleServeur(): Promise<string | null> {
  const r = await fetch("/api/push/cle", { cache: "no-store" });
  if (!r.ok) return null;
  return ((await r.json()) as { cle: string | null }).cle;
}

export async function etatPush(): Promise<EtatPush> {
  if (!pushSupporte()) return estIOS() && !estInstallee() ? "installer-ios" : "non-supporte";
  if (Notification.permission === "denied") return "refuse";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const abonnement = await reg?.pushManager.getSubscription();
  if (abonnement && Notification.permission === "granted") {
    // Toujours rattaché à la personne connectée (poste partagé, abonnement renouvelé).
    void fetch("/api/push/abonnements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(abonnement.toJSON()) }).catch(() => {});
    return "actif";
  }
  return (await cleServeur()) ? "inactif" : "non-configure";
}

/** Demande l'autorisation puis abonne cet appareil. Renvoie le nouvel état. */
export async function activerPush(): Promise<EtatPush> {
  if (!pushSupporte()) return estIOS() && !estInstallee() ? "installer-ios" : "non-supporte";
  const cle = await cleServeur();
  if (!cle) return "non-configure";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "refuse" : "inactif";
  const reg = await enregistrement();
  await navigator.serviceWorker.ready;
  const abonnement = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: versOctets(cle) }));
  const r = await fetch("/api/push/abonnements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(abonnement.toJSON()) });
  if (!r.ok) throw new Error("L'appareil n'a pas pu être enregistré.");
  return "actif";
}

/** Cet appareil ne reçoit plus les notifications. */
export async function desactiverPush(): Promise<EtatPush> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const abonnement = await reg?.pushManager.getSubscription();
  if (abonnement) {
    await fetch("/api/push/abonnements", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: abonnement.endpoint }) }).catch(() => {});
    await abonnement.unsubscribe().catch(() => {});
  }
  return "inactif";
}

/** Pastille du nombre de non lues sur l'icône de l'application (si l'appareil le permet). */
export function majPastille(nonLues: number) {
  const n = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (nonLues > 0) void n.setAppBadge?.(nonLues)?.catch(() => {});
    else void n.clearAppBadge?.()?.catch(() => {});
  } catch {
    /* non pris en charge */
  }
}
