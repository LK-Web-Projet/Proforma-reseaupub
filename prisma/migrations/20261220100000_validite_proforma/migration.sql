-- Date de validité des proformas (offre valable jusqu'à ce jour inclus, gardée à minuit UTC).
ALTER TABLE "Invoice" ADD COLUMN "dateValidite" TIMESTAMP(3);

-- Proformas existantes : 30 jours après la création (jour du Bénin, UTC+1), comme l'ancien
-- archivage automatique des brouillons.
UPDATE "Invoice"
SET "dateValidite" = date_trunc('day', "dateCreation" + interval '1 hour') + interval '30 days';

-- Proformas « Envoyées » en attente de réponse : au moins 15 jours de délai après la mise en
-- ligne, pour qu'aucune ne soit archivée par surprise le jour même (avant, elles n'expiraient jamais).
UPDATE "Invoice"
SET "dateValidite" = GREATEST("dateValidite", date_trunc('day', now() AT TIME ZONE 'UTC' + interval '1 hour') + interval '15 days')
WHERE "statut" = 'Envoyer';
