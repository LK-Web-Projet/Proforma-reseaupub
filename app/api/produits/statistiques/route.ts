import { getDroits, peut } from "@/lib/authz";
import { DROIT_MONTANTS_STATS } from "@/lib/permissions";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { EST_VENTE } from "@/lib/comptesTiersServeur";
import { versFcfa } from "@/lib/devises";

// Mêmes règles que app/api/statistiques/route.ts : ventes réelles, HT, remise de la proforma répartie.

// GET /api/produits/statistiques - Agrégat par produit : quantité vendue, CA réalisé (XOF), nombre de factures
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("produits")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  // Sans « Voir les montants des statistiques » : CA à zéro (quantités et nombre de factures seulement).
  const voitMontants = peut(droits, DROIT_MONTANTS_STATS);
  try {
    const [produits, lignes] = await Promise.all([
      prisma.produit.findMany({ orderBy: { nom: "asc" } }),
      prisma.invoiceProduit.findMany({
        where: { invoice: EST_VENTE },
        select: {
          productId: true,
          invoiceId: true,
          quantite: true,
          montantTotal: true,
          invoice: { select: { devise: true, totalHT: true, isDiscountEnabled: true, discountAmount: true } },
        },
      }),
    ]);

    const parProduit = new Map<string, { quantiteVendue: number; montantTotal: number; factureIds: Set<string> }>();
    for (const ligne of lignes) {
      const { devise, totalHT, isDiscountEnabled, discountAmount } = ligne.invoice;
      const partNette = isDiscountEnabled && Number(totalHT) > 0 ? 1 - Number(discountAmount) / Number(totalHT) : 1;
      const current = parProduit.get(ligne.productId) ?? {
        quantiteVendue: 0,
        montantTotal: 0,
        factureIds: new Set<string>(),
      };
      current.quantiteVendue += ligne.quantite;
      current.montantTotal += versFcfa(Number(ligne.montantTotal) * partNette, devise);
      current.factureIds.add(ligne.invoiceId);
      parProduit.set(ligne.productId, current);
    }

    const resultat = produits.map((produit) => {
      const agg = parProduit.get(produit.id);
      return {
        id: produit.id,
        nom: produit.nom,
        actif: produit.actif,
        prixUnitaire: Number(produit.prixUnitaire),
        quantiteVendue: agg?.quantiteVendue ?? 0,
        montantTotal: voitMontants ? Math.round(agg?.montantTotal ?? 0) : 0,
        nombreFactures: agg?.factureIds.size ?? 0,
      };
    });

    return NextResponse.json(resultat);
  } catch (error) {
    console.error("Erreur lors du calcul des statistiques produits :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
