# Plan : décaissements (budget et hors budget : demande → comptable → paiement → preuve)

Aujourd'hui, le comptable saisit lui-même chaque dépense sur une ligne de budget et l'argent sort tout
de suite de la caisse. Le but : la personne qui a besoin de l'argent le **demande** sur sa ligne, le
comptable **oriente** (moyen de paiement, caisse, qui paie), la personne autorisée sur la caisse
**paie** en un clic, et la **preuve** suit, avec relances. Le comptable a une vue centrale de tout.

Ajout du 29/12/2026 : on peut aussi demander un décaissement **hors budget** (sans ligne de budget),
validé par le comptable ou un administrateur avant d'être payé.

Camptrack (paiement des prestataires) et les factures
prestataires gardent leur fonctionnement actuel (voir « Plus tard »).

## Décisions (prises avec l'utilisateur, 29/12/2026)

- **Qui demande un décaissement sur une ligne** : un membre du département de la ligne, ou la personne
  qui a fait la demande de budget. Le **responsable du département** est prévenu.
- **Moyen de paiement des lignes** : retiré du formulaire de budget. Il est choisi au décaissement.
- **Bouton « Dépenser » du comptable** : gardé comme raccourci (urgences). Il respecte les montants
  réservés et reste tracé.
- **Tout décaissement passe par le comptable**, même sous 50 000 FCFA.
- **Retour du reliquat** : oui. **Blocage après 72 h sans preuve** : abandonné le 30/12/2026, remplacé
  par un avertissement (voir l'ajout du 30/12/2026).
- **Demande faite par le comptable** : il peut l'orienter lui-même ; la direction le peut aussi.
- **Le comptable peut toujours payer**, sur n'importe quelle caisse.
- **Décaissement hors budget** (ajout du 29/12/2026) : possible sur la plateforme, mais **validé** avant
  d'être orienté et payé, par le **comptable ou un administrateur** (l'un ou l'autre suffit : l'admin
  est parfois lent). L'admin est **toujours prévenu** des validations faites par le comptable.
  - **Qui demande** : tout membre d'un département, pour un de ses départements.
  - **« Administrateur »** : les comptes qui valident au niveau direction et ceux qui gèrent les comptes.
  - **Demande hors budget du comptable** : il ne la valide pas lui-même ; un administrateur le fait.
- **Qui valide et qui reçoit les e-mails** : à rendre réglable dans les paramètres, à la **mise à jour
  suivante** (pas dans ce plan).

## Ajout du 30/12/2026 : campagne, prestataire, plus de blocage

Décisions prises avec l'utilisateur. Règle d'or : **simple pour les utilisateurs**.

- **Plus aucun blocage.** Une personne qui a des preuves (ou des factures de prestataire) en retard
  peut toujours demander. À la place, un **avertissement ⚠** bien visible : « sans preuve, ce montant
  pourra être retenu sur votre rémunération de fin de mois ». Le comptable voit aussi ⚠ à côté du
  demandeur. (Remplace « blocage après 72 h » et le motif de déblocage.)
- **Délais** : preuve ordinaire, rappel à 24 h puis retard à 72 h ouvrées ; **facture d'un
  prestataire**, relance tous les **3 jours ouvrés** tant qu'elle manque.
- **Campagne qui a un budget** : pas de hors budget. La fenêtre le dit et propose « Ouvrir le budget »
  (dépassement ou nouvelle ligne).
- **Campagne sans budget** : décaissement « pour une campagne » (on choisit la proforma) ; la dépense
  compte dans la marge. Validé comme un hors budget (comptable ou administrateur). Département
  facultatif. Toute personne qui a accès aux décaissements peut demander.
