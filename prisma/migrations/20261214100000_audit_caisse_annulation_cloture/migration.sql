-- Suite de l'audit du 2026-12-14 : annulation d'une écriture de caisse par contre-écriture, lien des
-- transferts, clôture de période, arrêté de caisse, encaissement en devise converti en FCFA, montants
-- au-delà de 99 999 999 F, numéro de facture unique par prestataire. Ajouts et élargissements seulement.

-- DropIndex
DROP INDEX "FactureFournisseur_reference_key";

-- AlterTable
ALTER TABLE "Invoice" ALTER COLUMN "discountValue" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "discountAmount" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "paiements" ADD COLUMN     "montantFcfa" DECIMAL(14,2),
ADD COLUMN     "paiementAnnuleId" TEXT;

-- AlterTable
ALTER TABLE "CashJournal" ADD COLUMN     "ecritureAnnuleeId" INTEGER,
ADD COLUMN     "motifAnnulation" TEXT,
ADD COLUMN     "transfertId" TEXT;

-- AlterTable
ALTER TABLE "FactureFournisseur" ALTER COLUMN "montant" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "ProduitFournisseur" ALTER COLUMN "prixUnitaire" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "CommandeFournisseur" ALTER COLUMN "totalHT" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "tva" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "montantAib" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "totalTTC" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "montantNet" SET DATA TYPE DECIMAL(14,2);

-- AlterTable
ALTER TABLE "LigneCommandeFournisseur" ALTER COLUMN "prixUnitaire" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "prixTotal" SET DATA TYPE DECIMAL(14,2);

-- CreateTable
CREATE TABLE "VerrouillagePeriode" (
    "id" SERIAL NOT NULL,
    "dateVerrouillage" TIMESTAMP(3),
    "motif" TEXT,
    "auteurEmail" TEXT NOT NULL,
    "auteurNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerrouillagePeriode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArreteCaisse" (
    "id" SERIAL NOT NULL,
    "cashRegisterId" INTEGER NOT NULL,
    "soldeTheorique" DOUBLE PRECISION NOT NULL,
    "montantCompte" DOUBLE PRECISION NOT NULL,
    "ecart" DOUBLE PRECISION NOT NULL,
    "billets" JSONB,
    "commentaire" TEXT,
    "derniereEcritureId" INTEGER,
    "auteurEmail" TEXT NOT NULL,
    "auteurNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArreteCaisse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ArreteCaisse_cashRegisterId_createdAt_idx" ON "ArreteCaisse"("cashRegisterId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "paiements_paiementAnnuleId_key" ON "paiements"("paiementAnnuleId");

-- CreateIndex
CREATE UNIQUE INDEX "CashJournal_ecritureAnnuleeId_key" ON "CashJournal"("ecritureAnnuleeId");

-- CreateIndex
CREATE INDEX "CashJournal_transfertId_idx" ON "CashJournal"("transfertId");

-- CreateIndex
CREATE UNIQUE INDEX "FactureFournisseur_fournisseurId_reference_key" ON "FactureFournisseur"("fournisseurId", "reference");

-- AddForeignKey
ALTER TABLE "paiements" ADD CONSTRAINT "paiements_paiementAnnuleId_fkey" FOREIGN KEY ("paiementAnnuleId") REFERENCES "paiements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashJournal" ADD CONSTRAINT "CashJournal_ecritureAnnuleeId_fkey" FOREIGN KEY ("ecritureAnnuleeId") REFERENCES "CashJournal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArreteCaisse" ADD CONSTRAINT "ArreteCaisse_cashRegisterId_fkey" FOREIGN KEY ("cashRegisterId") REFERENCES "CashRegister"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reprise : contre-écritures des dépenses de budget déjà annulées.
UPDATE "CashJournal" AS c
SET "ecritureAnnuleeId" = d."cashJournalEntryId", "motifAnnulation" = d."motifAnnulation"
FROM "BudgetDepense" AS d
WHERE d."contreEcritureId" = c."id" AND d."annuleeAt" IS NOT NULL;

-- Reprise : transferts déjà saisis (la sortie et l'entrée sont écrites l'une après l'autre, avec le même
-- montant, la même date et la même fin de libellé).
UPDATE "CashJournal" AS c
SET "transfertId" = 'ancien-' || p."sortieId"
FROM (
  SELECT s."id" AS "sortieId", e."id" AS "entreeId"
  FROM "CashJournal" AS s
  JOIN LATERAL (
    SELECT x."id"
    FROM "CashJournal" AS x
    WHERE x."id" > s."id" AND x."id" <= s."id" + 5
      AND x."type" = 'RECETTE'
      AND x."montant" = s."montant"
      AND x."date_operation" = s."date_operation"
      AND x."libelle" LIKE 'Transfert depuis caisse ID ' || s."cashRegisterId" || ':%'
      AND s."libelle" LIKE 'Transfert vers caisse ID ' || x."cashRegisterId" || ':%'
    ORDER BY x."id"
    LIMIT 1
  ) AS e ON TRUE
  WHERE s."type" = 'DEPENSE' AND s."libelle" LIKE 'Transfert vers caisse ID %'
) AS p
WHERE c."id" IN (p."sortieId", p."entreeId");

-- Droits : annuler une écriture et clôturer une période vont aux rôles qui pouvaient déjà annuler une
-- dépense de budget (direction) et qui ont la page Finance ; l'arrêté de caisse, à ceux qui saisissent.
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", k.cle
FROM "Role" AS r
JOIN "RolePage" AS rp ON rp."roleId" = r."id" AND rp."page" = 'finance'
CROSS JOIN (VALUES ('finance.annuler'), ('finance.cloturer')) AS k(cle)
WHERE r."canValidateBudgetMensuel"
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", 'finance.arrete'
FROM "Role" AS r
JOIN "RolePage" AS rp ON rp."roleId" = r."id" AND rp."page" = 'finance'
WHERE r."canSaisirCaisse" OR r."canValidateBudgetMensuel"
ON CONFLICT DO NOTHING;
