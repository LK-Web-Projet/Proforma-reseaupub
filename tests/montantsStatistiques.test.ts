/**
 * Droit « Voir les montants des statistiques » (lib/permissions.ts) : sans lui, les statistiques
 * n'affichent que des nombres. Vérifie la clé, sa reprise pour les rôles existants, et que les
 * routes de statistiques et de rapports la consultent.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  DROIT_MONTANTS_STATS,
  PERMISSION_KEYS,
  aLeDroit,
  pageDeCle,
  permissionsAvantGrille,
  permissionsCoherentes,
  type RoleFlag,
} from "@/lib/permissions";

const SANS_CASES = { canManageUsers: false, canValidateBudgetMensuel: false, canValidateBudget: false, canPayBudget: false, canSaisirCaisse: false, canSaisirPetiteDepense: false } as Record<RoleFlag, boolean>;
const lire = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

describe("Montants des statistiques", () => {
  it("clé de la grille, valable sans page particulière", () => {
    assert.equal(DROIT_MONTANTS_STATS, "statistiques.montants");
    assert.ok(PERMISSION_KEYS.includes(DROIT_MONTANTS_STATS));
    assert.equal(pageDeCle(DROIT_MONTANTS_STATS), null);
    // Une page retirée ne retire pas ce droit (il vaut pour toutes les pages).
    assert.deepEqual(permissionsCoherentes([DROIT_MONTANTS_STATS], []), [DROIT_MONTANTS_STATS]);
  });

  it("coché : montants ; décoché : nombres seulement", () => {
    assert.equal(aLeDroit({ pages: ["proforma"], permissions: [DROIT_MONTANTS_STATS], flags: SANS_CASES }, DROIT_MONTANTS_STATS), true);
    assert.equal(aLeDroit({ pages: ["proforma"], permissions: ["proforma.creer"], flags: SANS_CASES }, DROIT_MONTANTS_STATS), false);
  });

  it("rôles existants : le droit est donné (reprise et repli identiques), rien ne change avant de décocher", () => {
    assert.ok(permissionsAvantGrille([], SANS_CASES).includes(DROIT_MONTANTS_STATS));
    const sql = lire("prisma/migrations/20261226100000_droit_montants_statistiques/migration.sql");
    assert.match(sql, /'statistiques\.montants'/);
    assert.match(sql, /FROM "Role"/);
  });

  it("les routes de statistiques masquent les montants, les rapports d'argent les refusent", () => {
    for (const f of [
      "app/api/statistiques/route.ts",
      "app/api/dashboard/route.ts",
      "app/api/produits/statistiques/route.ts",
      "app/api/crm/tableau-de-bord/route.ts",
      "app/api/crm/rapports/route.ts",
      "app/api/crm/pipeline/route.ts",
      "app/api/gestionnaires/[id]/route.ts",
    ]) {
      assert.match(lire(f), /DROIT_MONTANTS_STATS/, f);
    }
    for (const r of ["comptes-tiers", "encaissements-attendus", "depenses-categorie", "depenses-departement", "suivi-budgetaire", "tresorerie-hebdomadaire"]) {
      assert.match(lire(`app/api/rapports/${r}/route.ts`), /refusSansMontants\(\)/, r);
    }
  });
});
