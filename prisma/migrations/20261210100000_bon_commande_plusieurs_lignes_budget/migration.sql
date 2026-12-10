-- Un bon de commande peut être réparti sur plusieurs lignes d'un même budget, y compris un même
-- produit du bon : part H.T. de chaque produit financée par chaque ligne de budget. Les paiements
-- (imputations) gardent la ligne de budget payée.

-- AlterTable
ALTER TABLE "ImputationCommande" ADD COLUMN     "ligneBudgetId" TEXT;

-- CreateTable
CREATE TABLE "LigneCommandeBudget" (
    "id" TEXT NOT NULL,
    "ligneCommandeId" TEXT NOT NULL,
    "ligneBudgetId" TEXT NOT NULL,
    "montantHT" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "LigneCommandeBudget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LigneCommandeBudget_ligneBudgetId_idx" ON "LigneCommandeBudget"("ligneBudgetId");

-- CreateIndex
CREATE UNIQUE INDEX "LigneCommandeBudget_ligneCommandeId_ligneBudgetId_key" ON "LigneCommandeBudget"("ligneCommandeId", "ligneBudgetId");

-- AddForeignKey
ALTER TABLE "LigneCommandeBudget" ADD CONSTRAINT "LigneCommandeBudget_ligneCommandeId_fkey" FOREIGN KEY ("ligneCommandeId") REFERENCES "LigneCommandeFournisseur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneCommandeBudget" ADD CONSTRAINT "LigneCommandeBudget_ligneBudgetId_fkey" FOREIGN KEY ("ligneBudgetId") REFERENCES "DemandeBudgetLigne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImputationCommande" ADD CONSTRAINT "ImputationCommande_ligneBudgetId_fkey" FOREIGN KEY ("ligneBudgetId") REFERENCES "DemandeBudgetLigne"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Reprise : chaque produit d'un bon existant est entièrement financé par la ligne de son bon, et ses
-- paiements sont imputés à cette ligne.
INSERT INTO "LigneCommandeBudget" ("id", "ligneCommandeId", "ligneBudgetId", "montantHT")
SELECT gen_random_uuid()::text, l."id", c."ligneBudgetId", l."prixTotal"
FROM "LigneCommandeFournisseur" AS l
JOIN "CommandeFournisseur" AS c ON c."id" = l."commandeId"
WHERE c."ligneBudgetId" IS NOT NULL;

UPDATE "ImputationCommande" AS i
SET "ligneBudgetId" = c."ligneBudgetId"
FROM "CommandeFournisseur" AS c
WHERE i."commandeId" = c."id" AND c."ligneBudgetId" IS NOT NULL;
