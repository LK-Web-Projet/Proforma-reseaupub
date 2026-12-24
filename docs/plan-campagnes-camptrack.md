# Plan — une proforma validée crée ses campagnes dans Camptrack

Réflexion du 23/12/2026. Décidé le 23/12/2026 : **une campagne par service**. Étape 1 faite (lien produit →
service, migration `20261227100000_produits_services_campagne` à appliquer) ; le reste n'est pas codé. Rien ne part en production sans l'accord
du DevOps, et les deux applications (Proforma et Camptrack) sont concernées.

## 1. L'idée

1. Chaque **produit** de Proforma est relié une fois pour toutes à un **service** de Camptrack. Par exemple :
   « Tuktuk publicitaire » → « Tricycle publicitaire ».
2. Quand une proforma est **validée**, chaque service concerné devient une **campagne** dans Camptrack,
   sans rien ressaisir. On y reprend :
   - le nom de la campagne et le client ;
   - la quantité (celle des produits reliés à ce service) ;
   - le nombre de prestataires et la durée ;
   - la date, si elle est connue.
3. Si la date n'est pas connue, la campagne arrive dans Camptrack **« à planifier »**. Il ne reste qu'à
   donner la date de début ; la date de fin se calcule avec la durée.
4. Les **clients** viennent de Proforma. Camptrack ne garde qu'une simple copie (nom et identifiant
   Proforma), pour ses écrans et ses rapports.

## 2. Ce qui existe déjà

**Dans Proforma**
- À la validation, on demande déjà le **nom de la campagne** et **au moins un service**. Les deux sont
  obligatoires.
- La liste des services est une **copie de celle de Camptrack**, avec les mêmes identifiants. Elle est
  relue toute seule toutes les 10 minutes (Paramètres → Services de campagne). Il n'y a donc **aucune
  correspondance à inventer** entre les deux listes.
- Chaque ligne d'une proforma a une **quantité** et une **durée** (nombre + jour, semaine, mois ou
  heure). Mais la durée n'est remplie que si elle est « appliquée » au prix.
- La fiche d'une proforma sait déjà lire les campagnes Camptrack qui lui sont liées (encadré des campagnes).
- La connexion à Camptrack est déjà réglée : adresse et clé d'accès dans les réglages du serveur.

**Dans Camptrack**
- Une campagne a déjà presque tous les champs utiles :
  - la proforma liée et le service ;
  - la quantité du service et le nombre de prestataires ;
  - le client, le type (masse ou proximité) et le statut « Planifiée ».
- Le numéro (RP-CAMP-2026-0001) est donné tout seul.
- Le formulaire de création **exige déjà une proforma**. Il reprend son nom de campagne et son service,
  et dit « créez une campagne par service » quand elle en a plusieurs.
- Le statut se déduit des dates : avant le début « Planifiée », pendant « En cours », après « Terminée »
  (clôture automatique).
- Les clés d'accès entre applications ont des droits. Proforma a aujourd'hui une clé en lecture seule
  (campagnes et services).

## 3. Ce qui manque (les limites d'aujourd'hui)

| Manque | Où | Pourquoi ça bloque |
|---|---|---|
| Lien produit → service | Proforma | Rien ne dit aujourd'hui que « Tuktuk publicitaire » est du « Tricycle publicitaire ». Les produits n'ont aucun lien avec les services. |
| Créer une campagne depuis une autre application | Camptrack | Proforma ne peut que **lire** les campagnes. Il n'y a pas d'entrée pour en créer. |
| Campagne sans date | Camptrack | Date de début et date de fin sont **obligatoires** et servent partout (environ 500 endroits : statut, clôture automatique, paiements, calendrier, rapports). |
| Durée | Camptrack | Aucun champ « durée » : elle n'existe qu'à travers les deux dates. |
| Lieu | Camptrack | Un lieu est obligatoire pour toute campagne. Proforma ne connaît pas les lieux. |
| Gestionnaire | Camptrack | Toute campagne a un gestionnaire, un compte Camptrack. Il faut savoir lequel mettre. |
| Client | Camptrack | Les clients Camptrack sont une liste à part, sans lien avec Proforma. L'adresse e-mail y est unique, ce qui peut gêner. |
| Durée sur la proforma | Proforma | La durée d'une ligne n'est saisie que si elle compte dans le prix. Sinon il faudra la demander. |
| Camptrack injoignable | Les deux | La validation d'une proforma ne doit **jamais** échouer parce que Camptrack ne répond pas. |

## 4. Comment ça marcherait

### 4.1 Relier les produits aux services (Proforma)
- Page **Produits** : une colonne « Service Camptrack ». On choisit dans la liste des services, ou on
  laisse « aucun ».
