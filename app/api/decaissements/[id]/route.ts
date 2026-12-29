import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { compteDecaissement } from "@/lib/decaissements/compte";
import { annulerDecaissement, DecaissementError } from "@/lib/decaissements/serveur";

// Actions sur un décaissement (docs/plan-decaissements-budget.md). Étape 2 : annulation par le
// demandeur ; les actions du comptable et de la caisse arrivent à l'étape 3.
const schema = z.object({ action: z.literal("annuler") });

/** POST /api/decaissements/[id] — { action: "annuler" } (demandeur, avant paiement). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const { id } = await params;
  const validation = schema.safeParse(await request.json().catch(() => null));
  if (!validation.success) return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
  try {
    const compte = await compteDecaissement(caps);
    await prisma.$transaction((tx) => annulerDecaissement(tx, compte, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof DecaissementError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error(`Erreur sur le décaissement ${id} :`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
