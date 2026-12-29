-- Décaissements de budget (docs/plan-decaissements-budget.md, étape 1) : demandes de décaissement,
-- payeurs autorisés par caisse, responsable d'un département, actions de l'historique.

-- CreateEnum
CREATE TYPE "StatutDecaissement" AS ENUM ('DEMANDEE', 'A_PAYER', 'PAYEE', 'JUSTIFIEE', 'REFUSEE', 'ANNULEE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_DEMANDE';
ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_ORIENTE';
ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_REFUSE';
ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_ANNULE';
ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_PAYE';
ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_PREUVE';
ALTER TYPE "ActionBudget" ADD VALUE 'DECAISSEMENT_PREUVE_REFUSEE';

-- AlterTable
ALTER TABLE "UtilisateurDepartement" ADD COLUMN     "responsable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "DecaissementBudget" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "demandeBudgetId" TEXT NOT NULL,
    "ligneId" TEXT NOT NULL,
    "montant" DECIMAL(12,2) NOT NULL,
    "objet" TEXT NOT NULL,
    "beneficiaireNom" TEXT NOT NULL,
    "beneficiaireTelephone" TEXT,
    "statut" "StatutDecaissement" NOT NULL DEFAULT 'DEMANDEE',
    "demandeParEmail" TEXT NOT NULL,
    "demandeParNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "bloquee" BOOLEAN NOT NULL DEFAULT false,
    "motifDeblocage" TEXT,
    "debloqueParEmail" TEXT,
    "modePaiement" TEXT,
    "cashRegisterId" INTEGER,
    "noteOrientation" TEXT,
    "orienteParEmail" TEXT,
    "orienteParNom" TEXT,
    "orienteAt" TIMESTAMP(3),
    "motifRefus" TEXT,
    "refuseParEmail" TEXT,
    "refuseAt" TIMESTAMP(3),
    "annuleAt" TIMESTAMP(3),
    "budgetDepenseId" TEXT,
    "referencePaiement" TEXT,
    "payeParEmail" TEXT,
    "payeParNom" TEXT,
    "payeAt" TIMESTAMP(3),
    "justifieAt" TIMESTAMP(3),
    "motifPreuveRefusee" TEXT,
    "preuveRefuseeAt" TIMESTAMP(3),

    CONSTRAINT "DecaissementBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaissePayeur" (
    "userId" TEXT NOT NULL,
    "cashRegisterId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaissePayeur_pkey" PRIMARY KEY ("userId","cashRegisterId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DecaissementBudget_numero_key" ON "DecaissementBudget"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "DecaissementBudget_budgetDepenseId_key" ON "DecaissementBudget"("budgetDepenseId");

-- CreateIndex
CREATE INDEX "DecaissementBudget_statut_idx" ON "DecaissementBudget"("statut");

-- CreateIndex
CREATE INDEX "DecaissementBudget_ligneId_statut_idx" ON "DecaissementBudget"("ligneId", "statut");

-- CreateIndex
CREATE INDEX "DecaissementBudget_demandeParEmail_statut_idx" ON "DecaissementBudget"("demandeParEmail", "statut");

-- CreateIndex
CREATE INDEX "DecaissementBudget_cashRegisterId_statut_idx" ON "DecaissementBudget"("cashRegisterId", "statut");

-- CreateIndex
CREATE INDEX "DecaissementBudget_demandeBudgetId_idx" ON "DecaissementBudget"("demandeBudgetId");

-- CreateIndex
CREATE INDEX "CaissePayeur_cashRegisterId_idx" ON "CaissePayeur"("cashRegisterId");

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_modePaiement_fkey" FOREIGN KEY ("modePaiement") REFERENCES "MoyenPaiement"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_cashRegisterId_fkey" FOREIGN KEY ("cashRegisterId") REFERENCES "CashRegister"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_budgetDepenseId_fkey" FOREIGN KEY ("budgetDepenseId") REFERENCES "BudgetDepense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_demandeBudgetId_fkey" FOREIGN KEY ("demandeBudgetId") REFERENCES "DemandeBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_ligneId_fkey" FOREIGN KEY ("ligneId") REFERENCES "DemandeBudgetLigne"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaissePayeur" ADD CONSTRAINT "CaissePayeur_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaissePayeur" ADD CONSTRAINT "CaissePayeur_cashRegisterId_fkey" FOREIGN KEY ("cashRegisterId") REFERENCES "CashRegister"("id") ON DELETE CASCADE ON UPDATE CASCADE;

