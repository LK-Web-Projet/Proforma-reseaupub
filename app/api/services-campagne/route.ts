import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAllowedPages, requirePermission } from "@/lib/authz";
import { z } from "zod";
import { synchroniserServicesCampagne } from "@/lib/servicesCampagneServeur";

/**
 * GET /api/services-campagne — liste des services de campagne : copie des services de CampTrack (seule
 * source), relue chez CampTrack si elle date de plus de 10 minutes (CampTrack injoignable : la copie
 * sert telle quelle). Ouverte à tout compte connecté : la fenêtre de validation d'une proforma en a
 * besoin. `?actifs=1` : seulement ceux qui existent encore dans CampTrack. Chaque service porte le
 * nombre de proformas qui l'utilisent, et les produits actifs qui lui sont reliés (page Produits).
 */
export async function GET(request: Request) {
  const acces = await getAllowedPages();
  if (acces instanceof NextResponse) return acces;

  try {
    await synchroniserServicesCampagne().catch((error) => console.error("Mise à jour des services depuis CampTrack :", error));
    const actifsSeulement = new URL(request.url).searchParams.get("actifs") === "1";
    const services = await prisma.serviceCampagne.findMany({
      where: actifsSeulement ? { actif: true } : undefined,
      orderBy: { nom: "asc" },
      include: {
        _count: { select: { proformas: true } },
        produits: { where: { actif: true }, select: { id: true, nom: true }, orderBy: { nom: "asc" } },
      },
    });
    return NextResponse.json(services.map(({ _count, ...s }) => ({ ...s, nbProformas: _count.proformas })));
  } catch (error) {
    console.error("Erreur lors de la récupération des services de campagne :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

const reglageSchema = z.object({ id: z.string().min(1), prestatairesParUnite: z.boolean() });

/**
 * PATCH /api/services-campagne — réglage propre à Proforma : nombre de prestataires proposé à la
 * validation, un par unité (tuktuk…) ou à part (flyers). La mise à jour depuis CampTrack ne le touche pas.
 */
export async function PATCH(request: Request) {
  const droits = await requirePermission("parametres.servicesCampagne");
  if (droits instanceof NextResponse) return droits;

  const saisie = reglageSchema.safeParse(await request.json().catch(() => null));
  if (!saisie.success) return NextResponse.json({ error: "Réglage invalide." }, { status: 400 });
  try {
    const service = await prisma.serviceCampagne.update({
      where: { id: saisie.data.id },
      data: { prestatairesParUnite: saisie.data.prestatairesParUnite },
      select: { id: true, prestatairesParUnite: true },
    });
    return NextResponse.json(service);
  } catch {
    return NextResponse.json({ error: "Service introuvable : rechargez la page." }, { status: 404 });
  }
}

/** POST /api/services-campagne — mettre à jour la liste depuis CampTrack tout de suite (Paramètres). */
export async function POST() {
  const droits = await requirePermission("parametres.servicesCampagne");
  if (droits instanceof NextResponse) return droits;

  try {
    const resultat = await synchroniserServicesCampagne(true);
    if (!resultat || !resultat.ok) {
      return NextResponse.json({ error: resultat?.erreur ?? "Mise à jour impossible." }, { status: 502 });
    }
    return NextResponse.json(resultat);
  } catch (error) {
    console.error("Erreur lors de la mise à jour des services depuis CampTrack :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
