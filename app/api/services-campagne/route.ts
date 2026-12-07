import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAllowedPages, requirePermission } from "@/lib/authz";
import { lireServiceCampagne, reponseDoublonService } from "@/lib/servicesCampagneServeur";

/**
 * GET /api/services-campagne — liste des services de campagne, dans l'ordre choisi. Ouverte à tout
 * compte connecté : la fenêtre de validation d'une proforma en a besoin. `?actifs=1` : seulement les
 * actifs. Chaque service porte le nombre de proformas qui l'utilisent.
 */
export async function GET(request: Request) {
  const acces = await getAllowedPages();
  if (acces instanceof NextResponse) return acces;

  try {
    const actifsSeulement = new URL(request.url).searchParams.get("actifs") === "1";
    const services = await prisma.serviceCampagne.findMany({
      where: actifsSeulement ? { actif: true } : undefined,
      orderBy: [{ ordre: "asc" }, { nom: "asc" }],
      include: { _count: { select: { proformas: true } } },
    });
    return NextResponse.json(services.map(({ _count, ...s }) => ({ ...s, nbProformas: _count.proformas })));
  } catch (error) {
    console.error("Erreur lors de la récupération des services de campagne :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

/** POST /api/services-campagne — ajouter un service (nom unique, placé en fin de liste par défaut). */
export async function POST(request: Request) {
  const droits = await requirePermission("parametres.servicesCampagne");
  if (droits instanceof NextResponse) return droits;

  const lu = await lireServiceCampagne(request);
  if (lu instanceof NextResponse) return lu;
  try {
    const dernier = await prisma.serviceCampagne.aggregate({ _max: { ordre: true } });
    const service = await prisma.serviceCampagne.create({
      data: {
        nom: lu.nom,
        description: lu.description,
        ordre: lu.ordre ?? (dernier._max.ordre ?? 0) + 1,
        createdByEmail: droits.email,
      },
    });
    return NextResponse.json(service, { status: 201 });
  } catch (error) {
    const doublon = reponseDoublonService(error);
    if (doublon) return doublon;
    console.error("Erreur lors de la création du service de campagne :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
