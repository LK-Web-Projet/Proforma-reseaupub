import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, refusSansMontants } from "@/lib/authz";
import { filtrePorteeProformas } from "@/lib/proformaPortee";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { creancesClients, dettesPrestataires } from "@/lib/comptesTiersServeur";
import { balanceAgeePdf } from "@/lib/pdf/documentsFinanciers";
import { reponsePdf } from "@/lib/pdf/gabarit";

/**
 * GET /api/rapports/comptes-tiers?type=clients|prestataires[&format=pdf[&detail=1]] — ce que les clients
 * doivent, ou ce qui est dû aux prestataires, par ancienneté. Pages Tableau de bord ou Finance ; les
 * créances se limitent aux proformas que l'utilisateur a le droit de voir.
 */
export async function GET(request: NextRequest) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  // Rapport fait de montants : refusé sans « Voir les montants des statistiques ».
  const refusMontants = await refusSansMontants();
  if (refusMontants) return refusMontants;
  if (!droits.pages.includes("dashboard") && !droits.pages.includes("finance")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  const params = request.nextUrl.searchParams;
  try {
    const balance = params.get("type") === "prestataires" ? await dettesPrestataires(prisma) : await creancesClients(prisma, filtrePorteeProformas(droits));
    if (params.get("format") !== "pdf") return NextResponse.json(balance);
    const { octets, nom } = await balanceAgeePdf(await getEntrepriseConfig(), balance, params.get("detail") === "1");
    return reponsePdf(octets, nom);
  } catch (error) {
    console.error("Erreur lors de la balance par ancienneté :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
