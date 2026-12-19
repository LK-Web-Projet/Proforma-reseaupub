import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { recalculerSoldesCaisse } from "@/lib/cashJournal";

/**
 * POST /api/cash-journal/recalculate — recalcule les soldes de toutes les caisses, une transaction par
 * caisse (lib/cashJournal.ts, recalculerSoldesCaisse). Droit « Recalculer les soldes ». Renvoie ce qui
 * a changé.
 */
export async function POST() {
  const droitsAcces = await requirePermission("finance.recalculer");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  try {
    const caisses = await prisma.cashRegister.findMany({ select: { id: true }, orderBy: { id: "asc" } });
    const resultats = [];
    for (const { id } of caisses) resultats.push(await prisma.$transaction((tx) => recalculerSoldesCaisse(tx, id)));
    const corrigees = resultats.filter((r) => r.ecrituresCorrigees > 0 || Math.abs(r.soldeApres - r.soldeAvant) > 0.004);
    return NextResponse.json({
      message: corrigees.length === 0 ? "Tous les soldes étaient justes." : `Soldes corrigés sur ${corrigees.length} caisse(s).`,
      corrigees,
    });
  } catch (error) {
    console.error("Erreur lors du recalcul des soldes de caisse :", error);
    return NextResponse.json({ error: "Le recalcul des soldes a échoué." }, { status: 500 });
  }
}
