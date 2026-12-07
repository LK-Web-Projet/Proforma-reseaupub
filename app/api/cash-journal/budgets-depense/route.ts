import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { budgetsDepensables } from "@/lib/depenses/budgetsDepensables";

/**
 * GET /api/cash-journal/budgets-depense — journal de caisse, « Nouvelle opération » → Dépense → hors
 * campagne → sur un budget : les budgets validés liés à AUCUNE proforma (mensuels, ponctuels…), avec
 * leurs lignes accordées et le reste de chacune. Une dépense de campagne passe par sa proforma.
 * Comptable (enregistrer les dépenses de budget) ou accueil (petites dépenses).
 */
export async function GET() {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  if (!caps.canPay && !caps.canPetiteDepense) {
    return NextResponse.json({ error: "Réservé au comptable habilité à enregistrer les dépenses de budget." }, { status: 403 });
  }
  try {
    const { budgets, facturesPrestataires } = await budgetsDepensables(
      prisma,
      {
        proformas: { none: {} },
        clotureeAt: null,
        statut: { in: ["VALIDEE", "VALIDATION_PARTIELLE", "EN_COURS"] },
      },
      { createdAt: "desc" }
    );
    return NextResponse.json({ budgets, facturesPrestataires });
  } catch (error) {
    console.error("Erreur lors du chargement des budgets dépensables :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
