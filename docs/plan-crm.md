# Plan du CRM — suivi commercial (prospects, devis, relances)

*Établi le 21/12/2026. Suite de la partie 6 de `docs/audit-general-2026-12.md`. Références : HubSpot,
Pipedrive, Zoho CRM, Odoo CRM, Salesforce.*

---

## 1. Principe

- **On garde la table des clients.** Un prospect est un client qui n'a pas encore commandé : même fiche,
  mêmes contacts. On ajoute un **statut** et quelques champs, plus des tables annexes (activités,
  historique).
- **Le devis, c'est la proforma** qui existe déjà : pas de deuxième circuit de devis.
- **Le statut avance tout seul** quand il se passe quelque chose dans l'application (proforma envoyée,
  validée…). Le commercial n'a à le changer à la main que pour les étapes qu'aucune action ne prouve.
- **Chaque prospect a toujours une prochaine action** (règle de Pipedrive) : un appel, un rendez-vous ou
  une relance datés. Sans prochaine action, il est signalé.

## 2. Le fil d'Ariane (étapes du client)

```
Prospect  →  En discussion  →  Devis envoyé  →  Client  →  Fidélisé
                                    ↘ Perdu (motif) — peut être repris
```

| Étape | Signifie | Passage | Comment |
|---|---|---|---|
| **Prospect** | Repéré, pas encore de vrai échange | Création de la fiche | Automatique |
| **En discussion** | Premier échange réel (appel, rendez-vous) ; un devis peut être préparé | Prospect → Discussion | À la main, ou proposé dès le premier appel / rendez-vous noté comme fait |
| **Devis envoyé** | Une proforma lui a été envoyée | → Devis | Automatique quand une proforma passe « Envoyée » (ou part par e-mail) |
| **Client** | A validé au moins une proforma | → Client | Automatique à la première proforma validée (ou payée / soldée) |
| **Fidélisé** | Commande régulièrement | Client → Fidélisé | Automatique à partir de N proformas validées (réglage, voir § 7) |
| **Perdu** | Prospect ou devis sans suite | → Perdu | À la main, motif obligatoire (mêmes motifs que la perte d'une proforma) ; « Reprendre » le remet en discussion |

Règles :
- Un statut gagné ne recule jamais tout seul : un client reste client même si sa proforma suivante est
  perdue. Seul un retour en arrière à la main est possible (droit dédié, motif, historique).
- Un devis perdu sur un **prospect** propose de le marquer « Perdu » ; sur un **client**, rien ne change.
- Chaque changement d'étape est gardé (date, auteur, automatique ou manuel, motif) : c'est ce qui permet
  de mesurer la durée de chaque étape et le taux de transformation.
- Le fil d'Ariane s'affiche en haut de la fiche, étape en cours en couleur, dates de passage au survol.

**Reprise des clients actuels** (base de test, 119 clients) : 70 sans proforma validée → Prospect (ou
Devis envoyé si une proforma est envoyée et encore valable) ; 33 avec une → Client ; 16 avec deux ou plus
→ Fidélisé si le seuil est 2 (6 si le seuil est 3). Historique de reprise noté « reprise du 21/12/2026 ».
Essai de la migration (seuil 3, archivées payées comptées comme ventes) : 70 prospects, 43 clients,
6 fidélisés ; 90 clients reçoivent un commercial attitré.

## 3. Ce qu'on ajoute aux données

**Sur la fiche client**
- `statut` (étape), `statutDepuis` (date).
- **Commercial responsable** (un commercial attitré par client, pris dans la liste des commerciaux).
- **Origine** : recommandation, salon / événement, réseaux sociaux, site web, prospection terrain, appel
  entrant, ancien client, autre (liste gérée dans les paramètres).
- **Potentiel estimé** (montant annuel espéré, facultatif) et **besoin** (texte court) : utiles pour un
  prospect.
- Perte : motif et précision (étape Perdu).

**Tables annexes**
| Table | Rôle |
|---|---|
| **Activités commerciales** | Appel, rendez-vous, e-mail, WhatsApp, visite, note, relance. Chacune est **planifiée** (date, heure, durée, lieu, personne assignée) ou **faite** (date, compte rendu, résultat : joint, pas de réponse, à rappeler, intéressé, pas intéressé). Rattachée au client, éventuellement à un contact et à une proforma. Une même table pour les tâches et le journal, comme Pipedrive : une activité planifiée devient « faite » quand on la coche. |
| **Historique des étapes** | Ancienne et nouvelle étape, date, auteur, automatique ou manuel, motif. |
| **Historique de la fiche** | Champ modifié, ancienne et nouvelle valeur (sur le modèle de la fiche prestataire). |

**Réglages** (Paramètres) : seuil de fidélisation, délai de relance d'un devis sans réponse (jours), liste
des origines.

## 4. Écrans

1. **Ma journée** (accueil du commercial) : activités du jour, en retard, rendez-vous à venir, devis à
   relancer, prospects sans prochaine action ; quelques chiffres (devis en cours, montant attendu, taux
   de transformation du mois).
2. **Pipeline** : colonnes par étape, une carte par prospect ou client (nom, commercial, montant des devis
   en cours, prochaine action, pastille rouge si en retard). Glisser une carte change l'étape quand c'est
   permis (pas vers « Client » sans proforma validée). Filtres : commercial, origine, secteur, ville.
3. **Liste** prospects / clients : mêmes filtres, colonnes choisies, recherche, export Excel.
4. **Fiche client 360°** : fil d'Ariane ; boutons rapides (noter un appel, planifier un rendez-vous,
   ajouter une note, nouvelle proforma) ; fil chronologique unique (activités, proformas, encaissements,
   changements d'étape, modifications de la fiche) ; contacts ; chiffres (CA, dernière commande, reste dû).
5. **Agenda** : rendez-vous et appels planifiés à la semaine, par commercial.
6. **Création rapide d'un prospect** : nom et un moyen de contact suffisent ; alerte si un nom
   ressemblant existe déjà (même recherche que pour les prestataires).

Interface : mêmes composants que le reste de l'application ; tout faisable en deux clics depuis la fiche ;
utilisable sur téléphone (le commercial note son appel en sortant du rendez-vous).

## 5. Automatismes et notifications

- **Rappel d'activité** : à l'heure prévue (cloche + e-mail selon les préférences), au commercial assigné.
- **Résumé du matin** : chaque commercial reçoit ses activités du jour et en retard.
- **Relance de devis** : une proforma envoyée sans réponse depuis X jours crée une activité « Relancer »
  pour son commercial (une seule fois par proforma).
- **Prospect sans prochaine action** depuis X jours : signalé au commercial puis au responsable.
- Passage d'étape automatique sur les événements de la proforma (envoi, validation, annulation,
  archivage).

