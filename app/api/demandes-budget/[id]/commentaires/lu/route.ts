import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { accesAuBudget, ligneVisible } from "@/lib/budgetPortee";
import { marquerLu } from "@/lib/budgetLecture";

const luSchema = z.object({
  ligneId: z.string().min(1),
  /** Date du dernier message affiché : les messages arrivés après restent non lus. */
  jusqua: z.string().datetime({ offset: true }).optional(),
});

/**
 * POST /api/demandes-budget/[id]/commentaires/lu — la discussion d'une ligne a été ouverte : ses
 * messages ne sont plus signalés comme non lus pour ce compte. Seulement sur une ligne qu'il voit.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;

  const { id } = await params;

  try {
    const validation = luSchema.safeParse(await request.json().catch(() => null));
    if (!validation.success) {
      return NextResponse.json({ error: "Données invalides." }, { status: 400 });
    }
    const { ligneId, jusqua } = validation.data;

    const demande = await prisma.demandeBudget.findUnique({
      where: { id },
      select: {
        requesterEmail: true,
        responsableEmail: true,
        collectif: true,
        departementsInvites: { select: { departementId: true } },
        lignes: { select: { id: true, departementId: true, ajouteeParEmail: true } },
      },
    });
    if (!demande) {
      return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
    }
    const ligne = demande.lignes.find((l) => l.id === ligneId);
    if (!ligne) {
      return NextResponse.json({ error: "Cette ligne n'appartient pas à ce budget." }, { status: 400 });
    }
    if (!accesAuBudget(caps, demande) || !ligneVisible(caps, demande, ligne)) {
      return NextResponse.json({ error: "Accès refusé à cette ligne." }, { status: 403 });
    }

    const luAt = await marquerLu(prisma, ligneId, caps.email, jusqua ? new Date(jusqua) : null);
    return NextResponse.json({ ligneId, luAt: luAt.toISOString() });
  } catch (error) {
    console.error(`Erreur lors de l'enregistrement de la lecture (demande ${id}):`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
