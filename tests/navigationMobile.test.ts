/**
 * Navigation sur téléphone (lib/navigationMobile.ts) : raccourcis de la barre du bas selon le rôle,
 * raccourci allumé, titre de la page.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NB_RACCOURCIS, raccourciActif, raccourcisMobile, titrePage } from "@/lib/navigationMobile";

describe("Navigation sur téléphone", () => {
  it("commercial (Clients sans tableau de bord général) : accueil commercial, journée, agenda, clients", () => {
    const r = raccourcisMobile(["client", "proforma"]);
    assert.deepEqual(r.map((x) => x.url), ["/client/tableau-de-bord", "/client/journee", "/client/agenda", "/client"]);
  });

  it("autres rôles : leurs premières sections, puis les notifications ; toujours 4 au plus", () => {
    assert.deepEqual(raccourcisMobile(["dashboard", "proforma", "budget", "client", "finance"]).map((x) => x.titre), ["Tableau", "Proformas", "Budget", "Alertes"]);
    assert.deepEqual(raccourcisMobile(["budget"]).map((x) => x.titre), ["Budget", "Alertes"]);
    assert.deepEqual(raccourcisMobile([]).map((x) => x.titre), ["Alertes"]);
    assert.ok(raccourcisMobile(["dashboard", "proforma", "budget", "client", "finance", "parametres"]).length <= NB_RACCOURCIS);
  });

  it("raccourci allumé : le plus précis gagne, sans confondre /client et /clients", () => {
    const r = raccourcisMobile(["client"]);
    assert.equal(raccourciActif(r, "/client/agenda"), "/client/agenda");
    assert.equal(raccourciActif(r, "/client/abc-123"), "/client");
    assert.equal(raccourciActif(r, "/client"), "/client");
    assert.equal(raccourciActif(r, "/facture"), null);
    assert.equal(raccourciActif([{ titre: "C", url: "/client", icone: "clients" }], "/clients-archives"), null);
  });

  it("titre de la page", () => {
    assert.equal(titrePage("/client/journee"), "Ma journée");
    assert.equal(titrePage("/client/3f2a"), "Clients");
    assert.equal(titrePage("/facture/new"), "Nouvelle proforma");
    assert.equal(titrePage("/facture/123"), "Proformas");
    assert.equal(titrePage("/dashboard/rapports/tresorerie-hebdomadaire"), "Rapports");
    assert.equal(titrePage("/inconnue"), "Reseaupub");
  });
});
