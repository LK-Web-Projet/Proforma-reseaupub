import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, peut } from "@/lib/authz";
import { gestionnaireDuCompte } from "@/lib/crmEtapesServeur";
import { construireTableauDeBord, perimetreCommercial, sansMontantsTableau } from "@/lib/crmTableauDeBordServeur";
import { DROIT_MONTANTS_STATS } from "@/lib/permissions";

/**
 * GET /api/crm/tableau-de-bord?commercial=moi|tous|<id> — tableau de bord commercial (page d'accueil
 * d'un commercial). Ses propres chiffres ; avec le droit « rapports de toute l'équipe », toute
 * l'équipe (par défaut) ou un commercial au choix.
 */
export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });

  const equipe = peut(droits, "client.rapportsEquipe");
  const choix = new URL(request.url).searchParams.get("commercial") || (equipe ? "tous" : "moi");

  try {
    const moi = await gestionnaireDuCompte(prisma, droits);
    const perimetre = await perimetreCommercial(prisma, { equipe, choix, compte: { userId: droits.userId, email: droits.email }, moi });
    if (!perimetre) return NextResponse.json({ error: "Commercial introuvable." }, { status: 404 });

    const [tableau, commerciaux] = await Promise.all([
      construireTableauDeBord(prisma, perimetre),
      equipe
        ? prisma.gestionnaire.findMany({ where: { actif: true }, orderBy: { nom: "asc" }, select: { id: true, nom: true, prenom: true } })
        : Promise.resolve([]),
    ]);
    return NextResponse.json({
      // Sans « Voir les montants des statistiques » : nombres seulement.
      ...(peut(droits, DROIT_MONTANTS_STATS) ? tableau : sansMontantsTableau(tableau)),
      vue: { equipe, choix: equipe ? choix : "moi", moi, peutAgir: peut(droits, "client.activites") },
      commerciaux,
    });
  } catch (error) {
    console.error("Erreur lors du calcul du tableau de bord commercial :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
