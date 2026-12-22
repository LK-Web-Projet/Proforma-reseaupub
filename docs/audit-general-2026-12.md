# Audit général de l'application Proforma — décembre 2026

*Établi le 21/12/2026 sur la branche `review_code`, après les chantiers de l'audit financier (proformas, factures normalisées, factures prestataires). Complète `docs/audit-gestion-financiere.md` (processus financiers) et `docs/dette-technique.md` (fragilités techniques), sans les répéter en détail.*

---

## 1. En bref

- **L'application est en bon état** : la vérification des types et le contrôle du code passent sans erreur sur tout le projet, et toutes les routes du serveur contrôlent désormais les droits. Les défauts graves de l'audit financier (caisse, proforma payée modifiable, doubles encaissements, devises) sont corrigés.
- **Deux régressions trouvées et corrigées pendant cet audit** : l'outil de lecture des PDF manquait dans le fichier de versions de production (le prochain déploiement aurait échoué), et une date s'affichait en anglais (partie 3).
- **Le risque principal n'est plus dans le code, il est autour** : pas de tests automatiques au déploiement, fichiers joints sur le disque du serveur sans sauvegarde vérifiée, 18 failles « élevées » dans des bibliothèques utilisées.
- **Finance** : très au-dessus d'un outil courant sur le budget, les bons de commande et la lecture des factures ; en retard sur le rapprochement bancaire, les avoirs, les états de TVA et d'AIB, l'export comptable.
- **Relation client (CRM)** : les fondations sont là (fiche client complète, contacts, motif de perte, versions). Quatre petits ajouts maintenant éviteront de tout reprendre au moment du chantier CRM (partie 6).

---

## 2. Ce qui a progressé depuis le dernier audit

| Sujet | État |
|---|---|
| Contrôle des droits sur les routes du serveur | **Toutes** les routes (118) le font ; c'était le point 3 de la dette technique |
| Défauts graves de l'audit financier (partie 3) | Corrigés : solde de caisse, journal protégé, proforma payée bloquée au serveur, annulation d'un encaissement, verrou contre les doubles encaissements, devises |
| Proforma | Validité, versions, échéancier, remise encadrée, motif de perte |
| Fiche client | Complète (type, IFU sans doublon, RCCM, contacts, délai habituel) |
| Factures normalisées | Lues automatiquement (100 % sur les exemples), refus des factures d'un autre émetteur et des doublons |
| Factures prestataires | Lues automatiquement, refus si pas au nom de l'entreprise, bon de commande proposé, prestataire reconnu par IFU ou nom ressemblant |
| Fiches client et prestataire | Complétées d'après les factures lues (avec accord) ; historique complet de la fiche prestataire (ajouté le 21/12/2026) |
| Documents du quotidien | Reçu, pièce de caisse, relevés de compte, créances et dettes par ancienneté |
| Contrôle de la caisse | Arrêté de caisse et clôture du mois |

---

## 3. Régressions

### 3.1 Trouvées et corrigées pendant cet audit

1. **Le prochain déploiement aurait échoué.** L'outil de lecture des PDF (ajouté pour les factures normalisées) était inscrit pour l'installation de développement, mais pas dans le fichier utilisé par l'installation de production. La construction de l'image se serait arrêtée. *Corrigé* : seul cet outil a été ajouté au fichier, aucune autre version n'a changé. La cause de fond reste ouverte (partie 4, point I2).
2. **Date en anglais** (« December 7th, 2026 ») dans la fenêtre d'ajout d'une facture prestataire. *Corrigé*.

### 3.2 Vérifications faites

- Vérification des types et contrôle du code sur **tout** le projet : aucune erreur.
- Compilation complète de production : toutes les étapes de contrôle réussies (partie 8).
- Essais réels sur la base de test, relancés : factures prestataires (21/21), mise à jour des fiches (14/14), historique de la fiche prestataire (7/7). Données d'essai supprimées.

### 3.3 Changements de comportement voulus (à connaître, ce ne sont pas des erreurs)

- Une facture normalisée **scannée** (non lisible) exige maintenant son numéro et son montant.
- Une facture normalisée lue : numéro, montant et date ne se modifient plus.
- Une facture prestataire lue : référence, montant, date et prestataire ne se modifient plus.
- L'IFU d'un prestataire n'est plus ajouté à sa fiche sans la case cochée (cochée d'office quand le champ est vide).
- Deux prestataires ne peuvent plus avoir le même IFU.

---

## 4. Ce qui ne va pas

### Grave

