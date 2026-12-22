# Audit de la gestion financière — ReseauPub Proforma

*Établi le 14/12/2026. Comparaison avec Odoo 19 et les pratiques courantes des services financiers.*

**Méthode.** Lecture du code (proforma, encaissements, achats, budgets, caisse, rapports, droits), mesures en lecture seule sur la base de **test**, et documentation publique d'Odoo. Les données de production n'ont pas été lues. Les règles fiscales du Bénin sont à faire confirmer par le comptable (voir partie 7).

> **Suivi au 14/12/2026 (soir).** Les étapes 1 à 4 de la feuille de route sont faites, sauf le rapprochement bancaire et les catégories des anciennes dépenses. Le détail est en partie 6. Le reste de ce document décrit la situation **au moment de l'audit**.
>
> Deux corrections à ce qui est écrit plus bas : le bouton « Recalculer les soldes » était déjà caché à l'écran (3.1, risque plus faible qu'annoncé), et la fiche d'une proforma cachait bien « Modifier » quand une pièce était jointe (3.3 et annexe).

---

## 1. En bref

L'application est solide sur ce qui se passe **avant et pendant la dépense** : budget, accord, bon de commande, pièces, paiement. Sur ce point, elle va plus loin qu'un Odoo standard.

Elle s'arrête en revanche **après le paiement** : pas de reçu remis au client, pas de comptage de caisse, pas de rapprochement avec la banque, pas de mois clôturé, pas d'état des créances ni des dettes, pas d'état des taxes.

**Recommandation** : corriger d'abord six défauts (partie 3), puis produire les documents du quotidien, puis la clôture mensuelle, puis les taxes. Ne pas refaire un logiciel de comptabilité complet : exporter des écritures propres vers celui du comptable.

| Domaine | Niveau | Ce qui manque surtout |
|---|---|---|
| Budget et engagement | Très bon | Répartition modifiable après validation du bon |
| Achats, bon, facture prestataire | Bon | Détail HT / TVA / AIB de la facture |
| Dépenses et pièces | Bon | Pièce de caisse imprimable |
| Proforma et vente | Moyen | Blocage réel après validation, versions, date de validité |
| Encaissement client | Moyen | Reçu, annulation, échéancier |
| Caisse et banque | Moyen | Comptage, rapprochement, clôture |
| Rapports de direction | Moyen | Une seule définition du chiffre d'affaires et de la marge |
| Créances et dettes | Faible | Relevé de compte, retards par ancienneté |
| Taxes | Faible | État de TVA et d'AIB |
| Comptabilité générale | Absente | Export des écritures |

---

## 2. Ce qui est solide et à garder

- Toutes les dépenses passent par le même enregistrement, avec les mêmes contrôles : impossible de contourner le budget par un autre écran.
- Deux opérations simultanées sur une même caisse passent l'une après l'autre, et une sortie sans solde suffisant est refusée.
- Sur la base de test, le solde affiché des **10 caisses** est égal au total de leurs écritures (4 320 écritures), et aucun reste à payer de proforma n'est faux.
- Une écriture de caisse ne se supprime pas et son montant ne se modifie pas : c'est la règle de base d'une comptabilité fiable.
- Celui qui prépare un budget n'est pas celui qui le valide. Les droits se règlent action par action.
- Le paiement d'une facture liée à un bon consomme d'un coup toutes les lignes de budget du bon.
- Un encaissement exige la facture normalisée en pièce jointe.

---

## 3. À corriger d'abord

Ce sont des défauts, pas des améliorations.

### 3.1 Le recalcul des soldes peut fausser une caisse — *grave*

« Recalculer les soldes » range les écritures par **date d'opération**. Une nouvelle écriture, elle, repart du solde de la **dernière écriture saisie**. Si la dernière saisie porte une date ancienne, les deux ne correspondent plus : après un recalcul, l'écriture suivante part d'un mauvais solde.

