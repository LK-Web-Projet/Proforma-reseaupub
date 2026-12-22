import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, peut } from "@/lib/authz";
import { filtrePorteeClients } from "@/lib/clientPortee";
import { momentActivite } from "@/lib/crmActivites";
import { SELECT_ACTIVITE } from "@/lib/crmActivitesServeur";

/**
 * GET /api/crm/agenda?debut=…&fin=…&pour=moi|tous|<userId>&annulees=1 — activités (prévues et faites)
 * d'une période de 62 jours au plus, pour la vue agenda. « tous » et un collègue : droit « Voir tous les
 * clients ». Toujours dans la portée des clients de l'utilisateur.
 */
export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  const url = new URL(request.url);
  const debut = new Date(url.searchParams.get("debut") ?? "");
  const fin = new Date(url.searchParams.get("fin") ?? "");
  if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime()) || fin <= debut || fin.getTime() - debut.getTime() > 62 * 86_400_000) {
    return NextResponse.json({ error: "Période invalide (62 jours au plus)." }, { status: 400 });
  }
  const pour = url.searchParams.get("pour") || "moi";
  if (pour !== "moi" && pour !== droits.userId && !peut(droits, "client.voirTout")) {
    return NextResponse.json({ error: "Vous ne pouvez afficher que votre agenda." }, { status: 403 });
  }
  try {
    const portee = filtrePorteeClients(droits);
    const filtres: Prisma.ActiviteCommercialeWhereInput[] = [
      { dateDebut: { gte: debut, lt: fin } },
      url.searchParams.get("annulees") === "1" ? {} : { statut: { not: "ANNULEE" } },
      pour === "tous" ? {} : { assigneId: pour === "moi" ? droits.userId : pour },
      ...(portee ? [{ client: portee }] : []),
    ];
    const activites = await prisma.activiteCommerciale.findMany({ where: { AND: filtres }, orderBy: { dateDebut: "asc" }, take: 1500, select: SELECT_ACTIVITE });
    const maintenant = new Date();
    return NextResponse.json(activites.map((a) => ({ ...a, moment: a.statut === "PLANIFIEE" ? momentActivite(a.dateDebut, maintenant) : undefined })));
  } catch (error) {
    console.error("Erreur lors de la lecture de l'agenda :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
