import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { droitsLigne, PREFIXES_DISCUSSION } from "@/lib/budgetDiscussion";
import { sendCommentaireLigneNotification } from "@/lib/email/demandeBudget";
import { marquerLu } from "@/lib/budgetLecture";

const commentaireSchema = z.object({
  ligneId: z.string().min(1),
  contenu: z.string().trim().min(1, "Le commentaire est vide.").max(2000, "Commentaire trop long (2000 caractères max)."),
  /** « Demander à modifier » : sa ligne soumise, que le valideur ou le comptable peut renvoyer en correction. */
  demandeModification: z.boolean().optional(),
});

/**
 * POST /api/demandes-budget/[id]/commentaires — commentaire sur une ligne du budget, à toutes les
 * étapes (préparation comprise). Ouvrir la discussion et y répondre : valideurs, comptable et
 * personnes concernées par la ligne, si elles la voient (droitsLigne, la même règle que l'écran).
 * Tous les autres participants de la ligne sont prévenus, au premier message comme aux réponses.
 * Les commentaires ne sont ni modifiables ni supprimables (trace). Écrire vaut lecture de la
 * discussion (lib/budgetLecture.ts).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;

  const { id } = await params;

  try {
    const validation = commentaireSchema.safeParse(await request.json());
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
    }
    const { ligneId, contenu, demandeModification } = validation.data;

    const demande = await prisma.demandeBudget.findUnique({ where: { id }, include: { lignes: true } });
    if (!demande) {
      return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
    }
    const ligne = demande.lignes.find((l) => l.id === ligneId);
    if (!ligne) {
      return NextResponse.json({ error: "Cette ligne n'appartient pas à ce budget." }, { status: 400 });
    }

    const droits = droitsLigne(caps, demande, ligne);
    if (!droits.commenter) {
      return NextResponse.json({ error: "Vous ne pouvez pas commenter cette ligne." }, { status: 403 });
    }
    if (demandeModification && !droits.demanderModification) {
      return NextResponse.json({ error: "La modification de cette ligne ne peut pas être demandée : elle n'est plus en attente de validation, ou vous n'êtes pas concerné." }, { status: 400 });
    }

    const filOuvert = (await prisma.budgetCommentaire.count({ where: { ligneId } })) > 0;
    const commentaire = await prisma.budgetCommentaire.create({
      data: {
        demandeBudgetId: id,
        ligneId,
        auteurEmail: caps.email,
        auteurNom: caps.name,
        contenu: demandeModification ? `${PREFIXES_DISCUSSION.DEMANDE_MODIFICATION}${contenu}` : contenu,
      },
    });
    // Celui qui écrit a lu la discussion jusqu'à son message.
    await marquerLu(prisma, ligneId, caps.email, commentaire.createdAt);

    sendCommentaireLigneNotification(demande, {
      acteur: caps,
      ligneId,
      designation: ligne.designation,
      contenu,
      nature: demandeModification ? "DEMANDE_MODIFICATION" : filOuvert ? "REPONSE" : "COMMENTAIRE",
    }).catch((err) => console.error("Erreur lors de l'envoi de la notification de commentaire:", err));

    return NextResponse.json(commentaire, { status: 201 });
  } catch (error) {
    console.error(`Erreur lors de l'ajout d'un commentaire sur la demande ${id}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
