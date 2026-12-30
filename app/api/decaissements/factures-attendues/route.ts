import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { compteDecaissement } from "@/lib/decaissements/compte";
import { actionsPossibles, etatPreuve } from "@/lib/decaissements/regles";
import { SELECT_DECAISSEMENT } from "@/lib/decaissements/select";

/**
 * GET /api/decaissements/factures-attendues?fournisseurId= — décaissements payés sur devis à ce
 * prestataire dont la facture n'est pas encore jointe (fiche du prestataire, « Factures attendues »),
 * avec ce que ce compte peut faire (joindre la facture : demandeur, payeur ou comptable).
 */
export async function GET(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const fournisseurId = new URL(request.url).searchParams.get("fournisseurId");
  if (!fournisseurId) return NextResponse.json({ error: "Prestataire manquant." }, { status: 400 });
  try {
    const compte = await compteDecaissement(caps);
    const liste = await prisma.decaissementBudget.findMany({
      where: { fournisseurId, factureAttendue: true, factureFournisseurId: null, statut: "PAYEE" },
      orderBy: { payeAt: "asc" },
      select: SELECT_DECAISSEMENT,
    });
    const maintenant = new Date();
    return NextResponse.json(liste.map((d) => ({ ...d, actions: actionsPossibles(compte, d), etatPreuve: etatPreuve(d, maintenant) })));
  } catch (error) {
    console.error("Erreur lors de la lecture des factures attendues :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
