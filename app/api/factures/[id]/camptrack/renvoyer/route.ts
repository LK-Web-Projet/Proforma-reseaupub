import { NextRequest, NextResponse } from "next/server";
import { getDroits } from "@/lib/authz";
import prisma from "@/lib/prisma";
import { envoyerFiches, messageBilan } from "@/lib/campagnesCamptrackServeur";
import { accesCamptrack } from "../acces";

/**
 * POST /api/factures/:id/camptrack/renvoyer — renvoie tout de suite les campagnes pas encore reçues par
 * CampTrack (en attente ou refusées). `{ id }` : une seule fiche, même déjà envoyée (CampTrack met à
 * jour la campagne si elle est encore planifiée, sans jamais en créer une deuxième).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const acces = await accesCamptrack(droits, id, true);
  if (acces instanceof NextResponse) return acces;

  const corps = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const ficheId = typeof corps?.id === "string" ? corps.id : null;
  const fiches = await prisma.envoiCampagneCamptrack.findMany({
    where: { invoiceId: id, ...(ficheId ? { id: ficheId } : { etat: { not: "ENVOYEE" } }) },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (fiches.length === 0) return NextResponse.json({ error: ficheId ? "Campagne introuvable." : "Rien à renvoyer : toutes les campagnes sont dans CampTrack." }, { status: 400 });

  const bilan = await envoyerFiches(fiches.map((f) => f.id));
  return NextResponse.json({ ...bilan, message: messageBilan(bilan) });
}
