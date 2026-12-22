-- Suivi commercial (CRM), étape 1 — activités (appels, rendez-vous, relances…), « Ma journée », pipeline.
-- Aucune table nouvelle (ActiviteCommerciale vient de 20261221100000_crm_etapes_client) : seulement le
-- droit « Noter et planifier les activités », donné aux rôles qui ont la page Clients (aucun rôle ne perd
-- ce qu'il pouvait faire ; miroir : permissionsAvantGrille, cas par défaut).
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT rp."roleId", 'client.activites' FROM "RolePage" rp WHERE rp.page = 'client'
ON CONFLICT DO NOTHING;

-- Activités prévues d'une personne, par date (Ma journée, rappels).
CREATE INDEX IF NOT EXISTS "ActiviteCommerciale_statut_dateDebut_idx" ON "ActiviteCommerciale"("statut", "dateDebut");
