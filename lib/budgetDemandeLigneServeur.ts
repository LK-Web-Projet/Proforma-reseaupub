import { ActionBudget, CategorieDepense, Prisma, StatutDemandeBudget, StatutDemandeLigne, StatutLigneBudget } from "@prisma/client";
import { z } from "zod";
import type { BudgetCapabilities } from "@/lib/budgetAuth";
import { refusAccorderNouvelleLigne, refusBudgetNouvelleLigne, refusDeciderDemandeLigne, refusDemanderLigne } from "@/lib/budgetDiscussion";
import { accesAuBudget } from "@/lib/budgetPortee";
import { toDateJour } from "@/lib/budgetSchema";
import { logBudget, majStatutApresDecision, verrouillerBudget } from "@/lib/budgetSuivi";
import { erreurDepartementsLignes } from "@/lib/departementsServeur";
import { codeMoyenSchema } from "@/lib/moyensPaiement";
import { erreurMoyensPaiement } from "@/lib/moyensPaiementServeur";

/**
 * Nouvelle ligne demandée sur un budget déjà soumis ou validé (2026-12-01), en deux étapes :
 * 1. le comptable ou l'administrateur accepte la demande (jamais son auteur) : la ligne est créée ;
 * 2. le valideur habituel en accorde le montant (plafonds compris) — tout de suite s'il accepte
 *    lui-même la demande, sinon comme n'importe quelle ligne en attente.
 * Un budget déjà validé repasse en « Validation partielle » le temps de la décision : ses autres lignes
 * restent dépensables. Les routes envoient les notifications ensuite.
 */

type Db = Prisma.TransactionClient;

export class DemandeLigneError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const demandeLigneSchema = z.object({
  designation: z.string().trim().min(1, "La désignation est requise.").max(500, "Désignation trop longue (500 caractères max)."),
  departementId: z.string({ error: "Choisissez le département de la ligne." }).min(1, "Choisissez le département de la ligne."),
  categorie: z.nativeEnum(CategorieDepense, { error: "Choisissez une catégorie." }),
  modePaiement: codeMoyenSchema,
  montant: z.number({ error: "Indiquez un montant valide." }).positive("Le montant doit être supérieur à 0.").max(9_999_999_999, "Montant trop élevé."),
  detail: z.string().trim().max(2000, "Le détail est limité à 2000 caractères.").optional(),
  dateLimite: z.string().optional().refine((v) => !v || toDateJour(v) !== null, "Le délai n'est pas une date valide."),
  motif: z.string({ error: "Expliquez pourquoi cette ligne doit être ajoutée." }).trim().min(3, "Expliquez pourquoi cette ligne doit être ajoutée.").max(1000, "Motif trop long (1000 caractères max)."),
});

export const decisionDemandeLigneSchema = z
  .object({
    decision: z.enum(["ACCEPTER", "REFUSER"]),
    /** Accorder aussi le montant demandé (réservé à qui peut valider ce budget). */
    accorder: z.boolean().optional(),
    motif: z.string().trim().max(1000, "Motif trop long (1000 caractères max).").optional(),
  })
  .refine((d) => d.decision === "ACCEPTER" || !!d.motif, { message: "Indiquez le motif du refus." });

async function chargerBudget(db: Db, id: string) {
  await verrouillerBudget(db, id);
  const b = await db.demandeBudget.findUnique({
    where: { id },
    include: { lignes: true, departementsInvites: { select: { departementId: true } }, _count: { select: { depenses: true } } },
  });
  if (!b) throw new DemandeLigneError("Budget introuvable.", 404);
  return { ...b, nbDepenses: b._count.depenses };
}

async function verifierChoix(db: Db, d: { departementId: string; modePaiement: string }) {
  const erreur = (await erreurDepartementsLignes(db, [d.departementId])) ?? (await erreurMoyensPaiement(db, [d.modePaiement]));
  if (erreur) throw new DemandeLigneError(erreur);
}

export async function creerDemandeLigne(db: Db, caps: BudgetCapabilities, id: string, data: z.infer<typeof demandeLigneSchema>) {
  const b = await chargerBudget(db, id);
  if (!accesAuBudget(caps, b)) throw new DemandeLigneError("Accès refusé à cette demande.", 403);
  const refus = refusDemanderLigne(caps, b, data.departementId);
  if (refus) throw new DemandeLigneError(refus, refusBudgetNouvelleLigne(b) ? 400 : 403);
  await verifierChoix(db, data);
  // Double clic ou renvoi : la même demande en attente n'est pas créée deux fois.
  const identique = await db.budgetDemandeLigne.findFirst({
    where: {
      demandeBudgetId: id,
      statut: StatutDemandeLigne.EN_ATTENTE,
      departementId: data.departementId,
      montant: data.montant,
      designation: { equals: data.designation, mode: "insensitive" },
    },
  });
  if (identique) throw new DemandeLigneError("Cette ligne a déjà été demandée : la demande attend une réponse.", 409);

  const demandeLigne = await db.budgetDemandeLigne.create({
    data: {
      demandeBudgetId: id,
      designation: data.designation,
      departementId: data.departementId,
      categorie: data.categorie,
      modePaiement: data.modePaiement,
      montant: data.montant,
      detail: data.detail || null,
      dateLimite: toDateJour(data.dateLimite),
      motif: data.motif,
      demandeParEmail: caps.email,
      demandeParNom: caps.name,
    },
  });
  return { demandeLigne, demande: b };
}

