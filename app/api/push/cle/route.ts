import { NextResponse } from "next/server";
import { getDroits } from "@/lib/authz";
import { clePubliquePush } from "@/lib/push";

/**
 * GET /api/push/cle — clé publique des notifications sur l'appareil (PWA), lue au moment de l'activation
 * (pas figée à la construction de l'application). `null` : notifications sur l'appareil pas encore
 * configurées sur ce serveur.
 */
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  return NextResponse.json({ cle: clePubliquePush() });
}
