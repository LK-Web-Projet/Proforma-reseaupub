-- Suivi commercial (CRM), étape 0 — docs/plan-crm.md.
-- Étape du client (fil d'Ariane), commercial attitré, origine, potentiel ; historiques des étapes et de
-- la fiche ; activités commerciales ; réglages. Puis reprise des clients existants et des droits.

-- CreateEnum
CREATE TYPE "EtapeClient" AS ENUM ('PROSPECT', 'DISCUSSION', 'DEVIS', 'CLIENT', 'FIDELE', 'PERDU');

-- CreateEnum
CREATE TYPE "OrigineClient" AS ENUM ('RECOMMANDATION', 'EVENEMENT', 'RESEAUX_SOCIAUX', 'SITE_WEB', 'PROSPECTION', 'APPEL_ENTRANT', 'ANCIEN_CLIENT', 'AUTRE');

-- CreateEnum
CREATE TYPE "TypeActivite" AS ENUM ('APPEL', 'RENDEZ_VOUS', 'EMAIL', 'WHATSAPP', 'VISITE', 'NOTE', 'RELANCE');

-- CreateEnum
CREATE TYPE "StatutActivite" AS ENUM ('PLANIFIEE', 'FAITE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "ResultatActivite" AS ENUM ('JOINT', 'PAS_DE_REPONSE', 'A_RAPPELER', 'INTERESSE', 'PAS_INTERESSE');

-- AlterTable
ALTER TABLE "EntrepriseConfig" ADD COLUMN     "delaiRelanceDevis" INTEGER NOT NULL DEFAULT 7,
ADD COLUMN     "seuilFidelisation" INTEGER NOT NULL DEFAULT 3;

-- AlterTable
ALTER TABLE "Client" ADD COLUMN     "besoin" TEXT,
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "motifPerte" "MotifPerte",
ADD COLUMN     "motifPerteDetail" TEXT,
ADD COLUMN     "origine" "OrigineClient",
ADD COLUMN     "potentiel" DECIMAL(14,2),
ADD COLUMN     "responsableId" TEXT,
ADD COLUMN     "statut" "EtapeClient" NOT NULL DEFAULT 'PROSPECT',
ADD COLUMN     "statutDepuis" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "ClientEtapeHistorique" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "ancienne" "EtapeClient",
    "nouvelle" "EtapeClient" NOT NULL,
    "automatique" BOOLEAN NOT NULL DEFAULT false,
    "motif" TEXT,
    "motifPerte" "MotifPerte",
    "reference" TEXT,
    "auteurEmail" TEXT,
    "auteurNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientEtapeHistorique_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientFicheHistorique" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "champ" TEXT NOT NULL,
    "ancienneValeur" TEXT,
    "nouvelleValeur" TEXT,
    "source" TEXT NOT NULL,
    "reference" TEXT,
    "auteurEmail" TEXT,
    "auteurNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientFicheHistorique_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActiviteCommerciale" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "type" "TypeActivite" NOT NULL,
    "statut" "StatutActivite" NOT NULL DEFAULT 'PLANIFIEE',
    "objet" TEXT NOT NULL,
    "dateDebut" TIMESTAMP(3) NOT NULL,
    "dureeMinutes" INTEGER,
    "lieu" TEXT,
    "resultat" "ResultatActivite",
    "compteRendu" TEXT,
    "faiteLe" TIMESTAMP(3),
    "assigneId" TEXT,
    "contactId" TEXT,
    "invoiceId" TEXT,
    "automatique" BOOLEAN NOT NULL DEFAULT false,
    "rappelNotifieAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActiviteCommerciale_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientEtapeHistorique_clientId_createdAt_idx" ON "ClientEtapeHistorique"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ClientFicheHistorique_clientId_createdAt_idx" ON "ClientFicheHistorique"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ActiviteCommerciale_clientId_dateDebut_idx" ON "ActiviteCommerciale"("clientId", "dateDebut");

-- CreateIndex
CREATE INDEX "ActiviteCommerciale_assigneId_statut_dateDebut_idx" ON "ActiviteCommerciale"("assigneId", "statut", "dateDebut");

-- CreateIndex
CREATE INDEX "ActiviteCommerciale_invoiceId_idx" ON "ActiviteCommerciale"("invoiceId");

-- CreateIndex
CREATE INDEX "Client_statut_idx" ON "Client"("statut");

-- CreateIndex
CREATE INDEX "Client_responsableId_idx" ON "Client"("responsableId");

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Gestionnaire"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEtapeHistorique" ADD CONSTRAINT "ClientEtapeHistorique_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientFicheHistorique" ADD CONSTRAINT "ClientFicheHistorique_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiviteCommerciale" ADD CONSTRAINT "ActiviteCommerciale_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiviteCommerciale" ADD CONSTRAINT "ActiviteCommerciale_assigneId_fkey" FOREIGN KEY ("assigneId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiviteCommerciale" ADD CONSTRAINT "ActiviteCommerciale_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "ContactClient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiviteCommerciale" ADD CONSTRAINT "ActiviteCommerciale_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActiviteCommerciale" ADD CONSTRAINT "ActiviteCommerciale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ─── Commercial ↔ compte utilisateur ─────────────────────────────────────────────────────────────
-- Un commercial est relié à un compte (au plus un commercial par compte). Reprise : même e-mail.
ALTER TABLE "Gestionnaire" ADD COLUMN "userId" TEXT;
CREATE UNIQUE INDEX "Gestionnaire_userId_key" ON "Gestionnaire"("userId");
ALTER TABLE "Gestionnaire" ADD CONSTRAINT "Gestionnaire_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Un seul commercial par compte (l'actif d'abord) si deux fiches avaient le même e-mail.
UPDATE "Gestionnaire" g
SET "userId" = m.uid
FROM (
  SELECT DISTINCT ON (u.id) g2.id AS gid, u.id AS uid
  FROM "Gestionnaire" g2
  JOIN "User" u ON lower(trim(u.email)) = lower(trim(g2.email))
  ORDER BY u.id, g2.actif DESC, g2.id
) m
WHERE g.id = m.gid;

-- ─── Reprise des clients existants ───────────────────────────────────────────────────────────────
-- Étape d'après les proformas (même règle que lib/crmEtapes.ts) : ventes = Validée, Payée, Soldée, ou
-- archivée entièrement payée (lib/comptesTiersServeur.ts EST_VENTE). Seuil fidélisé = réglage (3).
-- « Depuis » = date de la vente qui a fait passer l'étape, de la dernière proforma envoyée, ou de la
-- création de la fiche.
WITH ventes AS (
  SELECT "clientId",
         COALESCE("dateValidation", "dateCreation") AS d,
         ROW_NUMBER() OVER (PARTITION BY "clientId" ORDER BY COALESCE("dateValidation", "dateCreation"), id) AS rang
  FROM "Invoice"
  WHERE statut IN ('Valider', 'Payer', 'Solde')
     OR (statut = 'Archiver' AND "resteAPayer" <= 0 AND "totalTTC" > 0)
),
seuil AS (
  SELECT COALESCE((SELECT "seuilFidelisation" FROM "EntrepriseConfig" LIMIT 1), 3) AS n
),
faits AS (
  SELECT c.id,
         c."createdAt",
         (SELECT COUNT(*) FROM ventes v WHERE v."clientId" = c.id) AS nb_ventes,
         (SELECT MIN(v.d) FROM ventes v WHERE v."clientId" = c.id AND v.rang = 1) AS premiere_vente,
         (SELECT MIN(v.d) FROM ventes v, seuil s WHERE v."clientId" = c.id AND v.rang = s.n) AS vente_seuil,
         (SELECT MAX(i."dateCreation") FROM "Invoice" i WHERE i."clientId" = c.id AND i.statut = 'Envoyer') AS dernier_devis
  FROM "Client" c
)
UPDATE "Client" c
SET statut = (CASE
               WHEN f.nb_ventes >= s.n THEN 'FIDELE'
               WHEN f.nb_ventes >= 1 THEN 'CLIENT'
               WHEN f.dernier_devis IS NOT NULL THEN 'DEVIS'
               ELSE 'PROSPECT'
             END)::"EtapeClient",
    "statutDepuis" = CASE
               WHEN f.nb_ventes >= s.n THEN f.vente_seuil
               WHEN f.nb_ventes >= 1 THEN f.premiere_vente
               WHEN f.dernier_devis IS NOT NULL THEN f.dernier_devis
               ELSE f."createdAt"
             END
FROM faits f, seuil s
WHERE f.id = c.id;

-- Une ligne d'historique par client : l'étape reprise, datée du passage calculé ci-dessus.
INSERT INTO "ClientEtapeHistorique" ("id", "clientId", "ancienne", "nouvelle", "automatique", "motif", "createdAt")
SELECT gen_random_uuid()::text, c.id, NULL, c.statut, true, 'Reprise du 21/12/2026, d''après les proformas', c."statutDepuis"
FROM "Client" c;

-- Commercial attitré : celui qui revient le plus souvent sur ses proformas (un actif d'abord, puis le
-- plus de proformas, puis la plus récente).
WITH comptes AS (
  SELECT i."clientId", ig."gestionnaireId",
         ROW_NUMBER() OVER (
           PARTITION BY i."clientId"
           ORDER BY g.actif DESC, COUNT(*) DESC, MAX(i."dateCreation") DESC
         ) AS rang
  FROM "InvoiceGestionnaire" ig
  JOIN "Invoice" i ON i.id = ig."invoiceId"
  JOIN "Gestionnaire" g ON g.id = ig."gestionnaireId"
  GROUP BY i."clientId", ig."gestionnaireId", g.actif
)
UPDATE "Client" c
SET "responsableId" = comptes."gestionnaireId"
FROM comptes
WHERE comptes."clientId" = c.id AND comptes.rang = 1;

-- ─── Reprise des droits ──────────────────────────────────────────────────────────────────────────
-- Aucun rôle ne perd ce qu'il avait : la page Clients donne « voir tous les clients » ; « modifier un
-- client » donne aussi « changer l'étape » et « changer le commercial attitré ». Faire reculer une étape
-- est réservé aux rôles qui gèrent les utilisateurs (miroir : permissionsAvantGrille).
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT rp."roleId", 'client.voirTout' FROM "RolePage" rp WHERE rp.page = 'client'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT p."roleId", m.permission
FROM "RolePermission" p
CROSS JOIN (VALUES ('client.changerEtape'), ('client.reattribuer')) AS m(permission)
WHERE p.permission = 'client.modifier'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT rp."roleId", 'client.reculerEtape'
FROM "RolePage" rp JOIN "Role" r ON r.id = rp."roleId"
WHERE rp.page = 'client' AND r."canManageUsers" = true
ON CONFLICT DO NOTHING;