export async function deciderDemandeLigne(
  db: Db,
  caps: BudgetCapabilities,
  id: string,
  demandeLigneId: string,
  data: z.infer<typeof decisionDemandeLigneSchema>
) {
  const b = await chargerBudget(db, id);
  const d = await db.budgetDemandeLigne.findFirst({ where: { id: demandeLigneId, demandeBudgetId: id } });
  if (!d) throw new DemandeLigneError("Demande de ligne introuvable.", 404);
  const refus = refusDeciderDemandeLigne(caps, b, d);
  if (refus) throw new DemandeLigneError(refus, 403);
  if (d.statut !== StatutDemandeLigne.EN_ATTENTE) throw new DemandeLigneError("Cette demande a déjà reçu une réponse.", 409);
  const decision = { decideParEmail: caps.email, decideParNom: caps.name, decideAt: new Date() };

  if (data.decision === "REFUSER") {
    const demandeLigne = await db.budgetDemandeLigne.update({
      where: { id: d.id },
      data: { ...decision, statut: StatutDemandeLigne.REFUSEE, motifRefus: data.motif },
    });
    return { demandeLigne, ligneId: null, accordee: false, resultat: null };
  }

  const refusBudget = refusBudgetNouvelleLigne(b);
  if (refusBudget) throw new DemandeLigneError(refusBudget);
  if (data.accorder) {
    const refusMontant = refusAccorderNouvelleLigne(caps, b, d);
    if (refusMontant) throw new DemandeLigneError(refusMontant, 403);
  }
  await verifierChoix(db, d);

  const ligne = await db.demandeBudgetLigne.create({
    data: {
      demandeBudgetId: id,
      designation: d.designation,
      montant: d.montant,
      categorie: d.categorie,
      modePaiement: d.modePaiement,
      departementId: d.departementId,
      detail: d.detail,
      dateLimite: d.dateLimite,
      ajouteeParEmail: d.demandeParEmail,
      ajouteeParNom: d.demandeParNom,
      ...(data.accorder
        ? { statutValidation: StatutLigneBudget.ACCORDEE, decideParEmail: caps.email, decideAt: decision.decideAt }
        : { statutValidation: StatutLigneBudget.EN_ATTENTE }),
    },
  });
  const demandeLigne = await db.budgetDemandeLigne.update({
    where: { id: d.id },
    data: { ...decision, statut: StatutDemandeLigne.ACCEPTEE, ligneId: ligne.id },
  });
  // Budget déjà validé : il repasse en validation partielle pour cette ligne ; s'il n'y a plus rien à
  // décider, majStatutApresDecision lui rend aussitôt son statut.
  const ouverts: StatutDemandeBudget[] = [StatutDemandeBudget.VALIDEE, StatutDemandeBudget.EN_COURS, StatutDemandeBudget.PAYEE];
  if (ouverts.includes(b.statut)) {
    await db.demandeBudget.update({
      where: { id },
      // Anciens budgets validés sans date : sans elle, ils seraient pris pour jamais validés.
      data: { statut: StatutDemandeBudget.VALIDATION_PARTIELLE, ...(b.validatedAt ? {} : { validatedAt: b.createdAt }) },
    });
  }
  await logBudget(db, {
    demandeBudgetId: id,
    action: ActionBudget.LIGNE_AJOUTEE,
    auteurEmail: caps.email,
    auteurNom: caps.name,
    montant: Number(d.montant),
    details: `${d.designation} — ajoutée à la demande de ${d.demandeParNom || d.demandeParEmail} : ${d.motif}`,
  });
  if (data.accorder) {
    await logBudget(db, {
      demandeBudgetId: id,
      action: ActionBudget.LIGNE_ACCORDEE,
      auteurEmail: caps.email,
      auteurNom: caps.name,
      montant: Number(d.montant),
      details: `${d.designation} — accordée au montant demandé`,
    });
  }
  const resultat = await majStatutApresDecision(db, id, caps);
  return { demandeLigne, ligneId: ligne.id, accordee: !!data.accorder, resultat };
}
