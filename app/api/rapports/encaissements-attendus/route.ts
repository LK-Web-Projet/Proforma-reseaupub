import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, refusSansMontants } from "@/lib/authz";
import { filtrePorteeProformas } from "@/lib/proformaPortee";
import { encaissementsAttendus } from "@/lib/echeancierServeur";

/**
 * GET /api/rapports/encaissements-attendus — ce qui doit rentrer d'après les échéanciers des proformas
 * validées ou en paiement : en retard, dans les 30 / 60 / 90 jours, au-delà, date à préciser, client
 * par client (en FCFA). Pages Tableau de bord ou Finance ; limité aux proformas que l'utilisateur voit.
 */
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  // Rapport fait de montants : refusé sans « Voir les montants des statistiques ».
  const refusMontants = await refusSansMontants();
  if (refusMontants) return refusMontants;
  if (!droits.pages.includes("dashboard") && !droits.pages.includes("finance")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  try {
    return NextResponse.json(await encaissementsAttendus(prisma, filtrePorteeProformas(droits)));
  } catch (error) {
    console.error("Erreur lors des encaissements attendus :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
