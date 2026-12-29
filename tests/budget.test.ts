/**
 * Règles du budget (lib/budgetSuivi.ts, lib/budgetTypes.ts, lib/depenses/enregistrerDepense.ts) :
 * plafond d'une ligne = montant accordé + dépassements approuvés ; consommé = dépenses non annulées ;
 * aucune dépense au-delà du reste, ni sur une ligne non accordée, ni par la personne qui a validé.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { getLigneDisponible, montantAccordeLigne, seuilsFranchis } from "@/lib/budgetSuivi";
import { totauxLignesBudget } from "@/lib/budgetTypes";
import { controlerLigneBudget, DepenseError } from "@/lib/depenses/enregistrerDepense";
import { fausseBaseLigne } from "./aides/fausseBase";

describe("Budget : montant accordé d'une ligne", () => {
  it("une ligne non accordée n'a aucun plafond", () => {
    for (const statutValidation of ["EN_ATTENTE", "A_CORRIGER", "RETIREE"]) {
      assert.equal(montantAccordeLigne({ montant: 50_000, montantAccorde: 50_000, statutValidation }), 0);
    }
  });

  it("une ligne accordée vaut le montant accordé, sinon le montant demandé", () => {
    assert.equal(montantAccordeLigne({ montant: 50_000, montantAccorde: 30_000, statutValidation: "ACCORDEE" }), 30_000);
    assert.equal(montantAccordeLigne({ montant: 50_000, montantAccorde: null, statutValidation: "ACCORDEE" }), 50_000);
  });
});

describe("Budget : disponible d'une ligne", () => {
  const ligne = { id: "l1", montant: 100_000, montantAccorde: 80_000, statutValidation: "ACCORDEE" };

  it("plafond = accordé + dépassements approuvés ; reste = plafond − consommé", async () => {
    const d = await getLigneDisponible(fausseBaseLigne({ consomme: 50_000, depassementsApprouves: 20_000 }), ligne);
    assert.deepEqual(d, { plafond: 100_000, consomme: 50_000, reserve: 0, reste: 50_000 });
  });

  it("les décaissements demandés ou à payer réduisent le reste", async () => {
    const d = await getLigneDisponible(fausseBaseLigne({ consomme: 50_000, depassementsApprouves: 20_000, reserve: 30_000 }), ligne);
    assert.deepEqual(d, { plafond: 100_000, consomme: 50_000, reserve: 30_000, reste: 20_000 });
  });

  it("sans dépense ni dépassement, tout l'accordé est disponible", async () => {
    const d = await getLigneDisponible(fausseBaseLigne({ consomme: null, depassementsApprouves: null }), ligne);
    assert.deepEqual(d, { plafond: 80_000, consomme: 0, reserve: 0, reste: 80_000 });
  });

  it("ne compte que les dépenses non annulées, les dépassements approuvés et les décaissements en cours", async () => {
    const filtres: unknown[] = [];
    const tx = {
      budgetDepense: { aggregate: async (q: { where: unknown }) => (filtres.push(q.where), { _sum: { montant: 0 } }) },
      budgetDepassement: { aggregate: async (q: { where: unknown }) => (filtres.push(q.where), { _sum: { montant: 0 } }) },
      decaissementBudget: { aggregate: async (q: { where: unknown }) => (filtres.push(q.where), { _sum: { montant: 0 } }) },
    } as unknown as Prisma.TransactionClient;
    await getLigneDisponible(tx, ligne);
    assert.deepEqual(filtres, [
      { ligneId: "l1", annuleeAt: null },
      { ligneId: "l1", statut: "APPROUVE" },
      { ligneId: "l1", statut: { in: ["DEMANDEE", "A_PAYER"] } },
    ]);
  });
});

describe("Budget : alertes de consommation", () => {
  it("signale 80 % puis 100 %, une seule fois chacun", () => {
    assert.deepEqual(seuilsFranchis(70_000, 85_000, 100_000), [80]);
    assert.deepEqual(seuilsFranchis(85_000, 90_000, 100_000), []);
    assert.deepEqual(seuilsFranchis(90_000, 100_000, 100_000), [100]);
    assert.deepEqual(seuilsFranchis(10_000, 100_000, 100_000), [100]);
  });

  it("rien sans plafond", () => {
    assert.deepEqual(seuilsFranchis(0, 1000, 0), []);
  });
});

describe("Budget : totaux de la fiche", () => {
  it("les lignes retirées ne comptent pas, et le reste n'est pas partagé entre lignes", () => {
    const t = totauxLignesBudget([
      { statutValidation: "ACCORDEE", demandeLigne: 100, prevu: 100, depassementApprouve: 0, plafond: 100, consomme: 120, reste: -20 },
      { statutValidation: "ACCORDEE", demandeLigne: 50, prevu: 50, depassementApprouve: 10, plafond: 60, consomme: 0, reste: 60 },
      { statutValidation: "RETIREE", demandeLigne: 999, prevu: 999, depassementApprouve: 0, plafond: 999, consomme: 0, reste: 999 },
    ]);
    assert.equal(t.nbLignes, 2);
    assert.equal(t.nbAccordees, 2);
    assert.equal(t.plafond, 160);
    assert.equal(t.consomme, 120);
    assert.equal(t.reste, 40);
  });
});

// ─── Contrôle d'une dépense sur une ligne (controlerLigneBudget) ─────────────────────────────────

const VALIDE_LE = new Date("2026-12-01T09:00:00Z");

interface Scenario {
  statutBudget?: string;
  statutLigne?: string;
  accorde?: number;
  consomme?: number;
  depassements?: number;
  /** Décaissements demandés ou à payer sur la ligne. */
  reserve?: number;
  validePar?: string;
  ligneDecidePar?: string | null;
}

