import { NextRequest, NextResponse } from "next/server";
import { StatutCommandeFournisseur, StatutFactureFournisseur, type Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { libelleCampagneProforma } from "@/lib/campagneProforma";
import { payeSurCommande } from "@/lib/commandeFournisseurLiasse";
import { reserveParDecaissements } from "@/lib/commandeFournisseurSuivi";
import { budgetsDemandables } from "@/lib/decaissements/lignesDemandables";
import { retardsDuDemandeur } from "@/lib/decaissements/serveur";
import { exigeBonDeCommande } from "@/lib/typeFournisseur";

// Ce que la fenêtre « Demander un décaissement » propose (docs/plan-decaissements-budget.md, ajout du
// 30/12/2026) : proformas, campagnes, prestataires, et pour un prestataire ses bons ouverts et ses
// factures en attente, avec ce qui reste à payer (réservations comprises).

const STATUTS_CAMPAGNE = ["Valider", "Payer", "Solde"] as const;

/**
 * GET /api/decaissements/options
 * - `?ligneId=` : proformas du budget de la ligne (s'il y en a plusieurs), prestataires ;
 * - `?campagnes=1` : campagnes (proformas validées) et si elles ont un budget, prestataires ;
 * - `&fournisseurId=` (avec `ligneId`, `invoiceId` ou rien = hors budget) : bons et factures payables.
 * - `?lignes=1` (bouton « Décaissement sur budget ») : seulement les budgets ouverts et les lignes où ce
 *   compte peut demander, avec le disponible de chacune.
 * Toujours : mes retards de preuve (avertissement) et mes départements.
 */
export async function GET(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const q = new URL(request.url).searchParams;
  const ligneId = q.get("ligneId");
  const invoiceId = q.get("invoiceId");
  const fournisseurId = q.get("fournisseurId");

  try {
    if (fournisseurId) return NextResponse.json(await optionsPrestataire(fournisseurId, ligneId, invoiceId));
    if (q.get("lignes") === "1") return NextResponse.json({ budgets: await budgetsDemandables(prisma, caps) });

    const [mesRetards, mesDepartements, prestataires] = await Promise.all([
      retardsDuDemandeur(prisma, caps.email),
      prisma.departement.findMany({ where: { id: { in: caps.departementIds }, actif: true }, select: { id: true, nom: true }, orderBy: { nom: "asc" } }),
      prisma.fournisseur.findMany({ where: { actif: true }, select: { id: true, entreprise: true, typeFournisseur: true }, orderBy: { entreprise: "asc" } }),
    ]);

    let proformas: { id: string; libelle: string }[] = [];
    if (ligneId) {
      const ligne = await prisma.demandeBudgetLigne.findUnique({
        where: { id: ligneId },
        select: { demandeBudget: { select: { proformas: { select: { invoice: { select: { id: true, numero: true, nomCampagne: true, objet: true, client: { select: { nom: true } } } } } } } } },
      });
      const liste = ligne?.demandeBudget.proformas.map((p) => p.invoice) ?? [];
      if (liste.length > 1) proformas = liste.map((p) => ({ id: p.id, libelle: `${p.numero} — ${libelleCampagneProforma(p) || p.objet}${p.client ? ` (${p.client.nom})` : ""}` }));
    }

    let campagnes: { id: string; libelle: string; budget: { id: string; numero: string } | null }[] = [];
    if (q.get("campagnes") === "1") {
      const liste = await prisma.invoice.findMany({
        where: { statut: { in: [...STATUTS_CAMPAGNE] } },
        orderBy: { dateCreation: "desc" },
        take: 300,
        select: {
          id: true,
          numero: true,
          nomCampagne: true,
          objet: true,
          client: { select: { nom: true } },
          demandesBudget: { select: { demandeBudget: { select: { id: true, numero: true } } }, take: 1 },
        },
      });
      campagnes = liste.map((p) => ({
        id: p.id,
        libelle: `${p.numero} — ${libelleCampagneProforma(p) || p.objet}${p.client ? ` (${p.client.nom})` : ""}`,
        budget: p.demandesBudget[0]?.demandeBudget ?? null,
      }));
    }

    return NextResponse.json({
      mesRetards,
      mesDepartements,
      prestataires: prestataires.map((p) => ({ id: p.id, entreprise: p.entreprise, exigeBon: exigeBonDeCommande(p.typeFournisseur) })),
      proformas,
      campagnes,
    });
  } catch (error) {
    console.error("Erreur lors de la lecture des options de décaissement :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

/** Bons ouverts et factures en attente du prestataire, payables dans ce contexte. */
async function optionsPrestataire(fournisseurId: string, ligneId: string | null, invoiceId: string | null) {
  const sansBudget: Prisma.CommandeFournisseurWhereInput = { ligneBudgetId: null, lignes: { none: { budgets: { some: {} } } } };
  const contexte: Prisma.CommandeFournisseurWhereInput = ligneId
    ? { OR: [{ ligneBudgetId: ligneId }, { lignes: { some: { budgets: { some: { ligneBudgetId: ligneId } } } } }] }
    : invoiceId
      ? { ...sansBudget, proformas: { some: { invoiceId } } }
      : sansBudget;
  const [commandes, factures] = await Promise.all([
    prisma.commandeFournisseur.findMany({
      where: { fournisseurId, statut: { in: [StatutCommandeFournisseur.VALIDEE, StatutCommandeFournisseur.LIVREE] }, ...contexte },
      orderBy: { dateCommande: "desc" },
      select: {
        id: true,
        numero: true,
        montantNet: true,
        imputations: { select: { montant: true, annuleeAt: true } },
        factures: { where: { status: StatutFactureFournisseur.EN_ATTENTE }, select: { id: true, reference: true } },
      },
    }),
    prisma.factureFournisseur.findMany({
      where: {
        fournisseurId,
        status: StatutFactureFournisseur.EN_ATTENTE,
        commandeId: null,
        ...(ligneId ? { OR: [{ ligneBudgetId: ligneId }, { ligneBudgetId: null }] } : { ligneBudgetId: null }),
      },
      orderBy: { date: "desc" },
      select: { id: true, reference: true, montant: true, depenses: { where: { annuleeAt: null }, select: { montant: true } } },
    }),
  ]);
  const bons = await Promise.all(
    commandes.map(async (c) => ({
      id: c.id,
      numero: c.numero,
      reste: Math.max(Number(c.montantNet) - payeSurCommande(c.imputations) - (await reserveParDecaissements(prisma, { commandeId: c.id })), 0),
      factures: c.factures,
    }))
  );
  const facturesPayables = await Promise.all(
    factures.map(async (f) => ({
      id: f.id,
      reference: f.reference,
      reste: Math.max(Number(f.montant) - f.depenses.reduce((s, d) => s + Number(d.montant), 0) - (await reserveParDecaissements(prisma, { factureFournisseurId: f.id })), 0),
    }))
  );
  return {
    commandes: bons.filter((b) => b.reste > 0.005),
    factures: facturesPayables.filter((f) => f.reste > 0.005),
    // Sans ligne de budget, une facture se règle en une fois (montant = reste).
    montantFactureExact: !ligneId,
  };
}
