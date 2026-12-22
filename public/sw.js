/*
 * Service d'arrière-plan de l'application installable (PWA) — Reseaupub.
 *
 * - Page « pas de réseau » quand une page ne peut pas être chargée (public/hors-ligne.html).
 * - Fichiers de l'application (/_next/static : noms uniques à chaque version) gardés pour un démarrage
 *   rapide. AUCUNE donnée (pages, API, clients, montants) n'est mise en cache.
 * - Notifications sur l'appareil (« push »), même application fermée : affichage, pastille du nombre de
 *   non lues, ouverture de la bonne page au toucher (lib/push.ts envoie, components/pwa/ les active).
 *
 * Changer VERSION à chaque modification de ce fichier.
 */
// -3 : nouvelle icône (ondes sans la lettre) ; le changement renouvelle l'icône gardée sur l'appareil.
const VERSION = "2026-12-22-3";
const CACHE_STATIQUE = `reseaupub-statique-${VERSION}`;
const PAGE_HORS_LIGNE = "/hors-ligne.html";
const A_GARDER = [PAGE_HORS_LIGNE, "/icones/icone-192.png", "/icones/badge-96.png"];
const LOCAL = ["localhost", "127.0.0.1"].includes(self.location.hostname);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_STATIQUE)
      .then((cache) => cache.addAll(A_GARDER))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const noms = await caches.keys();
      await Promise.all(noms.filter((n) => n.startsWith("reseaupub-") && n !== CACHE_STATIQUE).map((n) => caches.delete(n)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages : toujours le réseau ; sans réseau, la page « pas de réseau ».
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const prechargee = await event.preloadResponse;
          if (prechargee) return prechargee;
          return await fetch(req);
        } catch {
          const horsLigne = await caches.match(PAGE_HORS_LIGNE);
          return horsLigne || new Response("Pas de réseau", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      })()
    );
    return;
  }

  // Page « pas de réseau » et ses images : servies depuis l'appareil (elles doivent marcher sans réseau).
  if (A_GARDER.includes(url.pathname)) {
    event.respondWith(caches.match(req).then((garde) => garde || fetch(req)));
    return;
  }

  // Fichiers de l'application : noms uniques par version, gardés (pas en développement local).
  if (!LOCAL && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_STATIQUE);
        const garde = await cache.match(req);
        if (garde) return garde;
        const rep = await fetch(req);
        if (rep.ok) cache.put(req, rep.clone());
        return rep;
      })()
    );
  }
  // Tout le reste (API, images, téléchargements) : réseau seulement, comme sans service d'arrière-plan.
});

// ─── Notifications sur l'appareil ───────────────────────────────────────────────────────────

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { message: event.data ? event.data.text() : "" };
  }
  const titre = d.titre || "Reseaupub";
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(titre, {
        body: d.message || "",
        icon: "/icones/icone-192.png",
        badge: "/icones/badge-96.png",
        tag: d.tag || undefined,
        lang: "fr",
        timestamp: d.envoyeLe || Date.now(),
        data: { lien: d.lien || "/notifications" },
      });
      if (typeof d.nonLues === "number" && self.navigator.setAppBadge) {
        try {
          if (d.nonLues > 0) await self.navigator.setAppBadge(d.nonLues);
          else await self.navigator.clearAppBadge();
        } catch {
          /* pastille non prise en charge */
        }
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const lien = (event.notification.data && event.notification.data.lien) || "/notifications";
  const cible = new URL(lien.startsWith("/") && !lien.startsWith("//") ? lien : "/notifications", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const fenetres = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const f of fenetres) {
        if (new URL(f.url).origin !== self.location.origin) continue;
        await f.focus();
        try {
          await f.navigate(cible);
        } catch {
          f.postMessage({ type: "ouvrir", lien: cible });
        }
        return;
      }
      await self.clients.openWindow(cible);
    })()
  );
});

// Le navigateur a renouvelé l'abonnement : on le ré-enregistre pour la même personne.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const ancien = event.oldSubscription;
        const nouveau =
          event.newSubscription ||
          (ancien && (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: ancien.options.applicationServerKey })));
        if (!nouveau) return;
        await fetch("/api/push/abonnements", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ ...nouveau.toJSON(), ancien: ancien ? ancien.endpoint : null }),
        });
      } catch {
        /* sera refait à la prochaine ouverture de l'application */
      }
    })()
  );
});
