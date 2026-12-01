-- CreateEnum
CREATE TYPE "StatutDemandeLigne" AS ENUM ('EN_ATTENTE', 'ACCEPTEE', 'REFUSEE');

-- CreateTable
CREATE TABLE "BudgetDemandeLigne" (
    "id" TEXT NOT NULL,
    "demandeBudgetId" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "montant" DECIMAL(12,2) NOT NULL,
    "categorie" "CategorieDepense" NOT NULL,
    "modePaiement" TEXT NOT NULL,
    "departementId" TEXT NOT NULL,
    "detail" TEXT,
    "dateLimite" TIMESTAMP(3),
    "motif" TEXT NOT NULL,
    "statut" "StatutDemandeLigne" NOT NULL DEFAULT 'EN_ATTENTE',
    "demandeParEmail" TEXT NOT NULL,
    "demandeParNom" TEXT,
    "decideParEmail" TEXT,
    "decideParNom" TEXT,
    "decideAt" TIMESTAMP(3),
    "motifRefus" TEXT,
    "ligneId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetDemandeLigne_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BudgetDemandeLigne_ligneId_key" ON "BudgetDemandeLigne"("ligneId");

-- CreateIndex
CREATE INDEX "BudgetDemandeLigne_demandeBudgetId_statut_idx" ON "BudgetDemandeLigne"("demandeBudgetId", "statut");

-- AddForeignKey
ALTER TABLE "BudgetDemandeLigne" ADD CONSTRAINT "BudgetDemandeLigne_demandeBudgetId_fkey" FOREIGN KEY ("demandeBudgetId") REFERENCES "DemandeBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetDemandeLigne" ADD CONSTRAINT "BudgetDemandeLigne_departementId_fkey" FOREIGN KEY ("departementId") REFERENCES "Departement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetDemandeLigne" ADD CONSTRAINT "BudgetDemandeLigne_ligneId_fkey" FOREIGN KEY ("ligneId") REFERENCES "DemandeBudgetLigne"("id") ON DELETE SET NULL ON UPDATE CASCADE;

