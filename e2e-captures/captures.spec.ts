import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { mkdirSync } from "fs";
import path from "path";

/**
 * Captures d'écran de chaque page (lecture seule) pour l'appareil du projet en cours (téléphone,
 * tablette, PC) : captures/<appareil>/<nn>-<page>.png, écran visible + page entière.
 */
const prisma = new PrismaClient();

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("captures des pages", async ({ page }, info) => {
  const [facture, client, demande, fournisseur, commande, commercial] = await Promise.all([
    prisma.invoice.findFirst({ where: { NOT: { numero: { startsWith: "E2E-" } } }, select: { id: true } }),
    prisma.client.findFirst({ orderBy: { statutDepuis: "desc" }, select: { id: true } }),
    prisma.demandeBudget.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } }),
    prisma.fournisseur.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true } }),
    prisma.commandeFournisseur.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, fournisseurId: true } }),
    prisma.gestionnaire.findFirst({ select: { id: true } }),
  ]);

  const pages: string[] = [
    "/dashboard",
    "/dashboard/rapports",
    "/dashboard/rapports/suivi-budgetaire",
    "/dashboard/rapports/tresorerie-hebdomadaire",
    "/dashboard/rapports/ventes-a-percevoir",
    "/dashboard/rapports/encaissements-attendus",
    "/dashboard/rapports/achats-fournisseurs",
    "/dashboard/rapports/depenses-categorie",
    "/dashboard/rapports/depenses-departement",
    "/facture",
    "/facture/new",
    ...(facture ? [`/facture/${facture.id}`] : []),
    "/statistiques",
    "/client",
    ...(client ? [`/client/${client.id}`] : []),
    "/client/tableau-de-bord",
    "/client/journee",
    "/client/agenda",
    "/client/pipeline",
    "/client/rapports",
    "/client/doublons",
    "/client/import",
    "/fournisseur",
    ...(fournisseur ? [`/fournisseur/${fournisseur.id}`] : []),
    ...(commande ? [`/fournisseur/${commande.fournisseurId}/commandes/${commande.id}`] : []),
    "/fournisseur/commandes",
    "/fournisseur/factures",
    "/fournisseur/departements",
    "/produits",
    "/produits/statistiques",
    "/gestionnaire",
    ...(commercial ? [`/gestionnaire/${commercial.id}`] : []),
    "/journal-caisse",
    "/journal-caisse/controle",
    "/journal-caisse/export",
    "/journal-caisse/moyens-paiement",
    "/budget/demandes",
    ...(demande ? [`/budget/demandes/${demande.id}`] : []),
    "/budget/nouvelle-demande",
    "/notifications",
    "/recherche?q=a",
    "/parametres",
    "/parametres/roles",
    "/parametres/utilisateurs",
    "/parametres/notifications",
    "/parametres/services-campagne",
    "/aide",
  ];

  test.setTimeout(pages.length * 120_000);
  // Connexion par le formulaire de Proforma (docs/plan-auth-interne.md).
  await page.goto("/sign-in");
  await page.getByLabel("E-mail").fill(process.env.E2E_ADMIN_EMAIL!);
  await page.getByLabel("Mot de passe", { exact: true }).fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));

  const dossier = path.join("captures", info.project.name);
  mkdirSync(dossier, { recursive: true });
  let n = 0;
  for (const url of pages) {
    n++;
    const nom = `${String(n).padStart(2, "0")}-${url.replace(/^\//, "").replace(/[/?=]/g, "_").replace(/_[0-9a-f-]{20,}/g, "_id") || "accueil"}`;
    const ok = await page
      .goto(url, { waitUntil: "domcontentloaded" })
      .then(() => true)
      .catch(() => false);
    if (!ok) continue;
    await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(dossier, `${nom}.png`) });
    await page.screenshot({ path: path.join(dossier, `${nom}-entiere.png`), fullPage: true }).catch(() => undefined);
  }
});
