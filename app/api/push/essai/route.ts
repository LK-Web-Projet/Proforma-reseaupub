import { NextResponse } from "next/server";
import { getDroits } from "@/lib/authz";
import { envoyerEssai, pushDisponible } from "@/lib/push";

/** POST /api/push/essai — envoie une notification d'essai à tous mes appareils abonnés. */
export async function POST() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!pushDisponible()) {
    return NextResponse.json({ error: "Les notifications sur l'appareil ne sont pas encore configurées sur ce serveur." }, { status: 503 });
  }
  try {
    return NextResponse.json(await envoyerEssai(droits.userId));
  } catch (error) {
    console.error("Erreur lors de l'envoi d'un essai :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
