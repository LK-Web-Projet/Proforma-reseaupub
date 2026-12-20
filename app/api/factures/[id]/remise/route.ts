import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { verrouillerProforma } from "@/lib/annulationEcriture";
import { notifierDecisionRemise } from "@/lib/remiseProformaServeur";
import { pourcent } from "@/lib/remiseProforma";

const schema = z.object({
  decision: z.enum(["ACCORDER", "REFUSER"], { message: "Décision inconnue." }),
  commentaire: z.string().trim().max(500).optional(),
});

/**
 * POST /api/factures/[id]/remise — accorder ou refuser une remise au-dessus du seuil (droit
 * « Approuver les remises »). Un refus demande un commentaire. Une fois accordée, la proforma peut être
 * envoyée et validée ; une remise plus forte ensuite redemandera un accord.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("proforma.approuverRemise");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;

  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });
  const { decision, commentaire } = lu.data;
  if (decision === "REFUSER" && (commentaire ?? "").length < 3) {
    return NextResponse.json({ error: "Indiquez pourquoi la remise est refusée." }, { status: 400 });
  }

  const utilisateur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
  const decideur = utilisateur?.nom ?? droits.email;
  const accordee = decision === "ACCORDER";

  try {
    const p = await prisma.$transaction(async (tx) => {
      await verrouillerProforma(tx, id);
      const actuelle = await tx.invoice.findUnique({ where: { id }, select: { remiseAccord: true, remiseTaux: true } });
      if (!actuelle) throw new Error("introuvable");
      if (actuelle.remiseAccord !== "EN_ATTENTE") throw new Error("pas-en-attente");
      const maj = await tx.invoice.update({
        where: { id },
        data: {
          remiseAccord: accordee ? "ACCORDEE" : "REFUSEE",
          remiseAccordTaux: accordee ? actuelle.remiseTaux : null,
          remiseDecidePar: decideur,
          remiseDecideLe: new Date(),
          remiseDecisionCommentaire: commentaire || null,
        },
        include: { client: { select: { nom: true } } },
      });
      await journaliserProforma(
        tx,
        id,
        "REMISE",
        `Remise de ${pourcent(Number(maj.remiseTaux) || 0)} ${accordee ? "accordée" : "refusée"}${commentaire ? ` — ${commentaire}` : ""}`,
        { email: droits.email, nom: utilisateur?.nom ?? null },
        { decision, taux: Number(maj.remiseTaux) }
      );
      return maj;
    });
    await notifierDecisionRemise(p, accordee, decideur, commentaire || null).catch((e) => console.error("[remise] notification :", e));
    return NextResponse.json({ remiseAccord: p.remiseAccord });
  } catch (e) {
    if (e instanceof Error && e.message === "introuvable") return NextResponse.json({ error: "Proforma introuvable." }, { status: 404 });
    if (e instanceof Error && e.message === "pas-en-attente") {
      return NextResponse.json({ error: "Cette remise n'attend pas (ou plus) d'accord." }, { status: 409 });
    }
    console.error("Erreur décision remise :", e);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
