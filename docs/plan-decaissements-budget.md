# Plan : décaissements de budget (demande → comptable → paiement → preuve)

Aujourd'hui, le comptable saisit lui-même chaque dépense sur une ligne de budget et l'argent sort tout
de suite de la caisse. Le but : la personne qui a besoin de l'argent le **demande** sur sa ligne, le
comptable **oriente** (moyen de paiement, caisse, qui paie), la personne autorisée sur la caisse
**paie** en un clic, et la **preuve** suit, avec relances. Le comptable a une vue centrale de tout.

Ce plan ne concerne que le budget. Camptrack (paiement des prestataires) et les factures
prestataires gardent leur fonctionnement actuel (voir « Plus tard »).

## Décisions (prises avec l'utilisateur, 29/12/2026)

- **Qui demande un décaissement sur une ligne** : un membre du département de la ligne, ou la personne
  qui a fait la demande de budget. Le **responsable du département** est prévenu.
- **Moyen de paiement des lignes** : retiré du formulaire de budget. Il est choisi au décaissement.
- **Bouton « Dépenser » du comptable** : gardé comme raccourci (urgences). Il respecte les montants
  réservés et reste tracé.
- **Tout décaissement passe par le comptable**, même sous 50 000 FCFA.
- **Retour du reliquat** et **blocage après 72 h sans preuve** : oui, les deux.
- **Demande faite par le comptable** : il peut l'orienter lui-même ; la direction le peut aussi.
- **Le comptable peut toujours payer**, sur n'importe quelle caisse.

## Le parcours

| Étape | Qui | Ce qui se passe |
|---|---|---|
| **Demandée** | Membre du département ou demandeur du budget | Sur une ligne accordée : « Demander un décaissement ». Montant proposé = disponible de la ligne, modifiable à la baisse. Le montant est **réservé** sur la ligne. Bénéficiaire (nom, numéro Mobile Money si besoin) et objet saisis. |
| **À payer** | Comptable (ou direction) | Le système propose le moyen et la caisse ; le comptable confirme ou corrige, puis envoie à la caisse. Ou il **refuse** avec un motif (la réservation est libérée). |
| **Payée** | Personne autorisée sur la caisse (ou le comptable) | « Payer » : sortie de caisse, dépense sur la ligne et journal faits d'un coup. Référence obligatoire hors espèces (n° de transaction Mobile Money, de chèque, de virement). Preuve jointe tout de suite ou plus tard. |
| **Justifiée** | Demandeur, payeur ou comptable | Preuve jointe (facture, reçu, capture). Le comptable peut la **refuser** avec un motif : retour à « Payée, preuve attendue ». |
| **Annulée** | Demandeur | Tant que ce n'est pas payé. La réservation est libérée. |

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
  ces personnes (et le comptable) voient et paient ce qui est envoyé à cette caisse.
- **Blocage après 72 h sans preuve** : une personne qui a un décaissement payé sans preuve depuis plus
  de 72 h ouvrées peut encore demander, mais sa demande est marquée **bloquée** : le comptable ne
  l'oriente qu'en la débloquant, avec un motif.
- **Retour du reliquat** : on a donné 50 000 et la facture fait 45 000 → « Retour de reliquat » de
  5 000 : entrée dans la même caisse, et la ligne récupère les 5 000.
- **Traçabilité** : chaque étape (qui, quand, montant, motif) va dans l'historique du budget. Rien
  n'est supprimé : un paiement fait par erreur s'annule par une contre-écriture, comme aujourd'hui.

## Preuves et relances

Délais comptés en heures ouvrées (lundi → vendredi), comme la règle actuelle des justificatifs.

| Moment | Qui est prévenu |
|---|---|
| Paiement fait | Demandeur et responsable du département : « preuve attendue » |
| 24 h sans preuve | Rappel au demandeur et au payeur |
| 72 h sans preuve | Alerte au comptable, au demandeur et au payeur ; le demandeur est bloqué |
| Chaque soir | La liste des preuves manquantes (déjà envoyée à la DG) inclut les décaissements |

## Notifications (nouveaux événements, canal réglable dans Paramètres)

| Événement | Destinataires |
|---|---|
| Décaissement demandé | Comptables, responsable du département, demandeur du budget |
| Décaissement à payer | Personnes autorisées sur la caisse |
| Décaissement refusé | Demandeur |
| Décaissement payé, preuve attendue | Demandeur, responsable du département |
| Rappel preuve (24 h) | Demandeur, payeur |
| Preuve en retard (72 h) | Comptables, demandeur, payeur |
| Preuve refusée | Demandeur, payeur |

## Écrans

- **Fiche budget** : sur chaque ligne accordée, « Demander un décaissement » et la liste de ses
  décaissements (étape, montant, preuve). Le disponible affiché tient compte des réservations.
- **Nouvelle page « Décaissements »** (section Budget), en onglets :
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
- **Moyen de paiement du budget** : devient facultatif (il n'est plus saisi). Les anciennes valeurs
  restent pour l'historique.

## Étapes

1. **Base et règles (sans écran)** — fait (migration `20270101100000_decaissements_budget`) : migration, règles de passage d'une étape à l'autre, calcul du
   disponible avec réservations (appliqué aussi au bouton « Dépenser », à Camptrack et aux factures
   prestataires), proposition du moyen et de la caisse, contrôles (trois personnes, un seul paiement,
   caisse suffisante, blocage). Avec tests.
2. **Demande depuis la fiche budget** : bouton sur la ligne, fenêtre de demande, liste des
   décaissements de la ligne, annulation. Case « Responsable » dans Utilisateurs. Notification
   « demandé ».
3. **Page Décaissements** : orienter, refuser, payer (avec référence), joindre ou refuser une preuve.
   Payeurs par caisse dans Finance → Caisses. Notifications « à payer », « refusé », « payé ».
4. **Preuves, blocage et reliquat** : relances 24 h et 72 h (tâche planifiée), blocage et déblocage,
   retour de reliquat, ajout au rapport du soir (une preuve refusée doit y compter comme manquante).
5. **Formulaire de budget** : retrait du moyen de paiement des lignes (formulaire, budget collectif,
   demande d'ajout de ligne) et des totaux par moyen.

Chaque étape est testée, puis poussée sur `review_code` sur demande.

## Plus tard (hors de ce plan)

- **Factures prestataires** dans la même page : « à payer », puis « payée », avec la même table et les
  mêmes contrôles. Le comptable aurait alors tous les paiements sortants au même endroit.
- **Camptrack** : ses paiements (déjà automatiques) affichés dans la page pour information.
