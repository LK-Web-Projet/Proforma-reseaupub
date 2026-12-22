import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CategorieDepense, OperationType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requirePage, requirePermission } from "@/lib/authz";
import { isErreurCaisse, lockCashRegister, recordCashMovement } from "@/lib/cashJournal";

const schema = z.object({
  cashRegisterId: z.number().int().positive(),
  /** Billets et pièces comptés ; absent pour une banque ou un compte Mobile Money (montant lu sur le relevé). */
  billets: z.record(z.string().regex(/^\d+$/), z.number().int().min(0)).nullish(),
  montantCompte: z.number().min(0).optional(),
  commentaire: z.string().trim().max(1000).nullish(),
  /** Passer l'écart en écriture, pour que le solde de l'application redevienne celui compté. */
  corrigerSolde: z.boolean().optional(),
});

/** GET /api/arretes-caisse — les 100 derniers arrêtés. Page Finance. */
export async function GET() {
  const refus = await requirePage("finance");
  if (refus) return refus;
  return NextResponse.json(
    await prisma.arreteCaisse.findMany({ orderBy: { id: "desc" }, take: 100, include: { cashRegister: { select: { name: true } } } })
  );
}

/**
 * POST /api/arretes-caisse — enregistre un comptage. Le solde de l'application est lu par le serveur, sous
 * verrou, au moment de l'enregistrement. Un écart doit être expliqué ; « corriger le solde » passe une
 * écriture d'écart (droit « Saisir au journal de caisse » en plus).
 */
export async function POST(request: NextRequest) {
  const droits = await requirePermission("finance.arrete");
  if (droits instanceof NextResponse) return droits;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Comptage incomplet." }, { status: 400 });
  const d = parsed.data;
  const billets = d.billets && Object.values(d.billets).some((n) => n > 0) ? d.billets : null;
  const compte = billets ? Object.entries(billets).reduce((s, [v, n]) => s + Number(v) * n, 0) : d.montantCompte;
  if (compte === undefined) return NextResponse.json({ error: "Indiquez l'argent compté." }, { status: 400 });
  if (d.corrigerSolde && !droits.flags.canSaisirCaisse) {
    return NextResponse.json({ error: "Corriger le solde demande le droit « Saisir au journal de caisse »." }, { status: 403 });
  }

  try {
    const auteur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
    const arrete = await prisma.$transaction(async (tx) => {
      const caisse = await lockCashRegister(tx, d.cashRegisterId);
      const ecart = Math.round((compte - caisse.balance) * 100) / 100;
      if (ecart !== 0 && !d.commentaire) return null;
      const derniere = await tx.cashJournal.findFirst({ where: { cashRegisterId: d.cashRegisterId }, orderBy: { id: "desc" }, select: { id: true } });
      const cree = await tx.arreteCaisse.create({
        data: {
          cashRegisterId: d.cashRegisterId,
          soldeTheorique: caisse.balance,
          montantCompte: compte,
          ecart,
          billets: billets ?? undefined,
          commentaire: d.commentaire || null,
          derniereEcritureId: derniere?.id ?? null,
          auteurEmail: droits.email,
          auteurNom: auteur?.nom ?? null,
        },
      });
      if (ecart !== 0 && d.corrigerSolde) {
        await recordCashMovement(tx, {
          cashRegisterId: d.cashRegisterId,
          type: ecart > 0 ? OperationType.RECETTE : OperationType.DEPENSE,
          montant: Math.abs(ecart),
          libelle: `Écart de caisse ${ecart > 0 ? "en plus" : "en moins"} — arrêté n° ${cree.id} : ${d.commentaire}`,
          date_operation: new Date(),
          createdById: droits.userId,
          categorie: CategorieDepense.AUTRE,
        });
      }
      return cree;
    });
    if (!arrete) {
      return NextResponse.json({ error: "Le montant compté est différent du solde de l'application : expliquez l'écart." }, { status: 400 });
    }
    return NextResponse.json(arrete, { status: 201 });
  } catch (error) {
    if (isErreurCaisse(error)) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors de l'arrêté de caisse :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
