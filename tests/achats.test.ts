/**
 * Règles d'achat : montants d'un bon de commande (lib/commandeFournisseurCalc.ts), statut et retard
 * des factures prestataires (lib/factureStatut.ts, lib/retardPaiement.ts), paiements reçus de
 * CampTrack (lib/depenses/paiementCampTrack.ts).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { computeLigne, computeTotaux } from "@/lib/commandeFournisseurCalc";
import { TAUX_AIB, TAUX_TVA } from "@/lib/taxes";
import { DROIT_ANNULER_FACTURE, DROIT_PAYEE_HORS_PLATEFORME, DROIT_STATUT_LIBRE, transitionsFacture } from "@/lib/factureStatut";
import { DELAIS_PAIEMENT_DEFAUT, etatEcheance, syntheseRetards } from "@/lib/retardPaiement";
import {
  categorieCampTrack,
  categorieCampTrackSchema,
  ConflitPaiementCampTrack,
  paiementCampTrackExistant,
  RefusPaiementCampTrack,
} from "@/lib/depenses/paiementCampTrack";

describe("Bon de commande : montants", () => {
  it("taux de taxes : TVA 18 %, AIB 3 %", () => {
    assert.equal(TAUX_TVA, 0.18);
    assert.equal(TAUX_AIB, 0.03);
  });

  it("ligne à l'unité, ligne au m² (dimensions en cm)", () => {
    assert.deepEqual(computeLigne({ produitFournisseurId: "p", quantite: 3, prixUnitaire: 2_500 }), { surface: null, prixTotal: 7_500 });
    // 300 cm × 200 cm = 6 m², 2 bâches à 4 000 le m² = 48 000.
    assert.deepEqual(computeLigne({ produitFournisseurId: "p", quantite: 2, largeur: 300, hauteur: 200, prixUnitaire: 4_000 }), { surface: 6, prixTotal: 48_000 });
  });

  it("TVA ajoutée au HT, AIB retenu sur le HT", () => {
    assert.deepEqual(computeTotaux(100_000, true, true), { tva: 18_000, totalTTC: 118_000, montantAib: 3_000, montantNet: 115_000 });
    assert.deepEqual(computeTotaux(100_000, false, false), { tva: 0, totalTTC: 100_000, montantAib: 0, montantNet: 100_000 });
  });
});

describe("Facture prestataire : changement de statut à la main", () => {
  const tous = () => true;
  const seulement = (...droits: string[]) => (cle: string) => droits.includes(cle);
  const possibles = (f: Parameters<typeof transitionsFacture>[0], peut: (c: string) => boolean) =>
    transitionsFacture(f, peut).filter((t) => t.possible).map((t) => t.statut);

  it("une facture liée à un bon ou à une ligne de budget n'est payée que par son paiement", () => {
    assert.deepEqual(possibles({ status: "EN_ATTENTE", commandeId: "bon-1" }, tous), ["ANNULEE"]);
    assert.deepEqual(possibles({ status: "EN_ATTENTE", ligneBudgetId: "l-1" }, tous), ["ANNULEE"]);
  });

  it("chaque changement demande son droit", () => {
    assert.deepEqual(possibles({ status: "EN_ATTENTE" }, seulement(DROIT_PAYEE_HORS_PLATEFORME)), ["PAYEE"]);
    assert.deepEqual(possibles({ status: "EN_ATTENTE" }, seulement(DROIT_ANNULER_FACTURE)), ["ANNULEE"]);
    assert.deepEqual(possibles({ status: "PAYEE" }, seulement(DROIT_PAYEE_HORS_PLATEFORME, DROIT_ANNULER_FACTURE)), []);
    assert.deepEqual(possibles({ status: "PAYEE" }, seulement(DROIT_STATUT_LIBRE)), ["EN_ATTENTE", "ANNULEE"]);
    assert.deepEqual(possibles({ status: "EN_ATTENTE" }, () => false), []);
  });
});

describe("Facture prestataire : délai de paiement", () => {
  const facture = (date: string, status = "EN_ATTENTE") => ({ date, status, montant: 10_000 });
  const le = (iso: string) => new Date(iso);

  it("délai selon le type : fournisseur 30 j, interne 7 j, externe 3 j", () => {
    const f = facture("2026-12-01T00:00:00Z");
    assert.equal(etatEcheance(f, "Fournisseur", DELAIS_PAIEMENT_DEFAUT, le("2026-12-31T12:00:00Z"))!.enRetard, false);
    assert.equal(etatEcheance(f, "Fournisseur", DELAIS_PAIEMENT_DEFAUT, le("2027-01-01T12:00:00Z"))!.joursRetard, 1);
    assert.equal(etatEcheance(f, "Prestataire interne", DELAIS_PAIEMENT_DEFAUT, le("2026-12-09T12:00:00Z"))!.joursRetard, 1);
    assert.equal(etatEcheance(f, "Prestataire externe", DELAIS_PAIEMENT_DEFAUT, le("2026-12-05T12:00:00Z"))!.joursRetard, 1);
  });

  it("une facture payée ou annulée n'est jamais en retard", () => {
    assert.equal(etatEcheance(facture("2020-01-01T00:00:00Z", "PAYEE"), "Fournisseur", DELAIS_PAIEMENT_DEFAUT), null);
    assert.equal(etatEcheance(facture("2020-01-01T00:00:00Z", "ANNULEE"), "Fournisseur", DELAIS_PAIEMENT_DEFAUT), null);
  });

  it("synthèse des retards d'un prestataire", () => {
    const s = syntheseRetards(
      [facture("2026-11-01T00:00:00Z"), facture("2026-11-20T00:00:00Z"), facture("2026-12-20T00:00:00Z"), facture("2026-10-01T00:00:00Z", "PAYEE")],
      "Prestataire externe",
      DELAIS_PAIEMENT_DEFAUT,
      le("2026-12-21T12:00:00Z")
    );
    assert.deepEqual(s, { nombre: 2, montant: 20_000, joursMax: 47 });
  });
});

describe("CampTrack : catégorie des paiements", () => {
  it("« Prestations / sous-traitance » (code PRESTATION) quand la catégorie manque ou est inconnue", () => {
    assert.equal(categorieCampTrack(categorieCampTrackSchema.parse(undefined)), "PRESTATION");
    assert.equal(categorieCampTrack(categorieCampTrackSchema.parse("PAS_UNE_CATEGORIE")), "PRESTATION");
    assert.equal(categorieCampTrack(null), "PRESTATION");
  });

  it("une catégorie connue envoyée est gardée", () => {
    assert.equal(categorieCampTrack(categorieCampTrackSchema.parse("TRANSPORT")), "TRANSPORT");
    assert.equal(categorieCampTrack(categorieCampTrackSchema.parse("PRESTATION")), "PRESTATION");
  });
});

describe("CampTrack : protection contre le double paiement", () => {
  const enregistre = (extra: Record<string, unknown> = {}) => ({
    reference: "CT-1",
    montant: 15_000,
    cashRegisterId: 2,
    proformaId: "pf-1",
    ligneBudgetId: null,
    refus: null,
    cashJournalEntry: { id: 77, montant: 15_000, paiement: null, budgetDepense: null },
    ...extra,
  });
  const base = (p: unknown) => ({ paiementCampTrack: { findUnique: async () => p } }) as unknown as Prisma.TransactionClient;
  const memes = { montant: 15_000, cashRegisterId: 2, proformaId: "pf-1" };

  it("référence inconnue : rien de trouvé, le paiement peut se faire", async () => {
    assert.equal(await paiementCampTrackExistant(base(null), "CT-1", memes), null);
  });

  it("même référence, mêmes données : « déjà payé », la même écriture est renvoyée", async () => {
    const r = await paiementCampTrackExistant(base(enregistre()), "CT-1", memes);
    assert.equal(r?.cashJournalEntry.id, 77);
  });

  it("même référence, autre montant ou autre caisse : refus, rien n'est payé deux fois", async () => {
    for (const d of [{ ...memes, montant: 15_001 }, { ...memes, cashRegisterId: 3 }, { ...memes, proformaId: "pf-2" }, null]) {
      await assert.rejects(paiementCampTrackExistant(base(enregistre()), "CT-1", d), (e: unknown) => {
        assert.ok(e instanceof ConflitPaiementCampTrack);
        assert.equal(e.code, "DONNEES_DIFFERENTES");
        return true;
      });
    }
  });

  it("référence déjà refusée : le refus est définitif", async () => {
    await assert.rejects(paiementCampTrackExistant(base(enregistre({ cashJournalEntry: null, refus: "Solde insuffisant" })), "CT-1", memes), RefusPaiementCampTrack);
  });

  it("paiement annulé depuis : pas de « déjà payé »", async () => {
    const annule = enregistre({ cashJournalEntry: { id: 77, paiement: null, budgetDepense: { id: "d1", annuleeAt: new Date() } } });
    await assert.rejects(paiementCampTrackExistant(base(annule), "CT-1", memes), (e: unknown) => {
      assert.ok(e instanceof ConflitPaiementCampTrack);
      assert.equal(e.code, "PAIEMENT_ANNULE");
      return true;
    });
  });
});
