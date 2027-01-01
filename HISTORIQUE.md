# Historique du Projet — Proforma Reseaupub

Ce fichier consigne, en français, l'historique de toutes les interventions faites sur le projet : nouvelles fonctionnalités, corrections, erreurs rencontrées et solutions trouvées. Il sert de journal de référence et de guide pour la suite du développement.

Chaque intervention doit ajouter une nouvelle entrée en haut de la section « Journal », avec le format suivant :

```
## AAAA-MM-JJ — Titre court de l'intervention

**Demande / Contexte**
Ce qui a été demandé et pourquoi.

**Modifications apportées**
- Fichier(s) modifié(s)/créé(s) et ce qui a changé.

**Erreurs rencontrées & solutions**
- Problème rencontré → comment il a été résolu. (Ou « Aucune » si tout s'est bien passé.)

**À tester / points d'attention**
- Ce qui reste à vérifier manuellement (ex: nécessite des identifiants réels, à tester en conditions réelles, etc.)
```

---
## 2027-01-01 — Décaissements : bouton « Décaissement sur budget » sur la page Décaissements

**Demande / Contexte**
Pouvoir demander un décaissement sur une ligne de budget directement depuis la page Décaissements,
sans passer par la fiche du budget.

**Modifications apportées**
- `lib/decaissements/lignesDemandables.ts` (nouveau) : budgets ouverts et lignes où le compte peut
  demander (ligne accordée ; membre du département de la ligne ou demandeur du budget ; budget signé
  s'il le faut), avec le disponible de chaque ligne (réservations déduites).
- `app/api/decaissements/options/route.ts` : `?lignes=1` renvoie cette liste.
- `components/decaissements/ChoixLigneDecaissementDialog.tsx` (nouveau) : choisir le budget (avec
  recherche) puis la ligne ; une ligne épuisée est grisée.
- `app/(main)/budget/decaissements/page.tsx` : bouton « Décaissement sur budget » à côté de « Demande
  sans budget » ; la ligne choisie ouvre la fenêtre de demande habituelle.
- `lib/decaissements/regles.ts` : `refusDemande` n'a besoin que de l'e-mail et des départements.
- Tests : lignes proposées ou non. Plan mis à jour.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Page Décaissements → « Décaissement sur budget » : seuls vos budgets ouverts et les lignes de vos
  départements (ou de vos budgets) apparaissent ; la demande se crée comme depuis la fiche.

---
## 2026-12-31 — Décaissements, étape 5 : plus de moyen de paiement sur les lignes de budget

**Demande / Contexte**
Cinquième étape du plan `docs/plan-decaissements-budget.md` : le moyen de paiement se choisit
désormais au décaissement (ou au bouton « Dépense ») ; il n'est plus demandé à la saisie d'un budget.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20270101140000_budget_sans_moyen_paiement` : `modePaiement`
  devient facultatif sur `DemandeBudget` et `BudgetDemandeLigne` (anciennes valeurs conservées).
- Serveur : `lib/budgetSchema.ts` (plus de moyen dans le budget ni les lignes, `lignesAvecMode` →
  `lignesACreer`), création et re-soumission (`app/api/demandes-budget/route.ts`,
  `[id]/resoumettre`), correction d'une ligne (`[id]/lignes/[ligneId]`), reconduction, budget
  collectif (`lib/budgetCollectifServeur.ts` : plus de moyen « principal » à l'ouverture ni à la
  soumission), demandes d'ajout de ligne (`lib/budgetDemandeLigneServeur.ts`).
- Écrans : formulaire de budget (`components/DemandeBudgetForm.tsx`, colonne et totaux par moyen
  retirés), budget collectif (`LignesDepartementEditables.tsx`, `PreparationBudgetCard.tsx`), demande
  d'ajout de ligne (`BudgetNouvellesLignesCard.tsx`), correction d'une ligne
  (`BudgetLigneCorrectionDialog.tsx`), détail d'une ligne (`BudgetLigneDetailDialog.tsx`), fiche du
  budget (badge et tableau « Prévu par moyen de paiement » retirés), PDF du budget (colonne « Moyen »
  et totaux par moyen retirés), rapport de suivi budgétaire (regroupement et colonne « par moyen »
  retirés, à l'écran et dans l'export Excel).
- `lib/budgetTypes.ts` : `totauxParModePaiement` supprimé (plus utilisé).
- Le moyen d'une dépense réellement payée reste affiché (tableau des dépenses).

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Créer un budget, un budget collectif et une demande d'ajout de ligne : aucun moyen n'est demandé.
- Bouton « Dépense » d'un nouveau budget : le moyen proposé par défaut est « Espèces ».

---
## 2026-12-31 — Décaissements, étape 4 : relances, retour de reliquat, état du soir

**Demande / Contexte**
Quatrième étape du plan `docs/plan-decaissements-budget.md` : relancer les preuves (rappel 24 h,
retard 72 h ouvrées) et la facture d'un prestataire payé sur devis (tous les 3 jours ouvrés), sans
aucun blocage (avertissements ⚠) ; enregistrer le retour d'un reliquat ; ajouter les décaissements sans
preuve à l'état du soir.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20270101130000_decaissements_reliquat` : montant, date, auteur et
  écriture de caisse du reliquat ; action d'historique `DECAISSEMENT_RELIQUAT`.
- `lib/decaissements/regles.ts` : `relanceDue` (rappel, retard, facture), `refusReliquat`, action
  « reliquat » ; `demandeurBloque` retiré.
- `lib/decaissements/relances.ts` (nouveau) + `lib/taches/planificateur.ts` : relances envoyées les jours
  ouvrés de 8 h à 18 h, chacune « prise » une seule fois en base.
- `lib/decaissements/serveur.ts` : `retournerReliquatDecaissement` (entrée en caisse ; sur budget,
  dépense négative sur la ligne ; campagne, dépense de la proforma diminuée) ; un refus de preuve remet
  les relances à zéro.
- `lib/email/decaissement.ts` + `lib/notifications/evenements.ts` : rappel, retard, facture attendue,
  reliquat rendu ; e-mail « payé » sans la phrase sur le blocage, avec l'avertissement ⚠.
- `lib/rapports/etatSoir.ts` : section « Décaissements sans preuve » ; les dépenses de décaissement et
  les reliquats ne sont plus comptés dans les justificatifs manquants.
- `lib/annulationEcriture.ts`, annulation d'une dépense de budget : un reliquat ne s'annule pas, ni un
  paiement dont le reliquat est rendu. `lib/justificatifs.ts` : rien à justifier pour un reliquat.
- Écran : bouton et fenêtre « Retour de reliquat », « dont X rendus » dans la liste, ligne dans le
  détail.
- `tests/decaissements.test.ts` : relances, droits du reliquat, reliquat sur budget et sur campagne.

**Erreurs rencontrées & solutions**
- Aucune particulière.

**À tester / points d'attention**
- Les relances ne partent qu'en production (minuterie active seulement si `SCHEDULER_ENABLED=true`).
- Reliquat sur une ligne de budget : le reste de la ligne remonte ; sur une campagne sans budget : la
  marge de la proforma remonte.
- État du soir : la nouvelle section apparaît ; plus de doublon avec les justificatifs manquants.

---
## 2026-12-30 — Décaissements : payer sur une caisse exige le droit d'écrire au journal

**Demande / Contexte**
Seule une personne qui a accès en écriture à la caisse doit pouvoir payer un décaissement. Jusqu'ici,
n'importe quel compte pouvait être ajouté dans « Qui peut payer sur cette caisse ». Décision : il faut
figurer dans cette liste ET avoir le droit « Saisir au journal de caisse » ; le comptable (« Dépenser /
payer ») paie toujours sur toutes les caisses.

**Modifications apportées**
- `lib/decaissements/payeurs.ts` : `PAYEUR_POSSIBLE` (compte actif dont le rôle a le droit
  d'écrire au journal) ; `caissesPayeesDuCompte` (`serveur.ts`) ne compte que ces comptes.
- `app/api/cash-registers/[id]/payeurs` : ne propose et n'accepte que ces comptes.
- `lib/email/decaissement.ts` : « à payer » n'est envoyé qu'à ces comptes.
- `components/caisse/PayeursCaisseDialog.tsx` : phrase d'explication.
- `tests/decaissements.test.ts` : test du filtre.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Un compte déjà dans une liste mais sans le droit : il ne voit plus « À payer » et disparaît de la
  liste au prochain enregistrement.

---
## 2026-12-30 — Décaissements, étape 3 bis : campagne, prestataire, plus de blocage

**Demande / Contexte**
Ajout au plan `docs/plan-decaissements-budget.md` : un hors budget peut être fait pour une campagne
(sans budget) ou pour payer un prestataire, avec ou sans bon de commande. Plus aucun blocage des
demandes : seulement des avertissements ⚠ (« sans facture, ce montant pourra être retenu sur la
rémunération »). Corrige aussi deux trous de l'étape 3 : un bon pouvait être payé deux fois, et un
budget à plusieurs proformas faisait échouer le paiement.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20270101120000_decaissements_campagne_prestataire` : sur un
  décaissement, proforma (campagne), prestataire, bon et nature (avance / solde), facture du
  prestataire, « facture attendue », dates de relance ; nouvelle table `PieceDecaissement` (devis).
- `lib/decaissements/serveur.ts` : contrôle du prestataire (un « Fournisseur » passe par un bon ; sans
  bon, devis obligatoire), campagne qui a un budget refusée, choix de la proforma quand le budget en a
  plusieurs, paiement relié au bon ou à la facture, `joindreFacturePrestataire` (crée la facture payée
  du prestataire, refuse plus que le payé, renvoie l'écart), plus de blocage.
- `lib/commandeFournisseurSuivi.ts` : `reserveParDecaissements` — le reste d'un bon ou d'une facture
  déduit les demandes en cours.
- `app/api/decaissements` : demande en multipart (devis joints), retards du demandeur (⚠) ;
  `[id]` action « joindre la facture » ; nouvelles routes `options` (proformas, campagnes,
  prestataires, bons, factures) et `factures-attendues`.
- Écrans : `DemandeDecaissementDialog.tsx` refait (« C'est pour quoi ? », « On paie qui ? »),
  `ChoixAvecRecherche.tsx`, fenêtre « Joindre la facture », avertissements ⚠ sur la page
  Décaissements, carte « Factures attendues » sur la fiche prestataire.
- `tests/decaissements.test.ts` : plus de blocage, campagne, prestataire, facture du prestataire.

**Erreurs rencontrées & solutions**
- Bannière de mise à jour de Prisma écrite dans le fichier de migration → retirée.

**À tester / points d'attention**
- Hors budget pour une campagne sans budget, puis pour une campagne qui a un budget (doit renvoyer au
  budget).
- Prestataire sans bon : devis joint → paiement → « Joindre la facture » depuis la fiche du
  prestataire.
- Avance puis solde sur un bon ; deux demandes sur le même bon ne doivent pas dépasser son reste.
- Les relances (24 h / 72 h, facture tous les 3 jours ouvrés) arrivent à l'étape 4.

---
## 2026-12-30 — Décaissements, étape 3 : traitement (valider, orienter, payer, preuves)

**Demande / Contexte**
Troisième étape du plan `docs/plan-decaissements-budget.md` : le comptable traite les demandes, la
caisse paie, la preuve suit.

**Modifications apportées**
- `lib/decaissements/regles.ts` : boutons possibles par demande et par compte (`actionsPossibles`),
  onglets visibles (`ongletsVisibles`). `lib/decaissements/vues.ts` : filtre de chaque onglet (le
  caissier ne voit que ses caisses). `lib/decaissements/fichiers.ts` : enregistrement des preuves.
- `app/api/decaissements` : liste par onglet avec le nombre à traiter. `app/api/decaissements/[id]` :
  détail (historique, preuves) et actions valider, orienter, refuser, payer (avec fichiers), joindre et
  refuser une preuve.
- `app/api/cash-registers/[id]/payeurs` + `components/caisse/PayeursCaisseDialog.tsx` : « Qui peut
  payer sur cette caisse », bouton sur chaque caisse du journal de caisse (comptable ou gestion des
  caisses).
- Page `/budget/decaissements` : onglets Mes demandes, À valider, À orienter, À payer, Preuve
  attendue, En retard, Historique ; fenêtres d'orientation (moyen et caisse proposés, solde de la
  caisse, motif de déblocage), de refus, de paiement, de preuve et de détail
  (`components/decaissements/ActionsDecaissement.tsx`).
- Notifications : hors budget validé (par le comptable → administrateurs ; par un administrateur →
  comptables et demandeur), à payer (personnes autorisées sur la caisse, sinon comptables), refusé,
  payé (preuve attendue), preuve refusée.
- Fiche budget : lien « Joindre la preuve » sur ses décaissements payés.
- `tests/decaissements.test.ts` : boutons, onglets, filtres, refus de preuve.

**Erreurs rencontrées & solutions**
- Aucune particulière.

**À tester / points d'attention**
- Parcours complet : demande → envoi à la caisse → paiement (référence Mobile Money) → preuve →
  refus de preuve → nouvelle preuve.
- Régler « Qui peut payer » sur une caisse et vérifier que la personne ne voit que cette caisse.
- La direction sans droit de paiement ne voit pas les caisses des moyens de paiement : l'orientation
  reste au comptable dans ce cas.

---
## 2026-12-29 — Décaissements, étape 2 : demandes sur une ligne et hors budget

**Demande / Contexte**
Deuxième étape du plan `docs/plan-decaissements-budget.md`, avec un ajout demandé : les décaissements
hors budget. Tout membre d'un département peut en demander ; ils doivent être validés par le comptable
ou un administrateur (direction ou gestion des comptes) ; personne ne valide sa propre demande hors
budget (le comptable fait valider la sienne par un administrateur).

**Modifications apportées**
- `prisma/schema.prisma` + migration `20270101110000_decaissements_hors_budget` : étape « À valider »,
  budget et ligne facultatifs sur un décaissement, champs hors budget (département, catégorie, raison,
  qui a validé), écriture de caisse du paiement, historique propre aux décaissements.
- `lib/decaissements/regles.ts`, `lib/decaissements/serveur.ts` : demande hors budget, validation,
  validation et orientation en une fois par le comptable, refus par un administrateur d'une demande à
  valider ; paiement hors budget = sortie de caisse sans budget. `compte.ts`, `select.ts` : aides.
- `lib/email/decaissement.ts` + `lib/notifications/evenements.ts` : e-mails « décaissement demandé »
  (comptables, responsables du département, demandeur du budget) et « hors budget à valider »
  (comptables, administrateurs, responsables).
- `app/api/decaissements` (liste de mes demandes, nouvelle demande) et `app/api/decaissements/[id]`
  (annulation). `app/api/demandes-budget/[id]` : décaissements de chaque ligne et droit de demander.
- Fiche budget : bouton « Décaissement » sur la ligne, liste des demandes sous la ligne (annulables par
  leur auteur), le « Reste » déduit les montants réservés.
- Nouvelle page `/budget/decaissements` (« Mes demandes », bouton « Demande hors budget »), lien dans
  le menu Budget et titre mobile.
- Paramètres → Utilisateurs : étoile « responsable » sur chaque département coché (API `users/[id]`
  accepte `responsableIds`, la liste des comptes les renvoie).
- `tests/decaissements.test.ts` : cas hors budget (demande, validation, propre demande, double clic).

**Erreurs rencontrées & solutions**
- Aucune particulière (fins de ligne Windows conservées dans les fichiers modifiés par script).

**À tester / points d'attention**
- Faire une demande sur une ligne accordée et vérifier le reste et l'e-mail au comptable.
- Faire une demande hors budget et vérifier l'e-mail aux administrateurs.
- La validation, l'orientation et le paiement arrivent à l'étape 3 : d'ici là, les demandes restent
  « Demandée » ou « À valider ».

---
## 2026-12-29 — Décaissements de budget, étape 1 : base et règles (sans écran)

**Demande / Contexte**
Première étape du plan `docs/plan-decaissements-budget.md` : de quoi enregistrer les demandes de décaissement et leurs étapes, sans encore d'écran.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20270101100000_decaissements_budget` : table des décaissements (étapes Demandée, À payer, Payée, Justifiée, Refusée, Annulée ; numéro DEC-AAAA-0001), payeurs autorisés par caisse, case « responsable » sur le département d'un compte, nouvelles actions de l'historique du budget.
- `lib/decaissements/regles.ts` : étapes possibles, moyen et caisse proposés (espèces jusqu'au plafond des petites dépenses, sinon Mobile Money, chèque, virement), référence exigée hors espèces, état de la preuve (rappel à 24 h ouvrées, retard à 72 h), blocage, droits (demander, orienter, payer, annuler, joindre ou refuser une preuve).
- `lib/decaissements/serveur.ts` : demander (montant réservé, demande « bloquée » si preuves en retard), orienter (motif de déblocage exigé si bloquée), refuser, annuler, payer (une seule fois, sortie de caisse et dépense sur la ligne dans la même transaction), joindre et refuser une preuve.
- `lib/budgetSuivi.ts` : le disponible d'une ligne déduit les décaissements demandés ou à payer — partout (bouton « Dépenser », Camptrack, factures prestataires, bons de commande). `lib/depenses/enregistrerDepense.ts` : le message de plafond atteint cite le montant réservé.
- Tests : `tests/decaissements.test.ts` (nouveau) ; `tests/budget.test.ts` et `tests/aides/fausseBase.ts` tiennent compte des réservations.

**Erreurs rencontrées & solutions**
- Le dossier de la migration a été daté du 01/01/2027 pour passer après les migrations existantes (déjà datées du 31/12/2026).

**À tester / points d'attention**
- Rien de visible pour l'instant : les écrans arrivent aux étapes 2 et 3.
- Une preuve refusée reste comptée comme reçue dans le rapport du soir jusqu'à l'étape 4.

---
## 2026-12-29 — Plan des décaissements de budget

**Demande / Contexte**
Revoir la façon dont l'argent d'un budget est décaissé : la personne concernée demande un décaissement sur sa ligne, le comptable oriente (moyen, caisse, payeur), la caisse paie, la preuve suit avec relances.

**Modifications apportées**
- `docs/plan-decaissements-budget.md` : plan détaillé (décisions, parcours, contrôles, relances, notifications, écrans, base de données, 5 étapes). Aucun code modifié.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Décisions complétées : le comptable peut orienter sa propre demande (la direction aussi) et peut toujours payer, sur toute caisse ; personne ne paie sa propre demande.

---
## 2026-12-29 — Formulaire de demande de budget : mise en page et préremplissages

**Demande / Contexte**
Rendre la saisie d'un budget plus intuitive (première série de retouches ; le moyen de paiement sera revu plus tard).

**Modifications apportées**
- `components/DemandeBudgetForm.tsx` :
  - budget de campagne : la proforma et le nom de campagne passent tout en haut, juste sous le type (proforma à gauche, nom prérempli et modifiable à droite) ; le contexte vient ensuite ;
  - « Ajouter une ligne » passe sous le tableau des lignes, à gauche (les totaux restent à droite) ;
  - département des lignes prérempli avec celui du compte qui saisit (à la création seulement) ;
  - « Date limite souhaitée » devient « Échéance du budget » : préremplie avec le délai le plus lointain des lignes et suivie automatiquement, modifiable ; un lien permet de reprendre la date des lignes, un avertissement s'affiche si l'échéance tombe avant le délai d'une ligne.
- `app/api/me/droits/route.ts`, `components/DroitsProvider.tsx` : le compte connecté transmet ses départements.
- `app/(main)/budget/demandes/[id]/page.tsx` : même libellé « Échéance du budget » sur la fiche.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Nouveau budget de campagne : choisir la proforma remplit le nom à droite.
- Un compte sans département : le département reste à choisir, comme avant.
- Le budget collectif (ouverture en préparation) n'est pas modifié : la proforma y est déjà en haut et l'ajout de ligne déjà en bas à gauche.

---
## 2026-12-31 — Correction : « Motif de perte inconnu. Invalid input » à chaque enregistrement d'une proforma

**Demande / Contexte**
Toute modification d'une proforma échouait à l'enregistrement avec ce message, alors que le motif de perte ne doit être demandé qu'à l'archivage ou à l'annulation.

**Modifications apportées**
- `app/(main)/facture/[id]/page.tsx` : l'écran renvoyait la fiche entière, y compris le motif de perte vide (null). Il ne l'envoie plus ; seule la fenêtre d'archivage / annulation l'envoie.
- `app/api/factures/[id]/route.ts` : le serveur accepte un motif de perte vide (null) et le traite comme « non fourni », au lieu de le refuser.

**Erreurs rencontrées & solutions**
- Cause : le contrôle du serveur acceptait « absent » mais pas « vide » ; l'écran envoyait « vide ». Corrigé des deux côtés.

**À tester / points d'attention**
- Modifier une proforma en brouillon puis enregistrer : plus d'erreur.
- Archiver ou annuler une proforma : la fenêtre du motif s'ouvre toujours.

---
## 2026-12-31 — Page « Mon profil » et modification des comptes par l'admin

**Demande / Contexte**
Chaque utilisateur doit avoir sa page de profil : changer son nom, voir sa dernière connexion et ce qui lui est utile. L'admin doit pouvoir tout modifier : nom, e-mail, mot de passe.
Pas de nouveau rôle : la case « Gérer les comptes » des rôles donne déjà l'accès à Paramètres → Utilisateurs. La page Profil est ouverte à tout utilisateur connecté, chacun pour son compte.

**Modifications apportées**
- Base : `User.connexionPrecedente` (migration `20261231100000_connexion_precedente`). À chaque connexion, la dernière devient la précédente (`lib/auth/session.ts`). Un changement de mot de passe ne compte pas comme une connexion.
- Page `/profil` (`app/(main)/profil/page.tsx`), ouverte depuis le nom en bas du menu :
  - mon compte : nom modifiable ; e-mail, rôle, départements, date de création ;
  - connexions : dernière et précédente, avec un conseil si une connexion n'est pas reconnue ; durée de connexion du compte ;
  - appareils connectés : navigateur et système, IP, connecté depuis, dernière activité, « Cet appareil » ; déconnecter un appareil ou tous les autres ;
  - mot de passe : changement.
  - L'e-mail (identifiant de connexion) se change par l'admin seulement : une faute de frappe bloquerait la connexion.
- Routes : `GET`/`PATCH /api/me/profil` (nom seulement) ; `POST /api/me/sessions` (ses propres sessions seulement).
- `lib/auth/appareil.ts` : nom lisible de l'appareil (« Chrome sur Windows »…).
- Utilisateurs (admin) :
  - bouton crayon « Modifier le compte » : nom, e-mail (refusé s'il est déjà pris), dernière et précédente connexion, nombre d'appareils connectés, « Déconnecter de partout » ;
  - `PATCH /api/users/[id]` accepte `nom`, `email`, `deconnecter` ;
  - garde-fou : un admin ne peut pas désactiver son propre compte, ni se donner un rôle sans « Gérer les comptes » ;
  - les messages de refus du serveur s'affichent tels quels.
- Menu : le nom et l'e-mail mènent à « Mon profil » (le changement de mot de passe y est) ; titre de la page sur mobile.
- Tests : `tests/authInterne.test.ts` (+4 tests, 198 au total).

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Migration `20261231100000_connexion_precedente` à appliquer (base de test, puis production au démarrage).
- La connexion précédente ne se remplit qu'à partir de la deuxième connexion après cette mise à jour.

---
## 2026-12-28 — Connexion interne (fin de Clerk), étape 2 : la bascule

**Demande / Contexte**
Suite de `docs/plan-auth-interne.md` : Proforma gère seul la connexion. Branche `feature/connexion-interne` (depuis `review_code`), pas encore en production.

**Modifications apportées**
- Connexion :
  - page `/sign-in` : même présentation, formulaire de Proforma (`components/auth/FormulaireConnexion.tsx`), retour à la page demandée après connexion ;
  - `POST /api/auth/connexion` : même message que l'e-mail existe ou non ; 5 essais ratés → attente de 15 minutes ; compte désactivé refusé ;
  - `POST /api/auth/deconnexion`.
- Mot de passe :
  - `POST /api/auth/mot-de-passe` : l'utilisateur change le sien (icône clé en bas du menu) ; ses autres appareils sont déconnectés ;
  - mot de passe provisoire : page `/changer-mot-de-passe` imposée par le middleware tant qu'il n'est pas changé.
- `middleware.ts` : lit le jeton signé du cookie (plus de Clerk). Pages ouvertes : connexion, accès refusé, intégration, connexion/déconnexion. Contrôle par page inchangé (`ENABLE_PAGE_PERMISSIONS`). Exécuté sous Node (`runtime: "nodejs"`).
- `lib/auth/serveur.ts` : `auth()` (même forme que celle de Clerk) et `utilisateurConnecte()`.
  - Relit la session en base à chaque requête.
  - Réémet le cookie quand il le faut, et le retire si la session est coupée.
  - Toutes les routes et `lib/authz.ts` / `lib/budgetAuth.ts` l'utilisent.
- Identité à l'écran : `GET /api/me/droits` renvoie aussi le compte (nom, e-mail, rôle) ; `DroitsProvider` l'expose. Menu latéral (nom, e-mail, changer le mot de passe, déconnexion), Paramètres et formulaire de budget s'en servent.
- Utilisateurs (admin, `Paramètres → Utilisateurs`) :
  - création avec mot de passe provisoire (bouton « Proposer ») ;
  - clé « mot de passe provisoire » : l'utilisateur est déconnecté de partout ;
  - interrupteur « Sans expiration » : compte d'agent, connexion d'un an, mot de passe non provisoire ;
  - dernière connexion, et marques « Aucun » / « Provisoire » ;
  - compte désactivé : sessions coupées.
  - Le mot de passe chiffré ne sort jamais par l'API.
- Plus de synchronisation Clerk : `syncUserMetadata` et `syncAllUsersForRole` retirés. Un rôle modifié se répercute au prochain renouvellement du jeton (5 minutes au plus).
- Démarrage (`instrumentation.ts`) : plus de création automatique des comptes depuis Clerk. `lib/bootstrapAdminUsers.ts` et `scripts/seed-admin-users.ts` supprimés, remplacés par `scripts/creer-admin.ts` (premier admin ou reprise de la main, mot de passe provisoire affiché une fois).
- `scripts/rattacher-compte-lecture-seule.ts` : sans Clerk ; coche aussi « connexion sans expiration » pour l'agent IA.
- Planificateur : ménage des sessions expirées chaque nuit à 3 h.
- Tests de bout en bout : connexion par le formulaire ; plus de comptes Clerk à supprimer.
- Paquets `@clerk/nextjs` et `@clerk/testing` retirés (`package.json`, `package-lock.json`, `pnpm-lock.yaml`).
- Tests : `tests/authInterne.test.ts` (+5 tests), `tests/droitsRoutes.test.ts` (routes de connexion et déconnexion déclarées ouvertes) ; 194 au total.

**Erreurs rencontrées & solutions**
- Une session coupée en base mais un cookie encore valide aurait fait tourner en boucle (connexion → accueil → connexion). Corrigé : `auth()` retire le cookie, et le menu ne renvoie à la connexion que sur une vraie réponse « non connecté » (pas sur une panne).

**À tester / points d'attention**
- Pas essayé dans le navigateur ici : la migration `20261230100000_connexion_interne` doit d'abord être appliquée et les mots de passe importés sur la base de test, avec `AUTH_SECRET` (32 caractères au moins) dans `.env`.
- À essayer : connexion, mauvais mot de passe, attente après 5 essais, déconnexion, changement de mot de passe, mot de passe provisoire donné par l'admin, compte désactivé pendant qu'il est connecté, agent IA.
- Production (DevOps) : `AUTH_SECRET` avant le déploiement ; import des mots de passe ; plus tard, retirer `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` de `infra/Dockerfile` et `.github/workflows/deploy.yml` (non touchés : inutilisée et sans danger d'ici là).

---
## 2026-12-28 — Connexion interne (fin de Clerk), étape 1 : préparation

**Demande / Contexte**
Gérer la connexion dans Proforma, sans Clerk. Décisions de l'utilisateur :
- mots de passe actuels repris de l'export Clerk ;
- mot de passe oublié : l'admin seul (mot de passe provisoire) ;
- 7 jours sans venir → déconnecté ;
- connexion sans expiration pour le compte agent IA.

Plan complet : `docs/plan-auth-interne.md`. Cette étape ne change rien pour les utilisateurs : Clerk reste la connexion utilisée.

**Modifications apportées**
- Base (`prisma/schema.prisma`, migration `20261230100000_connexion_interne`) :
  - sur les comptes : mot de passe chiffré, « doit changer son mot de passe », « connexion sans expiration », dernière connexion ;
  - nouvelle table `SessionUtilisateur` (une ligne par connexion, coupée à la déconnexion, à la désactivation ou au changement de mot de passe).
  - Les identifiants des comptes (ceux de Clerk) sont gardés : aucune donnée liée n'est touchée.
- `lib/auth/motDePasse.ts` : chiffrement et vérification bcrypt (même format et même coût que Clerk et CampTrack), règles d'un nouveau mot de passe, temps de réponse égal qu'un compte existe ou non.
- `lib/auth/jeton.ts` : jeton signé du cookie de session (compte, session, sections), lisible par le middleware. Réémis toutes les 5 minutes. 7 jours, ou 1 an pour un compte sans expiration. Nouvelle variable `AUTH_SECRET`.
- `lib/auth/session.ts` : ouverture, lecture (refuse une session coupée, expirée ou d'un compte désactivé ; repousse l'échéance à l'usage), fermeture, purge.
- `lib/auth/essaisConnexion.ts` : 5 essais ratés en 15 minutes pour un e-mail → attente de 15 minutes.
- `lib/auth/importClerk.ts` + `scripts/importer-mots-de-passe-clerk.ts` : reprise des mots de passe depuis l'export CSV de Clerk.
  - Essai par défaut, `--appliquer` pour écrire.
  - Comptes retrouvés par identifiant Clerk, sinon par e-mail.
  - Liste des comptes sans mot de passe repris.
  - N'affiche jamais les mots de passe chiffrés.
- Paquets `bcryptjs` 3.0.3 et `jose` 5.10.0, versions exactes, dans `package.json`, `package-lock.json` et `pnpm-lock.yaml`.
- Tests : `tests/authInterne.test.ts` (9 tests, 189 au total).

**Erreurs rencontrées & solutions**
- Coût bcrypt 12 trop lent en JavaScript pur (environ 1 s par vérification) → 10, comme Clerk et CampTrack.

**À tester / points d'attention**
- Migration à appliquer (base de test, puis production au démarrage du conteneur).
- Récupérer l'export des utilisateurs dans Clerk et vérifier qu'il contient bien `password_digest`. Lancer l'import en essai, puis avec `--appliquer`, dans chaque base. Supprimer l'export ensuite.
- Étape suivante : la bascule (page de connexion, déconnexion, changement de mot de passe, gestion admin, fin de Clerk dans le code).

---
## 2026-12-24 — CampTrack : les campagnes prévues par la proforma sont envoyées avec la liste des proformas

**Demande / Contexte**
Dans CampTrack, à la création d'une campagne à la main, choisir la proforma doit tout pré-remplir comme la fenêtre de validation de Proforma : service, durée, quantité, prestataires, type, nom. Si la proforma prévoit plusieurs campagnes (par exemple tricycle 1 mois + tricycle 2 semaines), on choisit laquelle créer.

**Modifications apportées**
- `lib/campagnesCamptrack.ts` : `propositionsCamptrack(...)`. Une campagne proposée par service et par durée, avec les mêmes règles que la validation (`proposerCampagnes`) : quantités additionnées, prestataires selon le réglage du service, valeurs déjà envoyées reprises. Chacune porte la même clé que l'envoi automatique (`cleEnvoi`), plus son nom composé (« Nom (Service) — durée »).
- `app/api/integration/proformas/route.ts` : chaque proforma de la liste contient `campagnesProposees` (service, nom, durée, quantité, prestataires, type, dates).
- Tests : `tests/campagnesCamptrack.test.ts` (+2 tests, 180 au total).

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Champ ajouté, rien de retiré : un CampTrack plus ancien l'ignore. Un CampTrack à jour avec un Proforma plus ancien garde l'ancien comportement (nom et service seul repris).
- Les campagnes proposées viennent des produits reliés à un service (page Produits). Un produit non relié ne propose rien.

---
## 2026-12-24 — Scan des factures : la lecture des PDF échouait en production (Node 20)

**Demande / Contexte**
En production, la même facture qui se lit bien en local donnait toujours « Lecture automatique impossible (scan, photo ou autre document) ».

**Cause**
Le serveur de production tourne sous Node 20 (`infra/Dockerfile` : `node:20-alpine`), les postes sous Node 24. `unpdf` 3.1.0 (et toutes les versions depuis 1.9) utilise `Iterator`, qui n'existe qu'à partir de Node 22. Sous Node 20, le lecteur plantait (« Iterator is not defined »). L'erreur était avalée sans trace, donc la facture passait pour un scan illisible. Vérifié avec la même facture :
- Node 24 : lue ;
- Node 20 : échec.

**Modifications apportées**
- `unpdf` figé en **1.8.1** (version exacte) dans `package.json`, `package-lock.json` (utilisé par `npm ci` sur le serveur) et `pnpm-lock.yaml`. C'est la dernière version qui lit les PDF sous Node 20, vérifiée sous Node 20 et Node 24 avec la même facture. Même usage dans le code (`getDocumentProxy`, `extractText`).
- `lib/factureNormaliseeServeur.ts` : une erreur du lecteur PDF est désormais écrite dans les journaux du serveur (`[lecture PDF] échec du lecteur`).

**Erreurs rencontrées & solutions**
- `pnpm add --save-exact` avait laissé `^1.8.1`, et le fichier de npm avait pris la 1.9.1, qui ne marche pas sous Node 20 → version écrite exacte (`"1.8.1"`) et fichiers de verrouillage refaits.

**À tester / points d'attention**
- Après déploiement, refaire le scan d'une facture en production. En cas d'échec, chercher `[lecture PDF]` dans les journaux du conteneur.
- `unpdf` 1.8.1 annonce « Node 22 ou plus » : `npm ci` affiche seulement un avertissement, sans bloquer.
- À prévoir avec le DevOps : passer `infra/Dockerfile` à Node 22 (Node 20 n'est plus maintenu depuis avril 2026). On pourra alors remettre `unpdf` à jour.

---
## 2026-12-24 — Remise : un prix plus bas que le catalogue n'est plus une remise par défaut

**Demande / Contexte**
Une proforma faite pour une période plus courte (prix divisé en conséquence) était traitée comme une remise : motif demandé, accord d'un responsable. La remise ne doit venir que du bouton « Remise ». Même cause pour le message « Indiquez le motif de la remise » à la validation depuis la fiche en mode modification. Depuis la liste, la validation ne change pas le contenu, donc la remise n'est pas recalculée.

**Modifications apportées**
- Le réglage « Compter les prix baissés sous le catalogue » est désactivé par défaut :
  - `lib/remiseProforma.ts` (`REGLES_REMISE_DEFAUT`), `lib/remiseProformaServeur.ts`, `lib/entreprise.ts` ;
  - écran Paramètres → Rôles → Remises (texte d'aide complété) ;
  - schéma : `@default(false)`.
- Migration `20261229100000_remise_prix_baisses_defaut` : change seulement la valeur par défaut des nouvelles lignes, **à appliquer par l'utilisateur**.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Le réglage déjà enregistré dans chaque base n'est pas modifié : le **décocher** dans Paramètres → Rôles → Remises, en test et en production.
- Ensuite, refaire une proforma à prix réduit pour une période plus courte, la valider depuis la fiche en modification : plus de motif de remise demandé.

---
## 2026-12-24 — Campagnes depuis Proforma : étape 4, la validation crée les campagnes dans Camptrack

**Demande / Contexte**
Suite du plan `docs/plan-campagnes-camptrack.md` : à la validation d'une proforma, créer ses campagnes dans Camptrack (une par service et par durée), sans ressaisie. Pour les proformas déjà validées : « Créer dans CampTrack » et « Joindre une campagne existante ».

**Modifications apportées**
- Base (migration `20261228100000_envois_campagnes_camptrack`, ajouts seulement, **à appliquer par l'utilisateur**) :
  - réglage `prestatairesParUnite` sur chaque service (vrai par défaut) ;
  - table `EnvoiCampagneCamptrack` : une fiche par campagne envoyée (valeurs envoyées, état, réponse de Camptrack, essais).
- Règles sans base : `lib/campagnesCamptrack.ts` (regroupement par service et par durée, nom « Nom (Service) » avec la durée si le service revient, fin calculée pour semaines et mois, refus). Testées dans `tests/campagnesCamptrack.test.ts` (14 tests).
- Envoi : `lib/campagnesCamptrackServeur.ts` et `lib/camptrackClient.ts`.
  - La validation (`app/api/factures/[id]/route.ts`) enregistre les fiches dans la même transaction, puis les envoie. La proforma reste validée si Camptrack ne répond pas.
  - Camptrack injoignable, en panne ou clé refusée : la fiche reste « à envoyer ». Le planificateur la renvoie à chaque passage pendant une heure, puis une fois par heure.
  - Refus de Camptrack (données) : la fiche passe « refusée » et attend « Renvoyer ».
  - Clé `proforma:service:durée` : jamais deux campagnes pour la même clé, même en cas de double envoi.
- Fenêtre de validation (`CampagneProformaDialog`) : interrupteur « Créer les campagnes dans CampTrack » (activé par défaut).
  - Une carte par campagne : service, durée, quantité, prestataires, type (obligatoire), début et fin facultatifs. Elle dit si la campagne sera datée ou ira « À planifier ».
  - Le premier type choisi remplit les autres.
  - Les prestataires suivent la quantité pour les services « 1 par unité ».
  - Interrupteur coupé : on choisit les services comme avant.
- Fiche de la proforma : le bloc « Campagnes liées » devient « Campagnes CampTrack » (`components/proforma/CampagnesCamptrackCard.tsx`).
  - Il montre les campagnes vues dans Camptrack, « à planifier » comprises, et les envois en attente ou refusés avec « Renvoyer ».
  - Pour une proforma validée : « Créer dans CampTrack » et « Joindre une campagne existante ». La recherche se fait par client, ou par numéro ou nom de campagne.
  - Nouvelles entrées : `app/api/factures/[id]/camptrack` (lecture, création), `…/renvoyer` et `…/joindre`.
  - Droits : comme le nom de campagne, « Valider » ou « Modifier le contenu », et la proforma doit être dans la portée.
- Paramètres → Services de campagne : colonne « Prestataires » avec un interrupteur « 1 par unité » / « Nombre à part » (`PATCH /api/services-campagne`).
- Historique de la proforma : nouvelle action « Campagnes CampTrack » (campagnes à créer, campagne jointe).
- Camptrack (même branche `feature/campagnes-depuis-proforma`) : recherche de campagnes par numéro ou nom, pour « Joindre ».

**Erreurs rencontrées & solutions**
- Le garde-fou `tests/droitsRoutes.test.ts` ne voyait pas le contrôle des droits fait dans une fonction commune → chaque route appelle maintenant `getDroits()` elle-même, puis la fonction commune vérifie le droit et la portée.

**À tester / points d'attention**
- Migrations à appliquer : Proforma (`20261227100000_produits_services_campagne` et `20261228100000_envois_campagnes_camptrack`) et Camptrack (`20261224100757_campagnes_depuis_proforma`).
- La clé de Proforma dans Camptrack doit avoir `campagnes.ecriture` et `campagnes.modification` (si c'est une clé créée dans l'administration de Camptrack).
- Le renvoi automatique ne tourne que là où le planificateur est allumé (`SCHEDULER_ENABLED=true`). Ailleurs, utiliser « Renvoyer ».
- À essayer sur les bases de test :
  - validation avec et sans date, et avec une durée en jours ;
  - Camptrack arrêté pendant la validation, puis « Renvoyer » ;
  - « Créer dans CampTrack » deux fois (mise à jour, pas de doublon) ;
  - « Joindre ».
- Pas encore fait (étape 5) : une proforma modifiée ou annulée après coup ne met pas encore à jour ni n'annule ses campagnes.

---
## 2026-12-24 — Campagnes depuis Proforma : étapes 2 et 3 faites dans Camptrack

**Demande / Contexte**
Côté Camptrack, faire tout ce qu'il faut (API et écrans) pour recevoir les campagnes des proformas validées, sur une nouvelle branche partant de `fix/review_code`.

**Modifications apportées**
- Aucune dans le code de Proforma. Le plan `docs/plan-campagnes-camptrack.md` marque les étapes 2 et 3 comme faites.
- Dans Camptrack, branche `feature/campagnes-depuis-proforma` (détail dans son `HISTORIQUE.md` et dans `docs/INTEGRATION_CAMPAGNES_PROFORMA.md`) :
  - clients reliés à Proforma ;
  - liste « À planifier » et bouton « Planifier » ;
  - gestionnaire facultatif ;
  - durée prévue ;
  - lieu « À définir » ;
  - entrées pour Proforma : envoyer, annuler, lister, joindre une campagne existante.

**Erreurs rencontrées & solutions**
- Voir l'historique de Camptrack.

**À tester / points d'attention**
- L'étape 4 (Proforma envoie les campagnes à la validation) s'appuiera sur le contrat décrit dans Camptrack.

---
## 2026-12-23 — Produits reliés aux services Camptrack (étape 1 du plan des campagnes)

**Demande / Contexte**
Première étape de `docs/plan-campagnes-camptrack.md`. Décision : une campagne par service. Chaque produit est relié une fois pour toutes à un service Camptrack (ex. « Tuktuk publicitaire » → « Tricycle publicitaire »). Ce lien servira à créer les campagnes à la validation des proformas.

**Modifications apportées**
- Migration `prisma/migrations/20261227100000_produits_services_campagne` (à appliquer) :
  - colonne `serviceCampagneId` facultative sur `Produit`, liée à `ServiceCampagne` ;
  - si le service disparaît, le lien est vidé.
- `prisma/schema.prisma` : relation `Produit.serviceCampagne` / `ServiceCampagne.produits`.
- `lib/produitServiceCampagne.ts` (nouveau) : vérification du service choisi. Un service retiré de Camptrack n'est plus accepté, sauf s'il est déjà celui du produit.
- `app/api/produits/route.ts` et `app/api/produits/[id]/route.ts` :
  - le service est accepté à la création et à la modification (null = retirer le lien) ;
  - il est renvoyé avec chaque produit ;
  - le droit reste « Créer » / « Modifier un produit ».
- `components/produits/ChoixServiceProduit.tsx` (nouveau) : liste des services, avec « Aucun service ».
- Page Produits :
  - nouvelle colonne « Service Camptrack », réglable directement dans la liste et enregistrée tout de suite ;
  - filtre « Sans service » avec le nombre de produits actifs non reliés ;
  - la recherche porte aussi sur le nom du service.
- Fenêtre d'un produit (`components/ProduitModal.tsx`, aussi ouverte depuis une proforma) : champ « Service Camptrack ».
- Paramètres → Services de campagne : colonne « Produits reliés » (route `app/api/services-campagne` enrichie).

**Erreurs rencontrées & solutions**
- Aucune. Vérification des types, relecture automatique et 164 tests sur 164 passent.
- Pas d'essai dans le navigateur : la base de test ne répondait pas (réseau).

**À tester / points d'attention**
- Décidé ensuite (plan mis à jour) :
  - une durée en jours = nombre de jours de déploiement, pas forcément à la suite (5 jours sur 1 mois) : gardée sur la campagne, sans calcul de date de fin ; semaines et mois donnent une date de fin calculée ;
  - réglage par service « 1 prestataire par unité » ou « nombre à part » (flyers), toujours modifiable ;
  - type demandé à la validation ;
  - une campagne par service et par durée ;
  - sur les proformas déjà validées : « Créer dans Camptrack » ou « Joindre à une campagne existante ».
- Décidé aussi : le lieu (« À définir » par défaut) et le gestionnaire d'une campagne venue de Proforma sont choisis dans Camptrack après la création. Dans Camptrack, le gestionnaire devra devenir facultatif : il est aujourd'hui obligatoire, mais utilisé à 7 endroits seulement.
- Appliquer la migration, puis relier les produits existants sur la page Produits (filtre « Sans service »).
- Rien ne crée encore de campagne : c'est l'objet des étapes suivantes du plan.

---
## 2026-12-23 — Plan : une proforma validée crée ses campagnes dans Camptrack

**Demande / Contexte**
Réfléchir à la création automatique des campagnes Camptrack à la validation d'une proforma : produits reliés aux services, quantité, nombre de prestataires, durée, date ou « à planifier », clients venant de Proforma.

**Modifications apportées**
- `docs/plan-campagnes-camptrack.md` (nouveau) contient :
  - ce qui existe déjà des deux côtés et ce qui manque ;
  - le fonctionnement proposé ;
  - les étapes et la répartition Proforma / Camptrack ;
  - les questions à trancher.
- Aucun code modifié, ni dans Proforma ni dans Camptrack.

**Erreurs rencontrées & solutions**
- La base de test ne répondait pas (réseau) : pas de comptage des produits et durées réellement saisis. Le plan s'appuie sur le code seul.

**À tester / points d'attention**
- Points bloquants relevés dans Camptrack :
  - dates, lieu et gestionnaire obligatoires pour toute campagne ;
  - pas de champ durée ;
  - aucune entrée pour créer une campagne depuis une autre application.
- Côté Proforma, un produit n'a aucun lien avec un service aujourd'hui.

---
## 2026-12-23 — Bon de commande : renommer les produits, même une fois validé

**Demande / Contexte**
Pouvoir changer au moins la désignation des produits d'un bon de commande, même quand il est déjà validé (avant, seul un brouillon pouvait être modifié).

**Modifications apportées**
- Pas de migration : chaque produit d'un bon garde déjà son propre nom (`LigneCommandeFournisseur.designation`), distinct du catalogue du prestataire.
- Nouvelle route `app/api/fournisseurs/commandes/[commandeId]/designations/route.ts` (PATCH) :
  - droit « Modifier un bon de commande » exigé ;
  - accepté pour tout bon sauf annulé (brouillon, validé, livré, payé) ;
  - ne change que le nom écrit sur le bon : quantités, prix, montants, budget et catalogue intacts ;
  - refuse un nom vide, de plus de 200 caractères, ou un produit d'un autre bon.
- `components/fournisseurs/RenommerProduitsCommandeDialog.tsx` (nouveau) : fenêtre avec un champ par produit, et le rappel du nom du catalogue quand il diffère.
- Page du bon (`app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx`) : bouton « Renommer les produits » dans l'encadré « Produits commandés ».
- Brouillon (`EditCommandeFournisseurModal.tsx` + PUT de `app/api/fournisseurs/commandes/[commandeId]/route.ts`) :
  - un champ « Nom sur le bon de commande » sous chaque produit ;
  - le nom choisi est gardé à l'enregistrement (avant, il était remplacé par celui du catalogue) ;
  - vide, ou produit changé : le nom du catalogue revient.
- Le PDF et les courriels lisent déjà ce nom : ils suivent sans autre changement.

**Erreurs rencontrées & solutions**
- Aucune. Vérification des types, relecture automatique et 164 tests sur 164 passent.

**À tester / points d'attention**
- Dans l'application : renommer un produit d'un bon validé, puis télécharger le PDF pour voir le nouveau nom.
- Dans un brouillon renommé, rouvrir « Modifier » et enregistrer : le nom doit rester.

---
## 2026-12-23 — Construction sur le serveur en échec : fichier `package-lock.json` en retard

**Demande / Contexte**
La construction de l'image sur le serveur (pipeline de `main`) ne passait plus depuis l'application installable.

**Cause**
- Le projet s'installe avec `pnpm` en local, mais l'image du serveur (`infra/Dockerfile`) installe avec `npm ci`, qui lit `package-lock.json`.
- La bibliothèque `web-push` (notifications sur l'appareil) avait été ajoutée avec `pnpm` : `pnpm-lock.yaml` était à jour, pas `package-lock.json`.
- `npm ci` refuse alors d'installer : « Missing: web-push@3.6.7 from lock file ».

**Modifications apportées**
- `package-lock.json` mis à jour (`npm install --package-lock-only`) : ajout de `web-push`, `@types/web-push` et de leurs dépendances, rien d'autre ne change.

**Vérifications**
- `npm ci --dry-run` sur une copie : refus avec l'ancien fichier, accepté avec le nouveau.
- Aucun import dont la casse diffère du nom de fichier (ce qui passe sous Windows et casse sous Linux).

**Point d'attention**
- À chaque bibliothèque ajoutée avec `pnpm add`, lancer aussi `npm install --package-lock-only` pour garder `package-lock.json` à jour.

## 2026-12-22 (suite 6) — Bon de commande : ajout rapide d'un produit ; nouvelle icône ; droit « Voir les montants des statistiques »

**Demande / Contexte**
- Prestataires : en faisant un bon de commande, si le produit n'existe pas (ou si le prestataire n'en a aucun), pouvoir le créer tout de suite dans un petit dialogue, sans quitter le bon.
- L'icône de l'application ne convenait pas : garder seulement les ondes du logo, sans la lettre « b », plus lisible une fois l'application installée.
- Nouveau droit pour les statistiques : certains comptes voient les cartes et peuvent les ouvrir pour voir la liste, mais sans montants (seulement les nombres : « validées », « payées »… ; ni chiffre d'affaires, ni totaux), sur toutes les pages concernées.

**Modifications apportées**
- **Ajout rapide d'un produit dans le bon de commande** :
  - nouvelle liste de produits avec recherche, `components/fournisseurs/ChoixProduitCommande.tsx` : prix et unité affichés, et en bas « Nouveau produit » (ou « Ajouter « texte tapé » » quand la recherche ne trouve rien) ;
  - petit dialogue : désignation, unité, prix, description facultative ; le produit est ajouté au catalogue du prestataire et posé sur la ligne ;
  - bouton « Nouveau produit » à côté de « Ajouter une ligne » (ajoute le produit et une ligne avec lui), et message quand le prestataire n'a encore aucun produit ;
  - branché dans les trois formulaires : bon depuis la liste (`components/CommandeFournisseurModal.tsx`), depuis la fiche du prestataire (`components/fournisseurs/NewCommandeForm.tsx`), modification d'un brouillon (`components/fournisseurs/EditCommandeFournisseurModal.tsx`) ;
  - `app/api/fournisseurs/produits/route.ts` : création permise avec « Gérer ses produits », ou depuis un bon avec « Créer » / « Modifier un bon » (sans photos dans ce cas) ; messages d'erreur en français ;
  - description du droit « Créer un bon de commande » complétée dans la grille des rôles.
- **Icône** :
  - nouvelle icône : quatre ondes partant d'un point, blanc sur le rose de la marque, sans la lettre ;
  - remplacées : `public/icones/` (Android, iPhone / iPad, PC, petite icône des notifications, version vectorielle) et l'icône de l'onglet du navigateur `app/favicon.ico` (c'était un dessin de facture) ;
  - `public/sw.js` : version passée à `2026-12-22-3` pour que les appareils reprennent la nouvelle icône.
- **Droit « Voir les montants des statistiques »** (`statistiques.montants`) :
  - nouvelle carte « Statistiques » dans Paramètres → Rôles (`lib/permissions.ts`, constante `DROIT_MONTANTS_STATS`) ;
  - migration `20261226100000_droit_montants_statistiques` : donne le droit à **tous les rôles existants** (aucun changement de structure). Rien ne change tant qu'on ne décoche pas la case ;
  - sans le droit, les montants sont retirés **par le serveur** (pas seulement cachés à l'écran) :
    - liste des proformas : les cartes montrent le nombre de proformas, sans FCFA ni payé / reste ; la liste s'ouvre toujours au clic ; elle accepte aussi `?statut=` ;
    - « Statistique proforma » (`/api/statistiques`) : ventes, validées, en paiement, soldées en nombre ; onglet Trésorerie retiré ; top clients par nombre de ventes, top produits par quantité ;
    - tableau de bord général (`/api/dashboard`) : nouvelle vue en nombres (`components/dashboard/TableauDeBordQuantites.tsx`) avec les proformas de l'année par statut (cartes cliquables vers la liste), ventes du mois, encaissements du mois, taux de conversion, délai moyen de règlement, ventes par mois, clients avec un reste à payer, impayés de plus de 30 jours ; onglet « Ce mois » (caisse) retiré ;
    - statistiques produits : quantités et nombre de factures, sans chiffre d'affaires ;
    - CRM : tableau de bord commercial, rapports (et leur export Excel), pipeline, indicateurs de la fiche client : nombres de ventes et de devis, objectifs et avancement en nombre ;
    - page d'un commercial : nombres sans totaux ;
    - prestataires : cartes des bons de commande et des factures, fiche et liste des prestataires (retards) en nombres ;
    - rapports d'argent (trésorerie hebdomadaire, ventes à percevoir, achats prestataires, encaissements attendus, suivi budgétaire, dépenses par département et par catégorie) : retirés de la page Rapports et refusés par le serveur (`refusSansMontants` dans `lib/authz.ts`) ;
  - une proforma, une facture ou un bon **ouverts** gardent leurs montants, comme les montants ligne par ligne des listes : le droit porte sur les statistiques et les totaux. Le budget et le journal de caisse ne changent pas (leurs accès restent réglés par leurs propres cases) ;
  - tests : `tests/montantsStatistiques.test.ts`.

**Erreurs rencontrées & solutions**
- La construction complète bloquait sur la régénération du client de base de données (fichier verrouillé, sans doute par le serveur de développement ouvert) → construction relancée sans cette étape ; le schéma de la base n'a pas changé.

**À tester / points d'attention**
- Appliquer la migration `20261226100000_droit_montants_statistiques` (avec celle de la PWA si ce n'est pas fait).
- Décocher « Voir les montants des statistiques » sur un rôle d'essai, puis vérifier avec un compte de ce rôle : liste des proformas, Statistique proforma, tableau de bord, CRM, prestataires.
- Bon de commande : créer un produit depuis la liste, depuis le bouton « Nouveau produit », et avec un prestataire sans aucun produit.
- Nouvelle icône : sur un appareil où l'application est déjà installée, l'icône de l'écran d'accueil peut mettre un peu de temps à changer (Android la reprend tout seul ; sur iPhone, réinstaller).

## REBUILD

## REBUILD

## 2026-12-22 (suite 5) — Application installable (PWA), notifications sur l'appareil, coque téléphone et tablette (branche `feature/pwa`)

**Demande / Contexte**
Faire de l'application une vraie PWA :
- notifications directement sur le téléphone ou le PC, même application fermée ;
- tout utilisable sur tablette, et accessible sur téléphone ;
- garder le menu latéral en l'adaptant ;
- revoir les pages qui s'affichent mal, y compris sur PC.

Décisions :
- barre de raccourcis en bas sur téléphone ;
- sans réseau : une page claire, aucune donnée gardée sur l'appareil ;
- toutes les sections accessibles au téléphone.

Plan complet : `docs/plan-pwa.md`. Branche `feature/pwa`, créée depuis `review_code`.

**Modifications apportées (étapes 1 à 3 du plan)**
- **Installable** :
  - fiche de l'application `app/manifest.ts` (nom, couleurs, raccourcis Ma journée, Agenda, Nouvelle proforma, Notifications) ;
  - icônes dessinées d'après le logo (« b. » et ondes, blanc sur rose) dans `public/icones/` : Android, iPhone / iPad, PC, petite icône de la barre de notifications ;
  - réglages iPhone et zones sûres dans `app/layout.tsx` ;
  - bouton « Installer l'application » dans le menu, avec mode d'emploi iPhone / iPad (`components/pwa/InstallerApplication.tsx`).
- **Service d'arrière-plan** (`public/sw.js`) :
  - page « pas de réseau » (`public/hors-ligne.html`) qui revient seule au retour du réseau ;
  - fichiers de l'application gardés pour démarrer vite ; aucune donnée mise en cache ;
  - réception et affichage des notifications, ouverture de la bonne page au toucher ;
  - bandeau « Pas de réseau » dans l'application et annonce d'une nouvelle version (`components/pwa/ServiceArrierePlan.tsx`).
- **Notifications sur l'appareil** :
  - nouvelle table `AbonnementPush` (migration `20261225100000_pwa_notifications_appareils`, nouvelle table seulement) ;
  - envoi par `lib/push.ts` (bibliothèque `web-push`), règles dans `lib/pushContenu.ts`, routes `/api/push/cle`, `/api/push/abonnements`, `/api/push/essai` ;
  - chaque notification de la cloche part aussi sur les appareils de la personne, depuis `lib/notifications/notifier.ts` : budgets, proformas, rappels du CRM, résumé du matin… ;
  - l'envoi se fait en arrière-plan et ne bloque jamais la cloche ni l'e-mail ;
  - gardées 24 h pour un appareil éteint ;
  - une nouvelle notification pour la même page remplace l'ancienne ;
  - les abonnements périmés sont retirés tout seuls ;
  - carte « Notifications sur cet appareil » sur la page Notifications : activer, essai, désactiver, liste de mes appareils avec retrait (`components/pwa/NotificationsAppareil.tsx`, `lib/pwaClient.ts`) ;
  - pastille du nombre de non lues sur l'icône de l'application.
- **Coque téléphone et tablette** (`components/pwa/CoqueMobile.tsx`, `lib/navigationMobile.ts`, `app/(main)/layout.tsx`) :
  - téléphone : barre du haut (titre de la page, recherche, cloche) ;
  - téléphone : barre de raccourcis en bas, 4 raccourcis selon le rôle (commercial : Accueil, Journée, Agenda, Clients) et « Plus » qui ouvre le menu complet ;
  - téléphone : marges réduites, zones sûres, messages au-dessus de la barre du bas, bandeau « Point à faire » remonté ;
  - tablette en hauteur : menu latéral fermé au démarrage ;
  - la couche tactile (boutons et champs de 44 px au doigt) couvre désormais toute l'application, plus seulement les pages Clients.
- **Captures d'écran pour la revue des pages** (`playwright.captures.config.ts`, `e2e-captures/`) : chaque page au format téléphone, tablette (hauteur et largeur) et PC, en lecture seule, avec le compte tapé dans le terminal ; dossier `captures/` ignoré par git.
- `.env` local : clés de notification de test ajoutées (fichier non enregistré dans git).

**Vérifications**
- Code sans erreur, style sans remarque.
- 160 tests réussis, dont `tests/push.test.ts` et `tests/navigationMobile.test.ts`.
- Construction complète réussie.
- Essai de l'application compilée, dans un navigateur au format téléphone :
  - fiche de l'application, icônes, service d'arrière-plan et page « pas de réseau » accessibles sans connexion ; pages et données toujours protégées ;
  - réseau coupé : la page « pas de réseau » s'affiche, avec son icône ; réseau revenu : la page se recharge toute seule.
- Défaut corrigé pendant l'essai : sans réseau, l'icône de la page « pas de réseau » ne s'affichait pas (le service d'arrière-plan sert maintenant les fichiers de cette page depuis l'appareil).

**À tester / points d'attention**
- **Base de test** : `pnpm prisma migrate deploy` (nouvelle table `AbonnementPush`).
- **Revue des pages (étape 4)** : lancer les captures (voir `e2e-captures/README.md`) et indiquer les pages qui s'affichent mal sur PC.
- **Production (DevOps)** :
  - HTTPS ;
  - 3 réglages `VAPID_*` propres à la production dans le `.env` du serveur ;
  - pas de cache intermédiaire sur `/sw.js`.
- Sur iPhone / iPad, les notifications ne marchent qu'avec l'application installée sur l'écran d'accueil (iOS 16.4 ou plus).
- Rien n'est en production.

## 2026-12-22 (suite 4) — Plan du CRM : rapport des échanges par jour mis dans les tâches à venir

**Demande / Contexte**
Ajouter la part des échanges par jour, avec et sans preuve. À garder pour plus tard : la suite du travail porte sur autre chose.

**Modifications apportées**
- `docs/plan-crm.md` :
  - récapitulatif des ajouts du 22/12 (tablette, WhatsApp, traces, captures, compte rendu obligatoire) ;
  - nouvelle rubrique « À faire ensuite » avec le rapport des échanges par jour (par commercial et pour l'équipe, part prouvée et non prouvée, dans les rapports et sur le tableau de bord commercial).
- Aucun code modifié.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Rien à tester. Les données nécessaires (traces et captures) existent déjà : il ne restera qu'à les afficher.

## 2026-12-22 (suite 3) — CRM : compte rendu obligatoire pour tout échange marqué fait

**Demande / Contexte**
Le compte rendu, déjà obligatoire au retour de WhatsApp ou d'un appel, doit l'être aussi pour tous les autres échanges.

**Modifications apportées**
- Règle générale (`refusPointEchange` dans `lib/crmPreuves.ts`, vérifiée par le serveur à la création et quand on marque une activité faite) :
  - tout échange marqué fait (appel, WhatsApp, e-mail, rendez-vous, visite, relance) demande un compte rendu d'au moins 15 caractères ;
  - exceptions : le résultat « Pas de réponse », et la note, qui demandait déjà un texte ;
  - une activité seulement prévue, décalée ou annulée ne demande rien ;
  - au retour de WhatsApp ou d'un appel lancé depuis l'application, le résultat reste aussi obligatoire.
- Fenêtre « Fait » / « Noter » (`components/crm/Activites.tsx`) : le champ « Compte rendu de l'échange * » est mis en valeur, avec le guide et le compteur. Au retour de WhatsApp, il s'appelle « Point sur l'échange ». Avec « Pas de réponse », il devient facultatif.
- Les activités créées automatiquement par l'application (relances prévues) ne sont pas concernées : elles sont créées « à faire ».

**Vérifications**
- Code sans erreur, style sans remarque, 152 tests réussis (anciens tests complétés d'un compte rendu, nouveau test sur les 6 types d'échange).
- Scénario sur la base de test, dans une transaction annulée : 17/17, rien n'est resté en base.

**À tester / points d'attention**
- Les échanges déjà notés sans compte rendu restent tels quels ; la règle vaut pour les nouveaux.
- Rien n'est en production ; modifications locales sur `review_code`, non enregistrées dans git.

## 2026-12-22 (suite 2) — CRM : point sur l'échange obligatoire au retour de WhatsApp ou d'un appel

**Demande / Contexte**
Au retour de WhatsApp, faire le point sur l'échange est très important : un champ à remplir en plus de la capture.

**Modifications apportées**
- Le champ « Compte rendu » existait déjà (fenêtre « Fait »), mais il était facultatif. Au retour de WhatsApp ou d'un appel lancé depuis l'application, ce même champ devient « Point sur l'échange » (`components/crm/Activites.tsx`, propriété `pointRequis`) :
  - il est obligatoire, avec 15 caractères au moins, et un compteur indique ce qui manque ;
  - il est placé juste après le résultat et mis en valeur, avec un guide : ce qui a été dit, ce que le client attend (prix, quantités, délais), ce qui a été promis, la suite ;
  - le résultat aussi est obligatoire ;
  - « Pas de réponse » ne demande pas de point.
  Ailleurs (bouton « Fait » ordinaire), rien ne change : le compte rendu reste facultatif.
- La règle est aussi vérifiée par le serveur (`refusPointEchange` dans `lib/crmPreuves.ts`, appliquée par `lib/crmActivites.ts`) dès qu'une trace de lancement accompagne l'échange.
- Le point ne peut plus être oublié (`components/crm/SuiviEchange.tsx`, `lib/crmEchangeEnCours.ts`) :
  - « Plus tard », ou la fenêtre fermée sans enregistrer, laisse un bandeau en bas des pages Clients : « Point à faire : WhatsApp avec X à 10:32 », avec le bouton « Faire le point » ;
  - le bandeau ne s'abandonne qu'après confirmation ;
  - il disparaît au bout de 12 h.

**Vérifications**
- Code sans erreur, style sans remarque, 151 tests réussis (dont la règle du point, côté écran et côté serveur).
- Scénario sur la base de test, dans une transaction annulée : 15/15 (dont le refus d'un retour de WhatsApp sans point), rien n'est resté en base.

**À tester / points d'attention**
- Sur tablette : retour de WhatsApp → point obligatoire ; « Plus tard » → bandeau ; « Pas de réponse ».
- Rien n'est en production ; modifications locales sur `review_code`, non enregistrées dans git. La mise à jour de la base (`crm_preuves_echanges`) est déjà appliquée sur la base de test.

## 2026-12-22 (suite) — CRM : WhatsApp ouvert directement, preuves des échanges (traces et captures)

**Demande / Contexte**
« Contacter via WhatsApp » doit ouvrir directement l'application WhatsApp. Et un « échange WhatsApp » noté dans l'historique ne prouvait rien : il était seulement déclaré à la main.

**Modifications apportées**
- **Ouverture directe** (`components/crm/Activites.tsx`, `lib/crmPreuves.ts`) : sur Android, le bouton WhatsApp ouvre l'application WhatsApp (ou WhatsApp Business) ; si aucune n'est installée, le navigateur passe tout seul par la page wa.me. Sur iPad / iPhone : l'application directement, avec repli sur wa.me au bout de 2 s si rien ne s'ouvre. À l'ordinateur : la page wa.me dans un nouvel onglet, comme avant.
- **Trace automatique** (nouvelle table `OuvertureContact`, route `POST /api/clients/[id]/ouvertures`, `lib/crmEchangeEnCours.ts`) : toucher « WhatsApp » ou « Appeler » enregistre qui, quand, vers quel numéro et quel client ou contact. Boutons concernés : cartes d'activités prévues, fiche client (contacts), agenda (détail), Ma journée. Sur la fiche, le numéro d'un contact passe par ces boutons (l'ancien lien d'appel sans trace est retiré).
- **Rappel au retour** (`components/crm/SuiviEchange.tsx`, monté dans `app/(main)/client/layout.tsx`) : quand le commercial revient dans l'application après WhatsApp ou l'appel, une fenêtre propose :
  - « Noter l'échange » : termine l'activité prévue d'où il est parti, sinon note un échange avec le contact déjà choisi ;
  - « Pas de réponse » : en un geste, la relance prévue reste à faire ;
  - « Plus tard ».
  Les écrans ouverts se rechargent ensuite.
- **Rattachement** (`lib/crmActivitesServeur.ts`, champ `ouvertureId` des activités) : la trace va à l'échange noté. Elle est soit donnée par l'écran, soit reprise toute seule si le même commercial note, dans les 12 h, un échange du même canal pour le même client. La trace d'un collègue, une trace de plus de 12 h, ou une trace déjà utilisée n'est jamais reprise.
- **Captures** (nouvelle table `PreuveActivite`, `lib/stockagePrive.ts`, routes `POST /api/activites/[id]/preuves` et `GET /api/activites/[id]/preuves/[preuveId]`) :
  - jusqu'à 3 captures d'écran ou photos (images ou PDF, 8 Mo chacune) par échange fait, depuis la fenêtre de compte rendu ou après coup depuis l'historique ;
  - fichiers rangés HORS du dossier public, dans `stockage-prive/` (ou le dossier `DOSSIER_STOCKAGE_PRIVE`) ;
  - lisibles seulement par une personne qui a accès à ce client ;
  - une capture ne peut pas être supprimée.
- **Niveau de preuve affiché** (historique de la fiche, détail dans l'agenda) :
  - « Capture jointe » (vert) ;
  - « Lancé depuis l'application » (bleu, avec l'heure et le numéro) ;
  - « Déclaré » (orange : noté à la main, sans trace).
- `GET /api/activites/[id]` ajouté (lecture d'une activité, pour le rappel au retour).
- Mise à jour de la base : `prisma/migrations/20261224100000_crm_preuves_echanges` (deux nouvelles tables, rien de modifié ni d'effacé). `.gitignore` : `/stockage-prive/`.

**Erreurs rencontrées & solutions**
- Les tests existants utilisent une fausse base qui ne connaissait pas les traces → fausse base complétée, et 4 tests ajoutés sur le rattachement.

**Vérifications**
- Code sans erreur, style sans remarque, construction complète de l'application réussie.
- 149 tests réussis (dont `tests/crmPreuves.test.ts` : niveaux, délai de 12 h, formats acceptés, liens WhatsApp, rangement privé et refus d'un chemin qui sort du dossier).
- Scénario complet sur la base de test, dans une transaction annulée : 14/14, rien n'est resté en base. La mise à jour de l'étape 3 était déjà appliquée sur la base de test.

**À tester / points d'attention**
- **Limite** : sans l'interface officielle WhatsApp Business, l'application ne peut pas lire les conversations. La preuve la plus forte reste la capture jointe.
- **Base de test** : appliquer la mise à jour (`pnpm prisma migrate deploy`, jamais `migrate dev` ni reset).
- **Production (DevOps)** :
  - le dossier `stockage-prive` doit être conservé d'un déploiement à l'autre (volume Docker), sinon les captures sont perdues ;
  - si un serveur intermédiaire (nginx…) limite la taille des envois, prévoir au moins 10 Mo : les captures partent une par une, 8 Mo au plus chacune (l'application elle-même refuse plus de 10 Mo par envoi).
- **Sur tablette** : ouverture de WhatsApp (Android et iPad), rappel au retour, envoi d'une capture depuis la galerie ou l'appareil photo.
- Rien n'est en production ; modifications locales sur la branche `review_code`, non enregistrées dans git.

## 2026-12-22 — CRM : écrans commerciaux adaptés à la tablette, choix du client dans l'agenda

**Demande / Contexte**
Dans l'agenda, la première fenêtre (choisir le client ou le prospect d'un rendez-vous) était trop petite : la liste se voyait mal, même en cherchant. Les écrans commerciaux servent sur le terrain : tout doit être confortable à la tablette.

**Modifications apportées**
- **Choix du client** (`components/crm/ChoixClient.tsx`, utilisé dans l'agenda, la fusion et le départ d'un contact) : la liste s'affichait par-dessus le champ, dans une petite fenêtre qui la coupait. Désormais grand champ de recherche et, juste en dessous, liste en grandes lignes à toucher (nom, étape, type, ville, téléphone) ; clients récents avant même de taper ; flèches et Entrée au clavier ; sur tablette, le clavier ne s'ouvre pas tout seul (il cacherait la liste).
- **Recherche des clients** (`app/api/clients/recherche/route.ts`) : par nom, ville, nom d'une personne à contacter, ou téléphone (chiffres seuls : « 97 00 00 01 » trouve « +229 97000001 », y compris le téléphone d'un contact) ; 30 résultats ; sans texte, les clients qui ont bougé récemment.
- **Agenda** (`app/(main)/client/agenda/page.tsx`) : vue « Jour » (heures plus hautes, activité avec objet, contact, lieu), choisie d'office sur un écran de moins de 1 024 px (tablette en hauteur) ; « + N autres » du mois ouvre la journée ; boutons plus grands ; fenêtre « Prévoir une activité » large : toucher un client passe directement à la suite ; client absent → « Nouveau prospect » créé sur place avec le nom tapé, puis le rendez-vous.
- **Nouveau prospect** (`components/crm/ProspectRapide.tsx`) : peut recevoir le nom tapé et, depuis l'agenda, ne propose pas de « première action » (le rendez-vous suit).
- **Couche tactile des pages Clients** (`components/crm/ZoneTactile.tsx`, `app/(main)/client/layout.tsx`, `app/globals.css`) : sur un écran tactile seulement, et sur les pages Clients et leurs fenêtres : boutons, champs, menus et pastilles de choix d'au moins 44 px ; champs en 16 px (pas de zoom à la saisie sur tablette) ; fenêtres plus larges qui défilent quand le clavier est ouvert ; petits textes agrandis ; cases à cocher plus grandes. À la souris, rien ne change ; le reste de l'application n'est pas touché.
- **Terrain** : boutons Appeler / WhatsApp de vrais boutons au doigt (`components/crm/Activites.tsx`) ; raccourcis de date, étiquettes, « anciens contacts » plus faciles à toucher ; « Voir plus » des proformas d'une fiche visible sans survol ; pipeline : colonnes qui se calent au glissement du doigt, indication du menu « … » pour changer d'étape (le glisser-déposer ne marche qu'à la souris).

**Vérifications**
Code sans erreur, style sans remarque, 139 tests réussis, construction complète réussie (les nouvelles règles tactiles sont bien dans la feuille de style produite). Recherche par téléphone essayée sur la base de test (lecture seule) : un numéro enregistré avec des espaces est bien retrouvé par ses chiffres. Pas encore vu sur une vraie tablette.

**À tester / points d'attention**
- Sur une tablette (en hauteur et en largeur) : agenda (vue Jour, prévoir un rendez-vous, nouveau prospect), Ma journée, pipeline, fiche client, tableau de bord.
- Rien n'est en production ; modifications locales sur la branche `review_code` (non enregistrées dans git).

## 2026-12-21 (suite 7) — CRM, étape 3 : fusion des doublons, relances en plusieurs temps, tableau de bord commercial (branche `feature/crm`)

**Demande / Contexte**
Étape 3 du plan (`docs/plan-crm.md`). Demandé maintenant : fusion des doublons, tableau de bord commercial à l'accueil, relances en plusieurs temps. Reportés : e-mails rattachés à la fiche, envoi groupé, modèles de devis par client. Rappels WhatsApp et agenda du téléphone : expliquer la méthode d'abord (pas de code).

**Modifications apportées**
- **Base** (migration `20261223100000_crm_etape3`, écrite à la main) : numéro d'étape sur les relances automatiques ; suite des relances dans les réglages ; table des fiches fusionnées (ancien identifiant, ancien nom, copie de la fiche) ; table des paires « pas un doublon » ; droit « Fusionner des doublons » (`client.fusionner`) donné aux rôles qui peuvent supprimer un client.
- **Fusion des doublons** (`lib/crmFusion.ts`, `lib/crmFusionServeur.ts`, routes `/api/clients/fusion` et `/api/clients/doublons/paires`, `components/crm/FusionClients.tsx`, page `/client/doublons`) : liste des doublons probables (même IFU, téléphone, e-mail ou nom ressemblant), « Pas un doublon » pour l'écarter ; fenêtre de fusion : fiche gardée (la plus riche par défaut, on peut inverser), choix champ par champ quand les deux diffèrent, remarques des deux gardées, case « J'ai compris ». Proformas, contacts (la personne principale reste celle de la fiche gardée), activités, historiques et étiquettes passent sur la fiche gardée ; l'étape devient la plus avancée des deux (jamais en dessous de ce que prouvent les proformas) ; la fusion est notée dans l'historique de la fiche. Sur la fiche client : bandeau « doublon probable » avec « Fusionner », et bouton « Fusionner… ».
- **Après une fusion** : un ancien lien vers la fiche absorbée renvoie vers la fiche gardée (`app/api/clients/[id]/route.ts`, page de la fiche) ; CampTrack, qui retrouve les clients par leur nom, retrouve la fiche gardée sous l'ancien nom (`app/api/integration/clients/find-or-create/route.ts`) au lieu de recréer le doublon.
- **Relances en plusieurs temps** (`lib/crmRelances.ts`, `lib/crmTachesServeur.ts`, `lib/crmEtapesServeur.ts`) : par défaut J+3 appeler, J+7 relancer, J+14 dernière relance avec alerte à la direction commerciale (commercial en copie). Une seule activité par étape et par devis ; si une étape n'a pas été faite, la suivante la remplace ; une action prévue à la main sur le devis suspend la suite ; devis validé, refusé ou annulé → relances prévues retirées. Après un arrêt de la minuterie, seule l'étape la plus avancée est créée (pas de rafale). Réglage dans Paramètres → Rôles → Suivi commercial (1 à 6 étapes : jour, action, consigne, « prévenir la direction ») ; le délai « devis sans réponse » devient celui de la première étape (3 jours au lieu de 7). Nouvel événement de notification « Devis toujours sans réponse ». « Ma journée » montre l'étape atteinte (« Relance 2/3 »).
- **Tableau de bord commercial** (`lib/crmTableauDeBordServeur.ts`, `/api/crm/tableau-de-bord`, `components/crm/TableauDeBordCommercial.tsx`, page `/client/tableau-de-bord`) : ventes du mois face à l'objectif, devis en cours, prévision pondérée, nouveaux contacts, activités, retards ; à faire aujourd'hui ; devis à relancer ; pipeline par étape (montants et pondéré) ; clients à réactiver (client ou fidélisé sans vente depuis un an et sans rien de prévu) ; dernières ventes ; classement de l'équipe (ou objectifs du mois pour un commercial) ; ventes des 12 mois (graphique ou tableau). Ses chiffres, ou toute l'équipe / un commercial avec le droit « rapports de toute l'équipe ».
- **Accueil** (`lib/permissions.ts`) : un rôle qui a la page Clients sans le tableau de bord général (Commercial, Equipe Commercial) arrive sur le tableau de bord commercial. Ceux qui ont le tableau de bord général y trouvent un onglet « Commercial » (`app/(main)/dashboard/page.tsx`).
- **Menu et liste des clients** : « Tableau de bord commercial » en tête de Clients, « Doublons » (avec le droit) ; mêmes liens en haut de la liste.
- `app/api/crm/rapports/route.ts` : le choix « moi / équipe / un commercial » est partagé avec le tableau de bord (même résultat).
- Tests : `tests/crmEtape3.test.ts` (nouveau : choix des valeurs, remarques, étape après fusion, paires de doublons, étapes de relance, réglage refusé, droit, page d'accueil). **139 tests, tous passent.**

**Erreurs rencontrées & solutions**
- J'ai écrasé par erreur la route existante des doublons (utilisée par l'alerte à la création) en créant la nouvelle → restaurée telle quelle, la nouvelle route est sous `/api/clients/doublons/paires`.
- Le calcul de différence de schéma proposait encore de supprimer les tables des scans de dépenses (autre branche) → migration écrite à la main.
- Les réglages par défaut de l'entreprise ne compilaient plus avec le nouveau champ → champ exclu des valeurs par défaut.
- Première version des relances : tant que la relance 1 n'était pas faite, la suite s'arrêtait (la direction n'aurait jamais été prévenue) → une étape échue remplace la précédente restée en attente.

**Essai complet sur la base de test (transaction annulée à la fin)**
Migration appliquée dans une transaction, parcours joué, tout annulé (contrôle après coup : 0 client d'essai, nouvelles tables et colonne absentes). 50 vérifications sur 50 : droit donné aux 4 rôles qui suppriment (DR Commercial oui, Equipe Commercial non) ; paire détectée puis écartée ; aperçu ; fusion (proforma, activité, contact, étiquette déplacés ; téléphone choisi, IFU et secteur repris, remarques réunies ; Jean reste principal ; étape En discussion → Client ; historiques ; trace ; ancien lien et ancien nom pour CampTrack ; refus de refusionner ; fusion en chaîne) ; relances J+2 rien, J+3 appel 1/3, J+7 relance 2/3 (la 1 remplacée), J+14 relance 3/3 avec alerte à la direction et commercial en copie, rien après ; visite prévue à la main → pas de relance ; devis validé → relance retirée ; suite réglée lue ; tableau de bord (ventes du mois, objectif à 50 %, retards, pipeline et pondéré, client à réactiver puis sorti après un appel prévu, dernières ventes, 12 mois, classement de l'équipe).

**À tester / points d'attention**
- Appliquer la migration sur la base de test : `pnpm prisma migrate deploy`.
- Le délai « devis sans réponse » passe de 7 jours à 3 jours (première étape) : à ajuster dans Paramètres → Rôles si besoin.
- La redirection vers le tableau de bord commercial à l'arrivée ne joue que si le contrôle des pages par rôle est activé (comme en local).
- Rien n'est en production ni enregistré dans git : tout reste local sur `feature/crm`.

## 2026-12-21 (suite 6) — CRM, étape 2 : pilotage, type de client, parcours des contacts, rôles commerciaux (branche `feature/crm`)

**Demande / Contexte**
Étape 2 du plan (`docs/plan-crm.md`, § 8) : rapports, prévision pondérée, agenda, étiquettes, import Excel, objectifs. En plus, demandé : distinguer entreprise et particulier ; un contact peut quitter un client et passer chez un autre ; suppression seulement avec le droit ; deux rôles « DR Commercial » et « Equipe Commercial » ; rapports par commercial et sur chaque client ; tester tout le parcours à la fin.

**Modifications apportées**
- **Base** (migration `20261222100000_crm_pilotage`, écrite à la main) : contacts « actif », date et motif de départ, lien vers la fiche suivante chez un autre client ; tables des étiquettes et des objectifs mensuels ; probabilités par étape dans les réglages ; nouveaux droits donnés aux rôles existants (rien n'est retiré) ; rôles « DR Commercial » et « Equipe Commercial » créés avec leurs pages et droits. Le rôle « Commercial » actuel n'est pas touché.
- **Droits** (`lib/permissions.ts`) : `client.rapportsEquipe`, `client.objectifs`, `client.importer`, `client.etiquettes`, `client.supprimerContact` ; libellé de `client.supprimer` précisé.
- **Type de client** : choix obligatoire Entreprise / Institution-ONG / Particulier en tête du formulaire (`components/client/FicheClientFormulaire.tsx`, `components/ClientModal.tsx`, `app/api/clients/route.ts`) ; pour un particulier : « Profession », IFU facultatif, pas de RCCM. Bandeau « Type à préciser » en un clic sur les anciennes fiches. Icône du type dans la liste et le pipeline, filtre par type.
- **Parcours des contacts** (`lib/crmContactsServeur.ts`, routes `/api/contacts/[id]`, `/depart`, `/reactiver`, `/api/clients/recherche`, `components/crm/ContactsClient.tsx`, `components/crm/ChoixClient.tsx`) : « A quitté ce client » (date, motif, et s'il travaille désormais chez un autre client : nouvelle fiche là-bas, garde ou non téléphone et e-mail) ; anciens contacts listés à part avec « désormais chez … » ; « de nouveau chez … » ; suppression définitive avec le droit. Un contact retiré en modifiant la fiche est archivé (effacé seulement avec le droit, et s'il n'a aucun échange). Ses échanges passés restent sur le premier client.
- **Fiche client** (`app/(main)/client/[id]/page.tsx`, `components/crm/FicheExtras.tsx`) : étiquettes (ajout, création avec le droit), indicateurs du client (chiffre d'affaires, reste à encaisser, devis transformés, délai de signature, échanges des 90 jours, dernier échange), bouton Supprimer (sans proforma ; il faut retaper le nom), nouvelle carte des contacts.
- **Étiquettes** (`lib/crmEtiquettes.ts`, routes `/api/crm/etiquettes`, `/api/clients/[id]/etiquettes`, `components/crm/GererEtiquettes.tsx`) : 10 au plus par client, filtre dans la liste et le pipeline, gestion depuis le filtre de la liste.
- **Rapports** (`lib/crmRapports.ts`, `lib/crmRapportsServeur.ts`, `/api/crm/rapports`, page `/client/rapports`) : période (mois, mois dernier, trimestre, année, 12 mois, dates au choix, au Bénin), toute l'équipe ou un commercial (droit), sinon ses propres chiffres ; ventes, proformas émises, transformation, délai de signature, durée prospect → client, prévision pondérée, nouveaux contacts, activités, devis en attente, pertes, retards ; entonnoir ; ventes des 12 mois (graphique ou tableau) ; tableau par commercial avec barres d'objectif ; activités par type ; raisons de perte ; origines ; export Excel.
- **Objectifs** (`/api/crm/objectifs`, fenêtre dans la page Rapports) : par commercial et par mois (ventes en FCFA, nombre de ventes, nouveaux contacts, activités), plusieurs mois d'un coup.
- **Prévision pondérée** : probabilités Prospect 10 %, En discussion 25 %, Devis 50 % (Paramètres → Rôles → Suivi commercial) ; affichée dans les rapports et en tête des colonnes du pipeline.
- **Agenda** (`/api/crm/agenda`, page `/client/agenda`) : semaine (grille horaire, ligne de l'heure) ou mois ; glisser une activité prévue la décale ; clic sur un créneau libre → choix du client puis activité prévue à cette heure ; clic sur une activité → détail, Fait, Décaler / confier ; filtre par type ; agenda d'un collègue ou de l'équipe avec « Voir tous les clients ».
- **Import Excel** (`lib/crmImport.ts`, `lib/crmImportServeur.ts`, `/api/crm/import`, page `/client/import`) : modèle à télécharger ; titres reconnus même approchants ; aperçu (prêt, doublon probable avec la base ou dans le fichier, erreur) ; on coche les lignes ; commercial par e-mail ou nom, sinon un commercial par défaut ; étiquettes créées au besoin ; 1 000 lignes, 5 Mo au plus.
- **Menu** : Agenda, Rapports commerciaux, Importer des prospects (avec le droit).
- `lib/entreprise.ts` : les réglages par défaut ne fixent pas les probabilités (valeurs du code).
- Tests : `tests/crmPilotage.test.ts` (nouveau : périodes, entonnoir, prévision, objectifs, import, droits avant la grille) ; test des contacts mis à jour (archivage). **122 tests, tous passent.**

**Erreurs rencontrées & solutions**
- Le calcul de différence de schéma proposait aussi de supprimer les tables des scans de dépenses (migration d'une autre branche présente en base) → migration écrite à la main, sans ces suppressions.
- Renommer une étiquette remettait sa couleur à « gris » (valeur par défaut) → contrôle de saisie sans valeur par défaut pour la modification.
- Les réglages par défaut de l'entreprise ne compilaient plus avec le nouveau champ → champ exclu des valeurs par défaut.

**Essai complet sur la base de test (transaction annulée à la fin)**
La migration a été appliquée **dans** une transaction, tout le parcours joué, puis tout annulé (contrôle après coup : 0 client d'essai, 0 rôle créé en base). 51 vérifications sur 51 : rôles et droits ; création d'une entreprise (2 contacts) et d'un particulier ; doublon refusé ; rendez-vous prévu, visible dans l'agenda, décalé, fait avec appel de suite ; « En discussion » proposé ; Prospect → Discussion → Devis (proforma envoyée) → Client (proforma validée) ; recul impossible ; départ d'un contact vers l'autre client (lien, téléphone gardé, échanges restés) ; départ sans destination puis réactivation ; suppression d'un contact ; archivage sans le droit ; étiquette ; import (1 prête, 1 doublon, 1 erreur → 1 créée) ; rapport du commercial (3 nouveaux, 1 vente, objectif à 50 %, entonnoir, prévision) ; suppression d'un prospect sans proforma avec ses contacts et activités ; client avec proforma protégé.

**À tester / points d'attention**
- Appliquer la migration sur la base de test : `pnpm prisma migrate deploy`.
- Mettre l'utilisateur du rôle « Commercial » actuel dans « Equipe Commercial » (ou « DR Commercial »), puis vérifier les cases dans Paramètres → Rôles.
- 119 fiches sans type : à préciser (bandeau en un clic sur chaque fiche, filtre « Type à préciser » dans la liste).
- Rien n'est en production ni enregistré dans git : tout reste local sur `feature/crm`.

## 2026-12-21 (suite 5) — CRM, étape 1 : activités, Ma journée, pipeline, prospect rapide, relance des devis (branche `feature/crm`)

**Demande / Contexte**
« Étape suivante » du plan (`docs/plan-crm.md`, § 8) : noter et prévoir les échanges avec les clients, voir chaque matin ce qu'il y a à faire, suivre les prospects en colonnes, créer un prospect vite, ne plus oublier de relancer un devis.

**Modifications apportées**
- **Personnes à contacter gardées une par une** (`lib/ficheClientServeur.ts`, `lib/ficheClient.ts`, formulaire) : avant, elles étaient effacées et recréées à chaque enregistrement de la fiche ; maintenant un contact existant est modifié (il garde ses appels et rendez-vous), un nouveau est ajouté, un retiré est supprimé.
- **Base** (migration `20261221150000_crm_activites`) : droit « Noter et prévoir des activités » (`client.activites`) donné aux rôles qui ont la page Clients ; un index pour retrouver vite les activités prévues par date. La table des activités existait déjà (étape 0).
- **Règles des activités** (`lib/crmActivites.ts`, nouveau, testé) : appel, rendez-vous, e-mail, WhatsApp, visite, note, relance ; prévue ou faite ; une note est toujours « faite » ; une activité prévue demande une date ; jour au Bénin (UTC+1) ; « en retard » = jour passé, ou heure passée depuis plus d'une heure ; numéro béninois → lien WhatsApp.
- **Côté serveur** (`lib/crmActivitesServeur.ts`, nouveau, testé) : créer (pour soi par défaut, ou pour un collègue actif), marquer faite (résultat, compte rendu, prochaine action dans la foulée), décaler, confier à quelqu'un d'autre, annuler ; contact et proforma doivent être ceux du client ; une activité faite ne se décale plus ; un vrai échange avec un prospect propose « En discussion ».
- **Suivi** (`lib/crmSuiviServeur.ts`, nouveau, testé) : « mes » proformas, « mes » clients, devis envoyés sans réponse (date d'envoi prise dans l'historique de la proforma : passage à « Envoyée » ou envoi par e-mail).
- **Routes** (nouvelles) : `GET/POST /api/clients/[id]/activites`, `PATCH /api/activites/[id]` (seuls la personne assignée, celle qui a prévu, ou qui voit tous les clients), `GET /api/crm/equipe`, `GET /api/crm/journee` (soi ; un collègue ou toute l'équipe avec « Voir tous les clients »), `GET /api/crm/pipeline`. Toutes respectent la portée des clients.
- **Notifications** (`lib/notifications/evenements.ts`, groupe « Suivi commercial », canal réglable comme les autres) : activité confiée par un collègue ; rappel 15 min avant ; résumé du matin.
- **Tâches automatiques** (`lib/crmTachesServeur.ts`, nouveau ; `lib/taches/planificateur.ts`) :
  - 7 h, jours ouvrés : une activité « Relancer le devis » pour chaque proforma envoyée sans réponse depuis le délai des réglages (7 jours), une seule fois par proforma, pour son commercial (sinon celui du client, sinon son auteur) ; elle n'est pas créée si une action est déjà prévue sur la proforma ;
  - 7 h, jours ouvrés : résumé du matin à chacun (activités du jour et en retard) ;
  - toutes les 5 min : rappels des activités qui commencent dans les 15 min, une seule fois chacune.
  - Comme le reste de la minuterie, ne tourne qu'en production (`SCHEDULER_ENABLED`).
- **Écrans** :
  - fiche client : bloc « Prochaines actions » (boutons Noter un appel, Prévoir, Note ; activités prévues avec « Fait », décaler / confier, annuler ; liens Appeler et WhatsApp ; alerte si un prospect en cours n'a rien de prévu) ; « Fil d'activité » qui réunit échanges, étapes, proformas créées et modifications de la fiche, avec un filtre ; proposition « Passer en discussion » après un premier échange (`components/crm/Activites.tsx`, `components/crm/FicheActivites.tsx`, nouveaux ; `components/client/SuiviCommercial.tsx`) ;
  - **Ma journée** (`/client/journee`, nouveau) : chiffres du jour, en retard, aujourd'hui, 7 prochains jours, devis à relancer, prospects sans prochaine action ; choix d'un collègue ou de toute l'équipe pour qui voit tous les clients ;
  - **Pipeline** (`/client/pipeline`, nouveau) : une colonne par étape (nombre, montants), cartes avec commercial, ancienneté dans l'étape, devis en cours, prochaine action (rouge si en retard, orange si rien de prévu) ; glisser une carte change l'étape (seulement vers les étapes permises ; perdre, reprendre ou reculer ouvrent la fenêtre du motif) ; menu de secours sur chaque carte ; filtres commercial, origine, secteur, ville, recherche ;
  - **Prospect rapide** (`components/crm/ProspectRapide.tsx`, nouveau) : nom, téléphone, e-mail, personne à contacter, origine, besoin, et première action (cochée par défaut), avec l'alerte de doublon (extraite dans `components/client/useDoublonsClient.ts` et `AlerteDoublons.tsx`, reprises par la création de fiche complète) ;
  - liste des clients : boutons Pipeline, Prospect rapide, Fiche complète ; menu : « Ma journée » et « Pipeline » sous Clients.
- `tests/crmActivites.test.ts` (nouveau) : 15 contrôles (dates au Bénin, WhatsApp, saisie, enregistrement avec une fausse base, devis sans réponse, contacts gardés). 108 tests au total, tous passent.

**Erreurs rencontrées & solutions**
- La « prochaine action » créée en marquant une activité faite perdait le contact et la proforma (lus sur un objet qui ne les contenait pas) → passés explicitement.

**À tester / points d'attention**
- Appliquer les **deux** migrations sur la base de test : `pnpm prisma migrate deploy` (celle de l'étape 0 et celle-ci).
- Relier chaque commercial à son compte (écran Commerciaux) : sans ce lien, « Ma journée » et la portée se rabattent sur l'e-mail, qui ne correspond pour aucun des 4 commerciaux actuels.
- Les rappels, le résumé du matin et la relance automatique des devis ne partent pas en local (minuterie coupée) : à vérifier sur la production, avec l'accord du DevOps. « Ma journée » montre déjà les devis à relancer sans la minuterie.
- Glisser-déposer du pipeline : souris (ordinateur) ; sur téléphone, passer par le menu « … » de la carte.
- Rien n'est en production ni enregistré dans git.

## 2026-12-21 (suite 4) — CRM, étape 0 : étapes du client, commercial attitré, historiques, doublons (branche `feature/crm`)

**Demande / Contexte**
Faire le CRM sur une branche à part et commencer par l'étape 0 du plan (`docs/plan-crm.md`, § 8) : préparer le terrain. Réglages retenus (proposés, sans réponse contraire) : « Fidélisé » à partir de 3 proformas validées, comptées sur toute la durée ; relance d'un devis après 7 jours. Les deux se changent dans Paramètres.

**Modifications apportées**
- **Base** (`prisma/schema.prisma`, migration `20261221100000_crm_etapes_client`) :
  - fiche client : étape (`statut`, défaut Prospect) et date d'entrée, commercial attitré (liste des commerciaux), origine, potentiel estimé, besoin, motif de perte, créateur ;
  - nouvelles tables : historique des étapes, historique de la fiche client (comme celle des prestataires), activités commerciales (appel, rendez-vous, relance… — prête pour l'étape 1, pas encore d'écran) ;
  - réglages : seuil « Fidélisé » (3) et délai de relance d'un devis (7 jours).
  - **Reprise** des clients existants dans la migration : étape d'après leurs proformas (mêmes critères de vente que les chiffres : validée, payée, soldée, ou archivée payée), une ligne d'historique « Reprise du 21/12/2026 » par client, commercial attitré = celui qui revient le plus sur ses proformas. Essai en lecture seule sur la base de test : 70 prospects, 43 clients, 6 fidélisés ; 90 clients reçoivent un commercial.
  - **Droits** repris sans rien retirer : la page Clients donne « Voir tous les clients » ; « Modifier un client » donne « Changer l'étape » et « Changer le commercial attitré » ; « Faire reculer l'étape » aux administrateurs.
- **Règle des étapes** (`lib/crmEtapes.ts`, nouveau, testée) : envoyée → Devis, première vente → Client, N ventes → Fidélisé, tout seul ; jamais de recul automatique ; « Perdu » à la main avec motif, et une nouvelle proforma envoyée ou validée fait repartir le client ; à la main, ni au-dessus ni en dessous de ce que les proformas prouvent ; reculer = droit à part + motif.
- **Côté serveur** (`lib/crmEtapesServeur.ts`, nouveau) : branché dans `journaliserProforma` (`lib/proformaHistoriqueServeur.ts`) : tout changement de statut d'une proforma, quelle que soit la route (modification, envoi par e-mail, encaissement, annulation d'écriture), fait avancer l'étape du client dans la même transaction, et donne au client sans commercial celui de la proforma (s'il est seul). Baisser le seuil « Fidélisé » fait passer tout de suite les clients qui l'atteignent.
- **Historique de la fiche client** (`lib/ficheClientHistorique.ts`, nouveau) : écrit à chaque modification (`lib/ficheClientServeur.ts`) et quand la fiche est complétée d'après une facture normalisée (`lib/miseAJourFicheServeur.ts`).
- **Portée** (`lib/clientPortee.ts`, nouveau) : sans « Voir tous les clients », un commercial voit ceux dont il est le commercial attitré, ceux qu'il a créés, ceux sans commercial et ceux de ses proformas. Appliquée à la fiche (lecture, modification, suppression, étape) et à la liste de la page Clients. Le formulaire de proforma garde la liste complète des noms (choisir un client existant plutôt que créer un doublon).
- **Routes** : `GET/PUT/DELETE /api/clients/[id]` (suivi commercial, portée, droit de réattribuer — prendre pour soi un client sans commercial reste permis ; suppression refusée s'il y a des activités), `POST /api/clients/[id]/etape` (nouveau), `GET /api/clients/doublons` (nouveau, `lib/doublonsClient.ts` : même IFU, même téléphone, même e-mail, nom ressemblant), `POST /api/clients` (créateur, commercial par défaut = soi), `POST /api/factures` (client créé depuis la proforma : créateur, commercial, historique), `/api/budget-config` (deux réglages), `GET /api/gestionnaires` ouvert à la page Clients.
- **Écrans** :
  - fiche client : fil d'Ariane (étape en couleur, dates au survol, bandeau « Perdu » avec motif), boutons d'étape permis (passer en discussion, marquer perdu, reprendre, revenir en arrière) avec leur fenêtre, carte « Historique du suivi » (étapes et modifications de la fiche) ; `components/client/SuiviCommercial.tsx` (nouveau) ;
  - formulaire de fiche : section « Suivi commercial » (commercial attitré, origine, potentiel, besoin) ;
  - création d'un client : alerte « Ce client existe peut-être déjà » (avertissement, pas un refus) ;
  - liste : « Clients et prospects », colonnes Étape et Commercial, filtres par étape (avec le nombre) et par commercial ;
  - Paramètres → Rôles : carte « Suivi commercial » (seuil et délai) ; module de droits « Clients et prospects » (nouvelles cases).
- **Commercial relié à un compte** (demandé en cours de route : la fonction n'existait pas, le rapprochement se faisait seulement par l'e-mail) :
  - base : `Gestionnaire.userId` (un compte = au plus un commercial), dans la même migration, avec reprise par e-mail identique — essai sur la base de test : **aucun** des 4 commerciaux n'a le même e-mail qu'un compte, ils sont à relier à la main ;
  - `lib/commercialDuCompte.ts` (nouveau) : « ce commercial est l'utilisateur connecté » = relié à son compte, ou, s'il n'est relié à aucun compte, même e-mail. Utilisé par la portée des proformas (`lib/proformaPortee.ts`), celle des clients et le commercial attitré par défaut ;
  - routes : `/api/gestionnaires` et `/api/gestionnaires/[id]` acceptent le compte (refus s'il est désactivé ou déjà relié, `lib/commercialCompteServeur.ts`), `GET /api/gestionnaires/comptes` (nouveau, liste des comptes actifs) ;
  - écrans Commerciaux : choix du compte à la création et à la modification (proposition automatique si un compte a le même e-mail), compte affiché sur la fiche et sur la liste (« Aucun compte relié » en orange) ; `components/commercial/ChoixCompte.tsx` (nouveau).
- **Fiche client plus claire** : le nom est celui de l'entreprise (ou « Nom et prénom » pour un particulier) ; « Coordonnées principales » de l'entreprise ou de la personne ; « Personnes à contacter » (plusieurs, une principale) juste en dessous, avec une aide selon le type ; « Suivi commercial » ensuite.
- `tests/crm.test.ts` (nouveau) : 23 contrôles (étapes, passage automatique avec une fausse base, changement à la main, commercial relié au compte, historique de la fiche, doublons).

**Erreurs rencontrées & solutions**
- Trois attentes de test étaient fausses, pas le code (reprise d'un perdu dont le devis est encore ouvert ; sigle seul reconnu comme doublon ; identifiant du client dans l'historique) → tests corrigés.
- `app/api/budget-config/route.ts` a des fins de ligne mélangées : modifications faites une à une.

**Vérifications**
- Types (`tsc`) : aucune erreur. Contrôle du code : aucune remarque. Tests : 93 réussis sur 93.
- Reprise essayée en lecture seule sur la base de test (voir ci-dessus).

**À tester / points d'attention**
- **La migration n'est pas appliquée** : à lancer sur la base de test (`pnpm prisma migrate deploy`). Sans elle, la fiche client et les changements de statut des proformas échouent : code et migration doivent partir ensemble. Rien n'est en production ; la mise en production se fera avec le DevOps.
- **Relier chaque commercial à son compte** (Commerciaux → fiche → Modifier → Compte utilisateur) : sans ce lien, un commercial ne retrouve « ses » proformas et clients que si son e-mail est le même que celui de son compte.
- Pour que les commerciaux ne voient que leurs clients : décocher « Voir tous les clients et prospects » pour le rôle Commercial (Paramètres → Rôles). Par défaut, rien ne change.
- Les personnes à contacter sont encore remplacées en bloc à chaque enregistrement de la fiche : à revoir à l'étape 1, pour qu'une activité garde son contact.
- À essayer à l'écran : envoi d'une proforma d'un prospect (→ Devis envoyé), validation (→ Client), marquer perdu puis reprendre, alerte de doublon, filtre par étape.

## 2026-12-21 (suite 3) — Plan du CRM (suivi commercial)

**Demande / Contexte**
Passer au CRM pour les commerciaux (prospects, discussions, devis, relances, rendez-vous) : préparer le terrain puis enchaîner sur les fonctions importantes. Fil d'Ariane voulu : prospect → en discussion → devis → client (proforma validée) → fidélisé (à partir d'un nombre de proformas validées). Garder la table des clients avec un statut, et des tables annexes pour les appels, rappels et rendez-vous.

**Modifications apportées**
- `docs/plan-crm.md` (nouveau) : principe, étapes et règles de passage, données à ajouter, écrans, automatismes, droits, décisions à prendre, ordre de réalisation (étape 0 préparation, étape 1 fonctions indispensables, étape 2 pilotage). Aucun code modifié.

**Vérifications**
- Mesure en lecture seule sur la base de test : 119 clients ; 70 sans proforma validée, 33 avec une, 10 avec deux, 6 avec trois ou plus ; aucun contact enregistré ; 4 commerciaux actifs.

**À tester / points d'attention**
- Décisions attendues avant l'étape 0 : seuil de fidélisation, période de calcul, délai de relance des devis (voir le plan, § 7).

## 2026-12-21 (suite 2) — Tests automatiques en local, lancement avant déploiement proposé au DevOps (audit général G1)

**Demande / Contexte**
Reprendre l'audit par la priorité n° 1 de l'audit général : des tests automatiques lancés avant chaque déploiement, pour qu'une modification ne casse plus une règle d'argent sans que personne ne le voie.
Avant cela, revérification (sans modification) de la catégorie des paiements CampTrack : CampTrack envoie le code `PRESTATION`, Proforma l'enregistre sur la sortie de caisse dans les trois cas (caisse seule, proforma, ligne de budget) et l'affiche « Prestations / sous-traitance » ; builds de Proforma et de CampTrack réussis, 315 tests CampTrack réussis.

**Modifications apportées**
- `tests/` (nouveau) : 70 contrôles, avec le lanceur de tests intégré à Node.js via `tsx` (déjà installé, aucune dépendance ajoutée) :
  - `caisse.test.ts` : solde jamais négatif, période clôturée (jour à l'heure du Bénin), arrondi au centime, catégorie seulement sur une sortie, apport, transfert ;
  - `budget.test.ts` : plafond = accordé + dépassements approuvés, dépenses annulées exclues, tolérance d'arrondi, ligne non accordée ou retirée, budget fermé, séparation des tâches, dates, alertes 80 / 100 % ;
  - `vente.test.ts` : encaissement (reste à payer, solde, paiement total), échéancier, remise encadrée (plafond, prix sous le catalogue), verrou et validité de la proforma, conversion en FCFA ;
  - `achats.test.ts` : TVA / AIB / m² d'un bon, changement de statut et retard des factures prestataires, double paiement et catégorie des paiements CampTrack ;
  - `droitsRoutes.test.ts` : chaque route de `app/api` (118) appelle une fonction de contrôle des droits ;
  - `aides/fausseBase.ts` : fausse base en mémoire (aucun accès à une vraie base) ; `README.md` : lancer et écrire un test.
- `package.json` : commandes `test` et `verifier` (types + contrôle du code + tests). Seuls les scripts changent : aucun fichier de versions modifié.
- **Déploiement non modifié** : un lancement des tests par GitHub avant chaque déploiement avait été préparé (`.github/workflows/tests.yml` et un job dans `deploy.yml`), puis retiré à la demande de l'utilisateur — rien ne touche la production ni le déploiement sans l'accord du DevOps. La proposition est rangée dans `docs/proposition-devops-verifications.md` (nouveau), pour le DevOps.
- `docs/audit-general-2026-12.md` (G1 fait en local, lancement avant déploiement et I2 proposés au DevOps), `docs/dette-technique.md` (points 1 et 6), `docs/audit-gestion-financiere.md` (feuille de route, étape 1).

**Erreurs rencontrées & solutions**
- Vitest (l'outil de CampTrack) installé d'abord, puis retiré : npm 10, celui de l'image de production, plante en l'ajoutant à `package-lock.json` (« edgesOut ») ; npm 11 y arrive, mais `npm ci` de npm 10 refuse ensuite le fichier (« Missing: esbuild… »). Le déploiement aurait échoué. Remplacé par le lanceur intégré à Node.js, sans nouvelle dépendance. Projet remis exactement à l'état d'avant (`package.json`, `pnpm-lock.yaml`, modules).
- PowerShell lit `[id]` comme un motif dans les chemins : utiliser `-LiteralPath` pour lire les routes à crochets.

**Vérifications**
- 70 / 70 avec Node 24 et avec Node 20 (celui de GitHub et de l'image), et dans une copie du projet sans `.env` (comme sur GitHub).
- Règle du solde et règle du plafond cassées volontairement : exactement les 3 tests concernés échouent ; code remis.
- `pnpm verifier` : types sans erreur, contrôle du code sans avertissement, 70 tests réussis.
- Tout a tourné sur la machine de développement uniquement : rien sur GitHub, rien sur le VPS. `.github/` identique à git.

**À tester / points d'attention**
- Lancer `pnpm test` (ou `pnpm verifier`) avant chaque envoi : pas encore automatique.
- À soumettre au DevOps : `docs/proposition-devops-verifications.md` (tests avant déploiement) et le passage à un seul outil d'installation (I2), à essayer avec Docker.
- Les fichiers de tests sont vérifiés (types, contrôle du code) par la construction de l'image comme le reste du projet : ils passent.
- Toute nouvelle règle d'argent arrive avec son test (voir `tests/README.md`).

## 2026-12-21 (suite) — Catégorie automatique des paiements CampTrack dans la caisse

**Demande / Contexte**
Les sorties de caisse créées par CampTrack (paiements de prestataires, de superviseurs, lots Mobile Money) arrivaient sans catégorie : elles n'étaient pas classées dans les états de dépenses par catégorie.

**Modifications apportées**
- `lib/depenses/paiementCampTrack.ts` : `categorieCampTrackSchema` (catégorie facultative ; une valeur inconnue est ignorée, jamais refusée) et `categorieCampTrack()` (« Prestation / sous-traitance » par défaut, CampTrack payant des prestataires).
- `app/api/integration/cash-journal/depenses/route.ts` (paiements individuels), `app/api/integration/cash-journal/lots-paiement/route.ts` et `depenses-groupees/route.ts` (lots), `lib/depenses/enregistrerLotPaiement.ts` : champ `categorie` accepté et transmis aux trois chemins d'écriture (ligne de budget, proforma sans budget, caisse seule).
- Une ligne de budget qui a sa propre catégorie la garde (règle déjà en place dans `enregistrerDepense`).
- La catégorie ne fait pas partie du contrôle anti-doublon : un paiement repris avec la même référence, envoyé avant ce changement, reste reconnu comme « déjà payé ».

**Erreurs rencontrées & solutions**
- Une coupure (vers 4 h 20–5 h 50) a rempli de zéros plusieurs fichiers en cours d'écriture : ce fichier HISTORIQUE.md, côté CampTrack son HISTORIQUE.md, `package.json`, `docs/INTEGRATION_FINANCE_PAIEMENTS_GROUPES.md` et deux fichiers de tests, ainsi que le cache `tsconfig.tsbuildinfo`. Le code des deux projets était intact. Fichiers remis depuis git, puis ajouts refaits (cette entrée, tests et document CampTrack). Contrôle du contenu de tous les fichiers des deux projets (et des `.env`) : plus aucun fichier abîmé ; git intact (`git fsck`).
- Attention : git ne voyait pas `package.json` de CampTrack comme modifié (même taille, même date) ; seul un contrôle du contenu l'a révélé.

**Vérifications**
- Types sur tout le projet : aucune erreur.

**À tester / points d'attention**
- Après déploiement des deux applications : un paiement CampTrack doit apparaître dans la caisse avec la catégorie « Prestation / sous-traitance ».

## 2026-12-21 — Historique de la fiche prestataire, audit général et deux régressions corrigées

**Demande / Contexte**
1. Suivre l'historique de la fiche prestataire (comme le statut et le département).
2. Refaire un audit complet de l'application : défauts, régressions, améliorations au regard des outils courants de finance et de CRM (le chantier CRM viendra plus tard).

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220180000_historique_fiche_prestataire` : table `FournisseurFicheHistorique` (champ, ancienne et nouvelle valeur, source CREATION / SAISIE / FACTURE, référence de la facture, auteur, date).
- `lib/ficheFournisseurHistorique.ts` (nouveau) : champs suivis (entreprise, nom, prénom, IFU, téléphone, e-mail, adresse, domaine, type, dates de contrat), comparaison avant / après, écriture.
- `app/api/fournisseurs/route.ts` : création tracée. `app/api/fournisseurs/[id]/route.ts` : chaque champ modifié tracé ; historique renvoyé avec la fiche.
- `lib/miseAJourFicheServeur.ts`, `app/api/factures-fournisseurs/route.ts` : mise à jour d'après une facture tracée avec sa référence et l'auteur, dans la même transaction.
- `components/fournisseurs/FicheHistoriqueCard.tsx` (nouveau), `app/(main)/fournisseur/[id]/page.tsx` : coordonnées de la fiche (IFU, téléphone, e-mail, adresse, domaine) et « Historique de la fiche » sur la page du prestataire.
- `docs/audit-general-2026-12.md` (nouveau) : audit général.
- **Régression corrigée** : `package-lock.json` — l'outil de lecture des PDF (`unpdf`) n'y figurait pas ; l'image de production (`npm ci`) n'aurait pas pu se construire. Ajouté avec `npm install --package-lock-only` ; aucune autre version modifiée.
- **Régression corrigée** : `components/FactureFournisseurModal.tsx` — date affichée en anglais, maintenant en français.

**Erreurs rencontrées & solutions**
- Base de test momentanément injoignable et machine chargée → essais relancés.
- Nettoyage de l'essai d'historique interrompu par une coupure → fiche d'essai supprimée ensuite (historique supprimé avec elle).

**Vérifications**
- Essai réel (7/7) : création tracée ; seuls les champs modifiés tracés, ancienne → nouvelle valeur ; réenregistrement sans changement → rien ; mise à jour d'après une facture tracée avec référence et auteur ; historique renvoyé du plus récent au plus ancien.
- Types et contrôle du code sur tout le projet : aucune erreur. Les 118 routes contrôlent les droits.
- Compilation de production (dossier séparé `.next-verif`, supprimé ensuite) : compilation, types, contrôle du code et 59 pages réussis ; dernière étape (paquet autonome) coupée par la limite de temps de l'essai → à confirmer au premier déploiement.
- `docs/dette-technique.md` : point 3 (droits sur les routes) coché.

**À tester / points d'attention**
- Voir `docs/audit-general-2026-12.md`, partie 7 (priorités).
- En production : migrations `20261220150000` à `20261220180000` (`migrate deploy`).

## 2026-12-20 (suite 9) — Fiches client et prestataire complétées d'après les factures lues

**Demande / Contexte**
Chaque fois qu'une facture normalisée passe (facture de vente pour un client, facture reçue d'un prestataire ou fournisseur), proposer de mettre à jour la fiche avec ce qu'elle porte (IFU, etc.), pour enrichir la base au fil de l'eau.

**Règles retenues**
- Informations reprises : IFU, téléphone, adresse, e-mail (lus sur la facture, pour l'émetteur comme pour le client).
- Une case par information, dans l'aperçu de la lecture : champ vide sur la fiche → coché d'office ; valeur différente → proposée en remplacement, décochée d'office.
- Compléter un champ vide : permis à quiconque enregistre la facture. Remplacer une valeur : droit « Modifier un client » / « Modifier un prestataire » (sinon case grisée).
- L'IFU n'est jamais remplacé (un autre IFU = une autre entreprise) ; IFU ou e-mail déjà sur une autre fiche → signalé, non repris.
- Client : seulement si le client de la facture est celui de la proforma (même nom ou même IFU).
- Même téléphone reconnu malgré l'ancien format (8 chiffres) et le nouveau (10 chiffres avec « 01 ») ; même adresse si l'une contient l'autre.
- Le serveur recalcule la proposition à l'enregistrement : seuls les champs cochés ET encore proposés sont écrits.

**Modifications apportées**
- `lib/factureNormalisee.ts` : coordonnées (adresse, téléphone, e-mail) lues aussi pour le client ; lecture commune `lireCoordonnees`.
- `lib/miseAJourFiche.ts` (nouveau, écran et serveur) : comparaison fiche / facture, champs proposés, cases par défaut.
- `lib/miseAJourFicheServeur.ts` (nouveau) : propositions pour un client ou un prestataire, écriture des champs cochés, ligne d'historique « Fiche client complétée » sur la proforma.
- `lib/proformaHistorique.ts` : action d'historique `FICHE_CLIENT`.
- `lib/factureNormaliseeServeur.ts` : la lecture renvoie la fiche à compléter (client de la proforma / prestataire choisi ou reconnu) ; l'avertissement « fiche sans IFU » laisse place à la proposition.
- Routes : `factures-normalisees/lire`, `factures/[id]/documents`, `factures/[id]/paiements`, `factures-fournisseurs/lire`, `factures-fournisseurs` (POST) : champ `majFiche` (cases cochées) appliqué après l'enregistrement. L'IFU du prestataire n'est plus ajouté d'office sans la case.
- `components/MiseAJourFicheChoix.tsx` (nouveau) : encadré « Mettre à jour la fiche … avec la facture » et ses cases.
- `components/proforma/LectureFactureNormalisee.tsx`, `PiecesProformaCard.tsx`, `caisse/EncaissementClientDialog.tsx`, `FactureFournisseurModal.tsx` : encadré affiché dans l'aperçu de lecture, cases envoyées avec le formulaire.

**Erreurs rencontrées & solutions**
- Base de test momentanément injoignable → essai relancé après quelques secondes.

**Vérifications**
- Lecture : 100 % sur les deux exemples ; coordonnées du client lues (essai avec un bloc client rempli).
- Essai réel (base de test, 14/14) : IFU du client proposé seul ; case décochée → fiche inchangée ; cochée → IFU ajouté, historique de la proforma ; relue → plus rien à proposer. Prestataire : IFU et téléphone vides proposés, adresse en remplacement, e-mail déjà sur une autre fiche signalé ; sans droit, remplacement refusé ; enregistrement → champs cochés écrits, adresse gardée ; avec droit, adresse remplacée. Données supprimées.
- Essai précédent des factures prestataires relancé (21/21).
- Écran : cases et envoi vérifiés sur la facture prestataire et l'encaissement client.
- Types : 0 erreur ; lint : aucun avertissement.

**À tester / points d'attention**
- L'encaissement réussi n'a pas été rejoué en base (il crée des écritures de caisse) : même code que les pièces de la proforma, vérifié à l'écran.
- Les fiches prestataire n'ont pas d'historique de modification : la mise à jour n'y laisse pas de trace (celle du client est notée sur la proforma).

## 2026-12-20 (suite 8) — Lecture automatique des factures prestataires et IFU des prestataires (audit 4.4)

**Demande / Contexte**
Même principe que pour les factures normalisées émises : on dépose la facture du prestataire et le formulaire se remplit. Décisions prises :
- facture au nom d'une autre entreprise que Reseaupub → refusée, demander une facture au nom de Reseaupub ;
- facture d'un bon de commande : même montant que le bon (l'AIB est toujours à la charge de celui qui émet ; s'il l'a payé en ligne, la facture garde le montant du bon) ;
- prestataire introuvable → proposer les fiches au nom ressemblant (ex. « Bryan » / « Brayan ») ou créer une fiche préremplie (nom, IFU, téléphone, adresse, e-mail) ; l'IFU manquant d'une fiche est complété d'office ;
- bon de commande proposé automatiquement ;
- scan ou photo illisible → formulaire à remplir à la main.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220170000_lecture_facture_prestataire` : IFU sur la fiche prestataire (unique) ; sur la facture prestataire : lue automatiquement, code MECeF, total du document, AIB déjà payé en ligne ; index sur la référence.
- `lib/factureNormalisee.ts` : lecture de l'adresse, du téléphone et de l'e-mail de l'émetteur (pour préremplir une fiche) ; ressemblance de deux noms (`similariteNoms`, seuil 75 %).
- `lib/factureNormaliseeServeur.ts` : `lireFacturePrestataire` — contrôles : au nom de l'entreprise, pas une facture de Reseaupub, facture de vente, déjà enregistrée (même référence, fichier renommé compris) ; prestataire par IFU, sinon noms ressemblants ; IFU du prestataire choisi différent ou déjà pris par une autre fiche → refus ; bons sans facture du prestataire, ceux du même montant en premier ; montant différent du bon → refus ; AIB payé en ligne alors que le bon en retient → avertissement.
- `app/api/factures-fournisseurs/lire/route.ts` (nouveau) : lecture sans enregistrement.
- `app/api/factures-fournisseurs/route.ts` : à l'enregistrement, contrôles refaits ; référence et date du document ; montant du bon (sinon total du document) ; IFU ajouté à la fiche s'il manquait.
- `app/api/factures-fournisseurs/[id]/route.ts` : facture lue → référence, montant, date et prestataire non modifiables.
- `app/api/fournisseurs/route.ts`, `app/api/fournisseurs/[id]/route.ts` : champ IFU (espaces retirés, contrôlé ; « IFU déjà pris » en clair) ; en modification, l'IFU n'est touché que s'il est envoyé.
- `components/FournisseurForm.tsx`, `components/FournisseurModal.tsx` : champ IFU ; fiche préremplie possible à la création.
- `components/FactureFournisseurModal.tsx` : la facture se dépose en premier ; lecture et contrôles affichés ; prestataire choisi d'office (IFU) ou proposé (« Est-ce l'un de ces prestataires ? ») avec « Créer sa fiche (préremplie) » ; bon du même montant choisi d'office et marqué « ✓ montant de la facture » ; référence, date, montant verrouillés ; bouton bloqué en cas de refus ; scan → saisie à la main.
- `components/proforma/LectureFactureNormalisee.tsx` : textes de l'aperçu adaptables.
- `docs/audit-gestion-financiere.md` : 4.4, IFU de la fiche et saisie de la facture prestataire marqués faits.

**Erreurs rencontrées & solutions**
- Le bloc de coordonnées de l'émetteur coupe l'e-mail en fin de ligne (« …@GMAIL.CO » puis « M ») → morceaux recollés.
- Essai : la base de test contient déjà une fiche au nom très proche de celui de l'exemple ; elle est proposée en premier, ce qui est le bon comportement → vérification de l'essai ajustée.

**Vérifications**
- Lecture : 100 % sur les deux exemples ; adresse, téléphone, e-mail de l'émetteur lus.
- Essai réel sur la base de test (21/21) : exemple refusé (au nom d'une autre société) ; IFU créé, doublon d'IFU et IFU invalide refusés ; noms ressemblants proposés ; bon du même montant proposé, autre montant refusé ; prestataire d'un autre IFU refusé ; enregistrement (référence et date du document, montant du bon, AIB payé gardé, IFU ajouté à la fiche) ; relue : reconnue par IFU et doublon refusé (fichier renommé compris) ; modification verrouillée ; IFU gardé si non envoyé ; photo → saisie à la main. Données d'essai supprimées.
- Écran (faux serveur) : prestataire proposé puis bon choisi d'office ; prestataire reconnu par IFU ; refus (bouton bloqué) ; scan (saisie libre) ; fiche préremplie.
- Types : 0 erreur ; lint : aucun avertissement.

**À tester / points d'attention**
- En production : appliquer les migrations (`migrate deploy`) et installer `unpdf`.
- Exemple d'une facture liée à un bon de commande attendu : vérifier si le numéro du bon y figure, pour le retrouver par son numéro.
- Seules les factures de vente (FV) sont prises ; les factures d'avoir ne le sont pas encore.

## 2026-12-20 (suite 7) — Lecture automatique des factures normalisées (audit 4.2)

**Demande / Contexte**
Ne plus saisir la facture normalisée à la main : on la dépose, tout se remplit, on vérifie et on corrige ce qui n'est pas sensible. Deux exemples fournis dans `docs/exemples/` : une facture de vente de ReseauPub et une facture d'un prestataire. Choix de l'utilisateur :
- refus (avec message clair) si l'IFU de l'émetteur n'est pas celui de l'entreprise (Paramètres) ;
- client différent : simple avertissement ;
- lecture aux deux endroits : pièces de la proforma et encaissement client (fiche proforma et journal de caisse).

**Modifications apportées**
- `package.json` : outil de lecture de PDF `unpdf` (sans dépendance système, fonctionne dans Next.js).
- `lib/factureNormalisee.ts` (nouveau, écran et serveur) : lecture du texte d'une facture e-MECeF :
  - référence (tiret reconstruit, nom du fichier en appui), date, heure et code MECeF, compteurs ;
  - émetteur et IFU, client et IFU, numéro de proforma (« RP-PRO-AA/MM-NNNN » reconstruit) ;
  - total, lignes, taxes (groupe, HT, TVA), modes de paiement (reliés aux moyens de l'application), AIB déjà payé ;
  - taux de détection sur 12 informations principales ; comparaison de noms tolérante.
- `lib/factureNormaliseeServeur.ts` (nouveau) :
  - contrôles : émetteur (IFU obligatoire), facture de vente seulement, proforma indiquée, client et IFU, montant comparé au total et au reste, TVA, doublon (même référence, tirets ignorés) ;
  - `preparerFactureDeposee` : appelé à chaque enregistrement ; facture lue → numéro, montant et date pris du document ; scan ou photo → numéro et montant obligatoires, doublon refusé.
- `app/api/factures-normalisees/lire/route.ts` (nouveau) : lecture sans enregistrement, pour les écrans (droit « pièces » ou « encaisser », portée respectée).
- `prisma/schema.prisma` + migration `20261220160000_lecture_facture_normalisee` : sur la pièce, « lue automatiquement », code MECeF, avertissements du dépôt ; index sur le numéro. Appliquée sur la base de test seulement.
- `app/api/factures/[id]/documents/route.ts`, `[documentId]/route.ts`, `app/api/factures/[id]/paiements/route.ts` : mêmes contrôles à l'enregistrement ; numéro, montant et date d'une facture lue non modifiables ; à l'encaissement, une facture déjà jointe à la proforma est reprise au lieu d'être rangée deux fois.
- `components/proforma/LectureFactureNormalisee.tsx` (nouveau) : résultat de la lecture (taux, contrôles en vert / orange / rouge).
- `components/proforma/PiecesProformaCard.tsx` : lecture dès le choix du fichier, champs remplis et verrouillés, enregistrement bloqué en cas de refus ; mention « lue automatiquement » et avertissements sur la liste des pièces.
- `components/caisse/EncaissementClientDialog.tsx` : la facture passe en premier ; au journal de caisse, zone « Déposez la facture normalisée » qui choisit la proforma indiquée ; nature, montant, moyen de paiement (donc la caisse) et facture préremplis ; relecture si l'on choisit une autre proforma.
- `docs/audit-gestion-financiere.md` : étape simple de la 4.2 marquée faite.

**Erreurs rencontrées & solutions**
- Le texte lu perd des tirets (« EM01019631734 », « RPPRO26/110383 ») et sort parfois lettre par lettre → reconstruction d'après le format fixe ; vérifié aussi avec un fichier renommé.
- Montage d'essai : module de connexion et nom du fichier d'essai manquants, fausse caisse sans le champ « visible » → corrigés (rien à voir avec l'application).
- Deux fichiers en fins de ligne Windows : mes remplacements ne les trouvaient pas → scripts adaptés.

**Vérifications**
- Lecture des deux exemples : 100 % des 12 informations, avec ou sans le nom d'origine du fichier.
- 15 essais réels sur la base de test, tous bons :
  - lecture, proforma retrouvée d'office, contrôles concordants ;
  - autre proforma : avertissements sans refus ;
  - facture du prestataire refusée (lecture, pièces, encaissement : rien d'enregistré) ;
  - pièce jointe avec numéro, montant et date du document même si la saisie dit autre chose ;
  - doublons refusés (même proforma, autre proforma, fichier renommé, numéro écrit autrement) ;
  - modification : numéro, montant et date verrouillés, envoi et relance modifiables ;
  - photo : numéro et montant exigés, puis jointe ;
  - données et fichiers d'essai supprimés.
- Essai d'écran dans un navigateur (fenêtre d'encaissement depuis le journal de caisse) : proforma choisie d'office, « Paiement total » 106 200, Mobile Money et sa caisse, champs verrouillés, envoi correct ; cas refusé : bouton bloqué.
- Vérification du code : 0 erreur. Contrôle de style : propre.

**À tester / points d'attention**
- Mettre à jour la base de production (`migrate deploy`) au prochain déploiement, et installer les dépendances (`unpdf`).
- Les anciennes factures jointes ne sont pas relues.
- Le taux de 100 % vaut pour les PDF d'origine de la plateforme e-MECeF ; un scan ou une photo n'a pas de texte à lire (saisie à la main).
- Factures d'avoir : refusées pour l'instant (à prévoir avec l'avoir de la 4.2).
- Suite possible : même lecteur pour les factures des prestataires (IFU du prestataire, client = ReseauPub, AIB déjà payé).

## 2026-12-20 (suite 6) — Motif de perte des proformas (audit 4.1, ligne 6)

**Demande / Contexte**
Savoir pourquoi les affaires sont perdues : un motif demandé quand une proforma est archivée ou annulée. Sur la base de test, 265 proformas archivées ou annulées n'avaient aucun motif ni trace. Choix retenus (les mêmes que d'habitude, recommandés) :
- liste fixe : prix trop élevé, délai ne convient pas, concurrent retenu (nom facultatif), sans réponse du client, projet abandonné ou reporté, erreur ou doublon, autre (précision obligatoire) ;
- même liste pour l'archivage et l'annulation ;
- pas de motif pour ranger une proforma soldée (ce n'est pas une perte), ni pour archiver une proforma déjà annulée ;
- les anciennes restent « non renseigné », sauf celles archivées automatiquement avec une trace (« sans réponse du client »).

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220150000_motif_perte` : motif, précision, date et auteur de la perte sur la proforma. Appliquée sur la base de test seulement (0 ancienne proforma avec trace d'archivage automatique : rien n'a été repris).
- `lib/motifPerte.ts` (nouveau, écran et serveur) : liste et libellés, quand le motif est demandé, contrôle de la précision, résumé.
- `app/api/factures/[id]/route.ts` :
  - archivage (sauf proforma soldée) ou annulation sans motif → réponse « motif demandé » ; « Autre » sans précision → refus ;
  - motif, date et auteur enregistrés, ajoutés à la ligne « Statut » de l'historique ;
  - proforma reprise (repasse dans un autre statut) → motif effacé, l'historique le garde.
- `lib/archive-service.ts` : l'archivage automatique des offres expirées note « Sans réponse du client » (offre expirée le …).
- `components/proforma/MotifPerteDialog.tsx` (nouveau) : fenêtre de choix du motif, et rappel du motif sur la fiche.
- `app/(main)/facture/[id]/page.tsx` : la fenêtre s'ouvre avant d'archiver ou d'annuler ; rappel « Motif de perte » sur la fiche d'une proforma archivée ou annulée.
- `app/(main)/facture/page.tsx` : cartes « Annulée » / « Archivée » → répartition par motif cliquable (avec « Non renseigné ») ; motif sous le statut de chaque ligne ; colonne « Motif de perte » dans l'export Excel.
- `docs/audit-gestion-financiere.md` : ligne « Motif de perte » marquée faite.

**Erreurs rencontrées & solutions**
- Première série d'essais coupée par mon délai d'attente (base de test lente) → relancée sans limite.
- Dans mon montage d'essai, le bloc « lancement direct » de `lib/archive-service.ts` s'est déclenché et a arrêté l'essai : aucune proforma n'a été archivée (vérifié dans l'historique), rien n'est resté. Montage corrigé (bloc neutralisé pour l'essai seulement).
- Une coupure de la base de test au démarrage d'un essai → relancé.
- Vérification du code : 2 erreurs (filtre par motif déclaré avant le filtre d'alerte dont il dépend sur la liste, statut possiblement vide sur la fiche) → corrigées. Message d'erreur en anglais pour un motif inconnu → en français.

**Vérifications**
- 15 essais réels sur la base de test, tous bons :
  - règles (quand le motif est demandé, précision de « Autre », résumé) ;
  - archiver sans motif → motif demandé ; « Autre » sans précision et motif inconnu → refusés ;
  - archivée avec « Concurrent retenu (Agence X) » : motif, auteur, date et ligne d'historique ;
  - reprise en brouillon : motif effacé, historique conservé ;
  - annuler sans motif → motif demandé ; annulée « Prix trop élevé » ; puis archivée sans nouveau motif ;
  - archivage automatique d'une offre expirée : « Sans réponse du client » ;
  - données d'essai supprimées.
- Vérification du code : 0 erreur. Contrôle de style : propre.

**À tester / points d'attention**
- Mettre à jour la base de production (`migrate deploy`) au prochain déploiement.
- La liste des motifs est fixe pour garder des chiffres comparables ; on pourra la rendre réglable dans Paramètres si besoin.
- Un rapport « Affaires perdues » (montants par motif, par client, par commercial, taux de transformation) pourra venir avec le suivi commercial (CRM).

## 2026-12-20 (suite 5) — Remise encadrée des proformas (audit 4.1, ligne 5)

**Demande / Contexte**
Encadrer les remises, avec tous les réglages dans les paramètres, et pouvoir donner à certains comptes (comme l'administrateur) le droit de faire des remises hors limite. Choix de l'utilisateur :
- seuil d'accord 10 %, plafond 30 % (modifiables) ;
- les prix unitaires baissés sous le prix du catalogue comptent comme une remise ;
- droit « hors limite » : ni seuil ni plafond, motif quand même demandé ;
- en attente d'accord : la proforma s'enregistre, mais ne peut être ni envoyée ni validée ; PDF marqué « projet » ;
- au départ, les deux droits vont à l'administrateur et à la direction ;
- on peut approuver sa propre demande.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220140000_remise_encadree` :
  - réglages : seuil d'accord, plafond (vide = aucun), prix baissés comptés ;
  - proforma : taux effectif, motif, état de l'accord (en attente, accordée, refusée), taux accordé, demandé par, décidé par / le, commentaire ;
  - droits `proforma.remiseHorsLimite` et `proforma.approuverRemise` donnés aux rôles qui ont la page Proforma et sont administrateurs ou direction (sur la base de test : « Admin » et « informatique »).
  - Les proformas existantes ne changent pas : la règle s'applique à leur prochaine modification de prix ou de remise.
  - Appliquée sur la base de test seulement.
- `lib/remiseProforma.ts` (nouveau, écran et serveur) : calcul du taux effectif (remise + baisses sous le catalogue, rapportées au total au prix du catalogue ; proformas en FCFA seulement pour le catalogue) et décision (libre, accord, hors limite, au-dessus du plafond).
- `lib/remiseProformaServeur.ts` (nouveau) :
  - lecture des réglages, prix du catalogue ;
  - application de la règle :
    - motif obligatoire au-dessus du seuil ;
    - une remise déjà accordée n'est pas redemandée tant qu'elle ne monte pas ;
    - le même taux déjà en attente ne relance pas la demande ;
    - retour sous le seuil : plus d'accord ;
  - notifications « remise à approuver » (aux personnes qui ont le droit, sauf l'auteur) et « remise accordée / refusée » (à l'auteur).
- `app/api/factures/route.ts` (création) et `app/api/factures/[id]/route.ts` (modification) :
  - règle appliquée quand les prix, la remise ou la devise changent ;
  - passage à Envoyée ou Validée refusé tant que la remise attend un accord ou a été refusée ;
  - historique « Remise ».
- `app/api/factures/[id]/remise/route.ts` (nouveau) : accorder ou refuser (commentaire obligatoire pour un refus), droit « Approuver les remises ».
- `app/api/factures/[id]/send-email/route.ts` : envoi par e-mail refusé tant que la remise n'est pas accordée.
- `app/api/factures/[id]/pdf/route.ts` : mention « PROJET — remise en attente d'accord » sur le PDF.
- `app/api/budget-config/route.ts` et `app/(main)/parametres/roles/page.tsx` : carte « Remises sur les proformas » (seuil, plafond, prix baissés comptés), plafond au moins égal au seuil.
- `app/api/remises/regles/route.ts` (nouveau) : règles lues par les écrans de proforma.
- `lib/permissions.ts` : deux nouveaux droits dans la grille des rôles (module Proforma).
- `lib/notifications/evenements.ts` : deux nouveaux événements (canal réglable dans Paramètres → Notifications).
- `lib/proformaHistorique.ts` : action « Remise ».
- `lib/entreprise.ts` : valeurs par défaut des trois réglages.
- `components/proforma/RemiseControle.tsx` (nouveau) : pendant la saisie, taux total de la remise (avec la part des prix baissés), avertissement (accord à venir, plafond dépassé, droit hors limite) et motif.
- `components/proforma/RemiseAccordBanniere.tsx` (nouveau) : sur la fiche, remise en attente (boutons Accorder / Refuser pour qui a le droit), accordée ou refusée, avec le motif.
- `components/FactureForm.tsx` et `app/(main)/facture/[id]/page.tsx` : contrôle de la remise et motif envoyé ; bannière d'accord sur la fiche ; message clair si l'envoi par e-mail est refusé.
- `app/(main)/facture/page.tsx` : filtre « Remise à approuver (n) » (lien `?alerte=remise`) et mention sur la ligne.

**Erreurs rencontrées & solutions**
- Première mise à jour de la base de test : serveur injoignable → appliquée au 2e essai.
- Vérification du code : champs de la remise typés trop largement à la création, ligne sans prix pas acceptée par le contrôle, valeurs par défaut des réglages manquantes → corrigé.
- 2 essais de calcul faux à cause de mes propres résultats attendus (base sans catalogue = prix saisis) → refaits avec les bons chiffres : bons.

**Vérifications**
- 32 essais réels sur la base de test, notifications et e-mails neutralisés (rien n'est parti) :
  - réglages et droits de départ ;
  - calcul ;
  - remise libre ; motif demandé ; en attente avec approbateurs prévenus ; plafond refusé ; hors limite accordée d'office ;
  - envoi et e-mail bloqués, PDF « projet » ;
  - décision : sans droit refusée, refus sans commentaire refusé, accord, auteur prévenu, double décision refusée ;
  - envoi possible après accord ;
  - remise plus forte → nouvelle version et nouvel accord ; retour à 8 % → plus d'accord ;
  - prix à 85 % du catalogue → motif demandé ;
  - réglages (plafond sous le seuil refusé, seuil sans plafond appliqué) ;
  - réglages remis à 10 % / 30 % et données d'essai supprimées.
- 3 essais de calcul refaits à part (sans catalogue, remise en montant bornée, proforma à 0) : bons.
- PDF regardé : mention « PROJET — remise en attente d'accord ».
- Essai d'écran dans un navigateur : les trois cas de la boîte de contrôle (sous le seuil, accord, plafond), le cas « hors limite », et le refus depuis la bannière (commentaire exigé, envoi correct).
- Vérification du code : 0 erreur. Contrôle de style : propre.

**À tester / points d'attention**
- Mettre à jour la base de production (`migrate deploy`) au prochain déploiement.
- Sur la base de test, 4 comptes peuvent approuver (rôles « Admin » et « informatique »), dont « agent-ia@reseaupub.com » : à vérifier dans Paramètres → Rôles.
- 61 lignes de proformas sur 966 sont sous le prix du catalogue : avec ces règles, une baisse de plus de 10 % sur une nouvelle proforma demandera un accord.
- Un produit dont le prix du catalogue est 0 n'a pas de référence : son prix saisi ne compte jamais comme une baisse.

## 2026-12-20 (suite 4) — Fiche client complète (audit 4.1, ligne 4)

**Demande / Contexte**
Compléter la fiche client, sans rien rendre obligatoire, et préparer le futur suivi commercial (CRM). Le CRM sera construit sur ce même client plutôt que dans un module à part, pour ne pas avoir deux listes de clients à garder en accord. Choix de l'utilisateur :
- plusieurs contacts par client, dont un principal ;
- le délai de paiement habituel remplit l'échéancier d'une nouvelle proforma ;
- IFU et RCCM imprimés sous le nom du client sur le PDF ;
- un IFU déjà pris par un autre client est refusé.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220130000_fiche_client` :
  - client : type (entreprise, institution / ONG, particulier), IFU (unique), RCCM, secteur, ville, remarques, délai de paiement habituel, date d'entrée ;
  - table `ContactClient` (nom, fonction, téléphone, e-mail, principal, ordre) ;
  - reprise : date d'entrée = date de la première proforma ; e-mail, téléphone ou adresse vides remis à « non renseigné ».
  - Appliquée sur la base de test seulement.
- `lib/ficheClient.ts` (nouveau, écran et serveur) : règles de la fiche (seul le nom est obligatoire ; e-mails vérifiés ; IFU sans espaces ni tirets ; un seul contact principal ; lignes de contact vides ignorées ; délai habituel = échéancier à 100 % sans date fixe), résumé lisible du délai habituel.
- `lib/ficheClientServeur.ts` (nouveau) : enregistrement d'une fiche (création ou modification partielle, contacts remplacés) ; refus d'un nom déjà pris (sans tenir compte des majuscules) ou d'un IFU déjà pris, avec le nom de l'autre client.
- `app/api/clients/route.ts` et `app/api/clients/[id]/route.ts` :
  - la création et la modification n'acceptaient pas seulement les champs de la fiche, mais n'importe quel contenu, sans contrôle. Elles passent maintenant par les règles ci-dessus ; erreurs claires (400 / 409) au lieu d'une erreur interne ;
  - la fiche renvoie ses contacts ;
  - la liste renvoie IFU, ville, secteur, contact principal et délai habituel.
- `app/api/factures/route.ts` : une proforma créée sans échéancier ni acompte (par exemple depuis une autre application) prend le délai habituel du client.
- `lib/pdf.ts` : IFU et RCCM sous « Facturé à » ; la ville complète l'adresse. Une information absente n'est plus imprimée : avant, le PDF affichait de fausses valeurs (« destinataire@mail.com », « +229 01 XX XX XX XX ») quand le client n'avait pas d'e-mail ou de téléphone.
- `lib/comptesTiersServeur.ts` : IFU et RCCM sur le relevé de compte client.
- `components/client/FicheClientFormulaire.tsx` (nouveau) : formulaire commun (identité, coordonnées, contacts avec étoile du contact principal, délai habituel, remarques).
- `components/ClientModal.tsx` : création d'un client avec la fiche complète ; messages d'erreur du serveur affichés.
- `components/ClientCombobox.tsx` : le « Nouveau client » du formulaire de proforma ouvre la même fenêtre. `components/NewClientDialog.tsx` supprimé : il exigeait l'e-mail.
- `components/proforma/EcheancierEditeur.tsx` : utilisable sans montant et sans date fixe (délai habituel).
- `components/FactureForm.tsx` :
  - choisir un client remplit l'échéancier avec son délai habituel, avec un message sous l'échéancier ;
  - le lien « Créer une facture » d'une fiche client choisit déjà ce client. Avant, ce lien ne le faisait pas.
- `app/(main)/client/[id]/page.tsx` : cartes « Informations » (IFU, RCCM, ville, type, secteur, client depuis, délai habituel, remarques) et « Personnes à contacter » ; modification avec le formulaire complet.
- `app/(main)/client/page.tsx` : ville, secteur, IFU et contact principal dans la liste ; recherche sur ces informations.

**Erreurs rencontrées & solutions**
- Première mise à jour de la base de test : serveur injoignable, et ma boucle de reprise s'arrêtait au premier essai (le résultat de `tail` masquait l'échec) → relancée avec `pipefail` ; appliquée au 2e passage.
- Message « type inconnu » en anglais, et ancienne écriture du message « nom requis » refusée par la vérification du code (version 4 de la bibliothèque de contrôle) → messages en français avec la nouvelle écriture.
- Fichier de la fiche client en fins de ligne Windows : script de modification adapté.

**Vérifications**
- 27 essais réels sur la base de test, tous bons :
  - reprise : 119 clients ; aucun champ vide laissé ; date d'entrée = première proforma ;
  - création : nom seul, homonyme en minuscules refusé, champs étrangers ignorés, IFU normalisé, contacts dans l'ordre avec un seul principal ;
  - refus : IFU en double, e-mail invalide, contact sans nom, délai habituel avec date fixe ou à 90 %, type inconnu ;
  - modification partielle, renommage ou IFU d'un autre client refusés ;
  - liste ;
  - proforma créée avec le délai habituel 30 % / 70 % à 30 jours ;
  - relevé de compte avec IFU ;
  - données d'essai supprimées.
- PDF regardé : IFU et RCCM sous le client, téléphone absent non imprimé, conditions de paiement d'après le délai habituel.
- Essais d'écran dans un navigateur :
  - fiche client : affichage, changement du contact principal, ajout d'un contact, enregistrement ;
  - fenêtre « Nouveau client » : nom seul, message d'IFU en double, délai habituel sans date fixe ;
  - formulaire de proforma : choisir un client avec délai habituel remplit l'échéancier, avec le message ; passer ensuite à un client sans délai habituel ramène au modèle standard (ce dernier point a été corrigé pendant l'essai, l'échéancier du client précédent restait).
- Vérification du code : 0 erreur. Contrôle de style : propre.

**À tester / points d'attention**
- Mettre à jour la base de production (`migrate deploy`) au prochain déploiement.
- Les 119 clients existants n'ont ni IFU, ni contact, ni délai habituel : à compléter au fil de l'eau.
- L'application des campagnes crée encore ses clients avec nom, e-mail, téléphone et adresse seulement. Le domaine d'activité, le contact et la fonction qu'elle connaît pourront être envoyés plus tard.
- Le futur CRM s'appuiera sur cette fiche : prospects, journal des échanges, relances à faire.

## 2026-12-20 (suite 3) — Échéancier de paiement des proformas (audit 4.1, ligne 3)

**Demande / Contexte**
Remplacer le seul pourcentage d'acompte par un vrai échéancier, avec des dates et le suivi des retards. Choix de l'utilisateur :
- quatre types d'échéance : à la commande, X jours après validation, fin de prestation + X jours, date fixe ;
- retards signalés à l'écran et dans l'alerte du matin ;
- état « Encaissements attendus » à 30, 60 et 90 jours dans les Rapports.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220120000_echeancier_proforma` :
  - table `EcheanceProforma` (tranches : nom, %, type, jours, date fixe, retard déjà signalé) ;
  - champ `dateFinPrestation` sur la proforma.
  - Reprise des proformas existantes d'après leur acompte, comme leur PDF : 100 % → paiement intégral à la commande ; 1 à 99 % → acompte à la commande et solde à la fin de la prestation ; 0 % → tout à la fin de la prestation.
  - Appliquée sur la base de test seulement.
- `lib/echeancier.ts` (nouveau, écran et serveur) :
  - contrôles : 1 à 6 tranches, total 100 %, date fixe obligatoire ;
  - date de chaque tranche ;
  - répartition de ce qui est encaissé dans l'ordre des tranches ;
  - état de chaque tranche : payée, payée en partie, à venir, en retard, date à préciser ;
  - texte du PDF.
- `lib/echeancierServeur.ts` (nouveau) : enregistrement de l'échéancier, état « Encaissements attendus » (en FCFA, client par client), alerte du matin des tranches en retard (une seule fois par tranche, aux comptables et à la direction, notée dans l'historique).
- `lib/taches/planificateur.ts` : tâche « echeances-clients » à 8 h les jours ouvrés.
- `app/api/factures/route.ts` : la création enregistre l'échéancier saisi (sinon celui de l'acompte) ; l'acompte de la proforma suit les tranches « à la commande ».
- `app/api/factures/[id]/route.ts` :
  - l'échéancier fait partie du contenu (refusé si la proforma est verrouillée ; nouvelle version avec motif si le client l'a vu) ;
  - la date de fin de prestation se saisit à tout moment, sans nouvelle version, et est notée dans l'historique ;
  - les tranches qui en dépendent pourront de nouveau être signalées.
  - La fiche reçoit les tranches.
- `lib/pdf.ts` : les conditions de paiement du PDF sont écrites d'après l'échéancier (tranches, échéances, montants). Le PDF d'une ancienne version reprend son échéancier.
- `components/proforma/EcheancierEditeur.tsx` (nouveau) : saisie des tranches, modèles en un clic (100 %, 50/50, 50 % + 30 jours, 30/40/30), montant de chaque tranche, total à 100 %.
- `components/proforma/EcheancierCard.tsx` (nouveau) : carte de la fiche (tranches, échéance, reste, état ; retard en rouge) et saisie de la fin de prestation.
- `components/FactureForm.tsx` : carte « Échéancier de paiement » à la place du choix d'acompte.
- `app/(main)/facture/[id]/page.tsx` : carte d'échéancier ; l'ancien choix d'acompte et la ligne « Acompte requis » sont retirés.
- `app/(main)/facture/page.tsx` : filtre « Échéance en retard (n) » et mention sur la ligne.
- `app/api/rapports/encaissements-attendus/route.ts` + `app/(main)/dashboard/rapports/encaissements-attendus/page.tsx` (nouveaux) et carte dans Rapports.
- `lib/proformaVerrou.ts` : l'ancienne version garde son échéancier. `lib/proformaHistorique.ts` : action « Fin de prestation ».

**Erreurs rencontrées & solutions**
- Les libellés des périodes du rapport étaient dans un fichier serveur → déplacés dans le fichier commun pour l'écran.
- Vérification des types : la copie de l'échéancier dans l'historique n'était pas acceptée comme donnée enregistrable → déclaration de l'échéancier changée (même contenu).

**À tester / points d'attention**
- Essais réels sur la base de test (24 contrôles réussis) :
  - reprise : 367 proformas, toutes à 100 % ;
  - calculs : retard, part payée, date à préciser, arrondis ;
  - modification : total faux refusé, enregistrement, date fixe, historique ;
  - fin de prestation saisie sans nouvelle version ;
  - changement d'échéancier d'une proforma validée → motif demandé ;
  - rapport : total = total des restes à payer, 143 111 515 FCFA ;
  - PDF.
- Sur la base de test, 141 218 795 FCFA sont « date à préciser » : les soldes « à la fin de la prestation » des proformas existantes attendent leur date de fin de prestation.
- Le premier matin après la mise en ligne, l'alerte listera d'un coup tous les acomptes déjà en retard (une seule notification).
- L'alerte du matin n'a pas été déclenchée pendant les essais (elle envoie de vrais e-mails).

## 2026-12-20 (suite 2) — Versions des proformas (audit 4.1, ligne 2)

**Demande / Contexte**
Un devis vu par le client ne doit plus changer en silence : on fait une nouvelle version. Choix de l'utilisateur : nouvelle version dès que la proforma a été envoyée ou validée ; une proforma validée qu'on modifie doit être validée de nouveau ; PDF des anciennes versions téléchargeable.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220110000_versions_proforma` :
  - `version` (1 au départ) ;
  - `versionPartagee` (vrai quand le client a vu la version en cours). Reprise : vrai pour les proformas envoyées, validées, payées, soldées ou déjà envoyées par e-mail.
  - Appliquée sur la base de test seulement.
- `lib/proformaVersion.ts` (nouveau) : numéro affiché « RP-PRO-26/12-0191 v2 » (rien à ajouter tant qu'on est en v1), et règle « le client a vu cette version ».
- `app/api/factures/[id]/route.ts` :
  - **Quand une nouvelle version se crée** : modifier le contenu chiffré d'une proforma vue par le client crée une version v+1. Le motif est obligatoire : sans motif, le serveur répond « motif demandé » et rien n'est enregistré.
  - **Ce qui change pour la proforma** : elle repasse en « Brouillon », date de validation effacée, à renvoyer ou à faire valider de nouveau. Si son offre avait expiré, elle reçoit 30 jours de plus.
  - **Ce qui est gardé dans l'historique** : l'ancienne version complète (lignes, totaux, remise, conditions, exonération, notes, date de validité, numéro de version), avec le motif et une alerte si un budget est lié.
  - **Ce qui est refusé** : modifier et changer de statut en même temps.
  - **Ce qui ne crée pas de version** : en brouillon pas encore vu, on corrige librement.
- `app/api/factures/[id]/send-email/route.ts` : l'envoi par e-mail marque la version comme vue ; le numéro avec version figure dans l'objet, le texte et le nom du PDF.
- `app/api/factures/[id]/historique/[entreeId]/pdf/route.ts` (nouveau) : PDF d'une ancienne version, avec la mention « Ancienne version, remplacée le … ».
- `lib/pdf.ts` : numéro avec version ; mention facultative en rouge. `app/api/factures/[id]/pdf/route.ts` : nom du fichier avec la version.
- `components/proforma/MotifRevisionDialog.tsx` (nouveau) : fenêtre « Nouvelle version v2 » avec motif obligatoire, rappel de la revalidation et alerte si un budget est lié.
- `app/(main)/facture/[id]/page.tsx` : numéro avec version dans le titre ; ouvre la fenêtre du motif quand le serveur le demande, puis renvoie la modification.
- `app/(main)/facture/page.tsx` : numéro avec version dans la liste et l'export.
- `components/proforma/HistoriqueProformaCard.tsx` : « Voir la version d'avant (v1) » et lien « PDF de cette version ».
- `lib/proformaVerrou.ts` : la copie d'une version garde aussi conditions, exonération, remise, notes, date de validité et numéro.

**Erreurs rencontrées & solutions**
- Écriture du script de modification cassée (guillemets) → rien n'avait été modifié ; refait en deux temps.
- Suppression des proformas d'essai refusée (lignes rattachées) → lignes supprimées d'abord ; 3 restes d'essai supprimés.

**À tester / points d'attention**
- Essai réel de la modification sur la base de test (connexion simulée) : 14 contrôles réussis :
  - motif demandé, et rien changé sans lui ;
  - v2 en brouillon, nouveau total et nouvelle date ;
  - historique complet et statut expliqué ;
  - correction libre d'un brouillon pas encore vu ;
  - « Envoyée » marquée vue ;
  - v3 demandée ensuite ;
  - PDF de l'ancienne version.
- Essai écran de la fenêtre du motif réussi.
- Une proforma envoyée au client « à la main » (PDF par WhatsApp) sans passer par « Envoyée » ni l'e-mail n'est pas reconnue comme vue : passer son statut à « Envoyée ».
- Les copies d'historique antérieures au 20/12/2026 n'ont pas les conditions de paiement : leur PDF reprend celles d'aujourd'hui.

## 2026-12-20 (suite) — Date de validité des proformas (audit 4.1, ligne 1)

**Demande / Contexte**
Première ligne du tableau 4.1 : le devis doit avoir une date de validité. Choix de l'utilisateur : 30 jours par défaut, modifiable ; à l'expiration, la proforma est archivée avec le motif « expirée sans réponse », tracé dans l'historique.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261220100000_validite_proforma` : champ `dateValidite` sur la proforma. Reprise : 30 jours après la création pour toutes ; les proformas « Envoyées » reçoivent au moins 15 jours après la mise en ligne (avant, elles n'expiraient jamais : aucune n'est archivée par surprise). Appliquée sur la base de test seulement.
- `lib/validiteProforma.ts` (nouveau) : règles communes (30 jours, jour du Bénin, expirée le lendemain de la date, date jamais déjà passée).
- `app/api/factures/route.ts` : la création enregistre la date saisie, sinon 30 jours.
- `app/api/factures/[id]/route.ts` :
  - on peut prolonger la date tant que la proforma n'est pas validée ;
  - une proforma expirée ne peut être ni modifiée, ni validée, ni reprise sans nouvelle date (message clair) ;
  - une proforma archivée se reprend en la repassant en brouillon avec une nouvelle date ;
  - chaque changement de date est noté dans l'historique (« Date de validité ») ;
  - droit : modifier la proforma, ou changer son statut en donnant la nouvelle date.
- `lib/archive-service.ts` : l'archivage automatique ne vise plus « brouillon de plus de 30 jours » mais toute proforma Brouillon ou Envoyée dont la date est passée, avec une ligne dans l'historique : « Statut : Envoyée → Archivée (offre expirée le … sans réponse du client) ».
- `lib/pdf.ts` : « Valable jusqu'au : JJ/MM/AAAA » sous la date du PDF.
- `components/FactureForm.tsx` : champ « Offre valable jusqu'au » (30 jours proposés).
- `app/(main)/facture/[id]/page.tsx` : « Valable jusqu'au … » ou « Offre expirée le … » (en rouge) sous la date de création ; champ date en mode modification ; une proforma expirée qu'on reprend reçoit d'office 30 jours de plus (modifiable).
- `lib/proformaHistorique.ts` : nouvelle action d'historique « Date de validité ».
- `docs/audit-gestion-financiere.md` : ligne « date de validité » marquée faite.

**Erreurs rencontrées & solutions**
- La fiche renvoyait toute la proforma, date comprise sous forme complète : elle aurait été refusée comme « date invalide ». → la fiche n'envoie que la nouvelle date si elle a changé, et le serveur ne garde que le jour.
- Base de test injoignable par moments → essais relancés.

**À tester / points d'attention**
- Essais réussis sur la base de test : règles de date, toutes les proformas ont une date, une proforma d'essai expirée la veille est archivée avec sa trace, celle valable jusqu'au jour même ne l'est pas (essais supprimés ensuite). PDF vérifié.
- À la mise en ligne : la migration remplit les dates ; vérifier le lendemain les proformas archivées automatiquement.

## 2026-12-20 — Audit partie 4.1 (proforma et vente) : état des lieux revu

**Demande / Contexte**
Passer à la partie 4 de l'audit, processus par processus, en commençant par 4.1, et revoir d'abord ce qui existe.

**Modifications apportées**
- `docs/audit-gestion-financiere.md` : colonne « Aujourd'hui » du tableau 4.1 réécrite d'après le code actuel et la base de test (mesure en lecture seule).
- Constat principal : les 246 proformas archivées n'ont jamais été validées. Ce sont des brouillons archivés automatiquement après 30 jours (`lib/archive-service.ts`, lancé depuis `app/layout.tsx`), sans trace dans l'historique ni motif.
- Autres constats : aucune proforma « Envoyée » sur la base de test ; remise sans plafond ; 19 clients sur 119 sans e-mail ; une proforma validée sans pièce reste modifiable.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Choix à faire avec l'utilisateur avant de coder la date de validité (durée, ce qui se passe à l'expiration, sort de l'archivage automatique).

## 2026-12-19 — Revérification des corrections de la partie 3 de l'audit

**Demande / Contexte**
Revérifier que toutes les corrections de la partie 3 de l'audit (3.1 à 3.7) sont bien faites et sans erreur.

**Modifications apportées**
- Relecture point par point : une seule porte d'écriture de la caisse (3.1), accès au journal réservé à la finance (3.2), proforma verrouillée après encaissement, facture normalisée ou bon de commande (3.3), annulations par contre-écriture (3.4), encaissements simultanés (3.5), montant en FCFA exigé pour une devise étrangère (3.6), taux de taxe uniques, montants agrandis et numéro de facture unique par prestataire (3.7). Tout est en place.
- `app/api/factures/[id]/send-email/route.ts` : l'envoi par e-mail ne passe plus le statut à « Envoyée » que pour un brouillon. Avant, renvoyer une proforma validée, payée ou soldée la faisait reculer en « Envoyée » : elle sortait des ventes, des créances et des encaissements possibles.
- `app/(main)/facture/[id]/page.tsx` : la fiche se recharge après l'envoi de l'e-mail (le nouveau statut s'affiche tout de suite).
- `lib/annulationEcriture.ts` : à l'annulation d'un transfert, les deux caisses sont verrouillées par numéro croissant, comme au transfert lui-même (évite un blocage si deux opérations touchent les mêmes caisses en même temps).

**Erreurs rencontrées & solutions**
- Recul de statut à l'envoi d'un e-mail (défaut ancien, non signalé par l'audit) → corrigé comme ci-dessus.

**À tester / points d'attention**
- Envoyer par e-mail une proforma validée : elle doit rester « Validée ».
- Les champs quantité / largeur / hauteur / surface des lignes de bon de commande restent en Decimal(10, 2) : normal, ce ne sont pas des montants.

## 2026-12-14 (suite 3) — Défauts de l'audit corrigés, annulations, documents PDF, arrêté de caisse et clôture

**Demande / Contexte**
Corriger les défauts relevés par l'audit et compléter la gestion financière pour se rapprocher d'Odoo.

**Modifications apportées**
- **Base de données** : migration `20261214100000_audit_caisse_annulation_cloture` (annulations, transferts liés, clôture, arrêtés, montant FCFA d'un encaissement en devise, numéro de facture unique par prestataire, montants jusqu'à 999 milliards). Trois droits ajoutés : annuler une écriture, clôturer une période, faire un arrêté de caisse.
- **Caisse** : `lib/cashJournal.ts` est le seul endroit qui écrit au journal (solde de départ = celui de la caisse, contrôle du solde et de la période clôturée). Recalcul en une seule opération. Le journal n'est plus lisible sans l'accès Finance.
- **Annulation** (`lib/annulationEcriture.ts`, fenêtre `AnnulerEcritureDialog`) : encaissement client, dépense hors budget, recette, transfert, facture payée par la caisse. Écriture inverse datée du jour, motif obligatoire, rien n'est effacé ; la proforma, la facture et le bon reviennent en arrière. Une dépense de budget s'annule toujours depuis son budget.
- **Proforma** : contenu bloqué aussi par le serveur dès qu'il y a un paiement, un bon du client ou une facture normalisée (`lib/proformaVerrou.ts`). « Payée » et « Soldée » ne se choisissent plus à la main. La version d'avant est gardée et consultable dans l'historique. Deux encaissements simultanés ne peuvent plus dépasser le reste. Encaissement en devise : montant FCFA reçu obligatoire.
- **PDF** (`lib/pdf/`) : reçu du client, pièce de caisse, arrêté de caisse, relevé de compte client et prestataire, créances et dettes par ancienneté.
- **Écrans** : menu « … » sur chaque écriture du journal ; page « Contrôle et clôture » (comptage des billets, écart, clôture d'un mois avec points à vérifier, réouverture motivée) ; rapports « Ventes à percevoir » et « Achats fournisseurs » ; bouton « Relevé de compte » sur les fiches client et prestataire.
- **Chiffres** : une seule définition. Chiffre d'affaires = HT après remise, à la date de validation (à défaut, de création) ; marge = ce chiffre moins les dépenses ; recettes et dépenses sans les transferts ni les écritures annulées ; une proforma soldée puis archivée reste comptée. Taux de TVA et d'AIB dans `lib/taxes.ts`, taux de change dans `lib/devises.ts`.

**Erreurs rencontrées & solutions**
- Connexion à la base de test coupée plusieurs fois pendant les essais → essais séparés en deux parties et relancés jusqu'au bout.
- Le rapport par département comptait mal les dépenses hors budget après le changement de la recherche des annulations (erreur vue au contrôle du code) → corrigé.

**À tester / points d'attention**
- Essais sur la base de test, tout annulé à la fin : encaissement puis annulation, transfert, dépense libre, facture de prestataire, double annulation refusée, sortie au-delà du solde refusée, date clôturée refusée. Les 10 caisses sont justes ; total des créances égal à la somme des restes (142 993 515 F) ; relevés de 8 clients et 8 prestataires égaux à leur solde. Cinq PDF relus. Écrans du journal, du contrôle, du rapport, de l'encaissement et de l'historique essayés avec de fausses données. Contrôle du code : aucune erreur.
- Non essayé : la fiche proforma en vrai, les routes avec un compte connecté, deux encaissements réellement simultanés.
- **Mise en ligne** : la migration passera toute seule ; sauvegarder la base de production avant.
- Les chiffres du tableau de bord et des statistiques vont changer (nouvelles définitions) : ce n'est pas une erreur.
- Avant d'envoyer un relevé à un client, vérifier que ses anciens paiements ont bien été saisis sur ses proformas : sur la base de test, presque toutes les créances ont plus de 90 jours.
- Reste à faire : rapprochement bancaire, échéancier et validité des proformas, retenues, taxes, export comptable, tests automatiques (voir `docs/audit-gestion-financiere.md`, partie 6).

## 2026-12-14 (suite 2) — Audit de la gestion financière (comparaison avec Odoo)

**Demande / Contexte**
Audit complet de l'application par rapport à Odoo et aux grands logiciels de finance : processus, états, documents, rapports, enregistrements, proforma.

**Modifications apportées**
- `docs/audit-gestion-financiere.md` (nouveau) : points solides, défauts à corriger d'abord, comparaison processus par processus, documents à produire, feuille de route en 7 étapes, points à confirmer avec le comptable. Aucun code modifié.

**Erreurs rencontrées & solutions**
- Connexion à la base de test coupée pendant les mesures → mesures relancées, toutes obtenues.

**À tester / points d'attention**
- Mesures faites sur la base de test seulement. Règles fiscales (TVA, AIB) à confirmer avec le comptable.
- Choisir l'étape de départ (conseillé : étape 1, corriger les défauts).

## 2026-12-14 (suite) — Facture d'un bon : son paiement consomme d'un coup toutes les lignes de budget du bon

**Demande / Contexte**
Règle rappelée par l'utilisateur : on ne paie jamais un bon, on paie la facture qui lui est liée ; si le bon a plusieurs lignes de budget, toutes sont consommées directement par ce paiement.

**Modifications apportées**
- Déjà en place, vérifié : une facture par bon, de même montant ; « Appliquer le paiement » solde le bon et crée une dépense par ligne de budget, dans une seule transaction (avances déduites).
- `app/api/demandes-budget/[id]/depenses/route.ts` : un bon de commande ne peut plus être payé depuis une ligne de budget (aucun écran ne le proposait, mais le serveur l'acceptait encore).
- `lib/depenses/payerBon.ts` : `blocagesLignesDuBon` — toutes les lignes du bon sont contrôlées avant le paiement (budget ouvert et signé, reste suffisant), et pas seulement la première ; `DUREE_PAIEMENT_BON` (60 s au lieu de 30 s).
- `payer/route.ts` et `avance/route.ts` : utilisent ces contrôles. `PayerFactureDialog.tsx` : montant pris sur chaque ligne affiché avant de payer, nombre de lignes rappelé après.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Essai sur la base de test, entièrement annulé : bon de 400 F sur trois lignes (220 / 80 / 100) ; un paiement de 400 F → trois dépenses, reste nul sur chaque part, facture et bon « payés ». Base inchangée ensuite.
- Le paiement écrit une sortie de caisse par ligne de budget (trois lignes au journal pour un seul virement).
- L'avance reste un paiement fait sur le bon, avant sa facture : à confirmer par l'utilisateur.
- Durée du paiement à surveiller en production pour un bon réparti sur beaucoup de lignes.

## 2026-12-14 — Bon de commande : lignes de budget choisies produit par produit, sans « ligne du bon » obligatoire

**Demande / Contexte**
L'utilisateur ne trouvait pas en ligne comment lier un bon à plusieurs lignes de budget, et ne voyait pas pourquoi la « Ligne de budget du bon » restait obligatoire en haut. La production était pourtant à jour (fichiers servis du 11/12 à 11 h 18) : la colonne était cachée tant que cette ligne n'était pas choisie, la répartition était au bas d'une liste déroulante, et la fenêtre de la page des bons était trop étroite.

**Modifications apportées**
- `components/fournisseurs/RattachementCommandeField.tsx` : le champ « Ligne de budget du bon » est retiré (il ne reste que pour un ancien bon dont la ligne n'est plus proposée) ; les lignes du budget sont proposées dès que la campagne ou le budget est choisi ; la première ligne choisie est proposée d'office aux autres produits ; bouton visible « Répartir sur plusieurs lignes » sous chaque choix ; récapitulatif par ligne avec le reste à engager.
- `CommandeFournisseurModal.tsx` (page des bons), `NewCommandeForm.tsx` (détail du prestataire), `EditCommandeFournisseurModal.tsx` (modification) : colonne « Ligne de budget » toujours affichée, avec la raison quand rien n'est à choisir ; fenêtres élargies.
- `RattachementCommandeDialog.tsx` (fiche du bon) : même fonctionnement.
- Aucun changement de base ni de règle côté serveur : toutes les lignes d'un bon restent dans le même budget.

**Erreurs rencontrées & solutions**
- Prix unitaire coupé dans la fenêtre → largeur minimale.

**À tester / points d'attention**
- Testé dans Chrome avec des données d'exemple (page des bons et détail du prestataire, hors campagne) : deux produits sur des lignes différentes, un produit réparti sur deux lignes, refus si la répartition est incomplète. À refaire en ligne avec un vrai bon, y compris pour une campagne et en modification.
- Un bon déjà validé ne peut pas être réparti après coup : « Modifier » n'existe que pour un brouillon.

## 2026-12-11 — Bon de commande : colonne « Ligne de budget » dans le tableau des produits

**Demande / Contexte**
À la création d'un bon, l'utilisateur ne voyait pas où lier une ligne du bon à une ligne de budget. Deux causes : la répartition n'apparaissait qu'au-dessus du tableau des produits, après le choix de la ligne du bon ; et ce choix grisait toute ligne dont le reste était inférieur au bon entier — avec trois petites lignes, aucune n'était choisissable, donc la répartition ne s'affichait jamais.

**Modifications apportées**
- `components/fournisseurs/RattachementCommandeField.tsx` : la « Ligne de budget du bon » n'est plus grisée selon le total du bon (le contrôle se fait ligne par ligne, avec le nom de la ligne qui dépasse) ; message expliquant où répartir ; récapitulatif « montant net du bon par ligne » ; nouveau composant `LigneBudgetProduitCell` (une ligne du budget par produit, ou « Répartir sur plusieurs lignes… » avec montants H.T., reste à répartir) ; `budgetsEffectifs` / `repartitionAEnvoyer` (un produit sur une seule autre ligne : tout son montant, qui suit son prix).
- `NewCommandeForm.tsx`, `CommandeFournisseurModal.tsx`, `EditCommandeFournisseurModal.tsx` : colonne **« Ligne de budget »** dans le tableau des produits, affichée dès que la ligne du bon est choisie.
- `RattachementCommandeDialog.tsx` (fiche du bon) : liste « Ligne de budget de chaque produit » avec le même sélecteur.

**Erreurs rencontrées & solutions**
- Lignes grisées selon le total du bon → retiré : seule la part de chaque ligne compte.

**À tester / points d'attention**
- Créer un bon avec trois produits, chacun sur une ligne différente du même budget, puis un produit réparti sur deux lignes ; vérifier les messages de dépassement et la fiche du bon.

## 2026-12-10 — Bon de commande réparti sur plusieurs lignes d'un même budget (y compris une même ligne du bon)

**Demande / Contexte**
Un budget a souvent plusieurs lignes (ex. trois lignes « communication ») exécutées par un seul fournisseur : on veut un seul bon de commande. Chaque ligne du bon doit pouvoir être associée à une ou plusieurs lignes de budget, comme l'imputation analytique ligne par ligne des logiciels de gestion (Odoo, SAP). Règle choisie : toutes les lignes de budget d'un bon viennent du **même budget**. Les scans de dépenses (travail du 2026-12-08) sont rangés sur la branche `scans-depenses`, en attente.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261210100000_bon_commande_plusieurs_lignes_budget` : table `LigneCommandeBudget` (part H.T. d'un produit du bon financée par une ligne de budget, somme = prix total du produit) ; `ImputationCommande.ligneBudgetId` (ligne payée). Reprise : les produits des bons existants sont entièrement sur la ligne de leur bon, leurs paiements aussi. `CommandeFournisseur.ligneBudgetId` reste la ligne principale (affichage, « bon sur budget »).
- `lib/commandeFournisseurLiasse.ts` : calcul par « part » (un produit × une ligne de budget, TVA et AIB au prorata) — `partsBudgetCommande`, `partsParLigneBudget`, `montantsParLigneBudget`, `repartirSurParts`, `repartirParLigneBudget`, `commandesDeLaLigne`.
- `lib/commandeFournisseurSuivi.ts` : `lignesBudgetDuBon` (répartition saisie contrôlée : somme = prix du produit, pas deux fois la même ligne) ; `refusRattachementLignesCommande` (chaque ligne suit la règle habituelle, toutes du même budget) ; `validationAutomatiqueCommande` contrôle le reste à engager de **chaque** ligne avec sa part ; `engagementLigne` ne compte que la part du bon sur la ligne ; `controlerPaiementCommande` : une dépense d'une ligne ne paie que les parts de cette ligne ; facture du bon « payée » seulement quand le bon est entièrement payé ; annulation d'un des soldes → facture et bon redeviennent à payer.
- `lib/depenses/payerBon.ts` (nouveau) : `payerBonSurSesLignes` — avance ou solde « tout le bon » réparti entre ses lignes au prorata du reste de leur part, une dépense par ligne, dans une seule transaction ; `lignesBudgetDuBonDetail`.
- Routes : création / modification / rattachement du bon (`app/api/fournisseurs/commandes/…`) acceptent la répartition par produit ; avance et paiement de facture (`…/avance`, `factures-fournisseurs/[id]/payer`) répartissent le paiement ; fiche budget et choix de ligne (`demandes-budget/[id]`, `budgetsDepensables`) montrent le bon sur chacune de ses lignes avec sa part ; liste « à payer » de la caisse nomme toutes les lignes.
- Écrans : `RattachementCommandeField` — bouton « Répartir sur plusieurs lignes » pour chaque produit (lignes du même budget, montants H.T., reste à répartir, montant net par ligne, contrôle du reste à engager de chaque ligne) ; branché dans les trois formulaires du bon et la fenêtre de rattachement. Fiche du bon (`CommandeLiasseCard`) : lignes de budget avec part, payé, reste, et tableau produit × ligne. Fenêtre de paiement : répartition entre les lignes.

**Erreurs rencontrées & solutions**
- Première version avec une seule ligne de budget par produit → remplacée par la table de répartition, suite à la précision de l'utilisateur (une ligne du bon peut avoir plusieurs lignes de budget).
- Un solde partiel passait la facture « payée » même si le bon n'était pas soldé → désormais seulement quand le bon est entièrement payé.

**Vérifications faites (base de test)**
- Migration appliquée sur la base de test ; TypeScript et lint sans erreur.
- Essai complet dans une transaction annulée (rien conservé, solde de caisse inchangé) : répartition et montants par ligne (220 / 100 / 80), somme fausse refusée, lignes de deux budgets refusées, dépassement d'une ligne refusé avec son nom, engagement de la ligne = sa part, avance répartie en 3 dépenses (55 / 25 / 20) avec imputations par ligne, dépense d'une ligne au-delà de sa part refusée, solde en 3 dépenses → facture et bon « payés », annulation d'un des soldes → facture à payer et bon revenu à « livré ».

**À tester / points d'attention**
- À l'écran : créer un bon hors campagne et un bon de campagne avec un produit réparti sur deux ou trois lignes ; modifier le brouillon ; « Changer le rattachement » ; verser une avance ; payer la facture ; vérifier la fiche budget.
- « Changer de ligne » sur un bon déjà validé remet tout le bon sur une seule ligne (un avertissement le dit).
- Déployer la migration sur la base de production (`pnpm prisma migrate deploy`).
- La branche `scans-depenses` touche aussi le paiement des factures : à fusionner avec soin plus tard.

## 2026-12-07 (suite) — Budget signé exigé seulement une fois le budget entièrement décidé ; recherche dans les budgets et les factures à payer

**Demande / Contexte**
Les budgets en validation partielle étaient bloqués tant que le scan signé n'était pas joint : aucune dépense possible sur leurs lignes déjà accordées. Nouvelle règle de l'utilisateur : ne pas exiger le scan signé tant que le budget n'est pas entièrement décidé ; l'exiger seulement quand toutes les lignes sont décidées et qu'aucun budget signé n'est joint. Aussi : retrouver facilement un budget (recherche, budgets en listes repliables au lieu de tout afficher) dans le journal de caisse, et une recherche sur le paiement des factures.

**Modifications apportées**
- `lib/budgetSuivi.ts` : `resteDesLignesADecider`, `signatureBloqueDepenses` (scan attendu ET plus aucune ligne en attente ou à corriger) et `lignesASignerBloquees` (même règle pour les lignes ajoutées après coup). `etatDepensable` s'en sert : pendant la validation partielle, les lignes accordées se dépensent sans scan ; une fois tout décidé, sans scan, plus rien ne se dépense. La validation complète (« Validé ») exige toujours le scan (inchangé). Message de refus : « toutes les lignes sont décidées mais le budget signé n'est pas encore joint… ».
- Même règle partout où l'on dépense : `lib/depenses/budgetsDepensables.ts` (choix de la ligne : fiche proforma, journal de caisse), `app/api/demandes-budget/[id]/route.ts` (badge « à signer » et boutons de dépense des lignes), `app/api/integration/budgets/lignes/route.ts` (CampTrack), `lib/commandeFournisseurSuivi.ts` (avertissement au rattachement d'une facture). Le paiement d'une facture, l'avance sur bon et la dépense passent par `etatDepensable` : ils suivent aussi.
- Fiche du budget : bouton de dépense actif pendant la validation partielle ; encadré « Budget signé à joindre » orange (lignes accordées utilisables, scan exigé une fois tout décidé), rouge seulement quand il bloque.
- E-mail « joignez le budget signé » (`lib/email/demandeBudget.ts`) : texte adapté à la nouvelle règle.
- `components/depenses/ChoixLigneBudgetDialog.tsx` (« Sur quelle ligne de budget ? ») : champ de recherche (numéro, type, objet du budget, désignation et catégorie des lignes, sans tenir compte des accents) ; chaque budget est une liste repliable (numéro, type, objet, nombre de lignes, reste total, lien vers la fiche), dépliée d'office s'il n'y en a qu'un ou pendant une recherche.
- `components/caisse/APayer.tsx` (journal de caisse → Payer un prestataire) : recherche sur les factures en attente et les avances (prestataire, n° de facture ou de bon, budget, ligne, campagne, montant), avec « x sur y ».
- `app/(main)/fournisseur/factures/page.tsx` (liste des factures prestataires, d'où l'on paie aussi) : recherche libre (prestataire, référence, n° de bon, statut, montant, date) en plus des filtres.

**Erreurs rencontrées & solutions**
- Disque C: plein pendant le travail : les fichiers temporaires et les contrôles ont été redirigés vers E:.

**À tester / points d'attention**
- Vérifié sur la base de test (transaction annulée, rien laissé) : ligne B en attente ou à corriger → ligne A accordée dépensable sans scan ; toutes décidées sans scan → refus avec le nouveau message ; validation complète toujours refusée sans scan (6 contrôles OK).
- Budget mensuel ou de campagne en validation partielle sans scan : enregistrer une dépense sur une ligne accordée (journal de caisse et fiche du budget) ; décider la dernière ligne → dépense refusée tant que le scan manque ; joindre le scan → budget « Validé ».
- Journal de caisse → Dépense → sur un budget : rechercher un budget, une ligne ; déplier / replier. Payer un prestataire : rechercher une facture.

## 2026-12-07 (suite) — Compte en lecture seule pour un agent IA (agent-ia@reseaupub.com)

**Demande / Contexte**
Donner à un agent IA un accès en lecture à toute l'application, avec un e-mail et un mot de passe, sans déconnexion. La base locale et la base de production sont différentes mais partagent le même Clerk : un seul compte Clerk, une fiche dans chaque base.

**Modifications apportées**
- `scripts/rattacher-compte-lecture-seule.ts` (nouveau) : crée ou remet à jour le rôle « Lecture seule (agent IA) » — les 9 sections, « Voir toutes les proformas », « Voir toutes les lignes » du budget, les exports (PDF / Excel) ; aucune autre case — puis rattache à ce rôle un compte Clerk existant (cherché par e-mail) dans la base visée, et met à jour ses sections dans Clerk. Ne crée jamais de compte Clerk, ne touche pas au mot de passe, relançable sans risque ; corrige aussi un compte rattaché par erreur au rôle Admin.
- Usage : `npx tsx --env-file=.env scripts/rattacher-compte-lecture-seule.ts agent-ia@reseaupub.com`.

**Erreurs rencontrées & solutions**
- Aucune. Premier lancement sur la base de test : le compte n'existe pas encore dans Clerk, rien n'a été modifié.

**À tester / points d'attention**
- Ordre : 1) en production, créer le rôle (mêmes cases) et le compte (Paramètres → Utilisateurs) ; 2) lancer le script sur la base locale AVANT de redémarrer le serveur local — sinon le démarrage rattache le compte au rôle Admin (`lib/bootstrapAdminUsers.ts`) ; le script le corrige dans tous les cas.
- Durée de connexion : réglage Clerk commun à tous les comptes (tableau de bord Clerk → Sessions : durée maximale la plus longue, déconnexion après inactivité désactivée). Clerk peut demander un code par e-mail sur un nouvel appareil : boîte agent-ia@reseaupub.com à lire, ou protection à désactiver.
- Après rattachement : se connecter avec le compte, vérifier que tout se voit et que toute modification est refusée.
- Risque existant, non corrigé : au démarrage du serveur local, tout compte de production absent de la base locale devient Admin en local, et ses sections dans Clerk (communes) passent à « toutes ».

## 2026-12-07 (suite) — Saisie des produits d'une proforma sur toute la largeur ; fenêtres de dépense / recette sans défilement gênant

**Demande / Contexte**
La saisie des produits d'une proforma était à l'étroit : avec une désignation longue, la quantité et la durée ne se voyaient plus bien (colonnes serrées, tableau qui débordait). L'utilisateur veut que cette partie prenne toute la largeur de l'écran. Même souci dans les fenêtres de saisie des dépenses et recettes (ex. dépense sur un budget) : toute la fenêtre défilait et le bouton « Enregistrer » sortait de l'écran.

**Modifications apportées**
- `components/proforma/LignesProduitsEditeur.tsx` (nouveau) : saisie des lignes de produits, une carte par ligne sur toute la largeur — en haut le produit du catalogue et la désignation (le champ s'agrandit avec le texte, tout reste visible ; la désignation reste sur une seule ligne de données, Entrée ne crée pas de retour à la ligne), en dessous quantité, prix unitaire, durée (interrupteur + nombre + unité) et montant avec le calcul affiché (« 2 × 50 000 × 3 mois »). Numéro de ligne, message d'erreur sous la ligne concernée, bouton « Ajouter une ligne » et total HT en bas. Un produit désactivé n'est proposé que s'il est déjà choisi sur la ligne.
- `components/FactureForm.tsx` (nouvelle proforma) : utilise cet éditeur ; le formulaire prend toute la largeur ; après un premier essai d'enregistrement, les erreurs de ligne se corrigent au fil de la saisie.
- `app/(main)/facture/new/page.tsx` : plus de largeur maximale ; titre en double retiré (le formulaire a déjà le sien).
- `app/(main)/facture/[id]/page.tsx` (fiche proforma) : en modification, même éditeur et page sur toute la largeur ; les cartes de droite (client, campagnes, récapitulatif) passent dessous, côte à côte. En consultation, rien ne change (le tableau ne garde que l'affichage).
- `components/ui/dialog.tsx` : `DialogBody`, zone qui défile seule entre le titre et les boutons, qui restent visibles.
- Fenêtres élargies, champs sur 3 colonnes, notes et pièces jointes côte à côte, boutons toujours visibles : dépense sur une ligne de budget (`BudgetDepenseDialog`), choix de la ligne de budget (`ChoixLigneBudgetDialog`, désignation sur 2 lignes au lieu d'être coupée), dépense d'une campagne sans budget, encaissement d'un client, paiement d'une facture / avance (`PayerFactureDialog`), apport / autre recette / dépense hors budget / transfert, et la fenêtre « Nouvelle opération » du journal de caisse.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Nouvelle proforma : désignation très longue → texte entier visible, quantité / prix / durée / montant toujours lisibles ; activer la durée → montant et calcul mis à jour ; enregistrer sans produit choisi → message sous la ligne.
- Fiche proforma → Modifier : même saisie sur toute la largeur ; Enregistrer ; ajouter, supprimer une ligne ; créer un produit depuis la liste.
- Journal de caisse → Nouvelle opération → Dépense → sur un budget → ligne → saisie : tout tient à l'écran sur un portable, le bouton « Enregistrer la dépense » reste visible. Idem encaissement client et dépense de campagne.
- Rien n'a changé dans les règles ni dans ce qui est enregistré : uniquement l'affichage.

## 2026-12-07 (suite) — Services de campagne : la liste vient de CampTrack

**Demande / Contexte**
Les services d'une proforma doivent être ceux de CampTrack (l'outil qui exécute les campagnes), récupérés par son API, et non une liste tenue à part dans Proforma. Choix de l'utilisateur : CampTrack seule source (pas de service « hors CampTrack »), pas d'exclusion de services, et présélection du service à la création d'une campagne dans CampTrack. Règle rappelée : un service par proforma en général, plusieurs pour des cas exceptionnels — dans CampTrack, une campagne n'a qu'un service, donc une campagne par service, toutes rattachées à la même proforma.

**Modifications apportées**
- Mise à jour de la base de l'étape 1 (pas encore appliquée, vérifié sur la base de test ; modifiée directement) : la table `ServiceCampagne` devient une copie des services de CampTrack — `id` = identifiant du service dans CampTrack, plus d'ordre ni d'auteur, nom non unique (CampTrack ne l'impose pas), `synchroniseLe` ; les 8 services de départ sont retirés (CampTrack remplit la liste).
- `lib/camptrackClient.ts` : `getServicesCamptrack()` lit `GET /api/integration/services` de CampTrack (même clé que pour les campagnes, abandon au bout de 8 s, null en cas d'échec).
- `lib/servicesCampagneServeur.ts` : `synchroniserServicesCampagne` (relue si la copie a plus de 10 minutes, ou tout de suite) et `appliquerServicesCamptrack` (ajoute, renomme, retire = actif à false, jamais supprimé ; liste vide reçue = rien retiré). Ajout / modification / suppression locales retirés.
- `GET /api/services-campagne` met la copie à jour si besoin avant de répondre (CampTrack injoignable : la copie sert) ; `POST` = mise à jour immédiate (droit « Services de campagne ») ; route `[id]` supprimée.
- Paramètres → Services de campagne : consultation de la liste de CampTrack, date de dernière mise à jour, bouton « Mettre à jour depuis CampTrack », mention « retiré de CampTrack ».
- Services triés par nom partout (`trierServices`) ; messages de la fenêtre de validation adaptés. L'intégration envoie déjà `servicesCampagne [{id, nom}]` : `id` est désormais l'identifiant CampTrack.
- `prisma/schema.prisma` : le commentaire de l'historique des proformas, déplacé par erreur à l'étape 1, est remis au-dessus de son modèle.
- Côté CampTrack : voir son HISTORIQUE.md (services avec description dans l'API ; présélection et avertissement à la création d'une campagne).

**Erreurs rencontrées & solutions**
- Le type de l'e-mail « Commande validée » réclamait encore l'ordre des services : corrigé.

**À tester / points d'attention**
- Si la mise à jour de la base de l'étape 1 avait déjà été appliquée quelque part (production), ne pas l'utiliser telle quelle : prévenir, il faudra une mise à jour séparée.
- Appliquer la mise à jour (`pnpm prisma migrate deploy`), CampTrack lancé, puis Paramètres → Services de campagne → « Mettre à jour depuis CampTrack » : la liste de CampTrack apparaît.
- Valider une proforma : services de CampTrack proposés. Renommer un service dans CampTrack, remettre à jour : le nom change aussi sur les proformas.
- CampTrack, nouvelle campagne : proforma à 1 service → service présélectionné ; à 2 services → proposés en tête, message « une campagne par service ».
- Vérifié sur la base de test dans une transaction annulée : 14 contrôles (ajout, renommage, retrait sans suppression, retour, refus d'un service retiré, rien laissé en base). La vraie liste de CampTrack n'a pas pu être lue (CampTrack local pas lancé).

## 2026-12-07 (suite) — Nom de campagne sur la proforma (étape 2) : budgets, bons de commande, recherche, CampTrack

**Demande / Contexte**
Suite de l'étape 1 : faire apparaître le nom de campagne là où l'on travaille sur la campagne (budgets, bons de commande), le rendre cherchable, et l'envoyer à CampTrack. L'utilisateur a aussi donné sa propre liste de services, à mettre à la place de celle proposée.

**Modifications apportées**
- Services de départ remplacés dans la mise à jour de la base de l'étape 1 (pas encore appliquée, vérifié sur la base de test) : Distribution flyers, Animation commerciale, Vélo publicitaire, Affichage publicitaire, Panneaux indoor, Tricycle publicitaire, Bus et taxi publicitaires, Sac à dos publicitaire. Orthographe corrigée (« Tricycle », « commerciale »).
- Liste des budgets : colonne « Proforma / Campagne » (numéro cliquable, nom de campagne dessous, « +N » s'il y a plusieurs proformas) et recherche à l'écran (numéro, nom du budget, proforma, campagne, client, demandeur, départements ; sans accents, tous les mots). `GET /api/demandes-budget` renvoie les services de campagne.
- Fiche du budget : proforma(s) et nom de campagne sous le numéro, et dans « Proforma(s) associée(s) ».
- Liste des bons de commande : colonne « Proforma / Budget » (la proforma du bon, sinon celle du budget qui le finance ; numéro du budget cliquable) et recherche à l'écran. `GET /api/fournisseurs/commandes` renvoie la proforma du budget et l'ancien rattachement d'un budget entier.
- Fiche du bon de commande : proforma, campagne et budget sous le numéro ; campagne dans « Proforma(s) associée(s) ».
- Création / modification / rattachement d'un bon de commande (`RattachementCommandeField`, campagne) : nom de campagne de la proforma choisie, ou « Lui donner un nom » si elle n'en a pas (droit Valider ou Modifier la proforma).
- Recherche générale (`/api/recherche`) : nom de campagne et services cherchés dans les proformas, les budgets (via leur proforma) et les bons de commande (leur proforma ou celle de leur budget) ; la campagne s'affiche dans les résultats.
- Intégration CampTrack (`/api/integration/proformas` et `/[id]`) : champs `nomCampagne`, `servicesCampagne` (`[{id, nom}]`) et `campagne` (libellé « Nom (Services) »). Côté CampTrack : voir son HISTORIQUE.md.
- `components/proforma/NomCampagne.tsx` : cellule commune `ProformaEtCampagne` ; `lib/campagneProforma.ts` : `texteRecherche`, `correspondRecherche`, `campagnePourIntegration`.
- Guide de l'équipe mis à jour.

**Erreurs rencontrées & solutions**
- La fenêtre du nom de campagne s'ouvre à l'intérieur du formulaire d'un budget ou d'un bon de commande : sa validation aurait aussi envoyé ce formulaire (l'envoi remonte d'une fenêtre à son formulaire parent). Corrigé : l'envoi de la fenêtre s'arrête à elle. Le formulaire de budget de l'étape 1 avait le même risque, corrigé du même coup.

**À tester / points d'attention**
- Appliquer la mise à jour de la base (`pnpm prisma migrate deploy`) : la liste des services sera celle de l'utilisateur.
- Listes des budgets et des bons de commande : nouvelle colonne, recherche par nom de campagne.
- Nouveau bon de commande de campagne sur une proforma sans nom : « Lui donner un nom », puis vérifier que le bon n'est PAS enregistré en même temps.
- Recherche générale : taper un mot du nom de campagne ou un service.
- CampTrack : nouvelle campagne → choisir une proforma nommée → le nom se remplit (CampTrack doit pointer sur ce Proforma à jour).

## 2026-12-07 (suite) — Nom de campagne sur la proforma (étape 1)

**Demande / Contexte**
Les objets des proformas sont souvent vagues (« Devis », « Campagne Publicitaire »). Il faut un nom de campagne, demandé dans une fenêtre obligatoire à la validation, affiché en petit sous le numéro de la proforma partout. Choix validés : un seul champ pour le nom ; des services pris dans une liste fixe gérée dans les Paramètres (un par défaut, plusieurs possibles) ; anciennes proformas sans nom, avec un bouton pour l'ajouter et une demande à la création d'un budget ; correction par qui peut valider ou modifier, notée dans l'historique ; travail en deux étapes (étape 2 : colonnes des budgets et des bons de commande, recherche générale, CampTrack).

**Modifications apportées**
- Base (`prisma/migrations/20261207100000_campagne_proforma`, ajouts seulement) :
  - `Invoice.nomCampagne` ;
  - tables `ServiceCampagne` (liste, ordre, actif) et `InvoiceServiceCampagne` (services d'une proforma) ;
  - 8 services de départ, donnés par l'utilisateur (remplacent une première liste de 11 proposée, la mise à jour n'ayant pas encore été appliquée) : Distribution flyers, Animation commerciale, Vélo publicitaire, Affichage publicitaire, Panneaux indoor, Tricycle publicitaire, Bus et taxi publicitaires, Sac à dos publicitaire ; modifiables ;
  - droit `parametres.servicesCampagne` donné aux rôles qui gèrent les utilisateurs ou les réglages ;
  - reprise : le nom de campagne saisi sur un budget de campagne est recopié sur sa proforma (sans service).
- `lib/campagneProforma.ts` (affichage « Nom (Services) », suggestion « Campagne + sujet + client » tirée de l'objet, recherche sans accents) et `lib/servicesCampagneServeur.ts` (contrôles).
- `PATCH /api/factures/[id]` : refuse le passage à « Validée » sans nom (3 caractères au moins) ni service ; refuse un service inconnu ou désactivé (sauf s'il est déjà sur la proforma) et un nom vidé ; correction réservée aux droits « Valider » ou « Modifier le contenu » ; historique « Nom de campagne » (avant → après). L'e-mail « Commande validée » affiche la campagne.
- `GET /api/factures` (liste complète et liste de choix) et `GET /api/factures/[id]` renvoient le nom et les services.
- Nouvelle API `/api/services-campagne` (liste ouverte à tous ; ajout, modification, ordre, activation, suppression d'un service jamais utilisé avec le droit) et page **Paramètres → Services de campagne** (carte dans les Paramètres).
- `components/proforma/CampagneProformaDialog.tsx` : fenêtre obligatoire (validation) ou de correction : nom, suggestion, services (+ « Ajouter un service »), aperçu.
- Liste des proformas : le menu « … » → « Valider la proforma » ouvre cette fenêtre ; « Ajouter / Corriger le nom de campagne » pour une proforma validée ; nom sous le numéro, recherche et export Excel (colonne Campagne ; largeurs des colonnes réalignées).
- Fiche de la proforma : nom sous le numéro avec crayon de correction, ou bouton « Ajouter le nom de campagne » ; l'enregistrement du statut « Validée » ouvre la fenêtre.
- Liste de choix d'une proforma (`InvoiceCombobox` : budget, bon de commande, caisse) : nom de campagne affiché et cherchable.
- Formulaire de budget (campagne) : le nom de campagne de la proforma remplit le champ ; sans nom, « Lui donner un nom ».
- Guide de l'équipe : « Nom de campagne d'une proforma ».

**Erreurs rencontrées & solutions**
- Des barres obliques inverses ont été perdues en écrivant une expression de recherche par une commande : réécrite par un script en fichier, vérifiée sur des exemples.

**À tester / points d'attention**
- **Appliquer la mise à jour de la base** : `pnpm prisma migrate deploy`.
- Valider une proforma depuis la liste puis depuis sa fiche : fenêtre obligatoire, suggestion, plusieurs services ; nom affiché sous le numéro.
- Corriger le nom (fiche et menu « … ») : ligne dans l'historique.
- Paramètres → Services de campagne : ajouter, renommer, monter/descendre, désactiver (n'est plus proposé), supprimer (seulement s'il n'est pas utilisé).
- Budget → nouvelle demande de campagne : le nom vient de la proforma ; proforma sans nom → « Lui donner un nom ».
- Vérifié sur la base de test dans une transaction annulée : mise à jour de la base et 24 contrôles (refus, nettoyage, ordre, libellé, service utilisé non supprimable).

## 2026-12-07 — Ajout d'une facture de prestataire : choix explicite du rattachement

**Demande / Contexte**
À l'ajout d'une facture (Prestataires), la fenêtre ne demandait pas à quoi la rattacher : le bon de commande n'apparaissait qu'après le prestataire, et le budget seulement sans bon. Il faut un choix clair : à un bon, à un budget, ou à rien (ancienne facture, juste à appliquer).

**Modifications apportées**
- `components/FactureFournisseurModal.tsx` :
  - après le prestataire, trois choix obligatoires « Cette facture est rattachée… » : **à un bon de commande**, **à un budget**, **à rien** ;
  - « Fournisseur » : seul le bon est possible (choisi d'office, les deux autres grisés avec l'explication) ;
  - bon : liste des bons validés du prestataire avec ce qui finance chacun, message si aucun bon validé ;
  - budget : budget puis ligne accordée, tous deux obligatoires ;
  - rien : rappel des deux façons de la régler (Appliquer le paiement, ou « Payée (réglée hors plateforme) ») ;
  - changer de prestataire efface le rattachement ; l'envoi est bloqué tant que le choix n'est pas complet.
- `components/fournisseurs/LigneBudgetFactureField.tsx` : plus d'option « Aucun » (c'est le choix « à rien ») ; budget obligatoire.
- Guide de l'équipe : « La facture du fournisseur ».

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Prestataires → Factures → Ajouter une facture : les trois choix avec un prestataire interne ; un « Fournisseur » (seul le bon) ; un prestataire sans bon validé.
- La modification d'une facture existante ne change pas son rattachement (inchangé).

## 2026-12-06 (suite 5) — Factures de prestataires : règles fixées dès l'enregistrement (bon validé, ligne accordée, reste disponible)

**Demande / Contexte**
Revoir les règles de la facture fournisseur avant même son enregistrement : facture d'un bon de commande (campagne ou autre budget lié au bon) d'un côté, facture directement liée à un budget (surtout mensuel ou ponctuel, mais tous les budgets) de l'autre. Pouvoir associer les budgets validés partiellement, en ne proposant que leurs lignes validées.

**Constat**
- L'écran ne proposait que les lignes accordées des budgets validés, mais en liste plate, sans type de budget ni reste, chargée depuis la liste complète des budgets.
- Le serveur acceptait une ligne non accordée, un budget soumis (pas encore validé), et une facture pour un bon en brouillon ; aucun contrôle du montant face à ce qui reste sur la ligne.

**Modifications apportées**
- `lib/commandeFournisseurSuivi.ts` :
  - `refusLigneBudgetFacture` (remplace `refusLigneBudgetCommande`) : ligne ACCORDÉE, budget validé / validé partiellement / en cours et non clôturé, montant ≤ reste à engager ;
  - `refusCommandeFacture` : bon validé, livré ou payé (brouillon et annulé refusés), appartenant au prestataire ;
  - `engagementLigne` compte aussi les factures de prestataires en attente rattachées directement à la ligne (reste à payer de chacune), avec `factureIdExclu` ; détail `engageBons` / `engageFactures` ;
  - `budgetsPourFacture` : budgets ouverts de tous types avec leurs seules lignes accordées, reste de chacune, proforma, et signal « budget signé attendu ».
- `POST /api/factures-fournisseurs` : nouvelles règles (bon validé ; ligne accordée d'un budget ouvert ; montant ≤ reste). `PATCH /api/factures-fournisseurs/[id]` : une hausse du montant d'une facture rattachée à une ligne est contrôlée de même.
- `GET /api/factures-fournisseurs/lignes-budget` (nouveau, droit d'enregistrer les factures).
- `GET /api/fournisseurs/commandes` : renvoie aussi la ligne de budget qui finance chaque bon.
- `components/fournisseurs/LigneBudgetFactureField.tsx` (nouveau) : choix du budget (numéro, type, mois, statut « validé partiellement »), rappel du sujet et de la campagne, avertissement si le budget signé manque, puis choix de la ligne (département, catégorie, reste) ; ligne trop juste désactivée.
- `components/FactureFournisseurModal.tsx` : utilise ce choix (ligne obligatoire si un budget est choisi) ; chaque bon de commande proposé affiche ce qui le finance.
- Fenêtres des bons de commande : « autres bons et factures en attente ».
- Guide de l'équipe : « La facture du fournisseur ».

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Test en base (transaction annulée) : 13/13 (budget partiel, ligne en attente, budget soumis ou clôturé, dépassement, facture en attente comptée, modification, bon brouillon / validé).
- Les factures déjà enregistrées ne sont pas reprises ; elles comptent maintenant dans ce qui reste à engager de leur ligne (bons de commande compris).
- Dans le navigateur : Prestataires → Factures → Ajouter, avec un prestataire interne (budget mensuel DB-2026-0012 de test) et avec un fournisseur (bon BCF-2026-0009).

## 2026-12-06 (suite 4) — Données de test pour le parcours dépenses / recettes (base de test)

**Demande / Contexte**
Préparer dans la base de TEST tout le nécessaire pour essayer le journal de caisse de bout en bout : proforma avec budget de campagne validé et signé, bon de commande validé avec ses pièces et sa facture, factures de prestataires, budget mensuel avec facture de prestataire interne, et des cas de recettes.

**Modifications apportées** (base de test uniquement, aucun fichier du projet modifié)
- Caisse « [TEST] Caisse de test » (apport de 5 000 000 FCFA ; espèces, mobile money, virement, chèque).
- Client « [TEST] Client Démo » ; proformas validées RP-PRO-26/12-0189 (avec budget, 2 360 000 TTC, bon de commande client et facture normalisée TEST-FN-0001 d'acompte jointe) et RP-PRO-26/12-0190 (sans budget, 944 000 TTC).
- Budget de campagne DB-2026-0011 (proforma 0189) validé, budget signé joint : Impression bâches 600 000, Hôtesses 300 000, Carburant 100 000, Transport 60 000.
- Bon de commande BCF-2026-0009 validé ([TEST] Imprimerie Démo, ligne Impression, 600 000) avec BC signé, proforma fournisseur, bordereau de livraison, et sa facture TEST-IMP-0001.
- [TEST] Agence Hôtesses Démo (prestataire externe) : facture TEST-HOT-0001 (300 000, ligne Hôtesses) et TEST-HOT-0002 (40 000, sans budget).
- Budget mensuel DB-2026-0012 (janvier 2027) validé et signé : Maintenance informatique 250 000, Abonnement internet 75 000, Fournitures 50 000, Carburant 120 000 ; [TEST] Technicien interne Démo (prestataire interne) : facture TEST-INT-0001 (250 000, ligne Maintenance).
- Pièces jointes : le PDF de test déjà présent dans le dépôt.
- Script de création conservé hors du projet (dossier de travail de la session).

**Erreurs rencontrées & solutions**
- La 2e proforma avait reçu le numéro 0191 (trou dans la numérotation) → renumérotée 0190, historique corrigé.

**À tester / points d'attention**
- Le budget mensuel de test occupe janvier 2027 (un seul budget mensuel par mois).
- La liste « Payer un prestataire » contient aussi les factures en attente déjà présentes dans la base : repérer celles qui commencent par TEST-.

## 2026-12-06 (suite 3) — Journal de caisse : retrait de la carte « À payer aux prestataires », recherche dans le tableau

**Demande / Contexte**
Alléger l'affichage du journal de caisse en retirant la section des factures à payer, et pouvoir rechercher une écriture, par exemple sur sa désignation.

**Modifications apportées**
- `app/(main)/journal-caisse/page.tsx` :
  - retrait de la carte « À payer aux prestataires » ; les factures et avances restent accessibles par *Nouvelle opération → Payer une facture ou verser une avance* (et depuis les pages Prestataires) ;
  - champ de recherche au-dessus du tableau : tous les mots tapés doivent se trouver dans le libellé (les transferts sont aussi cherchés sur le nom des caisses), la caisse, la nature ou catégorie, le montant, le numéro ou le nom d'une pièce jointe ; sans accents ni majuscules ; sur toute l'année chargée et la caisse choisie (pas seulement les 100 lignes affichées) ; nombre de résultats, croix pour effacer, message si rien ne correspond ; l'affichage repart à 100 lignes à chaque recherche.
- `components/caisse/APayer.tsx` : composant de la carte supprimé (plus utilisé) ; la liste et son chargement restent pour « Nouvelle opération ».
- Guide de l'équipe : « Qui saisit quoi », « Appliquer le paiement », section 7.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Dans le navigateur : recherche par mot du libellé, par montant, par catégorie, combinée avec le choix d'une caisse.

## 2026-12-06 (suite 2) — Lenteurs du journal de caisse et des fenêtres de saisie

**Demande / Contexte**
Attente sensible à l'ouverture de « Nouvelle opération » ou « Dépense hors budget » (essai sur un déploiement Vercel de prévisualisation). Est-ce Vercel, ou peut-on optimiser ?

**Constat**
- Le journal dessinait toutes les écritures de l'année d'un coup : 1 495 pour 2026 sur la base de test (≈ 550 Ko), chacune avec deux bulles d'aide et sa propre fenêtre d'envoi de pièce. Chaque clic qui change l'état de la page (ouvrir une fenêtre) redessinait tout.
- La base est à Paris (Supabase eu-west-3) ; sans réglage, les fonctions Vercel tournent aux États-Unis (Washington) : chaque requête à la base traverse l'Atlantique, plusieurs fois par appel.
- L'étape « quelle campagne ? » chargeait toutes les proformas avec produits, pièces et gestionnaires, pour n'afficher que numéro, objet et client.
- Le journal lisait caisses puis écritures l'une après l'autre.

**Modifications apportées**
- `app/(main)/journal-caisse/page.tsx` : tableau affiché par tranches de 100 écritures (« Afficher 100 de plus », « Tout afficher ») ; retour à 100 au changement d'année, de caisse ou de tri. Soldes et totaux restent calculés sur toute l'année.
- `GET /api/factures?choix=1` : liste légère (numéro, objet, statut, client) même pour qui a la page Proforma, avec la même portée que sa liste complète. Utilisée par la caisse (« Nouvelle opération »), la demande de budget et les bons de commande (création, modification, rattachement, fenêtre fournisseur).
- `GET /api/cash-journal` : caisses et écritures lues en parallèle.
- `vercel.json` (nouveau) : fonctions exécutées à Paris (`cdg1`), au plus près de la base.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- `vercel.json` ne prend effet qu'au prochain déploiement ; vérifier dans Vercel (Settings → Functions) que la région affichée est bien Paris, pour la prévisualisation comme pour la production.
- Le premier appel après une période d'inactivité reste plus lent (démarrage à froid de Vercel), surtout en prévisualisation.
- Dans le navigateur : ouverture des fenêtres, « Afficher plus », choix d'une proforma dans la caisse, le budget et les bons de commande.

## 2026-12-06 (suite) — Journal de caisse : la carte « Dépense hors budget » devient un bouton en haut

**Demande / Contexte**
La carte placée sous les soldes n'était pas au bon endroit : l'accès direct doit être un simple bouton en haut, à côté de « Nouvelle opération », comme les autres actions.

**Modifications apportées**
- `app/(main)/journal-caisse/page.tsx` : bouton « Dépense hors budget » (contour, même style que « Dépenses par catégorie ») juste avant « Nouvelle opération », pour le droit « Saisir au journal de caisse » ; il ouvre la même fenêtre de dépense libre. Retrait de la carte et du calcul du total du mois.
- `components/caisse/DepenseHorsBudgetCard.tsx` supprimé.
- `GET /api/cash-journal` : retrait des rattachements ajoutés pour le total du mois (plus utilisés).
- Le bouton « Enregistrer et saisir une autre » de la fenêtre est conservé.
- Guide de l'équipe, section 7.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Dans le navigateur : place du bouton à côté des autres sur petit écran, ouverture de la fenêtre, enchaînement de deux dépenses.

## 2026-12-06 — Journal de caisse : carte « Dépense hors budget » (accès en un clic)

**Demande / Contexte**
Faciliter l'enregistrement des dépenses hors budget : jusqu'ici il fallait passer par « Nouvelle opération → Dépense → pas pour une campagne → pas sur un budget ». Une carte doit y donner accès directement.

**Modifications apportées**
- `components/caisse/DepenseHorsBudgetCard.tsx` (nouveau) : carte cliquable (souris ou clavier) « Dépense hors budget », avec le nombre et le total des dépenses hors budget du mois en cours.
- `app/(main)/journal-caisse/page.tsx` : la carte s'affiche sous les soldes pour le droit « Saisir au journal de caisse » et ouvre directement la fenêtre de dépense libre (caisse sélectionnée proposée par défaut). Calcul du mois : sorties sans budget, facture de prestataire, proforma ni CampTrack, hors transferts, sur les caisses visibles, seulement quand l'année affichée est l'année en cours.
- `GET /api/cash-journal` : renvoie aussi si la sortie paie une facture de prestataire, une proforma ou un paiement CampTrack (identifiants seulement).
- `components/caisse/OperationLibreDialog.tsx` :
  - bouton « Enregistrer et saisir une autre » (dépense hors budget) : la fenêtre reste ouverte, libellé, montant et pièces sont vidés, caisse, date et catégorie gardées ;
  - le formulaire n'est vidé qu'à l'ouverture (avant, le rechargement des caisses après un enregistrement l'aurait remis à zéro) ;
  - curseur placé dans le libellé à l'ouverture.
- Guide de l'équipe, section 7.

**Erreurs rencontrées & solutions**
- Le formulaire se vidait à chaque rechargement des soldes de caisse → il ne se vide plus qu'à l'ouverture de la fenêtre.

**À tester / points d'attention**
- Nécessite toujours les migrations en attente (`pnpm prisma migrate deploy`).
- Dans le navigateur : clic sur la carte, enchaînement de deux dépenses, mise à jour du total du mois et du solde.

## 2026-12-03 — Journal de caisse, étape 3 : rapport « Dépenses par catégorie »

**Demande / Contexte**
Dernière étape du point d'entrée unique au journal de caisse : maintenant que toutes les sorties ont une catégorie (celle de la ligne de budget, ou choisie à la saisie), pouvoir analyser **toutes** les dépenses de caisse par catégorie, pas seulement celles des budgets.

**Modifications apportées**
- `lib/depensesCategorie.ts` (nouveau, sans accès à la base) : types, origines (ligne de budget, facture de prestataire, dépense de campagne, paiement CampTrack, dépense libre), `syntheseCategories` (totaux par catégorie, par mois et par origine ; « Non catégorisée » toujours en dernier), `seriesCategories` (7 plus grosses catégories en couleur, « Autres catégories », « Non catégorisée » en gris).
- `lib/depensesCategorieServeur.ts` (nouveau) : `chargerRapportDepensesCategorie` lit les sorties du journal de caisse de la période (une caisse ou toutes). Catégorie = celle de la ligne de budget, sinon celle de l'écriture. Exclus : transferts entre caisses, apports, dépenses de budget annulées. Chaque sortie porte son origine et un lien (budget, fournisseur, proforma).
- `GET /api/rapports/depenses-categorie` (nouveau) : période comme les autres rapports (6 mois par défaut, 24 au plus), `cashRegisterId` facultatif ; ouvert au circuit budget et au droit « Saisir au journal de caisse » ; indique si l'utilisateur peut classer les sorties.
- Page `dashboard/rapports/depenses-categorie` (nouvelle) : 4 indicateurs (total, première catégorie, hors ligne de budget, non catégorisé avec lien « voir »), répartition par catégorie (clic = filtre du détail), par origine, graphique et tableau mois par mois, détail filtrable (100 lignes, puis « afficher plus ») où la catégorie se corrige avec la même pastille que le journal, export Excel (3 feuilles).
- Carte ajoutée dans *Dashboard → Rapports* ; bouton « Dépenses par catégorie » en haut du journal de caisse (comptable, accueil, saisie caisse).
- Guide de l'équipe : section 7 et section 9 (rapports).

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Nécessite les migrations en attente (`pnpm prisma migrate deploy`), dont celle de l'étape 1 (colonne catégorie des écritures).
- Test en base dans une transaction annulée : facture sans budget, ligne de budget catégorisée (prime sur la catégorie saisie), dépense annulée exclue, transfert exclu, dépense libre non catégorisée puis classée, filtre par caisse.
- À essayer dans le navigateur : graphique, filtres du détail, correction d'une catégorie depuis le rapport, export.

## 2026-12-02 (suite 2) — Journal de caisse, étape 2 : payer les prestataires depuis la caisse, catégorie au paiement des factures

**Demande / Contexte**
Suite du point d'entrée unique (étape 1, entrée précédente). Pouvoir payer les factures en attente et verser les avances sur bon de commande directement depuis le journal de caisse, avec la même logique qu'ailleurs (le budget découle du rattachement, la caisse, le budget, la proforma et le statut de la facture et du bon sont mis à jour ensemble), et donner une catégorie aux factures payées sans budget.

**Modifications apportées**
- `GET /api/cash-journal/a-payer` (nouveau, comptable) :
  - factures en attente, en retard d'abord, avec le reste (avances déduites), l'échéance et le rattachement (budget et ligne, campagne sans budget, ou caisse seule) ;
  - bons de commande validés, financés par une ligne de budget, avec un reste à payer (avance possible ; scan signé signalé).
- `POST /api/factures-fournisseurs/[id]/payer` :
  - **catégorie obligatoire quand la facture n'est sur aucune ligne de budget** (caisse seule, campagne sans budget) ; sur une ligne, celle de la ligne prime, et celle saisie ne sert qu'à une ligne sans catégorie ;
  - `depuisCaisse` → origine « journal de caisse » ;
  - le `GET` renvoie la catégorie de la ligne.
- `POST /api/fournisseurs/commandes/[commandeId]/avance` : `depuisCaisse` (la catégorie vient toujours de la ligne du bon).
- `components/fournisseurs/PayerFactureDialog.tsx` :
  - choix de la catégorie (obligatoire sans budget, facultatif si la ligne n'en a pas) ;
  - rappel de la catégorie de la ligne ;
  - option `depuisCaisse`.
  - Utilisé partout (liste des factures, fiche du prestataire, fiche du bon, caisse) : la catégorie est donc demandée partout.
- `components/caisse/APayer.tsx` (nouveau) :
  - `useAPayer` ;
  - `ListeAPayer` (factures avec ligne rouge et bouton clignotant en cas de retard, avances) ;
  - `APayerCard`, la carte « À payer aux prestataires » du journal (nombre, total, nombre en retard, dépliée d'office s'il y a des retards ; rechargée après chaque opération).
- `NouvelleOperationCaisse` : le choix « Payer une facture ou verser une avance » ouvre la liste dans la fenêtre, puis la fenêtre de paiement (remplace le lien vers la liste des factures).
- Journal de caisse : carte « À payer aux prestataires » pour le comptable.
- Guide des équipes : « Appliquer le paiement » (où, catégorie), « Qui saisit quoi », section 7.

**Erreurs rencontrées & solutions**
- Aucune.

**Vérifications**
- Base de test (les 4 mises à jour jouées, puis transaction annulée) : **8 / 8**. Le test couvre :
  - une facture payée par la caisse seule : catégorie choisie, facture payée et liée à son écriture, aucune dépense de budget ;
  - une facture sur une ligne sans catégorie : la catégorie choisie s'applique ;
  - une facture sur une ligne catégorisée : la catégorie de la ligne prime ;
  - plus rien à payer sur ces factures ;
  - le solde de la caisse.
- Vérification des types et du style : aucune erreur.
- **Pas encore essayé dans le navigateur.**

**À tester / points d'attention**
- Toujours appliquer d'abord les mises à jour de la base (`pnpm prisma migrate deploy`, 4 en attente sur la base de test).
- À l'écran :
  - la carte « À payer aux prestataires » (retards en rouge) ;
  - payer une facture de chaque sorte (sur budget, campagne sans budget, caisse seule) et vérifier la caisse, le budget, la proforma et le statut ;
  - verser une avance ;
  - la catégorie demandée dans la liste des factures.
- Étape suivante : le rapport « Dépenses par catégorie ».

---

## 2026-12-02 (suite) — Journal de caisse, point d'entrée unique (étape 1) : « Nouvelle opération » guidée, encaissement avec facture obligatoire, catégorie sur toutes les dépenses

**Demande / Contexte**
Centraliser la saisie des recettes et des dépenses dans le journal de caisse, en réutilisant les catégories des budgets pour l'analyse. Analyse faite puis validée avec l'utilisateur. Décisions :
1. les autres écrans gardent leurs boutons, mais ouvrent les mêmes fenêtres que la caisse ;
2. la facture normalisée est **exigée** à chaque encaissement ;
3. les dépenses hors budget libres restent possibles, avec catégorie obligatoire ;
4. la nature d'un encaissement est : paiement total, acompte, 1re, 2e ou 3e tranche, solde ; chacune demande sa facture ;
5. une catégorie peut être donnée après coup aux anciennes écritures.

Découpage : étape 1 (ici) la fenêtre guidée ; étape 2 « Factures à payer » et avances dans la caisse ; étape 3 rapport par catégorie ; étape 4 cohérence des autres écrans (faite ici pour la fiche proforma).

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261202120000_caisse_point_entree_unique` (ajouts seulement) :
  - `CashJournal.categorie` (mêmes catégories que les lignes de budget) ;
  - énumération `NatureEncaissement` ;
  - `Paiement.natureEncaissement` et `Paiement.factureDocumentId` (lien vers la facture normalisée, `DocumentProforma.encaissements`) ;
  - valeur `CAISSE` dans `SourceDepense`.
  - **Reprises** : les dépenses de budget existantes prennent la catégorie de leur ligne ; la nature des anciens encaissements est déduite de l'ancienne « référence » choisie dans la liste (Paiement Total, Avance, 1ère tranche, 2eme Tranche).
- `lib/encaissement.ts` (nouveau) : libellés des natures, contrôle commun écran / serveur (« Paiement total » et « Solde » = tout le reste ; « Paiement total » seulement pour un premier encaissement ; jamais plus que le reste).
- Catégorie portée par l'écriture : `lib/cashJournal.ts`, `lib/paiements.ts`, `lib/depenses/enregistrerDepense.ts`. La catégorie de la ligne de budget prime ; sinon celle saisie ; « saisie depuis le journal de caisse » dans l'historique du budget.
- `lib/depenses/budgetsDepensables.ts` (nouveau) : budgets, lignes accordées et reste de chacune (sorti de la route `lignes-depense` de la proforma, qui l'utilise désormais).
- Routes :
  - `POST /api/factures/[id]/paiements` :
    - encaissement : nature et facture normalisée obligatoires (une facture de la proforma, ou une nouvelle jointe sur place, rangée dans les pièces et notée dans l'historique) ;
    - dépense d'une campagne sans budget : catégorie obligatoire ;
    - origine caisse.
  - `GET /api/factures/a-encaisser` (nouveau) : proformas avec un reste à payer, avec leurs factures normalisées et le déjà encaissé sur chacune.
  - `GET /api/cash-journal/budgets-depense` (nouveau) : budgets validés hors campagne.
  - `PATCH /api/cash-journal/[id]/categorie` (nouveau) : classer une sortie ; refusé si la catégorie vient de la ligne de budget.
  - `POST /api/cash-journal` : dépense libre avec catégorie obligatoire.
  - `POST /api/demandes-budget/[id]/depenses` : `depuisCaisse`.
  - `DELETE` d'une pièce de proforma : une facture liée à un encaissement ne se retire plus.
  - `GET /api/factures/[id]` : la facture de chaque encaissement.
- Écrans (`components/caisse/`, nouveau) :
  - `NouvelleOperationCaisse` (fenêtre guidée : Recette — encaissement client, apport, autre ; Dépense — campagne ? → proforma → ligne de budget ou dépense directe ; sinon budget ? → budget → ligne ; sinon hors budget ; Payer une facture → liste des factures ; Transfert), qui ne propose que ce que les droits permettent ;
  - `EncaissementClientDialog` ;
  - `DepenseCampagneDialog` (sorti de la fiche proforma, catégorie en plus) ;
  - `OperationLibreDialog` (remplace `components/AddEntryModal.tsx`, supprimé) ;
  - `CategorieEcriture` (pastille dans le journal, cliquable pour classer).
- `components/depenses/CategorieDepenseSelect.tsx` (nouveau).
- `ChoixLigneBudgetDialog` : texte réglable, type et objet du budget, catégorie de chaque ligne.
- `BudgetDepenseDialog` : option `depuisCaisse`.
- Journal de caisse :
  - bouton « Nouvelle opération » visible dès qu'un des droits existe (caisse, dépenses de budget, petites dépenses, encaissement) ;
  - colonne « Type / Catégorie ».
- Fiche proforma :
  - « Paiement » et « Dépense » (campagne sans budget) ouvrent les fenêtres communes ; l'ancienne fenêtre et son code sont retirés ;
  - pastilles nature et facture sur chaque encaissement.
- Fiche budget et rapport « Dépenses par département » : origine « Journal de caisse ».
- Guide des équipes : « Qui saisit quoi, et où », section 7 (Nouvelle opération, catégories), alerte « facture manquante ».

**Erreurs rencontrées & solutions**
- Python absent de la machine → remplacements faits par un petit script Node qui garde les fins de ligne Windows.
- Premier test : la base de test n'avait pas reçu les trois mises à jour précédentes (30/11, 01/12, 02/12) → elles sont jouées aussi dans la transaction annulée.
- Relecture : la fenêtre de dépense de campagne et la dépense de budget ouverte depuis la caisse se remettaient à zéro à chaque nouvel affichage de la page → remise à zéro seulement à l'ouverture.

**Vérifications**
- Base de test (les 4 mises à jour jouées, puis transaction annulée, base inchangée) : **27 / 27**. Le test couvre :
  - les règles des natures ;
  - les deux reprises ;
  - pas de catégorie sur une recette ;
  - une dépense libre catégorisée ;
  - les budgets hors campagne avec leurs lignes et leur catégorie ;
  - la catégorie de la ligne qui prime ;
  - l'ancienne ligne non catégorisée ;
  - une campagne sans budget (catégorie, dépense sur la proforma) ;
  - un encaissement lié à sa facture (déjà encaissé, retrait bloqué) ;
  - le classement après coup ;
  - le solde de la caisse.
- Vérification des types et du style : aucune erreur.
- **Pas encore essayé dans le navigateur.**

**À tester / points d'attention**
- **Mises à jour de la base à appliquer** : `pnpm prisma migrate deploy`, 4 en attente sur la base de test (jamais de `reset`), puis redémarrer le serveur. **Sans elles, le journal et les proformas affichent une erreur.**
- À l'écran :
  - chaque chemin de « Nouvelle opération » ;
  - un encaissement avec une nouvelle facture, puis avec une facture déjà jointe ;
  - « Paiement total » refusé après un premier encaissement ;
  - le classement d'une ancienne écriture ;
  - les boutons de la fiche proforma.
- L'origine CAISSE n'a pas pu être testée en base (une valeur ajoutée à une liste n'est utilisable qu'une fois la mise à jour validée) : elle n'est que transmise par les routes.
- Étapes suivantes : « Factures à payer » et avances dans la caisse (la fenêtre envoie pour l'instant vers la liste des factures), puis le rapport « Dépenses par catégorie ». Les factures payées par la caisse seule restent sans catégorie (à classer) jusqu'à l'étape 2.

---

## 2026-12-02 — Budget : discussions des lignes repliées dans une fenêtre, messages non lus signalés en rouge

**Demande / Contexte**
Les messages de chaque ligne prenaient de la place dans le tableau. Demande : les replier derrière un bouton qui montre le nombre de messages, signaler clairement les nouveaux messages non lus (couleur, chiffre en couleur), et ouvrir la discussion dans une fenêtre qui rappelle les informations de la ligne.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261202100000_lecture_commentaires_budget` (ajout seulement) : table `BudgetLigneLecture` (ligne, e-mail en minuscules, `luAt`), une par personne et par ligne, supprimée avec la ligne. **Reprise** : pour chaque ligne qui a déjà des messages, chaque compte est enregistré comme ayant lu jusqu'au dernier message, pour ne pas tout signaler d'un coup comme non lu.
- `lib/budgetLecture.ts` (nouveau) : `nbNonLus` (messages des autres plus récents que la lecture ; sans lecture, tous ceux des autres ; jamais les siens), `lecturesDuCompte`, `marquerLu` (date jamais dans le futur, ne recule jamais : un message arrivé entre-temps reste non lu).
- `POST /api/demandes-budget/[id]/commentaires/lu` (nouveau) : enregistre la lecture jusqu'au dernier message affiché ; seulement sur une ligne que le compte voit (403 sinon). Écrire un message vaut lecture (`commentaires/route.ts`). `GET /api/demandes-budget/[id]` renvoie `lectures` du compte, limitées aux lignes visibles en vue partielle.
- `components/budget/BudgetLigneCommentaires.tsx` : nouveau `BoutonDiscussionLigne` (« Commenter », « 3 messages », rouge avec « 1 nouveau ») ; `DiscussionLigneDialog` élargie : rappel de la ligne, nombre de messages et de nouveaux, nouveaux messages encadrés de rouge avec « Nouveau » (gardé tant que la fenêtre est ouverte), ouverture sur le premier non lu, lecture enregistrée à l'ouverture, ouverture directe sur « Demander à modifier ».
- `components/budget/BudgetLigneDetailDialog.tsx` : le contenu de la fenêtre « Détail » devient `BudgetLigneResume`, réutilisé par la discussion (montants connus seulement, détail réduit).
- Fiche du budget (`app/(main)/budget/demandes/[id]/page.tsx`) : plus de fil de messages dans le tableau, un bouton par ligne (+ « Demander à modifier » quand c'est possible et pas déjà demandé) ; la lecture met à jour l'écran sans recharger ; une notification vers une ligne avec des non lus ouvre sa discussion. `BudgetCategoriesRows.tsx` : la rangée de catégorie affiche le nombre de messages et, en rouge, le nombre de nouveaux.
- Préparation (`PreparationBudgetCard.tsx`, `LignesDepartementEditables.tsx`) : pastille rouge du nombre de non lus sur la bulle ; la fenêtre rappelle la ligne (département, catégorie, moyen, montant, délai, détail).
- Guide (« Discuter d'une ligne ») mis à jour.

**Erreurs rencontrées & solutions**
- La reprise utilisait « maintenant » : dans une transaction, « maintenant » est l'heure du début de la transaction, donc des messages pouvaient rester non lus → la reprise prend la date du dernier message de chaque ligne.
- Essais dans le navigateur : 5 échecs venaient des essais eux-mêmes (texte affiché en majuscules, total attendu faux, préfixe de demande mal imité) ; corrigés, l'écran n'a pas changé.

**Vérifications**
- Base (transaction annulée, « base intacte ») : 29/29 — non lus par personne, lecture qui ne recule pas, date future ramenée, réponse = lecture, refus (ligne non visible, autre budget, sans accès, données invalides), vue partielle, e-mail en minuscules, reprise (une lecture par compte, rejouable sans doublon), suppression en cascade. Non-régression des discussions (partie 3) : 27/27.
- Navigateur (vraie page, données simulées) : 24/24 pour la discussion (couleurs, fenêtre, lecture, réponse sans saut de page, lien de notification, téléphone) ; fiche du budget 56/56 (le test « replier ne perd pas un commentaire en cours » n'a plus d'objet : la saisie se fait dans la fenêtre).
- tsc, eslint, build.

**À tester / points d'attention**
- **Migration à appliquer** : `pnpm prisma migrate deploy` (3 en attente sur la base de test avec celle-ci).
- Avec de vrais comptes : deux personnes sur la même ligne, chacune voit ses propres non lus.
- L'écran de **préparation** d'un budget collectif (pastille rouge, fenêtre avec rappel de la ligne) n'a été vérifié que par le contrôle des types, pas dans le navigateur.
- Non lus seulement dans la fiche du budget et la préparation : pas encore dans la liste des budgets.

## 2026-12-01 (suite) — Fiche du budget : lignes rangées par catégorie, total par catégorie, page qui reste en place

**Demande / Contexte**
Faciliter la validation par la direction : regrouper les lignes d'une même catégorie dans une liste à déplier (catégorie et total visibles), **valider chaque ligne**, afficher un total par catégorie à côté du total par département, et ne plus remonter en haut de la page après une validation.

**Choix**
- Regroupement **automatique** par catégorie, **à l'affichage seulement** : les lignes ne sont pas fusionnées. Chacune garde son montant accordé, son reste, ses dépenses, ses bons et sa discussion. Aucun changement dans la base, les routes ou CampTrack.
- Validation ligne par ligne : pas de bouton pour accorder toute une catégorie. « Tout valider » (budget entier) ne change pas.

**Cause de la remontée en haut de page**
- Avant le commit `4d2c551`, la fiche était remplacée par un écran de chargement très court à chaque actualisation : le navigateur revenait en haut (reproduit : défilement 937 → 0). Ce commit a réglé ce point.
- Il restait un décalage : des encadrés (« Budget signé à joindre », résumé…) apparaissent ou disparaissent au-dessus des lignes. Certains navigateurs ne le compensent pas (ligne décalée de 393 pixels dans le test).

**Modifications apportées**
- `lib/budgetTypes.ts` : `lignesParCategorie` (ordre fixe des catégories, « Non catégorisé » à la fin ; dans un groupe, par département puis désignation), `totauxLignesBudget` (lignes retirées exclues), `montantsParCategorie`, `cleCategorie`.
- `components/budget/BudgetCategoriesRows.tsx` (nouveau) : une rangée par catégorie avec ses totaux, ses départements et les points à traiter (à valider, à corriger, modification demandée, budget signé à joindre, délai, dépassement, messages). Catégories repliées au départ (sauf s'il n'y en a qu'une), bouton **Tout déplier / Tout replier**. Une ligne repliée est masquée, pas retirée : un commentaire en cours d'écriture n'est pas perdu. Vue partielle : les totaux ne portent que sur les lignes que le compte voit.
- `components/budget/BudgetTotauxTable.tsx` (nouveau) : **Total par département** et **Total par catégorie**, côte à côte, chacun avec son total.
- `lib/useGarderPosition.ts` (nouveau) et fiche du budget : après une action sur une ligne (accord, ajustement, correction, commentaire, dépense, dépassement), la ligne reste au même endroit de l'écran, sa catégorie est ouverte (même si elle a changé) et elle est surlignée 4 secondes. Le chargement ne s'affiche que sur le bouton « Accorder » cliqué. Une notification ouvre la catégorie de sa ligne avant d'y descendre. Le badge de catégorie, inutile dans un groupe, est retiré des lignes.
- `lib/pdf/budgetPdf.ts` : lignes rangées par catégorie, avec une bande de sous-total rappelée en haut d'une nouvelle page. Elle remplace la colonne « Catégorie », ce qui laisse plus de place à la désignation.
- `PreparationBudgetCard.tsx`, `LignesDepartementEditables.tsx` et `DemandeBudgetForm.tsx` : totaux par catégorie pendant la préparation (montants pas encore enregistrés compris) et dans le formulaire. Guide à jour.

**Erreurs rencontrées & solutions**
- Le navigateur attendu par Playwright n'était pas installé : tests faits avec une autre version de Chromium déjà présente, sans téléchargement.
- Première construction arrêtée par manque de mémoire sur le PC (0,5 Go libre), après une compilation réussie : relancée sans l'étape lint (faite à part sur les fichiers modifiés), elle a réussi.
- Test : une apostrophe dans un libellé empêchait le démarrage du script ; corrigée, puis tout a été relancé.

**Vérifications**
- **58/58** dans un vrai navigateur (Chromium), avec la vraie page du budget et des données fictives (serveur simulé, base non touchée) : rangement, totaux, clavier, position après accord, ajustement, commentaire et changement de catégorie, commentaire en cours gardé, liens de notification, téléphone. Position comparée aux versions `173ab26` et `4d2c551`, avec et sans la compensation automatique du navigateur : la ligne ne bouge plus.
- **10/10** : calculs (rangement, totaux, aucune ligne perdue ni doublée) et création du PDF. PDF de 42 lignes sur 3 pages contrôlé à l'œil : sous-totaux égaux au total.
- tsc 0, eslint 0 sur les fichiers modifiés, `git diff --check` propre. Construction complète réussie dans un dossier séparé, sans l'étape lint (configuration inchangée).

**À tester / points d'attention**
- Aucune nouvelle migration pour cette partie.
- À contrôler avec de vrais comptes et un vrai budget ayant plusieurs lignes dans une même catégorie (la base de test n'en a pas). Non testés sur l'écran isolé : les nouveaux totaux de la préparation et du formulaire (leur calcul l'est), et les navigateurs Safari et Firefox.
- Constat, pas modifié : sur téléphone, les boutons du haut de la fiche la font déborder sur le côté (642 pixels de large, comme avant).
- Pas encore fait : un bon de commande financé par plusieurs lignes, et la vue d'ensemble entre budgets.

## 2026-12-01 — Budgets : discussion ouverte aux trois profils, notifications dans les deux sens, nouvelle ligne sur demande

**Demande / Contexte**
Quand l'administrateur commentait une ligne, la personne qui l'avait saisie ne pouvait pas répondre. Demandé : administrateur, comptable et auteur de la ligne commentent et répondent, demandent des modifications, et sont prévenus dans les deux sens. Choix de l'utilisateur : **1a** (prévenir l'auteur et son département), **2a** (les trois profils peuvent demander une modification avant l'accord), **3a** (ligne accordée : on discute, on ne modifie plus), **4a** (rejet : discussions et auteurs gardés, un budget collectif revient en préparation). Ajout : pouvoir **demander une nouvelle ligne** sur un budget déjà soumis ou validé, acceptée par le comptable ou l'administrateur.

**Causes trouvées**
- L'écran avait sa propre règle (valideurs, comptable, accueil, demandeur) et cachait la réponse à l'auteur de la ligne d'un budget collectif, alors que le serveur l'acceptait.
- Les notifications partaient à la personne qui avait ouvert le budget, pas à l'auteur de la ligne ; les réponses, réductions et retraits ne prévenaient personne.
- Les e-mails d'une ligne (et ceux d'invitation, de rappel et de correction des budgets collectifs) contenaient le total du budget, parfois toutes ses lignes.
- L'envoi d'un commentaire acceptait un compte (accueil, valideur, comptable) qui ne voyait pas la ligne.
- Soumettre à nouveau un budget rejeté recréait toutes ses lignes : discussions et auteurs perdus. L'ancien scan signé restait valable.
- La fiche se rechargeait en entier après chaque action : un commentaire pendant la préparation aurait effacé les lignes pas encore enregistrées.

**Modifications apportées**
- **Une seule règle pour l'écran et le serveur** : `lib/budgetDiscussion.ts` (nouveau, `droitsLigne`) et `lib/budgetPortee.ts` (`estAuteurLigne`, `estConcerneLigne`). `GET /api/demandes-budget/[id]` envoie les droits de chaque ligne. `lib/budgetDiscussionPrefixes.ts` : débuts des messages ajoutés d'office.
- **Discussion** (`BudgetLigneCommentaires.tsx`, route `commentaires`) : à toutes les étapes, aussi pendant la préparation (bulle sur chaque ligne, fenêtre de discussion). Les motifs de correction, de réduction et de retrait s'y ajoutent. Bouton **Demander à modifier** et badge « Modification demandée ».
- **Corrections** (`lignes/[ligneId]/decider`, `lignes/[ligneId]`) : le comptable peut aussi renvoyer une ligne en correction, sauf la sienne ; il n'accorde toujours pas de montant. Le montant est relu sous verrou avant d'être accordé.
- **Notifications** (`lib/budgetParticipants.ts`, nouveau ; `lib/email/demandeBudget.ts`) : tous les participants sauf celui qui agit, et seulement ceux qui voient la ligne. L'e-mail ne montre que la ligne concernée, sans le total ; le lien ouvre la ligne. Budget validé ou rejeté : un seul message par personne, avec ses lignes. Nouveaux événements réglables dans Paramètres → Notifications : ligne retirée, montant réduit, modification demandée, nouvelle ligne demandée, nouvelle ligne traitée. En préparation, l'administrateur n'est prévenu que s'il participe à la discussion (ou s'il est concerné par la ligne, ou seul à pouvoir préparer le budget).
- **Rejet** (`rejeter`, `retourEnPreparation` dans `lib/budgetCollectifServeur.ts`, `resoumettre`) : le budget collectif revient en préparation (date limite passée retirée) ; s'il était déjà rejeté, le comptable le rouvre. Budget individuel : les lignes conservées sont mises à jour avec leur discussion et leur auteur ; les commentaires des lignes enlevées vont dans l'historique. Le scan signé devient un simple document. En préparation, une ligne qui a une discussion, un bon, une facture, une dépense ou un dépassement est barrée au lieu d'être effacée.
- **Nouvelle ligne sur demande** : table `BudgetDemandeLigne` (migration `20261201100000_demandes_lignes_budget`, une table ajoutée, aucune colonne modifiée), `lib/budgetDemandeLigneServeur.ts`, routes `demandes-lignes` et `demandes-lignes/[id]/decider`, `BudgetNouvellesLignesCard.tsx`, compteur dans la liste des budgets.
  - Le comptable, l'administrateur ou le valideur du budget accepte ou refuse, **jamais l'auteur de la demande**. Le valideur habituel accorde ensuite le montant (plafonds compris), jamais la personne qui a demandé la ligne, même avec « Tout valider ». Qui peut valider peut accepter et accorder d'un clic.
  - Un budget déjà validé repasse en « Validation partielle » : ses autres lignes restent dépensables, même sans scan d'origine (anciens budgets). Il ne peut plus être rejeté en entier ; la date et l'auteur de sa validation ne changent pas, et il n'est pas annoncé une deuxième fois.
  - **Budget signé** : `lignesASigner` (`lib/budgetSuivi.ts`) — la nouvelle ligne n'est dépensable (budget, proforma, avance, facture, rattachement, CampTrack) qu'avec un scan joint **après** l'accord de son montant.
  - Impossible sur un budget clôturé, rejeté, en préparation (ajout direct), un ancien budget soldé sans suivi, ou un mensuel dont le mois est terminé. Les demandes en attente sont refusées d'office à la clôture, au rejet et au retour en préparation.
  - Verrou sur le budget (`verrouillerBudget`) quand son statut est recalculé : une dépense simultanée ne referme pas un budget qui attend la décision sur une ligne.
- Historique de la fiche : libellés lisibles pour les actions sur les lignes et la préparation. Guide et document d'intégration CampTrack à jour (aucun changement à faire dans CampTrack).

**Erreurs rencontrées & solutions**
- Commande trop longue pour Windows : rien n'a été exécuté, modifications refaites en plusieurs fichiers.
- Un ancien budget validé sans scan aurait été bloqué en repassant en « Validation partielle » : un budget déjà validé n'attend plus le scan d'origine, seule la nouvelle ligne attend le nouveau.

**Vérifications**
- **127/127** avec les vraies routes, un compte fictif par profil, dans trois transactions annulées (47 + 53 + 27, dont une vérification « base intacte » par partie). E-mails interceptés pour contrôler destinataires et contenu : aucun envoyé. La migration n'a été appliquée que dans ces transactions.
- tsc 0, eslint 0, `git diff --check` propre. Construction complète du site réussie (dossier séparé, configuration inchangée).

**À tester / points d'attention**
- **Lancer `pnpm prisma migrate deploy` AVANT d'ouvrir ou de mettre en ligne cette version** : sans la nouvelle table, les budgets et les paiements sur une ligne de budget renvoient une erreur.
- Pas encore fait : contrôle à l'écran, envoi de vrais e-mails, actions vraiment simultanées (le verrou n'a pas été testé avec deux connexions).
- Les lignes créées avant ce changement par un budget soumis à nouveau peuvent ne plus avoir d'auteur : dans un budget collectif, leur département peut tout de même répondre.
- **Choix de l'utilisateur (2026-12-01), laissé tel quel** : un administrateur qui n'est pas le demandeur d'un budget collectif peut accorder une ligne **normale** qu'il a saisie lui-même. Ce n'est interdit que pour les nouvelles lignes demandées.

## 2026-11-30 (suite 2) — Paiement individuel CampTrack : protection contre le double paiement (côté Proforma)

**Demande / Contexte**
Après une coupure réseau, refaire un paiement individuel pouvait le payer deux fois (les lots étaient déjà protégés). Décision confirmée : une campagne dont le seul budget est **rejeté** reste bloquée dans CampTrack (aucun changement).

**Modifications apportées**
- Nouvelle table `PaiementCampTrack` (référence unique, montant, caisse, proforma, ligne, puis écriture de caisse **ou** message de refus). Migration `20261130120000_reference_paiement_camptrack`. Table à part : les lectures du journal de caisse ne dépendent pas de cette migration.
- `lib/depenses/paiementCampTrack.ts` (nouveau) et `app/api/integration/cash-journal/depenses/route.ts` : champ facultatif `referencePaiement`.
  - Verrou en base sur la référence, puis recherche de la référence **avant** tout contrôle. Paiement et référence sont enregistrés dans la même transaction.
  - Déjà payée → `200 deja: true`. Autres montant, caisse, proforma ou ligne → `409 DONNEES_DIFFERENTES`. Dépense de budget annulée depuis → `409 PAIEMENT_ANNULE`.
  - Refus → `enregistre: false`. Le refus est **retenu** : un envoi plus ancien, retardé par le réseau, ne peut plus être payé ensuite (des données invalides ne sont pas retenues, elles restent toujours refusées).
  - Sans `referencePaiement` : comme avant, sans protection.
- `docs/integration/camptrack-paiements-lots.md` (§ 3) et guide mis à jour. CampTrack n'a pas été modifié : instructions à transmettre.

**Erreurs rencontrées & solutions**
- Première version : un refus n'était pas retenu, donc un envoi retardé pouvait être payé après le refus → chaque référence a maintenant une seule issue, définitive.
- Base de test lente (une transaction de test a dépassé 7 minutes) → test coupé en deux parties.

**À tester / points d'attention**
- Vérifié sur la vraie route, transaction annulée, migration appliquée seulement dans cette transaction : partie 1 47/47, partie 2 35/35 (61 vérifications différentes), `tsc` et lint sans erreur. Pas encore testé entre les deux applications. Deux envois simultanés : verrou vérifié sur deux connexions, sans rien écrire.
- **Ordre obligatoire** : `pnpm prisma migrate deploy`, puis Proforma en ligne, puis CampTrack. Un CampTrack mis en ligne avant ne serait pas protégé : l'ancien Proforma ignore la référence.
- La protection ne commence qu'une fois CampTrack modifié ; d'ici là, vérifier le journal de caisse avant de refaire un paiement.

## 2026-11-30 (suite) — Paiement individuel CampTrack : la ligne de budget est prise en compte

**Demande / Contexte**
CampTrack (branche `main`, 2026-11-29) envoie la ligne de budget choisie pour un paiement individuel. Proforma ne la connaissait pas et l'ignorait sans erreur : paiement accepté mais marqué « à rattacher », plafond de la ligne non contrôlé. Les paiements groupés (lots) la géraient déjà.

**Modifications apportées**
- `app/api/integration/cash-journal/depenses/route.ts` : `ligneBudgetId`, `comptableEmail`, `modePaiement` (facultatifs).
  - **Avec une ligne** : `enregistrerDepense` (source CAMPTRACK), avec les contrôles d'un lot (budget ouvert et signé, ligne accordée, plafond, séparation des tâches, solde de caisse). Une seule écriture de caisse, la dépense sur la ligne et celle sur la proforma. `proformaId` et `comptableEmail` sont alors obligatoires, et la ligne doit appartenir à un budget de cette proforma. Un refus n'enregistre rien.
  - **Sans ligne** : enregistrement inchangé. Budget → « à rattacher » ; proforma sans budget → proforma + caisse ; sans proforma → caisse seule.
  - La réponse ajoute `budgetDepenseId` et `aRattacher`. Une donnée invalide renvoie un message en texte (avant : un objet que CampTrack ne pouvait pas afficher).
  - Bénéficiaire affiché sur le budget : le libellé de CampTrack, qui contient le nom du prestataire (il n'est pas envoyé à part).
- `docs/integration/camptrack-paiements-lots.md` (§ En bref et § 3) et guide (« Paiement des prestataires terrain »).
- Aucune migration. CampTrack n'a pas été modifié.

**Erreurs rencontrées & solutions**
- Aucune dans l'application.

**À tester / points d'attention**
- Vérifié (vraie route, données envoyées par CampTrack, transaction annulée) : 29/29, dont 16 refus qui n'enregistrent rien. `tsc` et lint sans erreur. Pas encore testé entre les deux applications.
- **Mettre Proforma en ligne** pour que le choix fait dans CampTrack soit pris en compte. Les paiements déjà faits sur une campagne avec budget, avant cette mise en ligne, sont « à rattacher » : utiliser *Rattacher* sur la fiche du budget, ne pas les payer une seconde fois.
- Proforma dont le seul budget est **rejeté** : `GET /budgets/lignes` renvoie `aBudget: true` sans ligne, donc CampTrack bloque le paiement (non modifié, à décider).
- Paiement individuel : pas de protection contre un double envoi après une coupure réseau (les lots en ont une). Il faudrait une référence unique envoyée par CampTrack et contrôlée par Proforma.

## 2026-11-30 — Bon de commande hors campagne : tous les budgets mensuels et ponctuels validés

**Demande / Contexte**
Pour un bon « Hors campagne », afficher tous les budgets **mensuels et ponctuels validés** (pour l'instant). Ceux liés à une proforma étaient cachés et refusés par le serveur : seuls les budgets sans proforma étaient proposés (ex. DB-2026-0002, ponctuel validé lié à RP-PRO-26/06-0180, absent de la liste). Le circuit « Campagne » ne change pas.

**Modifications apportées**
- `lib/budgetTypes.ts` : `TYPES_BUDGET_BON_HORS_CAMPAGNE` (`MENSUEL`, `PONCTUEL`), utilisée par la liste **et** par le contrôle du serveur. Pour ouvrir un autre type, l'ajouter ici (et adapter les textes « mensuel ou ponctuel »).
- `lib/commandeFournisseurSuivi.ts` :
  - `lignesBudgetPourCommande` : hors campagne, budgets de ces types, validés et non clôturés, liés à une proforma ou non ; chaque ligne renvoie aussi `budgetProforma` (numéro de la proforma du budget) ;
  - `refusRattachementCommande` : même règle. Le type Tiers, accepté jusque-là s'il n'avait pas de proforma, n'est plus proposé ni accepté hors campagne ; les bons déjà validés ne changent pas.
- **Anciens budgets liés à plusieurs proformas** : toujours absents et refusés hors campagne, car l'avance sur le bon ne permet pas de choisir la proforma à imputer (le bon serait validé, mais l'avance refusée). Ils restent utilisables par « Campagne ».
- `components/fournisseurs/RattachementCommandeField.tsx` : numéro de la proforma affiché dans la liste des budgets, et note sous le budget choisi (« les paiements du bon y seront aussi enregistrés en dépense »). Textes mis à jour dans `RattachementCommandeDialog.tsx` ; commentaires dans `CommandeLiasseCard.tsx` et les routes des bons ; type `LigneBudgetCommandeOption` complété.
- Guide (`public/docs/procedure-paiement-plateforme.md`) : point « Hors campagne ».
- Aucune migration. Le paiement n'a pas changé : sur un budget lié à une proforma, la dépense est déjà imputée d'office à cette proforma.

**Erreurs rencontrées & solutions**
- Connexion à la base de test coupée pendant les tests → relancés ; aucune transaction restée ouverte, aucune donnée de test laissée.
- Ancien script `k-bc-ligne` : 12/14. Il teste encore l'ancienne règle du rattachement, remplacée le 2026-11-25 (`refusCoherenceLigneProforma` n'existe plus ; une proforma sans budget ne propose plus de ligne). Le script s'arrête à l'appel de cette fonction : ses contrôles suivants n'ont pas tourné. Sans lien avec ce changement.

**À tester / points d'attention**
- Vérifié (transactions annulées) : règles, liste et avance sur un ponctuel lié à une proforma puis sur un mensuel sans proforma 40/40 ; fenêtre de rattachement 9/9 ; paiement des factures 16/16. `tsc` et lint sans erreur.
- À l'écran (non vérifié) : nouveau bon → « Hors campagne » → DB-2026-0002 (avec sa proforma) et DB-2026-0005 sont proposés ; la note sur la proforma s'affiche pour DB-2026-0002.

## 2026-11-26 — Budget collectif : saisie des lignes en tableau (comme le ponctuel) et documents justificatifs par ligne

**Demande / Contexte**
Sur la fiche d'un budget collectif, chaque département saisissait ses lignes une par une dans une fenêtre, puis les voyait en simple liste : on veut le même tableau que le budget ponctuel (lignes modifiables directement, totaux calculés). On avait aussi perdu la possibilité de joindre des documents annexes pour justifier les prix (refusés pendant la préparation et réservés au créateur).
Décisions : **1a** un bouton « Enregistrer » par département (tout d'un coup) ; **2a** document rattaché à une ligne précise ; **3a** jamais obligatoire.

**Modifications apportées**
- `prisma/schema.prisma` + `prisma/migrations/20261126130000_documents_lignes_budget/migration.sql` : `DemandeBudgetAttachment.ligneId` (→ `DemandeBudgetLigne`, `onDelete: SetNull`, index), `ajouteParEmail`, `ajouteParNom` ; relation `DemandeBudgetLigne.documents`. Ajout seulement : les documents existants restent sur le budget entier.
- `lib/budgetCollectifServeur.ts` : action **`enregistrerLignes`** (1 à 200 opérations ajouter / modifier / supprimer) — chaque opération repasse par les contrôles d'une ligne seule, dans la même transaction : la première refusée annule tout, message préfixé par le nom de la ligne. `supprimerLigne` retire aussi les documents de la ligne (cités dans l'historique). `saLigne` → `estSaLigne` partagé.
- `lib/budgetPortee.ts` : `estSaLigne`, `refusDocumentLigne` (budget collectif, sa ligne, non retirée, saisie ouverte ; ligne à corriger permise après la date limite).
- `app/api/demandes-budget/[id]/preparation/documents/route.ts` (nouveau) : POST (multipart `ligneId`, `kind` DEVIS / FACTURE / AUTRE, `precision` = fournisseur obligatoire pour un devis, `fichiers` ≤ 10) et DELETE `?documentId=` (fichier effacé du disque s'il est dans le dossier du budget). Journal `DOCUMENTS`.
- `app/api/demandes-budget/[id]/route.ts` : en vue partielle, les documents des lignes visibles sont aussi renvoyés.
- `lib/demandeBudgetAttachmentTypes.ts` : `DOCUMENTS_LIGNE_TYPES`.
- `components/budget/LignesDepartementEditables.tsx` (nouveau) : tableau d'un département, même grille adaptative que `DemandeBudgetForm` (jamais de défilement horizontal) ; ses lignes en champs, celles des autres en lecture (boutons Correction / Retirer du comptable) ; nouvelles lignes, suppression à l'enregistrement (« Garder la ligne »), ligne à corriger « Corrigée telle quelle » ; total du département en direct ; « Enregistrer (n) » / « Annuler » ; trombone avec le nombre de documents (désactivé sur une ligne pas encore enregistrée).
- `components/budget/DocumentsLigneDialog.tsx` (nouveau) : liste avec aperçu, envoi (type, fournisseur pour un devis, plusieurs fichiers ≤ 10 Mo) et retrait.
- `components/budget/PreparationBudgetCard.tsx` : la fenêtre « Ajouter / Modifier une ligne » et le bouton d'en-tête disparaissent ; totaux général et par moyen de paiement en direct (montants non enregistrés compris), alerte en quittant la page avec des modifications non enregistrées.
- `components/budget/ChampAutoHauteur.tsx` (nouveau, sorti de `DemandeBudgetForm.tsx`) : zone de texte qui grandit, partagée.
- `app/(main)/budget/demandes/[id]/page.tsx` : carte « Documents » — « Ligne : … · qui l'a joint » sous un document de ligne.
- Guide (`public/docs/procedure-paiement-plateforme.md`, Budget collectif) : saisie en tableau, Enregistrer, trombone.

**Erreurs rencontrées & solutions**
- Le shell a mangé un gabarit de texte avec `${…}` dans un remplacement → corrigé à la main dans la fiche du budget.

**À tester / points d'attention**
- **À lancer par l'utilisateur** : `pnpm prisma migrate deploy` (le client a déjà été régénéré ici).
- Tests sur la base de test, transaction annulée : nouveau scénario 19/19 (migration, enregistrement groupé, refus avec le nom de la ligne, droits des documents, document supprimé avec sa ligne, document gardé si la ligne est supprimée autrement) ; non-régression circuit collectif 29/29, portée 30/30.
- Les fichiers d'une ligne supprimée pendant la préparation restent sur le disque (seule la fiche en base est retirée) ; le retrait d'un document par le trombone, lui, efface le fichier.
- Contrôle à l'écran : saisie de plusieurs lignes puis Enregistrer, erreur sur une ligne (rien n'est enregistré), totaux en direct, trombone (devis avec fournisseur), vue d'un autre département, comptable (Correction / Retirer), ligne à corriger après la date limite.

## 2026-11-26 — Factures prestataires sans défilement horizontal, numéro de proforma entier, catégories Salaires et CNSS

**Demande / Contexte**
1. La liste des factures prestataires défilait sur le côté : il faut tout faire tenir dans la largeur en réduisant les éléments.
2. Dans la liste des proformas, le numéro était coupé (« … »).
3. Budget : ajouter des catégories de dépense, **Salaires** à part, et **Cotisations CNSS** (employés déclarés).

**Modifications apportées**
- `app/(main)/fournisseur/factures/page.tsx` : tableau en colonnes de largeur fixe (`table-fixed`) ; prestataire et référence coupés avec le texte entier au survol ; la colonne « Pièce jointe » disparaît (l'icône de la pièce passe dans les actions) ; « Bon de commande » masqué sous `xl` et « Date » sous `md`, leur contenu passe en petit sous la référence ; bouton « Appliquer le paiement » → « Payer » (info-bulle complète) ; boutons d'action 32 px ; cartes du haut : montants plus petits sous `xl`, coupés au besoin ; en-tête qui passe à la ligne. Défilement horizontal gardé seulement en secours sur téléphone (`max-md:overflow-x-auto`).
- `components/fournisseurs/RetardPaiement.tsx` : option `compact` de `BoutonRetardPaiement` (« 12 j · Payer »), utilisée dans la liste ; la fiche prestataire garde le bouton long.
- `components/AttachmentPreviewButton.tsx` : option `className` (taille du bouton).
- `app/(main)/facture/page.tsx` : colonne « Numéro / date » élargie à 11,5 rem, numéro sans coupure (`whitespace-nowrap`).
- `prisma/schema.prisma` + `lib/budgetTypes.ts` : `SALAIRES` (« Salaires ») et `COTISATION_CNSS` (« Cotisations CNSS (employés déclarés) »), placées après « Prestations ». « Primes, per diem, missions » ne change pas.
- `prisma/migrations/20261126120000_categories_salaires_cnss/migration.sql` : deux `ALTER TYPE … ADD VALUE IF NOT EXISTS` (ajout seulement, aucune ligne existante modifiée).

**Erreurs rencontrées & solutions**
- Cause du débordement : les cellules du tableau de base refusent de passer à la ligne (`whitespace-nowrap`) et les colonnes n'avaient pas de largeur → largeurs fixes et passage à la ligne autorisé pour la date/échéance et le statut.

**À tester / points d'attention**
- **À lancer par l'utilisateur** : `pnpm prisma migrate deploy` puis `pnpm prisma generate` (dev server arrêté), sinon les nouvelles catégories sont refusées à l'enregistrement.
- Test de la migration sur la base de test, dans une transaction annulée : 5/5 (valeurs ajoutées, ordre, 15 catégories, rejouable, base inchangée après annulation).
- Contrôle à l'écran : liste des factures prestataires sur un portable 13 pouces et sur grand écran, facture en retard (bouton rouge compact), facture « hors plateforme » ; numéro de proforma entier.

## 2026-11-26 — Budget collectif : préparation par plusieurs départements, vérification et soumission par le comptable

**Demande / Contexte**
Les budgets (surtout mensuels et de campagne) se remplissent collectivement : plusieurs départements enregistrent leurs lignes et ne voient que les leurs ; des profils précis voient toutes les lignes (droit dans les rôles). Le créateur peut cocher si d'autres interviennent. Précision : pendant la préparation, c'est le **comptable** qui vérifie tous les enregistrements et soumet définitivement à la direction ; c'est lui qui ouvre le budget mensuel, tous les départements concernés par défaut.
Décisions : **1a** on voit les lignes de son département (même saisies par un collègue) ; **2a** départements invités par le responsable ; **3a** le responsable voit toutes les lignes de son budget ; **4a** un seul budget mensuel par mois ; **5a/2a** sur une ligne d'un autre, le comptable demande une correction ou la retire avec un motif, sans la modifier ; **6a** ponctuel et autres types toujours individuels ; **A a** après la date limite, plus d'ajout par les invités (le responsable / comptable peut prolonger) ; **B a** réouverture tant qu'aucune ligne n'est décidée ; **C a** budget individuel soumis dès sa création (inchangé) ; **D a** mensuel toujours collectif ; **1a** seul le comptable ouvre le mensuel.

**Modifications apportées**
- `prisma/schema.prisma` + `prisma/migrations/20261126100000_budget_collectif/migration.sql` (ajouts seulement) : statut `EN_PREPARATION` ; actions d'historique (préparation, ligne ajoutée / modifiée, soumission, réouverture) ; budget : collectif, responsable, date limite de saisie, rappel envoyé, « prêt », soumis le ; table des départements invités ; ligne : qui l'a saisie et quand ; table des départements des comptes. Reprise : budgets existants individuels, responsable = demandeur, lignes saisies par le demandeur ; droit « Voir toutes les lignes » aux rôles qui valident / paient / petites dépenses, « Préparer et soumettre » aux comptables.
- `lib/permissions.ts` : droits **« Voir toutes les lignes de tous les départements »** (`budget.toutesLignes`) et **« Préparer et soumettre les budgets collectifs »** (`budget.preparer`), avec repli avant la grille.
- `lib/budgetAuth.ts` : les droits budget du compte portent ces deux droits, l'administration des comptes et les départements du compte.
- `lib/budgetPortee.ts` (nouveau, partagé) : qui voit tout un budget, quelles lignes, accès à la fiche, filtre de la liste, date limite, droit de saisir pour un département.
- `lib/budgetCollectifServeur.ts` (nouveau) : ouverture (mensuel : comptable, un par mois, tous les départements actifs par défaut ; campagne : proforma et départements choisis) ; actions de préparation (ajouter / modifier / supprimer ses lignes, inviter / retirer un département, date limite, transfert du responsable, « prêt », correction et retrait par le comptable, soumission — refusée s'il reste une ligne à corriger —, réouverture) ; rappel la veille de la date limite.
- Routes : `app/api/demandes-budget/collectif/route.ts` (mensuel du mois, ouverture), `app/api/demandes-budget/[id]/preparation/route.ts` (actions et notifications) ; liste et fiche filtrées selon la visibilité (`app/api/demandes-budget/route.ts`, `[id]/route.ts` : lignes, total, dépenses, dépassements, commentaires, pièces, historique ; informations de préparation pour l'écran) ; correction et commentaires d'une ligne ouverts à son département (`[id]/lignes/[ligneId]`, `[id]/commentaires`) ; recherche (`app/api/recherche`) : même visibilité, sans le total pour une vue partielle ; `app/api/users` : départements des comptes.
- Notifications (`lib/notifications/evenements.ts`, `lib/email/demandeBudget.ts`) : invitation, rappel de la date limite, correction / retrait, prêt à soumettre (chaque email ne montre que les lignes du destinataire) ; soumission : notification « budget soumis » habituelle. Tâche du matin « rappels-saisie-budgets » (`lib/taches/planificateur.ts`).
- Écrans : `components/budget/OuvertureBudgetCollectif.tsx` (nouveau ; dans `components/DemandeBudgetForm.tsx` pour un mensuel ou une campagne cochée « Budget collectif ») ; `components/budget/PreparationBudgetCard.tsx` (nouveau, fiche du budget : départements, lignes et totaux, ajout / modification / suppression de ses lignes, correction / retrait, invitations, date limite, responsable, « prêt », soumission, réouverture ; remplace le tableau des lignes pendant la préparation) ; statut « En préparation » (`components/DemandeBudgetStatusBadge.tsx`, liste des budgets : carte « En préparation ou à valider », mention « Collectif · vos départements ») ; `components/parametres/DepartementsUtilisateur.tsx` (nouveau) dans Paramètres → Utilisateurs.
- Guide : nouvelle section « Budget collectif (plusieurs départements) ».

**Erreurs rencontrées & solutions**
- Le nouveau statut ne peut pas servir dans la transaction qui le crée (règle de la base) : le circuit complet a été testé après l'application de la mise à jour par l'utilisateur.
- Défaut trouvé par le test du circuit : une ligne renvoyée en correction ne pouvait pas être corrigée après la date limite (le premier contrôle de la modification ignorait l'exception) → corrigé dans `lib/budgetCollectifServeur.ts`.

**Vérifications (2026-11-26)**
- Règles de visibilité et de saisie : **30 / 30** (comptable, membres, collègue du même département, budget individuel d'un autre, responsable et transfert, droit « préparer » seul, saisie pour son département / un autre / non invité, date limite passée, ligne à corriger après la date, saisie fermée après soumission, filtre de la liste, droits de la grille et repli).
- **Circuit complet** sur la base de test (mise à jour appliquée, essai dans une transaction annulée) : **29 / 29** — un membre n'ouvre pas le mensuel ; ouverture en préparation par le comptable ; un seul mensuel par mois ; chacun saisit pour son département seulement ; total recalculé ; auteur enregistré ; visibilité ; le comptable et un autre département ne modifient pas la ligne ; correction demandée ; soumission refusée tant qu'une ligne est à corriger ; date limite passée (ajout refusé, correction acceptée) ; seul le comptable soumet ; département avec lignes non retirable ; soumission (statut, total) ; plus de saisie ensuite ; réouverture tant que rien n'est décidé, refusée après ; campagne : invitation par le responsable, pas par un membre, « prêt », le responsable ne soumet pas, transfert, l'ancien responsable n'agit plus ; rappel la veille ; base intacte.
- Non-régression sur la base à jour : paiements centralisés **31 / 31**, paiement des factures sans budget **16 / 16**.
- Mise à jour de la base jouée puis annulée sur la base de test (avant son application) : **9 / 9** (18 instructions ; 8 budgets repris avec leur responsable ; aucun collectif ; auteur et date de chaque ligne ; droits donnés aux bons rôles ; tables créées ; base intacte).
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Construction de l'application (dossier séparé `.next-verif`) : compilation réussie (6,4 min), vérification des types, **47 / 47 pages générées** ; la toute dernière étape (« Collecting build traces ») n'a pas fini dans la limite de 15 minutes — même blocage que la veille au soir, sans message d'erreur (lenteur du poste, pas du code). `tsconfig.json` inchangé.

**À tester / points d'attention**
- Mises à jour de la base appliquées sur la base de test (utilisateur) ; à faire aussi en ligne : `pnpm prisma migrate deploy` (jamais de `reset`), puis redémarrer.
- Paramètres → Utilisateurs : rattacher chaque compte à son ou ses départements (sans cela, personne ne peut saisir dans un budget collectif).
- Paramètres → Rôles : vérifier « Voir toutes les lignes » et « Préparer et soumettre » sur chaque rôle.
- À l'écran : le comptable ouvre le mensuel ; deux comptes de départements différents saisissent chacun leurs lignes (chacun ne voit que les siennes) ; correction, retrait, soumission, puis validation par la direction.
- Limite : « Reconduire au mois suivant » n'est plus proposé pour un budget collectif (le comptable ouvre le nouveau mois, les départements ressaisissent).

## 2026-11-25 (suite 10) — Paiement des factures de prestataires : le budget suit le rattachement, caisse seule sans budget

**Demande / Contexte**
Au paiement d'une facture de prestataire, ne plus demander de choisir un budget (ne plus afficher l'option) : la ligne vient du bon de commande, ou de la facture elle-même. Avec budget : changement de statut de la facture, retrait sur le budget et, si le budget a une proforma, sortie aussi sur la proforma. Sans rien de rattaché côté budget (pas de ligne, ou bon sans ligne) : seulement la sortie sur la caisse choisie et le statut. À l'enregistrement d'une facture, la ligne de budget (facultative pour l'instant) n'est demandée qu'aux prestataires internes et externes ; pour un fournisseur, le budget passe par le bon de commande.
Décisions : **1a** bon d'une campagne sans budget → caisse + dépense sur la proforma + facture et bon payés ; **2a** caisse seule : moyen, date et preuve obligatoires ; **3a** contrôles du bon gardés (validé, scan signé, liasse pour le solde) ; **4a** ancienne facture de fournisseur sans bon → caisse seule.

**Modifications apportées**
- `prisma/schema.prisma` + `prisma/migrations/20261125130000_paiement_caisse_facture/migration.sql` (ajouts seulement) : `FactureFournisseur.paiementCaisseId` (écriture de caisse qui a payé la facture sans dépense de budget).
- `lib/depenses/enregistrerDepense.ts` : option `sansBudget` — sans ligne ni proforma, sortie de caisse seule ; facture sans bon contrôlée par `controlerPaiementFactureSansBudget` (nouveau, `lib/commandeFournisseurSuivi.ts` : en attente, sans ligne, réglée en une fois) puis « payée » avec son écriture ; solde d'un bon sans ligne : facture « payée » avec son écriture. Sans cette option, rien ne change pour les autres appels (ligne toujours exigée).
- `app/api/factures-fournisseurs/[id]/payer/route.ts` : mode déterminé par le rattachement — `BUDGET` (ligne du bon ou de la facture), `PROFORMA` (bon d'une campagne sans budget ; un bon sans ligne dont la campagne a un budget est bloqué : « rattachez-le à une ligne »), `CAISSE` (rien) ; plus de choix de ligne (`ligneRequise` / `lignesPossibles` retirés) ; sans budget : preuves rangées dans `public/Upload/PaiementsFactures/<facture>/` et jointes à l'écriture de caisse, passage « payée » noté dans l'historique de la facture.
- `components/fournisseurs/PayerFactureDialog.tsx` : plus de liste « ligne de budget » ; encadré « Ce paiement va : sortir … de la caisse ; le retirer de la ligne … ; l'enregistrer sur la proforma … ; passer la facture payée ».
- `components/fournisseurs/CommandeLiasseCard.tsx` : « Payer » la facture d'un bon validé aussi sans ligne de budget (l'avance reste sur la ligne) ; textes « Financé par » ajustés.
- `lib/factureStatutServeur.ts` : une facture payée par la caisse (avec son écriture) ne change plus de statut à la main.
- `components/FactureFournisseurModal.tsx` : prestataire interne / externe → « Aucune (paiement par la caisse seule) » et explication ; fournisseur → bon de commande obligatoire (inchangé).
- Guide : « Payer un prestataire » (tableau des trois cas, statut à la main).

**Erreurs rencontrées & solutions**
- Jeu d'essai incomplet (champ obligatoire d'une pièce du bon) : corrigé dans le test.
- Ancien test du service de dépense écrit avant la règle des caisses visibles (2026-11-24) : échec attendu ; le test à jour des paiements centralisés (copie jouant la nouvelle mise à jour de la base) passe.

**Vérifications (2026-11-25)**
- Test sur la base de test (mise à jour jouée puis annulée) : **16 / 16** — facture interne sans ligne : montant partiel refusé, payée, liée à son écriture, caisse débitée, ni dépense de budget ni de proforma, statut protégé ; ancienne facture de fournisseur sans bon payée ; bon sans ligne ni proforma : scan signé toujours exigé, facture et bon payés, imputation enregistrée ; bon de campagne sans budget : dépense sur la proforma, facture et bon payés ; sans l'option, la ligne reste exigée ; facture rattachée à une ligne refusée en caisse seule ; base intacte.
- Non-régression des paiements avec budget (paiements centralisés) : **31 / 31**.
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Construction complète de l'application (dossier séparé `.next-verif`) : réussie, 46 / 46 pages ; `tsconfig.json` inchangé. Une première construction lancée le soir est restée bloquée (aucune sortie après une nuit) : arrêtée puis relancée avec une limite de 15 minutes.

**À tester / points d'attention**
- Appliquer les mises à jour de la base : `pnpm prisma migrate deploy` (applique aussi la page Budget, entrée « suite 9 » ; jamais de `reset`), puis redémarrer — **sans elle, les pages des factures de prestataires affichent une erreur**.
- À l'écran : payer une facture d'un bon avec budget (encadré : caisse, ligne, proforma), une facture de prestataire interne sans ligne (encadré : caisse seule), une facture d'un bon de campagne sans budget ; vérifier la caisse, le budget, la proforma et l'historique de la facture.

## 2026-11-25 (suite 9) — Page « Budget » dans les droits des rôles

**Demande / Contexte**
La section Budget était ouverte à tout utilisateur connecté (hors des cases par page). Elle doit désormais faire partie des droits : une page « Budget » à cocher par rôle.

**Modifications apportées**
- `lib/permissions.ts` : page `budget` (« Budget (demandes et suivi) »), adresses `/budget/*`, adresse d'accueil `/budget/demandes` ; le module Budget de la grille est rattaché à cette page (le PDF d'un budget suit la page ; les cases valider / payer / petites dépenses restent valables depuis la proforma et les prestataires) ; sans aucune page, l'accueil mène à « Accès refusé » (Budget n'est plus un repli).
- `prisma/migrations/20261125120000_page_budget/migration.sql` (ajouts seulement) : tous les rôles existants reçoivent la page Budget (personne ne perd l'accès) ; un nouveau rôle ne l'a pas.
- `components/app-sidebar.tsx` : rubrique Budget affichée seulement avec la page (lue dans les droits à jour de la base).
- `app/api/demandes-budget/route.ts` (création) et `[id]/resoumettre/route.ts` : page Budget exigée.
- `app/api/me/droits/route.ts` : si les pages du compte de connexion sont en retard sur la base (page ajoutée par la mise à jour), elles sont resynchronisées — sinon le contrôle des pages bloquerait `/budget` aux comptes existants.
- Contrôle des pages (`middleware.ts`, inchangé) : `/budget` est maintenant protégé comme les autres sections (réglage `ENABLE_PAGE_PERMISSIONS=true`).
- Guide : « Rôles et droits », point « Page Budget ».

**Erreurs rencontrées & solutions**
- Une ligne de commentaire du fichier de mise à jour coupée à l'écriture (apostrophes) : fichier réécrit.

**Vérifications (2026-11-25)**
- Test (mise à jour de la base jouée puis annulée) : **17 / 17** — page dans la liste, adresses `/budget/...` (et pas `/budgetx`), accueil (Budget seul, Proforma d'abord, aucune page → accès refusé), module rattaché, PDF refusé sans la page et accordé avec, valider / payer valables sans la page, droit retiré quand la page est décochée, les 3 rôles existants reçoivent la page sans toucher aux autres, mise à jour rejouable sans doublon ; base intacte.
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Construction complète de l'application (dossier séparé `.next-verif`) : réussie, 46 / 46 pages ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- Appliquer la mise à jour de la base : `pnpm prisma migrate deploy` (jamais de `reset`), puis redémarrer.
- Paramètres → Rôles : la carte Budget a maintenant « Accès à la page » ; la décocher pour un rôle de test → rubrique Budget absente du menu, `/budget/demandes` → « Accès refusé », création d'une demande refusée.
- Comptes existants : leurs pages se resynchronisent à l'ouverture de l'application ; si le menu Budget n'apparaît pas tout de suite, recharger la page (ou se reconnecter).

## 2026-11-25 (suite 8) — Fiche du bon : « Rattacher à un budget » avec la question campagne / hors campagne

**Demande / Contexte**
Pour les bons existants rattachés ni à un budget ni à une proforma : un bouton « Rattacher à un budget ». La fenêtre demande toujours « campagne ou hors campagne » : campagne → même circuit que le formulaire (proforma, puis ligne de son budget) ; hors campagne → choisir un budget validé disponible (sauf campagne), puis sa ligne. Plus de rattachement direct à une ligne pour un brouillon.

**Modifications apportées**
- `components/fournisseurs/RattachementCommandeDialog.tsx` (nouveau) : fenêtre qui reprend `RattachementCommandeField` (campagne / hors campagne, proforma, budget, ligne), proformas associables chargées à l'ouverture ; enregistre proforma + ligne ; « rattaché et validé » si la ligne est accordée.
- `components/fournisseurs/CommandeLiasseCard.tsx` : brouillon sans paiement → bouton **« Rattacher à un budget »** (lié à rien, mis en avant) ou **« Changer le rattachement »** ; texte « Rattaché à rien : rattachez ce bon… ». Bon déjà validé ou livré sans paiement : « Changer de ligne » inchangé (bons existants non repris).
- `app/api/fournisseurs/commandes/[commandeId]/route.ts` (PATCH) : accepte `proformaId` (ou null = hors campagne) en plus de la ligne ; changement de proforma seulement pour un brouillon sans paiement, proforma validée / payée / soldée ; la règle `refusRattachementCommande` s'applique au rattachement visé (proforma + ligne) ; ligne accordée → validé d'office ; le mode de validation à la main suit le rattachement visé.
- `app/(main)/fournisseur/commandes/page.tsx` : pastille **« À rattacher »** sur les brouillons liés à rien.
- Guide : section « Le bon de commande », points 1 et 4.

**Erreurs rencontrées & solutions**
- Aucune.

**Vérifications (2026-11-25)**
- Test sur la base de test, dans une transaction annulée : **9 / 9** — ancien brouillon lié à rien « à rattacher », rattachement campagne sans budget (proforma enregistrée, validation directe), correction en hors campagne (proforma retirée, ligne posée, validé d'office), refus proforma sans budget + ligne ; base intacte.
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Construction complète de l'application (dossier séparé `.next-verif`) : réussie, 46 / 46 pages ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- À l'écran : liste des bons → BCF-2026-0004 « À rattacher » → fiche → « Rattacher à un budget » → « Hors campagne » → budget → ligne → le bon passe « Validée » ; autre essai en « Campagne » ; « Changer le rattachement » sur un brouillon déjà rattaché.

## 2026-11-25 (suite 7) — Bon de commande : rattachement obligatoire (campagne ou hors campagne)

**Demande / Contexte**
Mieux guider le formulaire du bon de commande. D'abord « campagne ou non ». Campagne : proforma obligatoire ; si cette proforma a un budget, la ligne de ce budget est obligatoire (ligne accordée → bon validé d'office) ; si elle n'a pas de budget, validation directe par la direction. Hors campagne : un budget validé existant qui n'est pas un budget de campagne et n'est lié à aucune proforma (mensuel, ponctuel…), puis sa ligne. **Plus aucun bon lié à rien.** Erreur de rattachement : corrigeable tant que le bon est en brouillon.
Décisions : **1a** budget de la proforma pas encore validé → le bon ne peut pas être émis ; **2a** campagne sans budget → la direction valide depuis la fiche, sans attendre le scan (exigé avant tout paiement) ; **3a** un brouillon lié à rien doit d'abord être rattaché (la validation directe d'un bon lié à rien, entrée « suite 6 », est retirée) ; **4a** on ne touche pas aux bons existants.

**Modifications apportées**
- `lib/commandeFournisseurSuivi.ts` :
  - `refusRattachementCommande` (nouveau, règle unique) : rien → refus ; campagne avec budget → ligne accordée de ce budget obligatoire, budget pas ouvert → refus (1a) ; campagne sans budget → aucune ligne ; hors campagne → ligne accordée d'un budget validé, ni « Campagne », ni lié à une proforma.
  - `modeValidationCommande` (nouveau) : validation à la main d'un brouillon — `DIRECTE` (campagne sans budget), `A_RATTACHER` (lié à rien), `SIGNATURE` (anciens cas : scan signé exigé).
  - `lignesBudgetPourCommande` : proforma sans budget → aucune ligne ; hors campagne → budgets non « Campagne » sans proforma ; renvoie le mois d'un budget mensuel.
  - `refusCoherenceLigneProforma` (ligne facultative) supprimée, remplacée par la nouvelle règle.
- `lib/commandeFournisseurLiasse.ts` : `commandeSansLiaison` (suite 6) supprimée.
- `app/api/fournisseurs/commandes/route.ts` (création), `[commandeId]/route.ts` (modification d'un brouillon, changement de ligne, statut) : nouvelle règle partout ; « Validée » à la main selon `modeValidationCommande` (lié à rien : « associez-le d'abord… ») ; le GET renvoie `modeValidation`.
- `components/fournisseurs/RattachementCommandeField.tsx` (nouveau) : choix « Campagne / Hors campagne », proforma, budget puis ligne, messages (budget pas validé, validation directe, dépassement du reste) ; signale ce qui manque — l'enregistrement est bloqué tant que le rattachement n'est pas complet. Utilisé par les trois formulaires : `components/CommandeFournisseurModal.tsx`, `components/fournisseurs/NewCommandeForm.tsx`, `components/fournisseurs/EditCommandeFournisseurModal.tsx` (un ancien brouillon lié à rien demande de choisir).
- `components/fournisseurs/CommandeStatutControl.tsx` (prop `modeValidation` : « Validée (rattacher d'abord le bon) »), fiche du bon (`app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx`), `components/fournisseurs/CommandeLiasseCard.tsx` (campagne sans budget : « l'avance et le solde se paient depuis la proforma », pas de bouton de rattachement à une ligne).
- Guide : section « Le bon de commande », points 1 et 4.

**Erreurs rencontrées & solutions**
- Jeu d'essai mal construit (un budget ponctuel lié à la même proforma que le budget « pas validé ») : 2 vérifications fausses, corrigées dans le test ; le code était juste.

**Vérifications (2026-11-25)**
- Test sur la base de test, dans une transaction annulée : **27 / 27** — lié à rien refusé ; campagne avec budget (ligne obligatoire, ligne du budget acceptée, ligne en attente ou d'un autre budget refusée, validation d'office, dépassement refusé) ; 1a (budget pas validé → impossible) ; 2a (sans ligne accepté, avec ligne refusé, mode DIRECTE) ; hors campagne (mensuel accepté ; budget de campagne, budget lié à une proforma, ligne en attente refusés) ; modes A_RATTACHER / SIGNATURE ; lignes proposées dans chaque cas ; base intacte.
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Construction complète de l'application (dossier séparé `.next-verif`) : réussie, 46 / 46 pages ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- À l'écran : créer un bon « Campagne » avec une proforma qui a un budget validé (ligne obligatoire → validé), avec une proforma dont le budget n'est pas validé (bloqué), avec une proforma sans budget (brouillon → la direction le valide sur la fiche) ; un bon « Hors campagne » (budget, puis ligne → validé) ; enregistrer sans choix → refusé.
- Anciens bons (4a) : BCF-2026-0004 et BCF-2026-0006 (liés à rien) restent en brouillon ; les rattacher par *Modifier* pour les valider.
- Les anciens tests en base qui créaient des bons sans rattachement ne correspondent plus à la règle (normal).

## 2026-11-25 (suite 6) — Bon de commande lié à rien : validation directe par la direction

**Demande / Contexte**
Rappel du circuit : un bon de commande est associé à une proforma (seules les lignes du budget de cette proforma sont proposées) ou, sinon, à une ligne d'un budget validé sans proforma ; rattaché à une ligne accordée, il est validé d'office (déjà en place). Problème : un bon lié **à rien** (ni proforma, ni ligne de budget) ne pouvait être validé qu'une fois le scan signé joint (« Validée (joindre le BC signé) » grisé sur la fiche). Il faut que l'administrateur puisse le valider directement depuis la fiche du bon.

**Modifications apportées**
- `lib/commandeFournisseurLiasse.ts` : `commandeSansLiaison` (ni ligne de budget, ni proforma, ni ancien rattachement d'un budget entier).
- `app/api/fournisseurs/commandes/[commandeId]/route.ts` (PATCH statut) : un bon lié à rien passe « Validée » sans scan signé, toujours réservé au droit « Valider les budgets mensuels » (direction) ; rappel « scan à joindre » envoyé s'il manque. Bon lié (proforma sans ligne, ligne non accordée…) : règle inchangée (scan exigé). Le GET renvoie l'ancien rattachement d'un budget (`demandesBudget`, identifiants seulement).
- `components/fournisseurs/CommandeStatutControl.tsx` (prop `sansLiaison`) et `app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx` : « Validée » n'est plus grisé pour un bon lié à rien.
- `components/fournisseurs/LigneBudgetCommandeField.tsx` : choix « Aucune (validation directe par la direction) ».
- Guide : section « Le bon de commande », point 4.
- **Inchangé** : aucun paiement (avance ou solde) tant que le scan signé n'est pas joint.

**Erreurs rencontrées & solutions**
- Coupure réseau vers la base de test pendant le contrôle en lecture.

**Vérifications (2026-11-25)**
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Test de la règle : **6 / 6** (lié à rien, ligne de budget, proforma, ancien budget rattaché). Sur la base de test (lecture seule) : 4 bons en brouillon, dont **2 liés à rien** (BCF-2026-0004, BCF-2026-0006, sans scan signé) désormais validables directement.

**À tester / points d'attention**
- À l'écran, avec un rôle de direction : bon sans proforma ni ligne → fiche → statut « Validée » ; bon lié à une proforma sans ligne → « Validée (joindre le BC signé) » toujours grisé ; essayer une avance sur le bon validé sans scan → refusée.
- Constat (non modifié) : un bon rattaché à une ligne **pas encore accordée** reste en brouillon quand le budget est validé ensuite (la DG le valide alors une fois le scan joint). Une validation automatique à la validation du budget peut être ajoutée.

## 2026-11-25 (suite 5) — Rapport « Dépenses par département »

**Demande / Contexte**
Suite des départements (2026-11-24) : savoir chaque mois quel département dépense le plus. Question 4 tranchée par l'utilisateur : une dépense compte dans le **mois où l'argent est réellement sorti** (4a), pas dans le mois du budget.

**Modifications apportées**
- `lib/depensesDepartement.ts` (nouveau, partagé, sans base) : règles et calculs — mois (`moisCle`, `decalerMois`, `listeMois`), `classementMois` (rang, part, mois précédent et évolution, prévu, enveloppe, hors budget), `evolutionParMois`, `repartitionCategories`, `seriesGraphique` (7 couleurs fixes attribuées par ordre alphabétique, le reste dans « Autres départements »).
- `lib/depensesDepartementServeur.ts` (nouveau) : `chargerRapportDepensesDepartement(db, from, to)` — dépenses non annulées à leur date, département de la ligne (anciennes lignes : celui du budget, en majuscules ; sinon « Sans département ») ; budgets payés avant le suivi des dépenses : accordé compté à la date de paiement ; prévu = accordé + dépassements approuvés des budgets du mois (même règle que le suivi budgétaire) ; sorties de caisse hors budget (ni dépense de budget, ni annulation, ni transfert entre caisses, ni apport) ; mois précédant la période chargé pour la comparaison. `periodeRapport` : 6 derniers mois par défaut, ordre rétabli, 24 mois au plus.
- `app/api/rapports/depenses-departement/route.ts` (nouveau) : GET, réservé aux rôles du circuit budget (comme le suivi budgétaire).
- `app/(main)/dashboard/rapports/depenses-departement/page.tsx` (nouveau) : période et mois du classement ; 4 chiffres (dépensé du mois et évolution, département qui dépense le plus, nombre de départements et de dépenses, sorties hors budget) ; classement (lien vers la fiche du département, part, mois précédent, prévu, enveloppe et « dépassée ») ; graphique empilé mois par mois + tableau ; répartition par catégorie (tous ou un département) ; export Excel (droit « Exporter les rapports ») : classement, par mois, par catégorie, détail des dépenses. Sans défilement horizontal de la page (colonnes masquées sur petit écran).
- `components/rapports/VariationMontant.tsx` (nouveau) : flèche + pourcentage par rapport au mois précédent (« nouveau » sans comparaison).
- `components/dashboard/DepensesDepartementCard.tsx` (nouveau) + `app/(main)/dashboard/page.tsx` : résumé dans l'onglet « Ce mois » du tableau de bord (5 premiers départements, total et évolution), masqué pour les rôles hors circuit budget.
- `app/(main)/dashboard/rapports/page.tsx` : carte « Dépenses par département ».
- Guide `public/docs/procedure-paiement-plateforme.md` : rapport décrit dans « Départements ».

**Erreurs rencontrées & solutions**
- Coupures réseau vers la base de test pendant les essais : test relancé une fois la connexion revenue.
- Une attente erronée dans le test (6 dépenses au lieu de 5) corrigée dans le test ; le rapport était juste.

**Vérifications (2026-11-25)**
- Test sur la base de test, dans une transaction annulée (données de janvier à mars 2019 créées pour l'essai) : **33 / 33** — mois et comparaisons, période par défaut / inversée / limitée, couleurs stables, dépense annulée exclue, dépense comptée au mois de sortie de l'argent (budget de janvier payé en février → février), ancienne ligne sans département, ancien budget payé, classement et parts, prévu avec dépassement (ligne en attente exclue), enveloppe, hors budget (transfert exclu), évolution −67 %, « nouveau », catégories, mois de comparaison chargé mais non affiché ; base intacte.
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Construction complète de l'application (dossier séparé `.next-verif`) : réussie, 46 / 46 pages ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- À l'écran : *Dashboard → Rapports → Dépenses par département* (changer de période et de mois, export Excel), résumé du tableau de bord (onglet « Ce mois »), rôle hors circuit budget : rapport fermé et résumé absent.
- Sur la base de test, une seule dépense de budget existe (novembre 2026) : le rapport sera peu rempli tant que les dépenses ne passent pas par les lignes de budget.

## 2026-11-25 (suite 4) — Liste des proformas : toute la ligne ouvre la proforma

**Demande / Contexte**
Pouvoir cliquer n'importe où sur une ligne pour ouvrir la proforma, avec un changement de couleur au survol ; garder la copie du numéro et le lien vers le client.

**Modifications apportées**
- `app/(main)/facture/page.tsx` :
  - clic sur la ligne → la proforma s'ouvre (avec la barre de progression et l'écran d'attente) ; Ctrl / Cmd + clic ou clic molette → nouvel onglet ; rien si l'utilisateur vient de sélectionner du texte ; clavier : Tab jusqu'à la ligne puis Entrée ;
  - survol : la ligne passe en bleu clair (rouge plus soutenu pour une ligne en alerte), le curseur devient une main, le numéro prend la couleur principale ;
  - le numéro copie toujours au clic (sans ouvrir), le nom du client mène toujours à sa fiche (seul le nom est cliquable, le reste de la case ouvre la proforma), le menu « … » et ses fenêtres n'ouvrent pas la ligne.

**Erreurs rencontrées & solutions**
- Aucune.

**Vérifications (2026-11-25)**
- Vérification des types et du style : aucune erreur, aucun avertissement.

**À tester / points d'attention**
- À l'écran : survol (couleur), clic sur la ligne, clic sur le numéro (copie seulement), clic sur le client (fiche client), menu « … » (pas d'ouverture parasite), Ctrl + clic (nouvel onglet).

## 2026-11-25 (suite 3) — Facture normalisée d'une proforma déjà soldée : sans délai ni relance

**Demande / Contexte**
Quand la proforma est déjà soldée, joindre la facture normalisée ne doit demander que l'essentiel (la date d'émission), sans date d'envoi au client ni délai de relance : il n'y a plus rien à réclamer.

**Modifications apportées**
- `lib/proformaPieces.ts` : règle partagée `proformaSoldee` (statut « Soldée », ou plus rien à encaisser après une recette), aussi utilisée par `etatPiecesProforma`.
- `lib/documentProformaServeur.ts` : `validerChampsDocument(..., { soldee })` — proforma soldée : date d'émission obligatoire (pas dans le futur), précision, numéro et montant gardés, date d'envoi et délai à vide ; `chargerProforma` (numéro, statut, reste à payer, présence d'une recette) ; le texte de l'historique ne dit plus « pas encore envoyée » ni « relance à … j » pour une facture sans délai.
- `app/api/factures/[id]/documents/route.ts` (ajout) et `[documentId]/route.ts` (modification) : le serveur détermine lui-même si la proforma est soldée ; en modification, la date d'envoi et le délai déjà enregistrés restent tels quels.
- `components/proforma/PiecesProformaCard.tsx` : proforma soldée → la fenêtre n'affiche que précision, n° de facture, montant et « Émise le », avec le message « Proforma déjà soldée : il suffit de joindre la facture et sa date d'émission. Pas de délai ni de relance. » ; dans la liste des pièces, plus de mention d'envoi ni de relance.

**Erreurs rencontrées & solutions**
- Aucune.

**Vérifications (2026-11-25)**
- Test des règles (lecture seule sur la base de test) : **17 / 17** — soldée selon le statut ou le reste à payer, date d'envoi et délai ignorés, date d'émission toujours obligatoire et jamais dans le futur, proforma non soldée inchangée (délai par défaut 30, délai 0 refusé), texte de l'historique, aucune alerte, reconnaissance sur de vraies proformas.
- Vérification des types et du style : aucune erreur, aucun avertissement.

**À tester / points d'attention**
- À l'écran : sur une proforma soldée, « Ajouter une pièce » → Facture normalisée : seuls précision, numéro, montant et date d'émission. Sur une proforma en cours de paiement : date d'envoi et délai toujours demandés.

## 2026-11-25 (suite 2) — Écran d'attente à l'ouverture d'une proforma

**Demande / Contexte**
Au clic sur une proforma, rien ne bougeait pendant le chargement : on avait l'impression que le site était bloqué. Il faut un effet visuel de chargement.

**Modifications apportées**
- `components/proforma/ProformaFicheSkeleton.tsx` (nouveau) : silhouette grisée animée de la fiche (barre du haut, contenu, encadrés de droite) avec une roue qui tourne et « Ouverture de la proforma… ».
- `app/(main)/facture/[id]/loading.tsx` (nouveau) : cet écran s'affiche **immédiatement** au clic (ligne de la liste, menu « … » Ouvrir ou Modifier, lien depuis une autre page), pendant l'ouverture de la page.
- `app/(main)/facture/[id]/page.tsx` : le même écran remplace « Chargement de la mission… » pendant la lecture des données, pour un passage sans saut.

**Erreurs rencontrées & solutions**
- Aucune.

**Vérifications (2026-11-25)**
- Vérification des types et du style : aucune erreur, aucun avertissement.
- Construction complète de l'application (dossier séparé `.next-verif`) : réussie, 45 / 45 pages ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- À l'écran : cliquer sur une proforma de la liste → la silhouette grisée doit apparaître tout de suite, puis la fiche.

## 2026-11-25 (suite) — Liste des proformas : menu « … » (ouvrir, valider, modifier) et plus de défilement horizontal

**Demande / Contexte**
Rendre l'ouverture d'une proforma plus simple : à la place de l'œil, un menu « … » avec « Ouvrir la proforma », « Valider la proforma » (seulement pour qui a le droit de valider) et « Modifier » (ouvre directement la fiche en mode modification). Et plus aucun défilement horizontal de la page, surtout depuis la mention « facture normalisée manquante » qui élargissait le tableau. La mise à jour de la base des pièces et de l'historique est appliquée (utilisateur).

**Modifications apportées**
- `components/proforma/ActionsProformaMenu.tsx` (nouveau) : menu « … » d'une ligne. « Ouvrir la proforma » ; « Valider la proforma » si le rôle a le droit « Valider » et la proforma est en brouillon ou envoyée (fenêtre de confirmation, puis `PATCH /api/factures/[id]` `{ statut: "Valider" }` : mêmes contrôles côté serveur, date de validation, notification et historique comme depuis la fiche) ; « Modifier » ouvre `/facture/<id>?modifier=1`, grisé avec la raison si la proforma ne se modifie plus (`raisonNonModifiable` : droit manquant, paiement en cours, bon de commande ou facture normalisée joint — mêmes règles que le bouton de la fiche).
- `app/(main)/facture/[id]/page.tsx` : `?modifier=1` ouvre la fiche directement en mode modification (si modifiable ; sinon message), puis l'adresse est nettoyée.
- `app/(main)/facture/page.tsx` : tableau à largeurs fixes (`table-fixed`), sans défilement horizontal : numéro et date réunis dans une colonne, client et objet tronqués (texte complet au survol), gestionnaire affiché sous l'objet sur les écrans étroits (colonne à partir des grands écrans), total TTC masqué sur les écrans moyens, mention d'alerte raccourcie (« Facture manquante », « À réclamer », « Échéance proche ») et renvoyée à la ligne, colonne « … » à la place de « Voir » ; une proforma validée depuis le menu est mise à jour dans la liste sans rechargement.
- `components/FactureTableSkeleton.tsx` : lignes d'attente alignées sur les nouvelles colonnes, largeurs relatives.
- `app/(main)/layout.tsx` : la zone de contenu peut rétrécir à côté du menu (`min-w-0`) et n'a plus `w-full`, qui s'ajoutait à la marge gauche et faisait déborder **toutes** les pages horizontalement.

**Erreurs rencontrées & solutions**
- Aucune.

**Vérifications (2026-11-25)**
- Vérification des types et lint sur tout le projet : aucune erreur, aucun avertissement.
- Construction complète de l'application (`next build`, dans `.next-verif`) : **réussie**, 45 pages ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- À l'écran : menu « … » d'une ligne (ouvrir, valider avec un rôle qui a le droit, modifier → fiche en mode modification) ; « Valider » absent pour un rôle sans le droit ; plus de barre de défilement horizontale sur la liste, en grand écran comme en écran étroit, et sur les autres pages (cadre commun corrigé).

## 2026-11-25 — Pièces de la proforma en une seule table, relances des factures clients, historique de la proforma

**Demande / Contexte**
Toute recette passe par une proforma ou par le journal de caisse (déjà le cas). Sur la proforma : la recette peut être encaissée avant l'émission de la facture normalisée (il faut alors demander de la joindre), et la facture normalisée envoyée au client doit avoir un délai de relance (date d'émission, date d'envoi au client, délai ; calcul à partir de la date d'envoi). Unifier les deux tables de fichiers de la proforma (bon de commande, facture normalisée) en une seule, avec une sorte de pièce, sans changer le rangement des fichiers ; reprise automatique au premier lancement ; suppression des anciennes tables plus tard. Ajouter l'attestation de bonne fin d'exécution et un indicateur « dossier complet ». Alertes rouges comme pour les retards des prestataires. Et désormais un **historique de la proforma** avec toutes les actions la concernant.
Décisions : **1a** dates et délai sur chaque facture normalisée (acompte, solde…) ; **2a** dossier complet = facture normalisée + attestation de bonne fin + soldée ; **3a** pas d'archivage automatique ; **4a** ajouter un fichier ne change plus le statut ; **5a** alertes rouges pour toutes les proformas ouvertes, sans notification en masse ; **6b** notification aux comptables et à la direction ; **7** délai par défaut 30 jours ; **8a** anciennes tables supprimées par une mise à jour suivante.
Constat avant : 6 bons de commande et 11 factures normalisées (une seule pièce par sorte) ; ajouter une facture normalisée passait la proforma en « Payée » et un bon de commande en « Validée » (en conflit avec les encaissements).

**Modifications apportées**
- `prisma/schema.prisma` + `prisma/migrations/20261125100000_pieces_historique_proforma/migration.sql` (ajouts seulement) : type `TypeDocumentProforma` (BON_COMMANDE, FACTURE_NORMALISEE, ATTESTATION_BONNE_FIN, AUTRE) ; table `DocumentProforma` (sorte, adresse, nom du fichier, précision, et pour une facture : numéro, montant, date d'émission, date d'envoi au client, délai de relance, relance notifiée, auteur) ; table `InvoiceHistorique` (action, détail, données, auteur, date) ; `EntrepriseConfig.delaiRelanceFactureClient` (30). Reprise : les 6 + 11 pièces copiées (adresse publique `/Upload/…` ; factures : dates = date d'ajout, délai 30 j, relance marquée faite) ; historique reconstitué (création, validation, encaissements, dépenses et annulations, pièces — marqué « reprise »). `BonCommande` et `FactureNormaliser` conservées, plus utilisées.
- `lib/proformaPieces.ts` (partagé) : sortes, libellés, dossiers de rangement, `etatPiecesProforma` (facture manquante, relances, à réclamer, proche, envoi non renseigné, dossier complet et ce qui manque), `echeanceRelance`.
- `lib/proformaHistorique.ts` (partagé : actions, libellés, couleurs, statuts) et `lib/proformaHistoriqueServeur.ts` (`journaliserProforma`, `auteurDepuisUtilisateur`).
- `lib/uploadDocumentProforma.ts` : rangement inchangé `public/Upload/Bon|Facture|Attestation|Autre/<numéro>/`, sans écraser un fichier du même nom. `lib/documentProformaServeur.ts` : contrôle des champs (date d'émission et délai obligatoires pour une facture, envoi après émission, rien dans le futur, délai 1–365) et texte de l'historique.
- Routes : `app/api/factures/[id]/documents` (GET, POST) et `[documentId]` (PATCH dates/délai — relance recalculée, DELETE — fichier conservé), `app/api/factures/[id]/historique` (GET). L'ancienne `app/api/factures/[id]/upload` (qui changeait le statut) est supprimée.
- Historique écrit partout : création (`app/api/factures`), modification du contenu et statut (`app/api/factures/[id]`), encaissement et statut posé par l'encaissement (`paiements`), toute dépense sur la proforma (`lib/paiements.ts` : proforma, budget, bon de commande, CampTrack), annulation de dépense, rattachement au budget, justificatif ajouté (`upload-proof`), e-mail envoyé, budget lié (création et re-soumission), pièces, relance notifiée.
- `lib/relanceProformaServeur.ts` (`relancesEchues`, `notifierRelancesProforma`) + tâche « relances-clients » (8 h, jours ouvrés, `lib/taches/planificateur.ts`) + événement `PROFORMA_RELANCE_PAIEMENT` (Comptables et direction).
- Écrans : `components/proforma/PiecesProformaCard.tsx` (alertes, « Dossier complet » ou ce qui manque, liste des pièces, ajout / modification des dates / retrait) et `components/proforma/HistoriqueProformaCard.tsx` sur la fiche proforma (remplacent les deux anciens encadrés ; après un encaissement sans facture normalisée, la fenêtre d'ajout s'ouvre) ; liste des proformas : lignes rouges, mentions « À réclamer » / « Facture normalisée manquante » / « Échéance proche », filtres (lien `?alerte=reclamer` des notifications) ; Paramètres → Rôles : délai de relance par défaut. `app/api/factures` renvoie les pièces et la présence d'une recette ; `app/api/budget-config` : `delaiRelanceFactureClient`.
- Guide `public/docs/procedure-paiement-plateforme.md` : « Pièces de la proforma, relances clients et historique ».

**Erreurs rencontrées & solutions**
- Coupure réseau pendant un test : une session de test est restée ouverte sur le serveur (« idle in transaction ») et bloquait des tables ; fermée par l'utilisateur (`pg_terminate_backend`), aucune donnée enregistrée. Précisé par l'utilisateur : la base locale est une base de **test**, pas la production (le commentaire du planificateur est faux). Test relancé avec un délai d'instruction allongé : réussi.
- Types de la construction précédente (`.next-verif/types`) citant l'adresse supprimée → dossier vidé, régénéré par la construction.
- Anciens tests écrits avant des mises à jour depuis appliquées (moyens de paiement, statut des factures) : quelques vérifications « base avant mise à jour » ne s'appliquent plus (normal). Test des paiements centralisés : nouvelle mise à jour jouée dans sa transaction → 31 / 31.

**Vérifications (2026-11-25)**
- Tests sur la vraie base, mise à jour jouée puis annulée : **43 / 43** — règles des alertes (validée sans facture, recette avant facture, pas d'alerte sur brouillon / annulée / archivée, à réclamer dès l'échéance, orange la veille, rien si soldée, sans date d'envoi, acompte + solde avec chacun sa relance, dossier complet), saisie d'une facture, rangement des fichiers dans les mêmes dossiers qu'avant (essai dans un dossier temporaire), reprise des 17 pièces (fichiers tous retrouvés sur le disque), anciennes tables et statuts inchangés, historique reconstitué (création, validations, encaissements, dépenses, pièces), aucune notification en masse, nouvelle facture échue trouvée une seule fois, plus rien si soldée, dépense notée dans l'historique ; base contrôlée intacte.
- Sur la base de test : **88** proformas « facture normalisée manquante », **8** « paiement à réclamer », 0 dossier complet.
- Non-régression : paiements centralisés **31 / 31**, statut des factures de prestataires 30 / 31, moyens de paiement 44 / 47, détail et délai des lignes **23 / 23** (les seuls écarts viennent de mises à jour déjà appliquées sur la base de test).
- Vérification des types et lint sur tout le projet : aucune erreur, aucun avertissement. Construction complète (`next build`, dans `.next-verif`) : **réussie**, avec les nouvelles adresses des pièces et de l'historique ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- Appliquer la mise à jour de la base (`pnpm prisma migrate deploy` ; jamais de `reset`), puis redémarrer.
- À l'écran : joindre une facture normalisée (dates, délai), vérifier l'échéance, l'alerte rouge, les filtres de la liste et l'historique ; encaisser une recette sans facture : la fenêtre d'ajout doit s'ouvrir.
- Plus tard (8a) : une mise à jour supprimera `BonCommande` et `FactureNormaliser`, après vérification en ligne.

## 2026-11-24 (suite 8) — Factures de prestataires : « payée » hors plateforme ouverte par un droit, statut libre pour l'administrateur, historique

**Demande / Contexte**
Faciliter le paiement des prestataires. Jusqu'ici, seul l'administrateur (case « Valider au niveau direction ») pouvait marquer payée, à la main, une facture liée à rien ; et une facture « payée » ou « annulée » était verrouillée pour tout le monde. L'utilisateur veut un droit pour ouvrir ce pouvoir à d'autres rôles, et que l'administrateur puisse changer le statut librement (payée → annulée, annulée → payée).
Décisions : **1a** le nouveau droit est donné au départ aux rôles qui avaient déjà ce pouvoir (ensuite cochable pour d'autres rôles) ; **2a** une facture liée à un bon de commande ou à une ligne de budget reste payée uniquement par « Appliquer le paiement » ; **3b modifié** : pour « payée » à la main, **moyen de paiement + date + preuve obligatoires** (au lieu d'un motif) ; **4a** une facture réglée par une dépense de budget ne change pas de statut à la main (annuler d'abord la dépense) ; **5a** statut libre réservé à l'administrateur (rôle qui gère les utilisateurs), avec une case dans la grille.
État constaté : base locale avec 136 factures en attente liées à rien, 47 payées, 7 annulées, 1 en attente liée à un bon. La mise à jour « moyens de paiement » est appliquée en local (Espèces lié à Caisse Comptable).

**Modifications apportées**
- `prisma/schema.prisma` + `prisma/migrations/20261124140000_statut_factures_prestataires/migration.sql` (ajouts seulement) : sur `FactureFournisseur`, `paiementManuelDate`, `paiementManuelMode` (code d'un `MoyenPaiement`), `paiementManuelPreuve`, `paiementManuelReference`, `paiementManuelParEmail` ; nouveau modèle `FactureFournisseurStatutHistorique` (ancien / nouveau statut, moyen, date, preuve, référence, motif, auteur) ; droits `fournisseurs.facturePayeeHorsPlateforme` (rôles avec `canValidateBudgetMensuel` et la page Prestataires) et `fournisseurs.factureStatutLibre` (rôles avec `canManageUsers` et la page Prestataires) — en local : Admin seulement.
- `lib/permissions.ts` : les 2 droits (groupe « Factures prestataires ») et leur repli tant que la mise à jour n'est pas appliquée.
- `lib/factureStatut.ts` (partagé) : droits de chaque passage (`droitsTransitionFacture`), `transitionsFacture` (menu de l'écran), `factureLieeAuBudget`, libellés.
- `lib/factureStatutServeur.ts` : `controlerStatutFacture` (droits ; refus si une dépense active règle la facture ; « payée » interdit si liée à un bon ou une ligne ; moyen existant et actif, date non future, preuve obligatoire et de type autorisé ; réactivation d'une facture de bon : une seule facture active au montant du bon) et `appliquerStatutFacture` (statut, infos du paiement hors plateforme remplies ou effacées, retard réévalué si retour en attente, ligne d'historique).
- Route `app/api/factures-fournisseurs/[id]/statut` : GET (historique), POST (FormData avec preuve). `app/api/factures-fournisseurs/[id]/route.ts` : l'ancienne règle (`refusChangementStatut`, case direction) est remplacée ; le changement rapide JSON passe par les mêmes contrôles et le même historique ; l'édition complète ne change plus le statut.
- `components/fournisseurs/FactureStatutControl.tsx` : étiquette du statut (avec « hors plateforme · moyen »), menu des changements permis (choix grisés avec la raison), fenêtre « Marquer la facture payée » (moyen, date, référence, preuve), fenêtre de confirmation avec motif facultatif pour les autres changements, fenêtre « Historique ». Utilisé dans `app/(main)/fournisseur/factures/page.tsx` et `app/(main)/fournisseur/[id]/page.tsx` (anciens sélecteurs retirés). `components/FactureFournisseurModal.tsx` : statut non modifiable en modification (message).
- Guide `public/docs/procedure-paiement-plateforme.md` : « Facture réglée hors plateforme, et changer le statut d'une facture ».

**Erreurs rencontrées & solutions**
- Base de données injoignable un moment (coupure réseau) → contrôles relancés au retour.
- Ancien test des paiements centralisés : 2 échecs sans défaut de l'application — sa caisse de test était masquée et liée à aucun moyen (refusée depuis les règles des moyens de paiement), et la base n'avait pas encore la nouvelle mise à jour. Copie adaptée (caisse visible liée à Virement et Espèces, mise à jour jouée dans la transaction) : 31 / 31.
- Ancien test des départements : 1 vérification supposait « Abonnements » non appliquée ; elle l'est désormais (normal).

**Vérifications (2026-11-24)**
- Tests sur la vraie base, mise à jour jouée puis annulée : **31 / 31** (droits de chaque passage, menu de l'écran, repli sans grille, droits donnés au seul Admin, aucune facture modifiée par la mise à jour ; refus : comptable sans droit, sans moyen, sans preuve, date future, moyen inconnu, fichier interdit ; payée hors plateforme sans dépense ni écriture de caisse ; direction bloquée sur une facture payée, admin : payée → annulée → payée → en attente ; historique complet et ordonné ; facture liée à une ligne refusée même pour l'admin ; facture réglée par une dépense protégée ; bon de commande avec déjà une facture : réactivation refusée) ; base contrôlée intacte.
- Non-régression : paiements centralisés **31 / 31** (copie adaptée), détail et délai des lignes **23 / 23**, départements 24 / 25 (le seul écart vient de « Abonnements » désormais appliquée).
- Vérification des types et lint sur tout le projet : aucune erreur, aucun avertissement.
- Construction complète de l'application (`next build`, dans `.next-verif`) : **réussie** — 45 pages, nouvelle adresse du statut des factures comprise ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- Appliquer la mise à jour de la base (`pnpm prisma migrate deploy`, en local puis en ligne ; jamais de `reset`), puis redémarrer.
- Paramètres → Rôles : cocher « Marquer une facture payée sans paiement » pour les rôles voulus (ex. Comptable).
- À l'écran : marquer payée une facture en attente (moyen, date, preuve), vérifier l'étiquette « hors plateforme » et l'historique ; en admin, passer une facture payée en annulée puis la remettre payée.
- Les 47 factures déjà « payées » avant ce changement n'ont pas d'informations de paiement (ni moyen ni preuve) : elles s'affichent payées, sans la mention « hors plateforme ».

## 2026-11-24 (suite 7) — Moyens de paiement : liste gérée, caisses liées à chaque moyen

**Demande / Contexte**
Comme pour les départements, gérer les moyens de paiement dans une table plutôt qu'une liste figée, et relier chaque moyen à une ou plusieurs caisses (ex. : virement avec les caisses de plusieurs banques). À chaque paiement, on choisit le moyen et seules les caisses visibles liées à ce moyen sont proposées : proforma (encaissement et dépense), élaboration du budget (moyen de chaque ligne), dépense sur une ligne, facture de prestataire, avance sur un bon de commande. À la mise en place, les moyens existants sont créés sans caisse liée.
Décisions de l'utilisateur : **1b** un moyen sans caisse liée ne permet aucun paiement ; **2a** les caisses masquées ne sont proposées nulle part (avant : seulement masquées sur la proforma) ; **3a** la règle « Espèces → Caisse Comptable » imposée sur la proforma est remplacée par les liens ; **4a** CampTrack n'est pas soumis à la règle des caisses ; **5a** seulement les 6 moyens d'origine au départ.

**Modifications apportées**
- `prisma/schema.prisma` : modèles `MoyenPaiement` (code unique et stable, nom unique, description, ordre, actif) et `MoyenPaiementCaisse` (lien moyen ↔ caisse) ; le type figé `ModePaiementDemande` est supprimé : `DemandeBudget.modePaiement`, `DemandeBudgetLigne.modePaiement` et `BudgetDepense.modePaiement` deviennent du texte relié au `code` du moyen (clé étrangère, `ON UPDATE CASCADE`, suppression interdite).
- `prisma/migrations/20261124130000_moyens_paiement/migration.sql` (écrite à la main : Prisma proposait de supprimer puis recréer les colonnes, avec perte des données) : tables, 6 moyens d'origine (codes ESPECES, MOBILE_MONEY, CHEQUE, VIREMENT, CARTE, AUTRE, sans caisse), colonnes converties sur place (`ALTER COLUMN … TYPE TEXT USING …::text`), clés étrangères, méthode des opérations de proforma convertie en codes (« Espèces » → ESPECES, « MobileMoney » → MOBILE_MONEY, « Virement », « Chèque », « Autre »), droits `finance.moyenCreer`, `finance.moyenModifier`, `finance.moyenActiver` donnés aux rôles qui ont la page Finance.
- `lib/moyensPaiement.ts` (partagé) : `libelleMoyen`, `caissesProposees` (liées ET visibles), `moyensProposes` (actifs + celui déjà choisi), `codeMoyenDepuisNom`, `moyenPaiementSchema`, `codeMoyenSchema`, `CODE_ESPECES`.
- `lib/moyensPaiementServeur.ts` : `erreurMoyenEtCaisse` (moyen actif, caisse visible et liée ; aucun lien = refus), `erreurMoyensPaiement` (budgets et lignes : existants et actifs, sauf déjà présents), `codeMoyenLibre`, `erreurCaisses`, `reponseDoublonMoyen`.
- `lib/useMoyensPaiement.ts` : chargement partagé par les écrans (30 s de cache, vidé après une modification), noms et caisses proposées.
- Routes : `app/api/moyens-paiement` (GET pour tout compte connecté, caisses liées renvoyées seulement à ceux qui encaissent ou paient ; POST) et `[id]` (PUT nom/description/ordre/caisses, PATCH actif, DELETE → 405).
- `lib/depenses/enregistrerDepense.ts` : contrôle moyen + caisse pour toute dépense saisie sur la plateforme (budget, facture de prestataire, avance, dépense sur proforma), pas pour CampTrack. `app/api/factures/[id]/paiements/route.ts` : même contrôle pour l'encaissement ; plus de caisse n° 1 imposée pour les espèces ; la méthode est le code du moyen.
- Codes de moyen validés en texte (au lieu du type figé) : `lib/budgetSchema.ts`, routes budget (création, re-soumission, correction de ligne, dépenses, rattachement), `factures-fournisseurs/[id]/payer`, `commandes/[commandeId]/avance`, CampTrack (`lots-paiement`, `depenses-groupees` : mêmes codes qu'avant, toujours acceptés ; `enregistrerLotPaiement` vérifie seulement que le code existe).
- `app/api/cash-registers` : renvoie aussi `view` (caisse visible ou masquée).
- Écrans : nouvelle page **Finance → Moyens de paiement** (`app/(main)/journal-caisse/moyens-paiement/page.tsx`, `components/moyensPaiement/MoyenPaiementDialog.tsx` : cases à cocher des caisses, caisses masquées signalées, alerte « aucune caisse liée ») ; entrée dans le menu ; `BudgetDepenseDialog`, `PayerFactureDialog` et fiche proforma : le moyen d'abord, puis seulement les caisses liées et visibles (une seule → choisie d'office ; aucune → message) ; formulaire de budget, correction de ligne, rattachement : liste gérée ; fiche budget, PDF, rapport de suivi budgétaire, état du soir : noms de la liste gérée. La fiche proforma ne charge plus tout le journal de caisse pour obtenir la liste des caisses.
- `lib/budgetTypes.ts` : `totauxParModePaiement` accepte la liste gérée (noms et ordre) ; les 6 libellés d'origine restent en repli.
- `lib/permissions.ts` : 3 droits (groupe « Moyens de paiement », page Finance).
- Guide `public/docs/procedure-paiement-plateforme.md` : section « Moyens de paiement ».

**Erreurs rencontrées & solutions**
- La version de zod du projet (v4) refuse `required_error` → remplacé par `{ error: … }`.
- L'ancien test des départements échouait sur la base locale : il enregistre un budget alors que la base n'a pas encore la mise à jour des moyens (colonne encore du type figé). En jouant cette mise à jour dans sa transaction : plus d'échec lié aux moyens. Deux de ses vérifications supposaient INFORMATIQUE sans responsable ; un vrai responsable y a été rattaché depuis → test adapté aux données réelles (ce n'était pas un défaut de l'application).

**Vérifications (2026-11-24)**
- Tests sur la vraie base, mise à jour jouée puis annulée : **47 / 47** (6 moyens créés dans l'ordre et sans caisse, moyens des budgets, lignes et dépenses conservés à l'identique, méthodes des proformas converties, droits donnés aux 2 rôles ayant Finance, code inconnu refusé par la base, code et nom en double, règle moyen + caisse : sans lien, non liée, masquée, désactivé, inconnu ; vraie dépense acceptée avec un nouveau moyen « Wave » et refusée dans les autres cas ; CampTrack non soumis à la règle mais code inconnu refusé) ; base contrôlée intacte après coup.
- Non-régression : départements **25 / 25** (avec la mise à jour des moyens jouée dans la transaction), détail et délai des lignes et PDF **23 / 23**.
- Vérification des types et lint sur tout le projet : aucune erreur, aucun avertissement.
- Construction complète de l'application (`next build`, dans `.next-verif` pour ne pas gêner le serveur de développement) : **réussie** — compilation en 2,5 min, 45 pages générées, dont la nouvelle page Moyens de paiement ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- ⚠️ **La mise à jour de la base est obligatoire avant d'utiliser cette version** (`pnpm prisma migrate deploy`, en local puis en ligne, avec « Abonnements » si elle n'est pas encore passée ; jamais de `reset`) : sans elle, l'enregistrement d'un budget ou d'une dépense échoue.
- ⚠️ **Choix 1b : juste après la mise à jour, aucun moyen n'a de caisse** → aucun paiement possible tant que les caisses ne sont pas liées dans Finance → Moyens de paiement (ex. : Espèces → Caisse Comptable ; Virement et Chèque → BIIC BANQUE, BIIC BANQUE 2026 ; Mobile Money → caisse MoMo à rendre visible si besoin). CampTrack continue de fonctionner.
- Contrôle à l'écran : lier une caisse, faire un encaissement sur une proforma, une dépense sur une ligne de budget et un paiement de facture de prestataire ; vérifier que seules les caisses liées apparaissent.
- Une nouvelle ligne de budget prend « Virement bancaire » par défaut : si ce moyen est désactivé un jour, il faudra choisir un autre moyen sur chaque ligne (le serveur l'indique).

## 2026-11-24 (suite 6) — Catégorie de ligne de budget « Abonnements »

**Demande / Contexte**
Ajouter une catégorie pour les abonnements (outils d'IA, logiciels, outils en ligne…) aux lignes de budget.

**Modifications apportées**
- `prisma/schema.prisma` : valeur `ABONNEMENT` dans `CategorieDepense` (après `COMMUNICATION`).
- `prisma/migrations/20261124120000_categorie_abonnement/migration.sql` : `ALTER TYPE "CategorieDepense" ADD VALUE IF NOT EXISTS 'ABONNEMENT' AFTER 'COMMUNICATION'` (ajout seulement).
- `lib/budgetTypes.ts` : libellé « Abonnements (IA, logiciels, outils en ligne…) », placé après « Téléphone & internet » — proposé automatiquement dans le formulaire, la correction d'une ligne, les rapports et le PDF.

**Erreurs rencontrées & solutions**
- Premier essai du test en base impossible (serveur de base de données injoignable, coupure réseau) → relancé dès le retour de la connexion : réussi.
- Le script de test du détail et du délai (écrit avant les départements) n'avait pas de département sur ses lignes d'exemple → 2 faux échecs ; données du test complétées, plus aucun échec. Ce n'était pas un défaut de l'application.

**Vérifications complètes (2026-11-24)**
- Base locale : les mises à jour droits par action, détail et délai, départements sont **appliquées sans erreur** (8 départements, 15 lignes sur 15 rattachées, 12 droits = 4 × 3 rôles). Seule « Abonnements » reste à appliquer.
- Tests sur la vraie base, dans une transaction annulée : **25 / 25** (départements, total par département, département désactivé, rattachement et responsable unique, filtre, requêtes de la fiche, ordre des types, Tiers indisponible, catégorie Abonnements placée après Téléphone & internet) ; base contrôlée intacte après coup.
- Tests du détail et du délai des lignes et du PDF : **23 / 23**.
- Vérification des types et lint sur **tout le projet** : aucune erreur, aucun avertissement. Fins de ligne cohérentes.
- Construction complète de l'application (`next build`, dans `.next-verif` pour ne pas gêner le serveur de développement) : **réussie** — compilation en 3 min, 44 pages générées, dont les nouvelles pages Départements ; `tsconfig.json` inchangé.

**À tester / points d'attention**
- Appliquer la mise à jour de la base (`pnpm prisma migrate deploy`), avec les trois précédentes ; puis choisir « Abonnements » sur une ligne de budget.
- Le détail de la ligne peut préciser l'outil (ex. : ChatGPT, Canva, Adobe, hébergement…).

## 2026-11-24 (suite 5) — Types de budget : ordre Mensuel, Campagne, Ponctuel ; Tiers indisponible

**Demande / Contexte**
Réorganiser les cartes de type de budget : Mensuel, puis Campagne, puis Ponctuel ; le type Tiers est rendu indisponible (grisé) pour le moment.

**Modifications apportées**
- `lib/budgetTypes.ts` : ordre `TYPE_BUDGET_VALUES` = Mensuel, Campagne, Ponctuel, Tiers (cartes du formulaire, mini-cartes de la liste des budgets, filtre du rapport) ; `TYPES_BUDGET_INDISPONIBLES` (Tiers) et `typeBudgetDisponible()`.
- `components/DemandeBudgetForm.tsx` : carte Tiers grisée, non cliquable, mention « Bientôt » / « Indisponible pour le moment » ; type proposé par défaut : **Mensuel** (première carte) ; un budget Tiers déjà enregistré qu'on modifie garde son type ; une reconduction d'un budget Tiers doit choisir un autre type (message).
- `app/api/demandes-budget/route.ts` : création d'un budget Tiers refusée (« indisponibles pour le moment ») ; `[id]/resoumettre/route.ts` : refus seulement si le budget n'était pas déjà Tiers.
- Les budgets Tiers existants restent visibles, filtrables et consultables.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Formulaire : ordre des cartes, carte Tiers grisée, Mensuel sélectionné d'office. Pour rouvrir Tiers plus tard : retirer 'TIERS' de `TYPES_BUDGET_INDISPONIBLES`.

## 2026-11-24 (suite 4) — Budget mensuel : plus de receveur

**Demande / Contexte**
Chaque ligne de budget porte maintenant son département : pour un budget mensuel (et de campagne), le receveur « Pour le compte de RESEAUPUB » n'est plus utile. Le budget de campagne n'en avait déjà plus (nom de la campagne + proforma).

**Modifications apportées**
- `components/DemandeBudgetForm.tsx` : pour un budget **mensuel**, le champ receveur est masqué et n'est plus demandé (`sansReceveur`) ; rien n'est envoyé. Le budget **ponctuel** garde son receveur, le budget **tiers** son bénéficiaire.
- `app/api/demandes-budget/route.ts` et `[id]/resoumettre/route.ts` : un budget mensuel est enregistré sans « Pour le compte de » (vidé aussi à la re-soumission d'un ancien budget).
- `app/(main)/budget/demandes/[id]/page.tsx` : la ligne « Pour le compte de » n'apparaît plus sur un budget mensuel qui n'en a pas.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Créer un budget mensuel : plus de champ receveur, enregistrement accepté. Le receveur des **dépenses** reste facultatif pour les budgets mensuels et de campagne (inchangé).

## 2026-11-24 (suite 3) — Départements : table gérée, département par ligne de budget, prestataires rattachés avec poste et historique

**Demande / Contexte**
Le département se choisissait une fois pour tout le budget, dans une liste figée (avec « Autre » en texte libre : doublons du type « Informatique » / « informatique  » / « COMMERCIAL »). Objectif : savoir chaque mois quel département dépense le plus. Décisions de l'utilisateur : un département **par ligne** ; plus de département sur le budget entier (1b) ; règle « un seul budget mensuel par département et par mois » supprimée (2b) ; nouveaux départements créés seulement depuis leur page (3b) ; noms en MAJUSCULES ; le **responsable** est un prestataire rattaché au département avec un **poste** (responsable, équipe, stagiaire pro, stagiaire académique, prestataire ponctuel) ; les **fournisseurs** ne sont jamais rattachés, seulement des prestataires internes et (certains) externes ; changements suivis dans un historique ; **total par département** affiché sur le budget.

**Modifications apportées**
- Base (`prisma/schema.prisma`, migration `20261124110000_departements`, ajouts seulement) :
  - `Departement` : nom (unique, majuscules), code court (unique), description, e-mail, téléphone, code analytique, couleur, montant mensuel indicatif, actif, auteur ;
  - `DemandeBudgetLigne.departementId` (+ index) ; `Fournisseur.departementId` et `posteDepartement` ;
  - `FournisseurDepartementHistorique` : ancien/nouveau département, ancien/nouveau poste, date d'effet, motif, auteur ;
  - reprise : les 7 départements de l'ancienne liste (avec code et description), plus ceux saisis à la main dans les anciens budgets (« Autre » exclu, espaces et casse normalisés) ; chaque ligne existante reçoit le département de son budget ; les rôles ayant la page Prestataires reçoivent les 4 nouveaux droits.
- `lib/departements.ts` : `normaliserNomDepartement` (majuscules), postes (`POSTES_DEPARTEMENT`), `peutAvoirDepartement` (jamais un « Fournisseur »), `totauxParDepartement`. `lib/departementSchema.ts` (validation), `lib/departementsServeur.ts` (`erreurDepartementsLignes` : département existant et actif, sauf s'il était déjà sur le budget ; `nomPrestataire` ; 409 sur doublon).
- `lib/permissions.ts` : `fournisseurs.departementCreer`, `fournisseurs.departementModifier`, `fournisseurs.departementActiver`, `fournisseurs.affecterDepartement`.
- API :
  - `/api/departements` (GET pour tout compte connecté — le formulaire de budget en a besoin ; POST) et `/api/departements/[id]` (GET fiche : prestataires, historique, dépenses des 6 derniers mois par date de dépense, lignes accordées des budgets ouverts ; PUT ; PATCH actif ; DELETE → 405) ;
  - `POST /api/fournisseurs/[id]/departement` : rattacher / changer de poste / retirer, avec historique ; refus pour un « Fournisseur », poste obligatoire, **un seul responsable actif** par département, département désactivé refusé ;
  - prestataires : département renvoyé par la liste et la fiche ; un prestataire passé en type « Fournisseur » est retiré de son département (ligne d'historique).
- Budget :
  - `lib/budgetSchema.ts` : `departementId` obligatoire sur chaque ligne ; plus de département obligatoire pour un mensuel ;
  - création et re-soumission : contrôle des départements ; règle « un mensuel par service et par mois » retirée (`budgetMensuelExistant` n'est plus appelée) ;
  - correction d'une ligne et reconduction : département modifiable / repris (s'il est encore actif) ;
  - liste : filtre `departement` = budgets ayant une ligne dans ce département ; colonne = départements des lignes ;
  - fiche : badge du département sur chaque ligne, dans la fenêtre Détail, en-tête « Département(s) », bloc **Total par département** (demandé, accordé, consommé) ; PDF : département sous la désignation + « Total par département » ;
  - rapport de suivi budgétaire, recherche et choix de ligne dans la fenêtre facture prestataire : département de la **ligne** (anciennes lignes sans département : celui du budget, sinon « Sans département »).
- `components/DemandeBudgetForm.tsx` : champ Département du budget et liste figée supprimés ; colonne **Département *** sur chaque ligne (départements actifs, plus ceux déjà présents en modification) ; une nouvelle ligne reprend le département de la précédente ; totaux par département sous le total ; la rangée du haut ne contient plus que le nom de la campagne (ou le receveur) et la proforma.
- Écrans prestataires :
  - **Prestataires → Départements** (`app/(main)/fournisseur/departements`) : liste (responsable, nombre de prestataires et de lignes, montant indicatif, interrupteur actif), création / modification (`components/departements/DepartementDialog.tsx`, nom affiché en majuscules) ;
  - **fiche département** (`…/departements/[id]`) : responsable et contact, dépensé du mois (comparé au montant indicatif), reste à dépenser, barres des 6 derniers mois, prestataires par poste, « Rattacher un prestataire », lignes en cours, historique des mouvements ;
  - **fiche prestataire** : carte Département (poste, bouton « Changer de département ou de poste », historique) — `components/fournisseurs/PrestataireDepartementCard.tsx`, `components/departements/RattachementDepartementDialog.tsx` ;
  - liste des prestataires : département et poste sous le type, recherche par département ; menu latéral : « Départements ».
- `public/docs/procedure-paiement-plateforme.md` : section « Départements ».

**Erreurs rencontrées & solutions**
- `prisma format` avait réécrit le schéma en LF et réaligné d'autres modèles → remis en CRLF (réalignements conservés, sans effet).
- Fonctions annexes exportées depuis un fichier de route (refusé par Next.js) → déplacées dans `lib/departementsServeur.ts`.
- Test en base : la migration précédente (détail et délai) n'est pas appliquée en local → les deux migrations sont jouées dans la transaction de test.

**À tester / points d'attention**
- **Mises à jour de la base à appliquer** (local et en ligne), dans l'ordre, par `pnpm prisma migrate deploy` : droits par action, détail et délai des lignes, départements. Sans elles, les pages de budget et de prestataires sont en erreur.
- Vérifié : `tsc` et lint sans erreur ; migration jouée sur la base locale dans une transaction annulée (8 départements, « Informatique » et « informatique  » fusionnés, 15 lignes sur 15 rattachées, 4 droits pour les 3 rôles) ; 19 tests (schémas, majuscules, total par département, département désactivé, rattachement, filtre, requêtes de la fiche), base intacte.
- À l'écran : compléter les départements créés automatiquement (ex. COMMERCIAL) ; rattacher les prestataires internes avec leur poste ; créer un budget avec des lignes de départements différents (total par département, PDF) ; essayer deux responsables dans un même département (refus attendu).
- Pas encore fait : rapport « Dépenses par département » mois par mois (classement, comparaison) — prochaine étape ; l'e-mail de soumission n'affiche plus de département pour les nouveaux budgets.

## 2026-11-24 (suite 2) — Budget de campagne : « Nom de la campagne (client) », proforma à côté

**Demande / Contexte**
Dans le formulaire de budget, la proforma doit se trouver à côté du champ « Client / campagne ». Ce champ devient « Nom de la campagne » ; le bénéficiaire est enregistré au format « Nom de la campagne (Nom du client) ».

**Modifications apportées**
- `components/DemandeBudgetForm.tsx` :
  - budget **Campagne** : champ **« Nom de la campagne * »** (au lieu de « Client / campagne ») ; le client est celui de la **proforma choisie** ; « Pour le compte de » est enregistré comme `Nom de la campagne (Nom du client)` (`nomAvecClient`), avec un aperçu « Enregistré comme : … » sous le champ ; sans parenthèses si le nom saisi est déjà celui du client (anciens budgets) ;
  - choisir la proforma alors que le nom est vide propose l'**objet de la proforma** comme nom de campagne ;
  - la **proforma** n'est plus en bas du formulaire : elle est sur la même rangée que le département et le nom de la campagne (3 colonnes sur grand écran, 2 puis 1 en dessous) ; même chose pour un budget **Tiers** (proforma facultative, format `CAMPAGNE/CLIENT (…)` inchangé) ;
  - modification d'un budget : le nom de campagne est relu dans le nouveau format, et toujours dans l'ancien (`CAMPAGNE/CLIENT (Nom - RP-PRO-…)`) ;
  - liste Département en pleine largeur.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Créer un budget de campagne : choisir la proforma (le nom se préremplit avec son objet), corriger le nom, vérifier « Pour le compte de : Nom (Client) » sur la fiche et le PDF.
- Les budgets déjà enregistrés gardent leur ancien libellé tant qu'ils ne sont pas re-soumis.

## 2026-11-24 (suite) — Formulaire de budget plus large, sans défilement horizontal

**Demande / Contexte**
Le formulaire de saisie d'un budget était trop étroit : le tableau des lignes (désignation, catégorie, moyen, montant, délai) défilait horizontalement. Il faut un formulaire plus large où tout s'affiche bien, et un texte trop long doit passer à la ligne plutôt que défiler.

**Modifications apportées**
- `app/(main)/budget/nouvelle-demande/page.tsx` et `app/(main)/budget/demandes/[id]/modifier/page.tsx` : largeur maximale `max-w-4xl` → `max-w-6xl` (y compris l'écran de chargement).
- `components/DemandeBudgetForm.tsx` :
  - le tableau des lignes (`Table`, cellules en `whitespace-nowrap` et largeurs minimales) est remplacé par une **grille adaptative** fondée sur des requêtes de conteneur Tailwind (`@container`) : une seule rangée quand le bloc fait au moins 64rem (en-tête de colonnes affiché), deux colonnes en dessous (désignation sur toute la largeur), une colonne sur téléphone, avec un libellé au-dessus de chaque champ ; colonnes en `minmax(0, …fr)`, jamais de débordement ;
  - `ChampAutoHauteur` : la désignation est une zone de texte d'une ligne qui **grandit avec son contenu** (passage à la ligne, hauteur recalculée si la largeur change) ; Entrée et retours à la ligne collés sont neutralisés (la désignation reste un texte d'une ligne) ;
  - listes Catégorie et Moyen : pleine largeur, le texte passe à la ligne au lieu d'être coupé ;
  - boutons Détail et Supprimer : icônes seules sur une rangée, icône + texte en mode étroit ;
  - documents à joindre : type et fichier empilés sur petit écran.
- Classes générées vérifiées en compilant `app/globals.css` avec Tailwind (`@5xl:grid-cols-[…]`, `@xl:grid-cols-2`, `data-[size=default]:h-auto`, `line-clamp-none`…).

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- À l'écran : formulaire en plein écran (une rangée par ligne), fenêtre réduite (deux colonnes), téléphone (empilé) ; désignation très longue (doit passer à la ligne) ; reconduction (texte « Précédent » sous le montant).

## 2026-11-24 — Budget : détail et délai propres à chaque ligne

**Demande / Contexte**
Lors de l'élaboration d'un budget, chaque ligne doit pouvoir porter, en option, un **détail** (zone de texte libre) après la désignation et le montant, consultable dans une fenêtre propre à la ligne par l'administrateur et par toute personne qui voit le budget. Chaque ligne doit aussi pouvoir avoir son **propre délai** : pour les budgets mensuels et de campagne, chaque service a des échéances de décaissement différentes.

**Modifications apportées**
- `prisma/schema.prisma` : `DemandeBudgetLigne.detail String?` et `DemandeBudgetLigne.dateLimite DateTime?`.
- `prisma/migrations/20261124100000_detail_delai_ligne_budget/migration.sql` : deux colonnes ajoutées, rien d'autre (les lignes existantes restent sans détail ni délai). **À appliquer** : `pnpm prisma migrate deploy`.
- `lib/budgetSchema.ts` : `detail` (2000 caractères au plus) et `dateLimite` facultatifs sur chaque ligne ; `toDateJour()` (date du jour à midi UTC, date invalide refusée) ; `lignesAvecMode()` enregistre le détail (vide → null) et le délai. Création et re-soumission en profitent sans autre changement.
- `components/DemandeBudgetForm.tsx` : colonne **Délai** (date) sur chaque ligne ; icône carnet qui déplie une zone **Détail** sous la ligne (dépliée d'office si la ligne a déjà un détail). Aide sous « Date limite souhaitée » : celle-ci vaut pour tout le budget.
- `app/(main)/budget/demandes/[id]/modifier/page.tsx` : type des lignes complété.
- `app/api/demandes-budget/[id]/lignes/[ligneId]/route.ts` et `components/budget/BudgetLigneCorrectionDialog.tsx` : une ligne renvoyée en correction peut aussi changer de détail et de délai (chaîne vide = effacé, champ absent = inchangé).
- `app/api/demandes-budget/[id]/reconduction/route.ts` : le détail est repris ; pour un budget **mensuel**, le délai est décalé d'autant de mois que le budget (le 10 reste le 10, le 31 devient le 30 si besoin) ; pour les autres types, il est à redéfinir.
- `lib/budgetDelai.ts` (nouveau) : `etatDelaiLigne()` → À venir, Proche (3 jours ou moins), Dépassé, ou Terminé (ligne retirée, entièrement dépensée, budget rejeté, soldé ou clôturé) ; `libelleDelai()`, `CLASSES_DELAI`.
- `components/budget/BudgetLigneDetailDialog.tsx` (nouveau) : fenêtre **Détail** d'une ligne (statut, catégorie, moyen, demandé, accordé, consommé, reste, délai et son état, décision du valideur, texte du détail). Lecture seule, ouverte à tous ceux qui voient le budget.
- `app/(main)/budget/demandes/[id]/page.tsx` : la désignation de chaque ligne ouvre la fenêtre Détail ; badge du délai (bleu à venir, orange proche, rouge dépassé, gris terminé) et badge **Détail** quand la ligne en a un ; la correction transmet le détail et le délai ; le PDF les reçoit.
- `lib/pdf/budgetPdf.ts` : sous la désignation, en petit gris : « Délai : jj/mm/aaaa » puis le détail (6 lignes au plus, « … » au-delà) ; la hauteur de la ligne s'adapte.
- `public/docs/procedure-paiement-plateforme.md` : délai et détail de ligne décrits à l'étape de création du budget.

**Erreurs rencontrées & solutions**
- Échappements `\d` et `\r\n` perdus par le shell dans les scripts de remplacement → corrigés avec l'outil Edit (`toDateJour`) et en s'appuyant sur `wrap()` qui découpe déjà les paragraphes (PDF).
- `modifier/page.tsx` est en LF dans la copie de travail : remis en LF après un remplacement qui avait mêlé des CRLF.

**À tester / points d'attention**
- **Migration à appliquer** (local et en ligne) avant de redémarrer : `pnpm prisma migrate deploy`. Sans elle, toute page qui lit les lignes de budget sera en erreur (colonnes `detail` et `dateLimite` absentes).
- Vérifié : `tsc` et lint sans erreur ; 23 tests hors base (schéma, dates, états du délai, PDF généré) réussis. Le rendu visuel du PDF n'a pas pu être affiché ici (outil de rendu absent) : à regarder à l'écran.
- À l'écran : créer un budget mensuel avec deux lignes aux délais différents et un détail ; ouvrir la fenêtre Détail ; corriger une ligne renvoyée ; imprimer le PDF ; reconduire au mois suivant (délais décalés d'un mois).

## 2026-11-21 (suite 2) — Dépense : receveur facultatif pour les budgets mensuels et de campagne

**Demande / Contexte**
Pour enregistrer une dépense sur un budget mensuel ou de campagne, le nom du receveur était obligatoire, à l'écran comme au serveur. Dans les faits, ces dépenses s'enregistrent souvent sans receveur, puisqu'elles sont déjà rattachées au service ou à la campagne.

**Modifications apportées**
- `lib/budgetTypes.ts` : `TYPES_RECEVEUR_FACULTATIF` (MENSUEL, CAMPAGNE), `receveurObligatoire(type)` et `RECEVEUR_NON_PRECISE` (« Non précisé »). La règle est partagée par l'écran et le serveur.
- `app/api/demandes-budget/[id]/depenses/route.ts` :
  - le receveur n'est plus obligatoire dans le schéma ;
  - le contrôle se fait selon le type du budget : refus « Le nom du receveur est requis » pour un budget ponctuel ou pour tiers ;
  - sans receveur, la dépense est enregistrée avec « Non précisé », dans le journal de caisse comme sur la fiche.
- `components/budget/BudgetDepenseDialog.tsx` : nouvelle propriété `typeBudget`. Pour un budget mensuel ou de campagne, le champ affiche « (facultatif) » et n'est plus requis.
- Le type du budget est transmis :
  - depuis la fiche budget (`demande.type`) ;
  - depuis la proforma (`/api/factures/[id]/lignes-depense` renvoie `type`, transmis par `ChoixLigneBudgetDialog` et l'état `depenseBudget`).

**Erreurs rencontrées & solutions**
- Aucune. `tsc` et lint OK.

**À tester / points d'attention**
- Enregistrer une dépense sans receveur sur un budget mensuel, puis sur un budget de campagne (depuis la proforma) : elle doit être acceptée. Sur un budget ponctuel, elle doit être refusée.

## 2026-11-21 (suite) — Indicateurs de chargement partout : boutons, navigation, actions en ligne

**Demande / Contexte**
Beaucoup de boutons ne montraient rien quand on cliquait : pas d'indicateur, et un second clic restait possible. L'utilisateur a demandé une analyse complète, puis la correction.

**Analyse** (inventaire automatique de `app/` et `components/`)
- 68 boutons lancent un appel au serveur.
  - 38 appellent directement une fonction asynchrone.
  - Les 30 autres sont des boutons de formulaire (*submit*) ou des boutons de confirmation. La plupart n'étaient que grisés, sans indicateur ; 6 n'avaient aucun retour (formulaire client, réinitialisation du mot de passe, ajout de caisse, 2 envois de la liasse d'un bon, suppression d'une photo).
- 16 écrans naviguent par `router.push` (boutons Voir, Retour, redirections) : la barre de progression rose (`next-nprogress-bar`) ne s'animait que pour les liens.
- 9 actions partent d'un interrupteur, d'une liste ou d'un envoi de fichier, sans aucun retour : statut d'un BC (3 écrans), statut d'une facture prestataire (2), interrupteur Actif d'un produit, rôle et compte actif d'un utilisateur, photos de produit.
- L'ouverture d'une notification attendait le marquage « lue » avant de changer de page.
- La carte « Rentabilité » de la proforma et la liste de la cloche apparaissaient d'un coup, sans état de chargement.

**Modifications apportées**
- `components/ui/button.tsx` :
  - **chargement automatique** : si `onClick` renvoie une promesse (gestionnaire `async`), le bouton se désactive et affiche un indicateur qui tourne jusqu'à la fin. Il n'y a plus de double clic. Les 38 boutons d'action sont couverts sans modifier les écrans ;
  - **nouvelle propriété `loading`** : même indicateur, piloté par le parent ;
  - pendant le chargement, l'icône est remplacée par l'indicateur, le texte reste, et le curseur devient « attente » ;
  - `asChild` (liens) n'est pas concerné.
- `loading={…}` ajouté à **57 boutons** déjà grisés pendant une action (enregistrer, valider, rejeter, clôturer, envoyer, payer, joindre, imprimer, générer le PDF, recalculer, etc.). Les « Annuler / Fermer » et les boutons qui n'ouvrent qu'une fenêtre en sont exclus.
  - Le formulaire de modification d'un client reçoit son état d'enregistrement (il n'en avait pas).
- **Navigation** : les 16 écrans utilisent `useRouter` de `next-nprogress-bar` (même API, mémorisé), qui anime la barre rose aussi pour `router.push / replace / back`. La page Recherche garde le routeur de Next, car elle met l'adresse à jour à chaque lettre.
- **Actions en ligne** :
  - `lib/useActionEnCours.ts` : suivi par ligne, anti double déclenchement ;
  - `components/ui/indicateur.tsx` : petit indicateur avec libellé pour les lecteurs d'écran ;
  - branchés sur l'interrupteur des produits, le rôle et le compte des utilisateurs, et le statut des factures prestataires (liste et fiche) ;
  - `CommandeStatutControl` gère lui-même l'attente (ses 3 écrans sont couverts).
- Photos de produit : indicateur sur la suppression et sur l'envoi.
- Notifications (cloche et page) : navigation immédiate, marquage « lue » en parallèle. La cloche affiche « Chargement… » avant la première réponse.
- Carte « Rentabilité » : emplacement réservé et animé pendant le premier chargement.

**Erreurs rencontrées & solutions**
- Le premier suivi « en cours » s'appuyait sur une mise à jour d'état React, qui ne s'exécute pas forcément tout de suite. Il utilise désormais une référence synchrone.
- `next-nprogress-bar` : son `refresh({ showProgressBar: false })` appelle `router.back()` (défaut de la bibliothèque). Ce `refresh` n'est utilisé nulle part dans le projet.

**À tester / points d'attention**
- `tsc` et lint OK. Second inventaire : 0 bouton d'action sans retour.
- À l'écran : enregistrer une proforma, payer une facture, changer un statut de BC ou de facture, désactiver un produit, ouvrir une notification. L'indicateur doit tourner, et la barre rose apparaître pour les changements de page.

## 2026-11-21 — Rôles : message clair si la migration des droits n'est pas appliquée

**Demande / Contexte**
Les droits ont été mis en ligne sans la migration `20261122100000_droits_par_action`. Enregistrer un rôle renvoyait « Erreur interne du serveur » : `prisma.rolePermission.deleteMany()` échouait avec le code P2021, table absente. La commande lancée, `pnpm prisma deploy`, n'existe pas : la bonne est `pnpm prisma migrate deploy`.

**Modifications apportées**
- `lib/authz.ts` : `reponseMigrationManquante(error)` renvoie une 503 en français (« La base de données n'est pas à jour… lancez pnpm prisma migrate deploy… Rien n'a été enregistré ») pour les codes P2021 et P2022, sinon null.
- `app/api/roles/route.ts` (POST) et `app/api/roles/[id]/route.ts` (PATCH) l'utilisent à la place de l'erreur 500. La transaction est annulée : les pages du rôle ne changent pas non plus.

**Erreurs rencontrées & solutions**
- Cause : migration non appliquée sur le serveur en ligne. Solution : `pnpm prisma migrate deploy`, puis redémarrer l'application.

**À tester / points d'attention**
- Après la migration, enregistrer un rôle : plus d'erreur, et les droits sont repris (Admin 43, Comptable 40, assistantDirection 26).

## 2026-11-20 (suite 8) — Droits par action : grille des rôles (page, puis créer, modifier, valider, annuler, supprimer, exporter)

**Demande / Contexte**
Jusqu'ici, un rôle cochait des pages : voir une page revenait à tout y faire. L'utilisateur veut une gestion descendante : d'abord l'accès à la page, puis chaque action de cette page. Cela vaut pour toutes les rubriques et toute fonctionnalité future.

Décisions de l'utilisateur :
1. Le statut d'une proforma se change à la main, avec un droit, et aussi automatiquement (encaissement → Payée).
2. On annule ce qui a un historique ; on ne supprime que ce qui vient d'être créé.
3. La portée « les siennes / toutes » se règle par rôle.
4. Les Paramètres sont découpés en sous-droits.
5. Les exports ont leur droit.
6. Les commerciaux peuvent être modifiés et désactivés ; les prestataires se désactivent et ne se suppriment plus.
7. Un droit par action.

**Modifications apportées**
- **Catalogue unique** `lib/permissions.ts` :
  - `MODULES_DROITS` : 9 rubriques, 49 actions, dont 43 clés « module.action » et les 6 cases historiques de `Role` (budget, caisse, `canManageUsers`), qui restent la source de vérité du circuit budget ;
  - fonctions utilitaires : `aLeDroit`, `permissionsCoherentes` (règle descendante), `pageDeCle`, `libelleDroit`, `droitChangementStatutProforma` (règle partagée par l'écran et le serveur) et `permissionsAvantGrille` (miroir de la reprise SQL).
  - ➜ **Pour toute nouvelle fonctionnalité** : déclarer ses actions dans `MODULES_DROITS`. Elles apparaissent alors dans la grille, et la route les vérifie avec `requirePermission("module.action")`.
- **Base** : migration `20261122100000_droits_par_action`.
  - Elle crée la table `RolePermission(roleId, permission)` et la colonne `Gestionnaire.actif` (vrai par défaut).
  - **Reprise** : chaque rôle reçoit toutes les actions des pages qu'il a déjà.
  - Exceptions : gérer les caisses et recalculer les soldes exigent en plus « Saisir au journal de caisse » (comme avant) ; les délais, plafonds et notifications exigent « Gérer les rôles » ; le PDF d'un budget est donné à tous.
  - Testée dans une transaction annulée sur la vraie base. Admin reçoit 43 droits, Comptable 40 et assistantDirection 26, exactement ce qu'ils pouvaient faire avant. Les 4 commerciaux sont actifs. La base n'est pas modifiée.
- **Serveur** (`lib/authz.ts`) :
  - `getDroits()` relit en base les pages, les clés et les cases historiques, à chaque appel ;
  - `requirePermission(clé)` exige la page du module puis la clé, et renvoie un message en français ;
  - `refusDroit`, `peut`.
  - **Repli** tant que la migration n'est pas appliquée : les droits d'avant la grille (`permissionsAvantGrille`), avec un avertissement dans la console.
- `lib/proformaPortee.ts` : `filtrePorteeProformas`, `proformaDansPortee`, `refusHorsPortee`. Sans « Voir toutes les proformas », seules les proformas créées par l'utilisateur ou dont il est le commercial (même e-mail) sont visibles.
- `GET /api/me/droits` : les droits de l'utilisateur, pour l'écran.
- **Routes** : 33 contrôles par page remplacés par des contrôles par action, et des cas particuliers.

  | Domaine | Contrôles |
  |---|---|
  | Proforma | modification : contenu → « Modifier », Validée → « Valider », Annulée ou sortie d'Annulée → « Annuler », autres statuts → « Changer le statut », Payée et Soldée automatiques sans droit · portée sur la fiche, la liste, les statistiques (sans les totaux globaux de caisse), le PDF, l'e-mail, les pièces, les campagnes et la rentabilité · suppression · **encaissement client : droit « Enregistrer un encaissement »** (il n'exigeait jusqu'ici que la connexion) |
  | Clients | création possible aussi avec « Créer » ou « Modifier » une proforma (formulaire de proforma) |
  | Factures prestataires | annulation et modification ; marquer payée à la main (régularisation) est réservé à la direction, comme l'indiquait le commentaire du code, qui ne le vérifiait pas |
  | Bons de commande | créer, modifier (PUT et changement de ligne de budget), livrer, annuler, joindre des pièces (le comptable et la direction gardent l'accès aux pièces) |
  | Prestataires | `DELETE` renvoie 405 « désactivez-le » ; activation, documents, produits et photos |
  | Produits, caisses, recalcul, justificatifs | chacun son droit |
  | Paramètres | entreprise et logo, délais et plafonds (`budget-config`), notifications |

- **Commerciaux** (nouveau) :
  - `PUT /api/gestionnaires/[id]` pour modifier (e-mail unique) et `PATCH` pour désactiver ou réactiver ;
  - sur la fiche : boutons Modifier (fenêtre) et Désactiver/Réactiver, badge « Inactif » ;
  - dans la liste : les inactifs en fin, grisés ;
  - un commercial inactif n'est plus proposé dans le formulaire de proforma, ni sur la fiche sauf s'il y est déjà choisi.
- **Écran** : `components/DroitsProvider.tsx` (contexte chargé dans `app/(main)/layout.tsx`, `useDroits().peut(clé)`, `<SiDroit>`). Les boutons sont masqués sur :
  - la fiche proforma : avec un seul droit de statut, le mode « Modifier » ne propose que les statuts permis et n'envoie que le statut ; nouveau bouton **Supprimer** pour un brouillon sans historique ;
  - la liste des proformas (export Excel) et la nouvelle proforma ;
  - la barre latérale : « Nouvelle Facture », « Nouveau Commercial », « Export journal » ;
  - les clients, les commerciaux, les prestataires (liste, fiche, statut, documents, produits, photos) et les factures prestataires (statuts, paiement, modification) ;
  - les bons de commande (création, modification, PDF, statut livré/annulé, liasse, facture, ligne de budget, avance) ;
  - les produits, le journal de caisse (caisses, recalcul, justificatifs) et la page d'export ;
  - les exports des rapports, le bouton « Imprimer » de l'en-tête d'un budget (l'impression pour signature reste toujours possible) ;
  - Paramètres : cartes selon les sous-droits, formulaire de l'entreprise en consultation seule sans le droit.
- **Paramètres → Rôles** :
  - nouvelle page `/parametres/roles/[id]` (et `/parametres/roles/nouveau`) : une carte par rubrique avec l'interrupteur « Accès à la page », les actions avec leur description (grisées sans la page), le choix « Proformas visibles : toutes / seulement les siennes » et « Tout cocher / Tout décocher » ;
  - la liste des rôles affiche le nombre de droits et renvoie vers cette page ; la boîte de dialogue est retirée ;
  - les réglages (plafonds, budget signé, petites dépenses, délais) s'affichent avec le droit « Délais et plafonds ».
  - Les routes `roles` acceptent `permissions` ; une page retirée retire les droits de son module.
- Guide : `public/docs/procedure-paiement-plateforme.md`, nouvelle section « Rôles et droits : page, puis actions ».

**Erreurs rencontrées & solutions**
- Dans les scripts écrits par le shell, `\\` devient `\`. Les scripts de remplacement sont donc écrits avec l'outil d'écriture de fichiers.
- Un retrait d'import a collé des lignes (retour chariot isolé) : séparées et vérifiées dans tous les fichiers.
- Écart volontaire au plan : la liste réduite des proformas (choix d'une proforma depuis le formulaire de budget, sans montant) reste entière. Un demandeur de budget sans la page Proforma doit pouvoir rattacher la proforma de sa campagne.

**À tester / points d'attention**
- ⚠️ **Lancer `pnpm prisma migrate deploy`** (jamais de reset) **avant de redémarrer le serveur**. Le client Prisma régénéré lit `Gestionnaire.actif` : sans la migration, les écrans qui chargent les commerciaux (proformas, commerciaux) sont en erreur. Les droits, eux, ont un repli.
- Vérifications faites :
  - catalogue (98/98 : clés, règle descendante, règle de statut, reprise SQL = repli) ;
  - migration en transaction annulée (3 rôles identiques à avant) ;
  - portée sur les vraies données ;
  - `tsc` et lint OK ;
  - `next build` (dossier `.next-verif`) : compilation, types et 43 pages générées ; la limite de 10 minutes a été atteinte pendant la collecte des traces.
- À l'écran : créer un rôle de test « siennes » sans « Valider » ; vérifier qu'il ne voit que ses proformas et ne peut pas choisir « Validée ».

## 2026-11-20 (suite 7) — Sécurité : les routes API vérifient maintenant les droits de page ; suppressions limitées

**Demande / Contexte**
L'analyse des droits a montré que le contrôle par page (Paramètres → Rôles) ne bloquait que l'ouverture des écrans : le middleware ne vérifie pas `/api/*`. Une trentaine de routes ne vérifiaient que la connexion. N'importe quel compte connecté pouvait donc, en appelant l'API, modifier ou supprimer une proforma (ou la passer « Payée »), supprimer un client, un prestataire ou un produit, changer les informations et le logo de l'entreprise, annuler une facture prestataire ou lire tous les chiffres du tableau de bord. Règle donnée par l'utilisateur pour les suppressions : annuler ce qui a un historique, ne supprimer que ce qui vient d'être créé.

**Modifications apportées**
- `lib/authz.ts` :
  - `getAllowedPages()` relit en base les sections du rôle ;
  - `requireAnyPage([...])` accorde l'accès si le rôle a au moins une des sections, pour les routes partagées par plusieurs écrans ;
  - `requirePage` s'appuie désormais dessus.
- 48 fonctions de route reçoivent un contrôle en tête :

  | Routes | Sections exigées |
  |---|---|
  | `clients` GET/POST | client ou proforma (création depuis le formulaire de proforma) |
  | `clients/[id]` | client |
  | `factures` POST, `factures/[id]` (GET, PATCH, PUT, DELETE), `send-email`, `upload`, `paiements/upload-proof`, `pdf`, `campagnes` | proforma |
  | `fournisseurs/*` (fiche, documents, produits, photos), `factures-fournisseurs/*` | fournisseurs |
  | `produits` GET et `produits/[id]` GET | produits ou proforma |
  | `produits` POST, PUT, DELETE ; `produits/statistiques` | produits |
  | `gestionnaires` GET | commercial ou proforma |
  | `gestionnaires` POST, `gestionnaires/[id]` | commercial |
  | `entreprise` PUT, `entreprise/logo` | parametres (GET reste ouvert : les PDF du budget et des BC lisent l'en-tête) |
  | `cash-journal/[id]/upload` | finance |
  | `dashboard`, `rapports/tresorerie-hebdomadaire` | dashboard |
  | `statistiques` | proforma |

- `GET /api/factures` :
  - avec la section Proforma ou Clients : liste complète ;
  - sinon : seulement `id`, numéro, objet, statut et nom du client. Ce minimum sert au formulaire de demande de budget (ouvert à tous) et au choix de la proforma d'un bon de commande. Ni montant ni ligne.
- Suppressions limitées (règle n° 2) :
  - proforma : seulement si elle est **en brouillon** et sans encaissement, dépense, budget ni bon de commande. Sinon, erreur 409 « annulez-la » ;
  - client : refusé s'il a des proformas ;
  - prestataire : refusé s'il a des factures ou des bons de commande. Le schéma supprime ses factures **en cascade** : avant, supprimer un prestataire effaçait toutes ses factures, même payées. Le message propose de le désactiver.
- Les routes d'intégration (clé API), budget, caisse, BC, rôles et utilisateurs ne changent pas : elles étaient déjà protégées.

**Erreurs rencontrées & solutions**
- Le script d'insertion ne trouvait pas les fonctions : `\b` y avait été transformé en caractère d'effacement. Corrigé par un test `startsWith`.

**À tester / points d'attention**
- Rôles en base au 2026-11-20 : Admin (toutes les sections), Comptable (toutes sauf Paramètres), assistantDirection (Proforma et Prestataires). Les écrans qu'ils utilisent restent accessibles. Le Comptable ne peut plus modifier les informations de l'entreprise par l'API, ce que l'écran ne lui permettait déjà pas.
- Après un changement de rôle, l'API applique les nouveaux droits immédiatement, car elle relit la base.
- Contrôle à l'écran non fait : tester avec le compte assistantDirection la création d'une proforma (choix du client, des produits, du commercial) et la création d'un bon de commande.

## 2026-11-20 (suite 6) — Liste des budgets épurée : budgets actifs par défaut, cartes de statut cliquables, mini-cartes de type

**Demande / Contexte**
La liste des budgets (Budget → Demandes) affichait tous les budgets mélangés. Il fallait n'afficher par défaut que ceux qui sont validés, partiellement validés ou en cours, rendre les cartes du haut cliquables pour afficher les autres statuts, et ajouter à côté de « Filtres » des mini-cartes pour filtrer par type (mensuel, ponctuel, campagne, tiers).

**Modifications apportées**
- `app/(main)/budget/demandes/page.tsx` :
  - les 4 cartes de synthèse sont remplacées par 5 **cartes de statut cliquables** : *Budgets actifs* (validés, partiellement validés, en cours), *En attente de validation* (soumis), *Soldés / clôturés*, *Rejetés*, *Tous les budgets*. Chacune affiche le nombre de budgets et le montant demandé ; la carte des actifs affiche aussi le montant dépensé ;
  - **par défaut, seule la carte « Budgets actifs » est sélectionnée** ;
  - **mini-cartes de type** à côté du bouton « Filtres » : *Tous types*, *Mensuel*, *Ponctuel*, *Campagne*, *Tiers*, chacune avec son nombre de budgets dans le statut choisi. Un second clic retire le filtre. Les compteurs des cartes de statut tiennent compte du type choisi ;
  - une pastille ambre (rouge s'il y a des retards) « n sans justificatif » remplace l'ancienne carte. Un clic filtre les budgets concernés ;
  - les listes déroulantes *Statut* et *Type* du panneau « Filtres » sont retirées, car remplacées par les cartes. Le panneau garde le mois et les deux interrupteurs ;
  - le statut et le type sont filtrés à l'écran, à partir d'une seule requête. Les autres filtres sont toujours envoyés au serveur ;
  - les paramètres d'URL `?statut=`, `?type=`, `?sansJustificatif=1` et `?depassementEnAttente=1` sont lus à l'ouverture. Le lien de l'e-mail « dépenses sans justificatif » ouvre donc la liste filtrée, sur tous les statuts ;
  - si aucun budget ne correspond, le message le dit et propose « Voir tous les budgets ».
- L'API `/api/demandes-budget` n'est pas modifiée.

**Erreurs rencontrées & solutions**
- Aucune. `tsc` et lint OK.

**À tester / points d'attention**
- Vérifier à l'écran les cartes et les mini-cartes, sur ordinateur et sur mobile.

## 2026-11-20 (suite 5) — PDF du bon de commande : plus de chevauchement, mise en page aérée

**Demande / Contexte**
Dans le PDF téléchargé depuis la fiche d'un bon de commande, un texte long (désignation, nom ou adresse du prestataire, objet de la proforma) débordait sur les lignes du dessous et rendait le document illisible. Il fallait un PDF plus aéré et lisible, quelle que soit la longueur des textes.

**Cause**
pdf-lib coupe un texte en plusieurs lignes quand on lui donne `maxWidth`, mais chaque ligne du tableau gardait une hauteur fixe de 20 pt. Les lignes suivantes étaient donc dessinées par-dessus. Même problème pour l'en-tête et l'encadré du prestataire, de hauteur fixe. Enfin, tout tenait sur une seule page, sans saut de page.

**Modifications apportées**
- `lib/pdf/bonCommandePdf.ts` (nouveau), `genererBonCommandePdf` :
  - le texte est coupé ligne par ligne par `couperTexte` : par mots, et caractère par caractère pour un mot plus large que la colonne (référence, adresse email) ;
  - les retours à la ligne saisis sont conservés ;
  - la hauteur de chaque bloc est calculée sur son texte le plus long : bandeau d'en-tête, encadré du prestataire, chaque ligne du tableau (et son en-tête), proformas.
- **Sauts de page automatiques** :
  - un bandeau de rappel « BON DE COMMANDE N° … (suite) » en haut des pages suivantes ;
  - l'en-tête du tableau est répété ;
  - un en-tête n'est jamais laissé seul en bas de page.
  - Pied de page « Page n / N » sur toutes les pages.
- **Mise en page plus aérée** :
  - marges intérieures de 6 à 7 pt dans les cellules et interligne de 1,4 ;
  - montants alignés à droite, total de la ligne en gras, fines séparations grises entre les lignes ;
  - récapitulatif plus large (240 pt) ;
  - proformas présentées sous forme de liste avec un liseré rose.
- Un caractère que la police du PDF ne sait pas écrire (emoji…) est remplacé par « ? » au lieu de faire échouer tout le PDF.
- `app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx` : l'ancien `generatePDF` (environ 290 lignes) est retiré ; le bouton appelle `genererBonCommandePdf`.

**Erreurs rencontrées & solutions**
- Le rendu du PDF en image (pdf.js chargé depuis un CDN) a été refusé par le contrôle de sécurité. Remplacé par une vérification calculée : tous les textes dessinés sont relevés, puis on vérifie qu'aucun n'en chevauche un autre et qu'aucun ne sort des marges.

**À tester / points d'attention**
- Vérification calculée : 0 chevauchement et 0 texte hors marge sur 3 cas : bon court (1 page), 14 lignes très longues (3 pages), 40 lignes très longues (5 pages).
  - Les cas longs utilisent un nom de prestataire de plus de 100 caractères, une adresse et un email très longs, une référence de 60 caractères sans espace et des montants de plusieurs milliards.
- `tsc` et lint OK.
- À regarder à l'œil : télécharger le PDF d'un vrai bon qui a des désignations longues.

## 2026-11-20 (suite 4) — Retards de paiement des prestataires : ligne rouge clignotante, notification, délais paramétrables

**Demande / Contexte**
Signaler les factures prestataires payées en retard, avec un bouton rouge clignotant (ou la ligne entière en rouge clignotant) et une notification. Délais par type : Fournisseur 30 jours, prestataire interne 7 jours, prestataire externe 3 jours, modifiables dans les paramètres.

**Modifications apportées**
- Base (`prisma/schema.prisma`, migration `20261121100000_retard_paiement_prestataires`, ajouts seulement) :
  - `EntrepriseConfig.delaiPaiementFournisseur` (30), `delaiPaiementInterne` (7), `delaiPaiementExterne` (3) ;
  - `FactureFournisseur.retardNotifieAt` : le retard n'est notifié qu'une fois par facture.
- `lib/retardPaiement.ts` (nouveau, importable à l'écran) : `delaiPourType`, `etatEcheance` (échéance = date de la facture + délai, en jours calendaires ; en retard le lendemain de l'échéance ; « échéance proche » à 2 jours ou moins), `syntheseRetards` (par prestataire).
- `lib/retardPaiementServeur.ts` (nouveau) : `getDelaisPaiement`, `notifierRetardsPaiement` (une notification récapitulative aux comptables et à la direction pour les factures passées en retard non encore notifiées, puis marquage).
- `lib/taches/planificateur.ts` : tâche « retards-paiement » à 8 h, jours ouvrés (serveur avec `SCHEDULER_ENABLED=true`).
- `lib/notifications/evenements.ts` : événement `FACTURE_PRESTATAIRE_RETARD` (canal réglable dans Paramètres → Notifications).
- API :
  - `GET /api/factures-fournisseurs` : chaque facture porte `echeance` ; `?retard=1` = factures en retard, toutes périodes ;
  - `GET /api/fournisseurs` : `retard` par prestataire (nombre, montant, retard maximal) ;
  - `GET /api/fournisseurs/[id]` : `echeance` sur chaque facture ;
  - `PATCH /api/factures-fournisseurs/[id]` : date ou prestataire modifié → `retardNotifieAt` remis à zéro ;
  - `/api/budget-config` : lecture et enregistrement des trois délais (1 à 365 jours) ; un changement remet les notifications à zéro pour les factures en attente.
- Écran :
  - `components/fournisseurs/RetardPaiement.tsx` (nouveau) : bouton rouge clignotant « En retard · n j — Payer » (ouvre *Appliquer le paiement*), mention d'échéance sous la date, pastille « n en retard · n j » ;
  - `app/globals.css` : classe `ligne-retard` (ligne rouge, fond qui clignote doucement, liseré rouge à gauche, immobile si les animations sont réduites) ;
  - liste des factures : carte rouge « En retard de paiement » (clic = filtre), filtre `?retard=1` (lien de la notification), lignes rouges et bouton clignotant ;
  - liste des prestataires : bandeau rouge récapitulatif, ligne rouge et pastille clignotante qui ouvre les factures en retard du prestataire ;
  - fiche du prestataire : bandeau et lignes rouges dans l'historique des factures ;
  - Paramètres → Rôles : carte « Délais de paiement des prestataires (jours) ».
- Guide (`public/docs/procedure-paiement-plateforme.md`) : section « Délais de paiement et retards » avec schéma.

**Erreurs rencontrées & solutions**
- `python` absent du poste → modification du schéma faite avec l'outil d'édition.
- Page des factures statique : le filtre `?retard=1` est lu après le montage (sans `useSearchParams`, qui exigerait une Suspense au build).

**À tester / points d'attention**
- **Appliquer la migration avant de déployer** (`pnpm prisma migrate deploy`, jamais de reset) : sans les nouvelles colonnes, la lecture de la configuration échoue partout. La migration `20261120100000_liasse_bon_commande` doit l'être aussi.
- Tests du calcul des échéances (7 cas : délais par type, jour d'échéance exact, payée/annulée, délais modifiés, synthèse) : OK. `tsc` et lint OK.
- La notification part seulement depuis le serveur où le planificateur est actif (pas depuis Vercel ni un poste de développement). Le signal visuel, lui, est calculé à chaque affichage.

## 2026-11-20 (suite 3) — Cloche des notifications : plus discrète, sans cadre, badge non coupé

**Demande / Contexte**
Réduire la cloche, retirer le cadre carré arrondi, la rendre plus soignée ; la cloche (son badge) passait sous le composant au-dessus.

**Modifications apportées**
- `components/notifications/NotificationBell.tsx` :
  - bouton icône rond sans bordure ni fond (32 px au lieu de 36, icône 18 px) ;
  - couleur de la cloche : bleue sans non lues ; rouge et pleine avec des non lues ;
  - léger fond de couleur au survol et quand le menu est ouvert ;
  - badge plus petit (15 px), placé **dans** le bouton (`top-0.5 right-0.5`) avec un liseré de la couleur de la barre latérale.
- `components/app-sidebar.tsx` : petit espace au-dessus de la ligne ; la cloche passe **à droite** du bouton « Recherche », au bout de la ligne (plus cohérent).

**Erreurs rencontrées & solutions**
- Badge coupé : il dépassait du bouton (`-top-1.5`), or `SidebarContent` est une zone de défilement qui masque ce qui dépasse → badge ramené à l'intérieur du bouton.

**À tester / points d'attention**
- `tsc` et lint sans erreur. À vérifier à l'écran : cloche sans et avec notifications non lues, survol, menu ouvert, barre latérale repliée et mobile.

---

## 2026-11-20 (suite 2) — Build Vercel : client Prisma régénéré à chaque build

**Demande / Contexte**
Build Vercel en échec après la liasse du bon de commande : `Type '"PROFORMA_FOURNISSEUR"' is not assignable to type 'TypeDocumentCommande …'` dans `app/api/fournisseurs/commandes/[commandeId]/documents/route.ts`.

**Cause**
Le schéma et la migration étaient bien dans le commit (`c931c21`). Mais Vercel réutilise en cache les dépendances (`node_modules`) d'un déploiement à l'autre, et le client Prisma n'est généré qu'au postinstall de `@prisma/client`. Avec le cache, il n'est pas régénéré : le client restait celui de l'ancien schéma, sans les nouvelles valeurs de l'enum. Le Docker du VPS n'était pas concerné (`RUN npx prisma generate` avant `npm run build`).

**Modifications apportées**
- `package.json` : script `build` = `prisma generate && next build`. Le client est toujours généré depuis le schéma du commit, cache ou pas. Dans le Docker, le client est simplement généré deux fois.

**Erreurs rencontrées & solutions**
- Voir la cause ci-dessus.

**À tester / points d'attention**
- Redéployer sur Vercel après avoir poussé ce changement. Contournement immédiat sans attendre : *Redeploy* en décochant « Use existing Build Cache ».
- La migration `20261120100000_liasse_bon_commande` doit être appliquée à la base (`npx prisma migrate deploy`) avant la mise en ligne, sinon la fiche d'un bon de commande tombe en erreur (Vercel n'applique pas les migrations).

---

## 2026-11-20 (suite) — Page Aide : schémas fléchés et mise en page en couleurs

**Demande / Contexte**
Rendre le guide de la page Aide plus visuel : des schémas simples avec des flèches (qui fait quoi, comment), plus de couleurs, pour donner envie de lire.

**Modifications apportées**
- `lib/aideSchemas.ts` (nouveau) : rendu du guide avec une instance `Marked` dédiée.
  - Bloc ` ```flux ` : étapes numérotées reliées par des flèches, chaque étape avec son acteur (pastille de couleur) et son action. Jusqu'à 4 étapes sur une ligne, au-delà deux rangées régulières (6 → 3 + 3).
  - Bloc ` ```choix ` : une question ou une action (bandeau en dégradé) qui mène à plusieurs cas.
  - Syntaxe d'une ligne : `étiquette | texte | couleur` (bleu, violet, vert, orange, rouge, ambre, cyan, rose, gris), gras Markdown accepté ; `titre:` et `question:` facultatifs. Texte échappé.
  - Citations `> …` → encadrés « bon à savoir » (💡) ; `> ⚠️ …` → encadré d'alerte orange.
  - Le Markdown téléchargé reste lisible : les schémas y sont de simples listes de texte.
- `app/(main)/aide/page.tsx` : utilise `rendreGuide` ; nouveaux styles :
  - sommaire numéroté en dégradé ;
  - titre en dégradé ; sections avec une barre et un fond de couleur, en alternance (indigo, cyan, vert, orange, violet, rose) ;
  - tableaux à en-tête coloré et lignes alternées ; puces colorées ;
  - schémas en cartes, lisibles sur téléphone (une étape par ligne, flèches ⬇) ;
  - couleurs conservées à l'impression / PDF, schémas jamais coupés entre deux pages.
- `public/docs/procedure-paiement-plateforme.md` : **13 schémas** ajoutés :
  - le parcours d'une dépense de campagne ;
  - « une sortie d'argent = une seule opération » (remplace l'arbre en texte) ;
  - où saisir une dépense ;
  - qui valide un budget ;
  - du budget demandé au budget ouvert ;
  - la vie d'un bon de commande ;
  - les pièces de la liasse ;
  - quelle facture, rattachée à quoi ;
  - appliquer le paiement ;
  - où saisir une petite dépense ;
  - qui peut la saisir ;
  - un lot Camptrack ;
  - le justificatif d'une dépense.

  Quelques remarques importantes sont passées en encadrés (séparation des tâches, annulation par la DG, solde de caisse, rapport).

**Erreurs rencontrées & solutions**
- Captures de contrôle : le navigateur attendu par la version de Playwright du projet n'était pas installé → utilisation du Chromium déjà présent sur le poste (aucun téléchargement).
- Première version : étapes en `flex-wrap`, rangées inégales et flèche orpheline en bout de ligne → grille à colonnes fixes, flèches dessinées entre les cartes. Sur téléphone, flèche mal placée sur la carte qui commence la 2ᵉ rangée → règle commune à toutes les cartes sauf la première.

**À tester / points d'attention**
- Contrôle par captures (page de prévisualisation hors serveur, 1100 px et 390 px) : 13 schémas rendus, aucun bloc brut restant, aucun débordement horizontal. `tsc` et lint sans erreur.
- À vérifier dans l'application : page **Aide** (sommaire, schémas), et *Imprimer / PDF*.
- Pour ajouter un schéma : écrire un bloc ` ```flux ` ou ` ```choix ` dans le guide (syntaxe en tête de `lib/aideSchemas.ts`).

---

## 2026-11-20 — Liasse du bon de commande : proforma fournisseur, BAT signé, bordereau signé, facture, autres documents

**Demande / Contexte**
Revoir les pièces de la liasse d'un bon de commande :
- **proforma fournisseur** (obtenue avant le budget) : jointe au budget à sa création (facultatif) ou à la liasse ensuite ;
- **BAT signé** (facultatif) ;
- **bordereau de livraison signé** ;
- **facture** : celle rattachée au bon apparaît dans la liasse (fin d'exécution) ;
- **autre document** avec un libellé à préciser ;
- le **rapport** n'est plus demandé ;
- toute pièce manquante en rouge avec un bouton clignotant de rappel.

Choix de l'utilisateur :
- les proformas fournisseur du budget sont proposées dans la liasse et reprises en un clic, ou envoyées directement si aucune ne correspond (ou si le bon n'a pas de budget) ;
- au solde, seuls le **bordereau (ou l'attestation de service fait, conservée en alternative) et la facture** sont exigés, en plus du BC signé : la proforma fournisseur et le BAT ne bloquent pas.

Question posée : une facture enregistrée sur la fiche du bon apparaît-elle dans la liste des factures ? Oui (même table `FactureFournisseur`), à condition que la période filtrée couvre sa date. La colonne « Bon de commande » y est ajoutée.

**Modifications apportées**
- **Base (migration `20261120100000_liasse_bon_commande`, ajouts seulement)** : valeurs `PROFORMA_FOURNISSEUR` et `BAT_SIGNE` dans `TypeDocumentCommande` ; colonne `CommandeFournisseurDocument.libelle` (facultative). `RAPPORT` reste dans l'enum pour les pièces déjà jointes.
- `lib/commandeFournisseurLiasse.ts` :
  - types proposés : BC signé, proforma fournisseur, BAT signé, bordereau de livraison signé, attestation de service fait, facture, autre document ;
  - `etatLiasse` renvoie `proformaFournisseur`, `bat`, `complete` (BC signé + livraison + facture : pièces du solde), `nbPieces` sur `NB_PIECES_ATTENDUES` = 4, `manquantes` (solde) et `aJoindre` (rappels, proforma fournisseur comprise) ;
  - `libellePiece` (libellé d'une pièce, précisé pour « Autre »).
- `app/api/fournisseurs/commandes/[commandeId]/documents/route.ts` :
  - `GET` : proformas fournisseur jointes au budget de la ligne du bon et aux budgets de sa proforma client ;
  - `POST` : `libelle` (obligatoire pour « Autre ») ; `attachmentId` pour reprendre une proforma fournisseur du budget (même fichier, libellé « reprise du budget DB-… », pas de doublon) ; `RAPPORT` refusé.
- `components/fournisseurs/CommandeLiasseCard.tsx` :
  - une ligne par pièce (requise / à fournir / facultatif), **rouge avec bouton « À joindre » clignotant** tant qu'elle manque (BAT : pointillés, sans alerte) ;
  - fichiers affichés sous leur pièce ;
  - ligne « Facture » : factures du bon (référence, montant, état, aperçu) et bouton « Enregistrer la facture » ;
  - ligne « Proforma fournisseur » : proformas du budget avec « Utiliser pour ce bon » ;
  - bouton « Autre document » (libellé demandé) ; section « Autres documents » (autres + anciens rapports) ;
  - badge « Liasse n/4 — x à joindre » et rappel des pièces requises pour le solde.
- Budget : type « Devis » renommé **« Proforma fournisseur (devis) »** (`lib/demandeBudgetAttachmentTypes.ts`) ; à l'upload (création, modification, « Ajouter des documents »), **le fournisseur est demandé** et ajouté au nom normalisé (`…_Proforma-fournisseur-<Fournisseur>_…`) : `components/DemandeBudgetForm.tsx`, `components/DemandeBudgetAddDocumentsDialog.tsx`, `lib/uploadDemandeBudget.ts` (`precision`, champ `precisions_<type>`).
- `lib/uploadCommandeFournisseur.ts` : précision dans le nom (libellé « Autre » ; fournisseur du bon pour une proforma fournisseur).
- Liste des factures (`app/(main)/fournisseur/factures/page.tsx`, `app/api/factures-fournisseurs/route.ts`) : colonne **« Bon de commande »** (numéro, lien vers la fiche du bon).
- Textes : réglage « Exiger la liasse complète » (Paramètres → Rôles), guide des équipes (nouvelle section « La liasse du bon de commande », messages), commentaires.

**Erreurs rencontrées & solutions**
- `prisma migrate deploy` refusé par le mode automatique (écriture sur la base de production) → migration **non appliquée**, à lancer par l'utilisateur.
- Le nom d'origine des pièces de budget n'est pas conservé (nommage normalisé) : plusieurs proformas fournisseur auraient eu le même nom → le fournisseur est demandé à l'upload et inscrit dans le nom.

**À tester / points d'attention**
- **Appliquer la migration avant tout déploiement** (`npx prisma migrate deploy`) : le client Prisma lit la nouvelle colonne `libelle` ; sans elle, la fiche d'un bon de commande tombe en erreur (Vercel n'applique pas les migrations ; le Docker du VPS le fait au démarrage).
- Tests : liasse et nommage 12/12 ; `tsc` et lint sans erreur. Tests en base et envoi réel de pièces (nouveaux types) : après la migration.
- À vérifier à l'écran : fiche d'un bon (lignes rouges clignotantes, reprise d'une proforma du budget, « Autre document »), budget avec une proforma fournisseur (fournisseur demandé), liste des factures (colonne Bon de commande).

---

## 2026-11-19 (suite 8) — Validation des budgets de campagne réservée à l'administrateur

**Demande / Contexte**
Le rôle de validation déléguée (Assistant-Direction) validait les budgets ponctuels, de campagne et pour tiers jusqu'au plafond. Désormais il ne valide plus que les budgets **ponctuels et pour tiers** ; les budgets de **campagne**, comme les mensuels, sont validés par l'administrateur, quel que soit leur montant.

**Modifications apportées**
- `lib/budgetTypes.ts` : `TYPES_VALIDATION_ADMIN = ['MENSUEL', 'CAMPAGNE']` et `typeValideParAdmin(type)`, partagés par le serveur et l'écran ; description du type Campagne (« validé par l'administrateur »).
- `lib/budgetAuth.ts` : `requiresValidationAdmin` utilise ces types → valider, rejeter, décider une ligne (routes `valider`, `rejeter`, `lignes/[ligneId]/decider`) et destinataires de la notification « budget soumis » (`lib/email/demandeBudget.ts`) suivent la nouvelle règle sans autre changement. Message : « Les budgets de campagne sont validés par l'administrateur. »
- `app/(main)/budget/demandes/[id]/page.tsx` : même matrice à l'écran ; valideur attendu « l'administrateur (budget de campagne) ».
- `app/(main)/parametres/roles/page.tsx` : droits renommés « Valider les budgets mensuels, de campagne et au-dessus du plafond » et « Valider les budgets (hors mensuels et campagne) » — « Budgets ponctuels et pour tiers, jusqu'au plafond délégué (ex. Assistant-Direction) » ; texte du plafond délégué mis à jour. Aucune case ni migration : les rôles gardent leurs droits.
- `public/docs/procedure-paiement-plateforme.md` : tableau des acteurs mis à jour.
- `e2e/procedure-paiement.spec.ts` : libellé du droit ; étape 5 → le valideur délégué voit « pas de votre niveau » et reçoit 403 sur la campagne, puis l'admin ne peut rien accorder sans budget signé ; étape 7 → c'est l'admin qui accorde les lignes ; choix de la proforma via le sélecteur simple (une seule proforma par budget).

**Erreurs rencontrées & solutions**
- Script de modification lancé dans une chaîne shell entre guillemets doubles : les backticks du code ont été interprétés par bash → seul le guide avait été modifié ; le fichier e2e a été modifié ensuite avec l'outil d'édition.

**À tester / points d'attention**
- Tests : règle de validation 8/8 (campagne → admin, délégué refusé, ponctuel et tiers sous le plafond acceptés, mensuel inchangé), logique budget 89/89 ; `tsc` et lint sans erreur. Le scénario Playwright n'a pas été relancé (identifiants réels nécessaires).
- Budgets de campagne déjà en cours de validation au moment du changement : **DB-2026-0006** (validation partielle, 1 ligne accordée, 2 en attente) et **DB-2026-0008** (soumis). Leurs lignes restantes doivent maintenant être décidées par l'administrateur ; la notification « à valider » avait été envoyée au rôle délégué.

---

## 2026-11-19 (suite 7) — Demande de budget : retrait de « Moyen de paiement principal », « Type de dépense » et « Bon de commande associé »

**Demande / Contexte**
Ces trois champs du formulaire de demande de budget ne servent plus vraiment : les retirer de l'écran. Aucune migration : les colonnes restent en base (anciens budgets intacts).

**Modifications apportées**
- `components/DemandeBudgetForm.tsx` :
  - les trois champs sont retirés (et le chargement de la liste des bons de commande) ;
  - chaque ligne garde **son propre moyen de paiement** (Virement par défaut) ; l'option « Principal (…) » disparaît ;
  - le moyen « principal » de la demande (colonne obligatoire, proposé par défaut à la saisie d'une dépense) est **déduit des lignes** : celui qui porte le plus gros montant (`modePrincipal`) ;
  - en modification, une ancienne ligne sans moyen propre reprend celui de la demande.
- `lib/budgetSchema.ts` : `typeDepense` devient facultatif ; absent du formulaire → `undefined`.
- `app/api/demandes-budget/route.ts` (création) : type de dépense enregistré vide (`""`) s'il n'est pas fourni.
- `app/api/demandes-budget/[id]/resoumettre/route.ts` : type de dépense et bon de commande absents → **valeurs déjà enregistrées conservées** (avant : le bon de commande était effacé s'il n'était pas renvoyé).
- `app/(main)/budget/demandes/[id]/modifier/page.tsx` : ne transmet plus ces deux champs au formulaire.
- `app/(main)/budget/demandes/[id]/page.tsx` (fiche) : « Moyen de paiement principal » n'est plus affiché ; « Type de dépense » seulement pour les anciens budgets qui en ont un ; le bon de commande lié reste affiché s'il existe.

**Erreurs rencontrées & solutions**
- Aucune.

**À tester / points d'attention**
- Tests : schéma sans ces champs 4/4 (accepté, valeurs conservées à la re-soumission, ancien envoi accepté, moyen principal toujours exigé), logique budget 89/89, budget en base 37/37 ; `tsc` et lint sans erreur.
- À vérifier à l'écran : création d'un budget (chaque ligne avec son moyen), modification d'un ancien budget (moyens des lignes repris), fiche d'un budget.

---

## 2026-11-19 (suite 6) — Sécurité : Next.js 15.4.4 → 15.5.29 (déploiement Vercel bloqué)

**Demande / Contexte**
Le build passait sur Vercel, mais le déploiement était refusé : « Vulnerable version of Next.js detected, please update immediately ». Next.js 15.4.4 est touché par les failles des React Server Components de fin 2025 (CVE-2025-66478 / CVE-2025-55182 : exécution de code à distance, puis déni de service et exposition de code source). La branche 15.4 ne reçoit plus de correctifs depuis 15.4.11 (janvier 2026) ; la branche 15.5 est celle que Next.js maintient encore en version 15 (tag npm `backport`). Passage à **15.5.29**, sans aller en 16 (changements cassants : middleware renommé, `next lint` supprimé, Turbopack par défaut).

**Modifications apportées**
- `package.json` : `next` et `eslint-config-next` passent de 15.4.4 à **15.5.29** (versions exactes). React reste en 19.1.0 (Next embarque sa propre copie corrigée de `react-server-dom`).
- `pnpm-lock.yaml` (utilisé par Vercel) : seuls `next`, `@next/env`, `@next/eslint-plugin-next`, `@next/swc-*` et `eslint-config-next` changent.
- `package-lock.json` (utilisé par `npm ci` dans `infra/Dockerfile`, VPS) : synchronisé avec `npm install --package-lock-only` ; mêmes paquets, plus la plage facultative de `sharp` élargie par Next (`^0.34.3 || ^0.35.5`), la version installée ne change pas.
- Aucun changement de code.

**Vérifications (Next 15.5.29)**
- `tsc` et `next lint` sans erreur ; `next build` de production réussi (42 pages, JS partagé 103 kB).
- Tests de non-régression : logique budget 89, budget en base 37, routes API 16, BC et ligne de budget 24, factures 11, service de dépense 18, budget signé 26, Lot C 19, lots CampTrack 24, pipeline des lots 16 : tous OK.
- `d-routes` (15/11) : 2 échecs hors sujet, le test envoie des lignes de lot sans `reference`, exigée depuis l'alignement sur le contrat CampTrack du 16/11 (couvert par les tests des lots ci-dessus).

**Erreurs rencontrées & solutions**
- `node_modules/next` local était incomplet (dossier `dist` absent) : `npx next build` ne démarrait pas → `pnpm install --frozen-lockfile --force` (relie tous les paquets depuis le lockfile).
- `next build` réécrit `tsconfig.json` (ajout de `.next-verif/types/**/*.ts`) quand on compile dans `.next-verif` → fichier restauré avec `git checkout`, à ne pas commiter.

**À tester / points d'attention**
- `next lint` affiche maintenant « deprecated » : sans effet en 15.5, mais il faudra passer à la CLI ESLint avant une future montée en Next 16 (`npx @next/codemod@canary next-lint-to-eslint-cli .`).
- Le VPS avait la même faille (Docker ne bloque pas) : redéployer aussi le VPS.
- Après fusion sur `main`, redéployer sur Vercel (sans cache si besoin) et vérifier connexion Clerk, proformas, budgets, bons de commande, journal de caisse.

---

## 2026-11-19 (suite 5) — Cloche des notifications : à gauche de « Recherche », bleue ou rouge

**Demande / Contexte**
Rendre la cloche des notifications bien visible : la placer à côté du bouton « Recherche » et la colorer, surtout quand il y a des notifications non lues.

**Modifications apportées**
- `components/app-sidebar.tsx` : la cloche quitte l'en-tête de la barre latérale (à côté de « Finance reseaupub »). Elle est maintenant **à gauche du bouton « Recherche »**, sur la même ligne, en haut du menu.
- `components/notifications/NotificationBell.tsx` :
  - bouton encadré, plus grand (36 px, icône 20 px) ;
  - **sans non lues** : bleu (fond bleu clair, cloche bleue) ;
  - **avec non lues** : rouge (fond rouge clair, cloche **rouge pleine**), avec une pastille du nombre plus grande et un liseré blanc ;
  - une bulle au survol indique « X notification(s) non lue(s) ».
- Le menu déroulant et le fonctionnement ne changent pas.

**Erreurs rencontrées & solutions**
- Le contrôle des permissions du mode automatique a été momentanément indisponible. La modification a été appliquée après accord de l'utilisateur. `tsc` et `next lint` ne signalent aucune erreur.

**À tester / points d'attention**
- Vérifier l'affichage dans la barre latérale (largeur 256 px) et sur mobile, où la barre s'ouvre en tiroir.

## 2026-11-19 (suite 4) — Une seule proforma par bon de commande et par budget ; ligne de budget proposée selon la proforma

**Demande / Contexte**
- Un bon de commande (BC) n'est désormais associé qu'à **une seule** proforma, et un budget aussi.
- Avant ce changement, la création d'un BC ne proposait pas de ligne de budget. Le bon restait en brouillon jusqu'à un rattachement manuel, et la fenêtre de rattachement listait les lignes de **tous** les budgets ouverts, sans le reste à engager.
- Rien ne vérifiait que la ligne appartenait au budget de la proforma du bon.

**Modifications apportées**
- `lib/commandeFournisseurSuivi.ts`, deux nouvelles fonctions :
  - `lignesBudgetPourCommande({ proformaId, commandeIdExclu })` renvoie les lignes proposées, avec plafond, dépensé, autres BC en cours et reste à engager :
    - proforma liée à un budget non rejeté → `aBudget`, et uniquement les lignes **accordées** de ce budget s'il est ouvert ;
    - sinon → les lignes accordées des budgets ouverts **sans proforma** (mensuel, ponctuel…).
  - `refusCoherenceLigneProforma({ ligneBudgetId, proformaId })` applique trois règles :
    - proforma avec budget → la ligne, **facultative à la création**, doit appartenir à ce budget. Sur demande de l'utilisateur, elle peut être rattachée ensuite depuis la fiche du bon, qui ne propose que les lignes du budget de la proforma ;
    - ligne d'un budget lié à une proforma → le BC doit avoir cette proforma ;
    - sans budget → ligne facultative (processus de base).
- `app/api/fournisseurs/commandes/lignes-budget/route.ts` (nouveau) : `GET ?proformaId=&commandeId=`, protégé par la section « Prestataires ».
- Routes BC (`commandes/route.ts` POST, `commandes/[commandeId]/route.ts` PUT et PATCH) :
  - plus d'une proforma → 400 « Un bon de commande n'est associé qu'à une seule proforma » ;
  - la cohérence ligne / proforma est contrôlée à la création, à la modification et au changement de ligne. Un PATCH qui ne touche que le statut ne la contrôle pas, donc les BC existants ne sont pas bloqués.
- `lib/budgetSchema.ts` : `proformaIds` limité à **1** (« Un budget n'est associé qu'à une seule proforma »). Un budget de campagne doit avoir **sa** proforma.
- `components/InvoiceCombobox.tsx` (nouveau) : choix d'**une** proforma, avec recherche et croix pour retirer. `components/InvoiceMultiCombobox.tsx` est **supprimé** (plus utilisé).
- `components/fournisseurs/LigneBudgetCommandeField.tsx` (nouveau) : champ « Ligne de budget » selon la proforma.
  - Il est facultatif, avec un choix « Plus tard (à rattacher depuis la fiche du bon) ». Un message orange indique que, sans ligne, le bon reste en brouillon. Rien n'est présélectionné, pour ne pas valider le bon d'office sans le vouloir.
  - Les lignes trop justes pour le montant du bon sont désactivées.
  - Il rappelle : « validé dès son enregistrement ; joignez le scan signé ».
  - Il affiche un message rouge si le budget n'a encore aucune ligne accordée.
  - En modification, il conserve une ligne déjà rattachée mais pas encore accordée.
- Formulaires de BC :
  - `components/fournisseurs/NewCommandeForm.tsx`, `components/CommandeFournisseurModal.tsx` et `components/fournisseurs/EditCommandeFournisseurModal.tsx` : une seule proforma, plus le champ ligne de budget ;
  - le message d'erreur du serveur est maintenant affiché tel quel. `NewCommandeForm` affichait toujours « Impossible de créer la commande ».
- `components/fournisseurs/CommandeLiasseCard.tsx` : la fenêtre « Rattacher / Changer de ligne » utilise le même champ (`sansChoixVide`). Elle ne propose que les lignes du budget de la proforma du bon, ou celles des budgets sans proforma si le bon n'a pas de budget, avec le reste à engager.
- `components/DemandeBudgetForm.tsx` : une seule proforma (« Proforma associée »).
- `public/docs/procedure-paiement-plateforme.md` : budget et BC avec une seule proforma, choix de la ligne selon la proforma, deux nouveaux messages d'erreur.

**Erreurs rencontrées & solutions**
- La base Supabase était momentanément injoignable (P1001), puis lente. Le délai de la transaction du test a été allongé, et les lignes proposées sont calculées en parallèle (`Promise.all`).
- Dans mon test de schéma, une ligne n'avait pas de catégorie : c'était une donnée de test incomplète, et non un bug.

**À tester / points d'attention**
- Test en base (transaction annulée), 24/24 :
  - lignes proposées selon la proforma (avec budget, sans budget, sans proforma, budget seulement soumis, budget rejeté) ;
  - reste à engager, y compris en modification ;
  - cohérence (9 cas, dont « sans ligne → accepté ») ;
  - validation d'office et dépassement ;
  - budget avec une seule proforma.
- Données existantes : aucun BC ni budget n'avait plusieurs proformas. Les 3 BC avec une proforma ne sont contrôlés que lorsqu'on les modifie.
- Une proforma peut toujours avoir plusieurs budgets (un cas en base). Les lignes de tous ses budgets ouverts sont alors proposées.

## 2026-11-19 (suite 3) — Proforma : le bouton « Dépense » toujours visible

**Demande / Contexte**
Sur une proforma qui n'est pas liée à un budget, aucun bouton ne permettait d'enregistrer une dépense directe.

**Modifications apportées**
- `app/(main)/facture/[id]/page.tsx` : le bouton « Dépense » de « Historique des Flux » est de nouveau toujours affiché, comme avant le Lot A.
  - Avant ce changement, il n'apparaissait que si `/api/demandes-budget/me-role` renvoyait un des droits (caisse, comptable, petites dépenses). Si cet appel échouait, par exemple sur un serveur non redémarré après la migration, le bouton disparaissait sans aucun message.
  - Il est maintenant grisé seulement le temps du chargement des droits.
  - Au clic, les droits sont contrôlés et un message clair s'affiche en cas de refus : « Proforma sans budget : la dépense directe demande le droit « Saisir au journal de caisse » (Paramètres → Rôles) ».
  - Le serveur contrôle toujours les droits.
- `lib/entreprise.ts` : `getEntrepriseConfig` lit d'abord la configuration et ne fait l'`upsert` (avec les valeurs par défaut) que si elle n'existe pas. Un client Prisma resté en mémoire avec l'ancien schéma ne fait donc plus échouer `me-role` sur les nouveaux champs.

**Erreurs rencontrées & solutions**
- Aucune. `tsc` et `next lint` ne signalent aucune erreur.

**À tester / points d'attention**
- Redémarrer le serveur de développement après les migrations du 2026-11-18 et du 2026-11-19.
- Rôle ASSISTANT : il a « Enregistrer les dépenses de budget », mais pas « Saisir au journal de caisse ». Il ne peut donc pas saisir de dépense directe sur une proforma sans budget : cocher ce droit si c'est voulu.

## 2026-11-19 (suite 2) — Lot CampTrack : pipeline vérifié, détail du lot visible partout

**Demande / Contexte**
Vérifier qu'un lot envoyé par CampTrack s'applique bien à la ligne de budget choisie, à la proforma et à la caisse, avec une seule écriture de caisse. Permettre de consulter le détail (JSON) du lot.

**Modifications apportées**
- `components/depenses/LotPaiementDetail.tsx` (nouveau) : tableau repliable du lot, avec n°, bénéficiaire, n° MoMo, nature, montant, total, référence opérateur et campagne.
  - La nature vient de `typePaiement` (ancienne route) ou de `libelle` (route `lots-paiement`).
  - Le composant est utilisé sur la fiche budget et dans le journal de caisse, où il remplace deux listes codées à part, et **sur la proforma**, sous la pastille « CampTrack · lot », où le détail n'était pas visible.
- `GET /api/factures/[id]` renvoie aussi le détail du lot : `detail`, `referenceOperateur`, `campagneNom`.

**Tests**
- Pipeline d'un lot de 3 bénéficiaires (vraies écritures, nettoyées) : **16/16**. Il vérifie :
  - **une seule écriture de caisse** (DEPENSE du total), avec le solde diminué du total ;
  - la ligne de budget choisie consommée du total, l'autre ligne intacte ;
  - la dépense de budget et la dépense de la proforma sur la même écriture, le budget « en cours » ;
  - un détail complet et cohérent (total = écriture), accessible depuis la proforma, la fiche budget et le journal.
- `tsc` et lint OK.

---

## 2026-11-19 (suite) — Lots CampTrack : route `lots-paiement` rétablie au format exact de CampTrack

**Demande / Contexte**
Vérification, côté CampTrack (branche `feature/paiements_groupes`), de l'envoi des paiements individuels et par lots, avec ou sans budget.

Constat : le dernier commit CampTrack (`1cdabe4`, 16/11) envoie les lots à `POST /api/integration/cash-journal/lots-paiement`, au format de la première version de notre document (`montantTotal`, `lignes[].numero` = numéro MoMo, doublon → `200 { deja: true }`). Proforma avait entre-temps supprimé cette route au profit de `depenses-groupees`, qui suit l'ancien format CampTrack. Résultat : 404, et aucun lot ne pouvait être payé. Décision : corriger côté Proforma, sans toucher à CampTrack.

**Modifications apportées**
- `lib/depenses/enregistrerLotPaiement.ts` (nouveau) : traitement commun d'un lot. Il couvre :
  - la ligne de budget fournie, ou la campagne sans budget → `enregistrerDepense` ;
  - le budget sans ligne → « à rattacher » ;
  - l'absence de proforma → sortie de caisse ;
  - l'enregistrement du détail dans `LotPaiement`.
- `app/api/integration/cash-journal/lots-paiement/route.ts` (rétablie) : format exact de CampTrack.
  - `comptableEmail` obligatoire.
  - Réponse `201 { lot, cashJournalEntryId, budgetDepenseId, paiementId, aRattacher }`.
  - **Doublon → `200 { deja: true, … }`** avec les mêmes identifiants, y compris en cas d'envoi simultané (P2002).
  - Détail stocké au format affiché par Finance (numéro de ligne et `numeroMomo`).
- `depenses-groupees` utilise le même traitement commun, avec un comportement inchangé. Un lot reçu par une route est reconnu par l'autre.
- `docs/integration/camptrack-paiements-lots.md` réécrit : contrat réel de CampTrack, rien à changer de leur côté.

**Vérification CampTrack (lecture seule, aucune modification)**
- Paiement individuel : `POST /depenses`, inchangé. Il est conforme avec ou sans budget, et marqué « à rattacher » si un budget existe. Il est bloqué si le prestataire est dans un lot ouvert.
- Lots :
  - la ligne de budget est obligatoire si `aBudget`, et les lignes au reste insuffisant sont désactivées ;
  - le paiement est bloqué si `lignes` est vide ;
  - `comptableEmail` = la personne qui valide ;
  - un nouvel essai garde la même référence ;
  - une campagne sans proforma est bloquée.
- Remarques mineures pour CampTrack :
  - le moyen de paiement est toujours MOBILE_MONEY ;
  - le paiement individuel sur une campagne avec budget finit toujours « à rattacher ».

**Tests**
- Nouveau test avec le JSON exact de CampTrack (vraies écritures, nettoyées) : **24/24**. Il couvre :
  - la lecture des lignes ;
  - le lot avec ligne ;
  - le doublon → 200 sans nouvelle écriture ;
  - la transition « à rattacher » ;
  - la campagne sans budget ;
  - les refus 400 (somme, séparation des tâches, plafond, budget signé, comptable manquant, solde) et 404 (caisse, proforma) ;
  - la clé invalide (401) ;
  - la reconnaissance d'un lot entre les deux routes ;
  - le paiement individuel inchangé.
- Non-régression : `depenses-groupees` 16/16, service de dépense 18/18. `tsc` OK.

**Erreurs rencontrées & solutions**
- Les deux applications avaient divergé le même jour sur le contrat des lots. On s'aligne désormais sur le code CampTrack, qui fait foi.

**À tester / points d'attention**
- Après le déploiement de Proforma, valider un vrai lot depuis CampTrack, en local d'abord (`PROFORMA_API_URL=http://localhost:3001`).

---

## 2026-11-19 — Tout passe par le budget : qui saisit quoi, où, sans doublon

**Demande / Contexte**
L'utilisateur a rappelé le processus complet :
1. la proforma est validée ;
2. le budget est lié à la proforma ;
3. un bon de commande est émis sur une ligne du budget ;
4. la facture du fournisseur arrive, du même montant que le bon ;
5. le comptable applique le paiement, qui consomme le budget, passe l'écriture de caisse et passe la facture « payée » ;
6. l'accueil saisit les petites dépenses en espèces ;
7. les prestataires internes sont payés sur le budget mensuel ;
8. CampTrack passe par la proforma.

Objectif : centraliser les dépenses d'une campagne sur sa proforma (marge, rentabilité), avec **un seul chemin de saisie par cas** et **aucun doublon**.

Décisions de l'utilisateur :
- BC rattaché à une ligne de budget : validé dès sa création. La partie « scan signé » est en rouge, une notification part, et une pastille s'affiche dans la liste.
- Facture = montant du BC.
- Accueil : droit plafonné, en espèces.
- Budget lié à une proforma : consultation sur la fiche budget, saisie sur la proforma.
- Paiement des factures depuis la liste des factures.
- Liasse à confirmer, d'où un réglage.
- Preuve de paiement obligatoire au paiement.

**Modifications apportées**
- Migration `20261119100000_paiements_centralises` (appliquée, ajouts seulement) : `Role.canSaisirPetiteDepense`, `EntrepriseConfig.plafondPetiteDepense` (50 000 par défaut) et `EntrepriseConfig.liasseExigeePourSolde` (vrai par défaut).
- **F1 — BC validé d'office** :
  - nouvelles fonctions `engagementLigne` (plafond − consommé − autres BC en cours) et `validationAutomatiqueCommande` dans `lib/commandeFournisseurSuivi.ts` ;
  - routes BC POST, PATCH (rattachement à une ligne) et PUT (brouillon) : ligne accordée et budget ouvert → VALIDEE, refus au-delà du reste non engagé. Sans ligne accordée, le circuit DG est inchangé ;
  - notifications `BC_EMIS` (« BC X émis pour l'exécution de l'activité liée à la proforma Y » : demandeur du budget, comptables, direction) et `BC_SCAN_A_JOINDRE`, dans `lib/email/commandeFournisseur.ts`, qui passe sur `budgetDestinataires` ;
  - carte rouge « Scan du bon de commande signé à joindre » sur la fiche du BC, et pastille « Scan signé manquant » dans la liste des BC et sur la fiche du prestataire ;
  - les paiements restent bloqués sans le scan (règle existante).
- **F2 — Factures** :
  - `refusMontantFactureCommande` : montant = montant net du BC à 1 F près, une seule facture active par BC (création et modification) ;
  - route `POST/GET /api/factures-fournisseurs/[id]/payer`, « Appliquer le paiement » :
    - le montant est fixé au reste (facture − avances) et la preuve de paiement est obligatoire ;
    - la ligne vient du BC ou de la facture, ou est choisie pour un prestataire interne ou externe, puis rattachée à la facture ;
    - blocages indiqués : scan, liasse, budget, ancienne facture de fournisseur sans BC ;
  - route `POST/GET /api/fournisseurs/commandes/[commandeId]/avance` (« Verser une avance ») ;
  - fenêtre `components/fournisseurs/PayerFactureDialog.tsx`, utilisée dans la liste des factures, sur la fiche du prestataire et sur la fiche du BC ;
  - liasse : `controlerPaiementCommande` lit `liasseExigeePourSolde`. La facture reste exigée ;
  - `BudgetDepenseDialog` ne sert plus qu'aux dépenses hors bon : les choix BC et facture sont remplacés par un lien vers la liste des factures. Les routes acceptent toujours ces champs, pour CampTrack et la compatibilité.
- **F3 — Accueil** :
  - le droit est branché dans `getBudgetCapabilities` (`canPetiteDepense`, `plafondPetiteDepense`), dans les routes des rôles, sur la page Rôles et dans `me-role` ;
  - `refusPetiteDepense` (`lib/budgetAuth.ts`) est appliqué dans la route des dépenses de budget : hors bon, espèces, ≤ plafond ;
  - la fenêtre fixe Espèces et affiche le maximum ;
  - Paramètres → Rôles : carte « Maximum d'une petite dépense » et interrupteur de la liasse.
- **F4 — Un seul chemin** : sur la fiche d'un budget lié à une proforma, le bouton devient « Saisir sur la proforma » (`/facture/[id]?depense=<ligneId>` ouvre directement la saisie sur la ligne).
- **F5 — Centralisation sur la proforma** :
  - pastilles d'origine sur chaque dépense : Budget/ligne, Avance/Solde BC, Facture, Lot CampTrack, À rattacher, Hors budget, Annulée ;
  - carte « Rentabilité de la campagne » (`/api/factures/[id]/rentabilite`, CA HT après remise) avec un contrôle de cohérence budget/proforma ;
  - `/rattacher` est étendu aux dépenses saisies sur la proforma avant le budget (source PROFORMA, sans nouveau mouvement de caisse). Le bandeau devient « dépenses hors budget à rattacher ».
- Guide des équipes : principe, section « Qui saisit quoi, et où », rôle de l'accueil, sections 3 à 5 réécrites et nouveaux messages.

**Tests**
- Nouveau test en base (transaction annulée) : **31/31**. Il couvre :
  - le BC validé d'office, l'engagement et le refus au-delà ;
  - le paiement bloqué sans scan ;
  - la facture ≠ BC et la deuxième facture ;
  - l'avance puis le solde (avance déduite), avec facture et BC « payés » ;
  - la liasse, réglage activé puis désactivé ;
  - la facture interne payée sur le budget mensuel ;
  - les 6 règles de l'accueil ;
  - le refus d'une dépense directe sur une proforma qui a un budget ;
  - le rattachement d'une dépense antérieure sans nouvelle écriture ;
  - la cohérence (budget vu par la proforma = dépenses de budget, aucun doublon, une écriture par dépense).

**Erreurs rencontrées & solutions**
- `onClick={ouvrirDepense}` aurait passé l'événement comme identifiant de ligne : corrigé en `() => ouvrirDepense()`.

**À tester / points d'attention**
- **Redémarrer le serveur de dev** (nouvelles colonnes).
- Cocher « Saisir les petites dépenses » sur le rôle de l'accueil, et lui ouvrir la section Budget (pages).
- Confirmer la règle de la liasse (Paramètres → Rôles).

---

## 2026-11-18 — Budget signé après la décision de la DG (paramétrable) et correctif « Tout valider »

**Demande / Contexte**
- « Tout valider » plantait (erreur 500 `P2028 Transaction not found`), alors que la validation ligne par ligne marchait.
- Nouveau circuit demandé :
  - la DG valide d'abord les lignes ;
  - le demandeur reçoit alors une notification pour joindre la version papier signée ;
  - la section est en rouge sur la fiche ;
  - le budget passe « Validé » seulement quand toutes les lignes sont validées et que le scan signé est joint, sinon il reste « Validation partielle ».
- Choix de l'utilisateur :
  - (A) **aucune dépense** tant que le scan manque ;
  - (B) scan exigé pour les budgets de **campagne et mensuels**, réglable dans les paramètres pour l'étendre aux autres types.

**Modifications apportées**
- Cause du plantage : « Tout valider » accordait les lignes une par une dans une transaction. Avec Supabase, cela dépassait les 5 s par défaut de Prisma.
  - Correctif : une seule requête (`updateMany`) dans `app/api/demandes-budget/[id]/valider/route.ts`.
  - Délai porté à 30 s (attente de connexion 10 s) pour toutes les transactions, dans `lib/prisma.ts` (`transactionOptions`), et explicitement sur les routes de validation.
- Migration `20261118100000_budget_signe_parametrable` (appliquée, ajout d'une colonne seulement) : `EntrepriseConfig.typesBudgetSigneRequis TypeBudget[]`, par défaut `[CAMPAGNE, MENSUEL]`.
- `lib/budgetSuivi.ts` :
  - nouvelles fonctions `typesBudgetSigneRequis`, `budgetSigneJoint`, `signatureAttendue`, `etatDepensable` (budget ouvert ET scan joint s'il est exigé) ;
  - `refusBudgetSigneManquant` est supprimé, car le scan n'est plus exigé avant d'accorder ;
  - `majStatutApresDecision` :
    - VALIDEE seulement si toutes les lignes sont décidées ET le scan est joint (ou n'est pas exigé) ;
    - renvoie `signatureDemandee`, à la première ligne accordée puis quand toutes les lignes sont décidées ;
    - nouvelle option `declencheur: "SIGNATURE"` ;
    - le valideur enregistré (`validatedByEmail`) est celui qui a décidé la dernière ligne, jamais le demandeur qui joint le scan ou retire une ligne.
- Routes :
  - décision de ligne et « Tout valider » : plus de blocage sur le scan, et notification au demandeur ;
  - `documents` : joindre un BUDGET_SIGNE pendant la validation recalcule le statut, qui passe Validé si tout est décidé, et envoie la notification « Budget validé » ;
  - `GET /api/demandes-budget/[id]` renvoie `budgetSigneRequis`.
- Dépenses : `controlerLigneBudget` (`lib/depenses/enregistrerDepense.ts`) utilise `etatDepensable`. Les dépenses sont donc refusées sans scan, depuis le budget, la proforma, le rattachement ou CampTrack.
  - La liste des lignes de la proforma (`/api/factures/[id]/lignes-depense`) et celle de CampTrack (`/api/integration/budgets/lignes`) ne proposent plus ces lignes.
  - `ChoixLigneBudgetDialog` affiche le motif.
- Notification `BUDGET_SIGNE_A_JOINDRE` (au demandeur, canal réglable) : `lib/notifications/evenements.ts` et `sendBudgetSigneDemandeNotification` dans `lib/email/demandeBudget.ts`.
- Fiche budget :
  - carte rouge « Budget signé à joindre », avec Imprimer et Joindre, dès qu'une ligne est accordée ;
  - boutons Accorder, Ajuster et Tout valider débloqués ;
  - bouton Dépense masqué tant que le scan manque.
- Paramètres → Rôles : carte « Budget signé exigé », avec un interrupteur par type de budget (`/api/budget-config`, champ `typesBudgetSigneRequis`).
- Documentation : guide des équipes (section 2 et messages) et document CampTrack (nouveau message de refus).

**Ce qui ne change pas**
- La séparation des tâches, le plafond, les dépassements, les corrections de ligne et le rejet.
- Les budgets ponctuels et pour tiers, tant qu'ils ne sont pas cochés : validés sans scan, comme avant.
- **Les budgets déjà validés ne sont jamais bloqués**, par exemple le budget mensuel validé sans scan qui existe en base.

**Tests**
- Nouveau test en base (transaction annulée) : 26/26. Il couvre le partiel sans scan, le refus de dépense, la notification, le passage à Validé au dépôt du scan avec la DG comme valideur, le scan joint avant la fin des décisions, le ponctuel sans scan, l'ancien budget validé, le réglage coché ou décoché, « Tout valider » sur 12 lignes et le rejet.
- Non-régression : budget (logique 89, base 37), Lot A 15, Lot C (19, 8 et 5), service de dépense 18, factures de prestataires 11, routes CampTrack 16 : tout passe. Deux anciens tests ont été adaptés à la nouvelle règle (plus de scan exigé avant d'accorder), et le délai du test c2 a été allongé (Supabase lent).
- `tsc` et lint OK.

**Erreurs rencontrées & solutions**
- `prisma generate` en EPERM, car le serveur de dev tient le moteur. Les types sont bien générés. **Il faut redémarrer le serveur de dev** pour qu'il voie la nouvelle colonne.

**À tester / points d'attention**
- Tester sur un vrai budget : la DG accorde (le demandeur reçoit la notification, la carte est rouge), puis le demandeur joint le scan (le budget passe Validé et les comptables sont prévenus).

---

## 2026-11-17 (suite 4) — Vérification de non-régression de toute la logique métier

**Demande / Contexte**
S'assurer que la chaîne de dépense unifiée, les lots CampTrack et la nuance des prestataires ne cassent aucune logique existante.

**Vérifications faites**
- 9 suites de tests en base (transactions annulées ou données marquées puis nettoyées) : 218 contrôles, tous OK. Ils couvrent le budget (logique 89 et base 37), le Lot A (15), le Lot C (19 + 8 + 5), le service de dépense (18), les factures de prestataires (11) et les routes CampTrack avec le vrai JSON (16).
- Recherche dans le code de tout calcul du « payé » d'un bon de commande qui ne passerait pas par les imputations : aucun trouvé.
- Audit des données en lecture seule : aucun solde de caisse négatif, aucun écart entre les soldes et le journal, aucun lot ni paiement à rattacher. 3 bons validés sans scan signé ne sont pas payables, ce qui est voulu par la procédure.
- Build de production complet, puis ouverture dans le navigateur (Playwright) des 29 grandes pages, y compris les nouvelles. Aucun écran d’erreur, aucune erreur JavaScript, aucune API en erreur 500. Le planificateur démarre sans erreur avec le build de production.

**Régressions trouvées et corrigées**
- **138 anciennes factures fournisseurs EN_ATTENTE**, créées sans bon ni ligne de budget, ne pouvaient plus être marquées « payée ». Correctif dans `app/api/factures-fournisseurs/[id]/route.ts` et les pages `fournisseur/factures` et `fournisseur/[id]` :
  - le passage manuel à PAYEE reste refusé pour une facture liée à un bon, à une ligne ou à des dépenses ;
  - une facture non liée (le cas de toutes les factures existantes) se marque « payée » à la main **comme avant, par tout le monde**. Une première version réservait ce passage à la DG : c’était un changement par rapport à l’existant, il a été retiré à la demande de l’utilisateur.
- **Planificateur en production** : `instrumentation.ts` → `etatSoir` → `budgetAuth` importait `@clerk/nextjs`, ce qui échoue au démarrage en production. `getBudgetRecipients` est déplacé dans le nouveau module `lib/budgetDestinataires.ts`, sans Clerk. `budgetAuth` le réexporte, et rien ne change pour les autres appelants. Constat : le planificateur démarre maintenant avec le build de production.

**Autres modifications**
- `next.config.ts` : `distDir: process.env.NEXT_DIST_DIR || ".next"`. Le build de vérification se fait dans `.next-verif` sans toucher au serveur de dev. Docker n'est pas changé, puisque `.next` reste la valeur par défaut. `.gitignore` est complété.
- `e2e/non-regression.spec.ts` : une page lente ou une navigation interrompue est notée en échec sans arrêter la tournée (limite de 90 s par page, 15 min au total). Ajout des pages notifications, paramètres des notifications, recherche, aide, liste des factures, bons de commande et fiche d'un bon.

**Changements de comportement voulus (ce ne sont pas des régressions)**
- Le bouton Dépense de la proforma passe par une ligne du budget quand la campagne en a un.
- Une nouvelle facture d'un prestataire de type Fournisseur exige un bon de commande.
- Les transitions de statut des bons sont restreintes, et PAYEE est automatique.
- La saisie au journal de caisse exige le droit « Saisir au journal de caisse ».
- Toute sortie au-delà du solde de la caisse est refusée.

**Erreurs rencontrées & solutions**
- Coupures ponctuelles de Supabase (P1001) pendant les tests et au démarrage, avec la synchronisation des rôles en échec : relance. Ce n'est pas lié au code.

**À tester / points d'attention**
- Le rôle ASSISTANT (1 utilisateur actif) n’a pas le droit « Saisir au journal de caisse ». Avant la branche, aucun droit n’était demandé : cette personne pouvait saisir une dépense sur une proforma et écrire au journal de caisse, et elle ne le peut plus. Pour retrouver l’ancien fonctionnement, cocher ce droit sur le rôle (Paramètres → Rôles).
- Un build avec `NEXT_DIST_DIR` fait réécrire `tsconfig.json` par Next.js, qui y ajoute `<dossier>/types`. Il faut restaurer `tsconfig.json` après coup (`git restore tsconfig.json`) et ne pas le committer.
- Le rôle « Comptable » n'a aucun utilisateur. Les 5 admins ont tous les droits, la séparation des tâches s'applique donc entre eux. Il faut attribuer les rôles réels avant la mise en service.

---

## 2026-11-17 (suite 3) — Lots CampTrack : alignement sur le contrat déjà codé dans CampTrack

**Demande / Contexte**
Vérification de l'intégration des lots de paiement CampTrack. Le développeur de CampTrack avait déjà codé l'envoi par lot (branche `feature/paiements_groupes`, non fusionnée) avec son propre contrat (`POST /api/integration/cash-journal/depenses-groupees`, document `docs/INTEGRATION_FINANCE_PAIEMENTS_GROUPES.md` côté CampTrack), différent de celui prévu ici (`/lots-paiement` : adresse, noms de champs, 409 sur doublon, forme de la réponse). Décision : Proforma s'aligne sur le contrat de CampTrack ; le développeur n'ajoute que les champs liés au budget.

**Modifications apportées**
- Nouvelle route `app/api/integration/cash-journal/depenses-groupees` : accepte le JSON de CampTrack **tel quel** (`montant`, `campagne`, `lignes[]` avec numéro MoMo, type, idPaiement…) et répond comme il l'attend (`cashJournalEntry`, `lignes[{numero, id}]`, `409` si la référence existe, `404` caisse introuvable) ; ajouts facultatifs `ligneBudgetId`, `comptableEmail` (requis avec la ligne), `modePaiement`, `datePaiement`. Avec ligne → dépense de budget via `enregistrerDepense` ; campagne avec budget sans ligne (transition) → enregistré et marqué « à rattacher » ; campagne sans budget → dépense sur la proforma ; sans proforma → sortie de caisse. Réponse enrichie de `budgetDepenseId` et `aRattacher`.
- Route `/lots-paiement` **supprimée** (jamais utilisée) : une seule route pour les lots.
- Migration `20261117300000_lot_paiement_contrat_camptrack` (appliquée) : `LotPaiement.proformaId` et `comptableEmail` facultatifs, `campagneId`, `campagneNom`, `libelle`.
- Rattachement d'une dépense CampTrack : le lot correspondant est lié à la dépense de budget créée.
- Détail du lot visible sur l'écriture du **journal de caisse** (demande du document CampTrack) et sur la fiche budget (numéro MoMo, type).
- `docs/integration/camptrack-paiements-lots.md` réécrit pour le développeur CampTrack : ce qui est prêt, les 3 champs à ajouter, l'appel des lignes de budget, l'écran, les messages d'erreur, la transition, les tests.

**Tests**
- Avec le JSON exact du document CampTrack (vraies écritures, nettoyées) : 16/16 — JSON tel quel → 201 et « à rattacher », doublon → 409, ligne + comptable → dépense de budget, comptable manquant → 400, séparation des tâches → 400, plafond → 400, total incohérent → 400, caisse introuvable → 404, solde insuffisant → 400, sans budget, sans proforma, appel unitaire inchangé, reste des lignes. `tsc` et `lint` OK.

**À tester / points d'attention**
- Transmettre `docs/integration/camptrack-paiements-lots.md` au développeur CampTrack.

---

## 2026-11-17 (suite 2) — Registre de la dette technique

**Demande / Contexte**
Conserver l'analyse franche de la solidité du code (risques pour les futures fonctionnalités) afin de la traiter lors de prochains correctifs.

**Modifications apportées**
- Nouveau fichier `docs/dette-technique.md` : ce qui est solide (à préserver), puis 15 points classés par priorité — tests automatisés absents du projet, développement sur la base de production, routes sans contrôle de droits, fusion de `feature/budgets`, montants de caisse en `Float`, double gestionnaire de paquets (pnpm / npm), écrans trop volumineux, calculs de suivi dupliqués, annulation des dépenses hors budget, double calcul du statut « payée » des factures, champs redondants, fichiers sur disque, `Paiement.methode` en texte libre, client Prisma isolé, envoi d'email hors `sendEmail` — et les rappels à suivre pour toute nouvelle fonctionnalité.

**À tester / points d'attention**
- Consulter ce fichier avant chaque nouveau chantier ; cocher les points traités et les consigner ici.

---

## 2026-11-17 (suite) — Factures de prestataires internes / externes réglées sur une ligne de budget

**Demande / Contexte**
Nuance sur la règle « une facture répond à un bon de commande » : elle ne vaut que pour les prestataires de type **Fournisseur**. Les prestataires **internes** et **externes** peuvent être associés directement à un budget — par exemple le budget mensuel de la comptabilité pour la paie des employés.

**Modifications apportées**
- Migration `20261117200000_facture_prestataire_ligne_budget` (appliquée) : `FactureFournisseur.ligneBudgetId` (facultatif).
- `lib/typeFournisseur.ts` : `exigeBonDeCommande(type)` — vrai seulement pour « Fournisseur » (un prestataire sans type compte comme interne).
- Création de facture (`/api/factures-fournisseurs`) : bon obligatoire pour un Fournisseur ; pour un prestataire interne / externe, bon facultatif **ou** ligne de budget (jamais les deux). Fenêtre de facture : libellé « Bon de commande * / (facultatif) » selon le type, choix « Ligne de budget (facultatif) » parmi les lignes accordées des budgets ouverts.
- Paiement : `controlerPaiementFacture` / `recalculerStatutFacture` (`lib/commandeFournisseurSuivi.ts`), branchés dans `enregistrerDepense` : une dépense sur une ligne de budget peut régler une facture de prestataire interne / externe (en attente, sans bon, rattachée à cette ligne ou à aucune, montant ≤ reste) ; **paiement partiel possible**, facture **PAYEE** une fois entièrement réglée, de nouveau « à payer » si une dépense est annulée. Fenêtre de dépense (fiche budget et fiche proforma) : option « Facture … — prestataire (reste …) » ; liste fournie par `facturesPrestatairesPayables`.
- Guide des équipes : sous-partie « Prestataires internes et externes » et message d'erreur correspondant.

**Tests**
- Transaction annulée : 11/11 (règle par type, factures payables par ligne, acompte puis solde → PAYEE, dépassement refusé, facture payée non repayable, annulation → à payer, autre ligne refusée, facture de Fournisseur sans bon refusée, prestataire sans type traité en interne). Non-régression : chaîne de dépense 18/18, Lot C 19/19, budget 37/37. `tsc` et `lint` OK.

**À tester / points d'attention**
- Vérifier le **type** de chaque prestataire (fiche prestataire) : un ancien prestataire sans type est traité comme « interne » (bon de commande facultatif).

---

## 2026-11-17 — Une seule chaîne de dépense (budget ↔ bon de commande ↔ facture ↔ caisse ↔ proforma), lots Camptrack, guide des équipes

**Demande / Contexte**
Toute sortie d'argent doit être une seule opération, qu'elle parte de la fiche budget, de la fiche proforma ou de Camptrack, et tout mettre à jour d'un coup (caisse, ligne de budget, marge de la proforma, ligne de produit du bon de commande, facture). Décisions : les campagnes sans budget gardent la dépense directe sur la proforma ; avec budget, la ligne est obligatoire (y compris pour Camptrack) ; Camptrack paie **par lots** (un lot par proforma) et n'est **pas modifié ici** — l'appel actuel doit continuer de marcher, des instructions sont écrites pour son développeur ; un guide des processus consultable et téléchargeable dans Proforma.

**Modifications apportées**
- Migration `20261117100000_chaine_depense_imputations_lots` (appliquée, écart nul) : `ImputationCommande` (source unique du payé d'un bon et de chaque ligne de produit ; reprise au prorata des dépenses déjà liées à un bon), statut `PAYEE` des bons (automatique), `BudgetDepense.source` (MANUEL / PROFORMA / CAMPTRACK) et `referenceExterne`, `Paiement.aRattacherBudget`, `LotPaiement`.
- `lib/depenses/enregistrerDepense.ts` : **fonction unique** de toute sortie d'argent — avec ligne de budget (`controlerLigneBudget` : budget ouvert, séparation des tâches, dates, ligne accordée, plafond) ou, seulement si la proforma n'a aucun budget, sortie directe ; bon de commande (`controlerPaiementCommande` revu : ligne de produit ou « tout le bon » réparti au prorata du reste, bon lié à la ligne de budget ou à la proforma) ; écriture de caisse + dépense sur la proforma ; imputations ; facture PAYEE au solde ; bon PAYEE quand il est soldé (`majStatutCommande`) ; historique et statut du budget. Utilisée par `/api/demandes-budget/[id]/depenses`, `/api/factures/[id]/paiements` (DEPENSE) et les lots Camptrack. Annulation : `annulerImputations` (facture à payer, bon revenu à Livrée / Validée).
- Fiche proforma : le bouton **Dépense** propose la ligne de budget si la campagne en a un (`ChoixLigneBudgetDialog`, puis la même fenêtre que la fiche budget), sinon la sortie directe avec bon de commande facultatif ; route `GET /api/factures/[id]/lignes-depense`.
- Fenêtre de dépense : choix de la **ligne de produit** du bon (ou tout le bon). Fiche du bon : **payé / reste par ligne de produit**, paiements de toute origine. Factures fournisseurs : **bon de commande obligatoire** à la création (écran et serveur). Liste des bons : filtre « Payée ».
- **Camptrack (transition)** : `POST /api/integration/cash-journal/depenses` garde son contrat ; sur une campagne avec budget, le paiement est marqué « à rattacher » → carte orange sur la fiche budget, bouton **Rattacher** (`/api/demandes-budget/[id]/rattacher` : crée la dépense de budget sur l'écriture existante, plafond contrôlé, caisse non retouchée), et section dans l'état du soir.
- **Camptrack (lots)** : `GET /api/integration/budgets/lignes?proformaId=` et `POST /api/integration/cash-journal/lots-paiement` (résumé du lot, total = somme des lignes, ligne de budget obligatoire si budget, **idempotent** par `reference`, lot justifié dans Camptrack). Sur la fiche budget, le détail du lot s'ouvre depuis la dépense. Instructions pour le développeur : `docs/integration/camptrack-paiements-lots.md`.
- Dépenses Camptrack considérées **justifiées dans Camptrack** (hors justificatifs manquants, « Oui (Camptrack) »).
- **Guide des équipes** : `public/docs/procedure-paiement-plateforme.md`, affiché sur la page **Aide** (`/aide`, lien dans la barre latérale : sommaire, Imprimer / PDF, téléchargement Markdown) ; `/docs/*` réservé aux utilisateurs connectés (middleware). Dépendance `marked` ajoutée (package-lock.json et pnpm-lock.yaml synchronisés, aucune autre version changée).

**Tests**
- Service, transaction annulée : 18/18 (prorata 60 000 / 30 000, ligne de produit et son reste, refus sans ligne sur une campagne avec budget, sortie directe sans budget, BC d'un budget refusé hors budget, solde → facture et bon payés, bon payé non repayable, annulation → facture à payer et bon « Livrée », séparation des tâches, plafond, budget non validé, Camptrack justifié).
- Routes Camptrack, vraies écritures **nettoyées** : 15/15 (ancien appel inchangé avec et sans budget, marqué à rattacher ; lignes de budget ; lot : total incohérent, ligne obligatoire, plafond, succès, renvoi idempotent, sans budget, hors justificatifs manquants).
- Non-régression : budget 37/37 et 89/89, Lot A 15/15, Lot C 19/19 (adapté aux imputations) et 8/8. `tsc` et `lint` OK.

**À tester / points d'attention**
- Transmettre `docs/integration/camptrack-paiements-lots.md` au développeur de Camptrack ; d'ici là, rattacher les paiements Camptrack depuis les fiches budget.
- Relire le guide (`public/docs/procedure-paiement-plateforme.md`) avant de le partager en ligne.
- Les anciennes factures fournisseurs sans bon de commande restent telles quelles ; toute nouvelle facture exige un bon.

---

## 2026-11-16 (suite 3) — Correctif : build Docker (package-lock) et erreur de la cloche en local

**Demande / Contexte**
En local, `GET /api/notifications` répondait 500 (`prisma.notification` indéfini). En préparant le déploiement, constat que le build Docker du VPS aurait échoué.

**Erreurs rencontrées & solutions**
- `prisma.notification` indéfini : le serveur `next dev` lancé avant la migration du Lot C gardait l'ancien client Prisma en mémoire (le client régénéré contient bien les nouveaux modèles) → **redémarrer `next dev`**. Rien à corriger dans le code.
- **Build Docker cassé** : `infra/Dockerfile` installe avec `npm ci` (et non pnpm) ; `@playwright/test` et `@clerk/testing`, ajoutés avec pnpm pour les tests de bout en bout, manquaient dans `package-lock.json` → `npm ci` aurait refusé de s'exécuter. `package-lock.json` régénéré avec `npm install --package-lock-only` (ne touche pas `node_modules`). La dernière `@clerk/testing` faisait monter `@clerk/backend` (utilisé en production) de 2.23.0 à 2.33.9 : **`@clerk/testing` épinglé en 1.13.10**, compatible avec les versions de production — le lock n'ajoute plus que les 6 paquets de test, aucune version existante ne change. `pnpm-lock.yaml` aligné (`pnpm install --lockfile-only`).

**À tester / points d'attention**
- À chaque ajout de dépendance avec pnpm, mettre aussi à jour `package-lock.json` (`npm install --package-lock-only`), sinon le build Docker échoue.
- `pnpm install` en local installera `@clerk/testing` 1.13.10 (même API pour les tests Playwright).

---

## 2026-11-16 (suite 2) — Lot C (3/3) : état du soir par campagne, minuterie interne, recherche par mot-clé

**Demande / Contexte**
Procédure de paiement, sections 7 et 8 : chaque soir la DG reçoit l'état par campagne (prévu, payé par moyen, reste), la liste des justificatifs manquants et les avances non justifiées ; tout document classé doit se retrouver en quelques mots-clés. Choix confirmé : les envois sont déclenchés par l'application elle-même (pas de crontab).

**Modifications apportées**
- `lib/rapports/etatSoir.ts` : `listerJustificatifsManquants` (calcul unique, repris par la route existante), `construireEtatSoir` (budgets CAMPAGNE ouverts : prévu = accordé + dépassements, payé total et **par moyen**, payé du jour, reste ; justificatifs manquants ; avances dont la liasse est incomplète), `envoyerEtatSoir` → `notifier("ETAT_DU_SOIR")` (DG, comptables en copie ; rien si tout est vide). Route `POST /api/integration/rapports/etat-soir` (clé d'intégration, `?dryRun=1`). La liste seule des justificatifs (`…/justificatifs-manquants`) passe aussi par `notifier`.
- `lib/taches/planificateur.ts`, démarré par `instrumentation.ts` **seulement si `SCHEDULER_ENABLED=true`** (jamais en local : base partagée avec la production) : toutes les 5 min, heure du Bénin — clôture des budgets mensuels chaque jour dès 6 h, état du soir à 19 h du lundi au vendredi ; verrou `TacheExecution` (clé « tâche:jour ») = une seule exécution par jour même avec plusieurs instances ; rattrapage le jour même après un redémarrage ; pas de nouvel essai automatique après un échec (consigné dans `TacheExecution.resultat`, renvoi possible par la route).
- Recherche : `GET /api/recherche?q=` (plusieurs mots en ET, insensible à la casse, un nombre cherche aussi les montants) — budgets et leurs pièces (circuit budget, sinon ses propres budgets), journal de caisse (section finance), bons de commande, pièces de liasse, factures fournisseurs et prestataires (section fournisseurs), proformas (section proforma). Page `/recherche` (lien en tête de la barre latérale), aperçu direct des pièces.

**Tests**
- 8/8 : heure du Bénin, échéances (pas avant 19 h, pas le week-end, clôture le samedi matin, passage de minuit), verrou (2e exécution refusée — ligne de test supprimée), cohérence de l'état du soir sur les données réelles (lecture seule, aucun envoi).
- Non-régression : budget 37/37 et 89/89, Lot A 15/15. `tsc` et `lint` OK.

**À tester / points d'attention**
- **Déploiement** : ajouter `SCHEDULER_ENABLED=true` dans le `.env` du VPS uniquement ; une crontab éventuelle sur la clôture mensuelle peut rester (opération idempotente) ou être retirée.
- `next build` non relancé (serveur de développement actif sur `.next`) : à faire avant de déployer (supprimer d'abord `.nextstandalone`).
- Manuellement : Paramètres → Notifications (choisir le canal de « État du soir ») ; `POST /api/integration/rapports/etat-soir?dryRun=1` pour voir le contenu ; page Recherche avec un compte sans section Finance (le journal de caisse ne doit pas apparaître).

---

## 2026-11-16 (suite) — Lot C (2/3) : bons de commande, avances et soldes, factures fournisseurs ↔ caisse

**Demande / Contexte**
Procédure de paiement, section 4 : les bons de commande sont émis à partir du budget et signés par la DG ; l'avance est versée sur BC signé et reste « non justifiée » (rouge) tant que la liasse n'est pas complète (BC signé, bordereau ou attestation de service fait, facture, rapport) ; le solde n'est payé qu'avec la liasse complète. Choix confirmés : avance / solde = dépense de budget liée au BC ; liasse = les 4 pièces.

**Modifications apportées**
- `lib/commandeFournisseurLiasse.ts` (calculs purs, aussi côté écran) : `etatLiasse`, `payeSurCommande`, libellés des pièces et des natures, `TRANSITIONS_COMMANDE`. `lib/commandeFournisseurSuivi.ts` (serveur) : `controlerPaiementCommande` (BC de la ligne, validé ou livré, BC signé ; solde = liasse complète + facture du BC en attente ; montant ≤ reste du BC ; verrou sur le BC), `libererFactureApresAnnulation`, `refusLigneBudgetCommande`, `prochainNumeroCommande`.
- Dépenses de budget (`app/api/demandes-budget/[id]/depenses`) : `commandeId`, `nature` (AVANCE / SOLDE), `factureFournisseurId` ; le solde passe la facture fournisseur **PAYEE** ; l'annulation de la dépense la remet **EN_ATTENTE**. Tous les contrôles existants restent (ligne accordée, plafond, solde de caisse, séparation des tâches).
- Bons de commande : création / modification réservées à la section « Prestataires » (aucune garde avant) ; numéro **par année** dans une transaction (`BCF-AAAA-NNNN`, suit le plus grand numéro de l'année, nouvel essai si doublon) ; `ligneBudgetId` ; **statut contrôlé côté serveur** (avant : n'importe quelle valeur, dans n'importe quel sens) — BROUILLON → VALIDEE → LIVREE, ANNULEE sans paiement, aucun retour ; **VALIDEE réservé à la direction et seulement avec le scan du BC signé** (notification « BC validé » aux comptables). Nouvelle route `POST /api/fournisseurs/commandes/[commandeId]/documents` (pièces de la liasse, `public/Upload/CommandeFournisseur/<id>/`, nommées `date_campagne_document_montant`, jamais supprimées). La liste des BC reste lisible par tout utilisateur connecté (le formulaire de budget s'en sert).
- Factures fournisseurs : impossible de les passer (ou de les créer) « payée » à la main — elles le deviennent par le solde ; pas d'annulation tant qu'un paiement actif les règle ; rattachement possible à un BC (`commandeId`, même prestataire). Choix « Payée » désactivé dans les écrans.
- Interface : carte **« Budget, liasse et paiements »** sur la fiche du BC (`components/fournisseurs/CommandeLiasseCard.tsx` : ligne de budget à rattacher, 4 pièces cochées / manquantes avec « Joindre », factures du prestataire avec « Enregistrer la facture », payé / reste, avance non justifiée en rouge) ; liste de statuts limitée aux passages autorisés (« Validée » grisé sans droit ou sans scan) ; fenêtre « Enregistrer une dépense » : choix Dépense simple / Avance / Solde par BC, état de la liasse et reste du BC, facture à régler ; fiche budget : BC de chaque ligne (liasse x/4), nature des dépenses, « Avance non justifiée » en rouge.

**Tests**
- En base, transaction annulée : 19/19 (ligne retirée refusée, numérotation, avance refusée sur brouillon / sans BC signé / autre ligne / au-delà du BC, solde refusé sans liasse ou sans facture, accepté avec liasse complète, facture payée non réutilisable, annulation → facture à payer, transitions) — rien enregistré. `tsc` et `lint` OK.

**À tester / points d'attention**
- Les BC déjà VALIDEE sans scan signé ne peuvent recevoir aucun paiement tant que le scan n'est pas joint.
- Le rattachement d'un BC à une ligne de budget se fait depuis la fiche du BC (pas encore dans le formulaire de création).

---

## 2026-11-16 — Lot C (1/3) : notifications dans l'application, canal choisi par événement

**Demande / Contexte**
Plutôt qu'un email à chaque événement, un système de notifications dans Proforma : pour chaque événement qui envoie aujourd'hui un email, l'admin choisit le canal — email, application ou les deux. Socle du Lot C (plan : notifications, puis avances / soldes fournisseurs, puis état du soir et recherche).

**Modifications apportées**
- Migration `20261116100000_lot_c_notifications_fournisseurs` (générée par `migrate diff`, appliquée, écart nul vérifié ; elle contient aussi les tables du reste du Lot C) : `Notification`, `NotificationPreference` (enum `CanalNotification` EMAIL / APP / LES_DEUX), `TacheExecution` ; `CommandeFournisseurDocument` (enum `TypeDocumentCommande`), `CommandeFournisseur.ligneBudgetId`, `BudgetDepense.commandeId / nature (NatureDepense) / factureFournisseurId`, `FactureFournisseur.commandeId`. `prisma format` a réaligné le schéma (sans changement de fond).
- `lib/notifications/evenements.ts` : catalogue des 15 événements (budgets, pilotage, proformas, fournisseurs), canal par défaut **les deux** (les emails continuent de partir comme avant).
- `lib/notifications/notifier.ts` : point d'entrée unique `notifier(evenement, {to, cc, subject, html, message, lien})` — notification pour chaque destinataire qui a un compte actif, email selon le canal ; une adresse sans compte (liste de diffusion) reçoit toujours l'email ; un canal en erreur n'empêche pas l'autre.
- Toutes les notifications existantes passent par `notifier` (signatures et appelants inchangés) : 10 de budget (`lib/email/demandeBudget.ts`, via `notifierBudget`, lien vers la fiche), encaissement de proforma, validation de proforma — qui avait son propre transporteur nodemailer et échappait à `EMAIL_DISABLED` —, création de bon de commande ; nouvelle `sendCommandeFournisseurValideeNotification` (BC validé → comptables).
- Routes : `GET /api/notifications`, `POST /api/notifications/lues`, `GET/PUT /api/notifications/preferences` (administrateurs).
- Interface : **cloche** dans l'en-tête de la barre latérale (pastille des non lues, rafraîchie chaque minute et au retour sur l'onglet, 10 dernières, « Tout marquer comme lu ») ; page `/notifications` ; page **Paramètres > Notifications** (canal par événement, « Tout régler sur… »).

**Tests**
- En base (lignes de test supprimées ensuite, préférence remise en l'état) : 5/5 — « les deux » = notification pour le compte seulement (email insensible à la casse) + email à tous ; « application » = email seulement à l'adresse sans compte ; « email » = aucune notification. `tsc` et `lint` OK.

**À tester / points d'attention**
- Redémarrer `next dev` (nouveau client Prisma ; `prisma generate` a buté sur le moteur verrouillé).
- L'envoi de la proforma au client (`/api/factures/[id]/send-email`) n'est pas une notification : il reste un envoi direct.

---

## 2026-11-15 (suite) — Tests de bout en bout Playwright (en pause) et interrupteur des emails

**Demande / Contexte**
Tester la solution de bout en bout en local avec le compte admin de test : l'admin crée les autres profils, leur donne des droits, puis chaque acteur joue sa part du circuit ; vérifier l'absence de régression. La base locale étant celle de la production, choix confirmés : données marquées « E2E-… » et supprimées à la fin, emails coupés, tests rangés dans le projet. Mis **en pause** à la demande de l'utilisateur (durée d'exécution), pour passer au Lot C.

**Modifications apportées**
- `lib/email/sendEmail.ts` : interrupteur `EMAIL_DISABLED=true` — aucun envoi, l'email est seulement tracé en console (sans effet en production où la variable est absente). Les deux envois qui n'utilisent pas `sendEmail` (validation de proforma, envoi de facture) ne sont pas couverts ; les tests ne les déclenchent pas.
- Dépendances de développement : `@playwright/test` 1.56.1, `@clerk/testing` ; script `pnpm test:e2e` ; `.gitignore` (rapports, `e2e/.run/`).
- `playwright.config.ts`, dossier `e2e/` (mode d'emploi dans `e2e/README.md`) : `global-setup.ts` (contrôles, proforma de test, jeton Clerk de test), `cleanup.ts` / `global-teardown.ts` (suppression de tout ce que l'exécution a créé, y compris comptes Clerk et fichiers ; reprise si une exécution a été interrompue), `procedure-paiement.spec.ts` (13 scénarios), `non-regression.spec.ts` (toutes les grandes pages pour l'admin). Mot de passe admin jamais écrit : passé par variable d'environnement.

**Résultats de la 1re exécution (sur `next build` + `next start`)**
- `next build` OK (compilé en 4,5 min, 33 pages) — `node_modules` intact (`.next/standalone` supprimé avant).
- ✅ Non-régression : les 22 pages principales s'ouvrent sans erreur ni exception pour l'admin.
- ✅ Scénarios 1 à 3 : création des rôles et des comptes par l'admin, caisse de test, refus **serveur** d'une dépense et d'un transfert supérieurs au solde.
- ❌ Scénario 4 arrêté sur un sélecteur du test (bouton « Associer des proformas » non trouvé dans le formulaire de campagne) — à corriger dans le test, pas d'anomalie applicative constatée ; scénarios 5 à 13 non exécutés.
- Nettoyage vérifié : caisse, 3 comptes (base + Clerk), 3 rôles, proforma et client de test supprimés.

**Erreurs rencontrées & solutions**
- Navigateur de Playwright non téléchargeable (bloqué à 0 %) → option `E2E_BROWSER_CHANNEL=chrome` (Chrome installé sur le poste).
- `next dev` trop lent (≈ 1 min de compilation par page) → tests lancés sur la version compilée.

**À tester / points d'attention**
- Reprise : corriger le sélecteur du scénario 4, puis `EMAIL_DISABLED=true pnpm start` (après `pnpm build`) et `E2E_BROWSER_CHANNEL=chrome E2E_ADMIN_EMAIL=… E2E_ADMIN_PASSWORD=… E2E_EMAILS_DESACTIVES=true pnpm test:e2e`.
- Changer le mot de passe du compte de test, partagé dans la conversation.

---

## 2026-11-15 — Procédure de paiement (Lot A) : verrou du journal de caisse, moyen de paiement par ligne, budget signé, justificatifs à 24 h, fichiers protégés

**Demande / Contexte**
La direction a diffusé la « Procédure de paiement RESEAUPUB – de A à Z » (v3, 12/11/2026). L'analyse d'écart (plan : Lots A à E) a montré que le circuit budget couvrait déjà l'essentiel, mais que des sorties d'argent restaient possibles hors de tout contrôle. Le Lot A ferme ces failles et applique les réglages de la section 10 qui ne dépendent d'aucun arbitrage de la DG.

**Modifications apportées**
- Migration `20261115100000_procedure_paiement_lot_a` (générée par `migrate diff`, appliquée, écart nul vérifié) : `Role.canSaisirCaisse` ; `DemandeBudgetLigne.modePaiement` ; valeur `CARTE` dans `ModePaiementDemande` ; valeur `BUDGET_SIGNE` dans `TypeAttachmentDemande`. Reprise : chaque ligne existante prend le moyen de sa demande ; le droit de caisse est coché sur les rôles qui avaient déjà accès au journal (section Finance), à l'administration (`canManageUsers`) et au comptable (`canPayBudget`) — résultat en base : **Admin** et **Comptable** l'ont, **ASSISTANT** non.
- **Verrou du journal de caisse** (règle d'or n° 2 : aucun argent ne sort sans validation de la DG) : nouveau droit « Saisir au journal de caisse (hors budget) » dans Paramètres > Rôles ; garde `requireCaisseUser()` (`lib/budgetAuth.ts`) sur `POST /api/cash-journal` (recettes, dépenses, transferts), `POST /api/cash-registers`, `PATCH /api/cash-registers/[id]`, `POST /api/cash-journal/recalculate` et les **dépenses** sur proforma (`POST /api/factures/[id]/paiements` type DEPENSE ; les encaissements clients restent ouverts). Ces routes n'avaient jusque-là aucun contrôle de droit. Côté écran, les boutons de saisie sont masqués sans le droit (journal de caisse, fiche proforma), avec la mention « Consultation seule ».
- **Solde contrôlé côté serveur** : `recordCashMovement` (`lib/cashJournal.ts`) refuse toute DEPENSE non couverte par le solde, sous verrou de la caisse — donc aussi la saisie manuelle et l'API d'intégration Camptrack sans proforma, qui ne vérifiaient rien. Les transferts vérifient la caisse source (`assertSoldeSuffisant`). Erreur « Solde insuffisant… » renvoyée en 400 (et non 500).
- **Moyen de paiement prévu par ligne** (section 4, point 1) : sélecteur par ligne dans le formulaire (« Principal (…) » par défaut), total par moyen sous le total, sur la fiche (demandé / accordé), dans l'impression et dans le rapport « Suivi budgétaire » (tableau et onglet Excel « Par moyen », colonne dans le détail). La dépense pré-sélectionne le moyen de la ligne ; la correction de ligne permet d'en changer. Libellés communs dans `lib/budgetTypes.ts` (`MODE_PAIEMENT_OPTIONS`, `modePaiementLabel`, `totauxParModePaiement`). Ajout de **Carte bancaire**.
- **Budget de campagne signé par la DG** (section 4, points 2-3) : bouton **Imprimer** sur la fiche (PDF `lib/pdf/budgetPdf.ts` : lignes, moyens, total par moyen, cadres de signature Préparé par / Vérifié comptable / Approuvé Direction générale) ; nouveau type de document « Budget signé (DG) » ; un budget **CAMPAGNE** ne peut avoir aucune ligne accordée (Tout valider, Accorder, Ajuster) tant que ce scan n'est pas joint (`refusBudgetSigneManquant`, `lib/budgetSuivi.ts`). Les documents peuvent désormais être ajoutés pendant la validation.
- **Justificatifs à 24 h ouvrées** (section 7) : `lib/justificatifs.ts` (délai lundi-vendredi, heure du Bénin) ; colonne « Justificatif reçu : Oui / Non », échéance affichée, dépense **en rouge** une fois le délai dépassé ; compteur « dont N en retard » sur la fiche et dans la liste des budgets. **État du soir** : `POST /api/integration/rapports/justificatifs-manquants` (clé d'intégration) envoie à la DG (comptables en copie) la liste des dépenses sans justificatif, les retards en tête ; rien n'est envoyé s'il n'en manque aucun ; `?dryRun=1` pour contrôler sans envoyer.
- **Nommage des pièces** (section 7) : les pièces de budget sont nommées `date_campagne_document_montant` (ex. `2026-11-12_BIIC-DB-2026-0012_Preuve-paiement_350000F.pdf`, client de la proforma + numéro du budget) — `lib/uploadDemandeBudget.ts`.
- **Fichiers protégés** : `middleware.ts` couvre désormais `/Upload/*` — un fichier déposé (justificatif, état, bon…) n'est plus servi qu'à un utilisateur connecté (vérifié : 307 vers la connexion sans session ; le logo public reste accessible).

**Erreurs rencontrées & solutions**
- Fichiers en fins de ligne Windows (CRLF) : remplacements faits par un petit script qui les conserve.
- `prisma generate` : EPERM (moteur verrouillé par `next dev`) — types bien générés ; redémarrer `next dev`.
- Une commande de test lancée avec `cat >` sans entrée a bloqué le terminal → arrêtée, relancée correctement.

**Tests**
- Nouveau scénario en base, transaction annulée : 15/15 (dépense manuelle > solde refusée, dépense = solde acceptée, caisse vide refusée pour `recordCashDepense` et les transferts, recette toujours possible, solde cohérent ; CAMPAGNE sans scan refusée, un devis ne suffit pas, scan signé → accepté ; PONCTUEL non concerné, enum CARTE ; moyen par ligne ; total par moyen ; nommage) — rien enregistré.
- Non-régression : 37/37 (base) et 89/89 (sans base). `tsc` et `lint` OK.

**À tester / points d'attention**
- Redémarrer `next dev` (nouveau moteur Prisma).
- **Paramètres > Rôles** : vérifier le droit « Saisir au journal de caisse » — cocher le rôle de la caissière (Mme Dolorès) s'il n'est ni Admin ni Comptable ; décocher Admin si la DG ne doit pas saisir elle-même.
- **Caisses à solde négatif** : toute sortie y est maintenant refusée jusqu'à un approvisionnement (y compris les paiements Camptrack envoyés sans proforma, qui reçoivent un 400 et n'enregistrent rien côté Camptrack).
- **Crontab du serveur** : ajouter l'état du soir, par ex. `0 19 * * 1-5 curl -s -X POST -H "Authorization: Bearer $INTEGRATION_API_KEY" https://<domaine>/api/integration/rapports/justificatifs-manquants` (à côté de la clôture mensuelle).
- Budget CAMPAGNE : Imprimer → signer → « Joindre le budget signé » → les boutons Accorder / Tout valider se débloquent.
- Liens vers des fichiers dans des e-mails existants : ils demandent désormais une connexion.

---

## 2026-11-14 (suite 3) — Budgets : validation ligne par ligne, correction ou retrait par le demandeur

**Demande / Contexte**
L'admin veut valider un budget **ligne par ligne** ; le bouton « Valider » existant devient « tout valider d'un coup ». Une ligne non validée n'est pas refusée définitivement : le demandeur la **corrige** selon le commentaire laissé (elle repart en validation) ou la **retire** du budget, pour que le budget puisse passer entièrement validé. Décisions confirmées : montant ajustable **à la baisse** par le valideur ; une ligne accordée est **dépensable immédiatement** (validation partielle).

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261114200000_budget_validation_par_ligne` (écrite à la main faute d'accès à Supabase au moment de la génération, puis vérifiée : `migrate diff` base ↔ schéma = migration vide) : enum `StatutLigneBudget` (EN_ATTENTE, ACCORDEE, A_CORRIGER, RETIREE) ; `DemandeBudgetLigne.statutValidation / montantAccorde / decideParEmail / decideAt / motifDecision` (`montant` = montant **demandé**) ; statut budget `VALIDATION_PARTIELLE` ; actions d'historique `LIGNE_ACCORDEE / LIGNE_A_CORRIGER / LIGNE_CORRIGEE / LIGNE_RETIREE`. Reprise : les lignes des budgets déjà validés sont ACCORDEE (vérifié : 4 lignes VALIDEE → ACCORDEE, 4 autres EN_ATTENTE) — aucun changement pour l'existant.
- `lib/budgetSuivi.ts` : `montantAccordeLigne` (ACCORDEE → accordé ou demandé ; sinon 0) remplace `ligne.montant` partout où il sert de plafond (`getLigneDisponible`, `getBudgetTotaux`, `recalculerStatutBudget`) ; `majStatutApresDecision` (toutes retirées → REJETEE ; plus rien à décider → VALIDEE puis EN_COURS / PAYEE si déjà dépensé ; ≥ 1 accordée → VALIDATION_PARTIELLE ; sinon SOUMISE ; recalcule `montantTotal` demandé hors lignes retirées) ; `retirerLignesNonAccordees` (clôture).
- Nouvelles routes : `POST /api/demandes-budget/[id]/lignes/[ligneId]/decider` (valideur, même matrice `refusValidation` : ACCORDER au demandé ou à un montant réduit avec motif, jamais plus ; CORRIGER avec motif, qui ouvre aussi le fil de commentaires de la ligne et prévient le demandeur) et `PATCH /api/demandes-budget/[id]/lignes/[ligneId]` (demandeur ou comptable, ligne A_CORRIGER : MODIFIER → EN_ATTENTE + notification aux valideurs ; RETIRER → RETIREE ; réponse facultative ajoutée au fil).
- Routes modifiées : `valider` = « tout valider » (accorde les lignes EN_ATTENTE, garde les décisions déjà prises, refusé tant qu'une ligne est à corriger) ; `rejeter` aussi en validation partielle si aucune dépense ; `depenses` (validation partielle acceptée, ligne ACCORDEE uniquement, interdite à celui qui a accordé la ligne) ; `depassements` (ligne ACCORDEE uniquement) ; `cloturer` + clôture automatique (validation partielle incluse, lignes non accordées retirées) ; `documents` ; liste (plafond = accordé, compteur « lignes à corriger ») ; rapport « Suivi budgétaire » (lignes accordées seulement, colonne Demandé en plus) ; reconduction (reprend le montant accordé, ignore les lignes retirées).
- E-mails : tableau des lignes avec statut / montant accordé / motif ; nouvelles notifications « ligne à corriger » (demandeur) et « ligne corrigée » (valideurs compétents).
- Interface : fiche budget — colonnes Demandé / Accordé, pastille par ligne (En attente, Accordée, Accordée partiellement, À corriger, Retirée), boutons **Accorder / Ajuster / Demander une correction** pour le valideur, **Modifier la ligne / Retirer du budget** pour le demandeur, bandeau « N ligne(s) à corriger », avancement dans la carte de validation (« Tout valider » grisé tant qu'une ligne est en correction), synthèse « Accordé … sur … demandés » ; badge « Validation partielle » ; filtre de statut dans la liste. Composants `components/budget/BudgetLigneDecisionDialog.tsx` et `BudgetLigneCorrectionDialog.tsx`.

**Erreurs rencontrées & solutions**
- Supabase injoignable pendant `migrate diff` → SQL écrit à la main au format Prisma, appliqué dès le retour de la connexion, puis contrôle d'écart nul.
- `prisma generate` : EPERM (moteur verrouillé par `next dev` lancé pour les tests) — types bien générés ; redémarrer `next dev` pour charger le nouveau moteur.
- Le fichier de test en base avait été ré-encodé par PowerShell (`Get-Content`/`Set-Content` : accents abîmés, BOM, CRLF) → réécrit proprement ; à l'avenir, ne pas modifier ces fichiers via PowerShell.
- `next build` non lancé (serveur de dev actif sur `.next`) ; `tsc` + `lint` OK.

**Tests**
- Sans base : 89/89 (dont validation ligne par ligne : montant accordé, SOUMISE → VALIDATION_PARTIELLE → VALIDEE, correction avec recalcul du total demandé, retrait, tout retiré → REJETEE).
- En base, transaction annulée : 37/37 (dont lignes EN_ATTENTE par défaut, verrou de toutes les lignes, plafond de 7 000 sur une ligne ajustée, retrait → VALIDEE avec total recalculé, clôture qui retire les lignes non accordées) — `ROLLBACK` vérifié.

**À tester / points d'attention**
- Redémarrer `next dev` (nouveau moteur Prisma).
- Scénario manuel : budget de 3 lignes → accorder la 1re (statut « Validation partielle », Dépense possible dessus) ; ajuster la 2e (10 000 → 7 000, motif) ; demander une correction sur la 3e → le demandeur reçoit l'e-mail, voit le bandeau, modifie la ligne → elle revient « En attente » → l'accorder → budget « Validé ». Variante : le demandeur retire la ligne → budget « Validé » sans elle.
- « Tout valider » sur un budget dont une ligne est à corriger → refusé avec message ; « Rejeter » refusé si des dépenses ont déjà été faites en validation partielle.
- Le valideur d'une ligne ne peut pas en enregistrer les dépenses (séparation des tâches, maintenant aussi au niveau de la ligne).

---

## 2026-11-14 (suite 2) — Budgets : tests, audit et corrections de sécurité (envois de fichiers, verrou de caisse)

**Demande / Contexte**
Tester les Lots 1 à 3 puis auditer le module budget. Aucune base de test locale (ni Docker ni Postgres sur le poste) : seule la base Supabase de production est disponible → tests sans base (base simulée en mémoire) et scénario réel en base **dans une transaction annulée** (accord de l'utilisateur). Corrections retenues par l'utilisateur : points 1 à 8 de l'audit ; le point 9 (demandeur ≠ payeur) n'est pas appliqué.

**Tests**
- `next build` : OK. Logique sans base : 71/71 (matrice de validation, seuils 80/100 %, règles par type, prévu/consommé/reste, dépassements, annulation, statuts, clôture automatique, unicité, noms de fichiers, mois acceptés). Scénario réel en base, transaction annulée : 27/27 (journal de caisse, solde insuffisant, paiement sur proforma, filtres de liste, dépassement, contre-écriture, marge neutralisée, exclusion au dashboard, clôture automatique, rapport) — `ROLLBACK` vérifié, journal de caisse inchangé. Les scripts de test sont dans le dossier temporaire de la session (non versionnés).
- Non testé ici : les écrans et les routes protégées par Clerk (pas de navigateur dans la session) → test manuel.

**Modifications apportées (corrections de l'audit)**
1. **Envois de fichiers** — nouveau `lib/uploadSecurity.ts` (`safeUploadFileName`, `assertAllowedUpload`, liste blanche pdf / images / Word / Excel / OpenDocument / csv / txt ; images seules pour les photos produit et le logo). Faille vérifiée : un nom `../../../x` était écrit hors du dossier d'upload, et un `.html` pouvait être envoyé puis ouvert dans l'aperçu (iframe, même origine). Appliqué à **tous** les envois : `lib/uploadDemandeBudget.ts`, `uploadFournisseurDocument.ts`, `uploadProduitFournisseur.ts`, `uploadFactureFournisseur.ts`, routes `cash-journal/[id]/upload`, `factures/[id]/paiements` (+ `upload-proof`), `factures/[id]/upload`, `entreprise/logo`. Contrôle fait **avant** toute écriture en base là où le fichier était enregistré après (paiement proforma, création / re-soumission de demande via `assertTypedAttachmentsAllowed`, création de produit fournisseur) : un fichier refusé ne laisse jamais un paiement ou une demande à moitié enregistré (sinon risque de double saisie). Refus → 400 avec message.
2. **Verrou de caisse** — `lockCashRegister` (`SELECT … FOR UPDATE`) dans `lib/cashJournal.ts`, appelé par `recordCashMovement`, `recordCashDepense` (avant la lecture du solde), les transferts entre caisses (deux caisses, par id croissant) et l'encaissement d'une proforma. Deux écritures simultanées sur une même caisse ne peuvent plus partir du même solde.
3. Un admin **demandeur d'un budget** ne peut plus approuver les dépassements de ce budget (serveur + interface).
4. Un budget mensuel ne peut viser qu'un mois en cours ou à venir (ou le mois précédent pendant les 5 jours de grâce) — `moisMensuelAccepte` dans `lib/budgetSchema.ts`, `min` sur le sélecteur de mois.
5. À la clôture (manuelle ou automatique), les dépassements en attente sont refusés automatiquement (« Budget clôturé »), avec trace — `refuserDepassementsEnAttente`.
6. Date de dépense bornée : pas dans le futur, pas avant la validation du budget (tolérance 1 jour).
7. `GET /api/cash-registers` réservé au comptable (droit « Enregistrer les dépenses ») ou à la section Finance ; client Prisma partagé au lieu d'un `new PrismaClient()`.
8. Numérotation `DB-AAAA-NNNN` : plus grand numéro de l'année + 1 (au lieu d'un comptage) et nouvel essai en cas de collision (P2002).

**Erreurs rencontrées & solutions**
- ⚠️ **Incident local** : la 2e compilation `next build` de la journée a **vidé des paquets de `node_modules`** (`next`, `react`, `react-dom`, `typescript`…). Cause : avec `output: "standalone"` sous Windows + pnpm, `.next/standalone/node_modules` contient des **liens symboliques vers les vrais paquets**, et le nettoyage de `.next` au début d'une compilation les a suivis. Réparé par `pnpm install --frozen-lockfile --force` (rien retéléchargé, magasin pnpm intact), puis `.next/standalone` supprimé avec `cmd /c rmdir /s /q` (supprime les liens sans toucher aux cibles — vérifié sur un dossier de test). Sans effet sur le VPS (Linux).
- Scripts de modification : `\s` perdu dans un heredoc bash → scripts placés dans des fichiers ; tous les remplacements « tout ou rien » (aucun fichier écrit si un motif manque).
- `pnpm install` : EPERM tant que le dossier courant de la session était dans le paquet à réinstaller.

**À tester / points d'attention**
- **En local, ne jamais relancer `next build` sans d'abord supprimer `.next\standalone` avec `cmd /c rmdir /s /q .next\standalone`**, sinon les paquets sont de nouveau vidés.
- Envoyer un PDF / une photo comme justificatif → accepté ; un `.html` ou `.svg` → refusé avec message clair, sans demande ni paiement créé.
- Encaissements et dépenses : fonctionnement inchangé ; deux opérations simultanées sur la même caisse passent l'une après l'autre.
- Fichiers déjà envoyés avant la correction : non modifiés (contrôle à faire manuellement si besoin dans `public/Upload`).
- Recommandations non appliquées : demandeur ≠ payeur (point 9), plafond ou alerte sur les dépenses sans justificatif (10), accès au rapport sans la page Tableau de bord (11).

---

## 2026-11-14 (suite) — Budgets : reconduction, unicité et clôture des mensuels, catégories, rapport de suivi (Lot 3)

**Demande / Contexte**
Dernier lot du plan budget : faciliter l'élaboration des budgets (reprendre le mois précédent), empêcher les doublons de budget mensuel, clôturer automatiquement les mensuels en fin de mois, normaliser les catégories de dépense et offrir un rapport « prévu vs réalisé » dans Rapports.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261114100000_budget_categories_depense` (appliquée) : enum `CategorieDepense` (carburant, transport, loyer & charges, téléphone & internet, fournitures, équipement, entretien, impression, prestations, personnel, restauration, autre) et `DemandeBudgetLigne.categorie` (nullable : les lignes existantes restent « Non catégorisé »).
- `lib/budgetTypes.ts` : libellés des catégories (`CATEGORIE_DEPENSE_LABELS`, `categorieLabel`). `lib/budgetSchema.ts` : catégorie **obligatoire** sur chaque ligne d'une nouvelle demande ou d'une re-soumission.
- `lib/budgetSuivi.ts` :
  - `budgetMensuelExistant` : un seul budget mensuel par service et par mois (les demandes rejetées ne comptent pas) → 409 à la création ou à la re-soumission, avec le numéro du budget existant ;
  - `cloturerBudgetsMensuelsEchus` : clôture des mensuels VALIDEE/EN_COURS dont le mois est fini depuis plus de **5 jours** (`JOURS_GRACE_CLOTURE_MENSUELLE`, laisse le temps de saisir les derniers reçus), journalisée dans l'historique (« Clôture automatique »). Idempotente (`updateMany` conditionnel) ; déclenchée à l'ouverture de la liste des budgets et avant chaque dépense.
- Nouvelle route `POST /api/integration/budgets/cloture-mensuelle` (clé `INTEGRATION_API_KEY`, déjà exclue de Clerk) : même clôture, à appeler par une tâche planifiée quotidienne si on veut ne pas dépendre de l'ouverture de la liste.
- Reconduction : `GET /api/demandes-budget/[id]/reconduction` renvoie les données de préremplissage (mêmes lignes et catégories, mois suivant pour un mensuel, proformas non reprises pour une campagne) et, pour chaque ligne, le prévu / plafond / réalisé du budget d'origine. Page `budget/nouvelle-demande?depuis=<id>` (boundary `Suspense` pour `useSearchParams`) ; bouton « Reconduire au mois suivant » (mensuel) / « Dupliquer » (autres types) sur la fiche. La nouvelle demande repasse par le circuit normal de validation.
- Formulaire : colonne « Catégorie » par ligne ; en reconduction, rappel « Précédent : X prévu, Y dépensé » sous chaque montant (en orange si le dépensé a dépassé le prévu).
- Rapport « Suivi budgétaire » (`/dashboard/rapports/suivi-budgetaire`, carte dans Rapports à la place de « Frais supplémentaires — bientôt ») : API `GET /api/rapports/suivi-budgetaire` (réservée aux rôles du circuit budget), filtres mois début/fin (6 derniers mois par défaut), type, service, catégorie ; indicateurs prévu / réalisé / écart / taux ; graphique prévu vs réalisé par mois ; tableaux par service et par catégorie ; détail ligne à ligne ; export Excel 4 onglets (par mois, par service, par catégorie, détail).

**Erreurs rencontrées & solutions**
- `zod` v4 : `nativeEnum(…, { errorMap })` n'existe plus → `{ message }`.
- Scripts de modification : fichiers en CRLF, les motifs multi-lignes ne correspondaient pas → normalisation `\r\n` ↔ `\n` avant/après remplacement.

**À tester / points d'attention**
- Créer un 2e budget mensuel pour le même service et le même mois → refus avec le numéro de l'existant.
- Reconduire un mensuel d'octobre → formulaire prérempli pour novembre, avec le dépensé d'octobre rappelé sous chaque ligne.
- Un mensuel d'octobre encore ouvert le 6 novembre → clôturé à l'ouverture de la liste, entrée « Clôture automatique » dans son historique ; une dépense sur ce budget est alors refusée.
- Rapport : vérifier les totaux par service / catégorie et l'export Excel. Les budgets payés avec l'ancien circuit sont comptés avec réalisé = prévu (signalé dans le rapport).
- Re-soumettre une ancienne demande rejetée impose désormais de choisir une catégorie par ligne.
- Optionnel : planifier l'appel quotidien de `/api/integration/budgets/cloture-mensuelle` sur le serveur.

---

## 2026-11-14 — Budgets : dépassements, journal d'audit, annulation par contre-écriture, alertes (Lot 2)

**Demande / Contexte**
Suite du plan budget : quand une ligne est épuisée, pouvoir demander un dépassement approuvé par l'admin ; tracer chaque action (qui, quand, quoi) ; séparer les tâches (qui valide un budget n'en enregistre pas les dépenses) ; annuler une dépense sans jamais la supprimer ; alerter à 80 % et 100 % de consommation d'une ligne. Code écrit le 2026-11-10 et commité sur la branche `feature/budgets` (`99c9572`), migration appliquée et vérifiée le 2026-11-14.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261110150000_budget_depassements_historique_annulation` :
  - modèles `BudgetDepassement` (ligne, montant, motif, statut EN_ATTENTE/APPROUVE/REJETE, demandeur, décideur) et `BudgetHistorique` (journal d'audit, enum `ActionBudget`) ;
  - `BudgetDepense` : `annuleeAt`, `annuleeParEmail`, `motifAnnulation`, `contreEcritureId` (2e relation vers `CashJournal`, d'où les relations nommées `BudgetDepenseEcriture` / `BudgetDepenseContreEcriture`) ;
  - reprise SQL de l'historique des demandes existantes (création, validation, rejet, dépenses, clôture, ancien circuit « payée »).
- `lib/budgetSuivi.ts` (nouveau) : `getLigneDisponible` (plafond = prévu + dépassements approuvés, consommé = dépenses non annulées — jamais stockés), `getBudgetTotaux`, `recalculerStatutBudget` (VALIDEE / EN_COURS / PAYEE, ne rouvre jamais un budget clôturé ni une demande de l'ancien circuit), `logBudget`, `seuilsFranchis` (80/100 %).
- API :
  - `[id]/depenses` : contrôle du reste sur le plafond avec dépassements, refus si l'utilisateur a validé ce budget, écriture au journal d'audit, alertes email 80/100 % hors transaction ;
  - `[id]/depenses/[depenseId]/annuler` (nouveau, admin) : contre-écriture RECETTE dans la même caisse, Paiement DEPENSE négatif **sans écriture de caisse** sur la proforma (neutralise la marge sans être compté comme CA), dépense marquée annulée, statut recalculé ;
  - `[id]/depassements` (nouveau, comptable ou demandeur, une seule demande en attente par ligne) et `[id]/depassements/[depassementId]/decider` (nouveau, admin, jamais sur sa propre demande de dépassement) ;
  - journal d'audit ajouté à création, re-soumission (les commentaires des lignes recréées y sont recopiés pour ne pas être perdus), validation, rejet, clôture, documents, justificatif ;
  - liste : plafond effectif, consommé hors annulations, compteur et filtre « dépassement en attente ».
- Reporting : `lib/dashboardReporting.ts` (`BUDGET_ANNULATION_SELECT`, `isEcritureBudgetAnnulee`) appliqué à `app/api/dashboard/route.ts` et au rapport hebdomadaire — une dépense annulée et sa contre-écriture sont exclues des « Dépenses » et des « Autres mouvements ». La courbe du solde réel n'est pas touchée (le couple s'y annule naturellement).
- E-mails (`lib/email/demandeBudget.ts`) : demande de dépassement (admins), décision (demandeur du dépassement + du budget), alerte de consommation (demandeur + admins), dépense annulée (demandeur + comptables).
- UI : fiche budget (plafond avec dépassements, boutons Dépense / Dépassement par ligne, carte Dépassements avec Approuver/Refuser, dépenses annulées barrées avec motif et n° de contre-écriture, bouton Annuler pour l'admin, carte Historique), liste (barre sur le plafond effectif, filtre). Composants `components/budget/BudgetDepassementDialog`, `BudgetDepassementsCard`, `BudgetAnnulationDialog`, `BudgetHistoriqueCard`.

**Erreurs rencontrées & solutions**
- `prisma migrate dev --create-only` refuse de tourner en non-interactif à cause de l'avertissement d'index unique → SQL généré avec `prisma migrate diff --from-schema-datasource … --to-schema-datamodel … --script`, puis réécrit sans BOM (PowerShell `Out-File` en ajoute un).
- Supabase injoignable (P1001) au moment du déploiement de la migration → appliquée ensuite ; `migrate status` confirme « Database schema is up to date ».
- Le 2026-11-11, le travail était sur `feature/budgets` mais la session a repris sur `review_code` (commits « REBUILD »), où les fichiers budget semblaient avoir disparu → rien de perdu, retour sur `feature/budgets`. ⚠️ Cette branche n'est pas encore fusionnée dans `review_code` / `develop` / `main` : le code déployé en production n'a pas les budgets, alors que la base partagée a déjà les deux migrations (sans conséquence : Prisma ignore les colonnes et tables qu'il ne connaît pas).

**À tester / points d'attention**
- **Rôles toujours pas configurés** (vérifié le 2026-11-14) : « ASSISTANT » n'a aucune case budget, et aucun rôle n'a « Enregistrer les dépenses » → personne ne peut enregistrer de dépense tant qu'un rôle Comptable n'est pas créé et coché.
- Scénarios : ligne de 10 000 consommée à 8 000 → alerte 80 % ; à 10 000 → alerte 100 % et bouton Dépense grisé ; demande de dépassement de 3 000 → l'admin approuve → reste 3 000, statut repasse EN_COURS ; un admin ne peut pas approuver son propre dépassement ; annulation d'une dépense sur un budget Campagne → recette compensatoire dans la caisse, paiement négatif dans la proforma, marge du dashboard revenue à l'état d'avant ; dépense refusée pour l'utilisateur qui a validé le budget.
- Le Paiement négatif d'annulation apparaît dans la liste des paiements de la proforma : vérifier que l'affichage du montant négatif y reste lisible.

---

## 2026-11-10 — Budgets : types, suivi par ligne lié au journal de caisse, droits par rôle (Lot 1)

**Demande / Contexte**
Refonte du module budget : distinguer des types de budget (mensuel par service, ponctuel, campagne, tiers), suivre la consommation ligne par ligne (ex. essence prévu 10 000, utilisé 5 000 → reste 5 000), lier chaque dépense au journal de caisse avec choix de la caisse, permettre à l'admin et au comptable de commenter les lignes, et ajouter un niveau de validation « Assistant-Direction » (tout sauf les budgets mensuels, sous un plafond). Plan validé en 3 lots ; ce lot = socle. Lots 2 (dépassements, journal d'audit, annulation par contre-écriture, alertes 80/100 %) et 3 (reconduction mensuelle, rapport de suivi budgétaire) restent à faire.

**Modifications apportées**
- `prisma/schema.prisma` + migration `20261110103515_budget_types_depenses_commentaires` (appliquée) :
  - enum `TypeBudget` (MENSUEL, PONCTUEL, CAMPAGNE, TIERS) ; statut `EN_COURS` ; `DemandeBudget.type` (défaut PONCTUEL pour l'existant), `periodeMois`, `clotureeAt`, `clotureeParEmail` ;
  - nouveaux modèles `BudgetDepense` (dépense réelle sur une ligne, `cashJournalEntryId` unique → toujours une écriture de caisse, `invoiceId` si budget lié à une proforma, `sansJustificatif` + motif) et `BudgetCommentaire` (par ligne) ; `DemandeBudgetAttachment.depenseId` ;
  - `Role.canValidateBudgetMensuel` / `canValidateBudget` / `canPayBudget` ; `EntrepriseConfig.plafondValidationDeleguee` (défaut 500 000) ;
  - reprise : les rôles `canManageUsers` reçoivent les deux droits de validation.
- `lib/budgetAuth.ts` réécrit : droits lus sur le rôle en base (`getBudgetCapabilities`), matrice `refusValidation` (mensuel ou > plafond → admin ; sinon validation déléguée ; jamais sa propre demande), `getBudgetRecipients` pour les emails. **Les variables `BUDGET_ADMIN_EMAILS` / `BUDGET_COMPTABLE_EMAILS` ne sont plus lues** (y compris `lib/email/commandeFournisseur.ts`).
- `lib/paiements.ts` : nouvelle `recordCashDepense` (contrôle de solde + `recordCashMovement` existant) ; `recordDepensePaiement` s'appuie dessus (comportement inchangé).
- `lib/budgetSchema.ts` (validation partagée création / re-soumission, règles par type) ; `lib/budgetTypes.ts` (libellés client).
- API : `demandes-budget` (GET filtres type/mois/sans justificatif + consommé ; POST type), `[id]` (dépenses, commentaires), `valider` / `rejeter` (matrice), `resoumettre`, `me-role` (capacités ; `isAdmin`/`isComptable` gardés pour les écrans fournisseurs), `documents` (justificatif ajouté après coup via `depenseId`) ; nouvelles routes `[id]/depenses` (transaction : verrou de ligne, contrôle du reste, écriture de caisse, paiement DEPENSE sur la proforma si liée, statut EN_COURS/PAYEE), `[id]/cloturer`, `[id]/commentaires` (ouverture réservée admin/comptable, réponses ensuite), `budget-config` (plafond, admins uniquement), `GET /api/cash-registers`. Route `[id]/payer` supprimée.
- UI : `DemandeBudgetForm` (choix du type, mois, règles), liste `budget/demandes` (type, filtres, barre consommé, compteur sans justificatif), fiche `budget/demandes/[id]` (prévu/consommé/reste par ligne, bouton Dépense, historique des dépenses avec pastille Justifiée / Sans justificatif, commentaires par ligne, clôture, validation selon la matrice), page Rôles (3 cases « Circuit budget » + plafond), nouveaux composants `components/budget/*`, badge `EN_COURS`.

**Erreurs rencontrées & solutions**
- `prisma migrate dev` : Supabase injoignable (P1001) juste après la création du fichier de migration → migration appliquée ensuite avec `prisma migrate deploy`.
- `prisma generate` : EPERM sur le moteur (DLL verrouillée par le serveur `next dev`) ; les types TypeScript ont bien été régénérés. **Redémarrer `next dev`** (puis `npx prisma generate`) pour charger le nouveau client.
- `tsc` : `getCurrentUserIdentity` encore utilisé par `app/api/fournisseurs/commandes/[commandeId]/route.ts` → conservé dans `lib/budgetAuth.ts`.
- Écart au plan : le plafond est réglé dans la page Rôles (route protégée `requireCanManageUsers`) plutôt que dans Paramètres entreprise, dont la route `PUT /api/entreprise` n'a aucun contrôle d'accès.

**À tester / points d'attention**
- **Configuration à faire dans Paramètres > Rôles avant usage** : il n'existe que 2 rôles (« Admin », 5 utilisateurs, et « ASSISTANT », 1 utilisateur). Cocher « Valider les budgets (hors mensuels) » sur ASSISTANT ; le comptable est dans le rôle Admin → créer un rôle « Comptable » avec « Enregistrer les dépenses » (sinon personne ne peut enregistrer de dépense, ou les 5 admins le pourraient). Un email de l'ancien `BUDGET_ADMIN_EMAILS` n'a pas de compte `User` : il n'a plus de droit budget.
- Scénarios : Assistant valide un ponctuel sous le plafond, refusé sur un mensuel / au-dessus du plafond / sa propre demande ; dépense 5 000 sur une ligne de 10 000 → reste 5 000, écriture DEPENSE dans la caisse choisie ; 6 000 ensuite refusé ; budget CAMPAGNE → dépense visible dans la proforma ; dépense sans fichier ni case cochée refusée ; commentaire impossible à ouvrir pour un demandeur.
- Non-régression : dépense sur proforma depuis `/facture/[id]` (refactor `recordCashDepense`).
- Les anciennes demandes PAYEE (ancien circuit) n'ont pas de dépenses : la fiche affiche leurs date/receveur comme avant.

---

## 2026-11-10 — Dashboard : "Recettes" basées uniquement sur les paiements de proforma

**Demande / Contexte**
L'utilisateur a signalé que les "Recettes" affichées sur le dashboard (StatCard, graphiques "Ce mois"/"Général", rapport trésorerie hebdomadaire) mélangeaient les vrais paiements de proforma avec les apports de caisse et les transferts entre caisses — faussant la lecture du chiffre d'affaires réel. Décisions confirmées : appliquer le filtre partout de façon cohérente (StatCard + graphiques + tableau "Lignes d'entrée"), garder une ligne distincte "Autres mouvements de caisse" pour la transparence, et laisser les "Dépenses" inchangées (pas de notion de CA côté dépenses).

**Diagnostic & solution**
Chaque ligne `CashJournal` créée pour un vrai paiement de proforma porte un lien `paiement.invoice` (via `recordPaiement`/l'ancienne logique inline). Les apports de caisse et les transferts n'ont jamais ce lien. La présence de `paiement.invoice` est donc un critère fiable et suffisant pour isoler le CA réel — plus robuste que l'ancienne détection par regex sur le libellé (`isInternalTransferIn`), qui ne couvrait que les transferts entre deux caisses toutes deux "visibles" et laissait passer apports et transferts non détectés.

**Modifications apportées**
- [app/api/dashboard/route.ts](app/api/dashboard/route.ts) : `getMonthView` et `getMonthlyEvolution` — le calcul des "recettes" (lignes, totaux, buckets jour/mois, détail du dialog au clic) ne retient plus que les `CashJournal` de type RECETTE avec `paiement.invoice` non nul. Les lignes RECETTE restantes (apports, transferts) sont désormais comptabilisées à part dans un nouveau total `autresMouvementsTotal` (+ `autresMouvementsLines` côté "Ce mois"), retourné par l'API. Import `isInternalTransferIn` retiré (devenu inutilisé pour les recettes ; `isInternalTransferOut` reste utilisé côté dépenses, inchangé).
- [app/api/rapports/tresorerie-hebdomadaire/route.ts](app/api/rapports/tresorerie-hebdomadaire/route.ts) : même traitement, `autresMouvementsTotal` ajouté à la réponse.
- [app/(main)/dashboard/page.tsx](app/(main)/dashboard/page.tsx) : onglet "Ce mois" — nouvelle 4e StatCard "Autres mouvements de caisse" (grille passée de 3 à 4 colonnes), sous-titre ajouté sur "Entrées du mois" précisant "CA réel, hors apports/transferts". Onglet "Général" — ligne d'info sous le graphique "Évolution CA vs Dépenses" affichant le total des autres mouvements sur 12 mois.
- [app/(main)/dashboard/rapports/tresorerie-hebdomadaire/page.tsx](app/(main)/dashboard/rapports/tresorerie-hebdomadaire/page.tsx) : même ligne d'info sous le graphique.
- `CashJournalLinesCard`/`MonthlyFluctuationChart`/`GlobalEvolutionChart`/`WeeklyTreasuryChart` : aucun changement de code nécessaire — ils affichent simplement les données déjà filtrées en amont par l'API.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Comparer "Entrées du mois" avant/après sur un mois contenant un apport de caisse connu : le montant doit baisser exactement du montant de l'apport, qui doit apparaître dans la nouvelle StatCard "Autres mouvements de caisse".
- Vérifier que le graphique "Évolution de la trésorerie (12 derniers mois)" (solde réel) n'a PAS changé — il doit continuer à inclure tous les mouvements (apports/transferts), sinon le solde reconstitué ne correspondrait plus aux caisses réelles.
- Vérifier que "Lignes d'entrée" (Ce mois) ne liste plus que des lignes avec un client — les apports de caisse n'y apparaissent plus (déplacés conceptuellement vers "Autres mouvements de caisse", visibles en détail uniquement dans /journal-caisse).
- "Dépenses" volontairement inchangées (toujours tous les décaissements réels, loyer/salaires inclus) — pas de régression attendue de ce côté.

---

## 2026-11-09 (suite 2) — Sidebar : section "Dashboard" dépliable (Tableau de bord + Rapports)

**Demande / Contexte**
L'utilisateur a demandé que "Tableau de bord" et "Rapports" soient regroupés dans une vraie section dépliable de la sidebar, sur le modèle de la section "Proforma" (qui regroupe "Facture proforma"/"Nouvelle Facture" sous un en-tête cliquable avec chevron), plutôt que deux liens affichés à plat sans regroupement visuel. Il a aussi demandé que ce regroupement soit pris en compte dans la gestion des pages/rôles.

**Modifications apportées**
- [components/app-sidebar.tsx](components/app-sidebar.tsx) : le bloc `dashboard` (jusque-là un `<SidebarMenu>` à plat avec un style de lien ad hoc, différent du reste de la sidebar) est remplacé par un `Collapsible` "Dashboard" (icône `BarChart`, chevron rotatif), contenant "Tableau de bord" et "Rapports" rendus via le composant `NavLink` déjà utilisé par toutes les autres sections (Proforma, Client, Fournisseurs, etc.) — cohérence visuelle et suppression d'un style en doublon. Variable `pathname` locale à `AppSidebar` supprimée (devenue inutilisée, `NavLink` gère son propre `usePathname()`).
- [lib/permissions.ts](lib/permissions.ts) : libellé de la clé de permission `dashboard` (utilisé dans l'écran `/parametres/roles`) précisé de "Tableau de bord" à "Tableau de bord & Rapports", pour que les administrateurs comprennent que cette unique case à cocher couvre aussi `/dashboard/rapports`. Aucun nouveau `PageKey` nécessaire : `resolvePageKeyFromPathname` fait déjà correspondre tout chemin commençant par `/dashboard` (donc `/dashboard/rapports` inclus) à la clé `dashboard` existante — le contrôle d'accès fonctionnait déjà correctement pour la nouvelle page, seul le libellé manquait de clarté.

**Erreurs rencontrées & solutions**
- `next lint` a signalé `pathname` inutilisée dans `AppSidebar` après le remplacement du bloc dashboard par `NavLink` — supprimée.

**À tester / points d'attention**
- Vérifier visuellement que la section "Dashboard" se déplie/replie comme "Proforma", et que "Tableau de bord"/"Rapports" sont bien surlignés comme actifs sur leurs pages respectives.
- Dans `/parametres/roles`, vérifier que le nouveau libellé "Tableau de bord & Rapports" s'affiche correctement pour la case existante (pas de nouvelle case créée).
- Point de nuance à garder en tête (pas un bug) : la carte "Statistique proforma" dans Rapports pointe vers `/statistiques`, qui reste gérée par la permission "proforma" (pas "dashboard") — un rôle avec "dashboard" mais sans "proforma" verrait la carte mais pas la page derrière.

---

## 2026-11-09 (suite) — Page Statistiques déplacée vers le dashboard, renommée "Statistique proforma"

**Demande / Contexte**
L'utilisateur a demandé de déplacer la page `/statistiques` (jusque-là accessible depuis le menu "Facture proforma" de la sidebar) vers le dashboard, et de la renommer "Statistique proforma". Décisions confirmées : ajout d'une nouvelle carte active dans la page "Rapports" créée juste avant (plutôt qu'un nouvel onglet du dashboard), en conservant l'URL `/statistiques` inchangée (pas de redirection nécessaire).

**Modifications apportées**
- [components/app-sidebar.tsx](components/app-sidebar.tsx) : suppression de l'entrée "Statistiques" du menu "Facture proforma" (elle n'apparaît plus qu'via Dashboard → Rapports).
- [app/(main)/dashboard/rapports/page.tsx](app/(main)/dashboard/rapports/page.tsx) : nouvelle carte active "Statistique proforma" → `/statistiques`.
- [app/(main)/statistiques/page.tsx](app/(main)/statistiques/page.tsx) : titre `&lt;h1&gt;` corrigé de "Tableau de Bord" (copier-coller oublié, prêtait à confusion avec la vraie page `/dashboard`) à "Statistique proforma".

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier que `/statistiques` reste accessible (URL inchangée) et s'affiche correctement, uniquement via la nouvelle carte dans Dashboard → Rapports.
- Vérifier qu'aucun autre lien interne ne pointait spécifiquement vers l'ancienne entrée de sidebar supprimée.

---

## 2026-11-09 — Nouvelle sous-page "Rapports" (dashboard) : premiers rapports filtrables/exportables

**Demande / Contexte**
L'administratrice a demandé, à partir de captures d'écran d'une autre app (POS retail) listant de nombreux types de rapports, une sous-page du dashboard avec des cartes cliquables : chacune doit ouvrir un rapport filtrable (période) et exportable, avec graphique si pertinent. Elle a aussi explicitement demandé un "tableau de trésorerie semaine par semaine". Une analyse de faisabilité complète a d'abord été faite (mapping carte par carte entre l'app de référence — retail, avec stock/étiquettes/démarque — et le modèle métier réel de Proforma qui n'a pas ces concepts), puis l'utilisateur a demandé de démarrer sans attendre d'autres précisions.

**Modifications apportées**
- [lib/dashboardReporting.ts](lib/dashboardReporting.ts) (nouveau) : extraction des types partagés (`DetailClient`, `RecetteDetailLine`, `DepenseDetailLine`, `ProformaValideeDetailLine`) et des helpers de détection de virements internes (`isInternalTransferIn`/`isInternalTransferOut`), auparavant déclarés localement dans `app/api/dashboard/route.ts` — permet de les réutiliser dans le nouveau rapport hebdomadaire sans dupliquer la logique.
- [app/api/dashboard/route.ts](app/api/dashboard/route.ts) : importe désormais ces types/helpers depuis `lib/dashboardReporting.ts` au lieu de les redéclarer (pur refactor, aucun changement de comportement).
- [app/api/rapports/tresorerie-hebdomadaire/route.ts](app/api/rapports/tresorerie-hebdomadaire/route.ts) (nouveau) : même logique que la vue "Ce mois" (par jour)/"Général" (par mois) du dashboard, mais agrégée par semaine (lundi-dimanche, `date-fns` `eachWeekOfInterval`/`startOfWeek`), sur une période personnalisable (`?from=&to=`, 12 dernières semaines par défaut) — recettes/dépenses réelles de caisse + proformas validées/payées/soldées (règle `dateValidation ?? dateCreation` déjà établie), avec le détail ligne par ligne par semaine pour le dialog au clic.
- [components/dashboard/WeeklyTreasuryChart.tsx](components/dashboard/WeeklyTreasuryChart.tsx) (nouveau) : graphique en barres groupées (3 séries, clic → `DashboardDetailDialog`), réutilise exactement le pattern de `MonthlyFluctuationChart`/`GlobalEvolutionChart`.
- [app/(main)/dashboard/rapports/tresorerie-hebdomadaire/page.tsx](app/(main)/dashboard/rapports/tresorerie-hebdomadaire/page.tsx) (nouveau) : page du rapport — filtre de période (Calendar/Popover, pattern repris de `journal-caisse/export`), graphique, tableau avec totaux, export Excel (`xlsx`).
- [app/(main)/journal-caisse/export/page.tsx](app/(main)/journal-caisse/export/page.tsx) : ajout d'un graphique "Flux recettes/dépenses sur la période" (bucketing par jour des lignes déjà filtrées côté client, recharts) — cette page couvrait déjà filtre + tableau + export, il ne manquait que le graphique pour devenir la carte "Transactions journalières".
- [app/(main)/dashboard/rapports/page.tsx](app/(main)/dashboard/rapports/page.tsx) (nouveau) : grille de 8 cartes cliquables. 2 actives (Transactions journalières → `/journal-caisse/export`, Trésorerie hebdomadaire → nouvelle page) et 6 marquées "Bientôt disponible" (Ventes à percevoir, Achats fournisseurs, Frais supplémentaires, Rapport employés, Top produits & clients, Campagnes en cours) représentant la suite du périmètre analysé mais pas encore construite.
- [components/app-sidebar.tsx](components/app-sidebar.tsx) : nouvelle entrée "Rapports" dans la section Dashboard, sous "Tableau de bors", même permission (`canSeePage("dashboard", true)`).

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier que la page `/journal-caisse/export` s'affiche toujours correctement (non-régression) avec le nouveau graphique.
- Tester `/dashboard/rapports/tresorerie-hebdomadaire` : changer la période, vérifier le tableau/graphique/export, et le clic sur chaque barre (dialog avec client/proforma cliquables).
- Les 6 cartes "Bientôt disponible" sont volontairement non cliquables — à construire une par une sur demande, selon la priorité de l'utilisateur (analyse détaillée de faisabilité déjà faite pour chacune, voir échange précédent dans la conversation).
- "Campagnes en cours" dépend d'un appel réseau par proforma vers l'API Camptrack (`getCampagnesForProforma`) — prévoir de limiter le nombre de proformas interrogées en attendant un futur endpoint de liste groupée côté Camptrack.

---

## 2026-11-05 (suite) — Dashboard "Général" : graphique "Évolution CA vs Dépenses" (12 mois) + détail cliquable

**Demande / Contexte**
L'utilisateur a demandé, en plus de la 3e barre ajoutée à l'onglet "Ce mois" (entrée précédente), un graphique équivalent sur l'onglet "Général" du dashboard : un "Évolution CA vs Dépenses" agrégé par mois (pas par jour) sur les 12 derniers mois, avec les recettes réelles de caisse, les dépenses réelles de caisse, et le montant des proformas validées/payées/soldées par mois. Première version livrée sans clic-détail (non demandé explicitement) ; l'utilisateur a ensuite confirmé qu'il voulait bien le même clic-détail (client/proforma) que sur la barre "Ce mois", ici aussi.

**Modifications apportées**
- [app/api/dashboard/route.ts](app/api/dashboard/route.ts) :
  - Interfaces `DetailClient`/`RecetteDetailLine`/`DepenseDetailLine`/`ProformaValideeDetailLine` remontées au niveau du module (étaient locales à `getMonthView`) pour être réutilisées aussi par `getMonthlyEvolution`.
  - `getTresorerieSnapshot` : la requête `entries13Mois` inclut désormais `id`, `cashRegister.name` et la chaîne `paiement.invoice.{resteAPayer, client}` (comme `monthEntries` dans `getMonthView`), nécessaire pour construire le détail cliquable par mois.
  - `getMonthlyEvolution(now, entries13Mois, visibleIdsSet)` : construit désormais, en plus des sommes mensuelles, le détail ligne par ligne (`recettesDetail`/`depensesDetail`/`proformasValideesDetail`, avec client et reste à payer pour les recettes) pour chaque mois, ainsi qu'un `monthLabel` ("novembre 2026") utilisé comme titre du dialog.
- [components/dashboard/DashboardDetailDialog.tsx](components/dashboard/DashboardDetailDialog.tsx) : généralisé pour accepter un `periodLabel` déjà formaté (au lieu de calculer un format "jour" en interne) — fonctionne maintenant aussi bien pour une barre "jour" (Ce mois) qu'une barre "mois" (Général). Message "Aucune ligne ce jour-là" généralisé en "Aucune ligne sur cette période".
- [components/dashboard/MonthlyFluctuationChart.tsx](components/dashboard/MonthlyFluctuationChart.tsx) : adapté pour calculer et passer `periodLabel` (date du jour formatée) au lieu du champ `date` brut.
- [components/dashboard/GlobalEvolutionChart.tsx](components/dashboard/GlobalEvolutionChart.tsx) : ajout du `onClick` par barre (comme `MonthlyFluctuationChart`) et rendu de `DashboardDetailDialog`, réutilisant exactement le même composant/les mêmes types que la barre "Ce mois".
- [app/(main)/dashboard/page.tsx](app/(main)/dashboard/page.tsx) : ajout de `monthlyEvolution` au type `GlobalData`, et rendu de `<GlobalEvolutionChart>` juste après le graphique "Évolution de la trésorerie" existant, dans l'onglet "Général".

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier que les totaux mensuels de recettes/dépenses correspondent à ceux visibles ailleurs (ex. journal de caisse) pour quelques mois passés.
- Cliquer chacune des 3 barres d'un mois → vérifier le dialog (montant, liste, client cliquable vers `/client/{id}`, proforma cliquable vers `/facture/{id}`, reste à payer affiché uniquement pour les recettes).

---

## 2026-11-05 — Incident prod (migration manquante) + Dashboard : 3e barre "Proformas validées" avec détail cliquable

**Demande / Contexte**
Deux sujets traités dans la même session :
1. L'utilisateur a signalé une erreur en production (logs collés) lors de la création d'un bon de commande : `PrismaClientUnknownRequestError` / `22P03: incorrect binary data format in bind parameter 5`. Diagnostic : le commit de la veille (`quantite` `Int` → `Decimal`, voir entrée ci-dessous) était déjà déployé, mais la migration correspondante n'avait jamais pu être appliquée à la base Supabase (incident de connectivité documenté dans l'entrée précédente) — la colonne réelle était donc toujours `Int`, incompatible avec les valeurs `Decimal` envoyées par le code déployé. **Toute création de bon de commande était cassée en production.**
2. L'utilisateur a demandé d'ajouter, sur le tableau de bord admin (onglet "Ce mois"), une 3e barre au graphique Recettes/Dépenses représentant le montant des proformas validées dans le mois, avec un moyen de voir le détail (client, reste à payer) en interagissant avec chaque barre.

**Diagnostic & résolution de l'incident**
La base Supabase a été relancée par l'utilisateur en cours de session ; `npx prisma migrate deploy` échouait encore juste après (le pooler Supavisor met plus de temps à se resynchroniser que la base elle-même — erreurs `ENOTFOUND tenant/user ... not found` puis `P1001`), mais a fini par passer. La migration `20261104163341_quantite_decimal_commande_fournisseur`, en attente depuis la veille, a enfin été appliquée (en même temps que la nouvelle migration ci-dessous). Vérifié avec `npx prisma migrate status` → "Database schema is up to date!". Incident résolu.

**Modifications apportées (fonctionnalité dashboard)**
- [prisma/schema.prisma](prisma/schema.prisma) : nouveau champ `Invoice.dateValidation DateTime?` (nullable, pas de backfill possible — `historiqueModifications` n'a jamais été utilisé dans ce projet). Migration `20261105102511_add_date_validation_invoice` appliquée.
- [app/api/factures/[id]/route.ts](app/api/factures/[id]/route.ts) et [app/api/factures/[id]/upload/route.ts](app/api/factures/[id]/upload/route.ts) : `dateValidation` est désormais posée à `new Date()` au moment précis où le statut d'une proforma passe à `"Valider"` depuis un autre statut (dans les deux points d'entrée possibles de cette transition). Une proforma déjà validée, re-sauvegardée sans changer de statut, ne voit pas sa date réécrite.
- [app/api/dashboard/route.ts](app/api/dashboard/route.ts) (`getMonthView`) : nouvelle requête `prisma.invoice.findMany` ciblant les proformas aux statuts `Valider`/`Payer`/`Solde`, classées dans le mois via `dateValidation` si connue, sinon via `dateCreation` (cas des proformas validées avant l'ajout du champ). Le `dailyMap` par jour porte désormais, en plus des sommes `recettes`/`depenses`/`proformasValidees`, le détail ligne par ligne de chaque catégorie (`recettesDetail`/`depensesDetail`/`proformasValideesDetail`, avec client et — pour les recettes — le reste à payer de la proforma concernée) pour alimenter le nouveau dialog de détail.
- [components/dashboard/MonthlyFluctuationChart.tsx](components/dashboard/MonthlyFluctuationChart.tsx) : ajout d'une 3e barre "Proformas validées" (bleu `#3b82f6`), groupée à côté des 2 barres existantes (pas empilées). Chaque barre est désormais cliquable (`onClick` par série) et ouvre le nouveau dialog de détail plutôt qu'un simple survol (choix fait avec l'utilisateur : le survol seul ne permet pas des liens cliquables et ne fonctionne pas sur mobile).
- [components/dashboard/DashboardDetailDialog.tsx](components/dashboard/DashboardDetailDialog.tsx) (nouveau) : dialog affichant le montant total du jour pour la série cliquée et la liste des lignes concernées — client cliquable vers `/client/{id}` (même convention que `CashJournalLinesCard`), proforma cliquable vers `/facture/{id}`, reste à payer affiché uniquement pour les recettes.
- [app/(main)/dashboard/page.tsx](app/(main)/dashboard/page.tsx) : type `MonthData.fluctuation` mis à jour pour utiliser `DailyFluctuation` (importé du composant chart) au lieu du type inline précédent.

**Erreurs rencontrées & solutions**
Aucune côté code — `tsc --noEmit` et `next lint` propres. Côté infra : voir "Diagnostic & résolution de l'incident" ci-dessus.

**À tester / points d'attention**
- Valider une proforma aujourd'hui → vérifier qu'elle apparaît dans la barre bleue du jour avec son montant TTC, et que `dateValidation` est bien posée en base.
- Repérer une proforma déjà validée avant ce changement (donc `dateValidation` NULL) : doit apparaître dans le mois de sa `dateCreation`, pas disparaître.
- Cliquer chacune des 3 barres d'un jour avec des données → vérifier le contenu du dialog (montant, liste, liens client/proforma, reste à payer pour les recettes uniquement). Cliquer une barre à 0 ne fait rien (limite normale de Recharts, pas un bug).
- Sur une proforma qui repasse de "En Paiement"/"Soldée" à "Validée" (cas rare, via le script de recalcul), vérifier que `dateValidation` est bien ré-horodatée.

---

## 2026-11-04 (suite 3) — Upload de documents budget : échec sur mobile (fichiers volumineux)

**Demande / Contexte**
L'utilisateur a signalé que l'upload de documents dans le module "demandes de budget" fonctionne sans problème sur desktop, mais échoue sur mobile avec une erreur ressemblant à une erreur HTML.

**Diagnostic**
Aucune limite de taille de fichier n'était vérifiée ni côté client ni côté serveur pour les uploads du module budget, contrairement au module Fournisseurs (`components/fournisseurs/FournisseurDocuments.tsx` / `lib/uploadFournisseurDocument.ts`) qui applique déjà une limite de 10 Mo des deux côtés. Les photos prises à la caméra mobile (plusieurs Mo, parfois HEIC) dépassent probablement une limite du reverse-proxy du VPS (nginx `client_max_body_size`, non versionnée dans ce repo — déjà signalée comme hors de portée du code dans une entrée précédente de ce journal), qui renvoie alors une page d'erreur HTML (ex. 413) au lieu d'une réponse JSON. Le code frontend des 3 formulaires d'upload du module budget faisait `await res.json()` sur la réponse d'erreur sans vérifier le `content-type`, ce qui provoque une `SyntaxError` ("Unexpected token '<'...") en tentant de parser du HTML comme du JSON — correspondant exactement au symptôme "erreur HTML" décrit.

**Modifications apportées**
- [lib/uploadDemandeBudget.ts](lib/uploadDemandeBudget.ts) : ajout d'une limite de 10 Mo par fichier dans `saveDemandeBudgetFiles` (même convention que le module Fournisseurs), avec message d'erreur clair.
- [app/api/demandes-budget/route.ts](app/api/demandes-budget/route.ts), [app/api/demandes-budget/[id]/documents/route.ts](app/api/demandes-budget/[id]/documents/route.ts), [app/api/demandes-budget/[id]/payer/route.ts](app/api/demandes-budget/[id]/payer/route.ts), [app/api/demandes-budget/[id]/resoumettre/route.ts](app/api/demandes-budget/[id]/resoumettre/route.ts) : les blocs `catch` renvoyaient toujours "Erreur interne du serveur" pour toute erreur non-fs (donc auraient aussi masqué le nouveau message "fichier trop volumineux") — corrigés pour remonter `error.message` en plus de `describeFsError`, comme dans les routes Fournisseurs.
- [components/DemandeBudgetForm.tsx](components/DemandeBudgetForm.tsx), [components/DemandeBudgetAddDocumentsDialog.tsx](components/DemandeBudgetAddDocumentsDialog.tsx), [app/(main)/budget/demandes/[id]/page.tsx](app/(main)/budget/demandes/[id]/page.tsx) : ajout d'un contrôle de taille (10 Mo) au moment de la sélection du fichier (`toast.error` + réinitialisation de l'input si trop volumineux, avant même l'envoi réseau) sur les 3 inputs file concernés. Les 3 appels `await res.json()` sur une réponse en erreur vérifient désormais le `content-type` avant de parser, avec un message de repli explicite ("le fichier est peut-être trop volumineux") si la réponse n'est pas du JSON.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Tester sur mobile un upload avec une photo de plusieurs Mo : doit maintenant être bloqué immédiatement côté client avec un message clair ("dépasse la taille maximale autorisée (10 Mo)"), sans jamais atteindre le serveur.
- Si la limite réelle du reverse-proxy (nginx) est inférieure à 10 Mo, l'erreur HTML pourrait encore survenir pour des fichiers entre la limite nginx et 10 Mo — dans ce cas, le nouveau garde-fou content-type affichera au moins un message de repli compréhensible au lieu de planter silencieusement. À vérifier/ajuster la config nginx du VPS si le problème persiste sous 10 Mo.
- Le format HEIC (photos iPhone) n'est ni bloqué ni converti ; il est accepté tel quel (comme avant) — à surveiller si la prévisualisation de ces fichiers pose un problème distinct.

## 2026-11-04 (suite 2) — PDF du bon de commande : option d'inclure client/objet des proformas associées

**Demande / Contexte**
L'utilisateur a demandé à pouvoir afficher, pour chaque proforma associée à un bon de commande, le nom du client concerné et l'objet de la proforma — avec la possibilité de les masquer lors du téléchargement du PDF. L'affichage à l'écran (page de détail du bon de commande) montrait déjà ces deux informations ; seul le PDF (généré côté client avec `pdf-lib`) ne listait que les numéros de proforma, sans client ni objet, et sans aucune option de configuration.

**Modifications apportées**
- [app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx](app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx) :
  - `generatePDF` accepte désormais un 3ᵉ paramètre `{ includeClient, includeObjet }`. Le bloc "Proforma(s) associée(s)" liste maintenant une ligne par proforma (`NUMERO — Client · Objet`, les deux parties étant ajoutées seulement si leur option respective est activée et que la donnée existe), au lieu d'une seule ligne compacte listant juste les numéros.
  - Nouveaux states `includeClientPdf`/`includeObjetPdf` (par défaut tous les deux activés), passés à `generatePDF` depuis `handleDownloadPDF`.
  - Nouveau bouton d'options (icône `SlidersHorizontal`) à côté de "Télécharger PDF", visible uniquement s'il y a au moins une proforma associée : ouvre un `Popover` avec deux `Switch` ("Le client de la proforma associée" / "L'objet de la proforma associée") pour choisir ce qui doit apparaître dans le prochain PDF généré.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Télécharger le PDF d'un bon de commande ayant plusieurs proformas associées à des clients différents : vérifier que chaque ligne affiche le bon client/objet, et que désactiver un des deux interrupteurs le retire bien du PDF suivant.
- Vérifier le rendu quand une proforma associée n'a pas de client renseigné (ne doit pas planter, juste omettre cette partie de la ligne).
- Vérifier visuellement l'espacement du bloc "Proforma(s) associée(s)" dans le PDF avec un grand nombre de proformas associées (pas de gestion de saut de page dans ce générateur, comme avant).

## 2026-11-04 (suite) — Bon de commande : statut librement modifiable + champs Quantité/Mesure utilisables

**Demande / Contexte**
L'utilisateur a demandé que, sur les bons de commande fournisseur, le statut puisse être modifié librement (pas seulement par un admin), et a signalé un problème de saisie sur les champs Quantité/Mesure du formulaire de création (taper "50" ne gardait que "5", pas de décimales possibles, plafond apparent à 9).

**Modifications apportées**
- [components/fournisseurs/CommandeStatutControl.tsx](components/fournisseurs/CommandeStatutControl.tsx) : la règle `isAdmin && !isLocked` devient `!isLocked` — tout utilisateur (admin ou non) voit désormais le menu déroulant complet de statuts tant que le bon n'est pas `LIVREE`/`ANNULEE` (états finaux toujours verrouillés, comme avant). Suppression de la branche "Confirmer l'envoi" devenue inutile, et des imports (`Button`, `Send`) associés. La prop `isAdmin` reste dans l'interface (pour ne pas casser les 3 appelants) mais n'est plus utilisée pour cette logique.
- [app/api/fournisseurs/commandes/[commandeId]/route.ts](app/api/fournisseurs/commandes/[commandeId]/route.ts) : `PATCH` — suppression du blocage 403 "Seul un administrateur peut effectuer ce changement de statut" ; tout utilisateur authentifié peut désormais changer le statut. Import `isBudgetAdminEmail` retiré (plus utilisé dans ce fichier).
- Support des décimales pour "Quantité" (jusqu'ici entier, contrairement à Largeur/Hauteur déjà en `Decimal`) :
  - [prisma/schema.prisma](prisma/schema.prisma) : `LigneCommandeFournisseur.quantite` passe de `Int` à `Decimal @db.Decimal(10, 2)` (même convention que largeur/hauteur).
  - [app/api/fournisseurs/commandes/route.ts](app/api/fournisseurs/commandes/route.ts) et [app/api/fournisseurs/commandes/[commandeId]/route.ts](app/api/fournisseurs/commandes/[commandeId]/route.ts) : `quantite: z.number().int().min(1)` → `z.number().positive()` dans les deux schémas zod.
  - [lib/commandeFournisseurCalc.ts](lib/commandeFournisseurCalc.ts) : `computeLigne` enveloppe désormais `quantite` avec `Number(...)` avant les multiplications, par cohérence avec largeur/hauteur.
- Largeur d'affichage des champs numériques (trop étroits dans les modales, cause probable du symptôme "seul le premier chiffre reste visible/pris en compte") — dans les 3 formulaires [components/fournisseurs/NewCommandeForm.tsx](components/fournisseurs/NewCommandeForm.tsx), [components/CommandeFournisseurModal.tsx](components/CommandeFournisseurModal.tsx), [components/fournisseurs/EditCommandeFournisseurModal.tsx](components/fournisseurs/EditCommandeFournisseurModal.tsx) : ajout de `min-w-[70px]` sur l'input Qté et `min-w-[60px]` sur chacun des inputs L/H ; ajout de `step="0.01"` et `min="0.01"` (au lieu de `min="1"`) sur l'input Qté pour autoriser réellement la saisie de décimales.

**Erreurs rencontrées & solutions**
- `npx prisma migrate dev --name quantite_decimal_commande_fournisseur` a échoué de façon persistante (4 tentatives) : d'abord `FATAL: (ENOTFOUND) tenant/user ... not found`, puis `P1001: Can't reach database server at aws-0-eu-west-3.pooler.supabase.com:5432`. Contrairement à l'incident similaire déjà documenté plus haut (transitoire, résolu par une simple nouvelle tentative), celui-ci n'a pas pu être débloqué par retry — la base Supabase semble injoignable depuis cet environnement au moment de l'intervention. **La migration n'a donc pas pu être appliquée.**
- Contournement partiel : `npx prisma generate` (qui ne nécessite pas d'accès à la base, seulement au fichier `schema.prisma`) a été exécuté avec succès pour régénérer le client Prisma avec le nouveau type `Decimal`, ce qui a permis de vérifier que `npx tsc --noEmit` et `npx next lint` restent propres avec le code adapté.
- **Mise à jour 2026-11-05** : le code de ce changement étant déjà déployé en production sans la migration, toute création de bon de commande échouait réellement en prod (`22P03: incorrect binary data format in bind parameter 5`, confirmé par les logs serveur). Après redémarrage du projet Supabase par l'utilisateur, `npx prisma migrate dev --name quantite_decimal_commande_fournisseur` a enfin pu s'appliquer avec succès — voir l'entrée du jour pour les détails. Incident résolu.

**À tester / points d'attention**
- **IMPORTANT — action requise avant toute utilisation** : exécuter `npx prisma migrate dev` (ou `npx prisma migrate deploy` en production) dès que la base Supabase est de nouveau joignable, pour appliquer réellement le changement de colonne `quantite` (`Int` → `Decimal(10,2)`) en base. Sans cette migration, la base réelle a toujours une colonne `Int`, donc l'enregistrement d'une quantité décimale échouera encore côté serveur (erreur Prisma), même si le code applicatif est prêt.
- Une fois la migration appliquée : vérifier qu'une quantité décimale (ex. "2.5") se crée, s'affiche et se recharge correctement sur un bon de commande.
- Vérifier, en tant qu'utilisateur non-admin, qu'on peut désormais changer librement le statut d'un bon `BROUILLON`/`VALIDEE`, et que `LIVREE`/`ANNULEE` restent non modifiables.
- Vérifier que la saisie de "50" dans Qté (et dans L/H) fonctionne maintenant correctement visuellement, avec la largeur minimale ajoutée.

## 2026-11-04 — Correction : produit non pré-rempli lors de l'édition d'une proforma

**Demande / Contexte**
L'utilisateur a signalé que, lors de l'édition d'une proforma existante, la "désignation" d'une ligne de produit est bien pré-remplie, mais le sélecteur de produit (combobox) reste vide ("Sélectionner un produit") au lieu d'afficher le produit réellement associé.

**Cause identifiée**
Incohérence de nom de champ entre l'écriture et la lecture. Le champ Prisma de la clé étrangère produit sur `InvoiceProduit` s'appelle `productId` (`prisma/schema.prisma`). Les routes d'écriture (POST/PATCH) mappent correctement `produitId` (venant du client) vers `productId` (colonne Prisma). Mais `GET /api/factures/[id]` renvoyait l'objet Prisma brut, donc chaque ligne de `produits[]` n'exposait que `productId`, jamais `produitId` — alors que tout le frontend (type `Facture`, `ProduitCombobox value={p.produitId}`, filtre des produits inactifs) lit `produitId`. Résultat : le champ était `undefined` à la lecture, donc le combobox ne trouvait jamais de correspondance, bien que `designation` (même nom des deux côtés) s'affichait correctement.

**Modifications apportées**
- [app/api/factures/[id]/route.ts](app/api/factures/[id]/route.ts) : le handler `GET` mappe désormais chaque ligne de `produits` pour exposer `produitId` (alias de `productId`) avant de renvoyer la réponse JSON (`produits: facture.produits.map(p => ({ ...p, produitId: p.productId }))`).

**Erreurs rencontrées & solutions**
- `npx tsc --noEmit` a échoué avec `Cannot find module '.../typescript/bin/tsc'` (corruption connue de `node_modules` sur cette machine, déjà documentée plus haut dans cet historique) → résolu par `pnpm install --force`. Après réinstallation, `tsc --noEmit` et `next lint` sont propres.

**À tester / points d'attention**
- Ouvrir une proforma existante → "Modifier" → vérifier que chaque ligne de produit affiche bien le produit déjà sélectionné (et son prix), pas seulement la désignation.
- Vérifier aussi une ligne dont le produit a été désactivé depuis : il doit apparaître dans le combobox avec le badge "Inactif" au lieu d'être absent.
- Ce bug n'affectait que le mode édition (affichage du combobox) ; l'affichage en lecture seule (désignation, quantité, prix, montant) n'était pas impacté.

## 2026-11-02 — Produits en double autorisés sur une proforma + fiabilisation des toasts d'erreur

**Demande / Contexte**
L'utilisateur a signalé qu'il est actuellement impossible de sélectionner le même produit plusieurs fois lors de la création d'une proforma, et a demandé que ce soit désormais possible. Il a aussi demandé de revoir l'affichage des toasts d'erreur/succès, qui "ne s'affichent pas bien".

Analyse : aucune contrainte d'unicité en base (`InvoiceProduit` n'a pas de `@@unique([invoiceId, productId])`), et l'édition de facture n'imposait déjà aucune restriction — seule la création bloquait. Par ailleurs, le formulaire de création n'avait pas de callback d'erreur sur `handleSubmit` : toute validation zod échouée au niveau du tableau `produits` (dont l'ancien refine de doublon) restait **totalement silencieuse** pour l'utilisateur (aucun toast, aucun message visible) — c'est très probablement la cause du problème d'affichage des toasts signalé.

**Modifications apportées**
- [components/FactureForm.tsx](components/FactureForm.tsx) :
  - Suppression du `.refine()` qui empêchait les `produitId` dupliqués dans le schéma zod `produits` (garde uniquement `.min(1, "Au moins un produit est requis.")`).
  - Ajout d'un callback `onError` branché sur `handleSubmit(onSubmit, onError)` : affiche désormais un `toast.error(...)` dès qu'une validation du formulaire échoue (message spécifique du tableau `produits` si disponible, sinon message générique), pour que les erreurs ne soient plus jamais silencieuses.
- [app/api/factures/route.ts](app/api/factures/route.ts) (POST) : suppression du contrôle manuel `uniqueProduitIds` qui rejetait les produits dupliqués avec une erreur 400. Le contrôle "produitId requis pour chaque ligne" est conservé.
- [app/api/factures/[id]/route.ts](app/api/factures/[id]/route.ts) (PATCH) : en cas d'échec de validation zod, l'API renvoyait `{ error: validation.error.format() }` (objet imbriqué, pas une chaîne) — remplacé par `{ error: validation.error.issues.map(i => i.message).join(" ") }`, toujours une chaîne lisible exploitable par un toast.
- [app/(main)/facture/[id]/page.tsx](app/(main)/facture/[id]/page.tsx) : `handleUpdateFacture` affichait toujours un message générique figé ("Erreur lors de la mise à jour.") sans jamais lire le vrai message de l'API. Il lit désormais le corps JSON de la réponse d'erreur et affiche `data?.error` en priorité.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` propre ; vérification `next lint` en cours.

**À tester / points d'attention**
- Création de proforma : ajouter deux fois le même produit → la soumission doit désormais réussir.
- Création de proforma : soumettre sans aucune ligne de produit → un toast d'erreur clair doit apparaître (auparavant silencieux).
- Édition de facture : provoquer un échec de sauvegarde et vérifier que le toast affiche le vrai message d'erreur de l'API plutôt que le texte générique.
- Hors périmètre, signalé mais non traité : `components/AddEntryModal.tsx` (page journal-caisse) monte un second `<Toaster richColors />` en plus du Toaster global — doublon potentiel sur cette page précise, à corriger séparément si besoin.

## 2026-10-26 — Colonne "Client" sur les tableaux "Lignes d'entrée/sortie" du dashboard (onglet "Ce mois")

**Demande / Contexte**
L'utilisateur a demandé d'ajouter, dans l'onglet "Ce mois" du tableau de bord admin, une colonne affichant le nom du client concerné pour les lignes d'entrée et de sortie liées à une proforma.

**Modifications apportées**
- [app/api/dashboard/route.ts](app/api/dashboard/route.ts) : dans `getMonthView`, le `select` du `prisma.cashJournal.findMany` inclut désormais la relation `paiement.invoice.client` (id + nom). Le mapping vers `entreesLines`/`sortiesLines` ajoute un champ `client` (`{ id, nom } | null`) en remontant la chaîne `CashJournal → paiement → invoice → client`.
- [components/dashboard/CashJournalLinesCard.tsx](components/dashboard/CashJournalLinesCard.tsx) : interface `CashJournalLine` étendue avec `client?: { id: string; nom: string } | null`. Nouvelle colonne "Client" entre "Libellé" et "Caisse", avec le nom cliquable (lien vers `/client/{id}`, style cohérent avec la page liste des factures) quand une facture/client est associée, ou un tiret `—` sinon. `colSpan` de l'état vide passé de 4 à 5.

**Erreurs rencontrées & solutions**
Aucune à ce stade — vérification `tsc`/`lint` en cours.

**À tester / points d'attention**
- Toutes les lignes de caisse ne sont pas liées à une facture (apports de caisse, transferts internes, dépenses manuelles) : ces lignes afficheront normalement un tiret dans la colonne Client, ce qui est attendu.
- Vérifier visuellement le rendu des deux tableaux (entrées/sorties) sur le dashboard, notamment la largeur de la nouvelle colonne et le comportement du lien cliquable vers la fiche client.

## 2026-10-25 (suite 7) — Égalisation de la hauteur des cartes Client & Mission / Configuration

**Demande / Contexte**
L'utilisateur a demandé de réduire la carte « Configuration » (à droite, en haut) pour qu'elle ait la même hauteur que la carte « Détails du Client & Mission » (à gauche), les deux cartes du haut devant avoir une taille homogène.

**Modifications apportées**
- [components/FactureForm.tsx](components/FactureForm.tsx) :
  - Carte « Détails du Client & Mission » : ajout de `h-full` pour qu'elle occupe toute la hauteur de sa colonne de grille.
  - Carte « Configuration » : ajout de `h-full` également ; densifié son contenu pour réduire sa hauteur naturelle (`CardContent` passé de `space-y-6` à `space-y-4`, encarts TVA et Remise réduits de `p-4` à `p-3`, encart Remise de `space-y-3` à `space-y-2`).
  - La grille parente (`grid grid-cols-1 lg:grid-cols-3 gap-8`) étire déjà ses colonnes par défaut (`align-items: stretch`) : avec `h-full` sur les deux cartes, elles s'alignent désormais exactement sur la même hauteur, quelle que soit la carte la plus haute (y compris si la Remise est activée et ajoute une ligne).

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` propre.

**À tester / points d'attention**
- Vérifier visuellement que les deux cartes du haut (Client & Mission / Configuration) ont bien la même hauteur, y compris quand la Remise est activée (ligne supplémentaire) ou sur différentes largeurs d'écran.
- Confirmer que la lisibilité du bloc Configuration reste bonne malgré le resserrement des espacements.

## 2026-10-25 (suite 6) — Carte Produits & Services en pleine largeur + repositionnement du Récapitulatif

**Demande / Contexte**
L'utilisateur a demandé de redesigner la page de création de proforma pour que la carte « Produits & Services » occupe toute la largeur disponible, et de déplacer la carte « Récapitulatif » vers un emplacement plus cohérent, tout en gardant une mise en page harmonieuse (UI/UX, user first).

**Modifications apportées**
- [components/FactureForm.tsx](components/FactureForm.tsx) :
  - La grille 2/3 + 1/3 d'origine (Client & Mission + Produits à gauche, Configuration + Récapitulatif à droite) est restructurée :
    - Une première rangée (grille 2/3 + 1/3) regroupe désormais « Détails du Client & Mission » et « Configuration » côte à côte.
    - La carte « Produits & Services » (tableau des lignes de facturation) devient un bloc autonome en pleine largeur de page, juste après cette rangée.
    - La carte « Récapitulatif » (totaux) est repositionnée juste après le tableau de produits, alignée à droite (`flex justify-end`, largeur plafonnée `max-w-md`), reprenant le schéma classique « tableau de lignes + bloc de totaux en bas à droite » des factures.
  - Aucune logique métier, calcul ou donnée n'a été modifiée : uniquement la structure JSX/CSS de mise en page.

**Erreurs rencontrées & solutions**
- Après la restructuration par étapes, une erreur JSX temporaire (« JSX expressions must have one parent element », balise `form` non fermée) est apparue car une des trois modifications de structure n'avait pas encore été appliquée au moment de la vérification. Résolu en appliquant la modification manquante (fermeture du tableau Produits + ouverture du nouveau conteneur du Récapitulatif). `tsc --noEmit` propre après correction.

**À tester / points d'attention**
- Vérifier visuellement la nouvelle mise en page de création de proforma : carte Produits & Services en pleine largeur, Récapitulatif bien aligné à droite sous le tableau, Configuration bien à côté de Détails Client & Mission en haut.
- Vérifier le rendu responsive (mobile/tablette) : le Récapitulatif doit repasser en pleine largeur sur petit écran (`w-full max-w-md`).
- Ce changement ne concerne que la page de création (`components/FactureForm.tsx`) ; la page de détail/édition (`app/(main)/facture/[id]/page.tsx`), dont la carte équivalente s'appelle « Prestations & Tarification » (nom différent), n'a pas été touchée — à confirmer si une harmonisation est aussi souhaitée là-bas.

## 2026-10-25 (suite 5) — Élargissement du conteneur principal des formulaires de proforma

**Demande / Contexte**
L'utilisateur a demandé d'élargir légèrement la carte/le conteneur principal des formulaires de proforma pour que tout le contenu (notamment le tableau de produits) ait plus d'espace et reste bien visible.

**Modifications apportées**
- [components/FactureForm.tsx](components/FactureForm.tsx) : conteneur principal passé de `container` (largeur implicite liée aux breakpoints Tailwind) à `container max-w-7xl`.
- [app/(main)/facture/[id]/page.tsx](app/(main)/facture/[id]/page.tsx) : conteneur principal élargi de `max-w-6xl` à `max-w-7xl`, pour une largeur cohérente entre création et édition.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier visuellement que le formulaire (création et édition) dispose de plus d'espace horizontal, en particulier pour le tableau de produits, sans casser la mise en page sur les écrans plus petits.

## 2026-10-25 (suite 4) — Retour à la troncature sur le select, élargissement du champ désignation modifiable

**Demande / Contexte**
Après coup, l'utilisateur a précisé : pour le bouton du sélecteur de produit (le "select" lui-même), revenir à l'affichage tronqué (une ligne, ellipsis) plutôt que le retour à la ligne multi-lignes ajouté juste avant. En revanche, le champ "Désignation (modifiable)" séparé peut être élargi pour montrer davantage de texte avant d'avoir à défiler dedans.

**Modifications apportées**
- [components/ProduitCombobox.tsx](components/ProduitCombobox.tsx) : bouton déclencheur revenu à `truncate` sur une seule ligne (retour en arrière sur le changement précédent) ; le plafond de largeur du menu déroulant (`max-w-80`) reste inchangé.
- [components/FactureForm.tsx](components/FactureForm.tsx) et [app/(main)/facture/[id]/page.tsx](app/(main)/facture/[id]/page.tsx) : colonne "Désignation" avec un `min-w-[260px]` pour garantir plus de place au champ modifiable.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier que le nom sélectionné dans le combobox est de nouveau tronqué avec "..." sur une seule ligne, et que le champ de désignation modifiable affiche bien davantage de texte avant de nécessiter un défilement horizontal.

## 2026-10-25 (suite 3) — Largeur plafonnée du menu de sélection produit + nom sélectionné sur plusieurs lignes

**Demande / Contexte**
L'utilisateur a précisé qu'il parlait du dialogue de sélection (`ProduitCombobox`) lui-même, pas des colonnes du tableau : le menu déroulant prenait toute la largeur disponible (pas de plafond), et il a demandé à tronquer les noms trop longs dans la liste déroulante, mais à l'inverse, une fois un produit sélectionné, ne plus tronquer son nom dans le bouton — plutôt le laisser revenir à la ligne (comme un texte multi-lignes) pour rester entièrement visible.

**Modifications apportées**
- [components/ProduitCombobox.tsx](components/ProduitCombobox.tsx) :
  - `PopoverContent` : ajout de `max-w-80` en plus de la largeur liée au déclencheur — le menu ne s'étire plus indéfiniment même si la cellule qui le contient est large. Les noms trop longs dans la liste restent tronqués (ellipsis) comme avant, maintenant dans une largeur plafonnée.
  - Bouton déclencheur (nom du produit sélectionné) : remplacement de `truncate` par un retour à la ligne (`whitespace-normal`, `break-words`, hauteur `h-auto`/`min-h-9` au lieu d'une hauteur fixe) — le nom complet reste toujours visible, sur plusieurs lignes si besoin, au lieu d'être coupé par "...".

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Sélectionner un produit avec un nom très long et vérifier qu'il s'affiche entièrement (sur 2 lignes ou plus si besoin) dans le bouton, sans jamais être coupé par des points de suspension.
- Ouvrir le menu déroulant et vérifier qu'il reste compact (largeur plafonnée) même si la colonne Désignation est large, avec les noms trop longs tronqués dans la liste.

## 2026-10-25 (suite 2) — Plus d'espace pour les lignes de produits dans le formulaire de proforma

**Demande / Contexte**
Depuis l'ajout du sélecteur de produit (combobox + désignation modifiable, empilés verticalement), les lignes du tableau de produits sont devenues plus hautes, et les colonnes Quantité/Prix/Montant, restées étroites, rendaient parfois ces valeurs peu lisibles. L'utilisateur a demandé de resserrer l'espace devenu "trop long" et d'élargir ce qu'il faut pour que ces valeurs restent toujours bien visibles.

**Modifications apportées** (appliqué de façon cohérente dans [components/FactureForm.tsx](components/FactureForm.tsx) — création — et [app/(main)/facture/[id]/page.tsx](app/(main)/facture/[id]/page.tsx) — édition) :
- Cellule Désignation (combobox + champ modifiable) : espacement vertical resserré (`space-y-2` → `space-y-1.5`) pour réduire la hauteur de ligne ajoutée par le nouveau sélecteur.
- Colonne Qté élargie (`w-20` → `w-24`) et centrée.
- Colonne Prix Unitaire élargie (`w-32` → `w-36`).
- Colonne Montant/Total élargie (`w-32` → `w-40`), alignée à droite, `whitespace-nowrap` + `tabular-nums` pour que le montant ne se coupe/retourne jamais à la ligne et que les chiffres restent bien alignés.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier visuellement sur une proforma avec plusieurs lignes de produits que les montants (notamment les gros montants) restent toujours entièrement visibles sans retour à la ligne, en création comme en édition.

## 2026-10-25 (suite) — Redirection vers la facture créée après soumission du formulaire

**Demande / Contexte**
Après la création d'une nouvelle proforma, le formulaire redirigeait vers `/` (puis vers la section par défaut de l'utilisateur, en général la liste des factures) au lieu d'ouvrir directement la facture qui vient d'être créée.

**Modifications apportées**
- [components/FactureForm.tsx](components/FactureForm.tsx) : `onSubmit` récupère désormais la facture créée depuis la réponse de `POST /api/factures` et redirige vers `/facture/{id}` au lieu de `/`.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Créer une nouvelle proforma et confirmer l'ouverture directe de sa page de détail après soumission.

## 2026-10-25 — Masquer aussi les produits désactivés par défaut sur la page Statistiques

**Demande / Contexte**
Même demande que sur la liste des produits, appliquée à `/produits/statistiques` : masquer les produits désactivés par défaut du tableau, avec le même interrupteur pour les réafficher.

**Modifications apportées**
- [app/(main)/produits/statistiques/page.tsx](app/(main)/produits/statistiques/page.tsx) : même interrupteur "Afficher les produits désactivés" (+ badge du nombre) que sur `/produits`, filtrant les lignes du tableau. Les 4 cartes KPI en haut (CA total réalisé, quantité vendue, produits actifs/total, produit le plus vendu) restent volontairement basées sur l'ensemble des produits, actifs ou non — le CA historique réalisé par un produit depuis désactivé reste un fait réel qui ne doit pas disparaître des totaux.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Désactiver un produit ayant déjà du CA réalisé, confirmer qu'il disparaît du tableau par défaut mais que les cartes KPI (CA total, etc.) continuent de l'inclure ; réafficher via l'interrupteur pour le retrouver dans le tableau.

## 2026-10-24 (suite 12) — Masquer les produits désactivés par défaut sur la liste

**Demande / Contexte**
L'utilisateur a demandé que les produits désactivés soient masqués par défaut sur `/produits`, avec un contrôle séparé pour décider de les afficher ou non — dissocier les deux plutôt que tout montrer en permanence.

**Modifications apportées**
- [app/(main)/produits/page.tsx](app/(main)/produits/page.tsx) : nouvel interrupteur "Afficher les produits désactivés" (avec badge indiquant leur nombre) à côté de la barre de recherche, par défaut désactivé — donc par défaut, seuls les produits actifs apparaissent dans la liste. Le fetch continue de ramener tous les produits (nécessaire pour pouvoir réactiver un produit désactivé), seul le filtrage d'affichage change.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Désactiver un produit, confirmer qu'il disparaît immédiatement de la liste ; activer l'interrupteur et confirmer qu'il réapparaît, toujours modifiable/réactivable.

## 2026-10-24 (suite 11) — Refonte UI/UX de la page Statistiques Produits

**Demande / Contexte**
L'utilisateur a demandé de tronquer les colonnes trop larges sur `/produits/statistiques` et de revoir l'UI/UX pour un rendu plus soigné.

**Modifications apportées**
- [app/(main)/produits/statistiques/page.tsx](app/(main)/produits/statistiques/page.tsx) : refonte complète.
  - 4 cartes KPI en haut (réutilisation de `components/StatCard.tsx`, déjà construit pour le tableau de bord) : CA total réalisé, quantité totale vendue, nombre de produits actifs/total, produit le plus vendu.
  - Barre de recherche par nom (filtre côté client).
  - Colonne "Produit" tronquée (`max-w-[220px]` + ellipsis + tooltip natif).
  - Tri par colonne : la flèche change de sens (haut/bas) et se met en évidence sur la colonne triée, au lieu d'une icône neutre fixe.
  - Badges Statut recolorés (vert pour Actif, gris pour Inactif, au lieu du `destructive` rouge générique).
  - État vide avec icône, montants en `tabular-nums` pour un alignement propre des chiffres.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
Aucun point particulier — refonte visuelle, logique de données inchangée.

## 2026-10-24 (suite 10) — Colonne "Nom" tronquée sur la liste des produits

**Demande / Contexte**
Sur `/produits`, certains noms de produits trop longs déformaient le tableau. L'utilisateur a confirmé que les fonctionnalités de modification/statut étaient bien là — le seul souci était la largeur de la colonne "Nom".

**Modifications apportées**
- [app/(main)/produits/page.tsx](app/(main)/produits/page.tsx) : colonne "Nom" plafonnée à `max-w-[280px]` avec troncature (ellipsis) et tooltip natif (`title`) affichant le nom complet au survol.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
Aucun point particulier — ajustement visuel uniquement.

## 2026-10-24 (suite 9) — Gestion des Produits (catalogue, statistiques) + nouveau sélecteur de produit dans les proformas

**Demande / Contexte**
L'utilisateur a demandé une nouvelle section "Produits" (le catalogue utilisé comme lignes de facture — sans rapport avec `ProduitFournisseur`, le catalogue fournisseur déjà existant, non touché) avec deux pages : liste/ajout/modification, et statistiques. Il a aussi demandé un nouvel attribut pour masquer un produit de la sélection dans les proformas, et de remplacer la création de produit à la volée (texte libre + datalist) par un vrai sélecteur parmi les produits existants, avec recherche, et une option "Nouveau produit" explicite si besoin. Ajout également de "Produits" à la gestion des rôles.

En creusant le code existant, deux découvertes importantes : (1) `app/api/produits/route.ts`/`[id]/route.ts` existaient déjà mais n'étaient utilisés que comme simple liste pour un `<datalist>` texte libre, sans validation ; (2) la vraie création à la volée se trouvait dans `app/api/factures/route.ts` (POST, `findUnique` par nom puis `create` si absent) et surtout `app/api/factures/[id]/route.ts` (PUT, un `upsert` par nom qui **écrasait silencieusement le prix d'un produit existant** comme effet de bord de la simple modification d'une ligne de facture sans rapport). Le nouvel attribut `actif` est un simple interrupteur (comme `User.active`), volontairement **sans** le système motif+historique construit pour `Fournisseur.actif` — disproportionné ici.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) + migration `add_actif_to_produit` : `Produit.actif Boolean @default(true)`.
- [app/api/produits/route.ts](app/api/produits/route.ts) : `GET` accepte `?actif=true|false` ; `POST` validé (zod) avec message clair en cas de nom dupliqué (`P2002`).
- [app/api/produits/[id]/route.ts](app/api/produits/[id]/route.ts) : `PUT` validé (+ `actif`) ; `DELETE` renvoie un message clair ("désactivez-le à la place") si le produit est référencé par une facture (`P2003`/`P2014`) au lieu d'un 500 brut.
- [app/api/factures/route.ts](app/api/factures/route.ts) (POST) et [app/api/factures/[id]/route.ts](app/api/factures/[id]/route.ts) (PUT) : suppression complète de la création/`upsert` à la volée — `produitId` est désormais obligatoire pour chaque ligne (400 sinon), corrigeant au passage le bug de prix écrasé par effet de bord.
- [components/ProduitCombobox.tsx](components/ProduitCombobox.tsx) (nouveau) : même architecture que `FournisseurCombobox.tsx` (délégation au parent, pas de Dialog interne), recherche par nom, prix affiché, badge "Inactif" pour une ligne existante référençant un produit désactivé, option "Nouveau produit".
- [components/ProduitModal.tsx](components/ProduitModal.tsx) (nouveau) : créer/modifier un produit (nom, prix, + interrupteur actif en édition — sans confirmation ni motif).
- [components/FactureForm.tsx](components/FactureForm.tsx) et [app/(main)/facture/[id]/page.tsx](app/(main)/facture/[id]/page.tsx) : le champ désignation en texte libre + datalist est remplacé par `ProduitCombobox` (lié à `produitId`) ; la désignation reste un champ texte séparé, librement modifiable, pré-rempli au nom du produit choisi. La page d'édition continue de charger tous les produits (actifs et inactifs) pour que les lignes déjà créées sur un produit désormais désactivé continuent de s'afficher correctement.
- [app/(main)/produits/page.tsx](app/(main)/produits/page.tsx) (nouveau) : liste, recherche, interrupteur actif/inactif direct, modifier/supprimer.
- [app/api/produits/statistiques/route.ts](app/api/produits/statistiques/route.ts) (nouveau) + [app/(main)/produits/statistiques/page.tsx](app/(main)/produits/statistiques/page.tsx) (nouveau) : agrégat par produit (quantité vendue, CA réalisé converti en XOF, nb de factures), même convention de statuts "CA réalisé" (Valider/Payer/Solde) que `topProducts` dans `/api/statistiques`, triable par colonne.
- [lib/permissions.ts](lib/permissions.ts) : nouvelle clé `"produits"` (4 endroits : `PAGE_KEYS`, `PAGE_LABELS`, règles de `resolvePageKeyFromPathname`, `PAGE_DEFAULT_URLS`) — aucun changement nécessaire dans `parametres/roles/page.tsx` (déjà dynamique).
- [components/app-sidebar.tsx](components/app-sidebar.tsx) : nouveau groupe de navigation autonome "Produits" (Liste des produits, Statistiques), gated par `canSeePage("produits", true)`.

**Erreurs rencontrées & solutions**
- `prisma generate` a échoué (`EPERM`, fichier verrouillé) car le serveur de dev (`pnpm dev`) avait le moteur Prisma chargé en mémoire sur Windows — résolu en arrêtant le serveur de dev avant de régénérer le client.
- `pnpm build` a de nouveau rencontré la corruption pnpm habituelle (`MODULE_NOT_FOUND`) — résolue par `pnpm install --force`, build ensuite confirmé réussi avec toutes les nouvelles routes/pages présentes.

**À tester / points d'attention**
- Désactiver un produit existant et confirmer qu'il n'apparaît plus dans le sélecteur d'une nouvelle proforma, mais reste visible/fonctionnel sur une ligne déjà existante qui le référence.
- Créer un produit via "Nouveau produit" en pleine création de proforma, confirmer qu'il est immédiatement sélectionné (prix + désignation pré-remplis).
- Modifier une ligne d'une proforma existante et vérifier dans `/produits` que le prix d'un AUTRE produit n'a pas changé par effet de bord (confirme la correction du bug d'upsert).
- Attribuer/retirer l'accès "Produits" à un rôle dans Paramètres → Rôles, confirmer l'apparition/disparition du groupe dans la barre latérale.
- Vérifier les chiffres de `/produits/statistiques` contre une facture connue.

## 2026-10-24 (suite 8) — Numéro de proforma copiable + client cliquable vers sa fiche

**Demande / Contexte**
L'utilisateur a demandé, sur la liste des proformas, le même pattern "copie au clic" que celui mis en place pour email/contact côté prestataires (appliqué ici au numéro de proforma), et que le nom du client soit cliquable pour renvoyer directement vers sa fiche détail.

**Modifications apportées**
- [app/(main)/facture/page.tsx](app/(main)/facture/page.tsx) : la cellule "Numéro" devient un bouton copiant la valeur dans le presse-papier avec toast de confirmation (icône `Copy` au survol, même pattern que `fournisseur/page.tsx`) ; la cellule "Client" devient un `Link` vers `/client/{id}` (souligné au survol, tooltip "Voir la fiche de {nom}"), avec repli en texte simple si `facture.client` est absent.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier que le clic sur le nom du client navigue bien vers `/client/{id}` et que le clic sur le numéro copie la valeur sans déclencher d'autre action.

## 2026-10-24 (suite 7) — Renommage colonne "Entreprise" + placeholder de recherche

**Demande / Contexte**
L'utilisateur a demandé de renommer la colonne "Entreprise" en "Entreprise / Prestataire" (cohérent avec le champ du formulaire déjà relabellisé "Entreprise ou Nom & Prénom") et de préciser dans le placeholder de la barre de recherche qu'on cherche un fournisseur ou un prestataire.

**Modifications apportées**
- [app/(main)/fournisseur/page.tsx](app/(main)/fournisseur/page.tsx) : en-tête de colonne "Entreprise" → "Entreprise / Prestataire" ; placeholder de recherche → "Rechercher un fournisseur ou prestataire (entreprise, contact, email)...".

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
Aucun point particulier — changement textuel uniquement.

## 2026-10-24 (suite 6) — Colonnes Email/Contact compactées + copie au clic sur la liste prestataires

**Demande / Contexte**
L'utilisateur a demandé de réduire/tronquer les colonnes Email et Contact du tableau de liste des prestataires pour que tout reste visible sans scroll horizontal, et de pouvoir copier l'email ou le contact d'un simple clic, avec un toast de confirmation, de façon intuitive.

**Modifications apportées**
- [app/(main)/fournisseur/page.tsx](app/(main)/fournisseur/page.tsx) : colonnes Email (`max-w-[140px]`), Contact (`max-w-[110px]`) et Domaine d'activité (`max-w-[130px]`) tronquées avec ellipsis. Email et Contact sont désormais des boutons cliquables (`e.stopPropagation()` pour ne pas déclencher la navigation de la ligne) qui copient la valeur dans le presse-papier (`navigator.clipboard.writeText`) et affichent un toast "Email copié !"/"Contact copié !" ; une icône `Copy` apparaît au survol pour rendre l'action découvrable, avec un `title` natif en complément.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier visuellement qu'avec les colonnes réduites, le tableau ne nécessite plus de scroll horizontal sur un écran standard.
- Confirmer que le clic sur Email/Contact copie bien la valeur complète (non tronquée) et n'ouvre pas la fiche du prestataire.

## 2026-10-24 (suite 5) — Réordonnancement de l'onglet "Documents"

**Demande / Contexte**
L'utilisateur a demandé à placer l'onglet "Documents" juste à droite de celui des factures (qui affiche l'historique des factures), plutôt qu'en dernière position.

**Modifications apportées**
- [app/(main)/fournisseur/[id]/page.tsx](app/(main)/fournisseur/[id]/page.tsx) : ordre des onglets passé de Factures / Catalogue Produits / Bons de Commande / Documents à Factures / **Documents** / Catalogue Produits / Bons de Commande.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier visuellement le nouvel ordre des onglets sur la fiche prestataire.

## 2026-10-24 (suite 4) — Documents liés au prestataire (CV, pièces administratives, etc.)

**Demande / Contexte**
L'utilisateur veut pouvoir attacher des documents à une fiche prestataire (CV, pièces administratives, IFU, etc.) depuis la page détail, via un dialogue avec un type de document à choisir (préréglages + "Autre" en texte libre) et un fichier à uploader, de tout type (image, PDF, Word). Exigence explicite : le type doit être stocké en base en texte libre, sans enum — seul le frontend restreint les choix. La gestion des contraintes de taille côté serveur m'a été déléguée.

Découverte en cours de route : `lib/compressImage.ts` (compression d'image côté client construite plus tôt dans la session pour un autre flux d'upload) n'existe plus du tout sur le disque — jamais commité, probablement perdu lors d'un changement de branche (le projet est maintenant sur `feature/gestionPrestataire`). Non réutilisé pour cette fonctionnalité ; décision actée : pas de compression (hors scope, et de toute façon inutile pour les PDF/Word que cette fonctionnalité doit aussi accepter), seulement une vérification de taille (10 Mo/fichier) côté client ET côté serveur.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) + migration `add_fournisseur_document` : nouveau modèle `FournisseurDocument` (id, fournisseurId FK cascade, `type` en texte libre, url, fileName, fileType, createdAt, createdById FK nullable vers `User`) ; relations inverses ajoutées sur `Fournisseur` et `User`.
- [lib/documentFournisseurTypes.ts](lib/documentFournisseurTypes.ts) (nouveau) : préréglages de type (CV, Pièce d'identité, Document administratif, IFU, RCCM, Contrat, Diplôme / Attestation) + couleur de badge par type avec repli gris pour un texte "Autre" imprévisible.
- [lib/uploadFournisseurDocument.ts](lib/uploadFournisseurDocument.ts) (nouveau) : `saveFournisseurDocuments()` (écrit dans `public/Upload/FournisseurDocument/<id>/...`, rejette tout fichier > 10 Mo avant d'écrire) + sa propre copie de `describeFsError` (même convention dupliquée que les autres libs d'upload du projet).
- [app/api/fournisseurs/[id]/documents/route.ts](app/api/fournisseurs/[id]/documents/route.ts) (nouveau) : `GET` (liste triée, avec l'auteur), `POST` (type + fichiers du FormData, une ligne par fichier avec le même type).
- [app/api/fournisseurs/[id]/documents/[documentId]/route.ts](app/api/fournisseurs/[id]/documents/[documentId]/route.ts) (nouveau) : `DELETE` avec vérification d'appartenance au prestataire + suppression best-effort du fichier physique (try/catch jamais bloquant — améliore le précédent `ProduitFournisseurPhoto` qui ne supprimait que la ligne DB).
- [components/fournisseurs/FournisseurDocuments.tsx](components/fournisseurs/FournisseurDocuments.tsx) (nouveau) : onglet autonome (fetch propre), liste des documents (badge coloré, nom, auteur/date, `AttachmentPreviewButton` réutilisé tel quel, bouton supprimer) + dialogue d'ajout intégré (Select type + "Autre", input fichier sans restriction de type, vérification de taille à la sélection).
- [app/(main)/fournisseur/[id]/page.tsx](app/(main)/fournisseur/[id]/page.tsx) : nouvel onglet "Documents" (4ᵉ onglet, `grid-cols-3` → `grid-cols-4`), délègue à `FournisseurDocuments`.

**Erreurs rencontrées & solutions**
- `tsc --noEmit` et `next lint` propres dès la première passe.
- `pnpm build` a de nouveau échoué avec la corruption pnpm habituelle (`MODULE_NOT_FOUND` sur `next/dist/...`) — résolue par `pnpm install --force`, build confirmé ensuite (27+ routes, les 2 nouvelles routes `/api/fournisseurs/[id]/documents` et `/api/fournisseurs/[id]/documents/[documentId]` bien présentes, exit code réel 0).

**À tester / points d'attention**
- Ajouter un document avec un type préréglagé puis un autre avec "Autre" + texte libre, vérifier les badges.
- Vérifier l'aperçu pour une image, un PDF, et un document Word (repli + lien "Ouvrir/Télécharger").
- Supprimer un document, tenter d'uploader un fichier > 10 Mo (doit être bloqué côté client avant tout envoi réseau).
- La limite éventuelle d'un proxy (nginx `client_max_body_size`) reste hors de portée de ce code, comme déjà signalé précédemment dans ce journal.

## 2026-10-24 (suite 3) — Affichage amélioré de l'historique de statut (mini-timeline scrollable)

**Demande / Contexte**
L'utilisateur a demandé d'améliorer visuellement la carte « Historique de statut » et de s'assurer qu'elle reste correctement scrollable si la liste devient longue (défensif, UI/UX).

**Modifications apportées**
- [app/(main)/fournisseur/[id]/page.tsx](app/(main)/fournisseur/[id]/page.tsx) : l'en-tête « Historique de statut » (+ badge du nombre d'entrées) est désormais fixe, hors de la zone de défilement (avant il scrollait avec la liste). La liste elle-même est dans une zone `max-h-64 overflow-y-auto` dédiée, présentée comme une mini-timeline : ligne verticale reliant les points de statut, date alignée à droite de chaque entrée, motif et auteur toujours affichés sous le libellé.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier visuellement sur une fiche avec peu d'entrées (0, 1) et, si possible, en créer plusieurs pour confirmer que le défilement se déclenche bien au-delà de la hauteur plafonnée sans casser la mise en page, et que l'en-tête reste visible pendant le scroll.

## 2026-10-24 (suite 2) — Motifs présélectionnés (+ Autre) dans le dialogue de changement de statut

**Demande / Contexte**
L'utilisateur a demandé à remplacer le champ motif en texte libre par une liste de motifs prédéfinis à sélectionner (différente selon qu'on passe actif ou inactif), avec une option « Autre » qui laisse saisir un texte libre — même pattern déjà utilisé ailleurs dans l'app pour « Domaine d'activité ».

**Modifications apportées**
- [components/fournisseurs/PrestataireStatutToggle.tsx](components/fournisseurs/PrestataireStatutToggle.tsx) : le `Textarea` motif libre est remplacé par un `Select` dont les options dépendent du sens du changement — `MOTIF_OPTIONS_ACTIF` (« Nouveau contrat signé », « Reconduction de contrat », « Repris après une interruption ») pour passer actif, `MOTIF_OPTIONS_INACTIF` (« Fin de contrat », « Résiliation de contrat », « Remplacé par un autre prestataire ») pour passer inactif — plus une option « Autre » qui révèle un `Textarea` pour préciser librement. Le motif envoyé à l'API reste optionnel comme avant.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier que les options proposées changent bien selon qu'on bascule vers actif ou inactif, que « Autre » affiche le champ libre, et que le motif choisi (préréglage ou texte libre) apparaît correctement dans l'historique de la fiche.

## 2026-10-24 (suite) — La date du changement met aussi à jour Début/Fin de contrat

**Demande / Contexte**
L'utilisateur a demandé si la date saisie lors d'une bascule actif/inactif se répercutait bien sur les champs « Début de contrat »/« Fin de contrat » de la fiche (pas seulement dans l'historique). Confirmé : oui, en fonction du sens du changement.

**Modifications apportées**
- [app/api/fournisseurs/[id]/route.ts](app/api/fournisseurs/[id]/route.ts) (handler `PATCH`) : quand le statut change réellement, la date saisie est désormais aussi écrite sur `Fournisseur.dateDebutContrat` (si on repasse actif) ou `Fournisseur.dateFinContrat` (si on passe inactif), en plus de la ligne d'historique. L'autre champ (non concerné par ce changement) n'est jamais touché — reste modifiable librement via le formulaire d'édition.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Marquer un prestataire inactif avec une date → vérifier que « Fin de contrat » sur sa fiche affiche cette date. Le remarquer actif avec une autre date → vérifier que « Début de contrat » se met à jour, et que « Fin de contrat » n'est pas effacé (comportement actuel : seul le champ du sens concerné est écrit, l'ancien reste affiché tel quel sauf modification manuelle).

## 2026-10-24 — Date obligatoire du changement de statut dans l'historique prestataire

**Demande / Contexte**
Suite à la fonctionnalité actif/inactif, l'utilisateur a ajouté lui-même un champ `dateContrat DateTime?` sur `FournisseurStatutHistorique` (migration `20261022085247_add_date_contrat_to_fournisseur_statut_historique`, déjà appliquée) et a demandé que la boîte de dialogue de bascule actif/inactif propose désormais une date du changement obligatoire (pré-remplie avec la date du jour, modifiable — utile pour saisir un changement survenu quelques jours plus tôt), en plus du motif déjà optionnel, et que cette date soit conservée et affichée dans l'historique.

**Modifications apportées**
- [components/fournisseurs/PrestataireStatutToggle.tsx](components/fournisseurs/PrestataireStatutToggle.tsx) : nouveau champ `<Input type="date" required>` "Date du changement *" (pré-rempli à la date du jour à chaque ouverture du dialogue), placé avant le motif optionnel inchangé ; garde côté client si la date est vide avant l'envoi ; la date est incluse dans le corps du `PATCH`.
- [app/api/fournisseurs/[id]/route.ts](app/api/fournisseurs/[id]/route.ts) (handler `PATCH`) : `dateContrat` lu depuis le body, validé (date requise et valide) uniquement quand le statut change réellement, puis stocké sur la ligne `FournisseurStatutHistorique` créée.
- [app/(main)/fournisseur/[id]/page.tsx](app/(main)/fournisseur/[id]/page.tsx) : `StatutHistoriqueEntry` gagne `dateContrat` ; la carte « Historique de statut » affiche désormais `dateContrat` (date effective choisie par l'utilisateur) avec repli sur `createdAt` pour les lignes créées avant ce changement (où `dateContrat` est `null`).
- `GET /api/fournisseurs/[id]` n'a pas eu besoin d'être modifié : son `include` sans `select` restrictif ramène déjà tous les champs scalaires de `statutHistorique`, dont le nouveau `dateContrat`.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Basculer un statut, modifier la date proposée (ex. la veille), confirmer, et vérifier que l'historique affiche bien cette date choisie et non la date/heure système de la validation.
- Confirmer qu'une ancienne ligne d'historique (créée avant ce changement, `dateContrat = null`) s'affiche toujours correctement via le repli sur `createdAt`.
- Confirmer que la validation serveur bloque bien une tentative de bascule sans date valide (défense en profondeur derrière le `required` côté client).

## 2026-10-21 (suite 2) — Statut Actif/Inactif des prestataires, avec historique et dates de contrat

**Demande / Contexte**
L'utilisateur veut distinguer les prestataires avec qui l'entreprise travaille encore (actifs) de ceux avec qui elle ne travaille plus (inactifs), avec un historique clair des changements de statut dans le temps (actif → inactif → actif, etc.), et des dates de début/fin de contrat. Le badge devait reprendre le style « clignotant » déjà utilisé pour les statuts de paiement des proformas/factures fournisseurs. Décisions actées : Actif = badge vert clignotant (relation en cours), Inactif = badge rouge statique (état terminé) — même sémantique que `FactureStatusBadge`/`FactureFournisseurStatusBadge` déjà dans le projet ; chaque changement de statut peut porter un motif optionnel saisi dans une boîte de dialogue ; le contrôle de bascule vit uniquement dans le tableau de liste et la page détail (pas dans le formulaire d'ajout/modification).

Aucun pattern d'historique n'existait déjà dans ce projet (`Invoice.historiqueModifications Json?` est mort, jamais lu/écrit nulle part) — le nouveau modèle suit le pattern établi "un événement = une ligne, FK vers le parent, cascade" déjà utilisé par `ProduitFournisseurPhoto`/`CashJournalAttachment`/`Paiement`.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) + migration `add_fournisseur_statut_historique` : `Fournisseur` gagne `actif Boolean @default(true)`, `dateDebutContrat`/`dateFinContrat DateTime?` ; nouveau modèle `FournisseurStatutHistorique` (id, fournisseurId FK cascade, actif, motif optionnel, createdAt, createdById FK nullable vers `User`) ; relation inverse ajoutée sur `User`. Tous les prestataires existants deviennent `actif = true` automatiquement (opération de métadonnées seule, aucune ligne d'historique rétroactive créée).
- [components/fournisseurs/PrestataireStatutBadge.tsx](components/fournisseurs/PrestataireStatutBadge.tsx) (nouveau) : badge + `PrestataireStatutDot`, repris de `FactureFournisseurStatusBadge.tsx` mais pour un booléen, `animate` valant `actif` par défaut (clignote seulement si actif).
- [components/fournisseurs/PrestataireStatutToggle.tsx](components/fournisseurs/PrestataireStatutToggle.tsx) (nouveau) : `Switch` + `Dialog` avec `Textarea` motif optionnel, titre/placeholder adaptés selon le sens du bascule, `PATCH` vers l'API à la confirmation.
- [app/api/fournisseurs/[id]/route.ts](app/api/fournisseurs/[id]/route.ts) : `GET` inclut désormais `statutHistorique` (ordonné, avec le nom de l'auteur) ; `PUT` gère les deux dates de contrat (pass-through, ne touche jamais `actif`) ; nouveau `PATCH` qui bascule `actif` et ne crée une ligne d'historique que si la valeur change réellement (via `safeCreatedById` pour l'attribution).
- [components/FournisseurModal.tsx](components/FournisseurModal.tsx) : type partagé `Fournisseur` gagne `actif`, `dateDebutContrat`, `dateFinContrat` ; `onSubmit`/`handleSubmit` typés `Omit<Fournisseur, 'id' | 'actif'>` (le formulaire ne gère jamais `actif`).
- [components/FournisseurForm.tsx](components/FournisseurForm.tsx) : deux nouveaux champs date (Début/Fin de contrat) après Contact/Email, avant Adresse.
- [app/(main)/fournisseur/page.tsx](app/(main)/fournisseur/page.tsx) : nouvelle colonne « Statut » (badge + interrupteur) entre Type et Email ; `colSpan` de l'état vide passé à 7.
- [components/FournisseurTableSkeleton.tsx](components/FournisseurTableSkeleton.tsx) : 2 cellules ajoutées pour matcher exactement les 7 colonnes du tableau (corrige au passage une incohérence déjà présente avant ce correctif).
- [app/(main)/fournisseur/[id]/page.tsx](app/(main)/fournisseur/[id]/page.tsx) : badge + interrupteur dans l'en-tête, ligne dates de contrat, carte « Historique de statut » (liste chronologique avec motif et auteur, points statiques même pour l'entrée actuellement « actif »).

**Erreurs rencontrées & solutions**
- `tsc --noEmit` et `next lint` propres (vérifiés séparément du build, avec le vrai code de sortie — pas celui d'un `tail`/pipe qui masquerait un échec).
- `pnpm build` a de nouveau échoué avec `Cannot find module '.../next/dist/client/components/builtin/global-not-found'` (MODULE_NOT_FOUND) — 5ᵉ occurrence de cette corruption du store pnpm dans la session, résolue à nouveau par `pnpm install --force`. Build relancé en arrière-plan, confirmation finale non bloquante sur cette entrée (voir « À tester »).

**À tester / points d'attention**
- Confirmer que le dernier `pnpm build` relancé après réparation aboutit bien (27+ routes, exit code 0).
- Basculer un prestataire en inactif avec un motif depuis la liste → badge rouge/statique immédiat ; ouvrir sa fiche → historique montre « Marqué inactif », date, motif, « par {nom de l'utilisateur connecté} » (pas « par Système »).
- Rebasculer en actif sans motif → badge vert/clignotant, nouvelle ligne d'historique sans motif affiché.
- Modifier les dates de contrat via le formulaire, confirmer la persistance et qu'aucune ligne d'historique n'est créée par cette édition (le formulaire ne touche jamais `actif`).
- Cette corruption pnpm récurrente (5 fois en une session) continue de pointer vers un problème d'environnement sur cette machine (antivirus/EDR scannant `node_modules`, synchronisation de fichiers) — déjà signalé à plusieurs reprises dans ce journal, mérite une investigation côté admin.

## 2026-10-21 (suite) — Renommage oublié : libellé de section dans la gestion des rôles

**Demande / Contexte**
L'utilisateur a demandé s'il fallait aussi intervenir sur la page Paramètres pour la gestion des accès par rôle, suite au renommage Fournisseur → Prestataire. Vérification : [lib/permissions.ts](lib/permissions.ts) définit `PAGE_LABELS.fournisseurs = "Fournisseurs"`, affiché dans [app/(main)/parametres/roles/page.tsx](app/(main)/parametres/roles/page.tsx) (badges de pages autorisées + interrupteurs lors de la création/modification d'un rôle) — un libellé d'affichage oublié par le renommage précédent car situé hors des dossiers `fournisseur/`/`FournisseurXxx` explorés à l'époque.

**Modifications apportées**
- [lib/permissions.ts](lib/permissions.ts) : `PAGE_LABELS.fournisseurs` → `"Prestataires"`. La clé interne `"fournisseurs"` (stockée dans `RolePage`, utilisée par le middleware et les routes API) et l'URL `/fournisseur` restent inchangées — seul le libellé affiché aux admins change.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier sur la page Paramètres → Rôles que le libellé "Prestataires" s'affiche bien à la place de "Fournisseurs", pour les rôles existants comme à la création/modification d'un rôle.

## 2026-10-21 — Refonte Fournisseur → Prestataire : catégorisation, formulaire, renommage d'affichage

**Demande / Contexte**
La page « Fournisseur » mélangeait trois réalités différentes (prestataires internes, prestataires externes, vrais fournisseurs de matériel) dans une seule liste non catégorisée. Le champ `typeFournisseur` existait déjà mais en texte libre avec un mécanisme « 4 préréglages + Autre » quasi identique à celui du champ `domaineActivite` juste au-dessus dans le formulaire — d'où la confusion rapportée (« quand j'enregistre le type ça écrase le domaine, et inversement ») et le ressenti « pas auto-rempli à la modification » (une valeur ne correspondant à aucun préréglage basculait silencieusement le Select sur « Autre », la vraie valeur atterrissant dans un second champ caché). Deux agents d'exploration ont confirmé qu'il n'y avait **aucun bug de code** faisant s'écraser ces deux champs (états, handlers, API et colonnes Prisma totalement indépendants) — la confusion venait de la ressemblance visuelle des deux champs.

Demandé : renommer « Fournisseur » en « Prestataire » à l'affichage partout dans l'app (modèle Prisma, routes API, segment d'URL `/fournisseur`, noms de fichiers/variables **non touchés**) ; transformer `typeFournisseur` en catégorisation fermée à 3 valeurs (Prestataire interne / Prestataire externe / Fournisseur) avec des onglets de navigation en haut de la liste ; sur les pages liées à une fiche précise (détail, bon de commande, email de notification), afficher la vraie catégorie de cette fiche plutôt qu'un mot générique ; simplifier le formulaire (retrait Nom/Prénom, un seul champ « Entreprise ou Nom & Prénom » en haut, email optionnel) ; affiner visuellement le tableau de la liste (badges colorés).

Décision actée en cours de revue de plan : **pas d'enum Prisma, pas de migration sur `typeFournisseur`** — le champ reste du texte libre en base exactement comme avant ; le découpage en 3 catégories se fait uniquement côté front via une fonction `resolveTypeFournisseur()` qui range toute valeur non reconnue (vide, legacy, « Autre ») dans « Prestataire interne » pour l'affichage/filtrage, sans jamais réécrire la base en masse — une fiche ne se « nettoie » que si elle est réenregistrée via le nouveau formulaire. Seule l'email est passé en migration (simple retrait de la contrainte NOT NULL, aucune donnée à retraiter).

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) + migration `20261021132355_make_fournisseur_email_optional` : `Fournisseur.email` passe de `String` à `String?` (toujours `@unique` — Postgres autorise plusieurs `NULL` sur une colonne unique). `typeFournisseur` inchangé.
- [lib/typeFournisseur.ts](lib/typeFournisseur.ts) (nouveau) : les 3 valeurs canoniques, couleurs/icônes par catégorie, et `resolveTypeFournisseur()` — le seul point qui décide comment une valeur existante (potentiellement legacy) doit être affichée/filtrée.
- [components/FournisseurForm.tsx](components/FournisseurForm.tsx) : refonte complète — champs Nom/Prénom retirés (colonnes Prisma conservées, juste plus utilisées par ce formulaire) ; un seul champ « Entreprise ou Nom & Prénom » en haut ; nouveau Select « Type de prestataire » à 3 valeurs fixes (plus d'« Autre ») placé à côté de Domaine d'activité (inchangé) au lieu d'empilé dessous — c'est le correctif concret de la confusion visuelle ; email n'est plus obligatoire.
- [components/FournisseurModal.tsx](components/FournisseurModal.tsx) : type `Fournisseur` partagé, `email: string | null` ; toasts et titres renommés en « Prestataire ».
- [components/FournisseurCombobox.tsx](components/FournisseurCombobox.tsx) : type local divergent (qui omettait `typeFournisseur`) remplacé par un re-export du vrai type `FournisseurModal.Fournisseur` ; badge de catégorie ajouté par ligne ; textes renommés.
- [app/api/fournisseurs/route.ts](app/api/fournisseurs/route.ts) et [app/api/fournisseurs/[id]/route.ts](app/api/fournisseurs/[id]/route.ts) : email normalisé en `null` si vide, validation `!email` retirée ; `typeFournisseur` toujours en mode libre côté API (aucun garde-fou supplémentaire).
- [app/(main)/fournisseur/page.tsx](app/(main)/fournisseur/page.tsx) : le Select de filtre par type remplacé par des onglets (Tout / Prestataire interne / Prestataire externe / Fournisseur) basés sur `resolveTypeFournisseur()` ; badge « Type » coloré par catégorie ; email affiché « — » si absent ; renommages (titre, compteur, bouton, état vide, toast, tooltip).
- Renommages d'affichage « Fournisseur » → « Prestataire » (partout, modèle/routes/URL non touchés) : [components/app-sidebar.tsx](components/app-sidebar.tsx), [app/sign-in/[[...sign-in]]/page.tsx](app/sign-in/[[...sign-in]]/page.tsx), [app/(main)/fournisseur/commandes/page.tsx](app/(main)/fournisseur/commandes/page.tsx), [app/(main)/fournisseur/factures/page.tsx](app/(main)/fournisseur/factures/page.tsx), [components/CommandeFournisseurModal.tsx](components/CommandeFournisseurModal.tsx), [components/FactureFournisseurModal.tsx](components/FactureFournisseurModal.tsx), [components/fournisseurs/EditCommandeFournisseurModal.tsx](components/fournisseurs/EditCommandeFournisseurModal.tsx), [app/(main)/fournisseur/[id]/page.tsx](app/(main)/fournisseur/[id]/page.tsx) (+ badge de catégorie dynamique à côté du nom de l'entreprise).
- Affichage dynamique de la vraie catégorie (via `resolveTypeFournisseur()`) : [app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx](app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx) (titre de carte « Informations {catégorie} », les deux libellés « FOURNISSEUR » du PDF généré, titre de page « Bon de Commande Prestataire ») et [lib/email/commandeFournisseur.ts](lib/email/commandeFournisseur.ts) (libellé de ligne dans l'email de notification admin, bandeau, objet).
- Au passage : les deux boutons « Nouveau fournisseur » inactifs (`onAddNew={() => {}}`) dans `fournisseur/commandes/page.tsx` et `fournisseur/factures/page.tsx` sont maintenant branchés sur une vraie `FournisseurModal`.

**Erreurs rencontrées & solutions**
- `tsc --noEmit` et `next lint` propres dès la première passe malgré l'ampleur des changements (changement de type `email: string | null` propagé correctement partout).
- `pnpm build` a de nouveau échoué avec `Cannot find module '.../next/dist/client/components/builtin/global-not-found'` (MODULE_NOT_FOUND) — 4ᵉ occurrence de cette corruption du store pnpm dans la même session, à chaque fois résolue par `pnpm install --force`. Le `ELIFECYCLE exit code 1` du build était masqué par le code de sortie de la commande de piping (`| tail`) qui, lui, réussit toujours — **pour un build qui échoue, toujours vérifier le message `Build error occurred`/`ELIFECYCLE`, pas seulement le code de sortie du wrapper**. Build confirmé réussi après réparation (27 routes, exit code réel capturé séparément = 0).

**À tester / points d'attention**
- Vérifier sur quelques fiches existantes connues (une « Fournisseur », une « Prestataire externe », une vide/legacy) que les onglets et badges les rangent dans la bonne catégorie à l'écran, sans que la donnée stockée ait changé.
- Créer un prestataire de chaque catégorie en laissant l'email vide ; créer un avec email rempli (contrainte d'unicité toujours active).
- Modifier une fiche avec un type legacy, confirmer qu'elle se pré-sélectionne sur « Prestataire interne », puis qu'un enregistrement sans toucher ce champ écrit bien « Prestataire interne » en base (nettoyage progressif, pas de migration de masse).
- Vérifier le PDF généré d'un bon de commande et l'email de notification admin pour confirmer que la catégorie affichée est la bonne pour chaque fournisseur de test.
- Cette corruption pnpm récurrente (4 fois en une session) mériterait une investigation côté admin de la machine (antivirus/EDR scannant `node_modules`, synchronisation de fichiers) — déjà signalé précédemment dans ce journal.

## 2026-10-20 (suite 4) — Bug : logo de la page de connexion invisible en production

**Demande / Contexte**
En production, le logo de la nouvelle page de connexion ne s'affichait pas, avec en log : `The requested resource isn't a valid image for /LOGO ROSE@300xcoupé.png received text/html; charset=utf-8`.

**Erreurs rencontrées & solutions**
- Écarté : problème de déploiement — `output: "standalone"` copie bien tout `public/` dans l'image Docker ([infra/Dockerfile](infra/Dockerfile) ligne `COPY --from=builder /app/public ./public`, un `COPY` Docker ne fait pas d'expansion shell donc gère les noms spéciaux sans souci), et le fichier était correctement suivi par git. `rplogo.png` (nom simple, utilisé ailleurs via `next/image`) fonctionne, lui, sans problème.
- **Cause réelle** : l'optimiseur d'images intégré de Next.js (route `/_next/image`) refait une requête HTTP interne vers le fichier source avant de l'optimiser ; avec des caractères comme l'espace, `@` et l'accent `é` dans le nom de fichier, cette requête interne est mal réencodée et échoue (404), et Next renvoie sa page d'erreur HTML à la place de l'image — un problème connu de `next/image` avec les noms de fichiers non-ASCII/contenant des espaces.
- **Solution** : renommer le fichier en un nom simple, sans espace ni caractère spécial.

**Modifications apportées**
- `public/LOGO ROSE@300xcoupé.png` renommé en [public/logo-rose.png](public/logo-rose.png) (`git mv`, historique conservé).
- [app/sign-in/[[...sign-in]]/page.tsx](app/sign-in/[[...sign-in]]/page.tsx) : référence mise à jour vers `/logo-rose.png`.

**À tester / points d'attention**
- Confirmer l'affichage du logo en prod après déploiement.
- Les autres fichiers du dossier `public/` avec des noms similaires (espaces/`@`/accents, ex. `RESEAUPUB LOGO MIX COLOR@300xcoupé.png`) ne sont actuellement référencés nulle part via `next/image` — mais s'ils venaient à l'être un jour, les renommer en premier pour éviter le même problème.

## 2026-10-20 (suite 3) — Ajustement du contenu de l'email de notification de paiement

**Demande / Contexte**
Après la première version de la notification « paiement reçu », l'utilisateur a demandé d'afficher plus clairement : le total de la proforma, le total déjà payé (cumulé), le montant payé à l'instant précis (ce paiement), et de remplacer le libellé « Progression du règlement » par « Payé à ...% » ; le « Reste à payer » doit être affiché en rouge pour attirer l'œil.

**Modifications apportées**
- [lib/email/proformaPaiement.ts](lib/email/proformaPaiement.ts) : le tableau récapitulatif affiche maintenant, dans l'ordre, « Total de la proforma », « Total payé » (cumulé = total − reste), « Payé à l'instant » (ce paiement précis), « Payé à X% » (libellé renommé), « Reste à payer » (en rouge `#b91c1c`/`#fef2f2`), puis la marge brute inchangée.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres.

**À tester / points d'attention**
- Vérifier le rendu de l'email reçu (couleurs, alignement) sur un vrai client mail après le prochain paiement réel.

## 2026-10-20 (suite 2) — Bug : timeout de transaction Prisma (P2028) à l'enregistrement d'un paiement

**Demande / Contexte**
En conditions réelles, l'enregistrement d'un paiement sur une proforma a échoué avec `PrismaClientKnownRequestError P2028 : Transaction already closed... The timeout for this transaction was 5000 ms, however 7427 ms passed`. Même famille de bug que celui déjà corrigé sur [app/api/factures/route.ts](app/api/factures/route.ts) (création de facture) : le `prisma.$transaction()` de la route de paiement n'avait pas de timeout explicite, donc le défaut Prisma de 5000 ms s'appliquait, insuffisant quand la base (Supabase) répond un peu lentement.

**Modifications apportées**
- [app/api/factures/[id]/paiements/route.ts](app/api/factures/[id]/paiements/route.ts) : ajout de `{ timeout: 15000 }` (15 secondes) en second argument du `prisma.$transaction()`, même valeur que sur les routes de création/modification de facture.

**Erreurs rencontrées & solutions**
- `P2028 Transaction already closed` → timeout par défaut (5s) trop court pour cette transaction (plusieurs requêtes séquentielles : lecture/écriture CashJournal, CashRegister, Paiement, Invoice). Résolu en portant le timeout à 15s, comme pour les autres transactions de l'app.

**À tester / points d'attention**
- Refaire un paiement en conditions réelles (celles qui ont déclenché l'erreur) pour confirmer que la transaction va désormais au bout.
- Si ce timeout revient à se produire même à 15s, il faudra regarder du côté de la latence réseau vers Supabase plutôt que d'augmenter encore le timeout (symptôme déjà observé ailleurs dans le projet comme transitoire).

## 2026-10-20 (suite) — Notification Admin (avec confetti 🎊) à chaque paiement reçu sur une proforma

**Demande / Contexte**
L'utilisateur veut que les administrateurs soient notifiés par email dès qu'un paiement client est enregistré sur une proforma, avec un résumé complet : numéro et objet de la proforma, client, produits pris, montant payé, reste à payer, pourcentage réglé et marge brute. Demande explicite : utiliser directement les comptes Admin existants de l'app (table `User`/`Role`), pas une liste d'emails en dur ou une variable d'environnement comme pour les autres notifications (`BUDGET_ADMIN_EMAILS`).

**Modifications apportées**
- [lib/email/proformaPaiement.ts](lib/email/proformaPaiement.ts) (nouveau) : `sendProformaPaiementNotification()`. Les destinataires (`adminRecipients()`) sont déterminés en interrogeant directement `prisma.user.findMany({ where: { active: true, role: { canManageUsers: true } } })` — le vrai mécanisme Admin de l'app (même critère que [lib/authz.ts](lib/authz.ts) `requireCanManageUsers`), pas une liste figée. Email avec en-tête vert « 🎊 Paiement réalisé ! », tableau des produits de la proforma, puis montant payé / reste à payer / % de progression du règlement / marge brute (Σ Paiement(PAIEMENT) − Σ Paiement(DEPENSE) de la proforma, même formule que le tableau de bord).
- [app/api/factures/[id]/paiements/route.ts](app/api/factures/[id]/paiements/route.ts) : la requête initiale de la facture inclut désormais `totalTTC`, `devise` et les `produits` (désignation + quantité). Après la transaction, uniquement pour `type === "PAIEMENT"` (pas pour une `DEPENSE`), recalcul de la marge via `paiement.groupBy` puis appel fire-and-forget (erreur seulement loguée, ne bloque jamais la réponse) à `sendProformaPaiementNotification`.

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit`, `next lint` propres dès la première passe.

**À tester / points d'attention**
- Vérifier qu'au moins un utilisateur actif a un rôle avec `canManageUsers = true` et un email valide en base (sinon `adminRecipients()` renvoie une liste vide et aucun email n'est envoyé, silencieusement).
- Tester un vrai paiement en conditions réelles (SMTP `EMAIL_HOST`/`EMAIL_USER`/`EMAIL_PASS` configurés) pour confirmer la réception et le rendu de l'email.
- Confirmer qu'une `DEPENSE` (dépense rattachée à une proforma) ne déclenche bien aucune notification — seul un paiement client (`PAIEMENT`) le fait.

## 2026-10-20 — Refonte UI/UX de la page de connexion (sign-in)

**Demande / Contexte**
L'utilisateur a fourni le code source de la page de connexion de CampTrack (autre app de l'entreprise) comme référence de style — écran scindé en deux, panneau de marque sombre avec cercles lumineux flous et liste de fonctionnalités, panneau de formulaire épuré — et a demandé de reprendre cette structure pour Proforma, mais avec la charte graphique propre à Proforma (couleur `#ef0b53`, et non le `#d61353` de CampTrack).

**Modifications apportées**
- [app/sign-in/[[...sign-in]]/page.tsx](app/sign-in/[[...sign-in]]/page.tsx) : réécriture complète. Panneau gauche (visible ≥ lg) fond `#0a0a0a` avec 3 cercles dégradés `#ef0b53` en arrière-plan, badge « RP » + nom « Reseaupub », accroche, liste de 4 fonctionnalités clés de l'app (facturation, fournisseurs/BC, budget/trésorerie, tableaux de bord), pied de page. Panneau droit : logo `LOGO ROSE@300xcoupé.png` (choisi car entièrement rose, lisible sur fond clair — `rplogo.png` écarté car son texte noir ne convenait pas), titre « Bienvenue », composant `<SignIn>` de Clerk stylisé via le prop `appearance` (uniquement des clés d'éléments documentées : `rootBox`, `card`, `headerTitle/Subtitle`, `formButtonPrimary`, `formFieldInput/Label`, `footerActionLink`, `dividerLine/Text`, `socialButtonsBlockButton`) pour que les champs et le bouton reprennent la couleur `#ef0b53` et les arrondis de la charte. Le pied de page « Secured by Clerk » de Clerk n'a volontairement pas été masqué (conditions d'utilisation Clerk).

**Erreurs rencontrées & solutions**
- `pnpm build` a échoué avec `Cannot find module '.../next/dist/client/components/builtin/global-not-found'` (MODULE_NOT_FOUND) — même symptôme de corruption du store pnpm que lors d'un précédent build (dossier `node_modules/next` vidé), sans rapport avec le code modifié. Résolu par `pnpm install --force`, puis `pnpm build` a abouti (27 routes, exit code 0). Si ce symptôme réapparaît régulièrement, il peut être utile d'investiguer la cause sur cette machine (antivirus, synchronisation de fichiers, etc. qui viderait le store pnpm).

**À tester / points d'attention**
- `tsc --noEmit`, `next lint` et `pnpm build` tous propres (vérifiés après l'implémentation).
- Vérifier visuellement le rendu sur mobile (le panneau gauche est masqué sous `lg`, un badge + logo compact apparaissent alors en haut du formulaire) et sur différents navigateurs avant mise en ligne.
- Tester le flux de connexion complet (champs, bouton, lien "mot de passe oublié"/inscription selon configuration Clerk) en conditions réelles après déploiement.

## 2026-10-17 (suite) — Refonte complète du Tableau de bord (trésorerie, marge brute, indicateurs de décision)

**Demande / Contexte**
L'ancien tableau de bord (`/dashboard`) était statique (pas de filtres, totaux toutes années confondues peu actionnables). L'utilisateur (chef d'entreprise) voulait un vrai outil de pilotage avec deux vues — « Général » et « Ce mois » — centré sur ce qui aide à la décision : la trésorerie disponible et sa tendance, la marge brute par proforma, le détail des entrées/sorties du mois avec graphiques, et d'autres indicateurs utiles, le tout simple à lire pour un non-technicien. `/statistiques` (page plus riche, déjà existante) reste intouchée à part, décision actée avec l'utilisateur pour éviter la confusion entre les deux pages qui s'appelaient toutes les deux « Tableau de Bord ».

Décisions actées avant l'implémentation :
- Marge brute = uniquement `Paiement(PAIEMENT) − Paiement(DEPENSE)` par proforma (confirmé par de nombreux exemples réels en base : carburant, réparations, location de panneaux, etc., toujours rattachés à une facture). Demandes de Budget et Bons de Commande Fournisseurs volontairement exclus du calcul pour l'instant.
- Suivi des campagnes CampTrack : hors scope de cette itération (aucun endpoint « campagnes en cours » n'existe encore côté CampTrack — à faire plus tard séparément).

**Modifications apportées**
- [app/api/dashboard/route.ts](app/api/dashboard/route.ts) : réécriture complète. Accepte `?view=global|month`. Trésorerie (soldes par caisse + tendance 30 jours) calculée une fois et partagée par les deux vues. Vue Général : évolution de trésorerie 12 mois (reconstruite à rebours depuis le solde réel actuel, pas depuis `CashJournal.solde` qui peut dériver), marge brute par proforma (`invoice.findMany` + `paiement.groupBy`, zéro N+1, conversion de devise via la même table que `/api/statistiques`), et 4 indicateurs supplémentaires (taux de conversion proforma→payée/soldée, top 5 clients débiteurs, délai moyen de règlement, impayés anciens +30j). Vue Ce mois : lignes d'entrée/sortie détaillées du mois (avec exclusion des transferts internes entre caisses visibles, logique reprise exactement de `journal-caisse/page.tsx`), totaux, fluctuation quotidienne, marge brute (paiements proforma) du mois.
- [app/(main)/dashboard/page.tsx](app/(main)/dashboard/page.tsx) : réécriture complète. `Tabs` shadcn (Général/Ce mois), données hissées au niveau page (pas dans les onglets, pour éviter un refetch à chaque clic — Radix démonte le contenu inactif) ; vue Général chargée au montage, vue Ce mois chargée paresseusement au premier clic puis mise en cache.
- [components/StatCard.tsx](components/StatCard.tsx) (nouveau) : carte KPI partagée, avec un nouveau prop `trend` optionnel (flèche + libellé, jamais de % complexe) — factorise les deux implémentations dupliquées qui existaient (`dashboard/page.tsx` et `statistiques/page.tsx`, cette dernière volontairement laissée inchangée).
- [components/dashboard/](components/dashboard/) (nouveau dossier) : `TresorerieSection.tsx`, `CashFlowEvolutionChart.tsx`, `MargeProformaSection.tsx`, `CashJournalLinesCard.tsx`, `MonthlyFluctuationChart.tsx`, `ExtraIndicatorsSection.tsx`.
- [components/DashboardPageSkeleton.tsx](components/DashboardPageSkeleton.tsx) (nouveau).

**Erreurs rencontrées & solutions**
Aucune — `tsc --noEmit` et `next lint` propres dès la première passe.

**À tester / points d'attention**
- Comparer les soldes par caisse affichés avec `/journal-caisse` (doivent être identiques).
- Vérifier que les lignes « Transfert depuis/vers caisse ID X » entre deux caisses visibles n'apparaissent pas dans les totaux Entrées/Sorties du mois, alors qu'elles apparaissent dans le journal brut.
- Comparer la marge brute de 3-5 proformas de la table avec la « Marge nette générée » déjà affichée sur `facture/[id]/page.tsx` pour ces mêmes factures — doivent être égales.
- Vérifier dans les DevTools réseau qu'un seul appel `?view=month` est fait au premier clic sur l'onglet « Ce mois », jamais répété ensuite.
- Le suivi des campagnes CampTrack reste à ajouter dans une itération séparée (nécessite un nouvel endpoint côté CampTrack).

## 2026-10-17 (suite 2) — Vraie cause du crash identifiée : bug upstream React, contourné via le middleware

**Demande / Contexte**
Après la correction du `await` manquant sur `auth.protect()`, le crash « Rendered more hooks than during the previous render » s'est reproduit avec une stack trace complète et non minifiée, montrant que l'erreur se produit **entièrement à l'intérieur du code compilé de Next.js/React** (`Router`, `useMemo`, dans `next_dist_client`/`react-dom` compilé) — aucune frame de code applicatif. Recherche approfondie pour confirmer la cause exacte avant de tenter un nouveau correctif.

**Erreurs rencontrées & solutions**
- **Cause confirmée** : il s'agit d'un bug connu et documenté de **React lui-même** (facebook/react#33580, suivi côté Next.js sous vercel/next.js#63121 — des dizaines de rapports dupliqués), déclenché par le pattern exact utilisé dans [app/page.tsx](app/page.tsx) : un `redirect()` de Next.js appelé dans un Server Component **juste après** un `await currentUser()`/`await auth()`. C'est littéralement l'exemple de reproduction cité dans le rapport du bug upstream (`const session = await auth(); if (session) redirect("/dashboard")`). Le correctif officiel n'est arrivé dans React/Next que bien après la version utilisée ici (Next 15.4.4 / React 19.1.0) — aucun patch n'existait pour cette ligne de version au moment des faits.
- **Solution retenue** : contourner complètement ce chemin de code bogué plutôt que d'attendre un correctif amont. La résolution de la destination post-connexion (`/sign-in` ou la première section autorisée par le rôle) est déplacée du Server Component `app/page.tsx` vers [middleware.ts](middleware.ts), sous forme de **redirection HTTP directe** (`NextResponse.redirect()`) — qui n'implique aucun rendu React côté client pour `/`, donc ne peut pas déclencher ce bug.

**Modifications apportées**
- [middleware.ts](middleware.ts) : `/` retirée de `isPublicRoute` ; nouveau bloc en tout début de middleware qui calcule la destination (`resolveLandingUrl`) et effectue la redirection HTTP directement, avant toute autre logique.
- [app/page.tsx](app/page.tsx) : simplifié au strict minimum (plus de `await` suivi d'un `redirect()`) — ce composant ne devrait normalement plus jamais s'exécuter puisque le middleware intercepte systématiquement `/` en premier ; conservé uniquement comme filet de sécurité volontairement inoffensif.

**À tester / points d'attention**
- Redémarrer complètement le serveur (dev et prod) et tester le flux de connexion plusieurs fois de suite, y compris en visitant directement `/` déjà connecté et déjà déconnecté.
- Si un crash similaire réapparaît ailleurs dans l'app, chercher le même pattern (`redirect()` après un `await` dans un Server Component avec un Suspense/`loading.tsx` dans l'arbre) — c'est la signature de ce même bug upstream, pas nécessairement un nouveau problème.

## 2026-10-17 (suite) — `auth.protect()` appelé sans `await` dans le middleware (vraie cause probable du crash)

**Demande / Contexte**
Après la correction de `app/layout.tsx` (archivage bloquant), l'utilisateur a reproduit le crash en local et fourni les logs complets : une erreur d'hydratation sur `/sign-in` (bénigne, React se régénère tout seul), un crash « Rendered more hooks than during the previous render » survenant **à l'intérieur du code interne de Next.js** (`app-router.tsx`, pas dans le code applicatif), et surtout une vraie erreur serveur non gérée après rafraîchissement : `⨯ unhandledRejection: Error: NEXT_HTTP_ERROR_FALLBACK;404`, provenant de `authHandler.protect()` (Clerk).

**Erreurs rencontrées & solutions**
- **Cause trouvée** : [middleware.ts](middleware.ts) ligne 39 appelait `auth.protect()` (fonction **asynchrone** de Clerk) **sans `await`**, à l'intérieur d'un `try { ... } catch { ... }`. Comme l'appel n'était pas attendu, le `catch` ne pouvait jamais intercepter son rejet (qui survient de façon asynchrone, après que le bloc `try` synchrone se soit déjà terminé sans erreur apparente). Résultat concret : quand un utilisateur non authentifié arrivait sur une route protégée, `auth.protect()` rejetait en interne (Clerk appelle `notFound()` de Next.js par défaut), ce rejet partait en erreur serveur non gérée, et la redirection propre vers `/sign-in` prévue dans le `catch` ne s'exécutait **jamais**. Ça laissait le client recevoir une réponse incohérente, plausiblement à l'origine des mismatchs d'hydratation et du crash du routeur Next.js observés côté navigateur.
- **Solution** : ajout du `await` manquant (`await auth.protect();`).
- Le crash « Rendered more hooks » dans `app-router.tsx` (code interne Next.js, survenu juste après un rebuild Fast Refresh anormalement lent de ~100 secondes) est très probablement un artefact de Turbopack/HMR en développement local, aggravé par l'incohérence causée par le bug ci-dessus — pas un bug dans le code applicatif (audit complet des composants React de l'app n'a révélé aucune violation des règles des hooks).

**Modifications apportées**
- [middleware.ts](middleware.ts) : `auth.protect()` → `await auth.protect()`.

**À tester / points d'attention**
- Redémarrer complètement le serveur de dev (pas juste compter sur le Hot Reload) et retester le flux de connexion plusieurs fois de suite, y compris avec un compte non authentifié arrivant sur une route protégée.
- Redéployer en production et surveiller si le crash signalé initialement se reproduit.

## 2026-10-17 — Archivage automatique bloquant sur chaque page (crash au login en production)

**Demande / Contexte**
L'utilisateur a signalé un crash complet de l'app au chargement (« Application error: a client-side exception has occurred ») lors de la connexion, avec en console une erreur React minifiée #310 (« Rendered more hooks than during the previous render »), puis une seconde erreur `Clerk: Failed to load Clerk (code="failed_to_load_clerk_js_timeout")`. Un rafraîchissement de la page résout systématiquement le problème.

**Erreurs rencontrées & solutions**
- Audit complet de tous les composants React modifiés récemment (ordre des hooks, retours anticipés dans `CommandeStatutControl`, `EditCommandeFournisseurModal`, `FournisseurProduits`, `app/(main)/facture/[id]/page.tsx`, `app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx`, `AppSidebar`, etc.) : **aucune violation des règles des hooks trouvée** dans le code applicatif.
- L'erreur React #310 est très probablement une **conséquence** du vrai problème, pas sa cause : le timeout de chargement de Clerk (`failed_to_load_clerk_js_timeout`) laisse l'app dans un état incohérent, ce qui perturbe le rendu des composants dépendant de `useUser()`/`ClerkProvider` (ex: `AppSidebar`).
- **Cause racine identifiée** : [app/layout.tsx](app/layout.tsx) (layout racine, `force-dynamic`, donc exécuté à CHAQUE requête, pour CHAQUE utilisateur, sur CHAQUE page) faisait `await archiveOldInvoices()` — une requête d'écriture en base — avant de rendre quoi que ce soit. Ça bloquait l'envoi du HTML tant que la requête DB n'était pas terminée. Si Supabase répond lentement (déjà observé plusieurs fois durant cette session), ça retarde le chargement de la page entière, ce qui peut suffire à faire dépasser le délai de chargement du script Clerk côté navigateur → timeout → app cassée. Un rafraîchissement réussit généralement car Clerk a déjà mis son script en cache.
- [lib/archive-service.ts](lib/archive-service.ts) : `archiveOldInvoices()` instanciait en plus son propre `new PrismaClient()` séparé du pool partagé de l'app (`lib/prisma.ts`), au lieu de le réutiliser — corrigé.

**Modifications apportées**
- [lib/archive-service.ts](lib/archive-service.ts) : utilise désormais le client Prisma partagé (`lib/prisma.ts`) au lieu d'en créer un nouveau.
- [app/layout.tsx](app/layout.tsx) : `archiveOldInvoices()` n'est plus `await`é (fire-and-forget, ne bloque plus jamais le rendu d'une page) et est limité à une exécution par heure par process serveur (évite de marteler la base à chaque requête).

**À tester / points d'attention**
- Redéployer et surveiller si le crash au login se reproduit. Si ça persiste malgré cette correction, le problème serait alors probablement lié à la connectivité réseau du VPS vers les serveurs de Clerk (DNS, pare-feu, latence) plutôt qu'au code de l'application — à investiguer côté infra si besoin.
- Envisager à terme de sortir complètement l'archivage automatique du cycle de requête HTTP (vrai cron job plutôt qu'un hook dans le layout), `lib/archive-service.ts` a déjà un point d'entrée CLI (`require.main === module`) prévu pour ça.

## 2026-10-11 (suite) — Correction timeout de transaction à la création d'une facture (P2028)

**Demande / Contexte**
L'utilisateur a rencontré une erreur lors de la création d'une facture : `PrismaClientKnownRequestError P2028 — Transaction API error: Transaction not found`, après ~19 secondes d'attente, en échouant sur `tx.produit.findUnique()`.

**Erreurs rencontrées & solutions**
- **Cause** : `POST /api/factures` ouvrait sa transaction Prisma (`prisma.$transaction(async (tx) => {...})`) sans timeout explicite, donc avec la valeur par défaut (5 secondes). La route d'édition (`PATCH /api/factures/[id]`) avait déjà été corrigée avec `{ timeout: 15000 }`, mais la route de création ne l'avait jamais reçu. Avec une réponse Supabase plus lente que d'habitude, la transaction a dépassé les 5 secondes et a été fermée côté serveur pendant que le code essayait encore de l'utiliser.
- **Solution** :
  - [app/api/factures/route.ts](app/api/factures/route.ts) : ajout de `{ timeout: 15000 }` sur la transaction de création (même valeur que la route d'édition).
  - Dans la même transaction, la création des lignes de produits (`InvoiceProduit`) est passée de `Promise.all(produits.map(...))` à une boucle `for` séquentielle — une transaction interactive Prisma est liée à une seule connexion, donc des requêtes « concurrentes » sur `tx` ne s'exécutent pas réellement en parallèle et n'apportaient qu'une latence/charge inutile, augmentant le risque de dépasser le timeout sur les proformas à plusieurs lignes.

**À tester / points d'attention**
- Recréer une facture avec plusieurs produits pour confirmer que l'erreur ne se reproduit plus, y compris en cas de lenteur réseau vers Supabase.

## 2026-10-11 — Remise sur le Total HT des proformas/factures

**Demande / Contexte**
Les proformas n'avaient aucune notion de remise. L'utilisateur veut pouvoir cocher une case « Remise » à la création et à l'édition d'une proforma, puis choisir entre un pourcentage du Total HT ou un montant fixe à déduire. Décision validée : la TVA (18%) se calcule sur le HT **après** remise (pratique standard de facturation), pas sur le HT brut — `Total TTC = (HT − Remise) + TVA`. Retour utilisateur sur l'affichage : la ligne « Remise » doit apparaître **avant** la ligne « Total HT », et la ligne « Total HT » doit montrer le montant original **barré** suivi du montant net, plutôt qu'une simple ligne de déduction après coup.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : nouvel enum `DiscountType` (`POURCENTAGE`/`MONTANT`) et 4 nouveaux champs sur `Invoice` : `isDiscountEnabled`, `discountType`, `discountValue` (valeur brute saisie), `discountAmount` (montant calculé, toujours stocké comme `tva`/`totalTTC`, jamais recalculé à la lecture). Migration `prisma/migrations/20261011205929_add_remise_invoice/`, aucun backfill nécessaire (défauts `false`/`0` n'affectent pas les factures existantes).
- [lib/constants.ts](lib/constants.ts) : `DISCOUNT_TYPE`/`DISCOUNT_TYPE_OPTIONS` (même pattern que `DEVISE`/`UNITE_DUREE`).
- [app/api/factures/route.ts](app/api/factures/route.ts) (POST) et [app/api/factures/[id]/route.ts](app/api/factures/[id]/route.ts) (`updateFacture`, PATCH/PUT) : calcul `discountAmount` (plafonné au Total HT, ne peut pas rendre le HT net négatif) → TVA calculée sur `totalHT − discountAmount` → `totalTTC`. Côté édition, la condition de recalcul est élargie pour se déclencher aussi quand seuls les champs de remise changent (sans toucher aux produits) ; la cascade `resteAPayer = round(totalTTC − Σpaiements)` déjà existante reste inchangée, elle utilise simplement le nouveau `totalTTC`.
- [components/FactureForm.tsx](components/FactureForm.tsx) : nouveau bloc Switch + Select(type) + Input(valeur) dans la carte Configuration (même pattern que le switch TVA existant) ; carte Récapitulatif mise à jour (Remise avant Total HT, Total HT barré + montant net).
- [app/(main)/facture/[id]/page.tsx](app/(main)/facture/[id]/page.tsx) : mêmes contrôles en mode édition inline (header de la carte « Objet de la Mission »), mêmes calculs réactifs (`currentDiscountAmount`/`currentTotalHTApresRemise`), même affichage dans la carte « Récapitulatif Financier ».
- [lib/pdf.ts](lib/pdf.ts) : nouveau helper `drawStrikethroughText` (pdf-lib n'a pas de style barré natif — dessine le texte puis trace un trait fin dessus) ; ligne « Remise » insérée avant « Total HT », qui affiche désormais le montant original barré suivi du montant net quand une remise est active.
- [app/(main)/facture/page.tsx](app/(main)/facture/page.tsx) : colonne « Remise » ajoutée à l'export Excel, entre Total HT et TVA.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Créer une proforma avec une remise en % et vérifier HT (barré + net)/Remise/TVA/TTC dans le formulaire puis après création.
- Idem avec un montant fixe, et vérifier le plafonnement (remise > HT ne doit pas donner un HT net négatif).
- Éditer une proforma existante pour activer/modifier/désactiver la remise, en particulier si des paiements existent déjà (vérifier que `resteAPayer` se recalcule correctement).
- Télécharger le PDF et vérifier l'affichage barré + montant net sur la ligne Total HT, et la ligne Remise juste au-dessus.
- Vérifier la nouvelle colonne Remise dans l'export Excel.

## 2026-10-11 (suite) — Workflow complet de validation des bons de commande fournisseurs (statut partout + édition en brouillon)

**Demande / Contexte**
L'admin doit pouvoir changer le statut d'un bon de commande fournisseur depuis n'importe quel écran (liste globale, onglet « Bons de Commande » d'un fournisseur, et la page de détail/PDF — qui n'avait jusqu'ici aucun contrôle de statut). Une fois un bon passé à « Validée », les autres utilisateurs (non-admin) doivent avoir accès à un seul bouton : confirmer l'envoi, ce qui fait passer le bon à « Livrée » (fin du processus pour un non-admin). Par ailleurs, tant qu'un bon est en « Brouillon », il doit être possible de le modifier intégralement (lignes/produits, TVA/AIB, proformas associées, date) via un bouton dédié — cette capacité d'édition n'existait pas du tout jusqu'ici (seule la création existait).

**Modifications apportées**
- [lib/commandeFournisseurCalc.ts](lib/commandeFournisseurCalc.ts) (nouveau) : extraction des calculs partagés (taux TVA/AIB, calcul de surface/prix d'une ligne, calcul HT→TVA→TTC→AIB→Net, liste des statuts de proforma associables) — précédemment dupliqués entre la route de création et maintenant aussi la route d'édition ; réutilisé par les deux pour éviter une 4ᵉ divergence de formule comme celles corrigées plus tôt aujourd'hui.
- [app/api/fournisseurs/commandes/[commandeId]/route.ts](app/api/fournisseurs/commandes/[commandeId]/route.ts) :
  - `PATCH` (changement de statut) : nouvelle règle d'autorisation — un admin (`BUDGET_ADMIN_EMAILS`) peut changer le statut librement ; un non-admin ne peut faire **qu'une seule transition** : confirmer l'envoi d'un bon `VALIDEE` → `LIVREE` (403 sinon).
  - `PUT` (nouveau) : modification complète d'un bon de commande — remplace les lignes et les proformas associées, recalcule HT/TVA/AIB/TTC/Net, revalide les proformas (statuts associables). Refusé (403) si le bon n'est plus en `BROUILLON`.
- [components/fournisseurs/CommandeStatutControl.tsx](components/fournisseurs/CommandeStatutControl.tsx) (nouveau) : composant partagé encapsulant la règle d'affichage — admin et statut non verrouillé → menu déroulant complet ; non-admin et statut `VALIDEE` → bouton « Confirmer l'envoi » ; sinon → badge en lecture seule. Réutilisé dans les 3 écrans pour éviter de dupliquer cette logique.
- [components/fournisseurs/EditCommandeFournisseurModal.tsx](components/fournisseurs/EditCommandeFournisseurModal.tsx) (nouveau) : modale d'édition complète d'un bon de commande en brouillon (mêmes champs que la création — lignes/produits, dimensions, TVA/AIB, proformas — fournisseur fixe et non modifiable), soumet en `PUT`.
- [app/(main)/fournisseur/commandes/page.tsx](app/(main)/fournisseur/commandes/page.tsx) et [components/fournisseurs/FournisseurCommandes.tsx](components/fournisseurs/FournisseurCommandes.tsx) : remplacement de l'affichage de statut par `CommandeStatutControl` (le second n'avait jusqu'ici aucun contrôle, juste un badge statique).
- [app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx](app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx) : ajout du contrôle de statut dans l'en-tête (remplace le badge statique) ; nouveau bouton « Modifier » dans la barre d'actions, visible uniquement si `statut === BROUILLON`, ouvrant `EditCommandeFournisseurModal`.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Tester les 3 écrans avec un compte admin (menu déroulant complet partout) et un compte non-admin (badge partout, sauf bouton « Confirmer l'envoi » quand `VALIDEE`).
- Tester directement l'API : `PATCH` avec un compte non-admin sur une transition autre que VALIDEE→LIVREE doit renvoyer 403 ; `PUT` sur un bon non-BROUILLON doit renvoyer 403.
- Modifier un bon en brouillon (ajouter/retirer des lignes, changer TVA/AIB, changer les proformas associées) et vérifier que les totaux et le PDF reflètent bien les nouvelles valeurs après enregistrement.

---

## 2026-10-11 — Modification des produits fournisseur (fonctionnalité manquante)

**Demande / Contexte**
L'utilisateur a signalé ne pas pouvoir modifier les produits du catalogue d'un fournisseur sur son VPS. Après clarification, ce n'est pas un bug spécifique à la production : la fonctionnalité d'édition n'avait tout simplement jamais été construite pour `ProduitFournisseur` — seules la création et la gestion des photos (ajoutées le 2026-10-06) existaient.

**Modifications apportées**
- [app/api/fournisseurs/produits/[id]/route.ts](app/api/fournisseurs/produits/[id]/route.ts) (nouveau) : `PUT` pour modifier désignation/description/prixUnitaire/typeUnite d'un produit existant (JSON, validation Zod), renvoie le produit avec ses photos.
- [components/fournisseurs/EditProduitDialog.tsx](components/fournisseurs/EditProduitDialog.tsx) (nouveau) : dialogue de modification, mêmes champs que le formulaire de création.
- [components/fournisseurs/FournisseurProduits.tsx](components/fournisseurs/FournisseurProduits.tsx) : ajout d'un bouton crayon en haut à droite de chaque carte produit (indépendant du clic sur la carte qui ouvre la galerie photos) ouvrant `EditProduitDialog`.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Vérifier la modification d'un produit (prix, désignation, unité) et que les photos restent bien affichées après modification.
- Déployer sur le VPS pour que l'utilisateur confirme que le bouton de modification est bien présent.

---

## 2026-10-06 (suite 5) — Validation admin des bons de commande fournisseurs (email + restriction de statut)

**Demande / Contexte**
À la création d'un bon de commande fournisseur, un email doit être envoyé aux admins pour validation, et seuls les profils admin doivent pouvoir changer le statut du bon de commande (actuellement n'importe quel utilisateur ayant accès à la page pouvait changer librement le statut, sans aucune vérification serveur). Décision validée avec l'utilisateur : réutiliser directement la même liste d'admins que pour les Demandes de Budget (`BUDGET_ADMIN_EMAILS`, via `lib/budgetAuth.ts`), pas de nouvelle liste séparée.

**Modifications apportées**
- [lib/email/commandeFournisseur.ts](lib/email/commandeFournisseur.ts) (nouveau) : `sendCommandeFournisseurCreeeNotification(commande)`, calqué exactement sur `lib/email/demandeBudget.ts` (même template HTML, même fonction `adminRecipients()` lisant `BUDGET_ADMIN_EMAILS`, retour silencieux si la liste est vide). Email envoyé aux admins avec le détail du bon de commande (lignes, montant net) et un lien direct vers la page de détail.
- [app/api/fournisseurs/commandes/route.ts](app/api/fournisseurs/commandes/route.ts) : POST — après création, appel fire-and-forget (`.catch(console.error)`) à `sendCommandeFournisseurCreeeNotification`, même pattern que `app/api/demandes-budget/route.ts`. Le `include` de la création ajoute `fournisseur: true` (nécessaire pour l'email).
- [app/api/fournisseurs/commandes/[commandeId]/route.ts](app/api/fournisseurs/commandes/[commandeId]/route.ts) : PATCH (changement de statut) protégé par `requireBudgetAdmin()` en tout début de handler — renvoie 401/403 si l'utilisateur n'est pas authentifié ou n'est pas dans `BUDGET_ADMIN_EMAILS`.
- [app/(main)/fournisseur/commandes/page.tsx](app/(main)/fournisseur/commandes/page.tsx) : récupère le rôle via la route existante `GET /api/demandes-budget/me-role` (réutilisée telle quelle, même liste d'admins) ; le sélecteur de statut n'est affiché que si `isAdmin` est vrai — sinon un badge en lecture seule s'affiche, comme pour les statuts déjà verrouillés (LIVREE/ANNULEE).

**Erreurs rencontrées & solutions**
- `npx prisma generate` était bloqué depuis plusieurs entrées précédentes par une erreur `EPERM` (fichier verrouillé par le serveur `next dev` de l'utilisateur). Résolu : l'utilisateur a arrêté son serveur, la génération a réussi.

**À tester / points d'attention**
- `npx tsc --noEmit` et `npx next lint` relancés avec succès (aucune erreur) sur l'ensemble des changements accumulés aujourd'hui (TVA/AIB, proformas associées, surface /10000, photos produits, et cette validation admin).
- Tester en conditions réelles : créer un bon de commande → vérifier la réception de l'email par les adresses `BUDGET_ADMIN_EMAILS` ; tenter de changer le statut avec un compte non-admin (le sélecteur ne doit pas apparaître, et un appel direct à l'API doit renvoyer 403) ; changer le statut avec un compte admin (doit fonctionner normalement).

## 2026-10-06 (suite 4) — Photos sur les produits fournisseur + affichage en cartes

**Demande / Contexte**
Chaque produit du catalogue d'un fournisseur doit pouvoir avoir une ou plusieurs photos pour l'illustrer, et l'affichage de la liste des produits doit passer d'un tableau à des cartes (cards) pour faciliter la lecture visuelle.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : nouveau modèle `ProduitFournisseurPhoto` (id, produitFournisseurId, url, fileName, fileType, createdAt — `onDelete: Cascade`), relation `photos` ajoutée sur `ProduitFournisseur`. Migration `prisma/migrations/20261006093552_add_produit_fournisseur_photos/`.
- [lib/uploadProduitFournisseur.ts](lib/uploadProduitFournisseur.ts) (nouveau) : `saveProduitFournisseurPhotos(produitId, files)` écrit les fichiers dans `public/Upload/ProduitFournisseur/<produitId>/...` et retourne les métadonnées à persister — même pattern que `lib/uploadDemandeBudget.ts`/`lib/uploadFactureFournisseur.ts` (y compris `describeFsError`).
- [app/api/fournisseurs/produits/route.ts](app/api/fournisseurs/produits/route.ts) : le `POST` passe de JSON à `multipart/form-data` (`request.formData()`) pour accepter des fichiers `photos` en plus des champs produit existants ; `GET` inclut désormais `photos`.
- [app/api/fournisseurs/produits/[id]/photos/route.ts](app/api/fournisseurs/produits/[id]/photos/route.ts) (nouveau) : `POST` pour ajouter des photos à un produit déjà existant, `DELETE ?photoId=` pour en retirer une (suppression de la ligne en base uniquement, le fichier reste sur disque — comportement identique aux autres pièces jointes du projet, aucune route existante ne nettoie les fichiers physiques).
- [components/fournisseurs/ProduitPhotosDialog.tsx](components/fournisseurs/ProduitPhotosDialog.tsx) (nouveau) : dialogue galerie d'un produit (grille de miniatures, suppression au survol, zone d'ajout de nouvelles photos).
- [components/fournisseurs/FournisseurProduits.tsx](components/fournisseurs/FournisseurProduits.tsx) : remplacement du `<Table>` par une grille de `Card` (image de couverture = première photo ou icône de remplacement, badge « +N photos » si plusieurs, désignation, description tronquée, unité, prix) ; clic sur une carte → ouvre `ProduitPhotosDialog`. Le formulaire de création accepte désormais un sélecteur de photos multiple avec aperçus (miniatures + suppression avant envoi), soumis en `FormData`.

**Erreurs rencontrées & solutions**
- `npx prisma generate` est resté bloqué un moment par une erreur `EPERM` (fichier verrouillé par le serveur `next dev` de l'utilisateur, qui gardait l'ancien client Prisma chargé en mémoire). Résolu après l'arrêt du serveur par l'utilisateur — `tsc --noEmit` et `next lint` ont ensuite été relancés avec succès sur l'ensemble des changements accumulés (voir entrée « suite 5 »).

**À tester / points d'attention**
- Tester la création d'un produit avec plusieurs photos, l'ajout de photos sur un produit existant, la suppression d'une photo, et l'affichage de la grille de cartes avec et sans photo.
- Vérifier en production que `public/Upload/` est bien un volume persistant sur le VPS (point déjà documenté comme non vérifié pour les autres uploads du projet).

---

## 2026-10-06 (suite 3) — Retour définitif à la conversion de surface /10000 (correction d'une erreur sur le bon de commande papier)

**Demande / Contexte**
Après avoir ajouté une colonne d'affichage « Surface (m²) » dans les formulaires de création de BCF (calculée avec la convention /1000 validée dans l'entrée précédente), l'utilisateur a précisé que la conversion correcte est en réalité **/10000** — y compris pour le calcul du prix, pas seulement pour l'affichage. Confirmé explicitement malgré l'avertissement que cela ne reproduirait plus les chiffres du bon de commande papier n°095 (9622,8 / 11355 / 11066) : ce document papier contenait donc lui-même une erreur de calcul de surface, qui ne doit pas être reproduite dans l'application.

**Modifications apportées**
- [app/api/fournisseurs/commandes/route.ts](app/api/fournisseurs/commandes/route.ts), [components/CommandeFournisseurModal.tsx](components/CommandeFournisseurModal.tsx), [components/fournisseurs/NewCommandeForm.tsx](components/fournisseurs/NewCommandeForm.tsx) : conversion de surface repassée à `(largeur_cm × hauteur_cm) / 10000` (conversion géométrique standard cm²→m²) partout — calcul du prix ET colonne d'affichage « Surface (m²) » désormais alignés sur /10000.

**Erreurs rencontrées & solutions**
Aucune — correction directe suite à confirmation explicite de l'utilisateur.

**À tester / points d'attention**
- En réexaminant le bon de commande papier 095 : avec /10000 et la quantité correctement multipliée, HT = (99×54/10000) × 10 × 1800 = 0,5346 × 10 × 1800 = **9622,8** — exactement le même résultat qu'avec /1000 sans multiplier par la quantité. Les deux hypothèses coïncidaient uniquement parce que Qté=10 sur cet exemple précis (10 = le facteur d'écart entre /1000 et /10000). Il n'y avait donc pas d'« erreur de saisie » sur ce bon de commande : la vraie formule a toujours été Surface(/10000) × Qté × PU/m², ce qui confirme que /10000 est la bonne conversion. À vérifier sur un bon de commande avec une quantité différente de 10 pour confirmer definitivement.

---

## 2026-10-06 (suite 2) — Correction du modèle TVA/AIB d'après un bon de commande papier réel

**Demande / Contexte**
L'utilisateur a fourni la photo d'un bon de commande fournisseur papier réel (n°095, MARK ISRO) avec le calcul concret déjà en usage dans l'entreprise. En reconstituant le calcul chiffre par chiffre, trois écarts sont apparus par rapport à ce qui avait été codé dans les deux précédentes entrées du jour :
1. La conversion de surface utilise **/1000** (convention métier, prix au m² calibré dessus), et non /10000 (conversion géométrique stricte cm²→m²) comme cela avait été « corrigé » à tort précédemment.
2. Le taux d'AIB est de **3%**, pas 5%.
3. **L'AIB ne s'ajoute pas au Total TTC.** Le Total TTC = HT + TVA uniquement. L'AIB (calculée sur le HT) se **déduit** du TTC pour obtenir un nouveau montant, le **Montant Net**, qui est la somme réellement versée au fournisseur (l'AIB étant une retenue reversée directement aux impôts par Reseaupub).

Formule confirmée et vérifiée sur l'exemple réel (Surface 99×54cm, Qté 10, PU/m² 1800) : HT = 9622,8 ; TVA 18% = 1732 ; TTC = 11355 ; AIB 3% = 289 ; Montant Net = TTC − AIB = 11066. Un point a été vérifié avec l'utilisateur : sur cet exemple précis, la quantité (10) ne multipliait pas le montant HT — confirmé comme une erreur de saisie sur ce bon de commande particulier, la quantité doit bien multiplier normalement (Surface × Qté × PU/m²), ce qui était déjà le comportement du code.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : nouveau champ `montantNet` sur `CommandeFournisseur`. Migration `prisma/migrations/20261006083326_add_montant_net_commande_fournisseur/`, avec recalcul des bons de commande déjà créés aujourd'hui (`montantAib` à 3%, `totalTTC` = HT+TVA sans AIB, `montantNet` = TTC−AIB) — aucune donnée historique antérieure à cette feature n'est touchée.
- [app/api/fournisseurs/commandes/route.ts](app/api/fournisseurs/commandes/route.ts) : `TAUX_AIB` passé à 0.03 ; conversion de surface passée à `/1000` ; `totalTTC` ne contient plus l'AIB ; nouveau calcul `montantNet = totalTTC - montantAib`, persisté.
- [components/CommandeFournisseurModal.tsx](components/CommandeFournisseurModal.tsx) et [components/fournisseurs/NewCommandeForm.tsx](components/fournisseurs/NewCommandeForm.tsx) : mêmes corrections (taux, surface, formule) ; récapitulatif restructuré pour refléter l'ordre réel du document papier : Total HT → TVA → Total TTC → AIB (déduite) → **Montant Net** (mis en évidence, c'est la nouvelle ligne finale).
- [app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx](app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx) : même restructuration dans la page de détail et dans le PDF généré (bloc coloré final renommé « MONTANT NET » au lieu de « TOTAL TTC »).
- [app/(main)/fournisseur/commandes/page.tsx](app/(main)/fournisseur/commandes/page.tsx) et [components/fournisseurs/FournisseurCommandes.tsx](components/fournisseurs/FournisseurCommandes.tsx) : colonne et cartes de synthèse « Total TTC » renommées « Montant Net » (c'est désormais le montant le plus représentatif du réellement dû).

**Erreurs rencontrées & solutions**
- `npx prisma generate` a échoué avec une erreur `EPERM` (fichier `query_engine-windows.dll.node` verrouillé par un processus Node en cours — très probablement le serveur `next dev` de l'utilisateur qui tenait le client Prisma chargé en mémoire). Résolu en demandant à l'utilisateur d'arrêter son serveur de développement avant de relancer la génération.

**À tester / points d'attention**
- Reproduire exactement l'exemple du bon de commande 095 dans l'application (Hauteur 99cm, Largeur 54cm, Qté 10, PU/m² 1800, TVA et AIB activées) et vérifier que l'app affiche bien HT=9622,8 / TVA=1732 / TTC=11355 / AIB=289 / Montant Net=11066.
- Vérifier qu'un bon de commande créé avec les anciennes valeurs (AIB à 5%, TTC incluant l'AIB) a bien été recalculé correctement par la migration.

---

## 2026-10-06 (suite) — Détail TVA/AIB toujours visible + association de proformas aux bons de commande fournisseurs

**Demande / Contexte**
Complément à la feature TVA/AIB du jour : (1) le détail du bon de commande et le PDF doivent afficher en permanence le prix unitaire, le montant avec TVA, l'AIB et le TTC (et non masquer les lignes quand la taxe n'est pas appliquée — un document officiel doit rester lisible et explicite) ; (2) pouvoir associer à un bon de commande fournisseur une ou plusieurs proformas (factures clients) qui sont validées, payées ou soldées.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : nouveau modèle de jointure `CommandeFournisseurProforma` (many-to-many entre `CommandeFournisseur` et `Invoice`, même pattern que `DemandeBudgetProforma`). Migration `prisma/migrations/20261006080433_add_commande_fournisseur_proforma/`.
- [app/api/fournisseurs/commandes/route.ts](app/api/fournisseurs/commandes/route.ts) : POST accepte désormais `proformaIds` ; vérification serveur que chaque proforma référencée existe et a un statut `Valider`, `Payer` ou `Solde` (sinon 400) avant de créer les liens ; GET et POST incluent `proformas.invoice.client`.
- [app/api/fournisseurs/commandes/[commandeId]/route.ts](app/api/fournisseurs/commandes/[commandeId]/route.ts) : GET inclut désormais `proformas.invoice.client`.
- [components/CommandeFournisseurModal.tsx](components/CommandeFournisseurModal.tsx) et [components/fournisseurs/NewCommandeForm.tsx](components/fournisseurs/NewCommandeForm.tsx) : réutilisation du composant existant `InvoiceMultiCombobox` (déjà utilisé pour les Demandes de Budget) pour associer des proformas, dont la liste proposée est filtrée côté client aux statuts Validée/Payée/Soldée ; le récapitulatif HT/TVA/AIB/TTC n'est plus masqué conditionnellement — il affiche toujours les 4 lignes (avec la mention « non appliquée »/« non appliqué » quand la case correspondante est désactivée).
- [app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx](app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx) : même passage à un récapitulatif toujours visible (Total HT / Montant avec TVA / AIB / Total TTC) dans la page ET dans le PDF généré ; nouvelle carte « Proforma(s) associée(s) » listant les factures liées (numéro, objet, client, badge de statut via le composant existant `FactureStatusBadge`, lien vers `/facture/[id]`) ; le PDF liste aussi les numéros de proformas associées sous le récapitulatif des totaux.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Vérifier que seules les proformas Validée/Payée/Soldée apparaissent dans le sélecteur, et que l'API refuse bien une tentative d'association à une proforma en Brouillon/Envoyée/Annulée/Archivée (test direct de l'API, le filtrage client ne suffit pas comme garde-fou).
- Vérifier sur un bon de commande existant (créé avant cette mise à jour, donc sans proforma associée) que la nouvelle carte ne s'affiche pas et que rien ne casse.

---

## 2026-10-06 — TVA (18%) + AIB (5%) sur les bons de commande fournisseurs, et correction du calcul de surface (cm → m²)

**Demande / Contexte**
Deux besoins sur les Bons de Commande Fournisseurs : (1) pouvoir spécifier si la TVA (18%) et/ou l'AIB (5%) s'appliquent, avec calcul du TTC ; (2) corriger le calcul de surface des produits au m² — les dimensions sont saisies en centimètres (usage métier imprimerie/bâche), mais le code multipliait directement largeur × hauteur sans convertir, ce qui donnait un total totalement faux (ex: 60 × 120 cm → 7200 au lieu de 0,72 m²).

Règle de calcul validée avec l'utilisateur : la TVA et l'AIB sont chacun activables/désactivables indépendamment par bon de commande (comme l'exonération de TVA existante sur les factures). L'AIB se calcule sur le montant HT (indépendamment de la TVA, pas en cascade) : **TTC = HT + TVA + AIB**.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : ajout sur `CommandeFournisseur` de `appliquerTva` (Boolean, défaut false), `tva` (montant calculé), `appliquerAib` (Boolean, défaut false), `montantAib` (montant calculé), `totalTTC`. Migration `prisma/migrations/20261005233915_add_tva_aib_commande_fournisseur/` — inclut aussi un backfill (`UPDATE ... SET totalTTC = totalHT`) pour que les bons de commande existants (créés avant cette feature, sans taxe) affichent un TTC cohérent au lieu de 0.
- [app/api/fournisseurs/commandes/route.ts](app/api/fournisseurs/commandes/route.ts) : POST — correction du calcul de surface (`(largeur_cm × hauteur_cm) / 10000` au lieu de `largeur × hauteur` brut) ; calcul et persistance de `tva` (HT × 18% si activé), `montantAib` (HT × 5% si activé) et `totalTTC` (HT + TVA + AIB).
- [components/CommandeFournisseurModal.tsx](components/CommandeFournisseurModal.tsx) et [components/fournisseurs/NewCommandeForm.tsx](components/fournisseurs/NewCommandeForm.tsx) (les deux formulaires de création de BCF, un global et un dans la fiche fournisseur) : même correction du calcul de surface côté aperçu client ; colonne « Dimensions (m) » renommée « Dimensions (cm) » ; deux interrupteurs (`Switch`, même pattern visuel que l'exonération de TVA des factures) « TVA (18%) » et « AIB (5%) » ; récapitulatif détaillé HT / TVA / AIB / Total TTC.
- [app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx](app/(main)/fournisseur/[id]/commandes/[commandeId]/page.tsx) : affichage des dimensions en « cm » (au lieu de « m ») ; bloc de total détaillé HT/TVA/AIB/TTC ; PDF du bon de commande mis à jour avec le même récapitulatif (plus uniquement « TOTAL HT », maintenant HT + TVA/AIB conditionnels + TOTAL TTC en évidence).
- [app/(main)/fournisseur/commandes/page.tsx](app/(main)/fournisseur/commandes/page.tsx) et [components/fournisseurs/FournisseurCommandes.tsx](components/fournisseurs/FournisseurCommandes.tsx) : colonne et cartes de synthèse « Total HT » remplacées par « Total TTC » (montant réellement dû).

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Créer un bon de commande avec un produit au m² en saisissant des dimensions réalistes en cm (ex: 60 x 120) et vérifier que la surface calculée est bien ≈ 0,72 m² et que le total correspond.
- Tester les 4 combinaisons TVA/AIB (aucune, TVA seule, AIB seule, les deux) et vérifier le TTC affiché dans le formulaire, la page de détail et le PDF généré.
- Les bons de commande créés avant cette mise à jour ont été rétro-complétés avec `totalTTC = totalHT` (pas de TVA/AIB historique) — à vérifier sur un ancien bon de commande que l'affichage reste cohérent.

---

## 2026-10-05 — Type de fournisseur + recherche/filtre sur la liste des fournisseurs

**Demande / Contexte**
Besoin d'un champ « type de fournisseur » (ex. Prestataire, Fournisseur, Prestataire interne, Prestataire externe, Autre) pour pouvoir filtrer les fournisseurs par type. Contrainte explicite : ce champ doit rester modifiable côté client, donc pas d'enum Prisma figé (qui demanderait une migration/redéploiement pour ajouter une valeur) — juste un champ texte optionnel en base. Demande également une recherche rapide et un filtre sur la page liste des fournisseurs.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : ajout de `typeFournisseur String?` (nullable, texte libre) sur le modèle `Fournisseur`. Migration `prisma/migrations/20261005180535_add_type_fournisseur/`.
- [components/FournisseurModal.tsx](components/FournisseurModal.tsx) : type partagé `Fournisseur` mis à jour avec `typeFournisseur: string | null`.
- [components/FournisseurForm.tsx](components/FournisseurForm.tsx) : nouveau champ « Type de fournisseur » reprenant exactement le même pattern UX que « Domaine d'activité » — `Select` avec suggestions (`Prestataire`, `Fournisseur`, `Prestataire interne`, `Prestataire externe`) + option « Autre » qui révèle un champ texte libre. Garde le champ pleinement éditable sans toucher au code.
- [app/api/fournisseurs/route.ts](app/api/fournisseurs/route.ts) et [app/api/fournisseurs/[id]/route.ts](app/api/fournisseurs/[id]/route.ts) : POST et PUT acceptent et persistent `typeFournisseur` (chaîne vide normalisée en `null`).
- [app/(main)/fournisseur/page.tsx](app/(main)/fournisseur/page.tsx) : ajout d'un champ de recherche rapide (entreprise, nom, prénom, email, contact, domaine d'activité — filtrage client-side), d'un `Select` de filtre par type (options dérivées dynamiquement des types présents dans les données chargées) et d'une colonne « Type » dans le tableau (badge, ou « - » si non renseigné). Compteur « X / Y fournisseur(s) » ajouté dans l'en-tête.

**Erreurs rencontrées & solutions**
- Erreur transitoire de connexion à la base Supabase (TEST) pendant `prisma migrate dev` (« tenant/user ... not found ») → résolu par simple nouvelle tentative, problème déjà connu et auto-résolutif.

**À tester / points d'attention**
- Vérifier en conditions réelles : création/édition d'un fournisseur avec un type suggéré et avec un type personnalisé (« Autre »), puis recherche et filtre par type sur la page liste.
- Le filtre et la recherche sont client-side (tout le jeu de données est chargé en une fois) — à revoir si le nombre de fournisseurs devient très important.

---

## 2026-09-27 (suite) — Mise en avant du motif de rejet (UX)

**Demande / Contexte**
Le motif de rejet d'une demande de budget était affiché tout en bas de la fiche, facile à manquer. Demande de le rendre plus visible : soit en haut, soit dans un dialogue à l'ouverture, avec un accès direct à « Modifier et soumettre à nouveau » depuis là.

**Modifications apportées**
- [app/(main)/budget/demandes/[id]/page.tsx](app/(main)/budget/demandes/[id]/page.tsx) : les deux options ont été combinées.
  - Un dialogue s'ouvre automatiquement à l'arrivée sur une demande `REJETEE` (motif, qui a rejeté et quand, bouton « Fermer » et — pour l'auteur ou le comptable — « Modifier et soumettre à nouveau » directement dedans).
  - L'encart « Demande rejetée » tout en haut de la fiche (juste après l'en-tête) affiche désormais le motif directement, au lieu du texte générique précédent ; visible pour toute personne pouvant consulter la demande (auteur, admin, comptable), le bouton de resoumission restant réservé à l'auteur/comptable.
  - L'ancien encart redondant « Motif du rejet » tout en bas de la page a été supprimé.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Tester dans le navigateur : ouvrir une demande rejetée en tant qu'auteur (le dialogue doit s'ouvrir avec le bouton de resoumission), puis en tant qu'admin qui l'a rejetée (le dialogue doit s'ouvrir sans le bouton, juste le motif).

---

## 2026-09-27 — Redirection post-connexion « intelligente » (bug bloquant les rôles sans accès Proforma)

**Demande / Contexte**
En production, un utilisateur avec un rôle dont la case « Proforma » n'est pas cochée atterrissait directement sur `/acces-refuse` juste après s'être connecté — alors que la page « Accès refusé » elle-même fonctionnait correctement. Diagnostic : après connexion, l'app forçait systématiquement la redirection vers `/facture` (section Proforma), peu importe les pages réellement autorisées par le rôle — n'importe quel compte sans accès à Proforma se retrouvait donc bloqué dès la première page, même s'il avait accès à d'autres sections.

**Modifications apportées**
- [lib/permissions.ts](lib/permissions.ts) : nouvelle fonction `resolveLandingUrl(pages)` — renvoie l'URL de la première section autorisée par le rôle (dans l'ordre de `PAGE_KEYS`, donc Dashboard en priorité si présent), ou `/budget/demandes` en repli si aucune section classique n'est autorisée (cette section reste accessible à tout utilisateur authentifié, voir entrée du 25/09).
- [app/page.tsx](app/page.tsx) : la racine `/` calcule désormais la destination réelle via `resolveLandingUrl` (à partir de `publicMetadata.pages`) au lieu de forcer `/facture`. Comportement inchangé si `ENABLE_PAGE_PERMISSIONS` n'est pas activé.
- [app/sign-in/[[...sign-in]]/page.tsx](app/sign-in/[[...sign-in]]/page.tsx) : suppression de `forceRedirectUrl="/facture"` (qui écrasait tout) ; `fallbackRedirectUrl` pointe maintenant vers `/`, qui fait le calcul intelligent.
- `.env` : `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` passé de `/facture` à `/` — **à reporter manuellement sur le `.env` du VPS**, ce fichier n'étant pas versionné.
- [app/acces-refuse/page.tsx](app/acces-refuse/page.tsx) : ajout d'un bouton « Retour à l'accueil » (vers `/`) à côté de « Se déconnecter », pour qu'un utilisateur qui atterrit ici par erreur (lien direct, ancien favori...) puisse revenir vers une section qu'il a réellement le droit de voir.

**Erreurs rencontrées & solutions**
Voir diagnostic ci-dessus — bug réel, pas un problème de configuration de rôle. Vérifié avec un test direct de `resolveLandingUrl` : un rôle limité à "fournisseurs" → `/fournisseur`, à "commercial"+"finance" → `/gestionnaire` (premier de la liste), rôle complet (Admin) → `/dashboard`, rôle sans aucune page → `/budget/demandes`.

**À tester / points d'attention**
- Mettre à jour `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/` dans le `.env` du VPS avant/au prochain déploiement.
- Demander à l'utilisateur concerné de se reconnecter une fois déployé, pour confirmer qu'il atterrit désormais sur une section accessible au lieu de `/acces-refuse`.

---

## 2026-09-25 (suite) — Version 1.1.0 → 1.2.0

**Demande / Contexte**
Depuis le dernier bump (1.1.0, création de la feature Demandes de Budget), plusieurs améliorations substantielles ont été apportées à cette même feature : documents typés en cartes, cycle complet rejet → correction → resoumission, ajout de documents après validation, sélection contextuelle « Pour le compte de » (Campagne/Client vs RESEAUPUB), liste de départements. Conformément à la règle de versioning établie (patch = correctif, minor = nouvelle fonctionnalité/amélioration notable, major = refonte), ces changements justifient un bump **minor**.

**Modifications apportées**
- `package.json` / `package-lock.json` : version `1.1.0` → `1.2.0` via `npm version minor --no-git-tag-version`.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
Aucun — changement purement déclaratif (numéro de version affiché dans le pied de la sidebar via `lib/version.ts`).

---

## 2026-09-25 (suite) — Département : liste de sélection au lieu de texte libre

**Demande / Contexte**
Le champ « Département » était un texte libre. Demande d'une liste fixe (Informatique, RH, Direction Générale, Finance, Déploiement Terrain, Régie Publicitaire, Opérationnel Logistique) plus une option « Autre » avec un champ pour saisir un département non listé.

**Modifications apportées**
- [components/DemandeBudgetForm.tsx](components/DemandeBudgetForm.tsx) : remplace l'`Input` par un `Select` (mêmes 7 départements + « Autre »), avec un champ texte révélé uniquement si « Autre » est choisi — exactement le même schéma déjà utilisé pour « Type de dépense ». En mode édition, si le département déjà enregistré ne correspond à aucune option de la liste, le formulaire bascule automatiquement sur « Autre » avec la valeur existante pré-remplie dans le champ texte.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Tester dans le navigateur : créer une demande avec chacun des départements listés, et avec « Autre » + un nom personnalisé ; rouvrir une demande existante (créée avant ce changement, département en texte libre) en édition pour confirmer qu'elle retombe bien sur « Autre » avec la valeur d'origine visible.

---

## 2026-09-25 (suite) — « Pour le compte de » : sélection contextuelle au lieu de texte libre

**Demande / Contexte**
Le champ « Pour le compte de » était un simple texte libre. Demande de le transformer en sélection : soit « Campagne/Client », soit « RESEAUPUB ». Pour RESEAUPUB, choisir le receveur (« Moi » par défaut, ou « Autre » avec le nom saisi). La valeur finale combine les deux infos : `RESEAUPUB (NOM RECEVEUR)` ou `CAMPAGNE/CLIENT (nom du client - numéro de proforma si associée)`. Le sélecteur de proforma(s) associée(s) ne doit s'afficher que pour Campagne/Client, masqué par défaut pour RESEAUPUB.

**Modifications apportées**
- [components/DemandeBudgetForm.tsx](components/DemandeBudgetForm.tsx) : le champ texte est remplacé par un `Select` (Campagne/Client vs RESEAUPUB). Pour RESEAUPUB, un second `Select` (Moi via `useUser()` de Clerk / Autre + champ nom). Pour Campagne/Client, un champ texte « Nom du client ou de la campagne » et le sélecteur de proforma(s) (désormais masqué en mode RESEAUPUB, et les proformas sélectionnées sont réinitialisées si on bascule vers RESEAUPUB). La chaîne finale `pourLeCompteDe` est calculée côté client à la soumission — aucun changement de schéma ni de route API nécessaire, le champ reste un simple texte en base. En mode édition, la chaîne existante est reparsée pour reconstituer la sélection (best-effort : un ancien texte libre non conforme au format retombe en mode Campagne/Client avec le texte tel quel).

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Tester dans le navigateur : créer une demande RESEAUPUB (Moi, puis Autre), une demande Campagne/Client avec et sans proforma associée, et rouvrir une demande rejetée existante en édition pour confirmer que la sélection se reconstitue correctement à partir du texte déjà enregistré.

---

## 2026-09-25 (suite) — Ajout de documents possible après validation

**Demande / Contexte**
Des documents complémentaires peuvent être nécessaires après qu'une demande a été validée (mais avant paiement) — demande d'autoriser l'ajout de documents dans ce cas, pour l'auteur de la demande, l'admin et le comptable (contrairement à la correction complète, réservée aux demandes rejetées).

**Modifications apportées**
- [components/DemandeBudgetAddDocumentsDialog.tsx](components/DemandeBudgetAddDocumentsDialog.tsx) (nouveau) : dialogue léger (type + fichier, lignes dynamiques) réutilisant les types de documents existants, sans toucher aux autres champs de la demande.
- Nouvelle route [app/api/demandes-budget/[id]/documents/route.ts](app/api/demandes-budget/[id]/documents/route.ts) (POST) : accepte l'ajout uniquement si la demande est `VALIDEE`, et uniquement pour l'auteur de la demande, l'admin ou le comptable (403 sinon) — n'affecte que les pièces jointes, aucun autre champ ni le statut.
- [app/(main)/budget/demandes/[id]/page.tsx](app/(main)/budget/demandes/[id]/page.tsx) : bouton « Ajouter des documents » dans l'en-tête de la carte Documents, visible uniquement quand `statut === 'VALIDEE'` et que la personne connectée est autorisée.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Tester dans le navigateur : valider une demande, ajouter un document en tant qu'auteur puis en tant qu'admin/comptable, vérifier qu'il apparaît dans la liste des documents sans changer le statut. Vérifier aussi qu'un utilisateur non impliqué et non auteur ne voit pas le bouton / se voit refuser l'appel API.

---

## 2026-09-25 (suite) — Régression : `serverExternalPackages` cassait toute l'app en dev

**Demande / Contexte**
En testant `pnpm dev` en local, l'app entière plantait (`GET / 500`) avec `Cannot find module '.../@clerk/nextjs/dist/esm/client-boundary/controlComponents'`. Une réinstallation complète de `node_modules` n'a rien changé (fichiers vérifiés présents et non corrompus sur le disque) — la cause était en fait un changement de configuration fait plus tôt dans la même journée.

**Cause identifiée**
`next.config.ts` avait `serverExternalPackages: ["@clerk/nextjs", "@clerk/backend"]`, ajouté pour corriger le tracing de `instrumentation.ts` en build standalone (voir entrée précédente). Cette option force Next.js à charger ces packages via un vrai `import()` Node natif (mode ESM strict) au lieu de les bundler. Or `@clerk/nextjs@6.39.5` a des imports internes sans extension de fichier (`from "./client-boundary/controlComponents"` au lieu de `"./client-boundary/controlComponents.js"`) — invalide en ESM Node strict, mais toléré par un bundler classique. Résultat : toute l'app (middleware, layout, sidebar, routes API — partout où `@clerk/nextjs` est utilisé) plantait, pas seulement `instrumentation.ts`.

**Modifications apportées**
- [next.config.ts](next.config.ts) : `serverExternalPackages` retiré. Commentaire ajouté expliquant pourquoi ne pas le remettre. Conséquence acceptée : le bootstrap RBAC automatique au démarrage (`instrumentation.ts`) continue d'échouer silencieusement en build standalone (déjà catché par le `try/catch`, ne bloque rien) — la méthode fiable pour synchroniser les rôles reste le script CLI manuel (`scripts/seed-admin-users.ts`) lancé via un conteneur temporaire sur le réseau du VPS (déjà utilisé avec succès).
- Ce changement n'avait jamais été commité ni déployé — aucun impact sur la production.

**Erreurs rencontrées & solutions**
Voir ci-dessus. Piste à explorer plus tard si on veut vraiment un bootstrap 100% automatique : `outputFileTracingIncludes` ciblé (force la copie des fichiers dans le build standalone sans changer le mode de chargement du module) — non tenté ici par prudence, pas de moyen fiable de le tester en conditions de build standalone réelles depuis ce poste.

**À tester / points d'attention**
- Relancer `pnpm dev` pour confirmer que l'app démarre normalement (déjà vérifié : `tsc --noEmit` propre, fichiers `@clerk/nextjs` intacts sur disque, cache `.next` vidé).

---

## 2026-09-25 (suite) — Documents typés en cartes + cycle rejet/correction/resoumission

**Demande / Contexte**
Trois demandes liées aux Demandes de Budget : (1) remplacer l'upload générique de « documents liés à la commande » par un formulaire où chaque document a un type (Devis, Facture/Preuve de dépense, Bon de commande, Autre — en plus de la Preuve de décaissement déjà ajoutée par le comptable), affichés en cartes avec le type visible ; (2) confirmer que l'auteur d'une demande reçoit bien un email quand elle est rejetée ; (3) permettre à l'auteur ou au comptable de corriger une demande rejetée (montants, produits, documents...) et de la resoumettre, ce qui la fait revenir en attente de validation. Une section « Notifications » in-app plus large est notée comme travail futur (« on créera ensuite »), non traitée ici.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : `TypeAttachmentDemande` passe de `{DOCUMENT_COMMANDE, PREUVE_PAIEMENT}` à `{DEVIS, FACTURE, BON_COMMANDE, PREUVE_PAIEMENT, AUTRE}`. Migration écrite à la main (`prisma migrate dev` refusait de tourner en environnement non-interactif à cause de l'avertissement de perte de données) avec un remapping `DOCUMENT_COMMANDE → AUTRE` intégré dans le `USING` du `ALTER COLUMN`, appliquée via `prisma migrate deploy` — vérifié après coup : la ligne existante a bien été remappée vers `AUTRE`, aucune perte de données.
- [lib/demandeBudgetAttachmentTypes.ts](lib/demandeBudgetAttachmentTypes.ts) (nouveau) : labels et couleurs partagés par type, réutilisés dans le formulaire et l'affichage.
- [lib/uploadDemandeBudget.ts](lib/uploadDemandeBudget.ts) : nouvelle fonction `saveTypedDemandeBudgetAttachments()` — lit les champs `documents_DEVIS`, `documents_FACTURE`, etc. d'un FormData et prépare les lignes prêtes pour `createMany`.
- [components/DemandeBudgetForm.tsx](components/DemandeBudgetForm.tsx) : la zone d'upload devient une liste dynamique (type + fichier) au lieu d'un simple champ multi-fichiers ; ajout du mode édition (`mode="edit"`, `initialData`, `demandeId`) qui préremplit tous les champs (y compris détection du « Autre » personnalisé pour le type de dépense) et affiche les documents déjà fournis en lecture seule.
- Nouvelle route [app/api/demandes-budget/[id]/resoumettre/route.ts](app/api/demandes-budget/[id]/resoumettre/route.ts) : réservée à l'auteur de la demande ou au comptable, uniquement si `statut === REJETEE` ; remplace lignes/proformas, met à jour tous les champs, ajoute les nouveaux documents (les anciens restent), repasse le statut à `SOUMISE` (motif de rejet et validation réinitialisés) et renvoie la notification de soumission à l'admin.
- [app/api/demandes-budget/route.ts](app/api/demandes-budget/route.ts) (POST création) : utilise désormais `saveTypedDemandeBudgetAttachments` au lieu du champ unique `documentsCommande`.
- [app/api/demandes-budget/me-role/route.ts](app/api/demandes-budget/me-role/route.ts) : renvoie désormais aussi `email`, nécessaire pour que le front compare « suis-je l'auteur de cette demande ? ».
- [app/(main)/budget/demandes/[id]/page.tsx](app/(main)/budget/demandes/[id]/page.tsx) : section « Documents » entièrement en cartes (icône, badge de type coloré, nom de fichier, aperçu) ; nouveau bloc « Demande rejetée — corriger et resoumettre » (visible pour l'auteur ou le comptable) menant à la nouvelle page de modification.
- Nouvelle page [app/(main)/budget/demandes/[id]/modifier/page.tsx](app/(main)/budget/demandes/[id]/modifier/page.tsx) : réutilise `DemandeBudgetForm` en mode édition, préremplie avec les données existantes.
- Vérifié (aucun changement de code nécessaire) : [lib/email/demandeBudget.ts](lib/email/demandeBudget.ts)'s `sendDemandeRejeteeNotification` envoie déjà à `demande.requesterEmail`, capturé automatiquement à la création via Clerk — déjà correctement branché depuis `app/api/demandes-budget/[id]/rejeter/route.ts`.

**Erreurs rencontrées & solutions**
- `prisma migrate dev --create-only` échouait avec « non-interactive environment is not supported » à cause de l'avertissement de perte de données sur l'enum → migration écrite à la main puis appliquée via `prisma migrate deploy` (non-interactif par nature, n'applique que les migrations en attente sans recalcul de diff).
- Erreur de typage `kind: string` non assignable à l'enum Prisma dans les deux routes POST → corrigé en typant `saveTypedDemandeBudgetAttachments` avec `DocumentUploadType` (sous-ensemble litéral compatible) au lieu de `string`.

**À tester / points d'attention**
- Tester dans le navigateur : créer une demande avec plusieurs documents de types différents, vérifier l'affichage en cartes ; faire rejeter une demande par l'admin, vérifier la réception de l'email par le demandeur, puis la corriger et la resoumettre en tant qu'auteur ET en tant que comptable pour confirmer que les deux peuvent le faire.
- Section « Notifications » in-app : à construire dans une prochaine intervention, non commencée ici.

---

## 2026-09-25 (suite) — Section « Budget » à part + visibilité limitée aux propres demandes

**Demande / Contexte**
La section Demandes de Budget vivait sous « Finance » dans la navbar. Demande de la sortir en section « Budget » à part entière, avec deux entrées (« Faire une demande », « Voir les demandes »), et de restreindre la visibilité des données : un employé qui n'est ni admin ni comptable du processus budget ne doit voir QUE les demandes qu'il a lui-même soumises (avec un message dédié si aucune), alors que l'admin et le comptable (emails dans `BUDGET_ADMIN_EMAILS`/`BUDGET_COMPTABLE_EMAILS`) continuent de voir toutes les demandes avec les filtres existants.

**Modifications apportées**
- [components/DemandeBudgetForm.tsx](components/DemandeBudgetForm.tsx) (nouveau) : formulaire de demande extrait de l'ancien `DemandeBudgetModal.tsx` (supprimé), réutilisable en page pleine plutôt qu'en dialogue.
- [app/(main)/budget/nouvelle-demande/page.tsx](app/(main)/budget/nouvelle-demande/page.tsx) (nouveau) : page dédiée « Faire une demande », remplace l'ancien dialogue.
- [app/(main)/budget/demandes/page.tsx](app/(main)/budget/demandes/page.tsx) et [.../[id]/page.tsx](app/(main)/budget/demandes/[id]/page.tsx) : déplacés depuis `app/(main)/finance/demandes-budget/` (dossier supprimé). La liste appelle désormais `/api/demandes-budget/me-role` pour adapter le titre et afficher un message + bouton « Faire une demande » quand un utilisateur non impliqué dans le processus n'a encore aucune demande, au lieu du message générique.
- [app/api/demandes-budget/route.ts](app/api/demandes-budget/route.ts) (GET) : filtre désormais forcé côté serveur — un utilisateur qui n'est ni admin ni comptable budget ne reçoit que les demandes où `requesterEmail` correspond à son propre email (impossible à contourner via un paramètre client).
- [app/api/demandes-budget/[id]/route.ts](app/api/demandes-budget/[id]/route.ts) (GET) : même principe pour le détail — un utilisateur non impliqué qui devinerait l'URL d'une demande d'un collègue reçoit désormais un 403 (« Accès refusé à cette demande. »), sauf si c'est bien sa propre demande.
- [components/app-sidebar.tsx](components/app-sidebar.tsx) : nouvelle section « Budget » (icône `PiggyBank`) avec « Faire une demande » et « Voir les demandes », retirée de la section Finance. Volontairement **non** soumise aux cases à cocher par page (`canSeePage`) — accessible à tout utilisateur authentifié, car n'importe quel employé doit pouvoir soumettre une demande ; la restriction se fait sur les données (qui voit quoi), pas sur l'accès à la section.
- [lib/email/demandeBudget.ts](lib/email/demandeBudget.ts) : lien dans les emails de notification mis à jour vers `/budget/demandes/{id}`.

**Erreurs rencontrées & solutions**
- Après suppression de l'ancien dossier `app/(main)/finance/demandes-budget/`, `tsc` signalait des erreurs sur des fichiers `.next/types/.../finance/demandes-budget/...` — résidus de types auto-générés par un précédent build référençant les anciennes routes. Résolu en vidant `.next/` (pas une vraie erreur de code).

**À tester / points d'attention**
- Se connecter avec un compte qui n'est ni dans `BUDGET_ADMIN_EMAILS` ni `BUDGET_COMPTABLE_EMAILS`, confirmer qu'il ne voit que ses propres demandes dans `/budget/demandes`, et qu'accéder directement à l'URL d'une demande d'un collègue renvoie bien un refus.
- Confirmer que l'admin/comptable voient toujours toutes les demandes avec les filtres (statut, département) inchangés.

---

## 2026-09-25 (suite) — Bootstrap RBAC automatique au démarrage + correctif création de compte

**Demande / Contexte**
Suite à la découverte que `scripts/seed-admin-users.ts` ne peut pas tourner dans le conteneur de prod (voir entrée précédente), l'utilisateur a demandé d'automatiser ce bootstrap directement dans le code applicatif (exécuté une fois au démarrage, sans rien faire si déjà synchronisé) plutôt que de dépendre d'une commande manuelle à chaque fois. Par ailleurs, la création d'un compte utilisateur échouait avec `["username"] data doesn't match user requirements set for this instance`.

**Modifications apportées**
- [lib/bootstrapAdminUsers.ts](lib/bootstrapAdminUsers.ts) (nouveau) : logique extraite de `scripts/seed-admin-users.ts` en une fonction réutilisable `bootstrapAdminUsers()` (idempotente — ne retouche jamais un compte déjà migré).
- [scripts/seed-admin-users.ts](scripts/seed-admin-users.ts) : simplifié pour appeler `bootstrapAdminUsers()` (reste utilisable manuellement en CLI pour diagnostic).
- [instrumentation.ts](instrumentation.ts) (nouveau) : hook standard Next.js exécuté une fois à chaque démarrage du serveur (runtime Node uniquement, jamais Edge) — appelle `bootstrapAdminUsers()` en tâche de fond, erreurs journalisées sans jamais bloquer le démarrage.
- [next.config.ts](next.config.ts) : ajout de `serverExternalPackages: ["@clerk/nextjs", "@clerk/backend"]` — nécessaire car le tracing du build `standalone` ne détectait pas correctement `@clerk/nextjs/server` derrière l'import dynamique de `instrumentation.ts` (vérifié via `.next/server/instrumentation.js.nft.json` : 0 fichier `@clerk` tracé avant ce correctif, contre 9 fichiers Prisma) — sans ce correctif, l'erreur "Cannot find module '@clerk/nextjs/server'" se serait reproduite au démarrage du serveur en prod, cette fois de façon bien plus grave qu'un script CLI isolé.
- [app/api/users/route.ts](app/api/users/route.ts) : ajout de `generateUsername(email, nom)` — dérive un username valide (alphanumérique + suffixe aléatoire) à partir de l'email, passé à `clerkClient().users.createUser()`. L'app n'utilise de username nulle part dans son flux, mais l'instance Clerk l'exige au format valide à la création.

**Erreurs rencontrées & solutions**
- `Cannot find module '@clerk/nextjs/server'` en tentant d'exécuter le script dans le conteneur de prod (`docker exec`) : l'image `standalone` ne contient qu'un node_modules tracé pour le bundle Next.js, pas pour un script arbitraire → résolu en exécutant le script depuis un conteneur `node:20-alpine` temporaire sur le réseau Docker du VPS avec `npm ci` complet (voir entrée précédente).
- Tracing incomplet de `@clerk/nextjs/server` pour `instrumentation.ts` → résolu via `serverExternalPackages` (voir ci-dessus), vérifié directement dans le `.nft.json` généré par le build.
- `node_modules` corrompu de façon inattendue pendant les tests (`Cannot find module 'next/dist/.../global-not-found'`, puis `typescript/lib/typescript.js` manquant) → résolu par une réinstallation complète (`rm -rf node_modules && pnpm install` + `npx prisma generate`), sans lien avec les changements de code.
- `["username"] data doesn't match user requirements set for this instance` → username généré côté code (voir ci-dessus).

**À tester / points d'attention**
- Confirmer en prod, après déploiement, que les logs du conteneur affichent bien `[bootstrap] Rôles & utilisateurs synchronisés : ...` au démarrage.
- Créer un nouveau compte utilisateur depuis `/parametres/utilisateurs` pour confirmer que l'erreur de username a bien disparu.

---

## 2026-09-16 — Demandes de Budget : boutons d'action remontés dans la fiche détail

**Demande / Contexte**
L'utilisateur a signalé ne pas trouver de moyen de changer le statut d'une demande de budget (Valider/Rejeter pour l'admin, Marquer comme payée pour le comptable). Après vérification du code (logique correcte, question de configuration `.env`/compte de test écartée par l'utilisateur), le vrai souci était l'emplacement : ces actions étaient tout en bas de la fiche détail, après les infos, les lignes de dépense et les pièces jointes — pas assez visibles/accessibles.

**Modifications apportées**
- [app/(main)/finance/demandes-budget/[id]/page.tsx](app/(main)/finance/demandes-budget/[id]/page.tsx) : les cartes « Validation requise » (admin) et « Marquer comme payée » (comptable) sont déplacées juste après l'en-tête de la fiche, avant les détails/lignes/pièces jointes — visibles sans avoir à scroller. Ajout d'une bordure colorée en haut (vert pour validation, indigo pour paiement) pour les rendre plus repérables, sur le même modèle que les cartes de synthèse déjà utilisées ailleurs dans l'app.

**Erreurs rencontrées & solutions**
Aucune (pas de bug de code — uniquement un ajustement de position/visibilité dans l'UI).

**À tester / points d'attention**
- Confirmer visuellement que les boutons Valider/Rejeter et le formulaire de paiement apparaissent bien juste sous l'en-tête pour les comptes admin/comptable.

---

## 2026-08-20 — Réinitialisation du mot de passe utilisateur (UI admin)

**Demande / Contexte**
Après la mise en production du système de rôles (entrée précédente), l'utilisateur a remarqué qu'il n'existait aucun moyen de gérer le mot de passe d'un compte après sa création : le mot de passe n'est saisi qu'une fois, dans le dialogue "Créer un compte" — impossible ensuite de le changer si l'utilisateur l'oublie ou en cas de doute sur la sécurité du compte.

**Modifications apportées**
- [app/api/users/[id]/route.ts](app/api/users/[id]/route.ts) : `updateUserSchema` accepte désormais un champ `password` optionnel (min. 8 caractères). Le handler `PATCH` appelle `clerkClient().users.updateUser(id, { password, signOutOfOtherSessions: true })` quand un mot de passe est fourni, avec remontée du message d'erreur Clerk (ex. mot de passe trop faible) en 400. `clerkClient()` est maintenant résolu une seule fois et réutilisé pour ce bloc et pour le ban/unban existant.
- [app/(main)/parametres/utilisateurs/page.tsx](app/(main)/parametres/utilisateurs/page.tsx) : ajout d'une colonne "Mot de passe" dans le tableau des utilisateurs avec un bouton (icône clé) ouvrant un dialogue "Réinitialiser le mot de passe" (nouveau mot de passe, min. 8 caractères) qui appelle `PATCH /api/users/[id]` avec `{ password }`.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Test manuel à faire par l'utilisateur : réinitialiser le mot de passe d'un compte de test depuis `/parametres/utilisateurs`, vérifier que la connexion avec l'ancien mot de passe échoue et qu'elle réussit avec le nouveau (l'utilisateur est aussi déconnecté de ses sessions actives par sécurité, `signOutOfOtherSessions: true`).

---

## 2026-08-20 — Mise en production du système de rôles/permissions (suite et activation)

**Demande / Contexte**
Suite de l'entrée précédente : connexion base de données rétablie, configuration Clerk (custom session claim) faite côté Dashboard par l'utilisateur. Exécution de la checklist de mise en production jusqu'au point 7.

**Incident détecté et corrigé en cours de route**
`prisma/schema.prisma` avait été ramené à son état d'avant les modifications (probablement une annulation accidentelle sur ce fichier précisément — les 20 autres fichiers créés/modifiés dans l'entrée précédente étaient intacts). Un premier `prisma migrate dev` avait alors renvoyé « Already in sync » de façon trompeuse : il comparait un schéma déjà vidé de `Role`/`User` à une base qui ne les avait pas non plus. L'utilisateur a eu le bon réflexe de faire revérifier. Diagnostic confirmé par une requête directe (`prisma.role.count()` → « table does not exist »). Le schéma a été reconstruit à l'identique (mêmes modèles, mêmes relations) et revalidé (`prisma validate`) avant de relancer la migration.

**Étapes exécutées**
1. `DIRECT_URL` corrigée par l'utilisateur (port 5432, connexion directe, au lieu de 6543/pooler utilisé par erreur) — a débloqué la connexion.
2. `npx prisma migrate dev --name add_users_roles_permissions_and_audit_trail` : migration réellement générée et appliquée cette fois (vérifié par requête directe : tables `Role`/`RolePage`/`User` et colonne `Invoice.createdById` bien présentes en base).
3. Dashboard Clerk → Sessions → Customize session token → `{ "metadata": "{{user.public_metadata}}" }` : fait par l'utilisateur.
4. `pnpm run bootstrap:admin-users` : rôle "Admin" créé (accès à toutes les pages + `canManageUsers`), 5 comptes Clerk existants migrés et synchronisés (`info@`, `ibrahime.manane@`, `finance@`, `karamatouabgetou@`, `informatique@reseaupub.com`) — 0 échec.
5. Vérifié en base que les 5 comptes ont bien le rôle Admin, actifs — correspond à ce que `/parametres/utilisateurs` doit afficher.
6. `ENABLE_PAGE_PERMISSIONS=true` activé dans `.env`.
7. Logique de routage `resolvePageKeyFromPathname` vérifiée par un script de test couvrant les 17 pages + cas hors périmètre (`/sign-in`, `/api/*`) — tous les cas passent.

**Erreurs rencontrées & solutions**
Voir "Incident détecté et corrigé en cours de route" ci-dessus — leçon retenue : toujours vérifier l'état réel de la base (requête directe) plutôt que de se fier seul au message `migrate dev`/`migrate status`, qui peut être trompeur si le fichier schema.prisma a changé entre-temps sans qu'on s'en aperçoive.

**À tester / points d'attention**
- **Test de bout en bout non encore fait par manque d'accès navigateur côté assistant** : créer un rôle restreint depuis `/parametres/roles` (ex. seulement "Proforma" coché), créer un compte de test depuis `/parametres/utilisateurs`, se connecter avec dans une fenêtre privée, et vérifier que la navigation vers une section non cochée redirige bien vers `/acces-refuse`. C'est le test qui valide l'ensemble de la chaîne (UI admin → sync Clerk → middleware).
- Vérifier que les 5 admins existants peuvent toujours accéder à tout normalement après l'activation (conséquence attendue du rôle Admin complet).
- Phase 2 (toujours non commencée) : traçabilité sur Client/Fournisseur/Gestionnaire/Produits, affichage "Créé par {nom}" dans les UI.

---

## 2026-08-20 — Gestion des utilisateurs, rôles & permissions par page + traçabilité "qui a fait quoi" (Phase 1)

**Demande / Contexte**
Demande de gérer soi-même les comptes utilisateurs et leurs droits : l'admin crée des comptes, leur attribue un rôle, et coche les pages de l'app que ce rôle peut consulter. Objectif secondaire : associer chaque enregistrement créé (facture, paiement, entrée de caisse, facture fournisseur) à l'utilisateur qui l'a fait, pour savoir "qui a fait quoi". Contrainte forte : app en production, il fallait aller vite sans casser l'authentification existante (Clerk) ni risquer de bloquer les utilisateurs actuels.

**État constaté avant modification** (exploration complète faite avant de coder) : Clerk ne faisait que de l'authentification (`middleware.ts` → `auth.protect()` = "connecté ou pas", rien de plus) ; le seul contrôle de rôle existant (`role === "org:admin"` dans `components/app-sidebar.tsx`) était purement cosmétique côté client, sans aucune vérification serveur ; aucune table `User`/`Role` en base ; aucune route API ne capturait l'identité de l'utilisateur agissant.

**Décisions d'architecture validées avec l'utilisateur**
- Garder Clerk pour l'authentification (mot de passe, sessions, sécurité) — construire les rôles/permissions par-dessus, pas à la place.
- Granularité des permissions : par section de sidebar (7 clés : dashboard, proforma, client, fournisseurs, commercial, finance, parametres), pas par page individuelle.
- Le middleware ne fait pas d'appel base de données à chaque navigation : les permissions (calculées depuis nos tables Prisma, source de vérité) sont poussées dans le `publicMetadata` Clerk de chaque utilisateur, et le middleware lit ce metadata directement depuis la session.
- Traçabilité priorisée sur l'argent d'abord : `Invoice`, `Paiement`, `CashJournal`, `FactureFournisseur` (Phase 1) ; les autres tables (Client, Fournisseur, Gestionnaire...) seront traitées dans une phase 2 séparée.
- Création de compte : l'admin définit le mot de passe directement (pas d'email d'invitation Clerk).

**Modifications apportées**
- `prisma/schema.prisma` : nouveaux modèles `Role` (nom, `canManageUsers`, pages), `RolePage` (une ligne par page cochée pour un rôle) et `User` (id = Clerk userId, email, nom, rôle, actif). Ajout de `createdById` (nullable) sur `Invoice`, `Paiement`, `CashJournal`, `FactureFournisseur`.
- `lib/permissions.ts` (nouveau) : définitions pures partagées (`PAGE_KEYS`, `PAGE_LABELS`, `resolvePageKeyFromPathname`, type `AppPublicMetadata`) — **sans aucune dépendance Node-only**, pour rester utilisable à la fois par le middleware (runtime Edge), les composants client (UI admin) et les routes API. Erreur évitée en amont : importer Prisma/Clerk-backend directement dans un fichier utilisé par `middleware.ts` aurait cassé le build Edge.
- `lib/authz.ts` : `syncUserMetadata`/`syncAllUsersForRole` (poussent les permissions vers Clerk), `requirePage`/`requireCanManageUsers` (garde-fous pour routes API sensibles), et `safeCreatedById` — vérifie qu'un `userId` Clerk correspond bien à un `User` local existant avant de l'utiliser comme `createdById`, sinon renvoie `null`. **Bug évité avant qu'il n'arrive en prod** : sans ce garde-fou, toute création de facture/paiement/entrée de caisse aurait échoué avec une violation de contrainte de clé étrangère tant que le script de bootstrap n'a pas tourné (aucun `User` local n'existe encore aujourd'hui).
- `middleware.ts` : après la vérification d'authentification existante, lit `sessionClaims.metadata.pages` et redirige vers `/acces-refuse` si la section demandée n'est pas autorisée — **derrière une bascule `ENABLE_PAGE_PERMISSIONS`** (variable d'environnement, absente/false par défaut) pour ne rien activer tant que la configuration Clerk et le script de bootstrap n'ont pas été faits (voir "À tester" ci-dessous).
- `app/acces-refuse/page.tsx` (nouveau) : page affichée quand un compte connecté n'a pas accès à la section demandée.
- `app/api/roles/route.ts` + `app/api/roles/[id]/route.ts` (nouveaux) : CRUD des rôles, protégés par `requireCanManageUsers`. La modification des pages d'un rôle resynchronise automatiquement le metadata Clerk de tous les utilisateurs de ce rôle.
- `app/api/users/route.ts` + `app/api/users/[id]/route.ts` (nouveaux) : création de compte (appelle `clerkClient().users.createUser` avec mot de passe fourni par l'admin, puis crée le `User` local), changement de rôle, activation/désactivation (répercutée sur Clerk via `banUser`/`unbanUser` pour empêcher réellement la connexion).
- `app/(main)/parametres/utilisateurs/page.tsx` et `app/(main)/parametres/roles/page.tsx` (nouveaux) : UI admin (liste + dialogues de création/édition, cases à cocher par page pour les rôles). Liens ajoutés sur `app/(main)/parametres/page.tsx`, visibles uniquement si `canManageUsers` (lu depuis le `publicMetadata` Clerk côté client).
- `components/app-sidebar.tsx` : les sections de la sidebar utilisent maintenant `publicMetadata.pages` quand disponible ; **repli automatique sur l'ancien comportement** (`org:admin` Clerk) tant qu'un compte n'a pas encore été synchronisé, pour ne rien casser visuellement pendant la transition.
- `lib/cashJournal.ts` (`recordCashMovement`) et `lib/paiements.ts` (`recordDepensePaiement`) : acceptent et enregistrent désormais `createdById` (via `safeCreatedById`).
- `app/api/factures/route.ts`, `app/api/factures/[id]/paiements/route.ts`, `app/api/cash-journal/route.ts`, `app/api/factures-fournisseurs/route.ts` : capturent `const { userId } = await auth();` et renseignent `createdById` sur les enregistrements créés (facture, paiement PAIEMENT et DEPENSE, entrée de caisse RECETTE/DEPENSE/TRANSFERT, facture fournisseur).
- `scripts/seed-admin-users.ts` (nouveau, `npm run bootstrap:admin-users`) : crée le rôle "Admin" (toutes les pages + `canManageUsers`) et y rattache tous les comptes Clerk existants qui n'ont pas encore de `User` local, avec synchronisation immédiate du metadata — **à lancer une seule fois**, avant d'activer `ENABLE_PAGE_PERMISSIONS`.
- `.env` : section documentée pour `ENABLE_PAGE_PERMISSIONS` (commentée, avec la procédure d'activation en 2 étapes).

**Erreurs rencontrées & solutions**
- Connexion à la base Supabase indisponible pendant toute la session (`P1001`, puis auparavant un hang indéfini sur `db pull`/`migrate dev`) — `npx prisma migrate dev` n'a pas pu être exécuté. Contournement : tout le code a été écrit et vérifié via `npx prisma generate` (qui ne nécessite que le fichier `schema.prisma`, pas de connexion) + `tsc --noEmit`. **La migration Prisma correspondant à ce nouveau schéma n'a pas encore été créée ni appliquée** — à faire dès que la connexion est rétablie (voir "À tester").
- Risque de violation de clé étrangère sur `createdById` identifié et corrigé avant tout déploiement (voir `safeCreatedById` ci-dessus).
- Risque d'importer Prisma/Clerk-backend dans le bundle Edge du middleware identifié et corrigé en séparant `lib/permissions.ts` (pur) de `lib/authz.ts` (Node-only) avant que ça ne casse le build.
- `tsc --noEmit` et `next lint` passent sans erreur sur tous les fichiers créés/modifiés (deux erreurs préexistantes et non liées subsistent dans `scripts/backup.ts`/`scripts/test-direct.ts` : dépendance `dotenv` manquante, non installée avant cette session).

**À tester / points d'attention — checklist de mise en production, dans l'ordre**
1. Rétablir la connexion à la base (en cours — voir échanges précédents ; `DATABASE_URL`/`DIRECT_URL` déjà mis à jour avec de nouveaux identifiants, mais le serveur reste injoignable à ce stade).
2. Une fois la connexion rétablie : `npx prisma migrate dev` (génère et applique la migration pour `Role`/`RolePage`/`User` + les champs `createdById`).
3. Dans le Dashboard Clerk : **Sessions → Customize session token**, ajouter `{ "metadata": "{{user.public_metadata}}" }` — sans cette étape, `sessionClaims.metadata` reste `undefined` et le contrôle d'accès ne peut pas fonctionner même une fois activé.
4. Lancer `npm run bootstrap:admin-users` (une seule fois) — migre tous les comptes Clerk existants vers un rôle Admin complet.
5. Vérifier dans `/parametres/utilisateurs` que tous les comptes attendus apparaissent bien, avec le rôle Admin.
6. Mettre `ENABLE_PAGE_PERMISSIONS=true` dans `.env` et redéployer.
7. Tester : créer un rôle restreint (ex. seulement "Proforma" coché), créer un compte de test avec ce rôle, se connecter avec, vérifier que `/fournisseur` ou `/journal-caisse` redirige vers `/acces-refuse` alors que `/facture` reste accessible.
8. Créer une proforma, un paiement, une entrée de caisse et une facture fournisseur, puis vérifier en base que `createdById` correspond bien à l'utilisateur connecté.
- Phase 2 (non commencée) : traçabilité sur Client/Fournisseur/Gestionnaire/Produits, affichage "Créé par {nom}" dans les UI, et éventuellement `updatedById`.

---

## 2026-09-14 — Demandes de Budget (remplace le suivi Google Sheet) — v1.1.0

**Demande / Contexte**
Les demandes de budget/décaissement étaient suivies manuellement dans un Google Sheet. Objectif : les gérer directement dans l'app avec un vrai circuit (soumission → validation par un admin → traitement/paiement par le comptable) et des notifications email à chaque étape. Pas de formulaire public pour l'instant — seul un utilisateur authentifié (Clerk) peut soumettre une demande.

**Incident détecté et corrigé en cours de route (dérive de schéma)**
Avant de migrer, `prisma migrate dev` a détecté que la base de données réelle (partagée entre branches) contenait déjà les tables `Role`/`RolePage`/`User` et les colonnes `createdById` sur `Invoice`/`Paiement`/`CashJournal`/`FactureFournisseur` — appliquées précédemment depuis la branche `feature/usersgestion` (non fusionnée sur `review_code`/`main`), qui n'apparaissaient donc ni dans `prisma/schema.prisma` ni dans `prisma/migrations/` de cette branche. Prisma proposait `migrate reset` (suppression et recréation complète du schéma — aurait détruit les 355+ factures et toutes les autres données). **Aucune commande destructive n'a été exécutée.** Après confirmation de l'utilisateur, la migration manquante (`20260820122101_add_users_roles_permissions_and_audit_trail`) a été copiée depuis `feature/usersgestion`, et les modèles `Role`/`RolePage`/`User` + champs `createdById` correspondants ont été ajoutés au `schema.prisma` de cette branche pour refléter l'état réel de la base — opération purement additive, aucune donnée touchée (vérifié après coup : 355 factures, 5 users, 2 rôles toujours intacts). La migration `20260914095017_add_demandes_budget` a ensuite été créée et appliquée normalement par-dessus.

**Modifications apportées**
- [prisma/schema.prisma](prisma/schema.prisma) : nouveaux modèles `DemandeBudget`, `DemandeBudgetLigne`, `DemandeBudgetProforma` (lien plusieurs-à-plusieurs vers `Invoice`), `DemandeBudgetAttachment` (deux types via l'enum `TypeAttachmentDemande` : `DOCUMENT_COMMANDE` à la création, `PREUVE_PAIEMENT` au paiement) ; enums `StatutDemandeBudget` (SOUMISE/VALIDEE/REJETEE/PAYEE) et `ModePaiementDemande`. Lien optionnel vers `CommandeFournisseur`. Pas de champ `Client` direct : le(s) client(s) s'affichent via les proformas liées.
- [lib/budgetAuth.ts](lib/budgetAuth.ts) (nouveau) : identifie l'admin/comptable via des listes d'emails en `.env` (`BUDGET_ADMIN_EMAILS`, `BUDGET_COMPTABLE_EMAILS`) comparées à l'email Clerk de la personne connectée — pas de système de rôles en base sur cette branche, donc même logique que la liste `NOTIFICATION_RECIPIENTS` déjà utilisée pour les emails de proforma.
- [lib/email/sendEmail.ts](lib/email/sendEmail.ts) (nouveau) : petit helper mutualisé pour l'envoi d'emails (nodemailer), extrait de la config déjà dupliquée dans `lib/email/proformaValidation.ts` et `app/api/factures/[id]/send-email/route.ts` — ces deux call sites existants n'ont pas été touchés (déjà en prod). [lib/email/demandeBudget.ts](lib/email/demandeBudget.ts) (nouveau) : 3 notifications (demande soumise → admin, demande validée → comptable, demande rejetée → demandeur).
- [lib/uploadDemandeBudget.ts](lib/uploadDemandeBudget.ts) (nouveau) : upload multi-fichiers sous `public/Upload/DemandeBudget/{id}/`, même pattern que `CashJournalAttachment`.
- Nouvelles routes API : `app/api/demandes-budget/route.ts` (GET liste filtrable, POST création multipart), `[id]/route.ts` (GET détail), `[id]/valider`, `[id]/rejeter`, `[id]/payer` (actions protégées par `requireBudgetAdmin`/`requireBudgetComptable`), `me-role` (indique au frontend si l'utilisateur connecté peut valider/traiter, sans exposer les listes d'emails).
- Nouveaux composants : [components/DemandeBudgetStatusBadge.tsx](components/DemandeBudgetStatusBadge.tsx) (pattern `_META` repris de `FactureStatusBadge`), [components/InvoiceMultiCombobox.tsx](components/InvoiceMultiCombobox.tsx) (sélection multiple de proformas, sur le modèle de `FournisseurCombobox`), [components/DemandeBudgetModal.tsx](components/DemandeBudgetModal.tsx) (dialogue de création : lignes de dépense dynamiques, mode de paiement, type de dépense, bon de commande et proformas associés, documents).
- Nouvelles pages : [app/(main)/finance/demandes-budget/page.tsx](app/(main)/finance/demandes-budget/page.tsx) (liste, cartes de synthèse, filtres) et [app/(main)/finance/demandes-budget/[id]/page.tsx](app/(main)/finance/demandes-budget/[id]/page.tsx) (détail complet + actions Valider/Rejeter pour l'admin, formulaire « Marquer comme payée » pour le comptable).
- [components/app-sidebar.tsx](components/app-sidebar.tsx) : lien « Demandes de Budget » ajouté dans la section Finance.
- `.env` : ajout de `BUDGET_ADMIN_EMAILS`, `BUDGET_COMPTABLE_EMAILS` (valeurs de départ à ajuster avec les vraies adresses) et `NEXT_PUBLIC_APP_URL` (liens cliquables dans les emails).
- **Nouvelle règle de versioning appliquée à partir de maintenant** : bump semver (`npm version patch|minor|major --no-git-tag-version`) à chaque modification livrée, en plus de l'entrée `HISTORIQUE.md` — patch pour un correctif, minor pour une nouvelle fonctionnalité, major réservé à une refonte. `package.json` passé de `1.0.0` à `1.1.0` pour cette feature.

**Erreurs rencontrées & solutions**
Voir l'incident de dérive de schéma ci-dessus.

**À tester / points d'attention**
- Vérifier/ajuster les vraies adresses dans `BUDGET_ADMIN_EMAILS`/`BUDGET_COMPTABLE_EMAILS` avant usage réel.
- Test manuel à faire par l'utilisateur (pas d'accès navigateur côté assistant) : soumettre une demande avec 2 lignes + une proforma associée → vérifier l'email reçu par les adresses admin → valider → vérifier l'email reçu par le comptable → marquer comme payée avec une preuve → vérifier l'affichage complet sur la page de détail.
- Le merge de la branche `feature/usersgestion` (système de rôles complet) dans cette branche est envisagé comme prochaine étape séparée, à la demande de l'utilisateur — non fait dans cette intervention pour ne pas mélanger avec le travail en cours.

---

## 2026-09-13 — Page dédiée « Bons de Commande Fournisseurs »

**Demande / Contexte**
Les bons de commande fournisseur (modèles `CommandeFournisseur`/`LigneCommandeFournisseur`, déjà en base) n'étaient accessibles que depuis un onglet noyé dans la fiche d'un fournisseur (`/fournisseur/[id]?tab=commandes`), avec un formulaire de création en pleine page qui remplaçait l'onglet. Demande de traiter les bons de commande « comme les proforma » : une page dédiée listant tous les bons (tous fournisseurs confondus), accessible directement depuis la navbar, avec un lien direct, et une création via un dialogue (choix du fournisseur, ajout des produits, montant affiché).

**Modifications apportées**
- [app/api/fournisseurs/commandes/route.ts](app/api/fournisseurs/commandes/route.ts) : `GET` rendu plus général — `fournisseurId` devient optionnel (retourne tous les bons de commande si absent, filtrable aussi par `statut`), et inclut désormais la relation `fournisseur` pour l'affichage du nom d'entreprise dans la liste globale. Le comportement existant (filtré par fournisseur) reste identique pour l'onglet déjà en place dans la fiche fournisseur.
- [components/CommandeFournisseurModal.tsx](components/CommandeFournisseurModal.tsx) (nouveau) : dialogue de création reprenant la logique de [components/fournisseurs/NewCommandeForm.tsx](components/fournisseurs/NewCommandeForm.tsx) (choix produit, dimensions si m², quantité, prix, calcul du total) mais avec en plus un sélecteur de fournisseur (`FournisseurCombobox`) en tête — le catalogue produits se recharge dynamiquement selon le fournisseur choisi.
- [app/(main)/fournisseur/commandes/page.tsx](app/(main)/fournisseur/commandes/page.tsx) (nouveau) : page dédiée listant tous les bons de commande, sur le même gabarit que [app/(main)/fournisseur/factures/page.tsx](app/(main)/fournisseur/factures/page.tsx) — cartes de synthèse (total commandé, validées/livrées, brouillons), filtres (fournisseur, statut), tableau avec changement de statut en ligne (Select → `PATCH /api/fournisseurs/commandes/[commandeId]`), et bouton « Voir » vers la page de détail déjà existante (`/fournisseur/[id]/commandes/[commandeId]`, avec génération PDF).
- [components/app-sidebar.tsx](components/app-sidebar.tsx) : ajout du lien « Bons de Commande » (`/fournisseur/commandes`) dans la section Fournisseurs de la navbar, à côté de « Liste Fournisseurs » et « Liste Factures ».

L'onglet « Bons de Commande » existant dans la fiche fournisseur (`FournisseurCommandes.tsx`/`NewCommandeForm.tsx`) n'a pas été touché — il reste utilisable comme vue filtrée sur un seul fournisseur, en plus de la nouvelle page globale (même schéma de coexistence que pour les factures fournisseurs).

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Test manuel à faire par l'utilisateur : ouvrir `/fournisseur/commandes`, créer un bon de commande via le dialogue (choisir un fournisseur, ajouter un produit de son catalogue), vérifier qu'il apparaît dans la liste avec le bon montant, changer son statut en ligne, puis cliquer sur « Voir » pour confirmer que la page de détail (et le PDF) fonctionnent toujours.

---

## 2026-09-10 — Export Excel de la liste des factures proforma

**Demande / Contexte**
Demande d'un bouton d'export Excel sur la page `/facture` pour obtenir une "base de données" des factures proforma, respectant le filtre actif (carte de statut cliquée, recherche, client, dates/année) : objet, client, produits avec quantités, montant TTC, payé/reste à payer, et toute autre colonne utile.

**Modifications apportées**
- [app/(main)/facture/page.tsx](app/(main)/facture/page.tsx) : ajout d'un bouton « Exporter (Excel) » dans l'en-tête de la page, à côté du réglage de visibilité des cartes. `handleExport()` exporte `filteredFactures` (la même liste déjà filtrée par carte de statut + recherche + filtres avancés que celle affichée dans le tableau) via `xlsx` (déjà une dépendance du projet, même pattern que [app/(main)/journal-caisse/export/page.tsx](app/(main)/journal-caisse/export/page.tsx)). Colonnes exportées : Numéro, Date, Client, Objet, Produits (désignation + quantité), Gestionnaire(s), Devise, Total HT, TVA, Total TTC, Payé, Reste à payer, Statut (libellé lisible réutilisé depuis `FACTURE_STATUS_META` de [components/FactureStatusBadge.tsx](components/FactureStatusBadge.tsx)). Nom de fichier dynamique incluant le filtre de statut actif et la date du jour.

**Erreurs rencontrées & solutions**
Aucune.

**À tester / points d'attention**
- Vérifier visuellement dans le navigateur : cliquer sur une carte (ex. « Brouillon »), exporter, et confirmer que seules les factures de ce statut apparaissent dans le fichier généré (pas d'accès navigateur côté assistant pour ce test).

---

## 2026-08-18 — Historique des Flux (fiche facture) : libellés tronqués + carte scrollable

**Demande / Contexte**
Avec la nouvelle possibilité d'enregistrer des dépenses liées à une proforma depuis l'API d'intégration, le nombre d'entrées dans la carte "Historique des Flux" de la fiche facture (`/facture/[id]`) va augmenter significativement. Demande : tronquer les libellés/références trop longs pour qu'ils ne prennent pas trop de place, et rendre la carte scrollable plutôt que de s'étendre indéfiniment en hauteur.

**Modifications apportées**
- `app/(main)/facture/[id]/page.tsx` :
  - La colonne "Libellé / Référence" du tableau limite désormais sa largeur (`max-w-[220px]`) et tronque le texte (`truncate`) ; le texte complet reste consultable via une `Tooltip` au survol (composants déjà importés dans ce fichier, réutilisés tels quels).
  - Le tableau est enveloppé dans un conteneur `max-h-[420px] overflow-y-auto` avec en-tête collant (`sticky top-0`), même pattern que celui déjà utilisé sur `/journal-caisse` — la carte garde une hauteur fixe et défile au lieu de pousser le reste de la page vers le bas quand les opérations se multiplient.
  - Colonnes Date/Encaissement/Décaissement passées en `whitespace-nowrap` pour ne pas se compresser bizarrement à côté de la colonne libellé qui, elle, peut se tronquer.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier visuellement avec une facture ayant beaucoup de paiements/dépenses (ou un libellé très long, ex: une dépense liée via l'API avec numéro de proforma + client + objet) que le texte est bien tronqué avec `...` et que le survol affiche le texte complet.
- Vérifier que le défilement de la carte n'empêche pas de cliquer sur les boutons d'action (upload de preuve, lien vers pièce jointe) dans les dernières lignes visibles.

---

## 2026-08-18 — Correctif : libellé "Dépense liée" générique au lieu du vrai libellé sur la fiche facture

**Demande / Contexte**
Une dépense créée via l'API d'intégration avec `proformaId` apparaissait dans l'historique des paiements de la fiche facture avec le texte générique "Dépense liée", alors que le journal de caisse affichait bien le libellé enrichi (numéro de proforma, client, objet) pour la même opération. Question posée : est-ce à gérer côté camptrack ou côté cette app ? Réponse : côté cette app — camptrack n'a rien à faire de plus, l'API d'intégration ne renseignait tout simplement pas le bon champ.

**Cause réelle**
`app/(main)/facture/[id]/page.tsx:640` affiche `p.reference` (avec un texte générique en repli si vide). La route `app/api/integration/cash-journal/depenses/route.ts` construisait bien un libellé enrichi et le passait à `recordDepensePaiement`, mais seulement via le paramètre `libelle`, qui n'alimente que `CashJournal.libelle` (voir `lib/paiements.ts`) — jamais `Paiement.reference`. Résultat : `Paiement.reference` restait `null`, d'où le texte générique côté fiche facture.

**Modifications apportées**
- `app/api/integration/cash-journal/depenses/route.ts` : le libellé enrichi (`"${libelle} (Proforma ${numero} de ${client} pour ${objet})"`) est désormais passé aussi en `reference` à `recordDepensePaiement`, en plus de `libelle` — les deux affichages (journal de caisse et historique des paiements de la facture) montrent maintenant exactement le même texte.
- `docs/API-INTEGRATION.md` : précision ajoutée dans la section 6 sur le fait que `CashJournal.libelle` et `Paiement.reference` reçoivent le même texte enrichi.

**Erreurs rencontrées & solutions**
Aucune erreur de code — bug de champ manquant, corrigé directement. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Les dépenses déjà créées avant ce correctif gardent leur `Paiement.reference` vide (donc toujours "Dépense liée" pour l'historique) — seules les nouvelles dépenses créées via l'API après ce correctif afficheront le bon libellé. Pas de script de rattrapage prévu pour les anciennes entrées (à faire manuellement si besoin).
- Vérifier sur une nouvelle dépense de test que le texte affiché sur la fiche facture correspond bien à celui du journal de caisse.

---

## 2026-08-18 — Dépense liée à une proforma via l'API d'intégration (Paiement + CashJournal en une fois)

**Demande / Contexte**
Dans l'app campagnes, une `Campagne` peut être liée à une proforma via `id_proforma`. Demande : quand une dépense est enregistrée côté campagnes pour une campagne liée à une proforma, elle doit être enregistrée ici comme un `Paiement` (type `DEPENSE`) rattaché à la facture, **avec une seule écriture** dans le journal de caisse (pas de double comptage) — sinon, dépense de caisse simple comme avant. Décisions validées : un seul endpoint intelligent (extension de `POST /api/integration/cash-journal/depenses` plutôt qu'un endpoint séparé) ; repli silencieux (pas d'erreur) si `proformaId` est fourni mais ne correspond à aucune facture.

**Modifications apportées**
- `lib/paiements.ts` (nouveau) : `recordDepensePaiement(tx, { invoiceId, cashRegisterId, montant, libelle, date_operation, methode?, reference?, notes? })` — factorise la logique déjà existante de `app/api/factures/[id]/paiements/route.ts` (branche `type === "DEPENSE"`) : vérifie le solde de la caisse, crée **une** entrée `CashJournal`, met à jour `CashRegister.balance`, crée le `Paiement` (type `DEPENSE`) lié via `cashJournalEntryId`. Ne touche pas à `Invoice.resteAPayer`/`statut` (seul le type `PAIEMENT` les modifie, logique inchangée).
- `app/api/factures/[id]/paiements/route.ts` : la transaction du `POST` utilise désormais `recordDepensePaiement` pour la branche `DEPENSE` (comportement inchangé, y compris `methode`/`reference`/`notes` qui étaient bien pris en compte côté UI interne — vérifié dans `app/(main)/facture/[id]/page.tsx` avant de les intégrer à la fonction extraite, pour ne pas les perdre). La branche `PAIEMENT` (qui met à jour `resteAPayer`/`statut`) n'a pas été touchée.
- `app/api/integration/cash-journal/depenses/route.ts` : ajout du champ optionnel `proformaId` au schéma zod. Si fourni et qu'une facture correspondante existe, la dépense passe par `recordDepensePaiement` (libellé enrichi avec numéro de proforma / client / objet) au lieu de `recordCashMovement` ; sinon repli sur le comportement existant. **Changement de forme de la réponse `201`** : passée de l'entrée `CashJournal` à plat à `{ cashJournalEntry }` (ou `{ paiement, cashJournalEntry }` si liée à une facture), pour rester cohérente entre les deux cas — à prendre en compte si l'app campagnes avait déjà commencé une intégration sur l'ancienne forme.
- `docs/API-INTEGRATION.md` : section 6 mise à jour (champ `proformaId`, comportement détaillé selon les 3 cas, nouvelle forme de réponse, exemple `curl` avec lien facture, checklist mise à jour).

**Erreurs rencontrées & solutions**
Repéré avant de coder : la logique `DEPENSE` interne gérait aussi `methode`/`reference`/`notes` (utilisés par le formulaire de dépense sur la fiche facture) — la première version de `recordDepensePaiement` les omettait. Corrigé en ajoutant ces trois champs optionnels à la fonction avant de brancher la route interne dessus, pour ne pas régresser le formulaire existant. `tsc --noEmit` et `next lint` passent sans erreur sur les 3 fichiers modifiés/créés.

**À tester / points d'attention**
- Tester `POST /cash-journal/depenses` avec un `proformaId` valide et vérifier que la dépense apparaît bien dans l'historique des paiements de la fiche facture (`/facture/[id]`), avec le bon montant et le bon lien vers l'entrée de caisse.
- Tester avec un montant supérieur au solde de la caisse et `proformaId` valide → doit être bloqué en `400` avec un message explicite (comportement hérité du formulaire interne).
- Tester avec un `proformaId` invalide/inexistant → doit se rabattre silencieusement sur une dépense de caisse simple.
- Vérifier côté app campagnes que le changement de forme de la réponse (`{ cashJournalEntry }` au lieu de l'objet à plat) est bien pris en compte si une intégration avait déjà commencé.

---

## 2026-08-04 — Documentation des API publiques d'intégration

**Demande / Contexte**
Demande d'expliquer comment utiliser l'API de dépense de caisse côté app appelante sans erreur, et d'en profiter pour documenter dans un fichier Markdown **toutes** les routes `/api/integration/*` déjà réalisées (pas seulement la nouvelle), avec un titre clair par route et sa date de réalisation — les dates réelles ont été reprises du journal de ce fichier plutôt qu'une date par défaut, puisqu'elles y étaient déjà consignées.

**Modifications apportées**
- `docs/API-INTEGRATION.md` (nouveau) : documentation complète des 6 routes d'intégration existantes — authentification (header `Authorization: Bearer <INTEGRATION_API_KEY>`, codes d'erreur communs), puis pour chacune : méthode/chemin, date de réalisation, description, paramètres/corps attendu, exemple de réponse, codes d'erreur, exemple `curl`.
  - `GET /api/integration/proformas` — 19 juillet 2026
  - `GET /api/integration/proformas/:id` — 19 juillet 2026
  - `GET /api/integration/clients` — 19 juillet 2026
  - `POST /api/integration/clients/find-or-create` — 19 juillet 2026
  - `GET /api/integration/cash-journal/registers` — 4 août 2026
  - `POST /api/integration/cash-journal/depenses` — 4 août 2026, avec une checklist dédiée côté app appelante (variables d'environnement à définir, ordre d'appel liste-caisses puis création, types de données attendus, gestion des codes retour) pour éviter les erreurs les plus courantes (ex: envoyer `montant` en chaîne au lieu d'un nombre).
- `README.md` : ajout d'un lien vers `docs/API-INTEGRATION.md`, à côté du lien déjà existant vers `MEMO.md`.

**Erreurs rencontrées & solutions**
Aucune — travail de documentation uniquement, aucun code applicatif modifié.

**À tester / points d'attention**
- À chaque nouvelle route `/api/integration/*` ajoutée à l'avenir, penser à ajouter une section à `docs/API-INTEGRATION.md` (le fichier le rappelle en en-tête).
- Vérifier côté app Campagnes que la checklist (variables d'env, ordre des appels, types JSON) permet bien une intégration sans erreur au premier essai.

---

## 2026-08-04 — API d'intégration publique : enregistrer une dépense de caisse

**Demande / Contexte**
L'app sœur (campagnes) doit pouvoir enregistrer une dépense dans le journal de caisse de cette app, avec un utilisateur qui choisit lui-même la caisse concernée côté app appelante. Objectif : exposer ça via le mécanisme d'intégration serveur-à-serveur déjà en place (`app/api/integration/*`, clé `INTEGRATION_API_KEY`).

**Modifications apportées**
- `lib/cashJournal.ts` (nouveau) : `recordCashMovement(tx, { cashRegisterId, type, montant, libelle, date_operation, isApportDeCaisse })` — factorise le calcul de solde (chaîne de soldes par caisse) et la création d'entrée `CashJournal` + mise à jour de `CashRegister.balance`, précédemment dupliqué en ligne dans la route interne.
- `app/api/cash-journal/route.ts` : le bloc `RECETTE`/`DEPENSE` du `POST` utilise désormais `recordCashMovement` au lieu de sa propre logique inline — comportement inchangé, juste dé-dupliqué.
- `app/api/integration/cash-journal/registers/route.ts` (nouveau) : `GET`, protégé par `verifyIntegrationKey`, liste les caisses visibles (`view: true`) — `{ id, name }` — pour peupler un sélecteur côté app appelante.
- `app/api/integration/cash-journal/depenses/route.ts` (nouveau) : `POST`, protégé par `verifyIntegrationKey`, corps validé par `zod` (`cashRegisterId`, `montant`, `libelle`, `date_operation` optionnelle). Le type est fixé à `DEPENSE` côté serveur — l'app appelante ne peut pas créer de `RECETTE`/`TRANSFERT` via cet endpoint. Vérifie que la caisse existe et est visible avant d'enregistrer.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur les 4 fichiers.

**À tester / points d'attention**
- Tester avec `curl` (comme les autres routes `/api/integration/*`) : sans clé → 401 ; `GET registers` → liste des caisses visibles ; `POST depenses` avec un `cashRegisterId` valide → entrée créée, `CashRegister.balance` mis à jour, solde cohérent avec la route interne pour un montant identique.
- Tester avec un `cashRegisterId` inexistant ou masqué → doit renvoyer `404`, pas une erreur Prisma brute.
- Documenter l'URL (`/api/integration/cash-journal/registers` et `/depenses`) et rappeler que c'est la même `INTEGRATION_API_KEY` déjà partagée avec l'app campagnes pour les autres endpoints.

---

## 2026-08-04 — Cadre de signature "Bon pour accord" dans le PDF de la proforma

**Demande / Contexte**
Demande d'ajouter un cadre assez grand pour la signature du client sur le PDF de la proforma, avec les mentions Nom & Prénom, Signature et "Bon pour accord", positionné tout en bas à droite de la page, au même niveau que la légende des abréviations (HT/TTC/TVA/NB) en bas à gauche.

**Modifications apportées**
- `lib/pdf.ts` : la section légende, auparavant seule en bas de page, est maintenant accompagnée d'un cadre rectangulaire (`page.drawRectangle`, 220×110) dessiné à droite au même niveau vertical (`blockTopY`, capturé avant de dessiner l'un ou l'autre). Le cadre contient le titre "BON POUR ACCORD" centré en gras/couleur primaire, puis les lignes "Nom & Prénom :" et "Signature :" avec l'espace vide nécessaire en dessous pour signer à la main. La hauteur du bloc bas de page (`checkNewPage`) est calculée sur le plus grand des deux éléments (légende ou cadre) pour que ni l'un ni l'autre ne soit coupé par un saut de page.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Générer un PDF et vérifier que le cadre de signature s'affiche entièrement en bas à droite, aligné avec la légende à gauche, sans chevaucher le footer (numéro de page).
- Vérifier sur une facture avec beaucoup de lignes de produits (déclenchant plusieurs pages) que le cadre reste bien sur la dernière page sans être coupé.

---

## 2026-08-04 — Ajustement du bloc CGV du PDF : alignement à gauche + rubriques en gras

**Demande / Contexte**
Retour immédiat sur le bloc "Conditions d'exécution & paiement" ajouté juste avant : préférence pour un alignement à gauche plutôt qu'à droite, avec les rubriques ("Paiement", "Validations", "Cadre") mises en gras au début de chaque paragraphe.

**Modifications apportées**
- `lib/pdf.ts` : ajout de deux fonctions utilitaires `wrapLabeledParagraph` (découpe un paragraphe "Label : texte" en lignes, en réservant la largeur du label en gras uniquement sur la première ligne) et `drawLabeledParagraph` (dessine le label en gras suivi du reste en police normale sur la même ligne, alignées à gauche). Le bloc CGV utilise désormais ces fonctions au lieu de `getLines`/`drawText` avec alignement `'right'` — chaque paragraphe commence par son libellé en gras ("Paiement :", "Validations :", "Cadre :") suivi du texte normal, le tout aligné à gauche comme le reste du document (au lieu d'aligné à droite).

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Générer un PDF avec un paragraphe "Paiement" assez long pour vérifier que le retour à la ligne fonctionne bien (la 1ère ligne est plus courte à cause du label en gras, les suivantes utilisent toute la largeur).

---

## 2026-08-04 — Bloc "Conditions d'exécution & paiement" dans le PDF de la proforma

**Demande / Contexte**
La direction a fourni un nouveau texte de conditions générales de validation à faire figurer sur les devis (acompte obligatoire, délais de validation, solde, adhésion au Contrat Cadre), avec deux formulations selon que l'acompte demandé est partiel ou correspond à un règlement intégral (100%) à la commande. Objectif : remplacer le message d'acompte basique actuellement généré dans le PDF de la proforma par ce nouveau bloc, avec les montants calculés automatiquement et affiché aligné à droite.

**Modifications apportées**
- `lib/pdf.ts` : le bloc conditionnel (affiché uniquement si `paymentConditionPercentage > 0`, comportement inchangé) remplace l'ancien texte *"NB : Un acompte de X%..."* par un bloc **"CONDITIONS D'EXÉCUTION & PAIEMENT"** avec 3 paragraphes (Paiement / Validations / Cadre) :
  - Si `paymentConditionPercentage` = 100 → formulation "Règlement intégral (100 % à la commande...)" avec délai de validation à 3 jours ouvrés.
  - Si entre 1 et 99 → formulation "Acompte de X % ... — Solde de (100-X) % ..." avec le vrai pourcentage saisi (pas figé à 50%), délai de validation à 5 jours ouvrés.
  - Les montants d'acompte et de solde sont calculés sur le **total TTC** (`Math.round(totalTTC * pct / 100)`), pour rester cohérents avec le montant "Acompte requis" déjà affiché sur la fiche facture à l'écran (`app/(main)/facture/[id]/page.tsx`), qui utilise la même base.
  - Tout le bloc (titre + paragraphes wrappés) est dessiné aligné à droite (`x = width - pageMargin`, `align: 'right'`), avec estimation de hauteur et appel à `checkNewPage` pour éviter une coupure au milieu d'une page.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur `lib/pdf.ts`.

**À tester / points d'attention**
- Générer un PDF avec un acompte à 50% et un à 100% pour vérifier visuellement les deux formulations et les montants calculés.
- Générer un PDF sans acompte (0% ou non renseigné) pour confirmer qu'aucun bloc ne s'affiche (comportement inchangé).
- Le texte légal fourni par la direction mentionnait un calcul sur le montant HT ; le TTC a été retenu à la place pour cohérence avec l'existant (décision validée avec l'utilisateur) — à signaler si le service juridique tient spécifiquement au HT.

---

## 2026-08-04 — Ajout de client en dialogue + compaction des cartes de statut sur la fiche client

**Demande / Contexte**
Demande de faire ouvrir le formulaire d'ajout de client en dialogue depuis la liste des clients (au lieu d'une page dédiée), et de retravailler les cartes de statistiques de statut de facture en haut de la fiche client (`/client/[id]`), jugées trop grandes verticalement et pas assez UI/UX.

**Modifications apportées**
- `components/ClientModal.tsx` (nouveau) : reprend le même formulaire et le même appel `POST /api/clients` que l'ancienne page `/client/new`, dans un `Dialog`.
- `app/(main)/client/page.tsx` : le bouton "Nouveau Client" ouvre désormais le dialogue ; `fetchClients` extrait en fonction réutilisable (`useCallback`) et rappelée en `onSuccess` pour rafraîchir la liste après création.
- Suppression de `app/(main)/client/new/page.tsx` et de son entrée "Nouveau Client" dans `components/app-sidebar.tsx` (devenue obsolète).
- `app/(main)/client/[id]/page.tsx` : `StatCard` (cartes de statut de facture) redessiné en version compacte façon SaaS neutre, cohérente avec la refonte déjà faite sur `/facture` et `/fournisseur/factures` — icône dans un badge gris neutre, libellé en petites majuscules, montant + compteur sur une seule ligne, détail Payé/Reste (facture "Payer") réduit à une ligne verte/rouge sans labels. Suppression du `scale-105` sur l'état actif (remplacé par un anneau primaire discret) et de la prop `colorClass` devenue inutile. Grille passée à `grid-cols-[repeat(auto-fit,minmax(130px,1fr))]` (comme sur `/facture`) pour occuper toute la largeur sans réserver une hauteur excessive.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur tous les fichiers créés/modifiés.

**À tester / points d'attention**
- Vérifier que la création d'un client depuis le dialogue rafraîchit bien la liste et que la recherche continue de fonctionner sur les nouveaux clients.
- Vérifier visuellement la hauteur des 7 cartes de statut sur `/client/[id]` avec un client ayant des factures dans plusieurs statuts.

---

## 2026-08-01 — Mise en place du versionnage sémantique (SemVer) de l'application

**Demande / Contexte**
Demande de commencer à versionner officiellement l'application (norme MAJOR.MINOR.PATCH), avec la documentation de la convention dans le README et l'historique, et une variable unique à modifier pour afficher/utiliser la version partout dans l'app.

**Modifications apportées**
- `package.json` : champ `"version"` passé de `0.1.0` à `1.0.0` — l'app étant déjà en production et utilisée quotidiennement par l'équipe finance, on démarre à `1.0.0` plutôt qu'à `0.0.1` (qui signifierait conventionnellement "version instable, tout peut changer").
- `next.config.ts` : ajout de `env: { NEXT_PUBLIC_APP_VERSION: packageJson.version }` — injecte la version de `package.json` comme variable d'environnement publique au build, disponible aussi bien côté serveur que dans les composants client (`"use client"`).
- `lib/version.ts` (nouveau) : exporte `APP_VERSION` (lit `NEXT_PUBLIC_APP_VERSION`, avec fallback `"0.0.0"`) — point d'import unique à utiliser partout où la version doit être affichée, plutôt que de coder la version en dur à plusieurs endroits.
- `components/app-sidebar.tsx` : le pied de page de la sidebar affiche désormais `V{APP_VERSION}` dynamiquement (au lieu d'un texte codé en dur), avec l'année courante calculée (`new Date().getFullYear()`) au lieu d'une année fixe.
- `README.md` : nouvelle section « 🏷️ Versioning » expliquant la convention SemVer (quand incrémenter MAJOR/MINOR/PATCH), la source unique de vérité (`package.json` → `APP_VERSION`), et comment publier une nouvelle version (`npm version patch|minor|major`).

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur les fichiers modifiés.

**À tester / points d'attention**
- Après un `npm run build`, vérifier que le pied de page de la sidebar affiche bien `V1.0.0`.
- Pour toute future version affichée ailleurs dans l'app (ex: page Paramètres, écran de connexion), importer `APP_VERSION` depuis `lib/version.ts` plutôt que de recoder la valeur.
- Pour publier la prochaine version : `npm version patch` (ou minor/major selon la nature du changement), puis ajouter une entrée dans ce fichier décrivant ce qui a changé.

---
## 2026-08-01 — Dashboard & test build 

**Demande / Contexte**
Demande de création d'un dashboard pour afficher les statistiques de l'entreprise.

**Modifications apportées**
- Création du fichier `app/api/dashboard/route.ts` pour récupérer les données.
- Création du fichier `app/dashboard/page.tsx` pour afficher les données.

**Erreurs rencontrées & solutions**
Aucune erreur rencontrée.

**À tester / points d'attention**
- Tester le dashboard pour s'assurer que les données sont correctes.
```

## 2026-07-31 — Messages d'erreur explicites pour les échecs d'écriture disque (upload pièce jointe fournisseur)

**Demande / Contexte**
Sur le VPS de production, l'upload de pièce jointe sur une facture fournisseur renvoie « Erreur interne du serveur », alors que l'upload de documents sur d'autres fonctionnalités (proforma) n'a jamais posé ce problème. Impossible de diagnostiquer sans accès aux logs serveur.

**Analyse**
Le code d'upload des factures fournisseurs (`lib/uploadFactureFournisseur.ts`, `mkdir` + `writeFile` dans `public/Upload/FactureFournisseur`) est fonctionnellement identique aux autres routes d'upload du projet (`app/api/factures/[id]/upload/route.ts` écrit dans `public/Upload/Bon|Facture/...` de la même façon). Aucune différence de code trouvée qui expliquerait un échec spécifique à ce dossier. L'hypothèse la plus probable est donc **environnementale** : le dossier `public/Upload/FactureFournisseur` sur le VPS a pu être créé (ou son parent `public/Upload`) avec des droits/propriétaire différents des autres sous-dossiers déjà utilisés (`Bon`, `Facture`, `CashJournal`), empêchant le process Node d'y créer le fichier (`EACCES`), ou un souci d'espace disque (`ENOSPC`). Le message générique masquait jusqu'ici la vraie cause.

**Modifications apportées**
- `lib/uploadFactureFournisseur.ts` : nouvelle fonction `describeFsError(error)` qui traduit les codes d'erreur `fs` Node (`EACCES`/`EPERM`, `ENOSPC`, `EROFS`, `ENOENT`) en message explicite.
- `app/api/factures-fournisseurs/route.ts` et `app/api/factures-fournisseurs/[id]/route.ts` : les blocs `catch` vérifient désormais `describeFsError(error)` avant de retomber sur le message générique — si l'échec vient bien du système de fichiers, le message reçu par le frontend (et affiché dans le toast) sera explicite (ex: « Le serveur n'a pas la permission d'écrire le fichier... »).

**Erreurs rencontrées & solutions**
Aucune erreur de code. `tsc --noEmit` et `next lint` passent sans erreur. Le vrai correctif dépend de la cause réelle sur le VPS, qui reste à confirmer (voir points d'attention).

**À tester / points d'attention**
- Reproduire l'upload qui échoue sur le VPS et noter le message exact désormais affiché : il devrait indiquer clairement si c'est un problème de permissions, d'espace disque, ou de dossier introuvable.
- Sur le VPS, vérifier via SSH : `ls -la public/Upload` (propriétaire/droits de `Upload` et de `FactureFournisseur` s'il existe déjà) et comparer avec l'utilisateur sous lequel tourne le process Next.js (`whoami` dans le contexte du service PM2/systemd/Docker). Si `FactureFournisseur` n'existe pas encore et que `Upload` n'autorise pas la création de sous-dossiers par cet utilisateur, c'est la cause la plus probable.
- Vérifier aussi l'espace disque disponible (`df -h`) et les logs du process (`pm2 logs` / `journalctl` / `docker logs`) pour voir la stack trace complète déjà loguée par `console.error`.

---

## 2026-07-31 — Refonte UI/UX de la sidebar + loader de navigation par lien

**Demande / Contexte**
Demande de revoir un peu l'UI/UX de la sidebar, et surtout d'ajouter un indicateur de chargement quand une section/lien est cliqué, le temps que la page se charge — pour éviter que l'utilisateur pense que rien ne se passe.

**Modifications apportées**
- `components/app-sidebar.tsx` :
  - Nouveau composant interne `NavLink` (+ `NavLinkIcon`) factorisant les 5 blocs de rendu de liens quasi identiques (Proforma, Client, Fournisseurs, Commercial, Finance, Paramètres) qui dupliquaient le même JSX.
  - Loader de navigation : `NavLinkIcon` utilise le hook `useLinkStatus()` de `next/link` (Next.js 15) pour détecter qu'un lien précis est en cours de navigation, et remplace son icône par un spinner (`Loader2` animé) pendant ce temps — retour visuel immédiat au clic, sans dépendance externe.
  - Style des liens revu : l'ancien `hover:bg-pink-600 hover:text-pink-600` (bug — texte rose sur fond rose, donc invisible au survol) remplacé par un survol gris neutre ; l'état actif, auparavant un bloc noir plein (`bg-gray-900 text-white`) assez brut, devient un fond teinté primaire discret (`bg-primary/10 text-primary font-medium`), plus cohérent avec le reste de l'admin.
  - En-tête de la sidebar simplifié : suppression d'un `<div>` vide résiduel, ajout d'un petit badge "RP" à côté du titre pour ancrer visuellement la marque, texte compacté.
  - Le lien "Paramètres" du footer (qui n'utilisait pas le même style que les autres liens, avec un chevron statique sans fonction) utilise maintenant le même composant `NavLink` que le reste du menu.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier que le spinner apparaît bien uniquement sur le lien cliqué (pas sur tous les liens en même temps) et disparaît une fois la nouvelle page affichée.
- `useLinkStatus` reflète la navigation Next.js (chargement du module de la route + transition) : pour les pages qui font ensuite leur propre fetch de données côté client (pattern `useEffect` + `fetch` déjà en place ailleurs dans l'app), le loader de la sidebar peut disparaître avant la fin du chargement des données de la page — c'est un comportement normal, les tableaux affichent déjà leur propre état "Chargement..." pour cette partie.

---

## 2026-07-31 — Pastille animée sur les badges de statut des proformas

**Demande / Contexte**
Les badges de statut du tableau `/facture` n'avaient pas la pastille clignotante (`animate-ping`) déjà utilisée sur les factures fournisseurs pour signaler les statuts encore "actifs"/modifiables.

**Modifications apportées**
- `app/(main)/facture/page.tsx` : `FactureStatusBadge` reçoit désormais `animate={!["Solde", "Annuler", "Archiver"].includes(facture.statut)}` — la pastille clignote pour les statuts encore en circulation (Brouillon, Envoyée, Validée, Payer), et reste fixe pour les statuts terminaux (Soldée, Annulée, Archivée), par cohérence avec le comportement déjà en place sur `/fournisseur/factures` (clignote = encore modifiable, fixe = verrouillé/terminé).

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier visuellement que la pastille clignote bien pour Brouillon/Envoyée/Validée/Payer et reste statique pour Soldée/Annulée/Archivée.

---

## 2026-07-31 — Cartes de statut des proformas : design neutre façon SaaS

**Demande / Contexte**
Les cartes de statut en haut de `/facture` avaient chacune une bordure supérieure colorée différente (bleu, orange, violet, vert, etc.) et un badge d'icône teinté assorti. L'utilisateur trouvait ce rendu trop chargé/pas assez "SaaS" et souhaitait quelque chose de plus simple mais toujours soigné pour un dashboard d'administration.

**Modifications apportées**
- `app/(main)/facture/page.tsx` :
  - Suppression des couleurs par carte (`bg`/`text`/`border` par statut) dans la définition de `cards` — retour à une simple liste `{ label, value, stats, icon }`.
  - Design de carte neutre façon SaaS : bordure fine neutre (`border-border/60`) avec léger survol (`hover:shadow-sm`), icône dans un badge gris neutre (`bg-muted text-muted-foreground`) au lieu d'un badge coloré par statut, libellé en petites majuscules discrètes (`uppercase tracking-wide text-muted-foreground`), montant en semi-gras avec chiffres alignés (`tabular-nums`).
  - L'état actif (carte sélectionnée) se distingue désormais par une bordure/anneau teinté primaire discret (`border-primary/50 ring-1 ring-primary/30 bg-primary/[0.03]`) plutôt que par la couleur de la carte elle-même.
  - Le détail Payé/Reste (carte "Paiement en cours") garde des couleurs vert/rouge (`emerald-600`/`rose-500`) car ce sont des données financières significatives (positif/négatif), pas une simple décoration.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier visuellement le rendu en clair/sombre si le thème sombre est un jour activé (les classes `border-border`/`bg-muted` sont déjà theme-aware via les tokens shadcn/ui existants).

---

## 2026-07-31 — Badge "Payé X%" avec pourcentage calculé pour le statut Payer

**Demande / Contexte**
Suite à l'entrée précédente, le libellé "Paiement en cours" a été jugé trop générique. Demande finale : afficher "Payé" suivi du pourcentage déjà réglé sur la facture (ex: "Payé 50%"), calculé à partir du montant payé et du reste à payer, plutôt qu'un renommage textuel simple ("Partielle"/"Encours" proposés mais non retenus).

**Modifications apportées**
- `components/FactureStatusBadge.tsx` : le libellé par défaut du statut `Payer` passe à `Payé` ; nouvelle prop `percentPaid` qui, si fournie pour ce statut, remplace le libellé par `Payé {percentPaid}%`.
- `app/(main)/facture/page.tsx` : calcul du pourcentage payé par facture (`(totalTTC - resteAPayer) / totalTTC * 100`, arrondi) et transmission via `percentPaid` à `FactureStatusBadge`, uniquement pour les factures au statut `Payer`.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier avec une facture partiellement payée que le badge affiche bien le bon pourcentage (ex: 300 000 payés sur 600 000 TTC → "Payé 50%").
- Le libellé de la carte de statistique en haut de page reste "Paiement en cours" (elle agrège plusieurs factures à des pourcentages différents, un pourcentage unique n'aurait pas de sens) — à voir si un renommage est aussi souhaité là, en cohérence avec le badge du tableau.

---

## 2026-07-31 — Badges de statut à pastille colorée sur le tableau des proformas

**Demande / Contexte**
Demande d'appliquer sur le tableau des proformas (`/facture`) le même style de badge à pastille colorée que celui déjà en place sur les factures fournisseurs, avec des couleurs différenciées par statut : Validée en bleu, Paiement en cours en jaune, Soldée en vert, Envoyée en orange, et des couleurs distinctes pour les statuts restants (Brouillon, Annulée, Archivée).

**Modifications apportées**
- `components/FactureStatusBadge.tsx` (nouveau) : composant dédié aux statuts de proforma (`StatusFacture` : Brouillon, Envoyer, Valider, Payer, Solde, Annuler, Archiver), sur le même principe visuel que `FactureFournisseurStatusBadge` (pastille + fond teinté + texte de la même teinte) mais avec sa propre palette : Brouillon gris, Envoyée orange, Validée bleu, Paiement en cours ambre/jaune, Soldée vert, Annulée rouge, Archivée slate. Pastille statique par défaut (`animate=false`) car ce tableau n'a pas de sélecteur de statut interactif comme celui des factures fournisseurs.
- `app/(main)/facture/page.tsx` : remplacement du `Badge` à variantes (`envoyer`/`valider`/`payer`/`annuler`/`archiver`/`success`/`brouillon`) et de son enchaînement de conditions pour le libellé, par un simple `<FactureStatusBadge status={facture.statut} />` qui gère à la fois la couleur et le libellé.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur les fichiers créés/modifiés.

**À tester / points d'attention**
- Vérifier visuellement que les 7 statuts s'affichent avec des couleurs bien distinctes et lisibles dans le tableau.
- Les variantes `Badge` (`envoyer`, `valider`, etc.) restent définies dans `components/ui/badge.tsx` et potentiellement utilisées ailleurs (ex: `facture/[id]/page.tsx`) — non touchées par ce changement, seul l'usage sur la liste `/facture` a été remplacé.

---

## 2026-07-31 — Cartes de statut des proformas étirées sur toute la largeur

**Demande / Contexte**
Après la première refonte compacte des cartes de statut sur `/facture`, la grille utilisait des paliers de colonnes fixes (`grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8`). Avec 6 cartes visibles par défaut sur un écran large (`xl`, 8 colonnes prévues), les cartes restaient regroupées à gauche et laissaient un vide à droite au lieu de remplir toute la largeur.

**Modifications apportées**
- `app/(main)/facture/page.tsx` : grille remplacée par `grid-cols-[repeat(auto-fit,minmax(140px,1fr))]`. Le nombre de colonnes s'adapte automatiquement à la largeur disponible et au nombre de cartes visibles, et chaque carte s'étire (`1fr`) pour occuper toute la largeur de la ligne, quel que soit le nombre de cartes affichées (via le panneau de visibilité) ou la largeur d'écran.

**Erreurs rencontrées & solutions**
Aucune. `next lint` passe sans erreur sur le fichier modifié.

**À tester / points d'attention**
- Vérifier à différentes largeurs d'écran (mobile, tablette, grand écran) et avec différents nombres de cartes visibles (via le bouton « œil ») que les cartes remplissent bien toute la largeur sans espace vide à droite.

---

## 2026-07-31 — Refonte UI/UX des cartes de statut sur la liste des proformas + libellé « Paiement en cours »

**Demande / Contexte**
Sur `/facture` (liste des proformas émises), les cartes de statistiques par statut (Brouillon, Envoyée, Validée, etc.) prenaient trop de place et passaient sur deux lignes. Demande : les rendre plus petites pour qu'elles tiennent sur une seule ligne sur toute la largeur (ou se répartissent proprement sinon), avec un design plus « dashboard moderne d'administration ». Demande aussi de renommer le statut « En cours de paiement » (trop long) en « Paiement en cours » dans le tableau des factures.

**Modifications apportées**
- `app/(main)/facture/page.tsx` :
  - Grille des cartes passée de `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` (2 lignes pour 6 cartes) à `grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8` (tient sur une seule ligne dès la largeur `lg` pour les 6 cartes visibles par défaut, et jusqu'à `xl` si les 8 sont affichées).
  - Cartes réduites et redessinées façon mini stat-card de dashboard admin : `CardHeader`/`CardTitle` remplacés par un en-tête compact dans `CardContent` (padding réduit `p-3`, icône dans un badge coloré `bg-*/text-*`, bordure supérieure colorée `border-t-4` par statut au lieu d'un simple `border-2` générique), texte réduit (`text-[11px]`/`text-sm`), et le détail Payé/Reste (pour la carte « Paiement en cours ») compacté sur une seule ligne avec icônes `✓`/`↳` au lieu de deux lignes avec libellés « Payé:  »/« Reste: ».
  - Carte et statut « En cours de paiement » renommés en « Paiement en cours » (label de la carte, entrée `visibleCardLabels` par défaut, et libellé affiché dans le badge de statut du tableau) pour rester cohérents entre la carte et le tableau.

**Erreurs rencontrées & solutions**
Avertissement ESLint temporaire (`CardHeader`/`CardTitle` importés mais plus utilisés après la refonte des cartes) → imports nettoyés. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier visuellement sur différentes largeurs d'écran que les cartes restent lisibles une fois réduites (surtout sur mobile en `grid-cols-2`).
- Si de nouvelles cartes de statut sont ajoutées plus tard, penser à leur donner un triplet `bg`/`text`/`border` cohérent avec les autres (palette actuelle : bleu, gris, orange, violet, vert, émeraude, rouge, slate).

---

## 2026-07-31 — Filtres de la liste des factures fournisseurs : panneau repliable + période consolidée

**Demande / Contexte**
La section « Filtres » de `/fournisseur/factures` était toujours visible, prenait de la place, et contenait deux contrôles redondants (un menu « Année » et un calendrier de plage de dates, désactivé de façon peu claire dès qu'une année était sélectionnée) ainsi qu'un bouton « Rechercher » qui ne servait à rien. Demande : la rendre repliable, enlever les champs inutiles et proposer un vrai sélecteur de période.

**Modifications apportées**
- `app/(main)/fournisseur/factures/page.tsx` :
  - Panneau de filtres masqué par défaut, ouvert/fermé via un bouton « Filtres » (icône + chevron animé) affichant un badge du nombre de filtres actifs.
  - Remplacement des filtres `year` + `dateRange` séparés par un unique sélecteur `period` (`current` / `previous` / `all` / `custom`) ; le calendrier de plage ne s'affiche que si `custom` est choisi.
  - Suppression du bouton « Rechercher » (la liste se recharge déjà automatiquement à chaque changement de filtre via le `useEffect` existant sur `fetchFactures`).
  - Ajout de « chips » de filtres actifs (fournisseur, statut, période) affichées en permanence sous le bouton, chacune retirable individuellement, plus un bouton « Tout effacer ».
- `app/api/factures-fournisseurs/route.ts` : le paramètre `year=ALL` désactive désormais complètement le filtre de date (nécessaire pour l'option « Toutes les périodes », qui n'existait pas avant — la route retombait toujours sur l'année en cours par défaut en l'absence de `year`/`startDate`/`endDate`).

**Erreurs rencontrées & solutions**
Avertissements ESLint temporaires (`CardHeader`/`CardTitle` importés mais plus utilisés après suppression du titre « Filtres » statique) → imports nettoyés. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier que le choix « Toutes les périodes » renvoie bien des factures de toutes les années (avant ce correctif, l'API imposait toujours l'année en cours par défaut).
- Vérifier que retirer une chip individuelle remet bien le filtre correspondant à sa valeur par défaut (période → « Cette année »).

---

## 2026-07-31 — Statuts en pastille colorée + verrouillage étendu aux factures Annulées

**Demande / Contexte**
Sur les tableaux de factures fournisseurs, il fallait : griser/verrouiller aussi les factures au statut Annulée (comme Payée), retravailler visuellement le sélecteur de statut, harmoniser les couleurs avec une pastille clignotante par statut (vert=Payée, jaune=En attente, rouge=Annulée), et uniformiser la taille des boutons d'action.

**Modifications apportées**
- `components/FactureFournisseurStatusBadge.tsx` (nouveau) : composant `FactureFournisseurStatusBadge` (pastille pleine + point coloré, `animate-ping` optionnel) et `StatusDot`, réutilisés partout où un statut de facture fournisseur est affiché.
- `components/AttachmentPreviewButton.tsx` : bouton d'aperçu passé en icône seule (`variant="outline" size="icon"`) avec `Tooltip`, pour matcher la taille du bouton d'édition ; état « aucun fichier » aussi restylé en icône avec tooltip au lieu d'un badge texte.
- `components/FactureFournisseurModal.tsx` + `app/api/factures-fournisseurs/[id]/route.ts` : la règle de verrouillage (déjà en place pour « Payée ») s'applique désormais aussi au statut « Annulée » — seule l'ajout d'une pièce jointe manquante reste possible ; message du bandeau d'avertissement adapté dynamiquement (« payée » vs « annulée »).
- `app/(main)/fournisseur/factures/page.tsx` et `app/(main)/fournisseur/[id]/page.tsx` : le sélecteur de statut n'est affiché (cliquable) que pour les factures « En attente » ; pour Payée/Annulée, affichage d'un badge non interactif. Les options du menu déroulant de statut affichent désormais le point coloré correspondant. Bouton d'édition uniformisé en `variant="outline" size="icon"` avec tooltip (« Modifier »/« Voir » selon le verrouillage).

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur tous les fichiers modifiés.

**À tester / points d'attention**
- Vérifier visuellement que le point clignotant n'apparaît que pour le statut « En attente » (modifiable) et reste fixe pour Payée/Annulée (verrouillé), conformément au choix de design fait.
- Confirmer avec l'utilisateur si le verrouillage d'une facture Annulée doit aussi bloquer l'ajout d'une pièce jointe (actuellement autorisé, comme pour Payée) ou non.

---

## 2026-07-31 — Édition des factures fournisseurs (verrouillée si Payée) + aperçu de pièce jointe en modale

**Demande / Contexte**
Il n'existait aucun moyen de modifier une facture fournisseur après création (ni même d'ajouter la pièce jointe si elle avait été oubliée à la création). Demande : permettre l'édition complète tant que la facture n'est pas « Payée » (auquel cas elle doit être verrouillée, seul l'ajout d'une pièce jointe manquante restant possible), et améliorer l'affichage/consultation du fichier joint.

**Modifications apportées**
- `lib/uploadFactureFournisseur.ts` (nouveau) : helper `saveFactureFournisseurPieceJointe` partagé entre la création et l'édition (déduplique la logique d'écriture disque déjà présente dans la route POST).
- `app/api/factures-fournisseurs/[id]/route.ts` : réécriture du `PATCH` pour accepter soit un corps JSON `{ status }` (changement rapide de statut, utilisé par les sélecteurs inline), soit un `FormData` complet (référence, montant, date, fournisseur, statut, pièce jointe). Règle métier : si la facture existante est verrouillée, toute modification est refusée (`403`) sauf l'ajout d'une pièce jointe absente.
- `components/FactureFournisseurModal.tsx` : ajout du mode édition (`initialData`) — préremplissage du formulaire, champs désactivés/affichés en lecture seule et bandeau d'avertissement quand la facture est verrouillée, appel `PATCH` au lieu de `POST` en édition.
- `components/AttachmentPreviewButton.tsx` (nouveau) : bouton « Voir » ouvrant une modale avec aperçu direct (image affichée, PDF en `iframe`, message générique sinon) + lien de téléchargement/ouverture en nouvel onglet ; badge dédié si aucune pièce jointe.
- `app/(main)/fournisseur/factures/page.tsx` et `app/(main)/fournisseur/[id]/page.tsx` : ajout d'un bouton « Modifier » (crayon) par ligne ouvrant la modale d'édition, et remplacement du lien « Voir PJ » par `AttachmentPreviewButton`.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur tous les fichiers créés/modifiés.

**À tester / points d'attention**
- Sur `/fournisseur/[id]`, la modale d'édition ne reçoit que le fournisseur courant (pas la liste complète) : changer le fournisseur d'une facture n'est donc pas proposé depuis cette page — seulement depuis `/fournisseur/factures`. À signaler si un besoin de réassignation depuis la fiche fournisseur apparaît.
- Vérifier qu'une tentative de modification d'une facture verrouillée renvoie bien un message clair (409/403) plutôt qu'une erreur générique.

---

## 2026-07-31 — Ajout de facture fournisseur en dialogue (au lieu d'une page dédiée)

**Demande / Contexte**
Le formulaire d'ajout de facture fournisseur était une page séparée (`/fournisseur/factures/new`). Demande : l'ouvrir en dialogue directement depuis la liste des factures, sans changer la logique ni l'API d'ajout, et recharger le tableau après création.

**Modifications apportées**
- `components/FactureFournisseurModal.tsx` (nouveau à l'origine, puis étendu en mode édition dans une entrée suivante) : reprend exactement le même formulaire et le même appel `POST /api/factures-fournisseurs` (FormData) que l'ancienne page, dans un `Dialog`.
- `app/(main)/fournisseur/factures/page.tsx` : bouton « Ajouter une facture » ouvrant le dialogue ; `onSuccess={fetchFactures}` recharge le tableau après création (la dernière facture apparaît immédiatement, triée par date décroissante comme le fait déjà l'API).
- Suppression de `app/(main)/fournisseur/factures/new/page.tsx` et de son entrée « Ajouter Facture » dans `components/app-sidebar.tsx` (devenue obsolète).

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Aucun particulier — fonctionnalité vérifiée par lecture de code, logique/API inchangées par rapport à l'ancienne page.

---

## 2026-07-31 — Messages d'erreur explicites à la création d'une facture fournisseur

**Demande / Contexte**
Depuis un bon moment, l'enregistrement d'une facture fournisseur échouait « en ligne » avec le message générique « Erreur interne du serveur », sans que l'utilisateur (ni le développeur) puisse en identifier la cause réelle.

**Cause réelle**
`FactureFournisseur.reference` est `@unique` dans `prisma/schema.prisma`. Toute tentative de création avec une référence déjà utilisée en base (double soumission du formulaire, référence ressaisie) fait échouer `prisma.factureFournisseur.create` avec une erreur de contrainte unique (`P2002`), mais le `catch` générique de la route renvoyait toujours le même message flou, quelle que soit la cause réelle (référence dupliquée, fournisseur introuvable, montant/date invalides...).

**Modifications apportées**
- `app/api/factures-fournisseurs/route.ts` :
  - Vérification explicite de l'unicité de la référence avant insertion (`prisma.factureFournisseur.findUnique`) → réponse `409` avec message clair si la référence existe déjà.
  - Validation du `montant` (`parseFloat` + `Number.isNaN`) et de la `date` (`Number.isNaN(dateValue.getTime())`) avant insertion → réponse `400` explicite plutôt qu'une erreur Prisma silencieuse.
  - Dans le `catch`, distinction des erreurs Prisma connues via `Prisma.PrismaClientKnownRequestError` : `P2002` (référence dupliquée) et `P2003` (fournisseur introuvable) renvoient désormais un message dédié ; seules les erreurs vraiment inattendues gardent le message générique 500.

**Erreurs rencontrées & solutions**
Aucune erreur de code. `tsc --noEmit` et `next lint` passent sans erreur sur le fichier modifié.

**À tester / points d'attention**
- Reproduire volontairement une référence dupliquée depuis le formulaire (`app/(main)/fournisseur/factures/new/page.tsx`) et vérifier que le toast affiche désormais le message précis (409) au lieu de « Erreur interne du serveur ».
- Point non résolu par ce correctif : la route (comme les autres routes d'upload du projet — `cash-journal/upload`, `factures/upload`, etc.) écrit les pièces jointes directement sur le disque via `fs.writeFile` dans `public/Upload/...`. Si l'hébergement de production utilise un système de fichiers en lecture seule ou éphémère (ex: plateforme serverless), l'upload de fichier échouera toujours avec une 500 même sans référence dupliquée — à vérifier selon la plateforme de déploiement réelle, et migrer vers un stockage externe (S3, Vercel Blob, etc.) si c'est le cas.

---
<!-- 
## 2026-07-31 — Refonte visuelle du Dashboard (centrage des caisses + design admin)

**Demande / Contexte**
Sur la nouvelle page `/dashboard`, les cartes de solde par caisse s'affichaient collées à gauche (grille avec colonnes vides quand il y a peu de caisses). Demande de les centrer et de retravailler le design général pour qu'il ressemble davantage à un tableau de bord d'administration.

**Modifications apportées**
- `app/(main)/dashboard/page.tsx` :
  - Les cartes « Solde par caisse » passent d'une grille (`grid`) à `flex flex-wrap justify-center`, ce qui les centre quel que soit leur nombre.
  - Contenu regroupé en sections `<section>` avec icône + titre (« Solde par caisse », « Vue d'ensemble »), séparées du header par une bordure.
  - En-tête simplifié (titre + sous-titre) avec un badge « Données en temps réel » (pastille verte animée) à la place du texte brut précédent.
  - `StatCard` enrichi d'un accent de couleur en bordure supérieure (`border-t-*`) assorti à la couleur de son icône, plus un effet de survol (`hover:shadow-md`), pour distinguer visuellement les 3 indicateurs clés.
  - Cartes de caisse avec effet de survol (légère élévation) et icône dans un badge arrondi.

**Erreurs rencontrées & solutions**
Un avertissement ESLint temporaire (`TrendingUp` importé mais plus utilisé après la refonte du header) → import supprimé. `tsc --noEmit` et `next lint` passent sans erreur.

**À tester / points d'attention**
- Vérifier visuellement le rendu avec un nombre variable de caisses visibles (1, 2, 5+) pour confirmer que le centrage reste cohérent à toutes les largeurs d'écran.

--- -->

## 2026-07-31 — Création de la page Dashboard (KPI dirigeante)

**Demande / Contexte**
Le menu « Tableau de bors » avait été ajouté dans `components/app-sidebar.tsx` (array `dashboard`) mais pointait vers une page vide. Objectif : construire un vrai tableau de bord temps réel pour la dirigeante avec les chiffres clés de l'activité : commandes totales, encaissements (avec reste à encaisser, ventilé par année de facture), et solde de caisse, avec des graphes de comparaison.

**Modifications apportées**
- `app/api/dashboard/route.ts` (nouveau) : agrège les factures aux statuts « commandés » (`Valider`, `Payer`, `Solde`) groupées par année de `dateCreation` — total commandé (`totalTTC`), total encaissé (`totalTTC - resteAPayer`), reste à encaisser, et nombre de clients distincts ayant encore un impayé par année. Calcule aussi le solde total des caisses visibles (`CashRegister.view = true`) et l'évolution mensuelle Recettes/Dépenses de l'année en cours (même logique que `app/api/statistiques/route.ts`).
- `app/(main)/dashboard/page.tsx` (nouveau) : page cliente (`fetch` + `useState`/`useEffect`, même pattern que `statistiques/page.tsx`) avec 3 cartes KPI (Commande Totale, Encaissement Total + reste à encaisser, Solde Caisse Total) et 3 graphiques `recharts` : Commandé/Encaissé/Reste par année, Clients avec impayé par année, Évolution mensuelle de la caisse.
- `components/app-sidebar.tsx` : le lien Dashboard n'est affiché que pour `role === "org:admin"`, en haut de la sidebar (avant la section Proforma).

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `next lint` passent sans erreur sur les fichiers créés/modifiés.

**À tester / points d'attention**
- Vérifier que les montants affichés sur `/dashboard` sont cohérents avec ceux de `/statistiques` et `/journal-caisse` (mêmes sources de données).
- Se connecter avec un rôle non-admin pour confirmer que le lien Dashboard n'apparaît pas dans la sidebar.
- Il n'existe pas de statut « en cours de paiement » distinct dans `StatusFacture` : une facture partiellement payée reste au statut `Payer` avec `resteAPayer > 0`, ce qui est déjà couvert par le regroupement actuel.

---

## 2026-07-20 — Correction définitive du mapping des champs camptrack (bug réel identifié)

**Demande / Contexte**
En conditions réelles (une vraie campagne liée à une proforma), la carte « Campagne(s) liée(s) » affichait un nom et un numéro vides, une date invalide (« Invalid Date »), et la console listait un warning React « Each child in a list should have a unique key prop » sur `FactureDetailPage`.

**Cause réelle**
Vérification faite directement dans le code source de l'app camptrack (`c:\Users\HP\Desktop\Dev\camptrack-reseaupub\app\api\integration\campagnes\route.ts`, disponible en local) : sa route `/api/integration/campagnes` interroge la table `Campagne` avec les vrais noms de colonnes (`id_campagne`, `nom_campagne`, etc.) **mais remappe déjà la réponse JSON en camelCase** (`{ id, nom, numero, statut, dateDebut, dateFin }`) avant de la renvoyer. Les entrées précédentes du journal (2026-07-19 et plus tôt le 2026-07-20) avaient supposé à tort que camptrack renvoyait les noms de colonnes bruts, et `lib/camptrackClient.ts` + la route interne remappaient donc `c.id_campagne`, `c.nom_campagne`, etc. — des champs qui n'existent pas dans la réponse réelle, donc toujours `undefined`. Ce bug n'avait jamais été détecté car le seul test précédent portait sur une liste vide (aucune campagne liée), qui masque un mauvais nom de champ.

**Modifications apportées**
- `lib/camptrackClient.ts` : le type `CamptrackCampagne` reflète maintenant la vraie forme de la réponse camptrack (`id`, `nom`, `numero`, `statut`, `dateDebut`, `dateFin`, en camelCase).
- `app/api/factures/[id]/campagnes/route.ts` : suppression du remapping devenu inutile (et faux) — la route renvoie désormais directement le résultat de `getCampagnesForProforma` (`return NextResponse.json(campagnes)`), sans transformation, puisque camptrack fournit déjà le format attendu par le frontend.
- `app/(main)/facture/[id]/page.tsx` : aucun changement nécessaire, le type `Campagne` utilisait déjà ce format camelCase.

**Erreurs rencontrées & solutions**
Le warning « missing key prop » était un symptôme du même bug : `c.id` étant toujours `undefined` (mauvais nom de champ), toutes les clés de la liste `campagnes.map(...)` étaient identiques/`undefined`. Résolu par la correction du mapping ci-dessus (plus besoin de changement sur le `key={c.id}` lui-même). `tsc --noEmit` et `eslint` passent sans erreur.

**À tester / points d'attention**
- Recharger la fiche proforma ayant une vraie campagne liée côté camptrack et vérifier que le nom, le numéro et les dates s'affichent correctement, et que le warning React a disparu.
- Retenir la leçon pour la suite : toujours valider un contrat d'API d'intégration avec un jeu de données non vide des deux côtés avant de le considérer comme testé.

---

## 2026-07-20 — Normalisation des champs camptrack au niveau de la route interne

**Demande / Contexte**
Plutôt que d'exposer les noms de champs bruts de camptrack (`id_campagne`, `nom_campagne`, `numero_campagne`, `status`, `date_debut`, `date_fin`) jusqu'au frontend, la conversion doit se faire dans la route interne `app/api/factures/[id]/campagnes/route.ts`, qui renvoie des champs propres en camelCase au frontend.

**Modifications apportées**
- `app/api/factures/[id]/campagnes/route.ts` : la réponse mappe désormais chaque campagne camptrack vers `{ id, nom, numero, statut, dateDebut, dateFin }` avant de la renvoyer.
- `app/(main)/facture/[id]/page.tsx` : le type `Campagne` et l'affichage dans la carte « Campagne(s) liée(s) » repassent sur les noms de champs camelCase (`id`, `nom`, `numero`, `statut`, `dateDebut`, `dateFin`), cohérents avec la nouvelle réponse de la route interne.
- `lib/camptrackClient.ts` reste inchangé (garde les noms de champs bruts `id_campagne`/`nom_campagne`/etc., qui reflètent fidèlement le contrat réel de l'API camptrack) — la conversion se fait uniquement à la frontière entre la route interne et le frontend.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `eslint` passent sans erreur.

**À tester / points d'attention**
- Toujours pas re-testé avec camptrack réellement démarré (arrêté au moment de ce changement) — à revérifier dès que possible avec une vraie campagne liée.

---

## 2026-07-20 — Correction des champs camptrack + affichage du numéro de campagne

**Demande / Contexte**
Les noms de champs réels renvoyés par l'API camptrack (`id_campagne`, `nom_campagne`, `numero_campagne`, `status`, `date_debut`, `date_fin`) sont différents de ceux supposés initialement (`id`, `nom`, `statut`, `dateDebut`, `dateFin`). Il fallait corriger le typage en conséquence et ajouter l'affichage du numéro de campagne sur la fiche proforma.

**Modifications apportées**
- `lib/camptrackClient.ts` : le type `CamptrackCampagne` utilise désormais les vrais noms de champs (`id_campagne`, `nom_campagne`, `numero_campagne`, `status`, `date_debut`, `date_fin`).
- `app/(main)/facture/[id]/page.tsx` : le type `Campagne` est aligné sur les mêmes champs. La carte « Campagne(s) liée(s) » affiche maintenant le numéro de campagne (`numero_campagne`) dans un badge à côté du nom, en plus des dates de début/fin.

**Erreurs rencontrées & solutions**
Aucune erreur de code, juste un décalage de nommage entre l'hypothèse initiale et le vrai contrat d'API — corrigé après clarification de l'utilisateur. `tsc --noEmit` et `eslint` passent sans erreur.

**À tester / points d'attention**
- Round-trip non re-testé avec camptrack (serveur local arrêté au moment de ce changement) — à revérifier visuellement dès que camptrack est relancé en local ou en prod, avec une vraie campagne liée à une proforma.

---

## 2026-07-19 — Affichage des campagnes liées sur la fiche proforma

**Demande / Contexte**
Sur la page de détail d'une proforma, afficher le nom ainsi que les dates de début/fin de la ou des campagne(s) camptrack liées à cette proforma (utilise la route `/api/factures/[id]/campagnes` codée juste avant).

**Modifications apportées**
- `app/(main)/facture/[id]/page.tsx` :
  - Nouveau type `Campagne` (`id`, `nom`, `statut`, `dateDebut`, `dateFin`).
  - Nouveau state `campagnes`, alimenté en parallèle des autres fetchs dans `fetchFacture` via `GET /api/factures/${id}/campagnes`.
  - Nouvelle carte « Campagne(s) liée(s) » dans la colonne de droite (entre la carte Client et le Récapitulatif Financier) : liste le nom de chaque campagne + `dateDebut → dateFin` formatées en `fr-FR`. Affiche un message « Aucune campagne liée pour le moment. » si la liste est vide.

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` et `eslint` passent sans erreur.

**À tester / points d'attention**
- Non vérifié visuellement dans le navigateur (la page est protégée par Clerk, pas de session dispo depuis cet environnement) — à vérifier manuellement que la carte s'affiche bien et que les dates sont lisibles, une fois une vraie campagne liée à une proforma côté camptrack.
- Comme `getCampagnesForProforma` ne lève jamais d'exception (retourne toujours `[]` en cas de souci), la carte affichera simplement « Aucune campagne liée » si camptrack est injoignable — pas d'erreur visible pour l'utilisateur, mais pas d'indication non plus qu'il y a un problème de configuration. À surveiller si besoin de diagnostiquer plus tard.

---

## 2026-07-19 — Appel sortant proforma → camptrack (récupération des campagnes liées)

**Demande / Contexte**
Suite à l'intégration entrante (camptrack → proforma), camptrack a mis en place le sens inverse : une route `GET /api/integration/campagnes?id_proforma=xxx` chez camptrack qui retourne les campagnes liées à une proforma donnée, protégée par une clé (`CAMPTRACK_INTEGRATION_API_KEY`, même pattern que `lib/integrationAuth.ts` côté proforma). Il fallait coder, côté proforma, l'appel sortant vers cette route.

**Modifications apportées**
- `.env` : ajout de `CAMPTRACK_INTEGRATION_API_KEY` (fournie par camptrack, à garder identique des deux côtés) et `CAMPTRACK_API_URL=http://localhost:3001` (URL locale de camptrack ; à changer pour l'URL HTTPS de prod le moment venu).
- `lib/camptrackClient.ts` (nouveau) : `getCampagnesForProforma(proformaId)` — appelle `GET ${CAMPTRACK_API_URL}/api/integration/campagnes?id_proforma=...` avec le header `Authorization: Bearer ${CAMPTRACK_INTEGRATION_API_KEY}`. Ne lève jamais d'exception : retourne un tableau vide et logue l'erreur si camptrack est injoignable, mal configuré ou répond en erreur (pour ne jamais faire planter une page/API de cette app à cause d'un souci côté camptrack).
- `app/api/factures/[id]/campagnes/route.ts` (nouveau) : `GET` — vérifie que la facture existe puis délègue à `getCampagnesForProforma`. Protégé par Clerk comme le reste de `/api/factures/*` (route destinée à être appelée par le frontend authentifié, pas par camptrack).

**Erreurs rencontrées & solutions**
- Premier test avec un script `tsx` placé dans `/tmp` (hors du repo) → `Cannot find module '../lib/camptrackClient'` car le chemin relatif ne pointait plus vers le bon dossier. Solution : placer le script de test temporaire dans `scripts/` (à l'intérieur du repo) le temps du test, puis le supprimer.
- Aucune erreur de code sinon. `tsc --noEmit` et `eslint` passent sans erreur.

**À tester / points d'attention**
- Testé en conditions réelles avec camptrack démarré en local sur le port 3001 : sans clé → 401 ; avec la clé → 200 `[]` (liste vide, cohérent car aucune campagne n'est encore liée à la proforma de test utilisée). Le round-trip complet (lecture des env vars + appel HTTP + parsing JSON) fonctionne.
- `app/api/factures/[id]/campagnes/route.ts` n'est pas encore branché dans l'UI (page facture) — à faire quand on voudra afficher les campagnes liées sur la fiche proforma.
- Penser à mettre à jour `CAMPTRACK_API_URL` avec la vraie URL HTTPS de camptrack lors du déploiement en production (actuellement `http://localhost:3001`, valable seulement en local).

---

## 2026-07-19 — API d'intégration serveur-à-serveur avec l'app « Campagnes »

**Demande / Contexte**
Le projet a une app sœur pour la gestion des campagnes publicitaires. Objectif : que cette app campagnes puisse (1) lister/consulter les proformas validées de cette app-ci pour les associer à une campagne, et (2) rechercher/créer un client en réutilisant la même base client plutôt que d'en dupliquer une. Les deux apps sont sur le même VPS avec chacune une URL HTTPS ; à terme elles pourraient être sur des serveurs séparés — la solution devait fonctionner dans les deux cas.

**Modifications apportées**
- `lib/integrationAuth.ts` (nouveau) : helper `verifyIntegrationKey(request)` qui vérifie le header `Authorization: Bearer <clé>` contre `process.env.INTEGRATION_API_KEY`, avec comparaison à temps constant (`crypto.timingSafeEqual`) pour éviter les attaques par timing. Retourne une `NextResponse` 401/500 ou `null` si OK.
- `middleware.ts` : les routes `/api/integration/*` sont ajoutées à `isPublicRoute` (exemptées de `auth.protect()` de Clerk, qui est pensé pour des sessions utilisateur navigateur, pas pour des appels serveur-à-serveur). La sécurité de ces routes est assurée par `verifyIntegrationKey` appelé au début de chaque handler.
- `app/api/integration/proformas/route.ts` (nouveau) : `GET` — liste les proformas, filtrées par `?statut=` (défaut `Valider`), avec client, gestionnaires et produits (désignation, quantité, prix, durée).
- `app/api/integration/proformas/[id]/route.ts` (nouveau) : `GET` — détail d'une proforma précise par id (404 si absente).
- `app/api/integration/clients/route.ts` (nouveau) : `GET ?search=` — recherche de clients existants (nom ou email, insensible à la casse).
- `app/api/integration/clients/find-or-create/route.ts` (nouveau) : `POST` — upsert d'un client sur le champ unique `nom` (schéma Prisma `Client.nom @unique`). Retourne toujours l'`id` canonique du client, à stocker côté app campagnes.
- `.env` : ajout de `INTEGRATION_API_KEY` (générée avec `openssl rand -hex 32`), à dupliquer à l'identique dans le `.env` de l'app campagnes. Jamais commitée (`.env*` est dans `.gitignore`).

**Erreurs rencontrées & solutions**
- Aucune erreur de code. `tsc --noEmit` et `eslint` passent sans erreur sur tous les nouveaux fichiers.
- ⚠️ Point d'attention découvert en testant en local : le `.env` local a `DATABASE_URL` pointé sur la base **PROD** (la section DEV DATABASE est commentée). Le test de l'endpoint `find-or-create` a donc créé un vrai client de test (« TEST INTEGRATION CLIENT ») dans la base de production. Il a été supprimé immédiatement après vérification via un script Prisma ponctuel. **Il faudrait décommenter/configurer une vraie base DEV pour les tests locaux futurs**, afin d'éviter d'écrire accidentellement dans la prod.

**À tester / points d'attention**
- Tests manuels effectués en local avec `curl` : sans clé → 401 ; mauvaise clé → 401 ; bonne clé → 200 avec les données attendues sur les 4 endpoints (`proformas`, `proformas/:id` non testé explicitement mais suit le même pattern, `clients?search=`, `clients/find-or-create`).
- Reste à faire côté app campagnes : appeler ces endpoints avec la même `INTEGRATION_API_KEY` en header `Authorization: Bearer`, stocker `proformaId`/`numero` + `clientId` comme références (pas de duplication des données financières).
- Si les deux apps finissent sur des serveurs séparés : rien à changer dans le code, seulement possibilité d'ajouter en plus une restriction par IP publique au niveau Nginx en couche supplémentaire (optionnel).
- Réfléchir à une politique de rotation de `INTEGRATION_API_KEY` si elle venait à fuiter.

---

## 2026-07-17 — Masquage des caisses non visibles dans le formulaire de paiement

**Demande / Contexte**
Dans la page de détail d'une facture (`app/(main)/facture/[id]/page.tsx`), le formulaire d'ajout d'un paiement/dépense affiche la liste des caisses d'enregistrement. Il fallait masquer les caisses dont le champ `view` (modèle `CashRegister` dans `prisma/schema.prisma`, `view Boolean @default(true)`) est à `false`.

**Modifications apportées**
- `app/(main)/facture/[id]/page.tsx` :
  - Le type du state `cashRegisters` inclut désormais `view?: boolean`.
  - À la récupération des caisses (`fetchFacture`), la sélection par défaut (`selectedCashRegisterId`) choisit la première caisse **visible** (`view !== false`) plutôt que la première de la liste brute.
  - Le `<Select>` de « Caisse de destination » dans le dialogue de paiement filtre désormais `cashRegisters` sur `r.view !== false` avant de générer les options.

**Erreurs rencontrées & solutions**
Aucune. L'API `/api/cash-journal` (utilisée aussi par le journal de caisse pour la gestion des caisses) n'a pas été modifiée — le filtrage est fait côté client, uniquement pour ce formulaire de paiement, afin de ne pas casser l'affichage des caisses masquées ailleurs (ex: page d'administration des caisses).

**À tester / points d'attention**
- Créer/marquer une caisse avec `view = false` en base et vérifier qu'elle n'apparaît plus dans le sélecteur de caisse du formulaire de paiement, mais reste utilisable ailleurs si nécessaire.
- Le filtrage est uniquement côté UI : l'API `/api/factures/[id]/paiements` accepte toujours un `cashRegisterId` de caisse masquée si on le forge manuellement (non bloqué côté serveur).

---

## 2026-07-16 — Ajout du nom du client dans l'objet de l'email de validation

**Demande / Contexte**
L'objet de l'email de notification de validation devait aussi contenir le nom du client, en plus du numéro de proforma et de l'objet de la facture.

**Modifications apportées**
- `lib/email/proformaValidation.ts` : l'objet de l'email passe de `Proforma {numero} validée - {objet}` à `{client.nom} - Commande validée - Proforma {numero} - {objet}`.
- (Modification utilisateur constatée sur le même fichier) : la liste `NOTIFICATION_RECIPIENTS` a été réduite temporairement à `informatique@reseaupub.com` et `reseaupub01@gmail.com` (les autres adresses sont commentées, pas supprimées).

**Erreurs rencontrées & solutions**
Aucune. `tsc --noEmit` passe sans erreur.

**À tester / points d'attention**
- Vérifier l'affichage de l'objet dans un client mail réel avec un nom de client contenant des caractères spéciaux.

---

## 2026-07-16 — Notification email interne à la validation d'une proforma

**Demande / Contexte**
Lorsqu'une proforma passe au statut « Validée », l'équipe (plusieurs personnes en copie) doit recevoir un email récapitulatif : numéro de la proforma (PRO...), informations du client (nom, email, téléphone, adresse), produits proposés avec quantités (sans les prix), dans un format soigné et lisible.

**Modifications apportées**
- `lib/email/proformaValidation.ts` (nouveau) : construit et envoie l'email de notification interne via `nodemailer` (même config SMTP que l'envoi de facture au client : `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`). Contenu : numéro de proforma, objet, date de validation, infos client, gestionnaire assigné, tableau des produits (désignation + quantité + durée, **sans prix**). Destinataires en copie (CC) : `info@reseaupub.com`, `finance@reseaupub.com`, `karamatouagbetou@reseaupub.com`, `commercial@reseaupub.com`, `partenariat@reseaupub.com`, `informatique@reseaupub.com`, `reseaupub01@gmail.com`.
- `app/api/factures/[id]/route.ts` : dans `updateFacture`, on capture le statut de la facture *avant* modification (`previousStatut`). Après la transaction Prisma, si le statut demandé est `Valider`, que le statut précédent n'était **pas** déjà `Valider`, et que le statut final est bien `Valider` (transition réelle), on déclenche l'envoi de la notification. L'envoi est fait en tâche de fond (`.catch` local) pour ne jamais faire échouer la mise à jour de la facture si l'email échoue.

**Erreurs rencontrées & solutions**
Aucune erreur bloquante. `tsc --noEmit` et `eslint` passent sans erreur sur les fichiers modifiés.

**À tester / points d'attention**
- Déclencher un vrai changement de statut vers « Valider » depuis l'interface (`app/(main)/facture/[id]/page.tsx`) et vérifier que l'email arrive correctement formaté et avec les bons destinataires en copie (dépend des variables d'environnement SMTP réelles, non testables depuis cet environnement).
- Le modèle `Client` en base n'a qu'un champ `nom` (pas de prénom/entreprise séparés) — l'email utilise `client.nom` tel quel.
- Si la liste des destinataires en copie doit changer, modifier `NOTIFICATION_RECIPIENTS` dans `lib/email/proformaValidation.ts`.