- *Situation actuelle (test)* : aucune caisse touchée. Mais 495 écritures sur 4 320 (11 %) ont été saisies plus de 7 jours après leur date : le cas peut se présenter.
- *Correction* : partir du solde officiel de la caisse et non de celui de la dernière ligne ; faire le recalcul en une seule opération, qui s'annule entièrement en cas d'erreur.

### 3.2 Le journal de caisse est lisible par tout utilisateur connecté — *grave*

La page est bien protégée, mais le service qui fournit les données ne vérifie pas le droit. Une personne connectée sans accès à la finance peut obtenir toutes les écritures et tous les soldes en appelant l'adresse directement.

- *Correction* : exiger le droit d'accès à la finance.

### 3.3 Une proforma payée n'est bloquée qu'à l'écran — *grave*

Le bouton « Modifier » est désactivé sur une proforma en paiement ou soldée, mais le serveur accepte quand même la modification. Une proforma seulement **validée** se modifie normalement : lignes, prix, remise. Si le total passe sous le montant déjà encaissé, le reste affiche 0 et le trop-perçu du client n'apparaît nulle part.

- *Correction* : refus côté serveur dès le premier encaissement ou la facture jointe ; après validation, passage par une nouvelle version (partie 4.1).

### 3.4 Un encaissement saisi par erreur ne s'annule pas — *important*

Les dépenses de budget ont une annulation propre (écriture inverse). Les encaissements clients et les dépenses faites directement sur une proforma sans budget n'en ont pas.

- *Correction* : même principe, avec motif obligatoire et un droit dédié.

### 3.5 Le reste à payer n'est pas revérifié au moment d'écrire — *important*

Le contrôle « ne pas dépasser le reste » se fait juste avant l'enregistrement. Deux encaissements envoyés au même instant (double clic, deux personnes) peuvent passer tous les deux.

- *Correction* : verrouiller la proforma pendant l'encaissement, comme on le fait déjà pour la caisse.

### 3.6 Un encaissement en euro ou en dollar entre en caisse sans conversion — *à venir*

100 EUR encaissés entreraient comme 100 F.

- *Situation actuelle (test)* : les 366 proformas sont en FCFA, donc aucun effet.
- *Correction* : demander le montant réellement reçu en FCFA, ou bloquer l'encaissement en devise en attendant.

### 3.7 Trois limites à lever en même temps

- **Deux prestataires ne peuvent pas avoir le même numéro de facture** : le contrôle doit porter sur « prestataire + numéro ».
- **Un bon ou une facture prestataire ne peut pas dépasser 99 999 999 F** : au-delà, l'enregistrement échoue.
- **Le taux de TVA (18 %) est écrit à 9 endroits** : à mettre une seule fois, dans les paramètres.

---

## 4. Processus par processus

### 4.1 Proforma et vente

*Colonne « Aujourd'hui » revue le 20/12/2026 (code actuel et base de test).*

