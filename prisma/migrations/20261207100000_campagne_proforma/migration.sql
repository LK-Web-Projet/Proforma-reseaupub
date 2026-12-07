-- Nom de campagne et services d'une proforma (2026-12-07). Ajouts seulement.

-- Nom de la campagne, demandé à la validation.
ALTER TABLE "Invoice" ADD COLUMN "nomCampagne" TEXT;

-- Services de campagne : copie de la liste des services de CampTrack (seule source), mise à jour
-- par Proforma. "id" = identifiant du service dans CampTrack (id_service). "actif" = false quand le
-- service n'existe plus dans CampTrack (il reste affiché sur les proformas qui l'ont déjà).
CREATE TABLE "ServiceCampagne" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "description" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "synchroniseLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ServiceCampagne_pkey" PRIMARY KEY ("id")
);

-- Services d'une proforma (un ou plusieurs).
CREATE TABLE "InvoiceServiceCampagne" (
    "invoiceId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    CONSTRAINT "InvoiceServiceCampagne_pkey" PRIMARY KEY ("invoiceId", "serviceId")
);
CREATE INDEX "InvoiceServiceCampagne_serviceId_idx" ON "InvoiceServiceCampagne"("serviceId");
ALTER TABLE "InvoiceServiceCampagne" ADD CONSTRAINT "InvoiceServiceCampagne_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceServiceCampagne" ADD CONSTRAINT "InvoiceServiceCampagne_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "ServiceCampagne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Droit « Services de campagne » : donné aux rôles qui gèrent les utilisateurs ou les réglages et
-- ont la page Paramètres.
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", 'parametres.servicesCampagne'
FROM "Role" r
WHERE EXISTS (SELECT 1 FROM "RolePage" rp WHERE rp."roleId" = r."id" AND rp."page" = 'parametres')
  AND (r."canManageUsers" = true
       OR EXISTS (SELECT 1 FROM "RolePermission" p WHERE p."roleId" = r."id" AND p."permission" = 'parametres.reglages'))
ON CONFLICT DO NOTHING;

-- Reprise : nom de campagne déjà saisi sur le budget de campagne d'une proforma
-- (« Nom (Client) » ou, plus ancien, « CAMPAGNE/CLIENT (Nom - numéro) ») ; le plus récent l'emporte.
-- Sans service : on les ajoute depuis la fiche de la proforma.
WITH noms AS (
    SELECT dbp."invoiceId",
           CASE
               WHEN db."pourLeCompteDe" LIKE 'CAMPAGNE/CLIENT (%)'
                   THEN split_part(substr(db."pourLeCompteDe", 18, length(db."pourLeCompteDe") - 18), ' - ', 1)
               WHEN db."pourLeCompteDe" ~ '^.+ \([^()]+\)$'
                   THEN regexp_replace(db."pourLeCompteDe", ' \([^()]+\)$', '')
               ELSE db."pourLeCompteDe"
           END AS nom,
           db."createdAt"
    FROM "DemandeBudgetProforma" dbp
    JOIN "DemandeBudget" db ON db."id" = dbp."demandeBudgetId"
    WHERE db."type" = 'CAMPAGNE' AND coalesce(trim(db."pourLeCompteDe"), '') <> ''
)
UPDATE "Invoice" i
SET "nomCampagne" = left(trim(n.nom), 150)
FROM (
    SELECT DISTINCT ON ("invoiceId") "invoiceId", nom
    FROM noms
    WHERE trim(nom) <> ''
    ORDER BY "invoiceId", "createdAt" DESC
) n
WHERE n."invoiceId" = i."id" AND i."nomCampagne" IS NULL;
