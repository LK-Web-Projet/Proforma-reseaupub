-- Lecture automatique des factures normalisées déposées (PDF e-MECeF) : numéro, montant et date
-- d'émission lus dans le document, code MECeF et avertissements gardés.
ALTER TABLE "DocumentProforma"
    ADD COLUMN "lueAutomatiquement" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "codeMecef" TEXT,
    ADD COLUMN "controlesLecture" JSONB;

CREATE INDEX "DocumentProforma_numeroFacture_idx" ON "DocumentProforma"("numeroFacture");