| Pratique courante | Aujourd'hui | À faire |
|---|---|---|
| Le devis a une date de validité | Non. À la place, un brouillon de plus de 30 jours est archivé automatiquement, sans trace dans l'historique ; une proforma « Envoyée » n'expire jamais ; le PDF n'indique aucune validité | **Fait (20/12/2026)** : date « valable jusqu'au » (30 jours par défaut) imprimée, prolongation tracée, archivage à l'expiration avec motif dans l'historique |
| Un devis accepté ne change plus, on fait une nouvelle version | En partie : bloquée dès un encaissement, une facture normalisée ou un bon de commande ; l'historique garde désormais l'ancienne version complète (lignes comprises). Mais une proforma validée sans pièce reste modifiable, sans numéro de version | **Fait (20/12/2026)** : numéro de version (v2, v3…) dès qu'une proforma envoyée ou validée change, motif obligatoire, revalidation, PDF des anciennes versions |
| Conditions de paiement avec échéances | Un seul pourcentage d'acompte (0, 50, 60, 70, 80 ou 100 % sur la base de test) ; le PDF écrit « acompte à la commande, solde sur rapport d'exécution », sans date | **Fait (20/12/2026)** : échéancier en tranches (commande, X jours après validation, fin de prestation + X jours, date fixe), retards à l'écran et le matin, état « Encaissements attendus » |
| Fiche client complète | Nom, adresse, téléphone, e-mail (19 clients sur 119 sans e-mail) | **Fait (20/12/2026)** : type, IFU (sans doublon), RCCM, secteur, ville, remarques, plusieurs contacts dont un principal, délai de paiement habituel repris sur les nouvelles proformas ; IFU et RCCM sur le PDF. Rien d'obligatoire sauf le nom. Base du futur suivi commercial (CRM) |
| Remise encadrée | Libre et sans plafond (un pourcentage peut dépasser 100 %) ; peu utilisée (5 proformas, de 5 à 20 %) | **Fait (20/12/2026)** : réglages dans Paramètres → Rôles (seuil d'accord 10 %, plafond 30 %, prix baissés sous le catalogue comptés) ; au-dessus du seuil, motif et accord d'un responsable avant envoi ou validation (PDF marqué « projet ») ; droits « Accorder une remise hors limite » et « Approuver les remises » par rôle. 61 lignes sur 966 étaient vendues sous le prix du catalogue |
| Motif de perte | Non. Les 246 proformas archivées (sur 366) n'ont jamais été validées : ce sont des brouillons archivés automatiquement après 30 jours, sans motif ni trace. L'annulation (19) se fait aussi sans motif | **Fait (20/12/2026)** : motif demandé à l'archivage et à l'annulation (prix trop élevé, délai, concurrent retenu avec son nom, sans réponse du client, projet abandonné ou reporté, erreur ou doublon, autre avec précision) ; pas de motif pour ranger une proforma soldée ; l'archivage automatique note « sans réponse du client » ; motif effacé si la proforma est reprise (l'historique le garde) ; répartition par motif sur la liste (cartes « Annulée » / « Archivée ») et colonne dans l'export Excel. Les 265 anciennes restent « non renseigné » |

### 4.2 Facture normalisée

Aujourd'hui, elle est faite ailleurs, puis jointe en fichier. La date d'émission est obligatoire, mais le numéro et le montant sont facultatifs, et le montant n'est pas comparé à la proforma.

- **Étape simple** : rendre le numéro et le montant obligatoires, et signaler tout écart avec la proforma. **Fait (20/12/2026), avec lecture automatique** : la facture normalisée (PDF e-MECeF) déposée sur la proforma ou à l'encaissement est lue (référence, date, émetteur et IFU, client et IFU, numéro de proforma, total, TVA, mode de paiement, code MECeF, AIB déjà payé) ; refus si l'IFU de l'émetteur n'est pas celui de l'entreprise ou si la facture est déjà jointe ; avertissements (autre proforma, autre client, montant, TVA) ; numéro, montant et date pris du document et verrouillés ; au journal de caisse, la proforma indiquée sur la facture est choisie d'office. Scan ou photo : saisie à la main, numéro et montant obligatoires. Même lecteur réutilisable plus tard pour les factures des prestataires.
- **Étape complète** : émettre la facture depuis l'application, par la liaison que l'administration fiscale propose aux logiciels d'entreprise (e-MECeF). Elle évite une double saisie, mais demande un compte, un jeton et une validation de leur part.
- **Avoir** : prévoir l'avoir qui annule ou réduit une facture déjà émise. Sans lui, la seule solution est de modifier la proforma.

### 4.3 Encaissement

| Pratique courante | Aujourd'hui | À faire |
|---|---|---|
| Reçu numéroté remis au client | Non | **Reçu d'encaissement** PDF, montant en lettres |
| Retenue faite par le client (AIB, TVA) | Non prévue : la proforma reste « non soldée » | Champ « retenue » avec attestation jointe |
| Acompte non encore facturé | Confondu avec un paiement | Solde d'avance par client |
| Relance par paliers de retard | Rappel sur facture jointe | Niveaux (J+7, J+15, J+30) avec lettre type |

### 4.4 Achats, bons et factures prestataires

