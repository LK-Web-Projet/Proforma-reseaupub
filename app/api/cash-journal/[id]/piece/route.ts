import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { proformaDansPortee } from "@/lib/proformaPortee";
import { categorieLabel } from "@/lib/budgetTypes";
import { natureEncaissementLabel } from "@/lib/encaissement";
import { pieceCaissePdf } from "@/lib/pdf/documentsFinanciers";
import { nombrePdf, reponsePdf } from "@/lib/pdf/gabarit";

/**
 * GET /api/cash-journal/[id]/piece — PDF d'une écriture : reçu à remettre au client (encaissement), ou
 * pièce de caisse à signer. Page Finance, droit « Dépenser / payer », ou page Proforma pour une
 * proforma de sa portée.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Écriture introuvable." }, { status: 404 });
  try {
    const e = await prisma.cashJournal.findUnique({
      where: { id },
      include: {
        cashRegister: { select: { name: true } },
        createdBy: { select: { nom: true, email: true } },
        annulation: { select: { id: true, motifAnnulation: true } },
        facturePayee: { select: { reference: true, fournisseur: { select: { entreprise: true } } } },
        budgetDepense: {
          select: {
            nomReceveur: true, modePaiement: true,
            demandeBudget: { select: { numero: true } },
            ligne: { select: { designation: true, categorie: true } },
            commande: { select: { numero: true } },
            factureFournisseur: { select: { reference: true } },
          },
        },
        paiement: {
          include: {
            invoice: { select: { numero: true, objet: true, totalTTC: true, resteAPayer: true, devise: true, client: { select: { nom: true } } } },
            factureDocument: { select: { numeroFacture: true, fileName: true } },
          },
        },
      },
    });
    if (!e || (e.type !== "RECETTE" && e.type !== "DEPENSE")) return NextResponse.json({ error: "Écriture introuvable." }, { status: 404 });

    const p = e.paiement;
    const parProforma = !!p && droits.pages.includes("proforma") && (await proformaDansPortee(prisma, droits, p.invoiceId));
    if (!droits.pages.includes("finance") && !droits.flags.canPayBudget && !parProforma) {
      return NextResponse.json({ error: "Vous n'avez pas accès à cette pièce de caisse." }, { status: 403 });
    }

    const b = e.budgetDepense;
    const moyenCode = p?.methode ?? b?.modePaiement ?? null;
    const moyen = moyenCode ? await prisma.moyenPaiement.findUnique({ where: { code: moyenCode }, select: { nom: true } }) : null;
    const devise = p?.invoice.devise === "XOF" ? "FCFA" : p?.invoice.devise;
    const { octets, nom } = await pieceCaissePdf(await getEntrepriseConfig(), {
      id: e.id,
      type: e.type,
      date: e.date_operation,
      montant: e.montant,
      libelle: e.libelle,
      caisse: e.cashRegister.name,
      moyen: moyen?.nom ?? moyenCode,
      reference: p?.reference ?? null,
      saisiPar: e.createdBy?.nom ?? e.createdBy?.email ?? null,
      annulation: e.annulation ? { id: e.annulation.id, motif: e.annulation.motifAnnulation } : null,
      encaissement:
        p && p.type === "PAIEMENT" && e.type === "RECETTE"
          ? {
              client: p.invoice.client.nom,
              proforma: p.invoice.numero,
              objet: p.invoice.objet,
              nature: natureEncaissementLabel(p.natureEncaissement),
              facture: p.factureDocument ? p.factureDocument.numeroFacture ?? p.factureDocument.fileName : null,
              total: `${nombrePdf(Number(p.invoice.totalTTC))} ${devise}`,
              reste: `${nombrePdf(Number(p.invoice.resteAPayer))} ${devise}`,
            }
          : null,
      beneficiaire: b?.nomReceveur ?? e.facturePayee?.fournisseur.entreprise ?? null,
      rattachement:
        [
          b ? `Budget ${b.demandeBudget.numero} — ${b.ligne.designation}` : null,
          b?.commande ? `bon ${b.commande.numero}` : null,
          b?.factureFournisseur ? `facture ${b.factureFournisseur.reference}` : e.facturePayee ? `facture ${e.facturePayee.reference}` : null,
          p ? `proforma ${p.invoice.numero}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || null,
      categorie: e.type === "DEPENSE" && (b?.ligne.categorie ?? e.categorie) ? categorieLabel(b?.ligne.categorie ?? e.categorie) : null,
    });
    return reponsePdf(octets, nom);
  } catch (error) {
    console.error(`Erreur lors de la pièce de caisse ${id} :`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
