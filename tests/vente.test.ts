/**
 * Règles de vente : encaissement (lib/encaissement.ts), échéancier (lib/echeancier.ts), remise
 * encadrée (lib/remiseProforma.ts), verrou et validité de la proforma (lib/proformaVerrou.ts,
 * lib/validiteProforma.ts), conversion en FCFA (lib/devises.ts).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { erreurNatureEncaissement } from "@/lib/encaissement";
import { acompteDe, calculerEcheancier, echeancierParDefaut, refusEcheancier, type Echeance } from "@/lib/echeancier";
import { calculerRemise, deciderRemise, montantRemise, REGLES_REMISE_DEFAUT } from "@/lib/remiseProforma";
import { verrouProforma } from "@/lib/proformaVerrou";
import { estExpiree, lireJour } from "@/lib/validiteProforma";
import { paiementEnFcfa } from "@/lib/devises";

describe("Encaissement", () => {
  it("refuse un montant au-delà du reste à payer (tolérance 1 FCFA)", () => {
    assert.equal(erreurNatureEncaissement("ACOMPTE", 50_001, 50_000, false), null);
    assert.match(erreurNatureEncaissement("ACOMPTE", 50_002, 50_000, false)!, /dépasse le reste/);
  });

  it("refuse un montant nul ou négatif, et une nature inconnue", () => {
    assert.match(erreurNatureEncaissement("ACOMPTE", 0, 50_000, false)!, /supérieur à 0/);
    assert.match(erreurNatureEncaissement("ACOMPTE", -5, 50_000, false)!, /supérieur à 0/);
    assert.match(erreurNatureEncaissement("CADEAU", 100, 50_000, false)!, /nature/);
    assert.match(erreurNatureEncaissement(null, 100, 50_000, false)!, /nature/);
  });

  it("« Paiement total » et « Solde » doivent régler tout le reste", () => {
    assert.equal(erreurNatureEncaissement("SOLDE", 50_000, 50_000, true), null);
    assert.match(erreurNatureEncaissement("SOLDE", 40_000, 50_000, true)!, /règle tout le reste/);
    assert.match(erreurNatureEncaissement("PAIEMENT_TOTAL", 40_000, 50_000, false)!, /règle tout le reste/);
  });

  it("« Paiement total » impossible après un premier encaissement", () => {
    assert.match(erreurNatureEncaissement("PAIEMENT_TOTAL", 50_000, 50_000, true)!, /choisissez « Solde »/);
  });
});

const tranche = (pourcentage: number, type: Echeance["type"] = "COMMANDE", extra: Partial<Echeance> = {}): Echeance => ({
  libelle: "Tranche",
  pourcentage,
  type,
  jours: 0,
  dateFixe: null,
  ...extra,
});

describe("Échéancier", () => {
  it("le total des tranches doit faire 100 %", () => {
    assert.equal(refusEcheancier([tranche(50), tranche(50, "FIN_PRESTATION")]), null);
    assert.match(refusEcheancier([tranche(50), tranche(40, "FIN_PRESTATION")])!, /100 %/);
    assert.match(refusEcheancier([])!, /au moins une tranche/);
  });

  it("refuse une tranche sans nom, hors bornes ou à date fixe sans date", () => {
    assert.match(refusEcheancier([tranche(100, "COMMANDE", { libelle: "" })])!, /nom/);
    assert.match(refusEcheancier([tranche(100, "JOURS_APRES_VALIDATION", { jours: 400 })])!, /jours/);
    assert.match(refusEcheancier([tranche(100, "DATE_FIXE")])!, /date/);
    assert.match(refusEcheancier(Array.from({ length: 7 }, () => tranche(100 / 7)))!, /6 tranches/);
  });

  it("échéancier par défaut tiré de l'ancien pourcentage d'acompte", () => {
    assert.deepEqual(echeancierParDefaut(60).map((t) => [t.pourcentage, t.type]), [[60, "COMMANDE"], [40, "FIN_PRESTATION"]]);
    assert.equal(echeancierParDefaut(100).length, 1);
    assert.equal(echeancierParDefaut(0)[0].type, "FIN_PRESTATION");
    assert.equal(acompteDe(echeancierParDefaut(60)), 60);
  });

  it("les encaissements remplissent les tranches dans l'ordre ; la dernière absorbe les arrondis", () => {
    const e = [
      tranche(33.33),
      tranche(33.33, "JOURS_APRES_VALIDATION", { jours: 60 }),
      tranche(33.34, "JOURS_APRES_VALIDATION", { jours: 90 }),
    ];
    const t = calculerEcheancier(
      e,
      { totalTTC: 100_001, resteAPayer: 60_000, statut: "Valider", dateValidation: "2026-12-01T00:00:00Z" },
      new Date("2026-12-10T10:00:00Z")
    );
    assert.equal(t.reduce((s, x) => s + x.montant, 0), 100_001);
    assert.equal(t[0].statut, "PAYEE");
    assert.equal(t[1].statut, "PARTIELLE");
    assert.equal(t[1].paye, 40_001 - t[0].montant);
    assert.equal(t[2].paye, 0);
  });

  it("une tranche échue non payée d'une proforma validée est en retard", () => {
    const e = [tranche(50, "JOURS_APRES_VALIDATION", { jours: 10 }), tranche(50, "FIN_PRESTATION")];
    const t = calculerEcheancier(
      e,
      { totalTTC: 200_000, resteAPayer: 200_000, statut: "Valider", dateValidation: "2026-12-01T10:00:00Z" },
      new Date("2026-12-15T10:00:00Z")
    );
    assert.equal(t[0].statut, "EN_RETARD");
    assert.equal(t[0].joursRetard, 4);
    assert.equal(t[1].statut, "A_PRECISER"); // fin de prestation pas encore saisie
  });

  it("une proforma soldée a toutes ses tranches payées", () => {
    const t = calculerEcheancier([tranche(50), tranche(50, "FIN_PRESTATION")], { totalTTC: 100_000, resteAPayer: 30_000, statut: "Solde" });
    assert.ok(t.every((x) => x.statut === "PAYEE" && x.reste === 0));
  });
});

describe("Remise encadrée", () => {
  it("la remise ne dépasse jamais le total HT", () => {
    assert.equal(montantRemise(100_000, true, "POURCENTAGE", 150), 100_000);
    assert.equal(montantRemise(100_000, true, "MONTANT", 250_000), 100_000);
    assert.equal(montantRemise(100_000, true, "MONTANT", -500), 0);
    assert.equal(montantRemise(100_000, false, "POURCENTAGE", 20), 0);
  });

  it("les prix baissés sous le catalogue comptent dans le taux (FCFA seulement)", () => {
    const lignes = [{ quantite: 2, prixUnitaire: 9_000, prixCatalogue: 10_000 }];
    const remise = { active: true, type: "POURCENTAGE", valeur: 10 };
    const c = calculerRemise(lignes, remise, { compterBaissePrix: true });
    // Base 20 000 au catalogue ; baisse 2 000 ; remise 10 % de 18 000 = 1 800 → 3 800 / 20 000 = 19 %.
    assert.deepEqual(c, { taux: 19, remise: 1_800, baissePrix: 2_000, base: 20_000 });
    assert.equal(calculerRemise(lignes, remise, { compterBaissePrix: true }, "EUR").baissePrix, 0);
    assert.equal(calculerRemise(lignes, remise, { compterBaissePrix: false }).taux, 10);
  });

  it("seuil d'accord et plafond", () => {
    assert.equal(deciderRemise(10, REGLES_REMISE_DEFAUT, false), "LIBRE");
    assert.equal(deciderRemise(10.5, REGLES_REMISE_DEFAUT, false), "ACCORD");
    assert.equal(deciderRemise(30, REGLES_REMISE_DEFAUT, false), "ACCORD");
    assert.equal(deciderRemise(30.5, REGLES_REMISE_DEFAUT, false), "PLAFOND");
    assert.equal(deciderRemise(80, REGLES_REMISE_DEFAUT, true), "HORS_LIMITE");
    assert.equal(deciderRemise(80, { ...REGLES_REMISE_DEFAUT, plafond: null }, false), "ACCORD");
  });
});

describe("Proforma : verrou et validité", () => {
  it("contenu bloqué dès un paiement, une facture normalisée ou un bon de commande du client", () => {
    assert.match(verrouProforma({ statut: "Valider", aRecette: true })!, /paiement/);
    assert.match(verrouProforma({ statut: "Payer" })!, /paiement/);
    assert.match(verrouProforma({ statut: "Solde" })!, /paiement/);
    assert.match(verrouProforma({ statut: "Valider", documents: [{ type: "FACTURE_NORMALISEE" }] })!, /facture normalisée/);
    assert.match(verrouProforma({ statut: "Valider", documents: [{ type: "BON_COMMANDE" }] })!, /bon de commande/);
    assert.match(verrouProforma({ statut: "Archiver" })!, /annulée ou archivée/);
  });

  it("modifiable sinon", () => {
    assert.equal(verrouProforma({ statut: "Brouillon" }), null);
    assert.equal(verrouProforma({ statut: "Valider", documents: [{ type: "AUTRE" }] }), null);
  });

  it("l'offre est valable jusqu'au jour indiqué inclus", () => {
    const validite = lireJour("2026-12-20")!;
    assert.equal(estExpiree(validite, new Date("2026-12-20T20:00:00Z")), false);
    assert.equal(estExpiree(validite, new Date("2026-12-21T08:00:00Z")), true);
  });

  it("refuse une date impossible", () => {
    assert.equal(lireJour("2026-02-30"), null);
    assert.equal(lireJour("20/12/2026"), null);
  });
});

describe("Conversion en FCFA", () => {
  it("un encaissement en devise compte pour le montant FCFA réellement reçu", () => {
    assert.equal(paiementEnFcfa({ type: "RECETTE", montant: 100, montantFcfa: 65_000 }, "EUR"), 65_000);
    assert.equal(Math.round(paiementEnFcfa({ type: "RECETTE", montant: 100 }, "EUR")), 65_596);
  });

  it("une dépense est toujours en FCFA", () => {
    assert.equal(paiementEnFcfa({ type: "DEPENSE", montant: 5_000 }, "EUR"), 5_000);
  });
});
