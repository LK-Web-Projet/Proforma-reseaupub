-- CRM, étape 3 (docs/plan-crm.md) : fusion des doublons, relances des devis en plusieurs temps.

-- Relance automatique d'un devis : numéro de l'étape de la suite (1, 2, 3…).
ALTER TABLE "ActiviteCommerciale" ADD COLUMN "etapeRelance" INTEGER;

-- Suite des relances d'un devis sans réponse (vide = suite par défaut du code).
ALTER TABLE "EntrepriseConfig" ADD COLUMN "sequenceRelanceDevis" JSONB;

-- Fiches absorbées par une fusion : ancien identifiant, ancien nom, copie de la fiche.
CREATE TABLE "ClientFusion" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "ancienId" TEXT NOT NULL,
    "ancienNom" TEXT NOT NULL,
    "donnees" JSONB NOT NULL,
    "auteurEmail" TEXT,
    "auteurNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientFusion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClientFusion_ancienId_key" ON "ClientFusion"("ancienId");
CREATE INDEX "ClientFusion_clientId_idx" ON "ClientFusion"("clientId");
CREATE INDEX "ClientFusion_ancienNom_idx" ON "ClientFusion"("ancienNom");
ALTER TABLE "ClientFusion" ADD CONSTRAINT "ClientFusion_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Paires de fiches marquées « pas un doublon ».
CREATE TABLE "ClientNonDoublon" (
    "clientAId" TEXT NOT NULL,
    "clientBId" TEXT NOT NULL,
    "auteurEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClientNonDoublon_pkey" PRIMARY KEY ("clientAId","clientBId")
);
CREATE INDEX "ClientNonDoublon_clientBId_idx" ON "ClientNonDoublon"("clientBId");
ALTER TABLE "ClientNonDoublon" ADD CONSTRAINT "ClientNonDoublon_clientAId_fkey" FOREIGN KEY ("clientAId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClientNonDoublon" ADD CONSTRAINT "ClientNonDoublon_clientBId_fkey" FOREIGN KEY ("clientBId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Droit « Fusionner des doublons » : donné aux rôles qui peuvent supprimer un client (dont DR Commercial).
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT rp."roleId", 'client.fusionner'
FROM "RolePermission" rp
WHERE rp.permission = 'client.supprimer'
ON CONFLICT DO NOTHING;
