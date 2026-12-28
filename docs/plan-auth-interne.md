# Plan : connexion gérée par Proforma (fin de Clerk)

Proforma n'utilise plus Clerk : comptes, mots de passe et sessions sont dans sa propre base. CampTrack
a déjà sa connexion interne : il n'est pas concerné.

## Décisions

- **Mots de passe actuels** : repris de Clerk (export des utilisateurs, mots de passe chiffrés en bcrypt). Chacun se connecte avec son mot de passe habituel. Un compte sans mot de passe dans l'export reçoit un mot de passe provisoire de l'admin.
- **Mot de passe oublié** : l'admin seul. Il remet un mot de passe provisoire depuis Utilisateurs ; l'utilisateur doit le changer à la connexion suivante. Pas d'e-mail.
- **Durée de connexion** : 7 jours sans venir → déconnecté. Tant qu'il utilise l'appli, il reste connecté.
- **Compte « connexion sans expiration »** (agent IA, agent-ia@reseaupub.com) : case cochée par l'admin sur le compte. La session dure 1 an et se renouvelle. Plus de code envoyé par e-mail sur un nouvel appareil (c'était Clerk).
- **Compte désactivé** ou **mot de passe changé / remis par l'admin** : toutes ses sessions sont coupées tout de suite.
- **Deux bases (test et production)** : chacune a ses comptes et ses mots de passe. L'import Clerk se fait une fois dans chaque base.

## Comment ça marche

- Connexion : e-mail + mot de passe, vérifiés par Proforma (bcrypt). Trop d'essais ratés → attente de 15 minutes.
- Session : une ligne en base (`SessionUtilisateur`) et un cookie sécurisé (httpOnly, signé). Le cookie porte aussi les sections autorisées, pour le contrôle par page. Il est réémis régulièrement avec les sections à jour.
- Les identifiants des comptes ne changent pas (ceux de Clerk sont gardés) : aucune donnée liée aux utilisateurs n'est touchée.
- `auth()` interne avec la même forme que celle de Clerk (`{ userId }`) : les routes changent seulement leur import.

## Étapes

1. **Préparation (Clerk toujours actif, rien ne change pour les utilisateurs)**
   - Base : mot de passe chiffré, « doit changer son mot de passe », « connexion sans expiration », dernière connexion ; table des sessions.
   - Outils : chiffrement et vérification des mots de passe, sessions, limitation des essais. Avec tests.
   - Script d'import de l'export Clerk (`scripts/importer-mots-de-passe-clerk.ts`) : dit combien de comptes ont été repris et lesquels n'ont pas de mot de passe.
   - → déployer, puis lancer l'import sur la base de production (DevOps).
2. **Bascule**
   - Page de connexion de Proforma (même présentation) ; déconnexion ; « Changer mon mot de passe » ; changement obligatoire après un mot de passe provisoire.
   - Middleware, routes, menu, paramètres : `auth()` / utilisateur interne au lieu de Clerk.
   - Utilisateurs (admin) : création avec mot de passe, « Remettre un mot de passe provisoire », case « connexion sans expiration », sessions coupées à la désactivation.
   - Plus de synchronisation Clerk au démarrage (`instrumentation.ts`).
   - Tests de bout en bout : connexion par le formulaire au lieu de Clerk.
3. **Nettoyage**
   - Retrait des paquets `@clerk/*` et des variables Clerk ; nouvelle variable `AUTH_SECRET` (DevOps).
   - Documentation et historique.

## À faire par le DevOps (production)

- Étape 1 : après le déploiement, lancer l'import avec l'export Clerk sur la base de production.
- Étape 2 : ajouter `AUTH_SECRET` (longue chaîne aléatoire) avant de déployer la bascule.
- Étape 3 : retirer les variables Clerk.
