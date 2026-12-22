import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { refusClientHorsPortee } from "@/lib/clientPortee";
import { CANAUX_OUVERTURE } from "@/lib/crmPreuves";

const schema = z.object({
  canal: z.enum(CANAUX_OUVERTURE),
  numero: z.string().trim().min(4).max(40),
  contactId: z.string().max(100).nullish(),
});

/**
 * POST /api/clients/[id]/ouvertures — trace automatique : l'utilisateur vient d'ouvrir WhatsApp ou de
 * lancer un appel depuis un bouton de l'application (qui, quand, vers quel numéro). Rattachée plus tard
 * à l'activité qui rend compte de l'échange, quand le commercial la note (lib/crmPreuves.ts). Renvoie
 * l'identifiant de la trace.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  const { id } = await params;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  try {
    const horsPortee = await refusClientHorsPortee(droits, id);
    if (horsPortee) return horsPortee;
    const { canal, numero, contactId } = lu.data;
    // Le contact doit être une personne de ce client (sinon on l'ignore).
    const contact = contactId ? await prisma.contactClient.findFirst({ where: { id: contactId, clientId: id }, select: { id: true } }) : null;
    const o = await prisma.ouvertureContact.create({
      data: { clientId: id, canal, numero, contactId: contact?.id ?? null, userId: droits.userId },
      select: { id: true, createdAt: true },
    });
    return NextResponse.json(o, { status: 201 });
  } catch (error) {
    console.error("Erreur lors de l'enregistrement d'une ouverture WhatsApp / appel :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
