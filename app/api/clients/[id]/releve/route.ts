import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { filtrePorteeProformas } from "@/lib/proformaPortee";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { periodeReleve, releveClient } from "@/lib/comptesTiersServeur";
import { releveComptePdf } from "@/lib/pdf/documentsFinanciers";
import { reponsePdf } from "@/lib/pdf/gabarit";

/** GET /api/clients/[id]/releve?du=&au= — relevé de compte du client (PDF). Page Clients ou Finance. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client") && !droits.pages.includes("finance")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  try {
    const periode = periodeReleve(request.nextUrl.searchParams);
    const releve = await releveClient(prisma, (await params).id, periode, filtrePorteeProformas(droits));
    if (!releve) return NextResponse.json({ error: "Client introuvable." }, { status: 404 });
    const { octets, nom } = await releveComptePdf(await getEntrepriseConfig(), "client", releve, periode);
    return reponsePdf(octets, nom);
  } catch (error) {
    console.error("Erreur lors du relevé de compte client :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
