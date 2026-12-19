import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAnyPage } from "@/lib/authz";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { periodeReleve, relevePrestataire } from "@/lib/comptesTiersServeur";
import { releveComptePdf } from "@/lib/pdf/documentsFinanciers";
import { reponsePdf } from "@/lib/pdf/gabarit";

/** GET /api/fournisseurs/[id]/releve?du=&au= — relevé de compte du prestataire (PDF). Page Prestataires ou Finance. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const refus = await requireAnyPage(["fournisseurs", "finance"]);
  if (refus) return refus;
  try {
    const periode = periodeReleve(request.nextUrl.searchParams);
    const releve = await relevePrestataire(prisma, (await params).id, periode);
    if (!releve) return NextResponse.json({ error: "Prestataire introuvable." }, { status: 404 });
    const { octets, nom } = await releveComptePdf(await getEntrepriseConfig(), "prestataire", releve, periode);
    return reponsePdf(octets, nom);
  } catch (error) {
    console.error("Erreur lors du relevé de compte prestataire :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
