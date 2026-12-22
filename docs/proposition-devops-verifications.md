# Proposition au DevOps : lancer les tests avant chaque déploiement

*Proposition du 21/12/2026 (audit général, point G1). **Rien n'est appliqué** : le fichier de déploiement
`.github/workflows/deploy.yml` est inchangé. À décider par le DevOps.*

## Contexte

Le dossier `tests/` contient 70 contrôles des règles d'argent et des droits (voir `tests/README.md`).
Aujourd'hui ils se lancent seulement à la main, en local : `pnpm test`, ou `pnpm verifier` (types +
contrôle du code + tests). Ils n'ouvrent aucune base de données et n'utilisent aucun secret.

## Ce qui est proposé

1. **Nouveau fichier `.github/workflows/tests.yml`** : sur chaque demande de fusion, GitHub installe le
   projet comme l'image de production (`npm ci`) et lance `npm run verifier`, sur ses propres machines.
   Aucun accès au VPS, aucun secret, aucune mise en ligne.
2. **Dans `deploy.yml`** : un job `verifier` qui appelle `tests.yml`, et `build` qui en dépend. Si une
   vérification échoue, l'image n'est pas construite ni déployée ; l'échec est annoncé sur Discord. Le
   reste du déploiement ne change pas.

Effet attendu : une modification qui casse une règle d'argent, ou un `package-lock.json` oublié
(régression 3.1 de l'audit général), est arrêtée avant la construction de l'image.

## Fichier proposé : `.github/workflows/tests.yml`

```yaml
name: Vérifications — Proforma

on:
  pull_request:
  workflow_call:

jobs:
  verifier:
    name: Types, contrôle du code et tests
    runs-on: ubuntu-latest
    permissions:
      contents: read
    env:
      # Les tests n'ouvrent jamais la base : adresse factice, seulement pour que l'outil de base se charge.
      DATABASE_URL: postgresql://test:test@localhost:5432/test
      DIRECT_URL: postgresql://test:test@localhost:5432/test
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      # Même installation que l'image (infra/Dockerfile) : échoue si package-lock.json ne suit plus package.json.
      - name: Installation (comme en production)
        run: npm ci
      - name: Client de la base
        run: npx prisma generate
      - name: Vérifications
        run: npm run verifier
```

## Changements proposés dans `deploy.yml`

```yaml
jobs:
  verifier:
    name: Vérifications
    uses: ./.github/workflows/tests.yml
    permissions:
      contents: read

  build:
    name: Build & Push
    runs-on: ubuntu-latest
    needs: verifier          # ajouté
    # … reste inchangé

  notify:
    needs: [verifier, build, deploy]   # verifier ajouté
    # étape « échec » : ajouter `needs.verifier.result == 'failure' ||` à la condition,
    # et « Vérifications: `${{ needs.verifier.result }}` | » au début de la description.
```

## Déjà vérifié en local

- 70 / 70 avec Node 20 (celui de l'image) et Node 24, et dans une copie du projet sans `.env`.
- En cassant volontairement la règle du solde de caisse et celle du plafond de budget, les tests
  concernés échouent.
- Les deux fichiers YAML ont été relus par un lecteur YAML (ordre : vérifications → construction →
  déploiement).
- Non vérifié : une exécution réelle sur GitHub.