| Pratique courante | Aujourd'hui | À faire |
|---|---|---|
| Comparer commande, livraison et facture | Très proche : pièces exigées, montant égal au bon | Accepter un écart expliqué, et la livraison partielle |
| Facture détaillée | Un seul montant | HT, TVA, AIB retenu, net à payer |
| Fiche prestataire | Pas d'IFU ni de compte bancaire en champ | IFU, RCCM, banque, numéro Mobile Money ; tout changement de compte validé par une 2e personne. **IFU fait (20/12/2026)** : champ IFU sur la fiche (unique) ; à chaque facture normalisée lue, la fiche client ou prestataire est proposée à la mise à jour (IFU, téléphone, adresse, e-mail ; remplacement d'une valeur réservé au droit de modifier la fiche) ; reste RCCM, banque, Mobile Money et double validation |
| Saisie de la facture prestataire | À la main | **Fait (20/12/2026)** : la facture normalisée déposée est lue (référence, date, total, AIB déjà payé, prestataire et IFU) ; refus si elle n'est pas au nom de l'entreprise, si elle est déjà enregistrée ou si le montant ne correspond pas au bon ; prestataire reconnu par son IFU, sinon noms ressemblants proposés ou fiche préremplie à créer ; bon de commande du même montant proposé d'office ; référence, date et montant verrouillés. Scan ou photo : saisie à la main |
| Comparer plusieurs offres | Non | Demande de prix au-delà d'un seuil |
| Corriger un bon validé | Répartition figée | Répartition modifiable tant que rien n'est payé |

Le changement de coordonnées bancaires est l'une des fraudes les plus courantes : la double validation est peu coûteuse et très utile.

### 4.5 Budget

C'est le point fort. Trois compléments :

- **Trois colonnes partout** : prévu, engagé (bons signés), payé. Le disponible est égal au prévu moins l'engagé moins le payé.
- **Budget annuel par département**, avec comparaison au réel chaque mois.
- **Une seule ligne au journal** pour un paiement réparti sur plusieurs lignes de budget. Aujourd'hui, un virement sur 3 lignes crée 3 écritures, ce qui gênera le rapprochement avec la banque.

### 4.6 Caisse, banque et Mobile Money

| Pratique courante | Aujourd'hui | À faire |
|---|---|---|
| Comptage de la caisse en fin de journée | Non | **Arrêté de caisse** : billets comptés, écart, deux signatures, PDF |
| Rapprochement bancaire | Non | Import du relevé, association automatique par montant et référence |
| Transfert entre caisses distinct | Compté comme une dépense et une recette | Marquer les transferts pour les exclure des totaux |
| Chaque sortie a une catégorie | 3 895 sorties sur 3 900 sans catégorie (test) | Catégorie obligatoire, et reprise en lot de l'historique |
| Frais bancaires et Mobile Money à part | Mélangés au montant | Champ « frais » séparé |

### 4.7 Clôture du mois

Rien n'empêche aujourd'hui d'ajouter une écriture datée d'un mois déjà transmis au comptable. Odoo utilise une **date de verrouillage** : rien ne peut être ajouté ou changé avant cette date, sauf exception accordée par un administrateur, limitée dans le temps et tracée.

À faire : une page « Clôture du mois » avec les points à vérifier (caisses comptées, banques rapprochées, pièces manquantes, factures en attente), puis le verrouillage.

### 4.8 Taxes

- Aucune page ne donne la TVA encaissée, la TVA payée et le solde à déclarer.
- L'AIB retenu sur un bon est calculé, mais l'application ne retient pas que cette somme reste **due à l'État**.

À faire : un état mensuel de TVA et un état mensuel d'AIB par prestataire (nom, IFU, base, retenue), exportables. Ils dépendent du détail des factures prestataires (4.4).

### 4.9 Comptabilité générale

Plan de comptes, grand livre, balance, bilan et compte de résultat n'existent pas. **Je déconseille de les développer** : c'est long, réglementé, et les logiciels spécialisés le font déjà.

