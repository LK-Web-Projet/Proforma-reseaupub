import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { annulerEcriture } from "@/lib/annulationEcriture";
import { isErreurCaisse } from "@/lib/cashJournal";

const schema = z.object({ motif: z.string().trim().min(3, "Indiquez le motif de l'annulation.").max(500) });

/**
 * POST /api/cash-journal/[id]/annuler { motif } — annule une écriture de caisse par une contre-écriture
 * (lib/annulationEcriture.ts) : encaissement client, dépense hors budget, recette, transfert. Une dépense
 * de budget s'annule depuis la fiche du budget. Droit « Annuler une écriture ».
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("finance.annuler");
  if (droits instanceof NextResponse) return droits;
  const ecritureId = Number((await params).id);
  if (!Number.isInteger(ecritureId)) return NextResponse.json({ error: "Écriture introuvable." }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Motif manquant." }, { status: 400 });

  try {
    const utilisateur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
    const { contreEcritures } = await prisma.$transaction((tx) =>
      annulerEcriture(tx, { ecritureId, motif: parsed.data.motif, auteur: { userId: droits.userId, email: droits.email, nom: utilisateur?.nom ?? null } })
    );
    return NextResponse.json({ contreEcritures });
  } catch (error) {
    if (isErreurCaisse(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error(`Erreur lors de l'annulation de l'écriture ${ecritureId} :`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
