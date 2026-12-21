import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getDroits, peut, requirePermission } from "@/lib/authz";
import { gestionnaireDuCompte } from "@/lib/crmEtapesServeur";

/**
 * GET /api/crm/objectifs?annee=2027 — objectifs mensuels des commerciaux (tous avec le droit « rapports
 * de toute l'équipe », sinon les siens). PUT — fixer les objectifs d'un commercial pour un ou plusieurs
 * mois (droit « Fixer les objectifs ») ; un champ vide retire l'objectif sur ce critère.
 */
export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  const annee = Number(new URL(request.url).searchParams.get("annee")) || new Date().getFullYear();
  try {
    const equipe = peut(droits, "client.rapportsEquipe") || peut(droits, "client.objectifs");
    const moi = equipe ? null : await gestionnaireDuCompte(prisma, droits);
    const objectifs = await prisma.objectifCommercial.findMany({
      where: { annee, ...(equipe ? {} : { gestionnaireId: moi ?? "__aucun__" }) },
      orderBy: [{ gestionnaireId: "asc" }, { mois: "asc" }],
    });
    return NextResponse.json(objectifs.map((o) => ({ ...o, montantVentes: o.montantVentes === null ? null : Number(o.montantVentes) })));
  } catch (error) {
    console.error("Erreur lors de la lecture des objectifs :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}

const entier = z.number().int().min(0).max(100_000).nullable();
const schema = z.object({
  gestionnaireId: z.string().min(1),
  annee: z.number().int().min(2020).max(2100),
  mois: z.array(z.number().int().min(1).max(12)).min(1).max(12),
  montantVentes: z.number().min(0).max(1e12).nullable(),
  nbVentes: entier,
  nbNouveauxClients: entier,
  nbActivites: entier,
});

export async function PUT(request: Request) {
  const droits = await requirePermission("client.objectifs");
  if (droits instanceof NextResponse) return droits;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });
  const { gestionnaireId, annee, mois, ...valeurs } = lu.data;
  try {
    const g = await prisma.gestionnaire.findUnique({ where: { id: gestionnaireId }, select: { id: true } });
    if (!g) return NextResponse.json({ error: "Commercial introuvable." }, { status: 404 });
    const vide = Object.values(valeurs).every((v) => v === null);
    await prisma.$transaction(
      [...new Set(mois)].map((m) =>
        vide
          ? prisma.objectifCommercial.deleteMany({ where: { gestionnaireId, annee, mois: m } })
          : prisma.objectifCommercial.upsert({
              where: { gestionnaireId_annee_mois: { gestionnaireId, annee, mois: m } },
              create: { gestionnaireId, annee, mois: m, ...valeurs },
              update: valeurs,
            })
      )
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur lors de l'enregistrement des objectifs :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
