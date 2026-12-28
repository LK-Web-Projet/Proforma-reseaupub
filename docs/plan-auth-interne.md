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

1. **Préparation (Clerk toujours actif, rien ne change pour les utilisateurs)** — fait (branche `feature/connexion-interne`)
   - Base : mot de passe chiffré, « doit changer son mot de passe », « connexion sans expiration », dernière connexion ; table des sessions.
   - Outils : chiffrement et vérification des mots de passe, sessions, limitation des essais. Avec tests.
   - Script d'import de l'export Clerk (`scripts/importer-mots-de-passe-clerk.ts`) : dit combien de comptes ont été repris et lesquels n'ont pas de mot de passe.
   - → déployer, puis lancer l'import sur la base de production (DevOps).
2. **Bascule** — faite (même branche, pas encore en production)
   - Page de connexion de Proforma (même présentation) ; déconnexion ; « Changer mon mot de passe » ; changement obligatoire après un mot de passe provisoire.
   - Middleware, routes, menu, paramètres : `auth()` / utilisateur interne au lieu de Clerk.
   - Utilisateurs (admin) : création avec mot de passe, « Remettre un mot de passe provisoire », case « connexion sans expiration », sessions coupées à la désactivation.
   - Plus de synchronisation Clerk au démarrage (`instrumentation.ts`).
   - Tests de bout en bout : connexion par le formulaire au lieu de Clerk.
   - Premier admin d'une base neuve, ou reprise de la main : `scripts/creer-admin.ts` (mot de passe provisoire affiché une fois).
   - Agent IA : `scripts/rattacher-compte-lecture-seule.ts` coche aussi « connexion sans expiration ».
   - Paquets `@clerk/*` retirés dès cette étape (le code ne les utilise plus).
3. **Nettoyage (DevOps)**
   - Retrait des variables Clerk du serveur et de `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` dans `infra/Dockerfile` et `.github/workflows/deploy.yml` (inutilisées, sans danger d'ici là).
   - Fermeture du compte Clerk.

## À faire par le DevOps (production)

- Étape 1 : après le déploiement, lancer l'import avec l'export Clerk sur la base de production.
- Étape 2 : ajouter `AUTH_SECRET` (au moins 32 caractères aléatoires, par exemple `openssl rand -base64 48`) dans le .env du serveur **avant** de déployer la bascule. Sans elle, personne ne peut se connecter.
- Étape 3 : retirer les variables Clerk.

## Ordre de mise en production

1. Déployer l'étape 1 seule (ou la branche entière si l'import peut être lancé juste après le démarrage) : la migration s'applique au démarrage du conteneur.
2. Lancer l'import des mots de passe sur la base de production (essai, puis `--appliquer`).
3. Ajouter `AUTH_SECRET`, puis déployer la bascule.
4. Vérifier : se connecter, se déconnecter, changer son mot de passe ; l'agent IA se connecte et reste connecté.
5. Comptes sans mot de passe repris : l'admin leur donne un mot de passe provisoire (Paramètres → Utilisateurs, clé).
