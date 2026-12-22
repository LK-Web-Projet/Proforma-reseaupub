import type { MetadataRoute } from "next";

/**
 * Fiche de l'application installable (PWA) : servie à /manifest.webmanifest, liée toute seule par Next.js.
 * « / » renvoie chacun vers la première section de son rôle (middleware.ts). Icônes : public/icones/.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Reseaupub — Gestion",
    short_name: "Reseaupub",
    description: "Proformas, clients et suivi commercial, budgets, caisse et rapports de Reseaupub.",
    lang: "fr",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icones/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icones/icone-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icones/icone.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Ma journée", short_name: "Journée", url: "/client/journee", icons: [{ src: "/icones/icone-192.png", sizes: "192x192" }] },
      { name: "Agenda", url: "/client/agenda", icons: [{ src: "/icones/icone-192.png", sizes: "192x192" }] },
      { name: "Nouvelle proforma", short_name: "Proforma", url: "/facture/new", icons: [{ src: "/icones/icone-192.png", sizes: "192x192" }] },
      { name: "Notifications", url: "/notifications", icons: [{ src: "/icones/icone-192.png", sizes: "192x192" }] },
    ],
  };
}
