import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { peut, requirePermission } from "@/lib/authz";
import { clientDansPortee } from "@/lib/clientPortee";
import { peutModifierActivite } from "@/lib/crmActivitesServeur";
import { acceptePreuve, MAX_PREUVES_PAR_ACTIVITE, refusPreuve } from "@/lib/crmPreuves";
import { rangerPreuve, RefusFichier } from "@/lib/stockagePrive";

/**
 * POST /api/activites/[id]/preuves — joindre à une activité faite une ou plusieurs captures d'écran ou
 * photos de l'échange (3 au plus par activité, 8 Mo chacune). Mêmes personnes que pour modifier
 * l'activité. Les fichiers sont rangés hors du site public (lib/stockagePrive.ts). Une capture jointe
 * ne se retire pas : c'est une preuve.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.activites");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  try {
    const a = await prisma.activiteCommerciale.findUnique({
      where: { id },
      select: { clientId: true, type: true, statut: true, assigneId: true, createdById: true, _count: { select: { preuves: true } } },
    });
    if (!a) return NextResponse.json({ error: "Activité introuvable." }, { status: 404 });
    if (!(await clientDansPortee(prisma, droits, a.clientId)) || !peutModifierActivite(a, droits.userId, peut(droits, "client.voirTout"))) {
      return NextResponse.json({ error: "Seules la personne assignée et celle qui a noté l'activité peuvent y joindre une capture." }, { status: 403 });
    }
    if (a.statut !== "FAITE" || !acceptePreuve(a.type)) {
      return NextResponse.json({ error: "Une capture se joint à un échange fait (pas à une note ni à une activité prévue)." }, { status: 400 });
    }
    const fichiers = (await request.formData()).getAll("fichiers").filter((f): f is File => f instanceof File);
    if (fichiers.length === 0) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
    if (a._count.preuves + fichiers.length > MAX_PREUVES_PAR_ACTIVITE) {
      return NextResponse.json({ error: `${MAX_PREUVES_PAR_ACTIVITE} captures au plus par activité.` }, { status: 400 });
    }
    for (const f of fichiers) {
      const refus = refusPreuve({ name: f.name, size: f.size });
      if (refus) return NextResponse.json({ error: refus }, { status: 400 });
    }
    const creees = [];
    for (const f of fichiers) {
      const r = await rangerPreuve(f, a.clientId);
      creees.push(
        await prisma.preuveActivite.create({
          data: { activiteId: id, ...r, auteurId: droits.userId },
          select: { id: true, nomFichier: true, typeFichier: true, createdAt: true },
        })
      );
    }
    return NextResponse.json(creees, { status: 201 });
  } catch (error) {
    if (error instanceof RefusFichier) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors de l'ajout d'une capture :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
