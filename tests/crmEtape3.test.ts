/**
 * Suivi commercial, étape 3 : fusion des doublons (lib/crmFusion.ts), relances en plusieurs temps
 * (lib/crmRelances.ts), page d'accueil des commerciaux et droit « fusionner » (lib/permissions.ts).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  champsEnConflit,
  choixParDefaut,
  clePaire,
  etapeApresFusion,
  pairesDoublons,
  remarquesFusionnees,
  valeursFusionnees,
} from "@/lib/crmFusion";
import { etapeDue, libelleEtapeRelance, lireSequence, schemaSequenceRelance, SEQUENCE_DEFAUT, type EtapeRelance } from "@/lib/crmRelances";
import { permissionsAvantGrille, resolveLandingUrl, ROLE_FLAGS, type RoleFlag } from "@/lib/permissions";

describe("Fusion — choix des valeurs", () => {
  const garde = { nom: "SOBEBRA", telephone: "+229 97 00 00 01", email: "", ville: "Cotonou", ifu: null };
  const absorbe = { nom: "Sobebra SA", telephone: "+229 97 00 00 02", email: "contact@sobebra.bj", ville: "Cotonou", ifu: "3201234567890" };

  it("par défaut : la fiche gardée, sauf ce qu'elle n'a pas", () => {
    const c = choixParDefaut(garde, absorbe);
    assert.equal(c.nom, "garde");
    assert.equal(c.telephone, "garde");
    assert.equal(c.email, "absorbe");
    assert.equal(c.ifu, "absorbe");
    assert.equal(c.ville, "garde");
  });

  it("seuls les champs remplis des deux côtés et différents sont à choisir", () => {
    assert.deepEqual(champsEnConflit(garde, absorbe).sort(), ["nom", "telephone"]);
  });

  it("valeurs fusionnées : les choix l'emportent, les vides deviennent null", () => {
    const v = valeursFusionnees(garde, absorbe, { telephone: "absorbe" });
    assert.equal(v.nom, "SOBEBRA");
    assert.equal(v.telephone, "+229 97 00 00 02");
    assert.equal(v.email, "contact@sobebra.bj");
    assert.equal(v.ifu, "3201234567890");
    assert.equal(v.adresse, null);
  });

  it("remarques : les deux sont gardées, sans répétition", () => {
    assert.equal(remarquesFusionnees("A", null, "X"), "A");
    assert.equal(remarquesFusionnees(null, "B", "X"), "B");
    assert.equal(remarquesFusionnees("Même", "Même", "X"), "Même");
    assert.equal(remarquesFusionnees("A", "B", "Sobebra SA"), "A\n\n— Repris de la fiche « Sobebra SA » : B");
    assert.ok(remarquesFusionnees("a".repeat(1500), "b".repeat(1500), "X")!.length <= 2000);
  });
});

describe("Fusion — étape du client", () => {
  it("la plus avancée des deux ; « Perdu » seulement si les deux le sont", () => {
    assert.equal(etapeApresFusion("PROSPECT", "CLIENT", null), "CLIENT");
    assert.equal(etapeApresFusion("PERDU", "DISCUSSION", null), "DISCUSSION");
    assert.equal(etapeApresFusion("PERDU", "PERDU", null), "PERDU");
  });

  it("jamais en dessous de ce que prouvent les proformas réunies", () => {
    assert.equal(etapeApresFusion("PROSPECT", "DISCUSSION", "FIDELE"), "FIDELE");
    assert.equal(etapeApresFusion("PERDU", "PERDU", "CLIENT"), "CLIENT");
  });
});

describe("Fusion — paires de doublons", () => {
  const clients = [
    { id: "b", nom: "Sobebra SA", ifu: "3201234567890", telephone: null, email: null },
    { id: "a", nom: "SOBEBRA", ifu: "3201234567890", telephone: "97000001", email: null },
    { id: "c", nom: "Pharmacie du Port", ifu: null, telephone: null, email: "port@pharma.bj" },
    { id: "d", nom: "Autre nom", ifu: null, telephone: null, email: "PORT@pharma.bj" },
    { id: "e", nom: "Seul au monde", ifu: null, telephone: null, email: null },
  ];

  it("une ligne par paire, dans un ordre fixe, les plus probables d'abord", () => {
    const paires = pairesDoublons(clients);
    assert.equal(paires.length, 2);
    assert.deepEqual(paires.map((p) => [p.a.id, p.b.id]).sort(), [["a", "b"], ["c", "d"]]);
    assert.ok(paires.every((p) => p.raisons.length > 0));
    assert.ok(paires[0].score >= paires[1].score);
  });

  it("les paires marquées « pas un doublon » disparaissent", () => {
    assert.equal(clePaire("b", "a"), clePaire("a", "b"));
    const paires = pairesDoublons(clients, new Set([clePaire("b", "a")]));
    assert.deepEqual(paires.map((p) => [p.a.id, p.b.id]), [["c", "d"]]);
  });
});

describe("Relances en plusieurs temps", () => {
  const seq = SEQUENCE_DEFAUT; // J+3, J+7, J+14

  it("rien avant la première étape", () => {
    assert.equal(etapeDue(2, seq, []), null);
  });

  it("chaque étape une seule fois, dans l'ordre", () => {
    assert.equal(etapeDue(3, seq, []), 0);
    assert.equal(etapeDue(5, seq, [1]), null);
    assert.equal(etapeDue(7, seq, [1]), 1);
    assert.equal(etapeDue(10, seq, [1, 2]), null);
    assert.equal(etapeDue(14, seq, [1, 2]), 2);
    assert.equal(etapeDue(40, seq, [1, 2, 3]), null);
  });

  it("après un arrêt, seulement l'étape la plus avancée (pas de rattrapage en rafale)", () => {
    assert.equal(etapeDue(15, seq, []), 2);
    assert.equal(etapeDue(9, seq, []), 1);
  });

  it("jamais une étape antérieure à une déjà créée", () => {
    assert.equal(etapeDue(8, seq, [3]), null);
  });

  it("suite lue en base : défaut si vide ou abîmée", () => {
    assert.deepEqual(lireSequence(null), SEQUENCE_DEFAUT);
    assert.deepEqual(lireSequence([{ jours: 5 }]), SEQUENCE_DEFAUT);
    const perso: EtapeRelance[] = [{ jours: 2, type: "WHATSAPP", objet: "Message de suivi", alerter: false }];
    assert.deepEqual(lireSequence(perso), perso);
  });

  it("refus : jours qui n'augmentent pas, trop d'étapes, objet trop court, suite vide", () => {
    const e = (jours: number, objet = "Relancer") => ({ jours, type: "RELANCE" as const, objet, alerter: false });
    assert.equal(schemaSequenceRelance.safeParse([e(7), e(7)]).success, false);
    assert.equal(schemaSequenceRelance.safeParse([e(7), e(3)]).success, false);
    assert.equal(schemaSequenceRelance.safeParse([1, 2, 3, 4, 5, 6, 7].map((j) => e(j))).success, false);
    assert.equal(schemaSequenceRelance.safeParse([e(3, "ok")]).success, false);
    assert.equal(schemaSequenceRelance.safeParse([]).success, false);
    assert.equal(schemaSequenceRelance.safeParse([e(3), e(10), e(30)]).success, true);
  });

  it("libellé court", () => {
    assert.equal(libelleEtapeRelance(2, 3), "Relance 2/3");
  });
});

describe("Droits et page d'accueil", () => {
  const flags = (actifs: RoleFlag[]) => Object.fromEntries(ROLE_FLAGS.map((f) => [f, actifs.includes(f)])) as Record<RoleFlag, boolean>;

  it("« Fusionner des doublons » suit la page Clients avant la grille, comme la suppression", () => {
    const avec = permissionsAvantGrille(["client"], flags([]));
    assert.equal(avec.includes("client.fusionner"), avec.includes("client.supprimer"));
    assert.ok(!permissionsAvantGrille(["proforma"], flags(["canManageUsers"])).includes("client.fusionner"));
  });

  it("un commercial (Clients sans tableau de bord général) arrive sur son tableau de bord commercial", () => {
    assert.equal(resolveLandingUrl(["proforma", "client", "produits", "budget"]), "/client/tableau-de-bord");
    assert.equal(resolveLandingUrl(["dashboard", "proforma", "client"]), "/dashboard");
    assert.equal(resolveLandingUrl(["proforma", "fournisseurs"]), "/facture");
    assert.equal(resolveLandingUrl([]), "/acces-refuse");
  });
});
