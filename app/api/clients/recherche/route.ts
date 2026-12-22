import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { filtrePorteeClients } from "@/lib/clientPortee";

/**
 * GET /api/clients/recherche?q=…&tous=1 — recherche rapide d'un client (30 au plus), pour les listes de
 * choix (agenda, fusion, départ d'un contact vers un autre client). On cherche dans le nom, le
 * téléphone, la ville et le nom des personnes à contacter ; sans texte, les clients qui ont bougé
 * récemment. Par défaut dans la portée de l'utilisateur ; `tous=1` cherche parmi tous les clients.
 */
export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client") && !droits.pages.includes("proforma")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  const portee = url.searchParams.get("tous") === "1" ? null : filtrePorteeClients(droits);
  // Un numéro se cherche sans les espaces ni les points (« 97 00 00 01 » trouve « 97000001 »).
  const chiffres = q.replace(/\D/g, "").slice(-8);
  try {
    const parTelephone: { id: string }[] =
      chiffres.length >= 4
        ? await prisma.$queryRaw`
            SELECT c.id FROM "Client" c
            WHERE regexp_replace(coalesce(c.telephone, ''), '\\D', '', 'g') LIKE ${"%" + chiffres + "%"}
               OR EXISTS (SELECT 1 FROM "ContactClient" k WHERE k."clientId" = c.id
                          AND regexp_replace(coalesce(k.telephone, ''), '\\D', '', 'g') LIKE ${"%" + chiffres + "%"})
            LIMIT 100`
        : [];
    const texte: Prisma.ClientWhereInput | null = q
      ? {
          OR: [
            { nom: { contains: q, mode: "insensitive" } },
            { ville: { contains: q, mode: "insensitive" } },
            { contacts: { some: { nom: { contains: q, mode: "insensitive" } } } },
            ...(parTelephone.length ? [{ id: { in: parTelephone.map((c) => c.id) } }] : []),
          ],
        }
      : null;
    const clients = await prisma.client.findMany({
      where: { AND: [...(texte ? [texte] : []), ...(portee ? [portee] : [])] },
      orderBy: q ? { nom: "asc" } : { statutDepuis: "desc" },
      take: 30,
      select: { id: true, nom: true, type: true, statut: true, ville: true, telephone: true },
    });
    return NextResponse.json(clients);
  } catch (error) {
    console.error("Erreur lors de la recherche de clients :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