## 6. Droits et portée

- Droits dans le module « Clients et prospects » des rôles (fait à l'étape 0, plutôt qu'une section à
  part : un prospect est un client) : voir tous les clients et prospects, créer, modifier, changer l'étape
  à la main, faire reculer l'étape, changer le commercial attitré, supprimer (sans proforma ; ses
  activités et contacts partent avec la fiche). Étape 2 : voir les rapports de toute l'équipe, fixer les
  objectifs, importer, gérer les étiquettes, supprimer un contact.
- **Rôles commerciaux** (étape 2) : « DR Commercial » (direction commerciale : toute l'équipe, rapports,
  objectifs, import, réattribution, suppression, validation des proformas, gestion des commerciaux) et
  « Equipe Commercial » (un commercial : ses clients, ses proformas, ses activités ; ni suppression, ni
  rapports d'équipe). Leurs cases restent réglables dans Paramètres → Rôles.
- **Portée** comme pour les proformas : un commercial voit ses prospects et clients (dont il est
  responsable, ou qu'il a créés), sauf droit « tout voir ».
- Données personnelles (contacts, téléphones) : loi béninoise (Code du numérique, APDP) — accès limité par
  la portée, suppression possible d'un contact, durée de conservation à confirmer.

## 7. Décisions

Retenues le 21/12/2026 (propositions ci-dessous, modifiables dans Paramètres → Rôles → Suivi commercial).

| Question | Retenu |
|---|---|
| Seuil « Fidélisé » | 3 proformas validées (6 clients aujourd'hui) ; 2 en ferait 16 |
| Compter sur toute la durée ou sur 12 mois ? | Toute la durée pour entrer ; un fidélisé sans commande depuis 12 mois est signalé « à réactiver », sans changer d'étape |
| Commercial responsable | Pris dans la liste des commerciaux (celle des proformas) ; chaque commercial est relié à son compte utilisateur (page Commerciaux), l'e-mail ne sert plus que tant qu'il n'est pas relié |
| Délai de relance d'un devis | 7 jours |

## 8. Ordre de réalisation

**Étape 0 — Préparer le terrain** (fondations, aucun nouvel écran sauf la fiche client) — **faite le
21/12/2026** sur la branche `feature/crm` (détail dans `HISTORIQUE.md`). Migration à appliquer sur la base
de test. (Les personnes à contacter, d'abord remplacées en bloc, sont gardées une par une depuis l'étape 1.)
1. Données : statut, commercial responsable, origine, potentiel, besoin ; tables activités, historique des
   étapes, historique de la fiche ; réglages.
2. Règle de passage d'étape (une seule fonction, testée) branchée sur les événements de la proforma.
3. Reprise des 119 clients actuels (mesurée d'abord sur la base de test).
4. Droits « CRM » et portée par commercial.
5. Alerte de doublon à la création d'un client ou prospect.
6. Fiche client : fil d'Ariane, commercial, origine ; historique de la fiche.
7. Tests (dossier `tests/`) : passages d'étape, portée, reprise.

**Étape 1 — Fonctions indispensables** — **faite le 21/12/2026** sur `feature/crm` (détail dans
`HISTORIQUE.md`), migration `20261221150000_crm_activites` à appliquer sur la base de test.
1. Activités : noter un appel, planifier un rendez-vous, cocher « fait », fil chronologique de la fiche.
2. Ma journée et rappels (cloche, e-mail, résumé du matin).
3. Pipeline en colonnes et liste filtrable.
4. Création rapide d'un prospect ; relance automatique des devis.

Choix faits en route : une activité « faite » peut proposer tout de suite la prochaine action ; un vrai
échange noté avec un prospect propose « En discussion » (jamais automatique) ; la relance automatique d'un
devis est créée une seule fois par proforma (à 7 h, jours ouvrés), pour le commercial de la proforma, sinon
celui du client, sinon son auteur ; rappels 15 min avant une activité prévue ; résumé du matin à 7 h ; les
rappels et le résumé ne partent qu'avec la minuterie, donc en production seulement.

**Étape 2 — Pilotage** — **faite le 21/12/2026** sur `feature/crm` (détail dans `HISTORIQUE.md`), migration
`20261222100000_crm_pilotage` à appliquer sur la base de test.
Rapports (entonnoir de conversion par étape, taux de transformation et durée du cycle par commercial,
motifs de perte, origines qui rapportent, activité par commercial), prévision pondérée, agenda, étiquettes,
import Excel de prospects, objectifs par commercial.
Ajouts demandés en route : type de client (entreprise, institution / ONG, particulier) obligatoire à la
création ; parcours d'un contact (il quitte le client, devient « ancien contact » avec ses échanges, et peut
être recréé chez un autre client avec le lien « avant chez … ») ; suppression d'un contact réservée à un
droit ; rôles « DR Commercial » et « Equipe Commercial » ; indicateurs sur chaque fiche client.

**Étape 3** — **première partie faite le 21/12/2026** sur `feature/crm` (détail dans `HISTORIQUE.md`),
migration `20261223100000_crm_etape3` à appliquer sur la base de test :
- fusion des doublons (page « Doublons », bouton sur la fiche ; proformas, contacts, activités, historiques
  et étiquettes passent sur la fiche gardée ; l'ancien nom reste reconnu par CampTrack ; droit à part) ;
- relances d'un devis en plusieurs temps (par défaut J+3 appeler, J+7 relancer, J+14 dernière relance et
  prévenir la direction commerciale ; réglable dans Paramètres → Rôles) ;
- tableau de bord commercial : page d'accueil des commerciaux, onglet « Commercial » du tableau de bord.

Ajouts du 22/12/2026 (branche `review_code`, détail dans `HISTORIQUE.md`, migration
`20261224100000_crm_preuves_echanges`) : écrans commerciaux adaptés à la tablette ; WhatsApp ouvert
directement ; traces des appels et WhatsApp lancés depuis l'application ; captures jointes aux échanges ;
niveau de preuve (capture jointe, lancé depuis l'application, déclaré) ; compte rendu obligatoire pour tout
échange fait (sauf « Pas de réponse »), et point sur l'échange au retour de WhatsApp ou d'un appel.

**À faire ensuite (demandé le 22/12/2026, mis de côté pour l'instant)** :
- **Rapport des échanges par jour** : nombre d'échanges faits chaque jour, par commercial et pour
  l'équipe, avec la part prouvée et la part non prouvée (capture jointe / lancé depuis l'application /
  déclaré seulement). Les données existent déjà : il reste à les afficher, dans les rapports et sur le
  tableau de bord commercial.

Reportés à plus tard (décision du 21/12/2026) : e-mails rattachés à la fiche, envoi groupé, modèles de
devis par type de client.
À décider : rappels sur WhatsApp (API officielle WhatsApp Business : compte Meta, numéro dédié, modèles de
messages validés, coût par message ; d'abord aux commerciaux, puis aux clients avec leur accord) ;
agenda du téléphone (lien d'abonnement privé par personne, en lecture, et bouton « Ajouter à mon
agenda » ; la synchronisation dans les deux sens viendrait plus tard).

Chaque étape : base de test d'abord, tests, entrée dans `HISTORIQUE.md`. **Rien n'est mis en
production sans l'accord du DevOps** (les migrations de base partent avec le déploiement).
