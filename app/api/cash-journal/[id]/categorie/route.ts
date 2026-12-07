import { NextResponse } from "next/server";
import { z } from "zod";
import { CategorieDepense } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getBudgetCapabilities } from "@/lib/budgetAuth";

const schema = z.object({ categorie: z.nativeEnum(CategorieDepense).nullable() });

/**
 * PATCH /api/cash-journal/[id]/categorie — donner (ou corriger) la catégorie d'une sortie de caisse,
 * pour l'analyse des dépenses : écritures antérieures, ou erreur de saisie. Une dépense de budget
 * dont la ligne a une catégorie garde celle de sa ligne. Seul le classement change : ni montant, ni
 * solde. Droit « Saisir au journal de caisse » ou « Enregistrer les dépenses de budget ».
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caps = await getBudgetCapabilities();
  if (!caps) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  if (!caps.canSaisirCaisse && !caps.canPay) {
    return NextResponse.json({ error: "Réservé aux personnes qui saisissent au journal de caisse." }, { status: 403 });
  }
  const { id } = await params;
  const ecritureId = Number(id);
  if (!Number.isInteger(ecritureId)) return NextResponse.json({ error: "Écriture introuvable." }, { status: 404 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Catégorie inconnue." }, { status: 400 });

  try {
    const ecriture = await prisma.cashJournal.findUnique({
      where: { id: ecritureId },
      select: { id: true, type: true, budgetDepense: { select: { ligne: { select: { designation: true, categorie: true } } } } },
    });
    if (!ecriture) return NextResponse.json({ error: "Écriture introuvable." }, { status: 404 });
    if (ecriture.type !== "DEPENSE") return NextResponse.json({ error: "Seules les sorties de caisse ont une catégorie." }, { status: 400 });
    const ligne = ecriture.budgetDepense?.ligne;
    if (ligne?.categorie) {
      return NextResponse.json(
        { error: `Cette dépense est sur la ligne de budget « ${ligne.designation} » : elle garde la catégorie de sa ligne.` },
        { status: 400 }
      );
    }
    const maj = await prisma.cashJournal.update({ where: { id: ecritureId }, data: { categorie: parsed.data.categorie }, select: { id: true, categorie: true } });
    return NextResponse.json(maj);
  } catch (error) {
    console.error("Erreur lors du classement d'une écriture de caisse :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
