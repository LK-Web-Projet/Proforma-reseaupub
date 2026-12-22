/**
 * Notifications sur l'appareil (PWA) : contenu envoyé et règles simples (lib/pushContenu.ts).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { abonnementPerime, construireCharge, lienInterne, nomAppareil } from "@/lib/pushContenu";

describe("Notifications sur l'appareil — contenu", () => {
  it("le lien ouvert au toucher reste dans l'application", () => {
    assert.equal(lienInterne("/client/abc?onglet=1"), "/client/abc?onglet=1");
    assert.equal(lienInterne("https://exemple.com/piege"), "/notifications");
    assert.equal(lienInterne("//exemple.com"), "/notifications");
    assert.equal(lienInterne("/\\exemple.com"), "/notifications");
    assert.equal(lienInterne("javascript:alert(1)"), "/notifications");
    assert.equal(lienInterne(null), "/notifications");
    assert.equal(lienInterne(""), "/notifications");
  });

  it("textes raccourcis, espaces resserrés, titre par défaut, nombre de non lues entier", () => {
    const c = construireCharge({ titre: "  ", message: "Rappel :\n\n  appel   à 10 h " + "x".repeat(400), lien: "/client/journee", nonLues: 3.7, tag: "t" }, 1000);
    assert.equal(c.titre, "Reseaupub");
    assert.ok(c.message.startsWith("Rappel : appel à 10 h"));
    assert.equal(c.message.length, 240);
    assert.ok(c.message.endsWith("…"));
    assert.equal(c.nonLues, 3);
    assert.equal(c.tag, "t");
    assert.equal(c.envoyeLe, 1000);
    assert.equal(c.lien, "/client/journee");
    const sans = construireCharge({ titre: "Validation", message: "OK" });
    assert.equal("nonLues" in sans, false);
    assert.equal("tag" in sans, false);
  });

  it("abonnement périmé : 404 et 410 seulement (les autres erreurs sont réessayées)", () => {
    assert.equal(abonnementPerime(410), true);
    assert.equal(abonnementPerime(404), true);
    assert.equal(abonnementPerime(429), false);
    assert.equal(abonnementPerime(500), false);
    assert.equal(abonnementPerime(undefined), false);
  });

  it("nom lisible de l'appareil", () => {
    assert.equal(nomAppareil("Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), "Tablette Android · Chrome");
    assert.equal(nomAppareil("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"), "Téléphone Android · Chrome");
    assert.equal(nomAppareil("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"), "iPhone · Safari");
    assert.equal(nomAppareil("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"), "PC Windows · Edge");
    assert.equal(nomAppareil(null), "Appareil");
  });
});
