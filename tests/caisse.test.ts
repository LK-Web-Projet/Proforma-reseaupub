/**
 * Règles de la caisse (lib/cashJournal.ts, lib/cloturePeriode.ts) : solde jamais négatif, période
 * clôturée intouchable, solde arrondi au centime, catégorie seulement sur une sortie.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CategorieDepense, OperationType } from "@prisma/client";
import { CaisseError, recordCashMovement, transfererEntreCaisses } from "@/lib/cashJournal";
import { jourBenin, refusPeriodeClose } from "@/lib/cloturePeriode";
import { fausseBaseCaisse } from "./aides/fausseBase";

const jour = (iso: string) => new Date(iso);
const mouvement = (type: "RECETTE" | "DEPENSE", montant: number, extra: Record<string, unknown> = {}) => ({
  cashRegisterId: 1,
  type: type === "RECETTE" ? OperationType.RECETTE : OperationType.DEPENSE,
  montant,
  libelle: "Essai",
  date_operation: jour("2026-12-15T10:00:00Z"),
  ...extra,
});

describe("Caisse : solde", () => {
  it("une entrée augmente le solde de la caisse et de l'écriture", async () => {
    const b = fausseBaseCaisse({ caisse: { id: 1, name: "Caisse", balance: 100_000 } });
    const e = await recordCashMovement(b.tx, mouvement("RECETTE", 25_000));
    assert.equal(e.solde, 125_000);
    assert.deepEqual(b.majCaisse, [{ id: 1, balance: 125_000 }]);
  });

  it("une sortie couverte diminue le solde", async () => {
    const b = fausseBaseCaisse({ caisse: { id: 1, name: "Caisse", balance: 100_000 } });
    const e = await recordCashMovement(b.tx, mouvement("DEPENSE", 40_000));
    assert.equal(e.solde, 60_000);
    assert.deepEqual(b.majCaisse, [{ id: 1, balance: 60_000 }]);
  });

  it("une sortie égale au solde est acceptée (solde à zéro)", async () => {
    const b = fausseBaseCaisse({ caisse: { id: 1, name: "Caisse", balance: 50_000 } });
    const e = await recordCashMovement(b.tx, mouvement("DEPENSE", 50_000));
    assert.equal(e.solde, 0);
  });

  it("une sortie plus grande que le solde est refusée, et rien n'est écrit", async () => {
    const b = fausseBaseCaisse({ caisse: { id: 1, name: "Caisse", balance: 50_000 } });
    await assert.rejects(recordCashMovement(b.tx, mouvement("DEPENSE", 50_001)), (err: unknown) => {
      assert.ok(err instanceof CaisseError);
      assert.match((err as Error).message, /Solde insuffisant/);
      return true;
    });
    assert.equal(b.ecritures.length, 0);
    assert.equal(b.majCaisse.length, 0);
  });

  it("refuse un montant nul, négatif ou invalide", async () => {
    for (const montant of [0, -10, Number.NaN]) {
      const b = fausseBaseCaisse({});
      await assert.rejects(recordCashMovement(b.tx, mouvement("RECETTE", montant)), CaisseError);
      assert.equal(b.ecritures.length, 0);
    }
  });

  it("refuse une date invalide", async () => {
    const b = fausseBaseCaisse({});
    await assert.rejects(recordCashMovement(b.tx, mouvement("RECETTE", 1000, { date_operation: new Date("pas une date") })), CaisseError);
  });

  it("refuse une caisse introuvable", async () => {
    const b = fausseBaseCaisse({ caisse: null });
    await assert.rejects(recordCashMovement(b.tx, mouvement("RECETTE", 1000)), /Caisse introuvable/);
  });

  it("arrondit le solde au centime (pas de résidu de calcul)", async () => {
    const b = fausseBaseCaisse({ caisse: { id: 1, name: "Caisse", balance: 100_000 } });
    await recordCashMovement(b.tx, mouvement("RECETTE", 0.1));
    const e = await recordCashMovement(b.tx, mouvement("RECETTE", 0.2));
    assert.equal(e.solde, 100_000.3);
  });
});

describe("Caisse : catégorie et apport", () => {
  it("garde la catégorie d'une sortie", async () => {
    const b = fausseBaseCaisse({});
    const e = await recordCashMovement(b.tx, mouvement("DEPENSE", 1000, { categorie: CategorieDepense.PRESTATION }));
    assert.equal(e.categorie, "PRESTATION");
  });

  it("une entrée n'a jamais de catégorie", async () => {
    const b = fausseBaseCaisse({});
    const e = await recordCashMovement(b.tx, mouvement("RECETTE", 1000, { categorie: CategorieDepense.PRESTATION }));
    assert.equal(e.categorie, null);
  });

  it("« apport de caisse » seulement sur une entrée", async () => {
    const b = fausseBaseCaisse({});
    const sortie = await recordCashMovement(b.tx, mouvement("DEPENSE", 1000, { isApportDeCaisse: true }));
    const entree = await recordCashMovement(b.tx, mouvement("RECETTE", 1000, { isApportDeCaisse: true }));
    assert.equal(sortie.isApportDeCaisse, false);
    assert.equal(entree.isApportDeCaisse, true);
  });
});

describe("Caisse : période clôturée", () => {
  // Clôture enregistrée à minuit UTC du jour clôturé (ici le 30/11/2026).
  const cloture = jour("2026-11-30T00:00:00Z");

  it("refuse une opération datée du jour de clôture ou d'avant", async () => {
    for (const date of ["2026-11-30T10:00:00Z", "2026-11-02T08:00:00Z"]) {
      const b = fausseBaseCaisse({ dateVerrouillage: cloture });
      await assert.rejects(recordCashMovement(b.tx, mouvement("RECETTE", 1000, { date_operation: jour(date) })), /Période clôturée/);
      assert.equal(b.ecritures.length, 0);
    }
  });

  it("accepte une opération du lendemain", async () => {
    const b = fausseBaseCaisse({ dateVerrouillage: cloture });
    await recordCashMovement(b.tx, mouvement("RECETTE", 1000, { date_operation: jour("2026-12-01T09:00:00Z") }));
    assert.equal(b.ecritures.length, 1);
  });

  it("compte le jour à l'heure du Bénin (UTC+1)", () => {
    // 22 h 30 UTC = 23 h 30 au Bénin, encore le 30 : refusé. 23 h 30 UTC = 0 h 30 le 1er : accepté.
    assert.equal(jourBenin(jour("2026-11-30T22:30:00Z")), "2026-11-30");
    assert.equal(jourBenin(jour("2026-11-30T23:30:00Z")), "2026-12-01");
    assert.notEqual(refusPeriodeClose(jour("2026-11-30T22:30:00Z"), cloture), null);
    assert.equal(refusPeriodeClose(jour("2026-11-30T23:30:00Z"), cloture), null);
  });

  it("sans clôture, toute date est acceptée", () => {
    assert.equal(refusPeriodeClose(jour("2020-01-01T00:00:00Z"), null), null);
  });
});

describe("Caisse : transfert", () => {
  it("refuse un transfert vers la même caisse", async () => {
    const b = fausseBaseCaisse({});
    await assert.rejects(
      transfererEntreCaisses(b.tx, { sourceId: 1, destinationId: 1, montant: 1000, libelle: "x", date_operation: jour("2026-12-15T10:00:00Z") }),
      /caisse d'arrivée différente/
    );
    assert.equal(b.ecritures.length, 0);
  });
});
