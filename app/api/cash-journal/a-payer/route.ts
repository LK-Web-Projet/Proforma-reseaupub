import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { etatLiasse, payeSurCommande } from "@/lib/commandeFournisseurLiasse";
import { etatEcheance } from "@/lib/retardPaiement";
import { getDelaisPaiement } from "@/lib/retardPaiementServeur";

/**
 * GET /api/cash-journal/a-payer — journal de caisse : ce qui reste à payer aux prestataires.
 * - `factures` : factures en attente, en retard d'abord (puis par échéance), avec leur rattachement
 *   (ligne de budget du bon ou de la facture, campagne sans budget, ou caisse seule) ;
 * - `avances` : bons de commande validés, financés par une ligne de budget, scan signé joint, qui ont
 *   encore un reste à payer (une avance est possible).
 * Bon réparti sur plusieurs lignes de budget : toutes ses lignes sont nommées (le paiement est réparti).
 * Le paiement lui-même passe par les routes habituelles (« Appliquer le paiement », « Verser une
 * avance »), qui refont tous les contrôles. Réservé au comptable (droit « Enregistrer les dépenses de budget »).
 */
/** Lignes de budget d'un bon (toutes, s'il est réparti sur plusieurs), sinon la ligne du bon. */
function nomsLignes(lignes: { budgets: { ligneBudget: { designation: string } }[] }[], defaut: string) {
  const noms = [...new Set(lignes.flatMap((l) => l.budgets.map((b) => b.ligneBudget.designation)))];
  return noms.length > 1 ? noms.join(" + ") : defaut;
}

export async function GET() {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  if (!caps.canPay) {
    return NextResponse.json({ error: "Réservé au comptable habilité à enregistrer les dépenses." }, { status: 403 });
  }
  try {
    const [factures, commandes, delais] = await Promise.all([
      prisma.factureFournisseur.findMany({
        where: { status: "EN_ATTENTE" },
        orderBy: { date: "asc" },
        select: {
          id: true,
          reference: true,
          montant: true,
          date: true,
          status: true,
          fournisseur: { select: { id: true, entreprise: true, typeFournisseur: true } },
          ligneBudget: { select: { designation: true, categorie: true, demandeBudget: { select: { id: true, numero: true } } } },
          depenses: { where: { annuleeAt: null }, select: { montant: true } },
          commande: {
            select: {
              id: true,
              numero: true,
              montantNet: true,
              imputations: { select: { montant: true, annuleeAt: true } },
              ligneBudget: { select: { designation: true, categorie: true, demandeBudget: { select: { id: true, numero: true } } } },
              lignes: { select: { budgets: { select: { ligneBudget: { select: { designation: true } } } } } },
              proformas: { select: { invoice: { select: { id: true, numero: true } } } },
            },
          },
        },
      }),
      prisma.commandeFournisseur.findMany({
        where: { statut: { in: ["VALIDEE", "LIVREE"] }, ligneBudgetId: { not: null } },
        orderBy: { dateCommande: "asc" },
        select: {
          id: true,
          numero: true,
          montantNet: true,
          fournisseur: { select: { id: true, entreprise: true } },
          documents: { select: { kind: true } },
          imputations: { select: { montant: true, annuleeAt: true } },
          ligneBudget: { select: { designation: true, demandeBudget: { select: { id: true, numero: true } } } },
          lignes: { select: { budgets: { select: { ligneBudget: { select: { designation: true } } } } } },
        },
      }),
      getDelaisPaiement(),
    ]);

    const maintenant = new Date();
    const facturesAPayer = factures
      .map((f) => {
        const ligne = f.commande?.ligneBudget ?? f.ligneBudget;
        const proforma = f.commande && !f.commande.ligneBudget ? f.commande.proformas[0]?.invoice ?? null : null;
        const dejaPaye = f.commande ? payeSurCommande(f.commande.imputations) : f.depenses.reduce((s, d) => s + Number(d.montant), 0);
        const reference = f.commande ? Number(f.commande.montantNet) : Number(f.montant);
        return {
          id: f.id,
          reference: f.reference,
          montant: Number(f.montant),
          reste: Math.max(reference - dejaPaye, 0),
          date: f.date,
          fournisseur: f.fournisseur,
          commande: f.commande ? { id: f.commande.id, numero: f.commande.numero } : null,
          rattachement: ligne
            ? {
                type: "BUDGET" as const,
                budgetId: ligne.demandeBudget.id,
                budgetNumero: ligne.demandeBudget.numero,
                ligne: f.commande ? nomsLignes(f.commande.lignes, ligne.designation) : ligne.designation,
                categorie: ligne.categorie,
              }
            : proforma
              ? { type: "PROFORMA" as const, proformaId: proforma.id, proformaNumero: proforma.numero }
              : { type: "CAISSE" as const },
          echeance: etatEcheance(f, f.fournisseur.typeFournisseur, delais, maintenant),
        };
      })
      .sort((a, b) => (b.echeance?.joursRetard ?? 0) - (a.echeance?.joursRetard ?? 0) || (a.echeance?.joursRestants ?? 0) - (b.echeance?.joursRestants ?? 0));

    const avances = commandes
      .map((c) => ({
        id: c.id,
        numero: c.numero,
        montantNet: Number(c.montantNet),
        reste: Math.max(Number(c.montantNet) - payeSurCommande(c.imputations), 0),
        fournisseur: c.fournisseur,
        bcSigne: etatLiasse(c.documents).bcSigne,
        budgetId: c.ligneBudget!.demandeBudget.id,
        budgetNumero: c.ligneBudget!.demandeBudget.numero,
        ligne: nomsLignes(c.lignes, c.ligneBudget!.designation),
      }))
      .filter((c) => c.reste > 0.004);

    return NextResponse.json({ factures: facturesAPayer, avances });
  } catch (error) {
    console.error("Erreur lors du chargement de ce qui reste à payer :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
