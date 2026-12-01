# CampTrack → Finance (Proforma) : paiements des prestataires

*Pour le développeur de CampTrack. Ce document décrit ce que Finance attend, tel que c'est déjà codé dans CampTrack (branche `feature/paiements_groupes`, commit `1cdabe4`) : `lib/integrations/proformaClient.ts` et `docs/INTEGRATION_FINANCE_PAIEMENTS_GROUPES.md`.*

## En bref

- **Un seul changement à faire côté CampTrack** : envoyer `referencePaiement` sur le paiement individuel (§ 3, protection contre le double paiement), après la mise en ligne de Finance. Finance accepte tout le reste tel que CampTrack l'envoie.
  - Lecture des lignes de budget : `GET /api/integration/budgets/lignes`.
  - Paiement d'un lot : `POST /api/integration/cash-journal/lots-paiement`.
  - Paiement individuel : `POST /api/integration/cash-journal/depenses`, avec ou sans ligne de budget (§ 3).
- Le contrôle a été fait avec le JSON exact de `construireLotProforma` (24 contrôles, tous OK), et pour le paiement individuel avec celui de `createCashJournalDepense` (29 contrôles, tous OK).

## 1. Lignes de budget de la campagne

```
GET {PROFORMA_API_URL}/api/integration/budgets/lignes?proformaId=<Campagne.id_proforma>
Authorization: Bearer {PROFORMA_API_KEY}
```

Réponse : `{ proformaId, aBudget, budgets[{ id, numero, statut }], lignes[{ id, budgetId, budgetNumero, designation, categorie, modePaiement, plafond, consomme, reste }] }`.

| Réponse | Écran CampTrack |
|---|---|
| `aBudget: false` | Pas de liste, `ligneBudgetId` n'est pas envoyé |
| `aBudget: true`, `lignes` non vide | Liste **obligatoire**. Les lignes dont le `reste` est inférieur au total du lot sont désactivées |
| `aBudget: true`, `lignes` vide | Budget pas encore validé, **budget signé pas encore joint**, ou budget clôturé : le paiement est bloqué |

Depuis le 2026-12-01, une **ligne ajoutée après coup** à un budget qui doit être signé n'est renvoyée (et payable) qu'une fois un nouveau budget signé joint dans Proforma. Les autres lignes ne sont pas concernées, et le format des réponses ne change pas. Payer quand même cette ligne renvoie une erreur 400 « La ligne « … » a été ajoutée après coup… ».

## 2. Paiement d'un lot

```
POST {PROFORMA_API_URL}/api/integration/cash-journal/lots-paiement
Authorization: Bearer {PROFORMA_API_KEY}
```

```json
{
  "reference": "LOT-20261116-K7QM",
  "referenceOperateur": "MTN-BULK-883421",
  "proformaId": "<id_proforma>",
  "cashRegisterId": 3,
  "ligneBudgetId": "<si aBudget>",
  "comptableEmail": "<email de l'utilisateur qui valide>",
  "modePaiement": "MOBILE_MONEY",
  "datePaiement": "2026-11-16T17:30:00.000Z",
  "montantTotal": 22500.5,
  "lignes": [
    { "reference": "LOT-20261116-K7QM-001", "beneficiaire": "KOFFI Jean", "numero": "0197123456", "montant": 15000, "libelle": "Installation — campagne Orange Novembre" },
    { "reference": "LOT-20261116-K7QM-002", "beneficiaire": "ADJO Ama", "numero": "0166554433", "montant": 7500.5, "libelle": "Autre — campagne Orange Novembre" }
  ]
}
```

| Champ | Règle côté Finance |
|---|---|
| `reference` | Unique et stable : c'est la clé anti-doublon |
| `proformaId` | Facultatif pour Finance (sans proforma, simple sortie de caisse) ; CampTrack l'envoie toujours |
| `ligneBudgetId` | Si la campagne a un budget. Le reste de la ligne doit couvrir `montantTotal` |
| `comptableEmail` | **Obligatoire**. Refusé si c'est la personne qui a validé le budget ou accordé la ligne (séparation des tâches) |
| `modePaiement` | `MOBILE_MONEY` par défaut. Valeurs : `VIREMENT`, `ESPECES`, `CHEQUE`, `CARTE`, `AUTRE` |
| `montantTotal` | Doit être égal à la somme de `lignes[].montant` |
| `lignes[].numero` | Numéro Mobile Money du bénéficiaire (affiché dans Finance) |

### Ce que Finance enregistre

| Campagne | Résultat |
|---|---|
| Avec budget, `ligneBudgetId` fourni | Sortie de caisse, dépense de budget sur la ligne (plafond contrôlé), dépense sur la proforma, détail du lot |
| Avec budget, sans `ligneBudgetId` | Enregistré et marqué **« à rattacher »**. Le comptable le rattache dans Finance |
| Sans budget | Sortie de caisse et dépense sur la proforma (marge de la campagne) |

Tout est fait en une seule transaction, en tout ou rien. Le lot est considéré comme justifié, puisque les états signés restent dans CampTrack.

### Réponses