- Un produit va vers **un seul** service. Plusieurs produits peuvent aller vers le même service (Tuktuk
  1 mois, Tuktuk 2 semaines → Tricycle publicitaire).
- Les produits sans service (impression, création graphique, frais…) ne créent aucune campagne.

### 4.2 À la validation de la proforma (Proforma)
La fenêtre de validation actuelle (nom + services) s'agrandit :
- **Services** : cochés d'office d'après les produits de la proforma. On peut toujours en ajouter ou en
  retirer.
- **Une campagne par service et par durée** (décidé le 23/12/2026) : Tuktuk 1 mois + Tuktuk 2 semaines =
  deux campagnes « Tricycle publicitaire », une de 1 mois et une de 2 semaines.
- Pour **chaque campagne à créer**, une ligne avec :
  - la **quantité** : somme des quantités des produits reliés à ce service et à cette durée, modifiable ;
  - le **type** : masse ou proximité, **obligatoire** (décidé le 23/12/2026) ;
  - le **nombre de prestataires**, toujours modifiable, pré-rempli selon un réglage du service (décidé le
    23/12/2026) :
    - « 1 prestataire par unité » (tuktuk, tricycle…, la plupart des services) : égal à la quantité ;
    - « nombre à part » (flyers : 1 000 flyers, mais 2 personnes pour les distribuer) : laissé vide, à
      saisir.

    Ce réglage se fait dans Paramètres → Services de campagne, avec un interrupteur par service. Par
    défaut : « 1 prestataire par unité ». Il est gardé dans Proforma : la mise à jour de la liste depuis
    Camptrack ne l'efface pas.
  - la **durée** : reprise de la ligne de la proforma si elle y est (2 semaines, 1 mois, 3 mois, 5 jours…),
    sinon à renseigner (nombre + jours, semaines ou mois) ;
  - la **date de début** : facultative. Si elle est donnée, la date de fin s'affiche (début + durée). Si
    elle est vide, la campagne sera « à planifier ».
- Le nom de chaque campagne est composé tout seul : **« Nom de la campagne (Service) »**.
  Exemple : « Campagne Rentrée 2027 SOBEBRA (Tricycle publicitaire) ». Quand un même service revient avec
  deux durées, la durée s'ajoute : « … (Tricycle publicitaire) — 1 mois » et « … — 2 semaines ».

### 4.3 L'envoi vers Camptrack
- Proforma garde, pour chaque campagne à créer, une **fiche d'envoi** :
  - service, quantité, prestataires, durée, date ;
  - état : à envoyer, envoyée, en erreur ;
  - numéro de la campagne Camptrack une fois créée.
- La validation enregistre ces fiches puis les envoie. Si Camptrack ne répond pas, la proforma est quand
  même validée : l'envoi est **refait tout seul** (tâche planifiée), et un bouton « Renvoyer » existe sur la
  fiche de la proforma.
- **Jamais de doublon** :
  - chaque envoi porte une clé unique (proforma + service + n° de ligne). Camptrack qui reçoit deux fois la
    même clé renvoie la campagne déjà créée ;
  - si une campagne a déjà été créée **à la main** pour cette proforma et ce service, on la relie au lieu
    d'en créer une autre.
- La fiche de la proforma affiche ses campagnes : « Tricycle publicitaire — à planifier », puis
  « RP-CAMP-2027-0012 — Planifiée ».

### 4.4 La campagne « à planifier » (Camptrack)
Deux façons de faire :

| | Option A — liste « Campagnes à planifier » (**conseillée**) | Option B — rendre les dates facultatives |
|---|---|---|
| Principe | Une liste à part, en haut de la page Campagnes, avec tout ce qui vient de Proforma. Un bouton **« Planifier »** demande la date de début ; la vraie campagne est alors créée (fin = début + durée). | Une campagne peut exister sans dates. |
| Risque | Aucun sur l'existant : statut, clôture automatique, paiements, calendrier et rapports ne voient que des campagnes datées. | Il faut revoir environ 500 endroits qui supposent des dates. Gros risque d'erreurs (paiements, clôture). |
| Ce qu'on voit | Badge « À planifier », puis « Planifiée » dès que la date est donnée (si elle est dans le futur). | Statut « Planifiée » sans dates. |

Avec une date connue dès la validation, la campagne est créée directement. Son statut se déduit des dates
comme aujourd'hui (« Planifiée » si elle commence plus tard).

### 4.5 La durée
- Elle est gardée sur la campagne Camptrack (nouveau champ facultatif « durée prévue » + unité). Elle sert
  au calcul de la date de fin, à l'affichage, et plus tard au renouvellement.
