import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { nomAppareil } from "@/lib/pushContenu";

const schemaAbonnement = z.object({
  endpoint: z.string().url().max(1000).startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
  /** Ancienne adresse, quand le navigateur a renouvelé l'abonnement (public/sw.js). */
  ancien: z.string().max(1000).nullish(),
});

/** GET /api/push/abonnements — mes appareils qui reçoivent les notifications. */
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  try {
    const appareils = await prisma.abonnementPush.findMany({
      where: { userId: droits.userId },
      orderBy: { utiliseAt: "desc" },
      select: { id: true, endpoint: true, appareil: true, createdAt: true, utiliseAt: true },
    });
    return NextResponse.json({ appareils });
  } catch (error) {
    console.error("Erreur lors de la lecture des appareils :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

/**
 * POST /api/push/abonnements — cet appareil reçoit désormais mes notifications. Un appareil déjà abonné
 * par une autre personne (poste partagé) passe à la personne connectée.
 */
export async function POST(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const lu = schemaAbonnement.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: "Abonnement invalide." }, { status: 400 });
  const { endpoint, keys, ancien } = lu.data;
  const appareil = nomAppareil(request.headers.get("user-agent")).slice(0, 100);
  try {
    if (ancien && ancien !== endpoint) await prisma.abonnementPush.deleteMany({ where: { endpoint: ancien, userId: droits.userId } });
    const a = await prisma.abonnementPush.upsert({
      where: { endpoint },
      create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, userId: droits.userId, appareil },
      update: { p256dh: keys.p256dh, auth: keys.auth, userId: droits.userId, appareil, echecs: 0, utiliseAt: new Date() },
      select: { id: true },
    });
    return NextResponse.json(a, { status: 201 });
  } catch (error) {
    console.error("Erreur lors de l'enregistrement d'un appareil :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

/** DELETE /api/push/abonnements — { endpoint } ou { id } : cet appareil (à moi) ne reçoit plus rien. */
export async function DELETE(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const lu = z
    .object({ endpoint: z.string().max(1000).optional(), id: z.string().max(100).optional() })
    .refine((v) => v.endpoint || v.id)
    .safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  try {
    const { count } = await prisma.abonnementPush.deleteMany({
      where: { userId: droits.userId, ...(lu.data.id ? { id: lu.data.id } : { endpoint: lu.data.endpoint }) },
    });
    return NextResponse.json({ supprimes: count });
  } catch (error) {
    console.error("Erreur lors du retrait d'un appareil :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
