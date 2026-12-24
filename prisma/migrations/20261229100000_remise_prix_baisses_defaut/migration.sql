-- Remise encadrée : les prix baissés sous le catalogue ne comptent plus comme une remise par défaut
-- (seul le bouton « Remise » compte). Change seulement la valeur par défaut des nouvelles lignes :
-- le réglage existant se décoche dans Paramètres → Rôles → Remises.
ALTER TABLE "EntrepriseConfig" ALTER COLUMN "remiseCompterBaissePrix" SET DEFAULT false;
