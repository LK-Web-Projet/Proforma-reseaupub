-- Historique de la fiche prestataire (un champ modifié par ligne).
CREATE TABLE "FournisseurFicheHistorique" (
    "id" TEXT NOT NULL,
    "fournisseurId" TEXT NOT NULL,
    "champ" TEXT NOT NULL,
    "ancienneValeur" TEXT,
    "nouvelleValeur" TEXT,
    "source" TEXT NOT NULL,
    "reference" TEXT,
    "auteurEmail" TEXT,
    "auteurNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FournisseurFicheHistorique_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FournisseurFicheHistorique_fournisseurId_createdAt_idx" ON "FournisseurFicheHistorique"("fournisseurId", "createdAt");

ALTER TABLE "FournisseurFicheHistorique" ADD CONSTRAINT "FournisseurFicheHistorique_fournisseurId_fkey" FOREIGN KEY ("fournisseurId") REFERENCES "Fournisseur"("id") ON DELETE CASCADE ON UPDATE CASCADE;
