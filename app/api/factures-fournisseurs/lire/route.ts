import { NextResponse } from "next/server";
import { peut, requirePermission } from "@/lib/authz";
import { lireFacturePrestataire } from "@/lib/factureNormaliseeServeur";

const TAILLE_MAX = 10 * 1024 * 1024;

/**
 * POST /api/factures-fournisseurs/lire — lit la facture d'un prestataire déposée (FormData : `file`,
 * `fournisseurId` et `commandeId` facultatifs) sans rien enregistrer : informations lues, contrôles
 * (au nom de l'entreprise, doublon, IFU, montant du bon), prestataire reconnu ou ressemblant, bons
 * proposés. Les mêmes contrôles sont refaits à l'enregistrement.
 */
export async function POST(request: Request) {
  const droits = await requirePermission("fournisseurs.factureEnregistrer");
  if (droits instanceof NextResponse) return droits;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ message: "Choisissez le fichier de la facture." }, { status: 400 });
  if (file.size > TAILLE_MAX) return NextResponse.json({ message: "Fichier trop lourd (10 Mo au plus)." }, { status: 400 });
  const texte = (k: string) => (typeof form?.get(k) === "string" && form?.get(k) ? String(form.get(k)) : null);
  try {
    const resultat = await lireFacturePrestataire(
      { octets: new Uint8Array(await file.arrayBuffer()), nom: file.name, type: file.type },
      { fournisseurId: texte("fournisseurId"), commandeId: texte("commandeId"), peutModifierFournisseur: peut(droits, "fournisseurs.modifier") }
    );
    return NextResponse.json(resultat);
  } catch (error) {
    console.error("[facture prestataire] lecture :", error);
    return NextResponse.json({ message: "Lecture de la facture impossible." }, { status: 500 });
  }
}