| Code | Corps | Traitement CampTrack (déjà codé) |
|---|---|---|
| `201` | `{ lot: { id, reference, cashJournalEntryId, budgetDepenseId, paiementId }, cashJournalEntryId, budgetDepenseId, paiementId, aRattacher }` | Lot marqué payé |
| `200` | `{ deja: true, lot, cashJournalEntryId, budgetDepenseId, paiementId }` | Même `reference` déjà reçue : même traitement, **aucun second paiement** |
| `400` | `{ error }` | Message affiché tel quel |
| `404` | `{ error }` | Caisse ou proforma introuvable |
| `401` | — | Clé invalide (CampTrack la convertit en 502) |

Messages `400` possibles :

- total différent de la somme des lignes ;
- « Budget de la ligne … atteint » ;
- « Vous avez validé ce budget… » ;
- « Le budget DB-… n'est pas ouvert aux dépenses » ;
- « Budget DB-… : Le budget signé n'est pas encore joint… » ;
- « Solde insuffisant dans la caisse … ».

## 3. Paiement individuel (ligne de budget acceptée depuis le 2026-11-30)

`POST /api/integration/cash-journal/depenses` avec `{ cashRegisterId, montant, libelle, date_operation?, proformaId?, ligneBudgetId?, comptableEmail?, modePaiement?, referencePaiement? }` → `201 { cashJournalEntry, paiement?, budgetDepenseId, aRattacher }` (`paiement` absent sans proforma). CampTrack envoie déjà tous ces champs sauf `date_operation` (inutile : Finance met la date du jour) et `referencePaiement` (`createCashJournalDepense`, branche `main`).

| Champ | Règle côté Finance |
|---|---|
| `ligneBudgetId` | Facultatif. Ligne accordée d'un budget de `proformaId`, ouvert aux dépenses ; son reste doit couvrir `montant` |
| `proformaId` | Obligatoire avec `ligneBudgetId` |
| `comptableEmail` | Obligatoire avec `ligneBudgetId`. Refusé si c'est la personne qui a validé le budget ou accordé la ligne. Ignoré sans ligne |
| `modePaiement` | `MOBILE_MONEY` par défaut. Enregistré et contrôlé (le moyen doit exister) seulement avec une ligne |

| Campagne | Résultat |
|---|---|
| Avec budget, `ligneBudgetId` fourni | Une sortie de caisse, la dépense sur la ligne, la dépense sur la proforma ; `aRattacher: false` |
| Avec budget, sans `ligneBudgetId` | Sortie de caisse et dépense sur la proforma, marquée « à rattacher » ; `aRattacher: true` |
| Proforma sans budget | Sortie de caisse et dépense sur la proforma |
| Sans proforma | Simple sortie de caisse |

Refus : `400` (règle non respectée) ou `404` (caisse introuvable ; proforma introuvable quand une ligne est envoyée), avec `{ error }` en texte à afficher tel quel ; rien n'est enregistré.

### Protection contre le double paiement (`referencePaiement`)

`referencePaiement` (10 à 100 caractères, facultatif) identifie **un** paiement. CampTrack la crée et l'enregistre **avant** le premier appel, puis renvoie **exactement la même demande** tant qu'il n'a pas de réponse sûre. Deux envois simultanés de la même référence passent l'un après l'autre. Une référence a une seule issue, définitive : payée ou refusée.

| Réponse | Signification | CampTrack |
|---|---|---|
| `201 { deja: false, … }` | Enregistré maintenant | Enregistrer la transaction |
| `200 { deja: true, … }` | Déjà enregistré, aucun second paiement (mêmes identifiants) | Enregistrer la transaction si elle manque |
| `400` / `404` avec `enregistre: false` | Refusé pour toujours : cette référence ne sera jamais payée | Fermer la tentative ; un nouveau paiement prend une **nouvelle** référence |
| `409 { code: "PAIEMENT_ANNULE" }` | La dépense de budget a été annulée dans Finance, l'argent est revenu en caisse | Fermer la tentative, sans transaction |
| `409 { code: "DONNEES_DIFFERENTES" }` | Référence déjà payée avec un autre montant, une autre caisse, proforma ou ligne | Ne rien fermer, ne rien payer : à vérifier par un administrateur |
| Toute autre réponse (`401`, `500`, `404` sans `enregistre`, délai dépassé, coupure…) | **On ne sait pas** | Garder la tentative en attente et renvoyer la même demande |

Seules les dépenses **de budget** annulées dans Finance donnent `PAIEMENT_ANNULE`. Une sortie sans ligne de budget, corrigée à la main par une recette, reste « déjà enregistrée ».

Sans `referencePaiement`, la route n'a aucune protection contre le double paiement.

## 4. Ancienne route

`POST /api/integration/cash-journal/depenses-groupees` (ancien format : `montant`, `libelle`, `campagne`, `lignes[].numeroMomo`, 409 sur doublon) reste acceptée. Les deux routes partagent la même table des lots : un lot reçu par l'une est reconnu par l'autre. **CampTrack utilise désormais `lots-paiement`.**

## 5. Tester

Ne jamais tester contre la caisse de production. Lancer Finance en local (`pnpm dev -p 3001`) et mettre `PROFORMA_API_URL=http://localhost:3001` dans le `.env` de CampTrack. Puis vérifier :

1. un lot sur une campagne avec budget validé et une ligne choisie : `201`, la dépense apparaît sur la fiche du budget ;
2. le même lot validé une seconde fois : `200`, aucun second paiement ;
3. un lot plus gros que le reste de la ligne : `400`, message affiché ;
4. une campagne sans budget : `201`, sans liste ;
5. une campagne dont le budget n'a pas encore son budget signé : liste vide, paiement bloqué.
