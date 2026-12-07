import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { budgetsDepensables, commandeSelect } from "@/lib/depenses/budgetsDepensables";

/**
 * GET /api/factures/[id]/lignes-depense — de quoi saisir une dépense sur une proforma (fiche
 * proforma, journal de caisse) :
 * - `aBudget` : la campagne a un budget → la dépense DOIT porter sur une de ses lignes accordées
 *   (budgets ouverts, avec le reste de chaque ligne et les bons de commande qu'elle finance) ;
 * - sinon (campagne sans budget) : les bons de commande liés à la proforma et rattachés à aucune
 *   ligne de budget, payables directement depuis la proforma.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const { id } = await params;

  try {
    const { budgets, facturesPrestataires } = await budgetsDepensables(prisma, { proformas: { some: { invoiceId: id } } });

    const commandesSansBudget = budgets.length
      ? []
      : await prisma.commandeFournisseur.findMany({
          where: { ligneBudgetId: null, statut: { in: ["VALIDEE", "LIVREE"] }, proformas: { some: { invoiceId: id } } },
          select: commandeSelect,
          orderBy: { dateCommande: "asc" },
        });

    return NextResponse.json({ aBudget: budgets.length > 0, budgets, commandesSansBudget, facturesPrestataires });
  } catch (error) {
    console.error(`Erreur lors du chargement des lignes de dépense de la proforma ${id}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
