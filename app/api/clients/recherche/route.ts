import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { filtrePorteeClients } from "@/lib/clientPortee";

/**
 * GET /api/clients/recherche?q=…&tous=1 — recherche rapide d'un client par nom (15 au plus), pour les
 * listes de choix (agenda, départ d'un contact vers un autre client). Par défaut dans la portée de
 * l'utilisateur ; `tous=1` cherche parmi tous les noms (comme le formulaire de proforma).
 */
export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client") && !droits.pages.includes("proforma")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const portee = url.searchParams.get("tous") === "1" ? null : filtrePorteeClients(droits);
  try {
    const clients = await prisma.client.findMany({
      where: { AND: [q ? { nom: { contains: q, mode: "insensitive" } } : {}, ...(portee ? [portee] : [])] },
      orderBy: { nom: "asc" },
      take: 15,
      select: { id: true, nom: true, type: true, statut: true, ville: true },
    });
    return NextResponse.json(clients);
  } catch (error) {
    console.error("Erreur lors de la recherche de clients :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
