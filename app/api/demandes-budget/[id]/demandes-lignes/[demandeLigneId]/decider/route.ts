import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePage } from "@/lib/authz";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { deciderDemandeLigne, decisionDemandeLigneSchema, DemandeLigneError } from "@/lib/budgetDemandeLigneServeur";
import { lignesASigner } from "@/lib/budgetSuivi";
import { sendDemandeLigneDecisionNotification, sendDemandeValideeNotification, sendBudgetSigneDemandeNotification } from "@/lib/email/demandeBudget";

/**
 * POST /api/demandes-budget/[id]/demandes-lignes/[demandeLigneId]/decider — le comptable ou
 * l'administrateur accepte (la ligne est créée) ou refuse (motif) une nouvelle ligne demandée, jamais
 * par son auteur. `accorder` accorde aussi le montant, si ce compte peut valider le budget.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; demandeLigneId: string }> }
) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const refusPage = await requirePage("budget");
  if (refusPage) return refusPage;
  const { id, demandeLigneId } = await params;

  try {
    const v = decisionDemandeLigneSchema.safeParse(await request.json());
    if (!v.success) return NextResponse.json({ error: v.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
    const r = await prisma.$transaction(async (tx) => {
      const decision = await deciderDemandeLigne(tx, caps, id, demandeLigneId, v.data);
      const demande = await tx.demandeBudget.findUniqueOrThrow({ where: { id }, include: { lignes: true } });
      const aSigner = !!decision.ligneId && (await lignesASigner(tx, demande)).has(decision.ligneId);
      return { ...decision, demande, aSigner };
    }, { maxWait: 10_000, timeout: 30_000 });

    sendDemandeLigneDecisionNotification(r.demande, r.demandeLigne, {
      acteur: caps,
      ligneId: r.ligneId,
      accordee: r.accordee,
      motifRefus: r.demandeLigne.motifRefus,
      aSigner: r.aSigner,
    }).catch((err) => console.error("Erreur lors de la notification de la réponse à une nouvelle ligne demandée:", err));
    if (r.resultat?.devenuValide) {
      sendDemandeValideeNotification(r.demande, caps).catch((err) => console.error("Erreur lors de l'envoi de la notification de validation:", err));
    }
    if (r.resultat?.signatureDemandee) {
      sendBudgetSigneDemandeNotification(r.demande, r.resultat.signatureDemandee).catch((err) => console.error("Erreur lors de la demande du budget signé:", err));
    }
    return NextResponse.json({ demandeLigne: r.demandeLigne, ligneId: r.ligneId, accordee: r.accordee, statut: r.demande.statut });
  } catch (error) {
    if (error instanceof DemandeLigneError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error(`Erreur lors de la réponse à la demande de ligne ${demandeLigneId}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
