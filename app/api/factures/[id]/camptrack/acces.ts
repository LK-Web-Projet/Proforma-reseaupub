import { NextResponse } from "next/server";
import { peut, refusDroit, type DroitsServeur } from "@/lib/authz";
import { refusHorsPortee } from "@/lib/proformaPortee";
import prisma from "@/lib/prisma";
import type { AuteurHistorique } from "@/lib/proformaHistoriqueServeur";

/**
 * Accès aux campagnes CampTrack d'une proforma : voir = page Proformas et proforma dans la portée ;
 * créer, renvoyer, joindre = en plus « Valider » ou « Modifier le contenu » (comme le nom de campagne).
 * `droits` : résultat de getDroits() (connexion déjà vérifiée par la route).
 */
export async function accesCamptrack(
  droits: DroitsServeur,
  id: string,
  ecriture: boolean
): Promise<NextResponse | { auteur: AuteurHistorique }> {
  if (!droits.pages.includes("proforma")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  if (ecriture && !peut(droits, "proforma.valider") && !peut(droits, "proforma.modifier")) return refusDroit("proforma.valider");
  const horsPortee = await refusHorsPortee(droits, id);
  if (horsPortee) return horsPortee;
  const utilisateur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
  return { auteur: { email: droits.email, nom: utilisateur?.nom ?? null } };
}
