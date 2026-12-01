import { NextRequest, NextResponse } from "next/server";
import { ActionBudget, TypeBudget } from "@prisma/client";
import prisma from "@/lib/prisma";
import { annulerScansSignes, logBudget, verrouillerBudget } from "@/lib/budgetSuivi";
import { erreurDepartementsLignes } from "@/lib/departementsServeur";
import { erreurMoyensPaiement } from "@/lib/moyensPaiementServeur";
import { journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { fcfa } from "@/lib/proformaHistorique";
import { typeBudgetDisponible, typeBudgetLabel } from "@/lib/budgetTypes";
import { requireBudgetUser, isSameEmail } from "@/lib/budgetAuth";
import { requirePage } from "@/lib/authz";
import { parseDemandeBudgetFormData, toPeriodeMois, firstZodMessage, lignesAvecMode } from "@/lib/budgetSchema";
import { saveTypedDemandeBudgetAttachments, assertTypedAttachmentsAllowed, describeFsError, UploadRejectedError } from "@/lib/uploadDemandeBudget";
import { sendDemandeSoumiseNotification } from "@/lib/email/demandeBudget";

class ResoumissionError extends Error {}

/**
 * POST /api/demandes-budget/[id]/resoumettre — modifie une demande individuelle rejetée et la soumet à
 * nouveau. Les lignes conservées (identifiant envoyé par le formulaire) gardent leur discussion et leur
 * auteur ; les lignes enlevées sont supprimées, leurs commentaires recopiés dans l'historique. L'ancien
 * scan signé ne vaut plus. Un budget collectif se corrige en préparation, pas ici.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const refusPage = await requirePage("budget");
  if (refusPage) return refusPage;

  try {
    const existing = await prisma.demandeBudget.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
    }
    if (existing.statut !== "REJETEE") {
      return NextResponse.json({ error: "Seule une demande rejetée peut être modifiée et resoumise." }, { status: 400 });
    }

    if (existing.collectif) {
      return NextResponse.json({ error: "Un budget collectif se corrige en préparation : le comptable le rouvre depuis sa fiche." }, { status: 400 });
    }

    // Seul l'auteur de la demande ou le comptable peuvent la corriger et la resoumettre.
    const isAutorise = isSameEmail(existing.requesterEmail, caps.email) || caps.canPay;
    if (!isAutorise) {
      return NextResponse.json({ error: "Vous n'êtes pas autorisé à modifier cette demande." }, { status: 403 });
    }

    const formData = await request.formData();
    const validation = parseDemandeBudgetFormData(formData);
    if (!validation.success) {
      return NextResponse.json({ error: firstZodMessage(validation.error) }, { status: 400 });
    }
    const data = validation.data;
    assertTypedAttachmentsAllowed(formData);

    // Type indisponible (Tiers) : seulement si le budget était déjà de ce type.
    if (!typeBudgetDisponible(data.type) && existing.type !== data.type) {
      return NextResponse.json({ error: `Les budgets « ${typeBudgetLabel(data.type)} » sont indisponibles pour le moment.` }, { status: 400 });
    }

    // Départements des lignes : existants et actifs — un département désactivé depuis reste accepté
    // s'il était déjà sur ce budget.
    const anciennesLignes = await prisma.demandeBudgetLigne.findMany({ where: { demandeBudgetId: id }, select: { id: true, departementId: true, modePaiement: true } });
    const erreurDepartements = await erreurDepartementsLignes(
      prisma,
      data.lignes.map((l) => l.departementId),
      new Set(anciennesLignes.map((l) => l.departementId).filter((d): d is string => !!d))
    );
    if (erreurDepartements) return NextResponse.json({ error: erreurDepartements }, { status: 400 });
    // Moyens de paiement : existants et actifs — un moyen désactivé depuis reste accepté s'il était
    // déjà sur ce budget.
    const erreurMoyens = await erreurMoyensPaiement(
      prisma,
      [data.modePaiement, ...data.lignes.map((l) => l.modePaiement)],
      new Set([existing.modePaiement, ...anciennesLignes.map((l) => l.modePaiement)].filter((m): m is string => !!m))
    );
    if (erreurMoyens) return NextResponse.json({ error: erreurMoyens }, { status: 400 });
    const montantTotal = data.lignes.reduce((sum, l) => sum + l.montant, 0);

    // Lignes conservées : celles de ce budget dont l'identifiant revient (une seule fois chacune).
    const idsExistants = new Set(anciennesLignes.map((l) => l.id));
    const conservees = new Set<string>();
    const lignesPretes = lignesAvecMode(data).map((ligne, i) => {
      const ligneId = data.lignes[i].id;
      if (!ligneId || !idsExistants.has(ligneId) || conservees.has(ligneId)) return { ligneId: null, ligne };
      conservees.add(ligneId);
      return { ligneId, ligne };
    });
    // Commentaires des lignes enlevées, supprimés avec elles : recopiés dans l'historique.
    const anciensCommentaires = await prisma.budgetCommentaire.findMany({
      where: { demandeBudgetId: id, ligneId: { notIn: [...conservees] } },
      orderBy: { createdAt: "asc" },
      include: { ligne: { select: { designation: true } } },
    });

    const demande = await prisma.$transaction(async (tx) => {
      await verrouillerBudget(tx, id);
      const actuelle = await tx.demandeBudget.findUniqueOrThrow({ where: { id }, select: { statut: true } });
      if (actuelle.statut !== "REJETEE") throw new ResoumissionError("Ce budget a déjà été soumis à nouveau : rechargez la page.");
      await annulerScansSignes(tx, id);
      await tx.demandeBudgetLigne.deleteMany({ where: { demandeBudgetId: id, id: { notIn: [...conservees] } } });
      for (const { ligneId, ligne } of lignesPretes) {
        if (!ligneId) continue;
        await tx.demandeBudgetLigne.update({
          where: { id: ligneId },
          data: { ...ligne, statutValidation: "EN_ATTENTE", montantAccorde: null, decideParEmail: null, decideAt: null, motifDecision: null },
        });
      }
      await tx.demandeBudgetProforma.deleteMany({ where: { demandeBudgetId: id } });

      return tx.demandeBudget.update({
        where: { id },
        data: {
          statut: "SOUMISE",
          rejectionReason: null,
          validatedByEmail: null,
          validatedAt: null,
          type: data.type,
          periodeMois: data.type === TypeBudget.MENSUEL ? toPeriodeMois(data.periodeMois) : null,
          departement: data.departement,
          contexteMotivation: data.contexteMotivation,
          montantTotal,
          modePaiement: data.modePaiement,
          // Plus saisis dans le formulaire : absents (undefined) → valeur enregistrée conservée.
          typeDepense: data.typeDepense,
          // Budget mensuel : plus de receveur (chaque ligne porte son département).
          pourLeCompteDe: data.type === TypeBudget.MENSUEL ? null : data.pourLeCompteDe,
          dateLimiteSouhaitee: data.dateLimiteSouhaitee ? new Date(data.dateLimiteSouhaitee) : null,
          bonCommandeId: data.bonCommandeId || undefined,
          lignes: {
            create: lignesPretes.filter((l) => !l.ligneId).map(({ ligne }) => ({ ...ligne, ajouteeParEmail: caps.email, ajouteeParNom: caps.name })),
          },
          proformas: { create: data.proformaIds.map((invoiceId) => ({ invoiceId })) },
        },
        include: { lignes: true },
      });
    }, { maxWait: 10_000, timeout: 60_000 });

    const attachmentRows = await saveTypedDemandeBudgetAttachments(id, formData, { date: new Date(), montant: montantTotal });
    if (attachmentRows.length > 0) {
      await prisma.demandeBudgetAttachment.createMany({ data: attachmentRows });
    }

    for (const invoiceId of data.proformaIds) {
      await journaliserProforma(prisma, invoiceId, "BUDGET_LIE", `Budget ${existing.numero} soumis à nouveau pour cette proforma (${fcfa(montantTotal)})`, { email: caps.email, nom: caps.name }, { demandeBudgetId: id });
    }

    await logBudget(prisma, {
      demandeBudgetId: id,
      action: ActionBudget.RESOUMISSION,
      auteurEmail: caps.email,
      auteurNom: caps.name,
      montant: montantTotal,
      details: [
        `Ancien montant : ${Number(existing.montantTotal).toLocaleString("fr-FR")} FCFA`,
        ...anciensCommentaires.map(
          (c) => `Commentaire « ${c.ligne.designation} » (${c.auteurNom || c.auteurEmail}) : ${c.contenu}`
        ),
      ].join("\n"),
    });

    sendDemandeSoumiseNotification(demande, caps.plafond).catch((err) =>
      console.error("Erreur lors de l'envoi de la notification de re-soumission:", err)
    );

    return NextResponse.json(demande);
  } catch (error) {
    if (error instanceof ResoumissionError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof UploadRejectedError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error(`Erreur lors de la re-soumission de la demande ${id}:`, error);
    const fsMessage = describeFsError(error);
    const message = fsMessage || (error instanceof Error ? error.message : "Erreur interne du serveur");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
