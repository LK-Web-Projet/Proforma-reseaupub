-- Étape 4 du plan des campagnes (docs/plan-campagnes-camptrack.md) : réglage « 1 prestataire par
-- unité » par service, et fiches d'envoi des campagnes vers CampTrack. Ajouts seulement.
-- CreateEnum
CREATE TYPE "TypeCampagneCamptrack" AS ENUM ('MASSE', 'PROXIMITE');

-- CreateEnum
CREATE TYPE "UniteDureeCampagne" AS ENUM ('JOUR', 'SEMAINE', 'MOIS');

-- CreateEnum
CREATE TYPE "EtatEnvoiCamptrack" AS ENUM ('A_ENVOYER', 'ENVOYEE', 'ERREUR');

-- AlterTable
ALTER TABLE "ServiceCampagne" ADD COLUMN     "prestatairesParUnite" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "EnvoiCampagneCamptrack" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "nomCampagne" TEXT NOT NULL,
    "quantite" INTEGER,
    "nbPrestataires" INTEGER,
    "typeCampagne" "TypeCampagneCamptrack" NOT NULL,
    "dureeValeur" INTEGER,
    "dureeUnite" "UniteDureeCampagne",
    "dateDebut" TIMESTAMP(3),
    "dateFin" TIMESTAMP(3),
    "etat" "EtatEnvoiCamptrack" NOT NULL DEFAULT 'A_ENVOYER',
    "resultat" TEXT,
    "campagneId" TEXT,
    "campagneNumero" TEXT,
    "erreur" TEXT,
    "tentatives" INTEGER NOT NULL DEFAULT 0,
    "dernierEssaiLe" TIMESTAMP(3),
    "envoyeLe" TIMESTAMP(3),
    "creeParNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnvoiCampagneCamptrack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EnvoiCampagneCamptrack_cle_key" ON "EnvoiCampagneCamptrack"("cle");

-- CreateIndex
CREATE INDEX "EnvoiCampagneCamptrack_invoiceId_idx" ON "EnvoiCampagneCamptrack"("invoiceId");

-- CreateIndex
CREATE INDEX "EnvoiCampagneCamptrack_etat_idx" ON "EnvoiCampagneCamptrack"("etat");

-- AddForeignKey
ALTER TABLE "EnvoiCampagneCamptrack" ADD CONSTRAINT "EnvoiCampagneCamptrack_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvoiCampagneCamptrack" ADD CONSTRAINT "EnvoiCampagneCamptrack_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "ServiceCampagne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

