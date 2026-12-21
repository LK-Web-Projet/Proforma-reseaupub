import { NextResponse } from "next/server";
import { getDroits, peut } from "@/lib/authz";
import prisma from "@/lib/prisma";
import { proformaDansPortee } from "@/lib/proformaPortee";
import { lireFactureNormalisee } from "@/lib/factureNormaliseeServeur";

const TAILLE_MAX = 10 * 1024 * 1024;

/**
 * POST /api/factures-normalisees/lire — lit une facture normalisée déposée (FormData : `file`,
 * `invoiceId` facultatif) sans rien enregistrer : informations lues, taux de détection, contrôles
 * (émetteur, proforma, client, montant, TVA, doublon) et proforma désignée par la facture.
 * Droit « Joindre des pièces » ou « Encaisser ». Les mêmes contrôles sont refaits à l'enregistrement.
 */
export async function POST(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("proforma") || !(peut(droits, "proforma.pieces") || peut(droits, "proforma.encaisser"))) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choisissez le fichier de la facture." }, { status: 400 });
  if (file.size > TAILLE_MAX) return NextResponse.json({ error: "Fichier trop lourd (10 Mo au plus)." }, { status: 400 });
  const invoiceId = typeof form?.get("invoiceId") === "string" && form?.get("invoiceId") ? String(form.get("invoiceId")) : null;
  if (invoiceId && !(await proformaDansPortee(prisma, droits, invoiceId))) {
    return NextResponse.json({ error: "Cette proforma n'est pas dans votre portée." }, { status: 403 });
  }

  try {
    const fichier = { octets: new Uint8Array(await file.arrayBuffer()), nom: file.name, type: file.type };
    const peutModifierClient = peut(droits, "client.modifier");
    let resultat = await lireFactureNormalisee(fichier, invoiceId, { peutModifierClient });
    // Proforma désignée par la facture hors de la portée de l'utilisateur : lue sans elle.
    if (!invoiceId && resultat.proformaTrouvee && !(await proformaDansPortee(prisma, droits, resultat.proformaTrouvee.id))) {
      resultat = await lireFactureNormalisee(fichier, null, { chercherProforma: false, peutModifierClient });
    }
    return NextResponse.json(resultat);
  } catch (error) {
    console.error("[facture normalisée] lecture :", error);
    return NextResponse.json({ error: "Lecture de la facture impossible." }, { status: 500 });
  }
}
