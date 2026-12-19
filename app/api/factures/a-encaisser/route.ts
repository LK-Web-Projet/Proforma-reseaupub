import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { ENCAISSEMENT_ACTIF } from "@/lib/annulationEcriture";
import { Prisma } from "@prisma/client";
import { requirePermission } from "@/lib/authz";
import { filtrePorteeProformas } from "@/lib/proformaPortee";

/**
 * GET /api/factures/a-encaisser[?id=<proforma>] — proformas qui ont encore un reste à payer (hors
 * annulées et archivées), dans la portée de l'utilisateur, avec leurs factures normalisées : de quoi
 * enregistrer un encaissement (journal de caisse, fiche proforma). Droit « Enregistrer un encaissement ».
 */
export async function GET(request: Request) {
  const droits = await requirePermission("proforma.encaisser");
  if (droits instanceof NextResponse) return droits;
  const id = new URL(request.url).searchParams.get("id");
  const portee = filtrePorteeProformas(droits);
  const where: Prisma.InvoiceWhereInput = {
    ...(id ? { id } : {}),
    resteAPayer: { gt: 0 },
    statut: { notIn: ["Annuler", "Archiver"] },
  };
  try {
    const proformas = await prisma.invoice.findMany({
      where: portee ? { AND: [where, portee] } : where,
      orderBy: { dateCreation: "desc" },
      select: {
        id: true,
        numero: true,
        objet: true,
        statut: true,
        devise: true,
        totalTTC: true,
        resteAPayer: true,
        client: { select: { nom: true } },
        _count: { select: { paiements: { where: ENCAISSEMENT_ACTIF } } },
        documents: {
          where: { type: "FACTURE_NORMALISEE" },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            numeroFacture: true,
            montant: true,
            dateEmission: true,
            precision: true,
            fileName: true,
            url: true,
            encaissements: { where: ENCAISSEMENT_ACTIF, select: { montant: true } },
          },
        },
      },
    });
    return NextResponse.json(
      proformas.map(({ _count, documents, ...p }) => ({
        ...p,
        totalTTC: Number(p.totalTTC),
        resteAPayer: Number(p.resteAPayer),
        nbEncaissements: _count.paiements,
        factures: documents.map(({ encaissements, ...d }) => ({
          ...d,
          montant: d.montant === null ? null : Number(d.montant),
          dejaEncaisse: encaissements.reduce((s, e) => s + Number(e.montant), 0),
        })),
      }))
    );
  } catch (error) {
    console.error("Erreur lors du chargement des proformas à encaisser :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
