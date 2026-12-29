/**
 * Navigation sur téléphone (components/pwa/CoqueMobile.tsx) : raccourcis de la barre du bas selon le rôle,
 * titre de la page dans la barre du haut. Sans dépendance à l'écran (tests/navigationMobile.test.ts).
 */
import type { PageKey } from "@/lib/permissions";

export type IconeRaccourci =
  | "accueil"
  | "journee"
  | "agenda"
  | "clients"
  | "proformas"
  | "budget"
  | "caisse"
  | "tableau"
  | "prestataires"
  | "produits"
  | "commerciaux"
  | "parametres"
  | "notifications";

export interface Raccourci {
  titre: string;
  url: string;
  icone: IconeRaccourci;
}

/** Sections, dans l'ordre de préférence pour la barre du bas (hors commerciaux). */
const SECTIONS: { page: PageKey; raccourci: Raccourci }[] = [
  { page: "dashboard", raccourci: { titre: "Tableau", url: "/dashboard", icone: "tableau" } },
  { page: "proforma", raccourci: { titre: "Proformas", url: "/facture", icone: "proformas" } },
  { page: "budget", raccourci: { titre: "Budget", url: "/budget/demandes", icone: "budget" } },
  { page: "client", raccourci: { titre: "Clients", url: "/client", icone: "clients" } },
  { page: "finance", raccourci: { titre: "Caisse", url: "/journal-caisse", icone: "caisse" } },
  { page: "fournisseurs", raccourci: { titre: "Prestataires", url: "/fournisseur", icone: "prestataires" } },
  { page: "produits", raccourci: { titre: "Produits", url: "/produits", icone: "produits" } },
  { page: "commercial", raccourci: { titre: "Commerciaux", url: "/gestionnaire", icone: "commerciaux" } },
  { page: "parametres", raccourci: { titre: "Réglages", url: "/parametres", icone: "parametres" } },
];

/** Nombre de raccourcis de la barre du bas, avant le bouton « Plus » (menu complet). */
export const NB_RACCOURCIS = 4;

/**
 * Raccourcis de la barre du bas. Commercial (page Clients sans le tableau de bord général) : accueil
 * commercial, Ma journée, Agenda, Clients. Les autres : leurs premières sections ; la place restante va
 * aux notifications.
 */
export function raccourcisMobile(pages: readonly PageKey[]): Raccourci[] {
  if (pages.includes("client") && !pages.includes("dashboard")) {
    return [
      { titre: "Accueil", url: "/client/tableau-de-bord", icone: "accueil" },
      { titre: "Journée", url: "/client/journee", icone: "journee" },
      { titre: "Agenda", url: "/client/agenda", icone: "agenda" },
      { titre: "Clients", url: "/client", icone: "clients" },
    ];
  }
  const choisis = SECTIONS.filter((s) => pages.includes(s.page)).map((s) => s.raccourci);
  const notifications: Raccourci = { titre: "Alertes", url: "/notifications", icone: "notifications" };
  return [...choisis.slice(0, NB_RACCOURCIS - 1), notifications, ...choisis.slice(NB_RACCOURCIS - 1)].slice(0, NB_RACCOURCIS);
}

/** Raccourci actif : celui dont l'adresse est le plus long début du chemin (« /client » ne gagne pas sur « /client/agenda »). */
export function raccourciActif(raccourcis: readonly Raccourci[], chemin: string): string | null {
  let meilleur: string | null = null;
  for (const r of raccourcis) {
    const correspond = chemin === r.url || chemin.startsWith(`${r.url}/`);
    if (correspond && (!meilleur || r.url.length > meilleur.length)) meilleur = r.url;
  }
  return meilleur;
}

/** Titres affichés dans la barre du haut sur téléphone (le plus long début de chemin gagne). */
const TITRES: [string, string][] = [
  ["/dashboard/rapports", "Rapports"],
  ["/dashboard", "Tableau de bord"],
  ["/facture/new", "Nouvelle proforma"],
  ["/facture", "Proformas"],
  ["/statistiques", "Statistiques"],
  ["/client/tableau-de-bord", "Tableau de bord commercial"],
  ["/client/journee", "Ma journée"],
  ["/client/agenda", "Agenda"],
  ["/client/pipeline", "Pipeline"],
  ["/client/rapports", "Rapports commerciaux"],
  ["/client/doublons", "Doublons"],
  ["/client/import", "Import de prospects"],
  ["/client", "Clients"],
  ["/fournisseur/commandes", "Commandes"],
  ["/fournisseur/factures", "Factures prestataires"],
  ["/fournisseur/departements", "Départements"],
  ["/fournisseur", "Prestataires"],
  ["/produits/statistiques", "Statistiques produits"],
  ["/produits", "Produits"],
  ["/gestionnaire", "Commerciaux"],
  ["/journal-caisse/controle", "Contrôle de caisse"],
  ["/journal-caisse/export", "Export de caisse"],
  ["/journal-caisse/moyens-paiement", "Moyens de paiement"],
  ["/journal-caisse", "Journal de caisse"],
  ["/budget/nouvelle-demande", "Nouvelle demande"],
  ["/budget/decaissements", "Décaissements"],
  ["/budget", "Budget"],
  ["/parametres/utilisateurs", "Utilisateurs"],
  ["/parametres/roles", "Rôles"],
  ["/parametres/notifications", "Réglages des notifications"],
  ["/parametres", "Paramètres"],
  ["/notifications", "Notifications"],
  ["/recherche", "Recherche"],
  ["/aide", "Aide"],
  ["/profil", "Mon profil"],
];

export function titrePage(chemin: string): string {
  let meilleur: [string, string] | null = null;
  for (const t of TITRES) {
    if ((chemin === t[0] || chemin.startsWith(`${t[0]}/`)) && (!meilleur || t[0].length > meilleur[0].length)) meilleur = t;
  }
  return meilleur ? meilleur[1] : "Reseaupub";
}
