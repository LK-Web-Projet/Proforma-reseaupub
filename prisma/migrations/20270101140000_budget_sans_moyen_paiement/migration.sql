-- Étape 5 des décaissements : le moyen de paiement n'est plus saisi sur les budgets ni sur les
-- demandes d'ajout de ligne (il se choisit au décaissement). Les anciennes valeurs restent.

-- AlterTable
ALTER TABLE "DemandeBudget" ALTER COLUMN "modePaiement" DROP NOT NULL;

-- AlterTable
ALTER TABLE "BudgetDemandeLigne" ALTER COLUMN "modePaiement" DROP NOT NULL;
