/**
 * Garde-fou : chaque route du serveur (app/api/**\/route.ts) contrôle les droits de l'appelant.
 * Toutes le font depuis le 21/12/2026 (point 3 de docs/dette-technique.md) ; ce test empêche qu'une
 * nouvelle route l'oublie. Il vérifie que la route utilise l'une des fonctions de contrôle ci-dessous ;
 * le contrôle fin (bon droit, bonne portée) reste à relire à chaque nouvelle route.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const RACINE = join(process.cwd(), "app", "api");

/** Fonctions qui contrôlent la connexion et les droits (lib/authz.ts, lib/budgetAuth.ts, lib/integrationAuth.ts). */
const CONTROLES = [
  "requirePermission",
  "requirePage",
  "requireAnyPage",
  "getAllowedPages",
  "getDroits",
  "requireCanManageUsers",
  "requireBudgetUser",
  "getBudgetCapabilities",
  "verifyIntegrationKey",
];

/**
 * Routes volontairement ouvertes, avec la raison. En ajouter une seulement si elle doit vraiment être
 * publique.
 */
const ROUTES_OUVERTES: Record<string, string> = {
  "app/api/auth/connexion/route.ts": "connexion : c'est elle qui vérifie l'e-mail et le mot de passe",
  "app/api/auth/deconnexion/route.ts": "déconnexion : ferme seulement la session du cookie présenté",
};

const routes = (readdirSync(RACINE, { recursive: true }) as string[])
  .filter((f) => f.endsWith(`${sep}route.ts`) || f === "route.ts")
  .map((f) => relative(process.cwd(), join(RACINE, f)).split(sep).join("/"));

describe("Droits : routes du serveur", () => {
  it("trouve les routes", () => {
    assert.ok(routes.length > 100, `seulement ${routes.length} routes trouvées : le dossier a-t-il changé ?`);
  });

  it("chaque route contrôle la connexion et les droits", () => {
    const sansControle = routes.filter((r) => {
      if (r in ROUTES_OUVERTES) return false;
      const code = readFileSync(join(process.cwd(), r), "utf8");
      return !CONTROLES.some((c) => new RegExp(`\\b${c}\\s*\\(`).test(code));
    });
    assert.deepEqual(sansControle, [], `Routes sans contrôle des droits :\n${sansControle.join("\n")}`);
  });
});