À faire : associer chaque catégorie, caisse et taxe à un numéro de compte, puis exporter chaque mois les écritures équilibrées au format du logiciel du comptable.

### 4.10 Chiffres de direction

Deux pages peuvent aujourd'hui donner deux résultats différents :

- **Chiffre d'affaires** : compté TTC, à la date de création de la proforma ; le classement des produits est en HT.
- **Marge** : « encaissé moins dépensé » sur le tableau de bord, « HT moins dépensé » dans la rentabilité par campagne.
- **Recettes et dépenses** des statistiques : elles incluent les transferts entre caisses et les dépenses annulées.
- **Archivage** : une proforma archivée sort du chiffre d'affaires et des créances. Sur la base de test, aucune proforma archivée n'a d'encaissement, donc pas d'effet visible. Mais archiver une vente en cours la ferait disparaître des chiffres : à interdire tant qu'il reste un montant à recevoir.

À faire : une définition unique, affichée sous chaque chiffre. Proposition : chiffre d'affaires **HT**, à la **date de validation** ; marge = chiffre d'affaires HT moins dépenses engagées ; trésorerie présentée à part.

Point à régler avant : sur la base de test, **94 proformas validées, payées ou soldées sur 99 n'ont pas de date de validation** (elle n'est enregistrée que depuis peu). Il faudra la compléter, par exemple avec la date de création pour les anciennes.

---

## 5. Documents et états à produire

**Existent déjà.** PDF : proforma, bon de commande, budget. États : journal de caisse (Excel), trésorerie de la semaine, suivi budgétaire, dépenses par département et par catégorie, statistiques des proformas.

| Document ou état | Pour qui | Priorité | Données prêtes ? |
|---|---|---|---|
| Reçu d'encaissement | Client | 1 | Oui |
| Pièce de caisse (décaissement) avec signatures | Caissier, bénéficiaire | 1 | Oui |
| Créances par ancienneté (0-30, 31-60, 61-90, +90 jours) | Direction | 1 | Oui |
| Dettes prestataires par ancienneté | Comptable | 1 | Oui |
| Relevé de compte client | Client | 1 | Oui |
| Relevé de compte prestataire | Prestataire | 1 | Oui |
| Arrêté de caisse | Caissier, comptable | 2 | Comptage à créer |
| État de rapprochement bancaire | Comptable | 2 | Relevé à importer |
| Prévision de trésorerie à 30, 60 et 90 jours | Direction | 2 | Entrées faites (« Encaissements attendus », 20/12/2026) ; sorties à ajouter |
| Rapport mensuel de direction (2 pages) | Direction | 2 | Après 4.10 |
| État mensuel de TVA | Comptable | 3 | Détail des factures à créer |
| État mensuel d'AIB et attestation de retenue | Comptable, prestataire | 3 | Détail des factures à créer |
| Export des écritures comptables | Comptable | 3 | Numéros de compte à créer |
| Bordereau de livraison | Prestataire | 3 | Oui |

Tous les documents doivent partager la même présentation : en-tête, numéro continu par année, auteur, date, zone de signatures.

Cinq cartes de la page Rapports sont affichées mais inactives : ventes à percevoir, achats fournisseurs, rapport employés, top produits et clients, campagnes en cours. Les deux premières correspondent aux états par ancienneté ci-dessus.

---

## 6. Feuille de route proposée

| Étape | Contenu | Taille | État |
|---|---|---|---|
| **1. Fiabiliser** | Les défauts de la partie 3, avec des tests automatiques sur ces règles | Petite | Défauts corrigés ; **tests automatiques faits (21/12/2026)**, lancés en local (`pnpm test`) ; avant chaque déploiement : proposé au DevOps |
| **2. Documents du quotidien** | Reçu, pièce de caisse, relevés de compte, créances et dettes par ancienneté | Moyenne | **Fait** |
| **3. Chiffres justes** | Définitions uniques, transferts exclus, catégories obligatoires | Petite | **Fait** ; anciennes dépenses à classer dans « Dépenses par catégorie » |
| **4. Contrôle et clôture** | Arrêté de caisse, rapprochement, clôture du mois | Grande | Arrêté et clôture faits ; rapprochement bancaire à faire |
| **5. Vente complète** | Versions, validité, échéancier, retenues client, relances | Moyenne | Ancienne version gardée dans l'historique ; le reste à faire |
| **6. Taxes** | Fiches avec IFU, factures détaillées, états de TVA et d'AIB | Moyenne | À faire, après réponse du comptable (partie 7) |
| **7. Liaisons** | Export comptable, puis facture normalisée émise depuis l'application | Grande | À faire, après réponse du comptable |

