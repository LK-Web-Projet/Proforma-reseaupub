import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ActionBudget, StatutDemandeBudget, StatutLigneBudget } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isSameEmail, refusValidation, requireBudgetUser } from "@/lib/budgetAuth";
import { droitsLigne, PREFIXES_DISCUSSION } from "@/lib/budgetDiscussion";
import { BUDGET_EPSILON, lignesASigner, logBudget, majStatutApresDecision } from "@/lib/budgetSuivi";
import {
  sendBudgetSigneDemandeNotification,
  sendDemandeValideeNotification,
  sendLigneACorrigerNotification,
  sendLigneAjouteeAccordeeNotification,
  sendLigneReduiteNotification,
} from "@/lib/email/demandeBudget";

class DecisionError extends Error {}

const schema = z
  .object({
    decision: z.enum(["ACCORDER", "CORRIGER"]),
    montantAccorde: z.number().positive("Le montant accordé doit être supérieur à 0.").optional(),
    motif: z.string().trim().max(1000).optional(),
  })
  .refine((d) => d.decision !== "CORRIGER" || !!d.motif, { message: "Expliquez ce qu'il faut corriger." });

/**
 * POST /api/demandes-budget/[id]/lignes/[ligneId]/decider — validation d'UNE ligne d'un budget
 * soumis (ou en validation partielle) par un valideur habilité (même matrice que la validation
 * globale, `refusValidation`) :
 *  - ACCORDER : au montant demandé, ou à un montant inférieur (`montantAccorde`, motif obligatoire) —
 *    jamais au-dessus : au-delà, c'est un dépassement. Une ligne ajoutée sur demande n'est jamais
 *    accordée par la personne qui l'a demandée ;
 *  - CORRIGER : la ligne revient à qui l'a saisie (ou son département), qui la modifiera ou la
 *    retirera (PATCH /lignes/[ligneId]). Aussi ouvert au comptable, sauf sur une ligne qu'il a saisie.
 * Les motifs (correction, réduction) s'ajoutent à la discussion de la ligne, où chacun peut répondre,
 * et tous ses participants sont prévenus.
 * Une ligne accordée est dépensable dès que le budget signé est joint (s'il est exigé pour ce type,
 * Paramètres → Rôles) ; le budget passe VALIDEE quand plus aucune ligne n'est en attente ni à
 * corriger ET que ce scan est joint. Sinon il reste en VALIDATION_PARTIELLE.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; ligneId: string }> }
) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;

  const { id, ligneId } = await params;

  try {
    const validation = schema.safeParse(await request.json());
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
    }
    const { decision, montantAccorde, motif } = validation.data;

    const { resultat, demande, ligne, reduction, ajouteeSurDemande, aSigner } = await prisma.$transaction(async (tx) => {
      const demande = await tx.demandeBudget.findUnique({ where: { id }, include: { lignes: true } });
      if (!demande) throw new DecisionError("Demande introuvable.");
      if (demande.statut !== StatutDemandeBudget.SOUMISE && demande.statut !== StatutDemandeBudget.VALIDATION_PARTIELLE) {
        throw new DecisionError("Les lignes ne peuvent être décidées que sur un budget soumis ou en validation partielle.");
      }
      if (decision === "ACCORDER") {
        const refus = refusValidation(caps, demande);
        if (refus) throw new DecisionError(refus);
      }
      // Le scan signé n'est plus exigé pour décider : la DG décide d'abord, le demandeur joint
      // ensuite le budget signé (sans lui, les lignes accordées ne sont pas dépensables).

      const ligne = demande.lignes.find((l) => l.id === ligneId);
      if (!ligne) throw new DecisionError("Cette ligne n'appartient pas à ce budget.");
      // Verrou : deux valideurs ne peuvent pas décider la même ligne en même temps.
      await tx.$queryRaw`SELECT id FROM "DemandeBudgetLigne" WHERE id = ${ligne.id} FOR UPDATE`;
      const actuelle = await tx.demandeBudgetLigne.findUnique({ where: { id: ligne.id }, include: { demandeAjout: true } });
      if (actuelle?.statutValidation !== StatutLigneBudget.EN_ATTENTE) {
        throw new DecisionError("Cette ligne a déjà été décidée.");
      }
      if (decision === "CORRIGER" && !droitsLigne(caps, demande, actuelle).renvoyer) {
        throw new DecisionError("Seuls le valideur du budget et le comptable renvoient une ligne en correction — jamais le comptable qui l'a saisie.");
      }
      if (decision === "ACCORDER" && isSameEmail(actuelle.demandeAjout?.demandeParEmail, caps.email)) {
        throw new DecisionError("Vous avez demandé l'ajout de cette ligne : une autre personne doit en accorder le montant.");
      }

      // Montant relu sous verrou : la ligne a pu être corrigée entre-temps.
      const demandeNum = Number(actuelle.montant);
      let reduction: { demande: number; accorde: number } | null = null;
      if (decision === "ACCORDER") {
        const accorde = montantAccorde ?? demandeNum;
        if (accorde > demandeNum + BUDGET_EPSILON) {
          throw new DecisionError("On ne peut pas accorder plus que le montant demandé : au-delà, passez par un dépassement.");
        }
        const reduit = accorde < demandeNum - BUDGET_EPSILON;
        if (reduit && !motif) throw new DecisionError("Indiquez le motif de la réduction du montant.");
        await tx.demandeBudgetLigne.update({
          where: { id: ligne.id },
          data: {
            statutValidation: StatutLigneBudget.ACCORDEE,
            montantAccorde: reduit ? accorde : null,
            decideParEmail: caps.email,
            decideAt: new Date(),
            motifDecision: reduit ? motif : null,
          },
        });
        if (reduit) {
          reduction = { demande: demandeNum, accorde };
          // Le motif s'ajoute à la discussion de la ligne : chacun peut y répondre.
          await tx.budgetCommentaire.create({
            data: {
              demandeBudgetId: id,
              ligneId: ligne.id,
              auteurEmail: caps.email,
              auteurNom: caps.name,
              contenu: `${PREFIXES_DISCUSSION.REDUCTION} (${accorde.toLocaleString("fr-FR")} FCFA accordés sur ${demandeNum.toLocaleString("fr-FR")} demandés) : ${motif}`,
            },
          });
        }
        await logBudget(tx, {
          demandeBudgetId: id,
          action: ActionBudget.LIGNE_ACCORDEE,
          auteurEmail: caps.email,
          auteurNom: caps.name,
          montant: accorde,
          details: reduit
            ? `${ligne.designation} — accordée ${accorde.toLocaleString("fr-FR")} sur ${demandeNum.toLocaleString("fr-FR")} FCFA demandés : ${motif}`
            : `${ligne.designation} — accordée au montant demandé`,
        });
      } else {
        await tx.demandeBudgetLigne.update({
          where: { id: ligne.id },
          data: {
            statutValidation: StatutLigneBudget.A_CORRIGER,
            montantAccorde: null,
            decideParEmail: caps.email,
            decideAt: new Date(),
            motifDecision: motif,
          },
        });
        // Le motif ouvre (ou complète) la discussion de la ligne : chacun peut y répondre.
        await tx.budgetCommentaire.create({
          data: { demandeBudgetId: id, ligneId: ligne.id, auteurEmail: caps.email, auteurNom: caps.name, contenu: `${PREFIXES_DISCUSSION.CORRECTION}${motif}` },
        });
        await logBudget(tx, {
          demandeBudgetId: id,
          action: ActionBudget.LIGNE_A_CORRIGER,
          auteurEmail: caps.email,
          auteurNom: caps.name,
          montant: demandeNum,
          details: `${ligne.designation} — ${motif}`,
        });
      }

      const resultat = await majStatutApresDecision(tx, id, caps);
      const demandeAJour = await tx.demandeBudget.findUniqueOrThrow({ where: { id }, include: { lignes: true } });
      const ajouteeSurDemande = decision === "ACCORDER" && !!actuelle.demandeAjout;
      return {
        resultat,
        demande: demandeAJour,
        ligne: demandeAJour.lignes.find((l) => l.id === ligne.id) ?? ligne,
        reduction,
        ajouteeSurDemande,
        aSigner: ajouteeSurDemande && (await lignesASigner(tx, demandeAJour)).has(ligne.id),
      };
    }, { maxWait: 10_000, timeout: 30_000 });

    if (decision === "CORRIGER") {
      sendLigneACorrigerNotification(demande, { acteur: caps, ligneId, designation: ligne.designation, motif: motif! }).catch((err) =>
        console.error("Erreur lors de l'envoi de la demande de correction:", err)
      );
    } else if (ajouteeSurDemande) {
      sendLigneAjouteeAccordeeNotification(demande, {
        acteur: caps,
        ligneId,
        designation: ligne.designation,
        accorde: reduction?.accorde ?? Number(ligne.montant),
        motif: reduction ? motif : undefined,
        aSigner,
      }).catch((err) => console.error("Erreur lors de la notification de la ligne ajoutée accordée:", err));
    } else if (reduction) {
      sendLigneReduiteNotification(demande, { acteur: caps, ligneId, designation: ligne.designation, ...reduction, motif: motif! }).catch((err) =>
        console.error("Erreur lors de la notification du montant réduit:", err)
      );
    }
    if (resultat?.devenuValide) {
      sendDemandeValideeNotification(demande, caps).catch((err) => console.error("Erreur lors de l'envoi de la notification de validation:", err));
    }
    if (resultat?.signatureDemandee) {
      sendBudgetSigneDemandeNotification(demande, resultat.signatureDemandee).catch((err) =>
        console.error("Erreur lors de la demande du budget signé:", err)
      );
    }

    return NextResponse.json({ success: true, statut: resultat?.statut });
  } catch (error) {
    if (error instanceof DecisionError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error(`Erreur lors de la décision sur la ligne ${ligneId}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
