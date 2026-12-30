-- AlterTable
ALTER TABLE "DecaissementBudget" ADD COLUMN     "alertePreuveAt" TIMESTAMP(3),
ADD COLUMN     "commandeId" TEXT,
ADD COLUMN     "factureAttendue" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "factureFournisseurId" TEXT,
ADD COLUMN     "fournisseurId" TEXT,
ADD COLUMN     "invoiceId" TEXT,
ADD COLUMN     "natureCommande" "NatureDepense",
ADD COLUMN     "rappelPreuveAt" TIMESTAMP(3),
ADD COLUMN     "relanceFactureAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PieceDecaissement" (
    "id" TEXT NOT NULL,
    "decaissementId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT,
    "ajouteParEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceDecaissement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PieceDecaissement_decaissementId_idx" ON "PieceDecaissement"("decaissementId");

-- CreateIndex
CREATE INDEX "DecaissementBudget_fournisseurId_statut_idx" ON "DecaissementBudget"("fournisseurId", "statut");

-- CreateIndex
CREATE INDEX "DecaissementBudget_commandeId_idx" ON "DecaissementBudget"("commandeId");

-- CreateIndex
CREATE INDEX "DecaissementBudget_factureFournisseurId_idx" ON "DecaissementBudget"("factureFournisseurId");

-- CreateIndex
CREATE INDEX "DecaissementBudget_invoiceId_idx" ON "DecaissementBudget"("invoiceId");

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_fournisseurId_fkey" FOREIGN KEY ("fournisseurId") REFERENCES "Fournisseur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_commandeId_fkey" FOREIGN KEY ("commandeId") REFERENCES "CommandeFournisseur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecaissementBudget" ADD CONSTRAINT "DecaissementBudget_factureFournisseurId_fkey" FOREIGN KEY ("factureFournisseurId") REFERENCES "FactureFournisseur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDecaissement" ADD CONSTRAINT "PieceDecaissement_decaissementId_fkey" FOREIGN KEY ("decaissementId") REFERENCES "DecaissementBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

