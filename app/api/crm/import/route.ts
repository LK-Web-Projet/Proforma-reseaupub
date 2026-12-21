import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { peut, requirePermission, safeCreatedById } from "@/lib/authz";
import { analyserImport, importerProspects, lireTableau } from "@/lib/crmImportServeur";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

const TAILLE_MAX = 5 * 1024 * 1024;

const schemaChoix = z.object({
  ignorer: z.array(z.number().int()).default([]),
  garderDoublons: z.array(z.number().int()).default([]),
  commercialParDefaut: z.string().nullish(),
});

/**
 * POST /api/crm/import (formulaire : fichier, mode = apercu | importer, choix = JSON) — import de prospects
 * depuis Excel ou CSV. « apercu » n'enregistre rien ; « importer » relit le même fichier et crée les
 * lignes prêtes (et les doublons gardés). Droit « Importer des prospects ».
 */
export async function POST(request: Request) {
  const droits = await requirePermission("client.importer");
  if (droits instanceof NextResponse) return droits;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Envoyez le fichier dans un formulaire." }, { status: 400 });
  }
  const fichier = form.get("fichier");
  if (!(fichier instanceof File)) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
  if (fichier.size > TAILLE_MAX) return NextResponse.json({ error: "Fichier trop lourd (5 Mo au plus)." }, { status: 400 });
  if (!/\.(xlsx|xls|csv|ods)$/i.test(fichier.name)) return NextResponse.json({ error: "Formats acceptés : Excel (.xlsx, .xls), CSV, ODS." }, { status: 400 });

  try {
    let tableau: unknown[][];
    try {
      tableau = lireTableau(Buffer.from(await fichier.arrayBuffer()));
    } catch {
      return NextResponse.json({ error: "Fichier illisible : enregistrez-le en Excel (.xlsx) et réessayez." }, { status: 400 });
    }
    if (tableau.length < 2) return NextResponse.json({ error: "Le fichier est vide (une ligne de titres, puis une ligne par prospect)." }, { status: 400 });
    const apercu = await analyserImport(prisma, tableau);
    if (!apercu.colonnes.some((c) => c.champ === "nom")) {
      return NextResponse.json({ error: "Aucune colonne « Nom » reconnue : téléchargez le modèle pour voir les titres attendus.", apercu }, { status: 400 });
    }
    if (form.get("mode") !== "importer") return NextResponse.json({ apercu });

    const choix = schemaChoix.safeParse(JSON.parse(String(form.get("choix") ?? "{}")));
    if (!choix.success) return NextResponse.json({ error: "Choix invalides." }, { status: 400 });
    const auteur = await auteurDepuisUtilisateur(prisma, droits.userId);
    const resultat = await importerProspects(
      prisma,
      apercu,
      choix.data,
      { userId: await safeCreatedById(prisma, droits.userId), email: auteur?.email ?? droits.email, nom: auteur?.nom ?? null },
      { creerEtiquettes: peut(droits, "client.etiquettes"), peutChoisirCommercial: peut(droits, "client.reattribuer") }
    );
    return NextResponse.json({ resultat });
  } catch (error) {
    console.error("Erreur lors de l'import de prospects :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
