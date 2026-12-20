import { NextResponse } from "next/server";
import { requireAnyPage } from "@/lib/authz";
import { lireReglesRemise } from "@/lib/remiseProformaServeur";

/**
 * GET /api/remises/regles — règles de la remise encadrée (seuil, plafond, prix baissés comptés), pour
 * que les écrans de proforma préviennent avant l'enregistrement. Le serveur refait le contrôle.
 */
export async function GET() {
  const refus = await requireAnyPage(["proforma"]);
  if (refus) return refus;
  return NextResponse.json(await lireReglesRemise());
}
