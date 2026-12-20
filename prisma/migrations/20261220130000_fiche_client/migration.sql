-- Fiche client complète : type, IFU, RCCM, secteur, ville, remarques, délai de paiement habituel,
-- date d'entrée, et plusieurs contacts par client. Rien n'est obligatoire, sauf le nom (déjà le cas).
CREATE TYPE "TypeClient" AS ENUM ('ENTREPRISE', 'INSTITUTION', 'PARTICULIER');

ALTER TABLE "Client"
    ADD COLUMN "type" "TypeClient",
    ADD COLUMN "ifu" TEXT,
    ADD COLUMN "rccm" TEXT,
    ADD COLUMN "secteur" TEXT,
    ADD COLUMN "ville" TEXT,
    ADD COLUMN "remarques" TEXT,
    ADD COLUMN "echeancierHabituel" JSONB,
    ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Un même IFU ne peut appartenir qu'à un seul client (plusieurs clients sans IFU restent possibles).
CREATE UNIQUE INDEX "Client_ifu_key" ON "Client"("ifu");

-- Reprise : un client existant est entré à la date de sa première proforma (sinon aujourd'hui).
UPDATE "Client" c SET "createdAt" = p.premiere
FROM (SELECT "clientId", MIN("dateCreation") AS premiere FROM "Invoice" GROUP BY "clientId") p
WHERE p."clientId" = c."id";

-- Champs vides hérités des anciens formulaires : remis à « non renseigné ».
UPDATE "Client" SET "email" = NULL WHERE "email" IS NOT NULL AND btrim("email") = '';
UPDATE "Client" SET "telephone" = NULL WHERE "telephone" IS NOT NULL AND btrim("telephone") = '';
UPDATE "Client" SET "adresse" = NULL WHERE "adresse" IS NOT NULL AND btrim("adresse") = '';

CREATE TABLE "ContactClient" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "nom" TEXT NOT NULL,
    "fonction" TEXT,
    "telephone" TEXT,
    "email" TEXT,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "ContactClient_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ContactClient_clientId_ordre_idx" ON "ContactClient"("clientId", "ordre");
ALTER TABLE "ContactClient" ADD CONSTRAINT "ContactClient_clientId_fkey"
    FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