**G1. Aucun test automatique au déploiement.**
Le déploiement vérifie seulement que l'application se construit. Plus de 300 contrôles ont été écrits pendant les chantiers (budget, caisse, proformas, factures), mais ce sont des essais temporaires, hors du dépôt. Une modification peut donc casser une règle d'argent (plafond, solde, statut payé) sans que personne ne le voie, comme pour la régression 3.1.
*À faire* : un dossier de tests dans le dépôt avec une commande unique, lancée avec la vérification des types et le contrôle du code avant chaque déploiement.
*Fait le 21/12/2026* : dossier `tests/`, 70 contrôles des règles d'argent (solde de caisse, période clôturée, plafond et dépassement d'une ligne de budget, séparation des tâches, encaissement, échéancier, remise, verrou de la proforma, taxes d'un bon, statut et retard des factures prestataires, double paiement et catégorie CampTrack) et un garde-fou qui refuse toute route du serveur sans contrôle des droits. Commande unique `pnpm verifier` (types, contrôle du code, tests), **lancée à la main en local pour l'instant**. Le lancement automatique par GitHub avant chaque déploiement est **proposé au DevOps** (`docs/proposition-devops-verifications.md`) : le déploiement n'a pas été modifié. Vérifié : en cassant volontairement la règle du solde et celle du plafond, les tests concernés échouent. *Reste* : des scénarios sur une vraie base de test (enchaînements complets), à ajouter au fil des chantiers.

**G2. Les fichiers joints ne sont pas protégés comme des archives comptables.**
Factures, justificatifs, preuves de paiement et RIB sont sur le disque du serveur : pas de sauvegarde automatique vérifiée, perte possible à un redéploiement sans volume, et tout utilisateur connecté peut ouvrir un fichier s'il connaît son adresse. Les factures se conservent 10 ans (point 4 de la partie 7 de l'audit financier).
*À faire* : vérifier le volume et la sauvegarde sur le serveur ; à terme, un stockage en ligne avec des fichiers servis seulement à qui a le droit sur la proforma, le budget ou le bon concerné.

**G3. Sauvegarde de la base à vérifier.**
Un script de sauvegarde existe, mais il ne fait pas partie des tâches automatiques de l'application. Il faut confirmer qu'une sauvegarde quotidienne a bien lieu (formule de l'hébergeur de la base, ou tâche sur le serveur) et qu'une restauration a déjà été essayée.

**G4. Failles connues dans des bibliothèques utilisées.**
44 signalées, dont 18 élevées. Les plus utiles à traiter :
- **Excel** (exports et imports) : la bibliothèque n'a plus de correctif sur le dépôt habituel. La remplacer, ou prendre la version de l'éditeur.
- **Envoi d'e-mails** : version 7, corrigée en version 9.
- Les autres viennent surtout du cadre de l'application (traitement d'images, styles) et se corrigent en le mettant à jour.

### Important

**I1. Comptes de connexion communs au test et à la production.** La base de test est séparée, mais le service de connexion est le même : un essai qui crée ou modifie des comptes touche les vrais comptes. De plus, deux documents disent encore que la base locale est celle de la production (consignes des tests de bout en bout, commentaire du planificateur), alors que c'est la base de test : à corriger pour éviter une erreur de manipulation.

**I2. Deux outils d'installation différents** (un pour le développement, un autre pour la production). C'est la cause de la régression 3.1 ; elle se reproduira à chaque ajout d'outil. *À faire* : un seul outil partout.
*Garde-fou proposé au DevOps (21/12/2026, non appliqué)* : des vérifications GitHub qui installent comme la production, pour qu'un fichier de versions oublié bloque le déploiement **avant** la construction au lieu de la faire échouer. Le passage à un seul outil reste à faire : il change la construction de l'image et doit être essayé avec Docker avant (absent de la machine de développement).

**I3. L'envoi de la proforma au client par e-mail passe à côté du système d'envoi central.** Il ignore l'interrupteur qui coupe les e-mails pendant les essais : un essai peut envoyer un vrai e-mail à un vrai client.

**I4. Caisse en nombres à virgule.** Soldes et montants de caisse ne sont pas stockés comme les budgets et les factures (montants exacts au franc). Les arrondis sont gérés aujourd'hui, mais un écart de centimes entre caisse et budgets reste possible. Les montants des proformas n'ont pas non plus de précision fixée.

**I5. Moyen de paiement des encaissements en texte libre**, alors que les dépenses utilisent une liste fixe. Les rapports par moyen doivent rapprocher les deux.

**I6. Écrans trop gros.** La fiche budget (1 621 lignes) et la fiche proforma (1 304 lignes) concentrent trop de choses : chaque ajout y est plus long et plus risqué.

**I7. Listes chargées en entier.** Proformas, journal de caisse, factures prestataires : tout est chargé d'un coup. Sans gêne aujourd'hui (environ 4 300 écritures de caisse), mais l'écran ralentira avec les années. *À faire* : pagination ou chargement par période.

### Mineur

