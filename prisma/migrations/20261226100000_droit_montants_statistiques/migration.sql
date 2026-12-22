-- Nouveau droit « Voir les montants des statistiques » (Paramètres → Rôles, carte « Statistiques »).
-- Sans lui : les cartes et listes des statistiques n'affichent que les nombres (proformas validées,
-- payées…), sans chiffre d'affaires ni totaux en FCFA.
-- Donné à tous les rôles existants : rien ne change tant que l'administrateur ne décoche pas la case.
-- Aucun changement de structure (table RolePermission déjà existante).
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r.id, 'statistiques.montants'
FROM "Role" r
ON CONFLICT DO NOTHING;
