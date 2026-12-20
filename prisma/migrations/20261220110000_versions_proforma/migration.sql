-- Versions des proformas (v1, v2…) et marque « version vue par le client ».
ALTER TABLE "Invoice" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Invoice" ADD COLUMN "versionPartagee" BOOLEAN NOT NULL DEFAULT false;

-- Le client a déjà vu la version en cours : proforma envoyée, validée, payée ou soldée, ou envoyée par e-mail.
UPDATE "Invoice" SET "versionPartagee" = true
WHERE "statut" IN ('Envoyer', 'Valider', 'Payer', 'Solde')
   OR EXISTS (SELECT 1 FROM "InvoiceHistorique" h WHERE h."invoiceId" = "Invoice"."id" AND h."action" = 'EMAIL_ENVOYE');