L'étape 1 passe avant tout : un beau rapport tiré d'un solde faux reste faux. L'étape 2 apporte le plus au quotidien pour peu d'effort, car les données existent déjà.

---

## 7. À confirmer avec le comptable

1. Dates limites mensuelles de déclaration de la TVA et de l'AIB.
2. Taux d'AIB selon la situation du prestataire. L'application applique toujours 3 %. Selon la presse, un prélèvement de 5 % s'applique aux personnes non enregistrées et, depuis le 07/09/2026, aux sociétés dont l'IFU est désactivé. Vérifier l'IFU d'un prestataire avant de le payer devient donc utile.
3. Logiciel comptable utilisé et format d'import accepté.
4. Durée légale de conservation des pièces. Une source indique 10 ans pour les factures. Les fichiers joints doivent alors être sauvegardés hors du serveur.
5. Chiffre d'affaires : à la validation de la proforma ou à l'émission de la facture normalisée ?
6. Les clients retiennent-ils l'AIB ou la TVA sur vos factures ?

---

## 8. Sources

- Odoo, [liste des états comptables](https://www.odoo.com/documentation/19.0/applications/finance/accounting/reporting.html)
- Odoo, [clôture et dates de verrouillage](https://www.odoo.com/documentation/19.0/applications/finance/accounting/reporting/year_end.html)
- Odoo, [contrôle commande, livraison, facture](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/purchase/manage_deals/control_bills.html)
- Odoo, [factures clients et relances](https://www.odoo.com/documentation/19.0/applications/finance/accounting/customer_invoices.html)
- Odoo, [rapprochement bancaire](https://www.odoo.com/documentation/19.0/applications/finance/accounting/bank/reconciliation.html)
- Bénin, AIB : [article de presse du 07/09/2026](https://beninwebtv.bj/recouvrement-de-laib-au-benin-ce-qui-change-a-partir-de-ce-lundi-7-septembre/) (pas un texte officiel)
- Bénin, facture normalisée : [Edicom](https://edicomgroup.com/fr/blog/facture-electronique-benin-systeme-facture-normalisee), [VATupdate](https://www.vatupdate.com/2026/08/11/benin-e-invoicing-e-reporting-country-booklet/) (résumés de recherche seulement ; la seconde page n'a pas pu être relue en entier)

---

## Annexe — où se trouvent les défauts (pour le développeur)

| Point | Emplacement |
|---|---|
| 3.1 | `app/api/cash-journal/recalculate/route.ts` ; `recordCashMovement` et `assertSoldeSuffisant` dans `lib/cashJournal.ts` |
| 3.2 | `GET` de `app/api/cash-journal/route.ts` |
| 3.3 | `updateFacture` et `modifierAvecDroits` dans `app/api/factures/[id]/route.ts` ; le menu de la liste bloque aussi quand une pièce est jointe, le bouton de la fiche non (`app/(main)/facture/[id]/page.tsx`) |
| 3.4, 3.5, 3.6 | `app/api/factures/[id]/paiements/route.ts` |
| 3.7 | `FactureFournisseur.reference` et les montants `Decimal(10, 2)` dans `prisma/schema.prisma` ; taux de TVA dans `lib/commandeFournisseurCalc.ts`, les routes `factures` et les formulaires |
| 4.10 | `app/api/statistiques/route.ts`, `app/api/dashboard/route.ts` |

Voir aussi [dette-technique.md](dette-technique.md), points 1, 3, 5, 9 et 12.
