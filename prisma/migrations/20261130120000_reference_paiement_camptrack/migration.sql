-- CreateTable
CREATE TABLE "PaiementCampTrack" (
    "reference" TEXT NOT NULL,
    "montant" DECIMAL(12,2) NOT NULL,
    "cashRegisterId" INTEGER NOT NULL,
    "proformaId" TEXT,
    "ligneBudgetId" TEXT,
    "refus" TEXT,
    "cashJournalEntryId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaiementCampTrack_pkey" PRIMARY KEY ("reference")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaiementCampTrack_cashJournalEntryId_key" ON "PaiementCampTrack"("cashJournalEntryId");

-- AddForeignKey
ALTER TABLE "PaiementCampTrack" ADD CONSTRAINT "PaiementCampTrack_cashJournalEntryId_fkey" FOREIGN KEY ("cashJournalEntryId") REFERENCES "CashJournal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

