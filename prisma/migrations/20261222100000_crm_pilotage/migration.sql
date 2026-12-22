-- CRM, étape 2 (docs/plan-crm.md) : parcours des contacts, étiquettes, objectifs des commerciaux,
-- probabilités par étape (prévision pondérée), rôles « DR Commercial » et « Equipe Commercial », droits.

-- Parcours des contacts : ancien contact (parti), et lien vers sa nouvelle fiche chez un autre client.
ALTER TABLE "ContactClient" ADD COLUMN "actif" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "motifDepart" TEXT,
ADD COLUMN "precedentId" TEXT,
ADD COLUMN "quitteLe" TIMESTAMP(3);

CREATE UNIQUE INDEX "ContactClient_precedentId_key" ON "ContactClient"("precedentId");
ALTER TABLE "ContactClient" ADD CONSTRAINT "ContactClient_precedentId_fkey" FOREIGN KEY ("precedentId") REFERENCES "ContactClient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prévision pondérée : chance de signer selon l'étape (vide = valeurs par défaut du code).
ALTER TABLE "EntrepriseConfig" ADD COLUMN "probabilitesEtapes" JSONB;

-- Étiquettes des clients.
CREATE TABLE "EtiquetteClient" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "couleur" TEXT NOT NULL DEFAULT 'slate',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EtiquetteClient_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EtiquetteClient_nom_key" ON "EtiquetteClient"("nom");

CREATE TABLE "_ClientToEtiquetteClient" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_ClientToEtiquetteClient_AB_pkey" PRIMARY KEY ("A","B")
);
CREATE INDEX "_ClientToEtiquetteClient_B_index" ON "_ClientToEtiquetteClient"("B");
ALTER TABLE "_ClientToEtiquetteClient" ADD CONSTRAINT "_ClientToEtiquetteClient_A_fkey" FOREIGN KEY ("A") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ClientToEtiquetteClient" ADD CONSTRAINT "_ClientToEtiquetteClient_B_fkey" FOREIGN KEY ("B") REFERENCES "EtiquetteClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Objectifs mensuels des commerciaux.
CREATE TABLE "ObjectifCommercial" (
    "id" TEXT NOT NULL,
    "gestionnaireId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "mois" INTEGER NOT NULL,
    "montantVentes" DECIMAL(14,2),
    "nbVentes" INTEGER,
    "nbNouveauxClients" INTEGER,
    "nbActivites" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ObjectifCommercial_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ObjectifCommercial_gestionnaireId_annee_mois_key" ON "ObjectifCommercial"("gestionnaireId", "annee", "mois");
ALTER TABLE "ObjectifCommercial" ADD CONSTRAINT "ObjectifCommercial_gestionnaireId_fkey" FOREIGN KEY ("gestionnaireId") REFERENCES "Gestionnaire"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Nouveaux droits pour les rôles existants (rien n'est retiré) ─────────────────────────────
-- Rapports de toute l'équipe, objectifs, import, étiquettes : rôles qui ont la page Clients et gèrent
-- les utilisateurs (administrateurs). Supprimer un contact : rôles qui peuvent supprimer un client.
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r.id, p.cle
FROM "Role" r
CROSS JOIN (VALUES ('client.rapportsEquipe'), ('client.objectifs'), ('client.importer'), ('client.etiquettes')) AS p(cle)
WHERE r."canManageUsers" = true
  AND EXISTS (SELECT 1 FROM "RolePage" rp WHERE rp."roleId" = r.id AND rp.page = 'client')
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT rp."roleId", 'client.supprimerContact'
FROM "RolePermission" rp
WHERE rp.permission = 'client.supprimer'
ON CONFLICT DO NOTHING;

-- ─── Rôles commerciaux ────────────────────────────────────────────────────────────────────────
-- « DR Commercial » : direction commerciale — voit et pilote toute l'équipe (rapports, objectifs,
-- réattribution, recul d'étape, import), valide les proformas, gère les commerciaux.
-- « Equipe Commercial » : un commercial — ses clients et prospects, ses proformas, ses activités.
-- Créés s'ils n'existent pas ; leurs cases se règlent ensuite dans Paramètres → Rôles.
INSERT INTO "Role" ("id", "nom") VALUES (gen_random_uuid()::text, 'DR Commercial') ON CONFLICT ("nom") DO NOTHING;
INSERT INTO "Role" ("id", "nom") VALUES (gen_random_uuid()::text, 'Equipe Commercial') ON CONFLICT ("nom") DO NOTHING;

INSERT INTO "RolePage" ("roleId", "page")
SELECT r.id, p.page
FROM "Role" r
CROSS JOIN (VALUES ('dashboard'), ('proforma'), ('client'), ('produits'), ('commercial'), ('budget')) AS p(page)
WHERE r.nom = 'DR Commercial'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePage" ("roleId", "page")
SELECT r.id, p.page
FROM "Role" r
CROSS JOIN (VALUES ('proforma'), ('client'), ('produits'), ('budget')) AS p(page)
WHERE r.nom = 'Equipe Commercial'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r.id, p.cle
FROM "Role" r
CROSS JOIN (VALUES
  ('dashboard.exporter'),
  ('proforma.voirTout'), ('proforma.creer'), ('proforma.modifier'), ('proforma.changerStatut'), ('proforma.valider'),
  ('proforma.annuler'), ('proforma.envoyer'), ('proforma.pieces'), ('proforma.exporter'), ('proforma.approuverRemise'),
  ('client.voirTout'), ('client.creer'), ('client.modifier'), ('client.changerEtape'), ('client.reculerEtape'),
  ('client.reattribuer'), ('client.activites'), ('client.rapportsEquipe'), ('client.objectifs'), ('client.importer'),
  ('client.etiquettes'), ('client.supprimer'), ('client.supprimerContact'),
  ('commercial.creer'), ('commercial.modifier'), ('commercial.desactiver')
) AS p(cle)
WHERE r.nom = 'DR Commercial'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r.id, p.cle
FROM "Role" r
CROSS JOIN (VALUES
  ('proforma.creer'), ('proforma.modifier'), ('proforma.changerStatut'), ('proforma.envoyer'), ('proforma.pieces'), ('proforma.exporter'),
  ('client.creer'), ('client.modifier'), ('client.changerEtape'), ('client.activites')
) AS p(cle)
WHERE r.nom = 'Equipe Commercial'
ON CONFLICT DO NOTHING;
