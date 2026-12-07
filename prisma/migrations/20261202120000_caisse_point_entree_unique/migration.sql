-- Journal de caisse, point d'entrée unique des opérations (2026-12-02). Ajouts seulement.

-- Origine « journal de caisse » d'une dépense de budget.
ALTER TYPE "SourceDepense" ADD VALUE IF NOT EXISTS 'CAISSE';

-- Nature d'un encaissement client.
CREATE TYPE "NatureEncaissement" AS ENUM ('PAIEMENT_TOTAL', 'ACOMPTE', 'TRANCHE_1', 'TRANCHE_2', 'TRANCHE_3', 'SOLDE');

-- Catégorie d'une écriture de caisse (mêmes catégories que les lignes de budget).
ALTER TABLE "CashJournal" ADD COLUMN "categorie" "CategorieDepense";

-- Encaissement : nature et facture normalisée correspondante.
ALTER TABLE "paiements" ADD COLUMN "natureEncaissement" "NatureEncaissement";
ALTER TABLE "paiements" ADD COLUMN "factureDocumentId" TEXT;
CREATE INDEX "paiements_factureDocumentId_idx" ON "paiements"("factureDocumentId");
ALTER TABLE "paiements" ADD CONSTRAINT "paiements_factureDocumentId_fkey" FOREIGN KEY ("factureDocumentId") REFERENCES "DocumentProforma"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reprise : les dépenses de budget déjà enregistrées prennent la catégorie de leur ligne.
UPDATE "CashJournal" cj
SET "categorie" = l."categorie"
FROM "BudgetDepense" bd
JOIN "DemandeBudgetLigne" l ON l."id" = bd."ligneId"
WHERE bd."cashJournalEntryId" = cj."id" AND l."categorie" IS NOT NULL AND cj."categorie" IS NULL;

-- Reprise : nature des encaissements déjà saisis, d'après l'ancienne « référence » choisie dans la liste.
UPDATE "paiements" SET "natureEncaissement" = CASE
    WHEN lower(trim("reference")) = 'paiement total' THEN 'PAIEMENT_TOTAL'::"NatureEncaissement"
    WHEN lower(trim("reference")) IN ('avance', 'acompte') THEN 'ACOMPTE'::"NatureEncaissement"
    WHEN lower(trim("reference")) IN ('1ère tranche', '1ere tranche', '1er tranche') THEN 'TRANCHE_1'::"NatureEncaissement"
    WHEN lower(trim("reference")) IN ('2eme tranche', '2ème tranche', '2e tranche') THEN 'TRANCHE_2'::"NatureEncaissement"
    WHEN lower(trim("reference")) IN ('3eme tranche', '3ème tranche', '3e tranche') THEN 'TRANCHE_3'::"NatureEncaissement"
    WHEN lower(trim("reference")) = 'solde' THEN 'SOLDE'::"NatureEncaissement"
    ELSE NULL END
WHERE "type" = 'PAIEMENT' AND "natureEncaissement" IS NULL;