function fausseBaseBudget(s: Scenario = {}) {
  const ligne = {
    id: "ligne-1",
    designation: "Impression bâches",
    demandeBudgetId: "budget-1",
    montant: s.accorde ?? 100_000,
    montantAccorde: s.accorde ?? 100_000,
    statutValidation: s.statutLigne ?? "ACCORDEE",
    decideParEmail: s.ligneDecidePar ?? "dg@exemple.bj",
    demandeBudget: {
      id: "budget-1",
      numero: "BUD-2026-001",
      type: "CAMPAGNE",
      statut: s.statutBudget ?? "VALIDEE",
      validatedAt: VALIDE_LE,
      validatedByEmail: s.validePar ?? "dg@exemple.bj",
      proformas: [],
    },
  };
  const verrous: unknown[] = [];
  const tx = {
    demandeBudgetLigne: {
      findUnique: async () => ligne,
      count: async () => 0, // plus aucune ligne à décider
      findMany: async () => [], // aucune ligne ajoutée après coup
    },
    entrepriseConfig: { findUnique: async () => null },
    demandeBudgetAttachment: { count: async () => 1, findFirst: async () => null },
    $queryRaw: async (...args: unknown[]) => (verrous.push(args), []),
    budgetDepense: { aggregate: async () => ({ _sum: { montant: s.consomme ?? 0 } }) },
    budgetDepassement: { aggregate: async () => ({ _sum: { montant: s.depassements ?? 0 } }) },
    decaissementBudget: { aggregate: async () => ({ _sum: { montant: s.reserve ?? 0 } }) },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, verrous };
}

const depense = (montant: number, extra: Partial<{ auteurEmail: string; dateDepense: Date; demandeBudgetId: string }> = {}) => ({
  ligneBudgetId: "ligne-1",
  auteurEmail: "comptable@exemple.bj",
  montant,
  dateDepense: new Date("2026-12-10T10:00:00Z"),
  ...extra,
});

const refus = (motif: RegExp) => (err: unknown) => {
  assert.ok(err instanceof DepenseError, `DepenseError attendue, reçu : ${String(err)}`);
  assert.match((err as Error).message, motif);
  return true;
};

