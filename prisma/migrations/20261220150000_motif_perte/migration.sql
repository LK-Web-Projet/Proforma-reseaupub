-- Motif de perte des proformas : demandé à l'archivage et à l'annulation (sauf archivage d'une
-- proforma soldée, qui n'est pas une perte).
CREATE TYPE "MotifPerte" AS ENUM ('PRIX', 'DELAI', 'CONCURRENT', 'SANS_REPONSE', 'ABANDON', 'ERREUR', 'AUTRE');

ALTER TABLE "Invoice"
    ADD COLUMN "motifPerte" "MotifPerte",
    ADD COLUMN "motifPerteDetail" TEXT,
    ADD COLUMN "perteLe" TIMESTAMP(3),
    ADD COLUMN "perteParNom" TEXT;

-- Proformas déjà archivées automatiquement (offre expirée, tracée dans l'historique) : « Sans réponse
-- du client ». Les autres anciennes archivées ou annulées restent sans motif (« Non renseigné »).
UPDATE "Invoice" AS i
SET "motifPerte" = 'SANS_REPONSE',
    "motifPerteDetail" = 'Offre expirée sans réponse (archivage automatique)',
    "perteLe" = h."createdAt",
    "perteParNom" = 'Archivage automatique'
FROM (
    SELECT DISTINCT ON ("invoiceId") "invoiceId", "createdAt", "donnees"
    FROM "InvoiceHistorique"
    WHERE "action" = 'STATUT'
    ORDER BY "invoiceId", "createdAt" DESC
) AS h
WHERE h."invoiceId" = i."id"
  AND i."statut" = 'Archiver'
  AND h."donnees"->>'motif' = 'EXPIREE';
