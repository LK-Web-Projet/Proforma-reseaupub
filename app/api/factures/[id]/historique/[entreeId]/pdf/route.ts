import { NextResponse } from "next/server";
import type { InvoiceProduit } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { refusHorsPortee } from "@/lib/proformaPortee";
import { generateInvoicePdf } from "@/lib/pdf";
import type { VersionProforma } from "@/lib/proformaVerrou";
import { numeroAvecVersion } from "@/lib/proformaVersion";
import { lireJour } from "@/lib/validiteProforma";

/**
 * GET /api/factures/[id]/historique/[entreeId]/pdf — PDF d'une ancienne version de la proforma, refait
 * à partir de la copie gardée dans l'historique au moment de la modification. Les copies faites avant
 * le 20/12/2026 n'ont pas les conditions de paiement ni l'exonération : celles d'aujourd'hui sont reprises.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; entreeId: string }> }) {
  const droits = await requirePermission("proforma.exporter");
  if (droits instanceof NextResponse) return droits;
  const { id, entreeId } = await params;
  const horsPortee = await refusHorsPortee(droits, id);
  if (horsPortee) return horsPortee;

  try {
    const [facture, entree] = await Promise.all([
      prisma.invoice.findUnique({ where: { id }, include: { client: true, produits: true } }),
      prisma.invoiceHistorique.findFirst({ where: { id: entreeId, invoiceId: id } }),
    ]);
    const v = (entree?.donnees as { versionAvant?: VersionProforma } | null)?.versionAvant;
    if (!facture || !entree || !v) return NextResponse.json({ error: "Ancienne version introuvable." }, { status: 404 });

    const produits = v.lignes.map((l, i) => ({
      id: `v${i}`,
      invoiceId: id,
      productId: "",
      designation: l.designation,
      quantite: l.quantite,
      prixUnitaire: l.prixUnitaire,
      duree: l.duree,
      uniteDuree: l.uniteDuree,
      includeduree: l.includeduree,
      montantTotal: l.montantTotal,
    })) as unknown as InvoiceProduit[];
    const ancienne = {
      ...facture,
      // Copies d’avant les versions : la proforma était alors en v1.
      version: v.version ?? 1,
      objet: v.objet,
      devise: v.devise as typeof facture.devise,
      totalHT: v.totalHT,
      tva: v.tva,
      totalTTC: v.totalTTC,
      isDiscountEnabled: v.remise > 0,
      discountAmount: v.remise,
      discountType: (v.discountType ?? facture.discountType) as typeof facture.discountType,
      discountValue: v.discountValue ?? facture.discountValue,
      paymentConditionPercentage: v.paymentConditionPercentage !== undefined ? v.paymentConditionPercentage : facture.paymentConditionPercentage,
      isTaxExempt: v.isTaxExempt ?? facture.isTaxExempt,
      info: v.info !== undefined ? v.info : facture.info,
      dateValidite: lireJour(v.dateValidite) ?? facture.dateValidite,
      produits,
      // Échéancier de cette version (copies d’avant le 20/12/2026 : celui qui découle de l’acompte).
      echeances: v.echeancier ? v.echeancier.map((t, i) => ({ ...t, ordre: i + 1 })) : undefined,
    } as unknown as Parameters<typeof generateInvoicePdf>[0];

    const { getEntrepriseConfig } = await import("@/lib/entreprise");
    const remplacee = entree.createdAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Porto-Novo" });
    const pdf = await generateInvoicePdf(ancienne, await getEntrepriseConfig(), {
      mention: `Ancienne version, remplacée le ${remplacee}`,
    });
    const nom = `proforma-${numeroAvecVersion(facture.numero, v.version ?? 1)}-ancienne-version.pdf`.replace(/[^\w.-]+/g, "_");
    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nom}"` },
    });
  } catch (error) {
    console.error("Erreur lors du PDF d'une ancienne version de proforma :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
