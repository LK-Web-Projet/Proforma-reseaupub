-- Suivi de lecture des discussions de lignes de budget (messages non lus signalés à l'écran).

-- CreateTable
CREATE TABLE "BudgetLigneLecture" (
    "id" TEXT NOT NULL,
    "ligneId" TEXT NOT NULL,
    "userEmail" TEXT NOT NULL,
    "luAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BudgetLigneLecture_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BudgetLigneLecture_userEmail_idx" ON "BudgetLigneLecture"("userEmail");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetLigneLecture_ligneId_userEmail_key" ON "BudgetLigneLecture"("ligneId", "userEmail");

-- AddForeignKey
ALTER TABLE "BudgetLigneLecture" ADD CONSTRAINT "BudgetLigneLecture_ligneId_fkey" FOREIGN KEY ("ligneId") REFERENCES "DemandeBudgetLigne"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprise : les messages déjà écrits avant cette mise à jour sont considérés comme lus par tous les
-- comptes (lus jusqu'au dernier message de chaque ligne), pour ne pas signaler d'un coup tout
-- l'historique comme « non lu ».
INSERT INTO "BudgetLigneLecture" ("id", "ligneId", "userEmail", "luAt")
SELECT gen_random_uuid()::text, l."ligneId", lower(trim(u."email")), l."dernier"
FROM (SELECT "ligneId", MAX("createdAt") AS "dernier" FROM "BudgetCommentaire" GROUP BY "ligneId") l
CROSS JOIN (SELECT DISTINCT "email" FROM "User") u
ON CONFLICT ("ligneId", "userEmail") DO NOTHING;
