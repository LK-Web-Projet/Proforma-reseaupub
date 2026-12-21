import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { clientDansPortee, filtrePorteeClients } from "@/lib/clientPortee";
import { clePaire, pairesDoublons } from "@/lib/crmFusion";

/**
 * GET /api/clients/doublons/paires — paires de fiches qui se ressemblent (même IFU, téléphone, e-mail, nom
 * ressemblant), dans la portée de l'utilisateur, sans celles marquées « pas un doublon ».
 * POST /api/clients/doublons/paires { aId, bId } — marquer une paire « pas un doublon ».
 * Droit « Fusionner des doublons ».
 */
export async function GET() {
  const droits = await requirePermission("client.fusionner");
  if (droits instanceof NextResponse) return droits;
  try {
    const portee = filtrePorteeClients(droits);
    const [clients, exclues] = await Promise.all([
      prisma.client.findMany({
        where: portee ?? {},
        select: { id: true, nom: true, ifu: true, telephone: true, email: true, contacts: { where: { actif: true }, select: { telephone: true, email: true } } },
      }),
      prisma.clientNonDoublon.findMany({ select: { clientAId: true, clientBId: true } }),
    ]);
    const paires = pairesDoublons(clients, new Set(exclues.map((e) => clePaire(e.clientAId, e.clientBId))));
    // Détail utile pour choisir : étape, type, ville, proformas de chaque fiche.
    const ids = [...new Set(paires.flatMap((p) => [p.a.id, p.b.id]))];
    const details = new Map(
      (
        await prisma.client.findMany({
          where: { id: { in: ids } },
          select: { id: true, statut: true, type: true, ville: true, telephone: true, email: true, createdAt: true, _count: { select: { factures: true, activites: true } } },
        })
      ).map((c) => [c.id, c])
    );
    return NextResponse.json(paires.map((p) => ({ ...p, a: { ...p.a, ...details.get(p.a.id) }, b: { ...p.b, ...details.get(p.b.id) } })));
  } catch (error) {
    console.error("Erreur lors de la recherche des doublons :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

const schema = z.object({ aId: z.string().min(1), bId: z.string().min(1) });

export async function POST(request: Request) {
  const droits = await requirePermission("client.fusionner");
  if (droits instanceof NextResponse) return droits;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success || lu.data.aId === lu.data.bId) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  const [clientAId, clientBId] = [lu.data.aId, lu.data.bId].sort();
  try {
    for (const id of [clientAId, clientBId]) {
      if (!(await clientDansPortee(prisma, droits, id))) return NextResponse.json({ error: "Une des deux fiches n'est pas dans votre portée." }, { status: 403 });
    }
    await prisma.clientNonDoublon.upsert({
      where: { clientAId_clientBId: { clientAId, clientBId } },
      create: { clientAId, clientBId, auteurEmail: droits.email?.toLowerCase() ?? null },
      update: {},
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur lors du marquage « pas un doublon » :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
