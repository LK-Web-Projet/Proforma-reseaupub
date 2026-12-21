import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, requirePermission } from "@/lib/authz";
import { schemaEtiquette } from "@/lib/crmEtiquettes";

/** GET /api/crm/etiquettes — toutes les étiquettes, avec le nombre de clients de chacune. */
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  try {
    const etiquettes = await prisma.etiquetteClient.findMany({
      orderBy: { nom: "asc" },
      select: { id: true, nom: true, couleur: true, _count: { select: { clients: true } } },
    });
    return NextResponse.json(etiquettes.map(({ _count, ...e }) => ({ ...e, nbClients: _count.clients })));
  } catch (error) {
    console.error("Erreur lors de la lecture des étiquettes :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

/** POST /api/crm/etiquettes — nouvelle étiquette (droit « Créer et gérer les étiquettes »). */
export async function POST(request: Request) {
  const droits = await requirePermission("client.etiquettes");
  if (droits instanceof NextResponse) return droits;
  const lu = schemaEtiquette.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });
  try {
    const existe = await prisma.etiquetteClient.findFirst({ where: { nom: { equals: lu.data.nom, mode: "insensitive" } }, select: { id: true } });
    if (existe) return NextResponse.json({ error: `L'étiquette « ${lu.data.nom} » existe déjà.` }, { status: 409 });
    const e = await prisma.etiquetteClient.create({ data: lu.data, select: { id: true, nom: true, couleur: true } });
    return NextResponse.json(e, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Cette étiquette existe déjà." }, { status: 409 });
    }
    console.error("Erreur lors de la création de l'étiquette :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
