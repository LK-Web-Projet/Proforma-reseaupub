# Captures d'écran de toutes les pages (téléphone, tablette, PC)

Pour revoir l'affichage de chaque page (plan `docs/plan-pwa.md`). **Lecture seule** : le script se
connecte, ouvre chaque page et la photographie ; il ne crée ni ne modifie rien.

1. Lancer l'application (Git Bash) : `pnpm dev`
2. Dans un autre terminal, avec un compte qui voit toutes les pages (administrateur) :

   `E2E_ADMIN_EMAIL=… E2E_ADMIN_PASSWORD=… npx playwright test -c playwright.captures.config.ts`

   Un seul appareil : ajouter `--project=telephone` (ou `tablette`, `tablette-largeur`, `pc`).

Le mot de passe n'est écrit dans aucun fichier. Les captures sont dans `captures/<appareil>/`
(dossier ignoré par git). Si le navigateur de Playwright manque : `E2E_BROWSER_CHANNEL=chrome`.
