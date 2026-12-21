-- Factures des prestataires lues automatiquement (PDF e-MECeF) : IFU sur la fiche du prestataire
-- (reconnaissance), et sur la facture ce qui a été lu (code MECeF, total du document, AIB déjà payé).
ALTER TABLE "Fournisseur" ADD COLUMN "ifu" TEXT;
CREATE UNIQUE INDEX "Fournisseur_ifu_key" ON "Fournisseur"("ifu");

ALTER TABLE "FactureFournisseur"
    ADD COLUMN "lueAutomatiquement" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "codeMecef" TEXT,
    ADD COLUMN "totalDocument" DECIMAL(14,2),
    ADD COLUMN "aibPayeEnLigne" DECIMAL(14,2);

CREATE INDEX "FactureFournisseur_reference_idx" ON "FactureFournisseur"("reference");
