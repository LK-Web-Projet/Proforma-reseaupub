-- Échéancier de paiement des proformas (tranches) et date de fin de prestation.
CREATE TYPE "TypeEcheance" AS ENUM ('COMMANDE', 'JOURS_APRES_VALIDATION', 'FIN_PRESTATION', 'DATE_FIXE');

ALTER TABLE "Invoice" ADD COLUMN "dateFinPrestation" TIMESTAMP(3);

CREATE TABLE "EcheanceProforma" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "pourcentage" DECIMAL(5,2) NOT NULL,
    "type" "TypeEcheance" NOT NULL,
    "jours" INTEGER NOT NULL DEFAULT 0,
    "dateFixe" TIMESTAMP(3),
    "retardNotifieAt" TIMESTAMP(3),
    CONSTRAINT "EcheanceProforma_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "EcheanceProforma_invoiceId_ordre_idx" ON "EcheanceProforma"("invoiceId", "ordre");
ALTER TABLE "EcheanceProforma" ADD CONSTRAINT "EcheanceProforma_invoiceId_fkey"
    FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprise : l'échéancier de chaque proforma existante suit son pourcentage d'acompte, comme le texte
-- de son PDF (« acompte à la commande, solde sur rapport d'exécution »).
-- 100 % (ou plus) : paiement intégral à la commande.
INSERT INTO "EcheanceProforma" ("id", "invoiceId", "ordre", "libelle", "pourcentage", "type", "jours")
SELECT gen_random_uuid()::text, "id", 1, 'Paiement intégral', 100, 'COMMANDE', 0
FROM "Invoice" WHERE "paymentConditionPercentage" >= 100;
-- Entre 1 et 99 % : acompte à la commande, solde à la fin de la prestation.
INSERT INTO "EcheanceProforma" ("id", "invoiceId", "ordre", "libelle", "pourcentage", "type", "jours")
SELECT gen_random_uuid()::text, "id", 1, 'Acompte', "paymentConditionPercentage", 'COMMANDE', 0
FROM "Invoice" WHERE "paymentConditionPercentage" > 0 AND "paymentConditionPercentage" < 100;
INSERT INTO "EcheanceProforma" ("id", "invoiceId", "ordre", "libelle", "pourcentage", "type", "jours")
SELECT gen_random_uuid()::text, "id", 2, 'Solde', 100 - "paymentConditionPercentage", 'FIN_PRESTATION', 0
FROM "Invoice" WHERE "paymentConditionPercentage" > 0 AND "paymentConditionPercentage" < 100;
-- Sans acompte : tout à la fin de la prestation.
INSERT INTO "EcheanceProforma" ("id", "invoiceId", "ordre", "libelle", "pourcentage", "type", "jours")
SELECT gen_random_uuid()::text, "id", 1, 'Paiement', 100, 'FIN_PRESTATION', 0
FROM "Invoice" WHERE "paymentConditionPercentage" IS NULL OR "paymentConditionPercentage" <= 0;
