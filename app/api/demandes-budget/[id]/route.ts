import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { accesAuBudget, estResponsable, ligneVisible, refusSaisieDepartement, saisieOuverte, voitToutLeBudget } from "@/lib/budgetPortee";
import { facturesPrestatairesPayables } from "@/lib/commandeFournisseurSuivi";
import { lignesASignerBloquees, typesBudgetSigneRequis } from "@/lib/budgetSuivi";
import { lecturesDuCompte } from "@/lib/budgetLecture";
import { SELECT_CAMPAGNE_PROFORMA } from "@/lib/campagneProforma";
import { commandesDeLaLigne } from "@/lib/commandeFournisseurLiasse";
import { commandesLigneInclude } from "@/lib/depenses/budgetsDepensables";
import { demandeLigneTousDepartements, droitsLigne, refusAccorderNouvelleLigne, refusDeciderDemandeLigne, refusDemanderLigne } from "@/lib/budgetDiscussion";
import { SELECT_DECAISSEMENT } from "@/lib/decaissements/select";
import { refusDemande } from "@/lib/decaissements/regles";

// Statuts d'un budget ouvert aux dépenses (lib/budgetSuivi.ts, etatDepensable).
const STATUTS_BUDGET_OUVERT: string[] = ["VALIDEE", "EN_COURS", "VALIDATION_PARTIELLE"];

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;

  try {
    const budget = await prisma.demandeBudget.findUnique({
      where: { id },
      include: {
        lignes: {
          orderBy: { designation: "asc" },
          // Bons de commande financés par la ligne (avances / solde, liasse) — Lot C.
          include: {
            departement: { select: { id: true, nom: true, code: true, couleur: true } },
            // Décaissements demandés sur la ligne (docs/plan-decaissements-budget.md).
            decaissements: { orderBy: { createdAt: "desc" }, select: SELECT_DECAISSEMENT },
            // Bons entiers sur la ligne (anciens) ou dont une part est financée par elle (répartition).
            ...commandesLigneInclude,
          },
        },
        attachments: true,
        bonCommande: { include: { fournisseur: true } },
        proformas: { include: { invoice: { include: { client: true, servicesCampagne: SELECT_CAMPAGNE_PROFORMA.servicesCampagne } } } },
        depenses: {
          orderBy: { dateDepense: "desc" },
          include: {
            cashRegister: { select: { id: true, name: true } },
            invoice: { select: { id: true, numero: true } },
            attachments: true,
            commande: { select: { id: true, numero: true, fournisseurId: true, documents: { select: { kind: true } }, factures: { select: { pieceJointe: true, status: true } } } },
            lotPaiement: { select: { reference: true, referenceOperateur: true, nbBeneficiaires: true, detail: true } },
          },
        },
        commentaires: { orderBy: { createdAt: "asc" } },
        depassements: { orderBy: { createdAt: "desc" } },
        historique: { orderBy: { createdAt: "desc" } },
        departementsInvites: { include: { departement: { select: { id: true, nom: true, code: true, couleur: true, actif: true } } } },
        demandesLignes: { orderBy: { createdAt: "desc" }, include: { departement: { select: { id: true, nom: true } } } },
      },
    });

    if (!budget) {
      return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
    }
    // Lignes qui ne se dépensent pas encore faute de nouveau scan (budget entièrement décidé).
    const aSigner = await lignesASignerBloquees(prisma, budget);
    // Ce que ce compte peut faire sur chaque ligne : l'écran suit exactement les règles du serveur.
    const compteRegles = { email: caps.email, departementIds: caps.departementIds, canPay: caps.canPay, canValidateMensuel: caps.canValidateMensuel, canManageUsers: caps.canManageUsers, caissesPayees: [] };
    const demande = {
      ...budget,
      lignes: budget.lignes.map(({ partsCommandes, ...l }) => ({
        ...l,
        // Un bon réparti sur plusieurs lignes apparaît sur chacune, avec sa part sur la ligne.
        commandes: commandesDeLaLigne(l.id, [...l.commandes, ...partsCommandes.map((p) => p.ligneCommande.commande)]),
        droits: droitsLigne(caps, budget, l),
        aSigner: aSigner.has(l.id),
        // Demander un décaissement : ligne accordée d'un budget ouvert, membre du département ou demandeur.
        peutDemanderDecaissement:
          l.statutValidation === "ACCORDEE" &&
          !aSigner.has(l.id) &&
          STATUTS_BUDGET_OUVERT.includes(budget.statut) &&
          refusDemande(compteRegles, { departementId: l.departementId, demandeurBudgetEmail: budget.requesterEmail }) === null,
      })),
    };

    // Consultable par qui voit tout, ou (budget collectif) par les départements invités / ayant une
    // ligne visible — jamais par un autre employé qui devinerait l'URL.
    if (!accesAuBudget(caps, demande)) {
      return NextResponse.json({ error: "Accès refusé à cette demande." }, { status: 403 });
    }
    const toutVoir = voitToutLeBudget(caps, demande);
    // Nouvelles lignes demandées : toutes, ou (vue partielle) les siennes et celles de ses départements.
    const demandesLignes = budget.demandesLignes
      .filter((d) => ligneVisible(caps, budget, { departementId: d.departementId, ajouteeParEmail: d.demandeParEmail }))
      .map((d) => ({
        ...d,
        peutDecider: d.statut === "EN_ATTENTE" && refusDeciderDemandeLigne(caps, budget, d) === null,
        peutAccorder: d.statut === "EN_ATTENTE" && refusAccorderNouvelleLigne(caps, budget, d) === null,
      }));
    const nouvelleLigne = {
      peutDemander: refusDemanderLigne(caps, { ...budget, nbDepenses: budget.depenses.length }, null) === null,
      // Départements proposés : null = tous, sinon seulement ceux de ce compte.
      departementIds: demandeLigneTousDepartements(caps, budget) ? null : caps.departementIds,
    };
    // Ce que ce compte peut faire pendant la préparation (budget collectif), pour l'écran.
    const preparation = {
      toutVoir,
      responsable: estResponsable(caps, demande),
      preparer: caps.preparer,
      saisieOuverte: saisieOuverte(demande),
      // Départements pour lesquels ce compte peut saisir des lignes (invités, et les siens sauf coordinateur).
      departementsSaisie: demande.departementsInvites
        .filter((d) => refusSaisieDepartement(caps, demande, d.departementId) === null)
        .map((d) => d.departement),
      mesDepartements: caps.departementIds,
      email: caps.email,
    };

    // Dépenses d'une proforma de ce budget qui ne sont sur aucun budget : reçues de Camptrack par
    // l'ancien appel (sans ligne), ou saisies sur la proforma avant le budget. À rattacher.
    const depensesARattacher = (
      await prisma.paiement.findMany({
        where: {
          type: "DEPENSE",
          montant: { gt: 0 },
          invoiceId: { in: demande.proformas.map((p) => p.invoiceId) },
          cashJournalEntry: { is: { budgetDepense: { is: null } } },
        },
        orderBy: { datePaiement: "asc" },
        select: { id: true, montant: true, datePaiement: true, reference: true, aRattacherBudget: true, invoice: { select: { numero: true } }, cashJournalEntry: { select: { id: true, libelle: true, cashRegister: { select: { name: true } } } } },
      })
    ).map(({ aRattacherBudget, ...p }) => ({ ...p, origine: aRattacherBudget ? ("CAMPTRACK" as const) : ("PROFORMA" as const) }));

    // Factures de prestataires internes / externes payables sur les lignes de ce budget.
    const facturesPrestataires = await facturesPrestatairesPayables(prisma, demande.lignes.map((l) => l.id));

    // Scan du budget signé exigé pour ce type (réglage Paramètres → Rôles).
    const budgetSigneRequis = (await typesBudgetSigneRequis(prisma)).includes(demande.type);

    // Jusqu'où ce compte a lu la discussion de chaque ligne qu'il voit (messages non lus à l'écran).
    const lectures = await lecturesDuCompte(
      prisma,
      caps.email,
      demande.lignes.filter((l) => toutVoir || ligneVisible(caps, demande, l)).map((l) => l.id)
    );

    if (!toutVoir) {
      // Vue partielle : ses lignes, leur total et ce qui les concerne (dépenses, dépassements,
      // commentaires, pièces de ces dépenses) ; l'historique général sans le détail des autres lignes.
      const lignes = demande.lignes.filter((l) => ligneVisible(caps, demande, l));
      const ids = new Set(lignes.map((l) => l.id));
      const depenses = demande.depenses.filter((x) => ids.has(x.ligneId));
      const idsDepenses = new Set(depenses.map((x) => x.id));
      const ACTIONS_GENERALES = ["CREATION", "RESOUMISSION", "VALIDATION", "REJET", "CLOTURE", "PREPARATION", "SOUMISSION", "PREPARATION_ROUVERTE"];
      return NextResponse.json({
        ...demande,
        lignes,
        montantTotal: lignes.filter((l) => l.statutValidation !== "RETIREE").reduce((s, l) => s + Number(l.montant), 0),
        depenses,
        depassements: demande.depassements.filter((x) => ids.has(x.ligneId)),
        commentaires: demande.commentaires.filter((x) => ids.has(x.ligneId)),
        // Pièces de ses dépenses, et documents qui justifient ses lignes (budget collectif).
        attachments: demande.attachments.filter((a) => (a.depenseId && idsDepenses.has(a.depenseId)) || (!!a.ligneId && ids.has(a.ligneId))),
        historique: demande.historique.filter((h) => ACTIONS_GENERALES.includes(h.action) || h.auteurEmail?.toLowerCase() === caps.email),
        depensesARattacher: [],
        facturesPrestataires: [],
        demandesLignes,
        nouvelleLigne,
        budgetSigneRequis,
        vuePartielle: true,
        preparation,
        lectures,
      });
    }

    return NextResponse.json({ ...demande, demandesLignes, nouvelleLigne, depensesARattacher, facturesPrestataires, budgetSigneRequis, vuePartielle: false, preparation, lectures });
  } catch (error) {
    console.error(`Erreur lors de la récupération de la demande ${id}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
