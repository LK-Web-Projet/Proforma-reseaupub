import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, peut, requirePermission } from "@/lib/authz";
import { clientDansPortee } from "@/lib/clientPortee";
import { schemaModifActivite } from "@/lib/crmActivites";
import { modifierActivite, peutModifierActivite, RefusActivite, SELECT_ACTIVITE } from "@/lib/crmActivitesServeur";
import { notifierActiviteAssignee } from "@/lib/crmTachesServeur";

/** GET /api/activites/[id] — une activité (pour qui a la page Clients et voit ce client). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  const { id } = await params;
  try {
    const a = await prisma.activiteCommerciale.findUnique({ where: { id }, select: SELECT_ACTIVITE });
    if (!a || !(await clientDansPortee(prisma, droits, a.clientId))) return NextResponse.json({ error: "Activité introuvable." }, { status: 404 });
    return NextResponse.json(a);
  } catch (error) {
    console.error("Erreur lors de la lecture de l'activité :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

/**
 * PATCH /api/activites/[id] — marquer une activité faite (résultat, compte rendu, suite), la décaler, la
 * réassigner ou l'annuler. Réservé à la personne assignée, à celle qui l'a créée, ou à qui voit tous
 * les clients.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.activites");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  const lu = schemaModifActivite.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });

  try {
    const avant = await prisma.activiteCommerciale.findUnique({ where: { id }, select: { clientId: true, assigneId: true, createdById: true } });
    if (!avant) return NextResponse.json({ error: "Activité introuvable." }, { status: 404 });
    const voitTout = peut(droits, "client.voirTout");
    if (!(await clientDansPortee(prisma, droits, avant.clientId)) || !peutModifierActivite(avant, droits.userId, voitTout)) {
      return NextResponse.json({ error: "Seules la personne assignée et celle qui a prévu l'activité peuvent la modifier." }, { status: 403 });
    }

    const u = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
    const auteur = { userId: droits.userId, email: droits.email, nom: u?.nom ?? null };
    const resultat = await prisma.$transaction((tx) => modifierActivite(tx, id, lu.data, auteur));

    if (resultat.activite.assigneId !== avant.assigneId) await notifierActiviteAssignee(resultat.activite, auteur);
    if (resultat.suite) await notifierActiviteAssignee(resultat.suite, auteur);
    return NextResponse.json(resultat);
  } catch (error) {
    if (error instanceof RefusActivite) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors de la modification de l'activité :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
