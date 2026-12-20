-- Remise encadrée des proformas : réglages (seuil d'accord, plafond, prix baissés comptés), suivi de
-- l'accord sur chaque proforma, et deux nouveaux droits.
CREATE TYPE "AccordRemise" AS ENUM ('EN_ATTENTE', 'ACCORDEE', 'REFUSEE');

ALTER TABLE "EntrepriseConfig"
    ADD COLUMN "remiseSeuilAccord" DECIMAL(5,2) NOT NULL DEFAULT 10,
    ADD COLUMN "remisePlafond" DECIMAL(5,2) DEFAULT 30,
    ADD COLUMN "remiseCompterBaissePrix" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Invoice"
    ADD COLUMN "remiseTaux" DECIMAL(5,2),
    ADD COLUMN "remiseMotif" TEXT,
    ADD COLUMN "remiseAccord" "AccordRemise",
    ADD COLUMN "remiseAccordTaux" DECIMAL(5,2),
    ADD COLUMN "remiseDemandeePar" TEXT,
    ADD COLUMN "remiseDecidePar" TEXT,
    ADD COLUMN "remiseDecideLe" TIMESTAMP(3),
    ADD COLUMN "remiseDecisionCommentaire" TEXT;

-- Les proformas existantes ne sont pas touchées : la règle s'applique à leur prochaine modification
-- de prix ou de remise.

-- Nouveaux droits, donnés au départ aux rôles qui ont la page Proforma et sont administrateurs ou
-- direction (valident les budgets mensuels). Ensuite : Paramètres → Rôles.
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", k.cle
FROM "Role" AS r
JOIN "RolePage" AS rp ON rp."roleId" = r."id" AND rp."page" = 'proforma'
CROSS JOIN (VALUES ('proforma.remiseHorsLimite'), ('proforma.approuverRemise')) AS k(cle)
WHERE r."canManageUsers" OR r."canValidateBudgetMensuel"
ON CONFLICT DO NOTHING;
