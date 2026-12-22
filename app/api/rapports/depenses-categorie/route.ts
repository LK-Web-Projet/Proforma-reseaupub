import { refusSansMontants } from "@/lib/authz";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireBudgetUser, isImpliqueBudget } from "@/lib/budgetAuth";
import { periodeRapport } from "@/lib/depensesDepartementServeur";
import { chargerRapportDepensesCategorie } from "@/lib/depensesCategorieServeur";

/**
 * GET /api/rapports/depenses-categorie?from=yyyy-MM&to=yyyy-MM&cashRegisterId=n — toutes les sorties
 * du journal de caisse rangées par catégorie (voir lib/depensesCategorie.ts). Par défaut les 6
 * derniers mois, 24 au plus ; toutes les caisses si aucune n'est donnée. Réservé aux rôles du
 * circuit budget et aux personnes qui saisissent au journal de caisse.
 */
export async function GET(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  // Rapport fait de montants : refusé sans « Voir les montants des statistiques ».
  const refusMontants = await refusSansMontants();
  if (refusMontants) return refusMontants;
  if (!isImpliqueBudget(caps) && !caps.canSaisirCaisse) {
    return NextResponse.json({ error: "Rapport réservé au circuit budget et au journal de caisse." }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const { from, to } = periodeRapport(searchParams.get("from"), searchParams.get("to"));
    const caisse = Number(searchParams.get("cashRegisterId"));
    return NextResponse.json(
      await chargerRapportDepensesCategorie(prisma, from, to, {
        cashRegisterId: Number.isInteger(caisse) && caisse > 0 ? caisse : null,
        // Même droit que pour classer une écriture depuis le journal de caisse.
        peutClasser: caps.canSaisirCaisse || caps.canPay,
      })
    );
  } catch (error) {
    console.error("Erreur lors du rapport des dépenses par catégorie :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