- Calcul (décidé le 23/12/2026) :
  - jours → ce n'est **pas une période** mais un **nombre de jours de déploiement**, qui ne se suivent pas
    forcément (5 jours répartis sur 1 mois, dimanche possible). On garde ce nombre sur la campagne
    (« 5 jours prévus »), et la **date de fin n'est pas calculée** : on donne la période (début et fin),
    ou la campagne reste « à planifier » ;
  - semaines → début + 7 × N jours de calendrier ;
  - mois → même jour N mois plus tard (du 10 janvier au 10 février).
- L'unité « heure » de la proforma n'a pas de sens pour une campagne : on demandera la durée.

### 4.6 Les clients
- Camptrack ajoute à sa fiche client l'**identifiant du client dans Proforma**.
- À chaque envoi, Camptrack cherche le client par cet identifiant. S'il ne le trouve pas, il cherche par
  e-mail, puis par nom d'entreprise (sans accents ni majuscules), et relie ce qu'il trouve. Sinon, il crée
  une fiche minimale : nom d'entreprise = nom Proforma, e-mail et téléphone s'ils existent, type
  « externe ».
- Si l'e-mail est déjà pris par une autre fiche Camptrack, la nouvelle fiche est créée sans e-mail,
  plutôt que d'échouer.
- Le nom suit Proforma : renommé dans Proforma, il est repris au prochain envoi.
- Ensuite, dans Camptrack :
  - on ne crée plus de client à la main : on choisit dans les clients Proforma (Proforma a déjà une
    entrée de recherche de clients pour Camptrack) ;
  - une page relie une fois pour toutes les anciens clients Camptrack à leur fiche Proforma.

### 4.7 Lieu et gestionnaire (Camptrack) — décidé le 23/12/2026 : tous deux définis dans Camptrack
- **Lieu** : un lieu « À définir » est créé une fois dans Camptrack et mis par défaut. On le corrige dans
  Camptrack, au moment de planifier ou en modifiant la campagne. Une campagne encore sur « À définir »
  porte un badge pour qu'on ne l'oublie pas.
- **Gestionnaire** : il est choisi dans Camptrack après la création. Proforma n'en envoie aucun.
  - Aujourd'hui, le gestionnaire est obligatoire : c'est le compte qui a créé la campagne. Il n'est
    utilisé qu'à 7 endroits (création, renouvellement, deux notifications, rapport, fiche de la
    campagne). Aucun écran ne permet de le changer.
  - Proposé : le rendre **facultatif** (migration Camptrack). Une campagne venue de Proforma arrive sans
    gestionnaire, avec un badge « Gestionnaire à définir ». On le choisit dans la fenêtre « Planifier »
    ou dans « Modifier la campagne » (nouveau champ).
  - Les deux notifications qui visaient « superviseur, sinon gestionnaire » vont aux responsables des
    campagnes quand il n'y a ni l'un ni l'autre.
- Les responsables des campagnes reçoivent une **notification** dans Camptrack : « Nouvelle campagne à
  planifier : … (proforma PRO-…) ».

### 4.8 Après la création : ce qui suit la proforma
| Dans Proforma | Campagne encore « à planifier » | Campagne « Planifiée » | Campagne « En cours » ou « Terminée » |
|---|---|---|---|
| Nouvelle version (quantité, durée changées) | Mise à jour | Quantité et prestataires mis à jour | Rien ne change ; une note et une notification préviennent |
| Nom ou services changés | Mis à jour ; un service retiré retire sa campagne | Nom mis à jour ; un service retiré → notification, pas de suppression | Notification seulement |
| Proforma annulée | Retirée | Passée « Annulée » s'il n'y a encore aucun prestataire, sinon notification | Notification seulement |
| Payée, soldée | Rien | Rien | Rien |

## 5. Étapes proposées

**Étape 0 — Décisions** (questions du point 7).

**Étape 1 — Proforma : produits reliés aux services** (faite le 23/12/2026)
- Champ « service Camptrack » sur le produit (migration Proforma), colonne et choix sur la page Produits.
- Relier les produits existants (à faire une fois, à la main).

**Étape 2 — Camptrack : clients reliés à Proforma** (faite le 24/12/2026, branche Camptrack
`feature/campagnes-depuis-proforma`)
- Champ « identifiant Proforma » sur le client (migration Camptrack).
- Recherche ou création du client à partir des données Proforma.
- Page pour relier les anciens clients.

**Étape 3 — Camptrack : recevoir les campagnes** (faite le 24/12/2026, même branche ; contrat des entrées :
`docs/INTEGRATION_CAMPAGNES_PROFORMA.md` dans Camptrack)
- Liste « Campagnes à planifier » avec bouton « Planifier » (migration Camptrack), et champ « durée
  prévue » sur la campagne.
- Entrée de création réservée aux applications, avec un nouveau droit « créer une campagne » sur la clé.
  Elle ne crée jamais deux fois la même campagne.
