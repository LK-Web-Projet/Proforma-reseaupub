import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAnyPage } from "@/lib/authz";

/**
 * GET /api/gestionnaires/comptes — comptes utilisateurs actifs, pour relier un commercial à son compte
 * (page Commerciaux). `commercialId` : commercial déjà relié à ce compte, s'il y en a un.
 */
export async function GET() {
  const refus = await requireAnyPage(["commercial"]);
  if (refus) return refus;
  try {
    const comptes = await prisma.user.findMany({
      where: { active: true },
      select: { id: true, nom: true, email: true, role: { select: { nom: true } }, commercial: { select: { id: true } } },
      orderBy: { nom: "asc" },
    });
    return NextResponse.json(
      comptes.map((c) => ({ id: c.id, nom: c.nom, email: c.email, role: c.role.nom, commercialId: c.commercial?.id ?? null }))
    );
  } catch (error) {
    console.error("Erreur lors de la lecture des comptes :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