- Un fichier joint est enregistré avant l'écriture en base : si l'enregistrement échoue ensuite, le fichier reste sur le disque sans être rattaché.
- Messages de suivi techniques encore écrits à chaque appel sur certaines routes (prestataires, proformas).
- L'outil de contrôle du code utilisé disparaîtra à la prochaine version du cadre : prévoir la bascule.
- Les fiches client n'ont pas encore d'historique de modification (seules les mises à jour d'après une facture sont notées sur la proforma).

---

## 5. Finance : comparaison avec les outils courants

Outils de référence : Odoo, Sage, QuickBooks, Zoho Books, Pennylane.

| Fonction | Outils courants | Proforma aujourd'hui | Écart |
|---|---|---|---|
| Devis : validité, versions, échéancier | Oui | **Oui** | — |
| Facture émise vers l'administration fiscale (e-MECeF) | Selon le pays, par liaison | Faite ailleurs, puis **lue automatiquement** | Émission depuis l'application (liaison e-MECeF) |
| Avoir (annuler ou réduire une facture) | Oui | Non | **À faire** |
| Encaissements partiels, reçus, relevés client | Oui | **Oui** | — |
| Relances par paliers (J+7, J+15, J+30) avec lettre type | Oui | Rappels automatiques simples | Paliers et lettres |
| Retenues faites par le client (AIB, TVA) | Oui | Non | **À faire** (sinon la proforma reste « non soldée ») |
| Budget, engagements, prévu / engagé / payé | Souvent limité | **Point fort** | — |
| Bons de commande, factures fournisseurs | Oui, saisie manuelle ou lecture payante | **Oui, avec lecture automatique gratuite** | Facture détaillée HT / TVA / AIB |
| Coordonnées bancaires des fournisseurs avec double validation | Oui | Non (pas de champ banque ni Mobile Money) | **À faire** (fraude courante) |
| Rapprochement bancaire (import du relevé) | Oui | Non | **À faire** |
| Arrêté de caisse, clôture du mois | Oui | **Oui** | — |
| Prévision de trésorerie 30 / 60 / 90 jours | Oui | Entrées attendues faites | Sorties attendues (factures, échéances de bons) |
| États de TVA et d'AIB | Oui | Non | **À faire**, après réponse du comptable |
| Plan comptable et export vers le logiciel du comptable | Oui | Non | Export mensuel (pas de comptabilité complète, voir audit financier 4.9) |
| Multi-devise | Oui | Encaissement converti en FCFA | Suffisant tant que tout est en FCFA |
| Piste d'audit (qui a changé quoi) | Oui | Proformas, budgets, caisse, fiche prestataire | Fiche client |
| Droits par rôle | Oui | **Oui** (cases par rôle) | — |
| Pièces conservées et sauvegardées | Oui (stockage en ligne) | Disque du serveur | Voir G2 |

**À retenir** : sur le métier (budget, bons, lecture des factures), l'application fait mieux que la plupart des outils du marché. Ce qui manque, ce sont les fonctions de **contrôle externe** : banque, comptable, impôts (rapprochement, avoirs, TVA / AIB, export).

---

## 6. Relation client (CRM) : préparer le terrain maintenant

Le chantier CRM viendra plus tard. Outils de référence : HubSpot, Pipedrive, Zoho CRM, Odoo CRM.

### Déjà en place

- Fiche client complète, plusieurs contacts par client, IFU sans doublon.
- Suivi de chaque proforma : statuts (brouillon → envoyée → validée → payée), versions, validité, **motif de perte**.
- Commerciaux rattachés aux proformas ; chacun ne voit que les siennes, sauf droit « tout voir ».
- Relances automatiques de paiement et d'échéances.
- Historique complet de chaque proforma.

### Ce que font les outils CRM et qui manque

| Fonction | Rôle |
|---|---|
| Piste / opportunité avant la proforma | Suivre un prospect avant de chiffrer |
| Étapes de vente et prévision pondérée | Chiffre attendu = montant × probabilité de l'étape |
| Journal d'activités par client | Appels, rendez-vous, e-mails, notes, dans l'ordre |
| Tâches et rappels | « Rappeler le client mardi », avec alerte |
| Responsable du client | Un commercial attitré par client, pas seulement par proforma |
| Origine du client | Recommandation, salon, réseaux sociaux… pour savoir ce qui rapporte |
| Étiquettes et segments | Grouper les clients (secteur, taille, fidélité) |
| Détection des doublons | « Société ABC » et « ABC SARL » repérés à la création |
| Taux de transformation | Proformas validées / envoyées, par commercial et par période |

### Quatre petits ajouts conseillés dès maintenant

Ils sont peu coûteux et évitent de reprendre les données plus tard :

1. **Responsable du client** (commercial attitré) sur la fiche client.
2. **Origine du client** (liste simple).
3. **Historique de la fiche client**, sur le modèle de celui fait pour la fiche prestataire.
4. **Alerte de doublon à la création d'un client** : réutiliser la recherche de noms ressemblants faite pour les prestataires.

Les données personnelles (contacts, téléphones, e-mails) relèvent de la loi béninoise sur la protection des données (Code du numérique, autorité APDP). À vérifier avant le chantier CRM : durée de conservation, accès limité, droit de suppression.

---

## 7. Priorités proposées

| Ordre | Quoi | Pourquoi | Taille |
|---|---|---|---|
| 1 | Tests automatiques au déploiement (G1) et un seul outil d'installation (I2) | Empêcher les régressions silencieuses comme celle de 3.1 | Moyenne — **tests faits le 21/12/2026** (en local) ; lancement avant déploiement et un seul outil : à décider par le DevOps |
| 2 | Sauvegardes de la base et des fichiers, vérifiées par une restauration (G2, G3) | Une perte de données est le seul risque irréparable | Petite |
| 3 | Mise à jour des bibliothèques, remplacement de l'outil Excel (G4) | Failles connues | Petite à moyenne |
| 4 | E-mail de proforma par le système central (I3) ; corriger les documents qui parlent de base de production (I1) | Éviter un envoi réel pendant un essai | Petite |
| 5 | Coordonnées bancaires des prestataires avec double validation | Fraude la plus courante | Petite |
| 6 | Avoirs et retenues faites par le client | Ventes justes et proformas soldées correctement | Moyenne |
| 7 | Rapprochement bancaire, états de TVA et d'AIB, export comptable | Contrôle externe (banque, impôts, comptable) | Grande |
| 8 | Quatre ajouts de préparation CRM (partie 6) | Éviter de reprendre les données plus tard | Petite |
| 9 | Caisse en montants exacts (I4), découpage des gros écrans (I6), pagination (I7) | Solidité à long terme | Moyenne |

---

## 8. Compilation de production

Compilation complète lancée le 21/12/2026 dans un dossier séparé :

- code compilé sans erreur ;
- vérification des types et contrôle du code réussis ;
- les 59 pages générées.

La toute dernière étape (préparation du paquet autonome de production) a été interrompue par la limite de temps fixée pour l'essai : la machine de développement est très lente (10 minutes rien que pour compiler). **À vérifier au premier déploiement** : que la construction de l'image va au bout et que la lecture des PDF fonctionne en production (déposer une facture normalisée sur une proforma de test).

---

## Annexe — où se trouvent les points (pour le développeur)

| Point | Emplacement |
|---|---|
| 3.1 régression | `package-lock.json` (ajout de `unpdf`), `infra/Dockerfile` (`npm ci`) ; `components/FactureFournisseurModal.tsx` (date `PPP` sans `locale: fr`) |
| G1 | Fait en local : `tests/*.test.ts` (`pnpm test`, `pnpm verifier`) ; lancement dans `.github/workflows/deploy.yml` proposé au DevOps (`docs/proposition-devops-verifications.md`), non appliqué ; `e2e/` (Playwright, manuel) inchangé |
| G2 | `public/Upload/**`, `middleware.ts` (connexion seule), `lib/upload*.ts` |
| G3 | `scripts/backup.ts` (non planifié) ; `lib/taches/planificateur.ts` |
| G4 | `pnpm audit --prod` : `xlsx@0.18.5`, `nodemailer@7`, `next` (sharp, postcss) |
| I1 | `e2e/README.md`, commentaire de `lib/taches/planificateur.ts` ; `scripts/seed-admin-users.ts` (Clerk partagé) |
| I2 | `pnpm-lock.yaml` / `package-lock.json`, `infra/Dockerfile` |
| I3 | `app/api/factures/[id]/send-email/route.ts` (transporteur nodemailer propre) → `lib/email/sendEmail.ts` |
| I4 | `prisma/schema.prisma` : `CashRegister.balance`, `CashJournal.montant/solde`, `ArreteCaisse` en `Float` ; `Invoice.totalHT/tva/totalTTC/resteAPayer` sans `@db.Decimal(14, 2)` |
| I5 | `Paiement.methode String?` |
| I6 | `app/(main)/budget/demandes/[id]/page.tsx`, `app/(main)/facture/[id]/page.tsx` |
| I7 | `GET` de `app/api/factures`, `app/api/cash-journal`, `app/api/factures-fournisseurs` (sans `take`) |
| Mineurs | `saveDocumentProforma` avant la transaction (`app/api/factures/[id]/documents`, `paiements`) ; `console.log` dans `app/api/fournisseurs/[id]`, `app/api/factures/[id]` ; `next lint` déprécié |
| CRM | `Client` (pas de responsable, origine, historique) ; `lib/factureNormalisee.ts` `similariteNoms` réutilisable ; `lib/proformaPortee.ts` (portée par proforma) |