- Pour « Joindre à une campagne existante » : liste des campagnes d'un client pour Proforma, et
  rattachement d'une campagne à une proforma.
- Lieu « À définir » par défaut ; gestionnaire rendu facultatif et choisi dans Camptrack (« Planifier »,
  « Modifier la campagne ») ; badges « à définir » ; notification aux responsables des campagnes.

**Étape 4 — Proforma : la validation crée les campagnes** (faite le 24/12/2026 ; Camptrack a reçu en plus une
recherche de campagnes par numéro ou nom, pour « Joindre »)
- Réglage « 1 prestataire par unité » / « nombre à part » par service (Paramètres, migration Proforma).
- Fenêtre de validation agrandie (point 4.2) : une campagne par service et par durée, type obligatoire.
- Sur la fiche des proformas déjà validées : « Créer dans Camptrack » et « Joindre à une campagne existante ».
- Fiches d'envoi (migration Proforma), envoi, reprise automatique, bouton « Renvoyer », affichage sur la
  fiche de la proforma.

**Étape 5 — Suivi des changements** (point 4.8), des deux côtés.

**Étape 6 — Les clients Camptrack viennent de Proforma** : création manuelle arrêtée, choix dans
les clients Proforma.

**Étape 7 — Essais puis mise en ligne**
- Essais sur les deux applications de test : validation avec et sans date, Camptrack arrêté pendant la
  validation puis relancé, double envoi, proforma modifiée puis annulée.
- Mise en ligne dans l'ordre : **Camptrack d'abord** (il doit savoir recevoir), puis Proforma.
- Côté DevOps : donner le droit « créer une campagne » à la clé de Proforma dans Camptrack, et appliquer
  les migrations des deux bases.

## 6. Ce que chaque application devra faire (résumé)

| Proforma | Camptrack |
|---|---|
| Lien produit → service (page Produits) | Fiche client reliée à Proforma, recherche ou création |
| Fenêtre de validation : quantité, prestataires, durée, date | Liste « à planifier » + bouton « Planifier » |
| Fiches d'envoi, reprise automatique, « Renvoyer » | Entrée de création pour les applications, sans doublon |
| Affichage des campagnes et de leur état sur la proforma | Durée prévue, lieu « À définir », gestionnaire, notification |
| Envoi des changements (version, annulation) | Application des changements selon le statut |
| Recherche de clients pour Camptrack (existe déjà) | Arrêt de la création manuelle de clients |

## 7. Questions à trancher

1. ~~**Nom**~~ : tranché le 23/12/2026, une campagne par service, nommée « Nom de la campagne (Service) ».
2. ~~**Durée**~~ : tranché le 23/12/2026, les jours sont des jours ouvrés (point 4.5).
3. ~~**Prestataires**~~ : tranché le 23/12/2026, réglage par service « 1 prestataire par unité » ou « nombre
   à part », toujours modifiable à la validation (point 4.2).
4. ~~**Type**~~ : tranché le 23/12/2026, demandé à la validation.
5. ~~**Même service, durées différentes**~~ : tranché le 23/12/2026, deux campagnes.
6. ~~**Lieu**~~ : tranché le 23/12/2026, « À définir » par défaut, corrigé dans Camptrack.
7. ~~**Gestionnaire**~~ : tranché le 23/12/2026, choisi dans Camptrack après la création (point 4.7).
8. ~~**Proformas déjà validées**~~ : tranché le 23/12/2026. Sur leur fiche, deux choix :
   - **« Créer dans Camptrack »** : même fenêtre qu'à la validation ;
   - **« Joindre à une campagne existante »** : on choisit une campagne Camptrack déjà créée (du même
     client, sans proforma ou d'une autre), et elle est reliée à cette proforma.

   Camptrack devra donc aussi lister ses campagnes pour Proforma et accepter d'en relier une (étape 3).
9. **Renouvellement** (tuktuk prolongé) : une nouvelle proforma de prolongation doit-elle renouveler la
   campagne existante dans Camptrack, plutôt qu'en créer une nouvelle ? C'est proposé pour plus tard. Le
   choix « Joindre à une campagne existante » couvre déjà une partie du besoin.
10. ~~**Jours**~~ : tranché le 23/12/2026. Une durée en jours est un nombre de jours de déploiement, pas
    forcément à la suite (5 jours sur 1 mois, dimanche compris). Elle ne sert pas à calculer la date de fin :
    on saisit la période. Seules les durées en semaines et en mois donnent une date de fin calculée, qui
    reste modifiable dans Camptrack. Plus tard, Camptrack pourra comparer les jours prévus aux jours
    réellement faits (il a déjà les rapports journaliers).
