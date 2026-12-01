import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ActionBudget } from "@prisma/client";
import prisma from "@/lib/prisma";
import { retourEnPreparation } from "@/lib/budgetCollectifServeur";
import { logBudget, refuserDemandesLignesEnAttente, verrouillerBudget } from "@/lib/budgetSuivi";
import { requireBudgetUser, refusValidation } from "@/lib/budgetAuth";
import { sendDemandeRejeteeNotification } from "@/lib/email/demandeBudget";

const rejeterSchema = z.object({
  motif: z.string().trim().min(1, "Le motif du rejet est requis."),
});

class RejetError extends Error {}

/**
 * POST /api/demandes-budget/[id]/rejeter — rejette un budget soumis ou en validation partielle (même
 * matrice que la validation), sauf s'il a des dépenses ou s'il a déjà été entièrement validé (il n'est
 * alors en validation partielle que pour une ligne ajoutée : on décide cette ligne).
 * Budget individuel → REJETEE, à corriger puis soumettre à nouveau. Budget collectif → il revient en
 * préparation avec ses lignes, leurs auteurs et leurs discussions.
 */

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;

  const { id } = await params;

  try {
    const body = await request.json();
    const validation = rejeterSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Le motif du rejet est requis." }, { status: 400 });
    }

    const existing = await prisma.demandeBudget.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
    }
    if (existing.statut !== "SOUMISE" && existing.statut !== "VALIDATION_PARTIELLE") {
      return NextResponse.json({ error: "Seule une demande soumise ou en validation partielle peut être rejetée." }, { status: 400 });
    }
    const DEJA_VALIDE = "Ce budget a déjà été validé : il ne peut plus être rejeté. Décidez la ligne ajoutée (accorder, ajuster ou demander une correction).";
    if (existing.validatedAt) {
      return NextResponse.json({ error: DEJA_VALIDE }, { status: 400 });
    }
    // En validation partielle, des lignes accordées ont pu être dépensées : on ne rejette plus tout.
    const depensesActives = await prisma.budgetDepense.count({ where: { demandeBudgetId: id, annuleeAt: null } });
    if (depensesActives > 0) {
      return NextResponse.json(
        { error: "Des dépenses ont déjà été enregistrées sur les lignes accordées : le budget ne peut plus être rejeté. Clôturez-le plutôt." },
        { status: 400 }
      );
    }

    // Même matrice que la validation : qui peut valider peut rejeter.
    const refus = refusValidation(caps, existing);
    if (refus) {
      return NextResponse.json({ error: refus }, { status: 403 });
    }

    const demande = await prisma.$transaction(async (tx) => {
      // Relu sous verrou : une validation ou une dépense simultanée n'est pas écrasée.
      await tx.$queryRaw`SELECT id FROM "DemandeBudgetLigne" WHERE "demandeBudgetId" = ${id} FOR UPDATE`;
      await verrouillerBudget(tx, id);
      const actuelle = await tx.demandeBudget.findUniqueOrThrow({ where: { id }, include: { _count: { select: { depenses: { where: { annuleeAt: null } } } } } });
      if (actuelle.validatedAt) throw new RejetError(DEJA_VALIDE);
      if ((actuelle.statut !== "SOUMISE" && actuelle.statut !== "VALIDATION_PARTIELLE") || actuelle._count.depenses > 0) {
        throw new RejetError("Ce budget vient de changer : rechargez la page.");
      }
      if (actuelle.collectif) return retourEnPreparation(tx, caps, id, { rejet: validation.data.motif });
      const updated = await tx.demandeBudget.update({
        where: { id },
        data: {
          statut: "REJETEE",
          validatedByEmail: caps.email,
          validatedAt: new Date(),
          rejectionReason: validation.data.motif,
        },
        include: { lignes: true },
      });
      await logBudget(tx, {
        demandeBudgetId: id,
        action: ActionBudget.REJET,
        auteurEmail: caps.email,
        auteurNom: caps.name,
        details: validation.data.motif,
      });
      await refuserDemandesLignesEnAttente(tx, id, caps.email, "Budget rejeté : ajoutez la ligne en le corrigeant");
      return updated;
    }, { maxWait: 10_000, timeout: 30_000 });

    sendDemandeRejeteeNotification(demande, caps).catch((err) =>
      console.error("Erreur lors de l'envoi de la notification de rejet:", err)
    );

    return NextResponse.json(demande);
  } catch (error) {
    if (error instanceof RejetError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error(`Erreur lors du rejet de la demande ${id}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
