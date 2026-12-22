import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, peut } from "@/lib/authz";
import { gestionnaireDuCompte } from "@/lib/crmEtapesServeur";
import { periodeLibre, periodePredefinie, PERIODES, type ClePeriode } from "@/lib/crmRapports";
import { construireRapport, sansMontantsRapport } from "@/lib/crmRapportsServeur";
import { DROIT_MONTANTS_STATS } from "@/lib/permissions";
import { perimetreCommercial } from "@/lib/crmTableauDeBordServeur";

/**
 * GET /api/crm/rapports?periode=mois|moisPrecedent|trimestre|annee|douzeMois (ou du=AAAA-MM-JJ&au=…)
 * &commercial=tous|<id> — rapports du suivi commercial. Avec le droit « rapports de toute l'équipe » :
 * l'équipe entière ou un commercial au choix ; sinon, seulement ses propres chiffres.
 */
export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });

  const url = new URL(request.url);
  const du = url.searchParams.get("du");
  const au = url.searchParams.get("au");
  const cle = (url.searchParams.get("periode") ?? "mois") as ClePeriode;
  const periode = du && au ? periodeLibre(du, au) : periodePredefinie(cle in PERIODES ? cle : "mois");
  if (!periode) return NextResponse.json({ error: "Période invalide (trois ans au plus)." }, { status: 400 });

  const equipe = peut(droits, "client.rapportsEquipe");
  const choix = url.searchParams.get("commercial") || (equipe ? "tous" : "moi");

  try {
    const moi = await gestionnaireDuCompte(prisma, droits);
    const perimetre = await perimetreCommercial(prisma, { equipe, choix, compte: { userId: droits.userId, email: droits.email }, moi });
    if (!perimetre) return NextResponse.json({ error: "Commercial introuvable." }, { status: 404 });

    const [rapport, commerciaux] = await Promise.all([
      construireRapport(prisma, periode, perimetre),
      equipe
        ? prisma.gestionnaire.findMany({ orderBy: [{ actif: "desc" }, { nom: "asc" }], select: { id: true, nom: true, prenom: true, actif: true } })
        : Promise.resolve([]),
    ]);
    return NextResponse.json({
      // Sans « Voir les montants des statistiques » : nombres seulement.
      ...(peut(droits, DROIT_MONTANTS_STATS) ? rapport : sansMontantsRapport(rapport)),
      vue: { equipe, choix: equipe ? choix : "moi", moi, peutFixerObjectifs: peut(droits, "client.objectifs") },
      commerciaux,
    });
  } catch (error) {
    console.error("Erreur lors du calcul des rapports :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
