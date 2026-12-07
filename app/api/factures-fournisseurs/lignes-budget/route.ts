import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { budgetsPourFacture } from "@/lib/commandeFournisseurSuivi";

/**
 * GET /api/factures-fournisseurs/lignes-budget?factureId=… — budgets auxquels rattacher directement
 * une facture de prestataire interne / externe (sans bon de commande) : tous types, validés
 * entièrement ou partiellement, ouverts ; seulement leurs lignes accordées, avec ce qui reste à
 * engager. `factureId` : facture en cours de modification (son montant n'est pas compté).
 */
export async function GET(request: Request) {
  const refus = await requirePermission("fournisseurs.factureEnregistrer");
  if (refus instanceof NextResponse) return refus;
  try {
    const { searchParams } = new URL(request.url);
    return NextResponse.json(await budgetsPourFacture(prisma, searchParams.get("factureId")));
  } catch (error) {
    console.error("Erreur lors du chargement des budgets pour une facture de prestataire :", error);
    return NextResponse.json({ error: "Impossible de charger les budgets." }, { status: 500 });
  }
}
