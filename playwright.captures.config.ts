import { defineConfig, devices } from "@playwright/test";

/**
 * Captures d'écran de toutes les pages, au format téléphone, tablette et PC (revue de l'affichage, plan
 * docs/plan-pwa.md). LECTURE SEULE : rien n'est créé ni modifié. Voir e2e-captures/README.md.
 */
try {
  process.loadEnvFile(".env");
} catch {
  // .env absent : variables déjà dans l'environnement.
}

const canal = process.env.E2E_BROWSER_CHANNEL ? { channel: process.env.E2E_BROWSER_CHANNEL } : {};

export default defineConfig({
  testDir: "./e2e-captures",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 1_800_000,
  reporter: [["list"]],
  globalSetup: "./e2e-captures/preparation.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    locale: "fr-FR",
    timezoneId: "Africa/Porto-Novo",
    navigationTimeout: 90_000,
  },
  projects: [
    { name: "telephone", use: { ...devices["Pixel 7"], ...canal } },
    { name: "tablette", use: { ...devices["Galaxy Tab S4"], viewport: { width: 800, height: 1280 }, ...canal } },
    { name: "tablette-largeur", use: { ...devices["Galaxy Tab S4 landscape"], viewport: { width: 1280, height: 800 }, ...canal } },
    { name: "pc", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, ...canal } },
  ],
});
