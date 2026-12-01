import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePage } from "@/lib/authz";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { creerDemandeLigne, DemandeLigneError, demandeLigneSchema } from "@/lib/budgetDemandeLigneServeur";
import { sendDemandeLigneNotification } from "@/lib/email/demandeBudget";

/**
 * POST /api/demandes-budget/[id]/demandes-lignes — demande l'ajout d'une ligne oubliée à un budget
 * déjà soumis ou validé (règles : refusDemanderLigne, lib/budgetDiscussion.ts). Les comptables, les
 * valideurs et les personnes concernées sont prévenus.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const refusPage = await requirePage("budget");
  if (refusPage) return refusPage;
  const { id } = await params;

  try {
    const v = demandeLigneSchema.safeParse(await request.json());
    if (!v.success) return NextResponse.json({ error: v.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
    const { demandeLigne, demande } = await prisma.$transaction((tx) => creerDemandeLigne(tx, caps, id, v.data), { maxWait: 10_000, timeout: 30_000 });

    sendDemandeLigneNotification(demande, demandeLigne).catch((err) => console.error("Erreur lors de la notification d'une nouvelle ligne demandée:", err));
    return NextResponse.json(demandeLigne, { status: 201 });
  } catch (error) {
    if (error instanceof DemandeLigneError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error(`Erreur lors de la demande d'une nouvelle ligne sur le budget ${id}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
