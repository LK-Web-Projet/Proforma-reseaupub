/**
 * Preuves des échanges (lib/crmPreuves.ts) et rangement privé des captures (lib/stockagePrive.ts, dans un
 * dossier temporaire).
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "fs/promises";
import os from "os";
import path from "path";
import {
  lienWhatsApp,
  lienWhatsAppAndroid,
  MIN_POINT_ECHANGE,
  niveauPreuve,
  ouvertureRattachable,
  refusPointEchange,
  refusPreuve,
  TAILLE_MAX_PREUVE,
} from "@/lib/crmPreuves";

describe("Preuves des échanges — règles", () => {
  it("niveau : capture jointe > lancé depuis l'application > déclaré ; rien pour une note ou une activité non faite", () => {
    const base = { type: "WHATSAPP", statut: "FAITE", nbPreuves: 0, nbOuvertures: 0 };
    assert.equal(niveauPreuve(base), "DECLARE");
    assert.equal(niveauPreuve({ ...base, nbOuvertures: 1 }), "LANCE");
    assert.equal(niveauPreuve({ ...base, nbOuvertures: 1, nbPreuves: 1 }), "CAPTURE");
    assert.equal(niveauPreuve({ ...base, type: "VISITE", nbPreuves: 2 }), "CAPTURE");
    assert.equal(niveauPreuve({ ...base, type: "NOTE" }), null);
    assert.equal(niveauPreuve({ ...base, statut: "PLANIFIEE" }), null);
    assert.equal(niveauPreuve({ ...base, statut: "ANNULEE" }), null);
  });

  it("trace rattachable : même canal, libre, notée dans les 12 heures qui suivent", () => {
    const noteLe = new Date("2026-12-22T15:00:00Z");
    const o = { canal: "WHATSAPP", createdAt: new Date("2026-12-22T10:00:00Z"), activiteId: null };
    assert.equal(ouvertureRattachable(o, "WHATSAPP", noteLe), true);
    assert.equal(ouvertureRattachable(o, "APPEL", noteLe), false);
    assert.equal(ouvertureRattachable({ ...o, activiteId: "a1" }, "WHATSAPP", noteLe), false);
    assert.equal(ouvertureRattachable({ ...o, createdAt: new Date("2026-12-22T02:59:00Z") }, "WHATSAPP", noteLe), false);
    assert.equal(ouvertureRattachable({ ...o, createdAt: new Date("2026-12-22T16:00:00Z") }, "WHATSAPP", noteLe), false, "trace postérieure");
  });

  it("compte rendu exigé pour tout échange fait (sauf pas de réponse ou note) ; résultat exigé au retour (trace donnée)", () => {
    const base = { type: "APPEL", statut: "FAITE", ouvertureId: "o1" };
    assert.match(refusPointEchange(base)!, /résultat/);
    assert.match(refusPointEchange({ ...base, resultat: "JOINT", compteRendu: "x".repeat(MIN_POINT_ECHANGE - 1) })!, /compte rendu/);
    assert.equal(refusPointEchange({ ...base, resultat: "JOINT", compteRendu: "x".repeat(MIN_POINT_ECHANGE) }), null);
    assert.equal(refusPointEchange({ ...base, resultat: "JOINT", compteRendu: `  ${"x".repeat(MIN_POINT_ECHANGE - 1)}   ` }) !== null, true, "les espaces ne comptent pas");
    assert.equal(refusPointEchange({ ...base, resultat: "PAS_DE_REPONSE" }), null);
    assert.match(refusPointEchange({ ...base, ouvertureId: null })!, /compte rendu/, "sans trace : pas de résultat imposé, mais le compte rendu oui");
    assert.equal(refusPointEchange({ ...base, ouvertureId: null, compteRendu: "x".repeat(MIN_POINT_ECHANGE) }), null);
    assert.equal(refusPointEchange({ ...base, statut: "PLANIFIEE" }), null);
    assert.equal(refusPointEchange({ ...base, type: "NOTE" }), null);
  });

  it("captures acceptées : images et PDF, 8 Mo au plus, non vides", () => {
    assert.equal(refusPreuve({ name: "Capture.JPG", size: 1000 }), null);
    assert.equal(refusPreuve({ name: "discussion.pdf", size: 1000 }), null);
    assert.equal(refusPreuve({ name: "photo.heic", size: 1000 }), null);
    assert.match(refusPreuve({ name: "script.exe", size: 1000 })!, /seules les images/);
    assert.match(refusPreuve({ name: "sans-extension", size: 1000 })!, /seules les images/);
    assert.match(refusPreuve({ name: "vide.png", size: 0 })!, /vide/);
    assert.match(refusPreuve({ name: "lourd.png", size: TAILLE_MAX_PREUVE + 1 })!, /8 Mo/);
  });

  it("liens WhatsApp : application directe sur tablette, wa.me sur ordinateur, repli wa.me sur Android", () => {
    assert.equal(lienWhatsApp("2290197123456", true), "whatsapp://send?phone=2290197123456");
    assert.equal(lienWhatsApp("2290197123456", false), "https://wa.me/2290197123456");
    const android = lienWhatsAppAndroid("2290197123456");
    assert.ok(android.startsWith("intent://send?phone=2290197123456#Intent;scheme=whatsapp;"));
    assert.ok(android.includes(`S.browser_fallback_url=${encodeURIComponent("https://wa.me/2290197123456")}`));
    assert.ok(android.endsWith(";end"));
  });
});

describe("Preuves des échanges — rangement privé des captures", () => {
  let dossier = "";
  before(async () => {
    dossier = await mkdtemp(path.join(os.tmpdir(), "preuves-"));
    process.env.DOSSIER_STOCKAGE_PRIVE = dossier;
  });
  after(async () => {
    delete process.env.DOSSIER_STOCKAGE_PRIVE;
    await rm(dossier, { recursive: true, force: true });
  });

  it("range la capture hors du site, sous un nom tiré au hasard, et la relit", async () => {
    const { rangerPreuve, lireFichierPrive } = await import("@/lib/stockagePrive");
    const f = new File([Buffer.from("contenu-image")], "Capture WhatsApp.PNG", { type: "text/html" });
    const r = await rangerPreuve(f, "client-1");
    assert.match(r.chemin, /^crm\/client-1\/[0-9a-f-]{36}\.png$/);
    assert.equal(r.nomFichier, "Capture WhatsApp.PNG");
    assert.equal(r.typeFichier, "image/png", "le type vient de l'extension, pas du navigateur");
    assert.equal(r.taille, 13);
    assert.equal((await lireFichierPrive(r.chemin)).toString(), "contenu-image");
  });

  it("refuse un mauvais format, un client invalide et un chemin qui sort du dossier", async () => {
    const { rangerPreuve, lireFichierPrive, RefusFichier } = await import("@/lib/stockagePrive");
    await assert.rejects(rangerPreuve(new File(["x"], "page.html"), "client-1"), RefusFichier);
    await assert.rejects(rangerPreuve(new File(["x"], "a.png"), "../autre"), RefusFichier);
    await assert.rejects(lireFichierPrive("../../etc/passwd"), RefusFichier);
  });
});
