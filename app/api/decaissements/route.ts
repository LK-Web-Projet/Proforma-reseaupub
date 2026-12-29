import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { CATEGORIE_DEPENSE_VALUES } from "@/lib/budgetTypes";
import { compteDecaissement } from "@/lib/decaissements/compte";
import { SELECT_DECAISSEMENT } from "@/lib/decaissements/select";
import { DecaissementError, demanderDecaissement, demanderDecaissementHorsBudget } from "@/lib/decaissements/serveur";
import { notifierDecaissementDemande, notifierDecaissementHorsBudget } from "@/lib/email/decaissement";

// Décaissements (docs/plan-decaissements-budget.md).

/**
 * GET /api/decaissements — mes demandes de décaissement (sur budget et hors budget), avec mes
 * départements pour une demande hors budget.
 */
export async function GET() {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  try {
    const [decaissements, departements] = await Promise.all([
      prisma.decaissementBudget.findMany({
        where: { demandeParEmail: caps.email },
        orderBy: { createdAt: "desc" },
        take: 300,
        select: SELECT_DECAISSEMENT,
      }),
      prisma.departement.findMany({ where: { id: { in: caps.departementIds }, actif: true }, select: { id: true, nom: true }, orderBy: { nom: "asc" } }),
    ]);
    return NextResponse.json({ decaissements, mesDepartements: departements });
  } catch (error) {
    console.error("Erreur lors de la lecture des décaissements :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

const commun = {
  montant: z.coerce.number().positive("Le montant doit être supérieur à 0."),
  objet: z.string().trim().min(3, "Indiquez l'objet du décaissement (3 caractères au moins).").max(300),
  beneficiaireNom: z.string().trim().min(2, "Indiquez à qui remettre l'argent.").max(150),
  beneficiaireTelephone: z.string().trim().max(30).optional().nullable(),
};

const schema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("budget"), ligneId: z.string().min(1), ...commun }),
  z.object({
    type: z.literal("horsBudget"),
    departementId: z.string().min(1, "Choisissez le département."),
    categorie: z.enum(CATEGORIE_DEPENSE_VALUES, { message: "Choisissez la catégorie." }),
    raisonHorsBudget: z.string().trim().min(5, "Expliquez pourquoi cette dépense n'est pas dans un budget (5 caractères au moins).").max(1000),
    ...commun,
  }),
]);

/** POST /api/decaissements — demande sur une ligne de budget, ou hors budget (à valider). */
export async function POST(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const validation = schema.safeParse(await request.json().catch(() => null));
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
  }
  const data = validation.data;
  try {
    const compte = await compteDecaissement(caps);
    const cree = await prisma.$transaction(
      (tx) => (data.type === "budget" ? demanderDecaissement(tx, compte, data) : demanderDecaissementHorsBudget(tx, compte, data)),
      { maxWait: 10_000, timeout: 30_000 }
    );
    const d = await prisma.decaissementBudget.findUniqueOrThrow({
      where: { id: cree.id },
      include: { ligne: { select: { designation: true } }, departement: { select: { nom: true } }, demandeBudget: { select: { numero: true, requesterEmail: true } } },
    });
    // Notification après la transaction : un e-mail en échec n'annule jamais la demande.
    await (d.horsBudget ? notifierDecaissementHorsBudget(d, caps.email) : notifierDecaissementDemande(d, caps.email)).catch((e) =>
      console.error(`[décaissements] Notification de ${d.numero} en échec :`, e)
    );
    return NextResponse.json({ id: d.id, numero: d.numero, statut: d.statut, bloquee: d.bloquee }, { status: 201 });
  } catch (error) {
    if (error instanceof DecaissementError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Erreur lors de la demande de décaissement :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
