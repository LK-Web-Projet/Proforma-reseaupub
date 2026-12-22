import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";

/**
 * GET /api/crm/equipe — comptes actifs qui ont la page Clients : à qui confier une activité, et pour qui
 * afficher « Ma journée ». Indique aussi le commercial relié à chaque compte.
 */
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  try {
    const comptes = await prisma.user.findMany({
      where: { active: true, role: { pages: { some: { page: "client" } } } },
      orderBy: { nom: "asc" },
      select: { id: true, nom: true, email: true, commercial: { select: { id: true, nom: true, prenom: true } } },
    });
    return NextResponse.json(comptes.map((c) => ({ ...c, moi: c.id === droits.userId })));
  } catch (error) {
    console.error("Erreur lors de la lecture de l'équipe :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
