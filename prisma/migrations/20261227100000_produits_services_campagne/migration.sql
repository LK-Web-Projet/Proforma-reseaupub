-- Produit relié à un service de campagne (copie d'un service CampTrack, docs/plan-campagnes-camptrack.md
-- étape 1) : « Tuktuk publicitaire » → « Tricycle publicitaire ». Facultatif : un produit sans service
-- (impression, création graphique…) ne donnera aucune campagne. Un service n'est jamais supprimé (il
-- passe inactif) ; s'il l'était, le produit perdrait simplement son lien.
ALTER TABLE "Produit" ADD COLUMN "serviceCampagneId" TEXT;

CREATE INDEX "Produit_serviceCampagneId_idx" ON "Produit"("serviceCampagneId");

ALTER TABLE "Produit" ADD CONSTRAINT "Produit_serviceCampagneId_fkey" FOREIGN KEY ("serviceCampagneId") REFERENCES "ServiceCampagne"("id") ON DELETE SET NULL ON UPDATE CASCADE;
