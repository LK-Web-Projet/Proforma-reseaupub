# Tests automatiques

Contrôles des règles d'argent et des droits, à lancer en local avant chaque envoi. Leur lancement
automatique par GitHub avant chaque déploiement est proposé au DevOps
(`docs/proposition-devops-verifications.md`) : pas encore en place.

## Lancer

```
pnpm test        # les tests seuls (quelques secondes)
pnpm verifier    # types + contrôle du code + tests, comme GitHub
```

Un seul fichier : `pnpm exec tsx --test tests/caisse.test.ts`.

## Contenu

| Fichier | Règles contrôlées |
|---|---|
| `caisse.test.ts` | Solde jamais négatif, période clôturée, arrondi au centime, catégorie d'une sortie, transfert |
| `budget.test.ts` | Plafond d'une ligne (accordé + dépassements approuvés), dépenses annulées exclues, séparation des tâches, dates, budget fermé |
| `vente.test.ts` | Encaissement (reste à payer, solde), échéancier, remise encadrée, verrou et validité de la proforma, conversion en FCFA |
| `achats.test.ts` | Montants d'un bon (TVA, AIB, m²), statut et retard des factures prestataires, paiements CampTrack (double paiement, catégorie) |
| `droitsRoutes.test.ts` | Chaque route de `app/api` contrôle les droits |

## Écrire un test

- Outil : le lanceur intégré à Node.js (`node:test`, `node:assert/strict`) via `tsx`. Aucune dépendance
  en plus : ne pas ajouter Vitest ou Jest sans lire le point 6 de `docs/dette-technique.md`.
- Les tests **n'ouvrent jamais la base** : une fonction qui reçoit `tx` reçoit une fausse base qui ne
  contient que ce qu'elle appelle (`aides/fausseBase.ts`, ou un objet écrit dans le test).
- Une règle d'argent ajoutée ou modifiée = un test ajouté ou modifié dans le même changement.
- Vérifier qu'un nouveau test échoue bien quand on casse la règle, puis remettre le code.
- Une nouvelle route publique (sans connexion) doit être ajoutée à `ROUTES_OUVERTES` dans
  `droitsRoutes.test.ts`, avec sa raison.
