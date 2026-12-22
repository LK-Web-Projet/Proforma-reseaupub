import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { z } from "zod";
import { COULEURS_ETIQUETTE, schemaEtiquette } from "@/lib/crmEtiquettes";

// Sans valeur par défaut : renommer seul ne doit pas remettre la couleur à « gris ».
const schemaModif = z.object({ nom: schemaEtiquette.shape.nom.optional(), couleur: z.enum(COULEURS_ETIQUETTE).optional() });

/** PATCH /api/crm/etiquettes/[id] — renommer ou changer la couleur. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.etiquettes");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  const lu = schemaModif.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });
  try {
    if (lu.data.nom) {
      const homonyme = await prisma.etiquetteClient.findFirst({ where: { nom: { equals: lu.data.nom, mode: "insensitive" }, NOT: { id } }, select: { id: true } });
      if (homonyme) return NextResponse.json({ error: `L'étiquette « ${lu.data.nom} » existe déjà.` }, { status: 409 });
    }
    const e = await prisma.etiquetteClient.update({ where: { id }, data: lu.data, select: { id: true, nom: true, couleur: true } });
    return NextResponse.json(e);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return NextResponse.json({ error: "Étiquette introuvable." }, { status: 404 });
    console.error("Erreur lors de la modification de l'étiquette :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

/** DELETE /api/crm/etiquettes/[id] — retire l'étiquette de tous les clients et la supprime. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.etiquettes");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  try {
    await prisma.etiquetteClient.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return NextResponse.json({ error: "Étiquette introuvable." }, { status: 404 });
    console.error("Erreur lors de la suppression de l'étiquette :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
