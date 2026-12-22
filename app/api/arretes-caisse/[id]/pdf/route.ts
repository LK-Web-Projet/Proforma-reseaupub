import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePage } from "@/lib/authz";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { arreteCaissePdf } from "@/lib/pdf/documentsFinanciers";
import { reponsePdf } from "@/lib/pdf/gabarit";

/** GET /api/arretes-caisse/[id]/pdf — procès-verbal de l'arrêté, à signer. Page Finance. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const refus = await requirePage("finance");
  if (refus) return refus;
  const id = Number((await params).id);
  const a = Number.isInteger(id) ? await prisma.arreteCaisse.findUnique({ where: { id }, include: { cashRegister: { select: { name: true } } } }) : null;
  if (!a) return NextResponse.json({ error: "Arrêté introuvable." }, { status: 404 });
  const { octets, nom } = await arreteCaissePdf(await getEntrepriseConfig(), {
    ...a,
    caisse: a.cashRegister.name,
    date: a.createdAt,
    billets: a.billets as Record<string, number> | null,
    auteur: a.auteurNom ?? a.auteurEmail,
  });
  return reponsePdf(octets, nom);
}
