import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { clientDansPortee } from "@/lib/clientPortee";
import { CHAMPS_FUSION } from "@/lib/crmFusion";
import { apercuFusion, fusionnerClients, RefusFusion } from "@/lib/crmFusionServeur";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

/**
 * GET /api/clients/fusion?a=…&b=… — les deux fiches côte à côte avant une fusion.
 * POST /api/clients/fusion { gardeId, absorbeId, choix } — fusionne la seconde dans la première.
 * Droit « Fusionner des doublons » ; les deux fiches doivent être dans la portée de l'utilisateur.
 */
async function horsPortee(droits: Exclude<Awaited<ReturnType<typeof requirePermission>>, NextResponse>, ids: string[]) {
  for (const id of ids) if (!(await clientDansPortee(prisma, droits, id))) return NextResponse.json({ error: "Une des deux fiches n'est pas dans votre portée." }, { status: 403 });
  return null;
}

export async function GET(request: Request) {
  const droits = await requirePermission("client.fusionner");
  if (droits instanceof NextResponse) return droits;
  const url = new URL(request.url);
  const a = url.searchParams.get("a") ?? "";
  const b = url.searchParams.get("b") ?? "";
  const refus = await horsPortee(droits, [a, b]);
  if (refus) return refus;
  try {
    return NextResponse.json(await apercuFusion(prisma, a, b));
  } catch (error) {
    if (error instanceof RefusFusion) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Erreur lors de l'aperçu de fusion :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

const schema = z.object({
  gardeId: z.string().min(1),
  absorbeId: z.string().min(1),
  choix: z.partialRecord(z.enum(CHAMPS_FUSION), z.enum(["garde", "absorbe"])).default({}),
});

export async function POST(request: Request) {
  const droits = await requirePermission("client.fusionner");
  if (droits instanceof NextResponse) return droits;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: "Demande invalide." }, { status: 400 });
  const { gardeId, absorbeId, choix } = lu.data;
  const refus = await horsPortee(droits, [gardeId, absorbeId]);
  if (refus) return refus;
  try {
    const auteur = await auteurDepuisUtilisateur(prisma, droits.userId);
    const resultat = await prisma.$transaction(
      (tx) => fusionnerClients(tx, gardeId, absorbeId, choix, { email: auteur?.email ?? droits.email, nom: auteur?.nom ?? null }),
      { timeout: 60_000 }
    );
    return NextResponse.json(resultat);
  } catch (error) {
    if (error instanceof RefusFusion) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Erreur lors de la fusion de clients :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
