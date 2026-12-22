# Plan — application installable (PWA), notifications sur l'appareil, téléphone et tablette

Branche `feature/pwa` (partie de `review_code`, 22/12/2026). Rien ne part en production sans l'accord du
DevOps.

## 1. Objectif

- L'application s'installe comme une vraie application : icône sur l'écran d'accueil (téléphone,
  tablette) ou sur le bureau (PC), plein écran, sans barre du navigateur.
- Les notifications arrivent sur l'appareil même quand l'application est fermée. Un appareil éteint
  ou sans réseau les reçoit dès qu'il se rallume ou retrouve le réseau (gardées 24 h).
- Tout est utilisable sur tablette ; tout est aussi accessible sur téléphone (CRM, notifications et
  validations, proformas, caisse, rapports, paramètres). Sur PC, on corrige les pages qui s'affichent mal.
- Simple à utiliser : gros boutons au doigt, menu adapté à chaque écran.

## 2. Décisions (22/12/2026)

| Question | Retenu |
|---|---|
| Navigation sur téléphone | Barre du haut (menu, titre, cloche) + barre de raccourcis en bas (selon le rôle) + « Plus » qui ouvre le menu complet |
| Navigation sur tablette et PC | Le menu latéral actuel, gardé, adapté (replié en icônes sur tablette en hauteur) |
| Sans réseau | Page « pas de réseau » claire, reprise automatique au retour du réseau ; aucune donnée client gardée sur l'appareil |
| Pages sur téléphone | Toutes (CRM, notifications et validations, proformas, caisse, rapports, paramètres) |

## 3. Étapes

**Étape 1 — Application installable**
- Fiche de l'application (nom, couleurs, icônes, raccourcis « Ma journée », « Agenda », « Nouvelle
  proforma »), icônes pour Android, iPhone / iPad et PC.
- Service d'arrière-plan (service worker) : page « pas de réseau », fichiers de l'application gardés pour
  un démarrage rapide, réception des notifications. Aucune donnée (clients, montants) mise en cache.
- Bouton « Installer l'application » (Android, PC) et mode d'emploi pour iPhone / iPad (Partager → Sur
  l'écran d'accueil).

**Étape 2 — Notifications sur l'appareil (notifications « push »)**
- Chaque personne active les notifications sur chacun de ses appareils (page Notifications), avec un
  bouton « Envoyer un essai ».
- Toutes les notifications de la cloche partent aussi sur les appareils de la personne : même point
  d'entrée que la cloche et l'e-mail (`lib/notifications/notifier.ts`), donc budgets, proformas, rappels
  du CRM, résumé du matin… Toucher la notification ouvre la bonne page.
- Pastille du nombre de non-lues sur l'icône de l'application (quand l'appareil le permet).
- iPhone / iPad : notifications seulement une fois l'application installée sur l'écran d'accueil
  (iOS 16.4 ou plus récent).

**Étape 3 — Coque téléphone et tablette**
- Téléphone : barre du haut, barre de raccourcis en bas, menu complet en panneau ; marges réduites ;
  zones sûres (encoche, barre de geste).
- Tablette : menu replié en icônes en hauteur, ouvert en largeur ; couche tactile (boutons et champs de
  44 px) étendue des pages Clients à toute l'application.

**Étape 4 — Revue des pages, par ordre de priorité**
1. CRM (déjà adapté à la tablette) : vérification au téléphone.
2. Notifications, demandes de budget (liste, détail, valider / refuser).
3. Proformas : liste (tableau → cartes sur téléphone), détail, création et modification.
4. Caisse, tableau de bord et rapports, statistiques, fournisseurs, produits, commerciaux, paramètres.
5. Pages qui s'affichent mal sur PC (liste à donner).

**Étape 5 — Essais et mise en production**
Essais sur un vrai téléphone Android, un iPhone, une tablette et un PC ; contrôle « PWA » du navigateur.

## 4. Pour le DevOps, avant la mise en production

- Le site doit être servi en HTTPS (obligatoire pour l'installation et les notifications).
- Trois réglages à ajouter dans le `.env` du serveur : `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUJET` (clés des notifications, générées une fois ; à garder : les changer oblige chacun à
  réactiver les notifications).
- Le fichier `/sw.js` ne doit pas être gardé en cache par un serveur intermédiaire (sinon les mises à
  jour de l'application tardent).
- Rappels déjà connus : volume pour `stockage-prive` (captures), taille des envois ≥ 10 Mo.