- **Budget lié à plusieurs proformas** : on choisit la proforma à la demande (une seule : d'office).

### Payer un prestataire

Une seule fenêtre : « C'est pour quoi ? » (ligne de budget, campagne, hors budget) puis « On paie
qui ? » (une personne, ou un prestataire). Pour un prestataire, l'application propose d'elle-même :

| Le prestataire a… | Le décaissement | La preuve attendue |
|---|---|---|
| un **bon de commande** ouvert | avance ou solde du bon (contrôles du bon inchangés) | avance : reçu ; solde : déjà faite (facture du bon) |
| une **facture en attente** | règle cette facture | déjà faite (la facture) |
| ni bon ni facture | se fait sur le **devis joint** (ou sa proforma) | **la facture du prestataire** |

- Un **fournisseur** (type « Fournisseur ») passe toujours par un bon de commande, comme aujourd'hui ;
  le devis seul est pour les prestataires.
- **Facture attendue** : visible sur la fiche du prestataire, avec « Joindre la facture ». Jointe une
  seule fois (depuis le décaissement ou la fiche), elle compte comme preuve ET comme facture « payée »
  du prestataire. Montant de la facture au plus égal au montant payé (moins : l'écart est un reliquat).
- **Réservation** : un décaissement en cours sur un bon ou une facture réserve son montant (pas de
  double paiement depuis un autre écran).

## Le parcours

| Étape | Qui | Ce qui se passe |
|---|---|---|
| **Demandée** | Membre du département ou demandeur du budget | Sur une ligne accordée : « Demander un décaissement ». Montant proposé = disponible de la ligne, modifiable à la baisse. Le montant est **réservé** sur la ligne. Bénéficiaire (nom, numéro Mobile Money si besoin) et objet saisis. |
| **À payer** | Comptable (ou direction) | Le système propose le moyen et la caisse ; le comptable confirme ou corrige, puis envoie à la caisse. Ou il **refuse** avec un motif (la réservation est libérée). |
| **Payée** | Personne autorisée sur la caisse (ou le comptable) | « Payer » : sortie de caisse, dépense sur la ligne et journal faits d'un coup. Référence obligatoire hors espèces (n° de transaction Mobile Money, de chèque, de virement). Preuve jointe tout de suite ou plus tard. |
| **Justifiée** | Demandeur, payeur ou comptable | Preuve jointe (facture, reçu, capture). Le comptable peut la **refuser** avec un motif : retour à « Payée, preuve attendue ». |
| **Annulée** | Demandeur | Tant que ce n'est pas payé. La réservation est libérée. |

### Décaissement hors budget

Pour une dépense qui n'est sur aucune ligne de budget (imprévu, urgence).

| Étape | Qui | Ce qui se passe |
|---|---|---|
| **À valider** | Tout membre d'un département, pour un de ses départements | « Demande hors budget » : département, catégorie, objet, montant, bénéficiaire, et **pourquoi c'est hors budget**. Le responsable du département est prévenu. |
| **Validée** | Comptable ou administrateur | Le comptable **valide et oriente** en une fois (moyen, caisse), sauf pour sa propre demande. L'administrateur **valide** ; la demande va alors au comptable pour l'orientation. Refus possible, avec motif. |
| **À payer → Payée → Justifiée** | Comme pour le budget | Sortie de caisse **hors budget**, avec le département et la catégorie (visible dans le journal de caisse et les rapports par département). Même preuve, mêmes relances, même reliquat (jamais de blocage). |

- Pas de réservation (il n'y a pas de ligne) ; le solde de la caisse reste contrôlé au paiement.
- L'administrateur reçoit une notification à chaque validation hors budget faite par le comptable.
- Conseil : les dépenses hors budget qui reviennent chaque mois sont à prévoir dans le budget suivant ;
  un total « hors budget par département » dans les rapports aide à les repérer.

### Proposition automatique du moyen et de la caisse
- Montant **sous le plafond des petites dépenses** (réglage existant, 50 000 FCFA) → **Espèces**, caisse
  liée aux espèces.
- Au-dessus → **Mobile Money** par défaut, **chèque** au choix du comptable ; caisse liée à ce moyen.
- La règle s'appuie sur les réglages existants (plafond, moyens de paiement et leurs caisses) : rien
  n'est figé dans le code.

### Réservation (disponible d'une ligne)
`disponible = plafond (accordé + dépassements approuvés) − dépensé − demandes en cours (Demandée, À payer)`

Ce disponible s'applique partout : demande de décaissement, bouton « Dépenser » du comptable, Camptrack
et factures prestataires. Deux demandes en même temps ne peuvent donc pas dépasser la ligne.

## Contrôles (conformité et sécurité)

- **On ne paie pas sa propre demande** : la demande du comptable est payée par la personne autorisée
  sur la caisse. Le comptable peut en revanche orienter sa propre demande (décision du 29/12/2026) ;
  c'est tracé dans l'historique.
- **Un seul paiement** : « Payer » ne marche qu'une fois. Le changement d'étape et la sortie de caisse
  sont faits ensemble, et un second clic est refusé.
- **Caisse suffisante** : paiement refusé si le solde de la caisse ne couvre pas le montant.
- **Personnes autorisées par caisse** : Finance → Caisses → « Qui peut payer sur cette caisse ». Seules
  ces personnes (et le comptable) voient et paient ce qui est envoyé à cette caisse. Il faut en plus que
  leur rôle ait le droit « Saisir au journal de caisse » (décidé le 30/12/2026) : sans lui, la liste ne
  les propose pas et ne leur donne rien. Le comptable paie sur toutes les caisses.
- **Preuve en retard (72 h)** : plus de blocage (30/12/2026). Avertissement ⚠ au demandeur (« sans
  preuve, ce montant pourra être retenu sur votre rémunération de fin de mois ») et ⚠ à côté de son nom
  pour le comptable.
- **Retour du reliquat** : on a donné 50 000 et la facture fait 45 000 → « Retour de reliquat » de
  5 000 : entrée dans la même caisse, et la ligne récupère les 5 000 (campagne sans budget : la dépense
  de la proforma diminue d'autant). Enregistré par qui reçoit l'argent (personne autorisée sur la
  caisse, ou comptable), jamais par le demandeur, une seule fois ; pas avec un bon de commande (la
  différence se règle sur le bon). Un retour ne s'annule pas, et un paiement dont le reliquat est rendu
  non plus.
- **Traçabilité** : chaque étape (qui, quand, montant, motif) va dans l'historique du budget. Rien
  n'est supprimé : un paiement fait par erreur s'annule par une contre-écriture, comme aujourd'hui.

## Preuves et relances

Délais comptés en heures ouvrées (lundi → vendredi), comme la règle actuelle des justificatifs.

| Moment | Qui est prévenu |
|---|---|
| Paiement fait | Demandeur et responsable du département : « preuve attendue » |
| 24 h sans preuve | Rappel au demandeur et au payeur (une fois) |
| 72 h sans preuve | Alerte au comptable, au demandeur et au payeur, avec l'avertissement ⚠ (une fois) |
| Facture d'un prestataire payé sur devis | Relance au demandeur, au payeur et aux comptables tous les 3 jours ouvrés tant qu'elle manque |
| Chaque soir | L'état du soir (DG, comptables en copie) a une section « Décaissements sans preuve » (une preuve refusée y compte) |

Les relances partent toutes seules les jours ouvrés, de 8 h à 18 h (minuterie interne de l'application,
déjà utilisée pour l'état du soir). Un refus de preuve les remet à zéro : le délai repart du refus.

## Notifications (nouveaux événements, canal réglable dans Paramètres)

| Événement | Destinataires |
|---|---|
| Décaissement demandé | Comptables, responsable du département, demandeur du budget |
| Demande hors budget à valider | Comptables, administrateurs, responsable du département |
| Hors budget validé par le comptable | Administrateurs (pour information) |
| Décaissement à payer | Personnes autorisées sur la caisse |
| Décaissement refusé | Demandeur |
| Décaissement payé, preuve attendue | Demandeur, responsable du département |
| Rappel preuve (24 h) | Demandeur, payeur |
| Preuve en retard (72 h) | Comptables, demandeur, payeur |
| Preuve refusée | Demandeur, payeur |

## Écrans

- **Fiche budget** : sur chaque ligne accordée, « Demander un décaissement » et la liste de ses
  décaissements (étape, montant, preuve). Le disponible affiché tient compte des réservations.
- **Nouvelle page « Décaissements »** (section Budget). En haut, deux boutons : « Décaissement sur
  budget » (ajout du 01/01/2027 : choisir un budget ouvert puis une de ses lignes, parmi celles où l'on
  peut demander, avec leur disponible ; la demande se remplit ensuite comme depuis la fiche) et
  « Demande sans budget ». En onglets :
  - **Mes demandes** (chacun), avec le bouton **« Demande hors budget »** ;
  - **À valider** (hors budget : comptable et administrateurs) ;
  - **À orienter** (comptable) ;
  - **À payer** (payeurs : seulement leurs caisses ; comptable : tout) ;
  - **Preuve attendue**, **En retard** ;
  - **Historique**.

  Filtres : caisse, département, demandeur, dates.
- **Paramètres → Utilisateurs** : case « Responsable » à côté de chaque département du compte.
- **Finance → Caisses** : personnes autorisées à payer sur chaque caisse.
- **Formulaire de budget** : plus de moyen de paiement par ligne, ni de totaux par moyen.

## Base de données (une migration par étape, appliquée par l'utilisateur)

- **Décaissement** (nouvelle table) : budget, ligne, demandeur, montant, objet, bénéficiaire, étape,
  moyen et caisse choisis, qui a orienté et quand, qui a payé et quand, référence de paiement, dépense
  créée, preuve(s), motifs (refus, déblocage, preuve refusée), dates de relance envoyées.
- **Étapes** : Demandée, À payer, Payée, Justifiée, Refusée, Annulée.
- **Département d'un compte** : case « responsable ».
- **Payeurs d'une caisse** : lien compte ↔ caisse.
- **Retour de reliquat** : une dépense en négatif sur la même ligne, adossée à une entrée en caisse.
  Les totaux existants (somme des dépenses) en tiennent compte sans autre changement ; à vérifier
  rapport par rapport.
- **Hors budget** (migration de l'étape 2) : budget et ligne deviennent facultatifs sur un décaissement ;
  ajout de « hors budget », département, catégorie, raison, qui a validé et quand, écriture de caisse
  du paiement (pas de dépense de budget), et une étape « À valider ». Un historique propre aux
  décaissements (les hors budget n'ont pas d'historique de budget).
- **Moyen de paiement du budget** (migration de l'étape 5) : devient facultatif sur le budget et sur
  les demandes d'ajout de ligne (il n'est plus saisi). Les anciennes valeurs restent en base pour
  l'historique, sans être affichées.

## Étapes

1. **Base et règles (sans écran)** — fait (migration `20270101100000_decaissements_budget`) : migration, règles de passage d'une étape à l'autre, calcul du
   disponible avec réservations (appliqué aussi au bouton « Dépenser », à Camptrack et aux factures
   prestataires), proposition du moyen et de la caisse, contrôles (trois personnes, un seul paiement,
   caisse suffisante, blocage). Avec tests.
2. **Demandes** — fait (migration `20270101110000_decaissements_hors_budget`) : bouton sur la ligne de la fiche budget, demande hors budget (migration hors
   budget), page Décaissements avec l'onglet « Mes demandes », annulation. Case « Responsable » dans
   Utilisateurs. Notifications « demandé » et « hors budget à valider ». Le reste d'une ligne
   déduit les montants réservés ; le responsable d'un département est marqué d'une étoile.
3. **Traitement** — fait (sans migration) : valider (hors budget), orienter, refuser, payer (avec
   référence), joindre ou refuser une preuve, détail d'une demande (historique, preuves). Onglets de la
   page Décaissements. « Qui peut payer sur cette caisse » : bouton sur chaque caisse du journal de
   caisse. Notifications « validé », « à payer », « refusé », « payé », « preuve refusée ».
3 bis. **Campagne et prestataires** — fait (migration `20270101120000`) : ajout du 30/12/2026
   ci-dessus. Hors budget lié à une campagne sans budget (refusé si elle a un budget, avec le lien vers
   le budget) ; prestataire avec bon (avance ou solde), sur sa facture, ou sans bon sur devis joint ;
   facture attendue sur la fiche du prestataire ; montants des bons et factures réservés par les
   demandes en cours ; plus aucun blocage, seulement des avertissements ⚠.
4. **Preuves et reliquat** — fait (migration `20270101130000`) : relances (24 h, 72 h ; facture de
   prestataire tous les 3 jours ouvrés, minuterie interne), retour de reliquat, section « Décaissements
   sans preuve » dans l'état du soir (une preuve refusée y compte comme manquante).
5. **Formulaire de budget** — fait (migration `20270101140000`) : retrait du moyen de paiement des
   lignes (formulaire, budget collectif, demande d'ajout de ligne, correction d'une ligne), des totaux
   par moyen (formulaire, préparation, fiche, PDF) et du regroupement « par moyen » du rapport de
   suivi budgétaire. Le moyen reste choisi au paiement (décaissement ou bouton « Dépense »).

Chaque étape est testée, puis poussée sur `review_code` sur demande.

## Mise à jour suivante

- **Paramètres des validations** : choisir parmi les utilisateurs qui valide quoi (hors budget,
  budgets…) et qui reçoit quels e-mails, au lieu des règles fixes par rôle d'aujourd'hui.

## Plus tard (hors de ce plan)

- **Factures prestataires** dans la même page : « à payer », puis « payée », avec la même table et les
  mêmes contrôles. Le comptable aurait alors tous les paiements sortants au même endroit.
- **Camptrack** : ses paiements (déjà automatiques) affichés dans la page pour information.
