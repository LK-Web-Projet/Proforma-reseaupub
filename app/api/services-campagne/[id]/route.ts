import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { lireServiceCampagne, reponseDoublonService } from "@/lib/servicesCampagneServeur";

/** PUT /api/services-campagne/[id] — renommer un service, changer sa description ou sa place. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("parametres.servicesCampagne");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;

  const lu = await lireServiceCampagne(request);
  if (lu instanceof NextResponse) return lu;
  try {
    const service = await prisma.serviceCampagne.update({
      where: { id },
      data: { nom: lu.nom, description: lu.description, ...(lu.ordre !== undefined ? { ordre: lu.ordre } : {}) },
    });
    return NextResponse.json(service);
  } catch (error) {
    const doublon = reponseDoublonService(error);
    if (doublon) return doublon;
    console.error("Erreur lors de la modification du service de campagne :", error);
    return NextResponse.json({ error: "Service introuvable ou erreur du serveur." }, { status: 500 });
  }
}

/** PATCH /api/services-campagne/[id] — activer ou désactiver (un service inactif n'est plus proposé). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("parametres.servicesCampagne");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;

  const validation = z.object({ actif: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!validation.success) return NextResponse.json({ error: "Le champ actif (oui/non) est requis." }, { status: 400 });
  const service = await prisma.serviceCampagne.update({ where: { id }, data: { actif: validation.data.actif } }).catch(() => null);
  if (!service) return NextResponse.json({ error: "Service introuvable." }, { status: 404 });
  return NextResponse.json(service);
}

/** DELETE /api/services-campagne/[id] — seulement un service jamais utilisé ; sinon, le désactiver. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("parametres.servicesCampagne");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;

  const service = await prisma.serviceCampagne.findUnique({ where: { id }, include: { _count: { select: { proformas: true } } } });
  if (!service) return NextResponse.json({ error: "Service introuvable." }, { status: 404 });
  if (service._count.proformas > 0) {
    return NextResponse.json(
      { error: `Ce service est utilisé par ${service._count.proformas} proforma(s) : désactivez-le plutôt.` },
      { status: 409 }
    );
  }
  await prisma.serviceCampagne.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