describe("Budget : contrôle d'une dépense sur une ligne", () => {
  it("accepte une dépense dans le reste, et verrouille la ligne", async () => {
    const b = fausseBaseBudget({ accorde: 100_000, consomme: 60_000 });
    const r = await controlerLigneBudget(b.tx, depense(40_000));
    assert.equal(r.avant.reste, 40_000);
    assert.equal(b.verrous.length, 1);
  });

  it("refuse une dépense au-delà du reste de la ligne", async () => {
    const b = fausseBaseBudget({ accorde: 100_000, consomme: 60_000 });
    await assert.rejects(controlerLigneBudget(b.tx, depense(40_001)), refus(/atteint : il reste 40\s000 FCFA/));
  });

  it("refuse une dépense qui prendrait un montant réservé par un décaissement en cours", async () => {
    const b = fausseBaseBudget({ accorde: 100_000, consomme: 60_000, reserve: 30_000 });
    await assert.rejects(controlerLigneBudget(b.tx, depense(10_001)), refus(/il reste 10\s000 FCFA \(30\s000 FCFA sont réservés/));
    const r = await controlerLigneBudget(b.tx, depense(10_000));
    assert.equal(r.avant.reste, 10_000);
  });

  it("un dépassement approuvé élargit le plafond", async () => {
    const b = fausseBaseBudget({ accorde: 100_000, consomme: 100_000, depassements: 25_000 });
    const r = await controlerLigneBudget(b.tx, depense(25_000));
    assert.equal(r.avant.plafond, 125_000);
  });

  it("tolère un écart d'arrondi d'un demi-centime, pas plus", async () => {
    const b = fausseBaseBudget({ accorde: 100_000, consomme: 0 });
    await controlerLigneBudget(b.tx, depense(100_000.004));
    await assert.rejects(controlerLigneBudget(b.tx, depense(100_000.01)), refus(/atteint/));
  });

  it("refuse une ligne non accordée ou retirée", async () => {
    await assert.rejects(controlerLigneBudget(fausseBaseBudget({ statutLigne: "EN_ATTENTE" }).tx, depense(1000)), refus(/pas encore accordée/));
    await assert.rejects(controlerLigneBudget(fausseBaseBudget({ statutLigne: "RETIREE" }).tx, depense(1000)), refus(/retirée/));
  });

  it("refuse un budget qui n'est pas ouvert aux dépenses", async () => {
    for (const statutBudget of ["EN_PREPARATION", "SOUMISE", "REJETEE", "PAYEE"]) {
      await assert.rejects(controlerLigneBudget(fausseBaseBudget({ statutBudget }).tx, depense(1000)), refus(/pas ouvert aux dépenses/));
    }
  });

  it("séparation des tâches : la personne qui a validé le budget ne paie pas (majuscules ignorées)", async () => {
    const b = fausseBaseBudget({ validePar: "Comptable@Exemple.bj" });
    await assert.rejects(controlerLigneBudget(b.tx, depense(1000)), refus(/séparation des tâches/));
  });

  it("séparation des tâches : la personne qui a accordé la ligne ne paie pas", async () => {
    const b = fausseBaseBudget({ ligneDecidePar: "comptable@exemple.bj" });
    await assert.rejects(controlerLigneBudget(b.tx, depense(1000)), refus(/accordé cette ligne/));
  });

  it("refuse une date dans le futur ou avant la validation du budget", async () => {
    const b = fausseBaseBudget();
    const dansTroisJours = new Date(Date.now() + 3 * 24 * 3600 * 1000);
    await assert.rejects(controlerLigneBudget(b.tx, depense(1000, { dateDepense: dansTroisJours })), refus(/futur/));
    await assert.rejects(controlerLigneBudget(b.tx, depense(1000, { dateDepense: new Date("2026-11-28T10:00:00Z") })), refus(/antérieure à la validation/));
  });

  it("refuse une ligne d'un autre budget", async () => {
    const b = fausseBaseBudget();
    await assert.rejects(controlerLigneBudget(b.tx, depense(1000, { demandeBudgetId: "autre-budget" })), refus(/n'appartient pas à ce budget/));
  });
});
