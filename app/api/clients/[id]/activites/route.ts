import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, requirePermission } from "@/lib/authz";
import { refusClientHorsPortee } from "@/lib/clientPortee";
import { schemaNouvelleActivite } from "@/lib/crmActivites";
import { creerActivite, RefusActivite, SELECT_ACTIVITE } from "@/lib/crmActivitesServeur";
import { notifierActiviteAssignee } from "@/lib/crmTachesServeur";

/** GET /api/clients/[id]/activites — activités du client (prévues d'abord, puis les plus récentes). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  const { id } = await params;
  try {
    const horsPortee = await refusClientHorsPortee(droits, id);
    if (horsPortee) return horsPortee;
    const activites = await prisma.activiteCommerciale.findMany({
      where: { clientId: id },
      orderBy: [{ dateDebut: "desc" }],
      take: 300,
      select: SELECT_ACTIVITE,
    });
    return NextResponse.json(activites);
  } catch (error) {
    console.error("Erreur lors de la lecture des activités :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

/**
 * POST /api/clients/[id]/activites — noter ce qui a été fait (appel, note…) ou prévoir une activité
 * (pour soi ou pour un collègue, qui est alors prévenu). Règles : lib/crmActivites.ts.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.activites");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  const lu = schemaNouvelleActivite.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });

  try {
    const horsPortee = await refusClientHorsPortee(droits, id);
    if (horsPortee) return horsPortee;
    const client = await prisma.client.findUnique({ where: { id }, select: { id: true } });
    if (!client) return NextResponse.json({ error: "Client non trouvé" }, { status: 404 });

    const u = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
    const auteur = { userId: droits.userId, email: droits.email, nom: u?.nom ?? null };
    const resultat = await prisma.$transaction((tx) => creerActivite(tx, id, lu.data, auteur));

    await notifierActiviteAssignee(resultat.activite, auteur);
    if (resultat.suite) await notifierActiviteAssignee(resultat.suite, auteur);
    return NextResponse.json(resultat, { status: 201 });
  } catch (error) {
    if (error instanceof RefusActivite) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors de l'enregistrement de l'activité :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
