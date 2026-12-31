-- AlterEnum
ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_RELIQUAT';

-- AlterTable
ALTER TABLE "DecaissementBudget" ADD COLUMN     "montantReliquat" DECIMAL(12,2),
ADD COLUMN     "reliquatAt" TIMESTAMP(3),
ADD COLUMN     "reliquatEcritureId" INTEGER,
ADD COLUMN     "reliquatParEmail" TEXT,
ADD COLUMN     "reliquatParNom" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "DecaissementBudget_reliquatEcritureId_key" ON "DecaissementBudget"("reliquatEcritureId");

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_reliquatEcritureId_fkey" FOREIGN KEY ("reliquatEcritureId") REFERENCES "CashJournal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

