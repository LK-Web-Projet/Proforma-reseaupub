import { NextRequest, NextResponse } from "next/server";
import { ActionBudget, Prisma, StatutDemandeBudget, StatutDemandeLigne, StatutDepassement, TypeBudget } from "@prisma/client";
import prisma from "@/lib/prisma";
import { logBudget, cloturerBudgetsMensuelsEchus, montantAccordeLigne } from "@/lib/budgetSuivi";
import { erreurDepartementsLignes } from "@/lib/departementsServeur";
import { erreurMoyensPaiement } from "@/lib/moyensPaiementServeur";
import { journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { fcfa } from "@/lib/proformaHistorique";
import { typeBudgetDisponible, typeBudgetLabel } from "@/lib/budgetTypes";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { requirePage } from "@/lib/authz";
import { filtreListeBudgets, ligneVisible, voitToutLeBudget } from "@/lib/budgetPortee";
import { parseDemandeBudgetFormData, toPeriodeMois, firstZodMessage, lignesAvecMode } from "@/lib/budgetSchema";
import { saveTypedDemandeBudgetAttachments, assertTypedAttachmentsAllowed, describeFsError, UploadRejectedError } from "@/lib/uploadDemandeBudget";
import { sendDemandeSoumiseNotification } from "@/lib/email/demandeBudget";
import { etatJustificatif } from "@/lib/justificatifs";
import { SELECT_CAMPAGNE_PROFORMA } from "@/lib/campagneProforma";

// GET /api/demandes-budget - Liste des demandes de budget
export async function GET(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;

  try {
    // Clôture automatique des budgets mensuels échus (idempotente, voir lib/budgetSuivi.ts).
    await cloturerBudgetsMensuelsEchus(prisma).catch((err) => console.error("Clôture automatique des budgets mensuels:", err));

    const { searchParams } = new URL(request.url);
    const statut = searchParams.get("statut");
    const type = searchParams.get("type");
    const mois = searchParams.get("mois"); // "yyyy-MM"
    const departement = searchParams.get("departement");
    const year = searchParams.get("year");
    const sansJustificatif = searchParams.get("sansJustificatif") === "1";
    const depassementEnAttente = searchParams.get("depassementEnAttente") === "1";

    const where: Prisma.DemandeBudgetWhereInput = {};

    // Sans le droit « Voir toutes les lignes » : ses budgets, et les budgets collectifs de ses
    // départements — filtre imposé côté serveur (pas de paramètre client pour le contourner).
    const filtre = filtreListeBudgets(caps);
    if (filtre) where.AND = [filtre];

    if (statut && Object.values(StatutDemandeBudget).includes(statut as StatutDemandeBudget)) {
      where.statut = statut as StatutDemandeBudget;
    }
    if (type && Object.values(TypeBudget).includes(type as TypeBudget)) {
      where.type = type as TypeBudget;
    }
    if (mois) {
      const debut = toPeriodeMois(mois);
      if (debut) {
        where.periodeMois = {
          gte: new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth(), 1)),
          lt: new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth() + 1, 1)),
        };
      }
    }
    // Département (id ou nom) : budgets ayant au moins une ligne (non retirée) dans ce département.
    if (departement) {
      where.lignes = {
        some: {
          statutValidation: { not: "RETIREE" },
          departement: { OR: [{ id: departement }, { nom: departement.trim().toLocaleUpperCase("fr-FR") }] },
        },
      };
    }
    if (year) {
      const parsedYear = parseInt(year, 10);
      if (!Number.isNaN(parsedYear)) {
        where.createdAt = { gte: new Date(parsedYear, 0, 1), lt: new Date(parsedYear + 1, 0, 1) };
      }
    }
    if (sansJustificatif) {
      where.depenses = { some: { annuleeAt: null, source: { not: "CAMPTRACK" }, attachments: { none: {} } } };
    }
    if (depassementEnAttente) {
      where.depassements = { some: { statut: StatutDepassement.EN_ATTENTE } };
    }

    const demandes = await prisma.demandeBudget.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        lignes: { include: { departement: { select: { id: true, nom: true, code: true } } } },
        bonCommande: { select: { id: true, numero: true } },
        // Proforma et nom de campagne (colonne « Proforma / Campagne » de la liste).
        proformas: { include: { invoice: { include: { client: true, servicesCampagne: SELECT_CAMPAGNE_PROFORMA.servicesCampagne } } } },
        depenses: { where: { annuleeAt: null }, select: { ligneId: true, montant: true, createdAt: true, source: true, _count: { select: { attachments: true } } } },
        depassements: { where: { statut: { in: [StatutDepassement.APPROUVE, StatutDepassement.EN_ATTENTE] } }, select: { ligneId: true, montant: true, statut: true } },
        departementsInvites: { select: { departementId: true, departement: { select: { nom: true } } } },
        demandesLignes: { where: { statut: StatutDemandeLigne.EN_ATTENTE }, select: { departementId: true, demandeParEmail: true } },
      },
    });

    const maintenant = new Date();
    return NextResponse.json(
      demandes.map(({ depenses: toutesDepenses, depassements: tousDepassements, demandesLignes, ...budget }) => {
        // Vue partielle (budget collectif d'autres départements) : seulement ses lignes et ce qui les concerne.
        const toutVoir = voitToutLeBudget(caps, budget);
        const lignes = toutVoir ? budget.lignes : budget.lignes.filter((l) => ligneVisible(caps, budget, l));
        const ids = new Set(lignes.map((l) => l.id));
        const depenses = toutVoir ? toutesDepenses : toutesDepenses.filter((x) => ids.has(x.ligneId));
        const depassements = toutVoir ? tousDepassements : tousDepassements.filter((x) => ids.has(x.ligneId));
        const d = toutVoir
          ? budget
          : { ...budget, lignes, montantTotal: lignes.filter((l) => l.statutValidation !== "RETIREE").reduce((s, l) => s + Number(l.montant), 0) };
        return {
        ...d,
        vuePartielle: !toutVoir,
        // Plafond effectif = prévu + dépassements approuvés ; consommé = dépenses non annulées.
        // Plafond effectif = Σ montants accordés + dépassements approuvés (0 tant que rien n'est accordé).
        montantPlafond:
          d.lignes.reduce((s, l) => s + montantAccordeLigne(l), 0) +
          depassements.filter((x) => x.statut === StatutDepassement.APPROUVE).reduce((s, x) => s + Number(x.montant), 0),
        montantConsomme: depenses.reduce((s, dep) => s + Number(dep.montant), 0),
        nbDepensesSansJustificatif: depenses.filter((dep) => dep._count.attachments === 0 && dep.source !== "CAMPTRACK" && Number(dep.montant) > 0).length,
        // Sans justificatif ET délai de 24 h ouvrées dépassé (affichées en rouge).
        nbJustificatifsEnRetard: depenses.filter(
          (dep) => etatJustificatif({ createdAt: dep.createdAt, nbJustificatifs: dep._count.attachments, source: dep.source, montant: dep.montant }, maintenant) === "EN_RETARD"
        ).length,
        nbDepassementsEnAttente: depassements.filter((x) => x.statut === StatutDepassement.EN_ATTENTE).length,
        // Nouvelles lignes demandées, en attente d'une réponse (celles que ce compte voit).
        nbNouvellesLignesDemandees: demandesLignes.filter((x) => ligneVisible(caps, budget, { departementId: x.departementId, ajouteeParEmail: x.demandeParEmail })).length,
        nbLignesACorriger: d.lignes.filter((l) => l.statutValidation === "A_CORRIGER").length,
        // Départements des lignes (non retirées), du plus gros montant au plus petit.
        departements: departementsDuBudget(d.lignes),
        };
      })
    );
  } catch (error) {
    console.error("Erreur lors de la récupération des demandes de budget:", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

// POST /api/demandes-budget - Soumettre une nouvelle demande de budget
export async function POST(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  // Faire une demande de budget : page « Budget » cochée sur le rôle (depuis le 2026-11-25).
  const refusPage = await requirePage("budget");
  if (refusPage) return refusPage;

  try {
    const formData = await request.formData();
    const validation = parseDemandeBudgetFormData(formData);
    if (!validation.success) {
      return NextResponse.json({ error: firstZodMessage(validation.error) }, { status: 400 });
    }
    const data = validation.data;
    assertTypedAttachmentsAllowed(formData);

    if (!typeBudgetDisponible(data.type)) {
      return NextResponse.json({ error: `Les budgets « ${typeBudgetLabel(data.type)} » sont indisponibles pour le moment.` }, { status: 400 });
    }

    // Chaque ligne porte son département (le budget entier n'en a plus, et la règle « un seul budget
    // mensuel par service et par mois » a été retirée le 2026-11-24) : départements existants et actifs.
    const erreurDepartements = await erreurDepartementsLignes(prisma, data.lignes.map((l) => l.departementId));
    if (erreurDepartements) return NextResponse.json({ error: erreurDepartements }, { status: 400 });
    // Moyens de paiement du budget et des lignes : existants et actifs.
    const erreurMoyens = await erreurMoyensPaiement(prisma, [data.modePaiement, ...data.lignes.map((l) => l.modePaiement)]);
    if (erreurMoyens) return NextResponse.json({ error: erreurMoyens }, { status: 400 });

    const montantTotal = data.lignes.reduce((sum, l) => sum + l.montant, 0);

    // Numéro = plus grand numéro de l'année + 1 (et non un simple comptage, qui donnait des
    // doublons) ; nouvel essai si deux soumissions simultanées obtiennent le même numéro.
    const year = new Date().getFullYear();
    const prochainNumero = async () => {
      const existants = await prisma.demandeBudget.findMany({ where: { numero: { startsWith: `DB-${year}-` } }, select: { numero: true } });
      const max = existants.reduce((m, d) => Math.max(m, parseInt(d.numero.split("-")[2] ?? "0", 10) || 0), 0);
      return `DB-${year}-${String(max + 1).padStart(4, "0")}`;
    };

    let demande: Prisma.DemandeBudgetGetPayload<{ include: { lignes: true } }> | null = null;
    for (let essai = 0; essai < 3 && !demande; essai++) {
      const numero = await prochainNumero();
      try {
    demande = await prisma.demandeBudget.create({
      data: {
        numero,
        type: data.type,
        periodeMois: data.type === TypeBudget.MENSUEL ? toPeriodeMois(data.periodeMois) : null,
        requesterEmail: caps.email,
        requesterName: caps.name,
        departement: data.departement,
        contexteMotivation: data.contexteMotivation,
        montantTotal,
        modePaiement: data.modePaiement,
        typeDepense: data.typeDepense ?? "",
        // Budget mensuel : plus de receveur (chaque ligne porte son département).
        pourLeCompteDe: data.type === TypeBudget.MENSUEL ? null : data.pourLeCompteDe,
        dateLimiteSouhaitee: data.dateLimiteSouhaitee ? new Date(data.dateLimiteSouhaitee) : undefined,
        bonCommandeId: data.bonCommandeId || undefined,
        lignes: { create: lignesAvecMode(data).map((l) => ({ ...l, ajouteeParEmail: caps.email, ajouteeParNom: caps.name })) },
        proformas: { create: data.proformaIds.map((invoiceId) => ({ invoiceId })) },
      },
      include: { lignes: true },
    });
      } catch (e) {
        const doublonNumero = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (!doublonNumero || essai === 2) throw e;
      }
    }
    if (!demande) throw new Error("Impossible d'attribuer un numéro à la demande.");

    const attachmentRows = await saveTypedDemandeBudgetAttachments(demande.id, formData, {
      date: new Date(),
      montant: Number(demande.montantTotal),
    });
    if (attachmentRows.length > 0) {
      await prisma.demandeBudgetAttachment.createMany({ data: attachmentRows });
    }

    // Historique de la proforma liée (budget de campagne ou de tiers).
    for (const invoiceId of data.proformaIds) {
      await journaliserProforma(prisma, invoiceId, "BUDGET_LIE", `Budget ${demande.numero} créé pour cette proforma (${fcfa(montantTotal)}, ${demande.lignes.length} ligne(s))`, { email: caps.email, nom: caps.name }, { demandeBudgetId: demande.id });
    }

    await logBudget(prisma, {
      demandeBudgetId: demande.id,
      action: ActionBudget.CREATION,
      auteurEmail: caps.email,
      auteurNom: caps.name,
      montant: montantTotal,
      details: `${demande.lignes.length} ligne(s)${attachmentRows.length > 0 ? `, ${attachmentRows.length} document(s)` : ""}`,
    });

    sendDemandeSoumiseNotification(demande, caps.plafond).catch((err) =>
      console.error("Erreur lors de l'envoi de la notification de demande soumise:", err)
    );

    return NextResponse.json(demande, { status: 201 });
  } catch (error) {
    if (error instanceof UploadRejectedError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Erreur lors de la création de la demande de budget:", error);
    const fsMessage = describeFsError(error);
    const message = fsMessage || (error instanceof Error ? error.message : "Erreur interne du serveur");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** Noms des départements d'un budget (lignes non retirées), triés par montant décroissant. */
function departementsDuBudget(lignes: { statutValidation: string; montant: Prisma.Decimal; departement: { nom: string } | null }[]): string[] {
  const totaux = new Map<string, number>();
  for (const l of lignes) {
    if (l.statutValidation === "RETIREE" || !l.departement) continue;
    totaux.set(l.departement.nom, (totaux.get(l.departement.nom) ?? 0) + Number(l.montant));
  }
  return [...totaux.entries()].sort((a, b) => b[1] - a[1]).map(([nom]) => nom);
}
