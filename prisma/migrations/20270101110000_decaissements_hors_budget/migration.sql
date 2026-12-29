-- Décaissements hors budget (docs/plan-decaissements-budget.md, étape 2) : budget et ligne facultatifs,
-- département, catégorie, raison, validation, écriture de caisse du paiement, historique des décaissements.

-- AlterEnum
ALTER TYPE "StatutDecaissement" ADD VALUE 'A_VALIDER';

-- AlterTable
ALTER TABLE "DecaissementBudget" ADD COLUMN     "cashJournalEntryId" INTEGER,
ADD COLUMN     "categorie" "CategorieDepense",
ADD COLUMN     "departementId" TEXT,
ADD COLUMN     "horsBudget" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "raisonHorsBudget" TEXT,
ADD COLUMN     "valideAt" TIMESTAMP(3),
ADD COLUMN     "valideParEmail" TEXT,
ADD COLUMN     "valideParNom" TEXT,
ALTER COLUMN "demandeBudgetId" DROP NOT NULL,
ALTER COLUMN "ligneId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "HistoriqueDecaissement" (
    "id" TEXT NOT NULL,
    "decaissementId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" TEXT,
    "montant" DECIMAL(12,2),
    "auteurEmail" TEXT NOT NULL,
    "auteurNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoriqueDecaissement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HistoriqueDecaissement_decaissementId_createdAt_idx" ON "HistoriqueDecaissement"("decaissementId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DecaissementBudget_cashJournalEntryId_key" ON "DecaissementBudget"("cashJournalEntryId");

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_departementId_fkey" FOREIGN KEY ("departementId") REFERENCES "Departement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_cashJournalEntryId_fkey" FOREIGN KEY ("cashJournalEntryId") REFERENCES "CashJournal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueDecaissement" ADD CONSTRAINT "HistoriqueDecaissement_decaissementId_fkey" FOREIGN KEY ("decaissementId") REFERENCES "DecaissementBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

