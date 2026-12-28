import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { auth } from "@/lib/auth/serveur";
import { fermerSessionsDuCompte } from "@/lib/auth/session";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("fermer"), id: z.string().min(1) }),
  z.object({ action: z.literal("fermer-autres") }),
]);

// POST /api/me/sessions — page Profil : déconnecter un de ses appareils, ou tous sauf celui-ci.
export async function POST(request: NextRequest) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  const { sessionId } = await auth();

  if (lu.data.action === "fermer-autres") {
    const fermees = await fermerSessionsDuCompte(droits.userId, sessionId ?? undefined);
    return NextResponse.json({ fermees });
  }
  if (lu.data.id === sessionId) {
    return NextResponse.json({ error: "C'est l'appareil que vous utilisez : utilisez « Se déconnecter »." }, { status: 400 });
  }
  // Seulement une session de ce compte.
  const { count } = await prisma.sessionUtilisateur.deleteMany({ where: { id: lu.data.id, userId: droits.userId } });
  return NextResponse.json({ fermees: count });
}
