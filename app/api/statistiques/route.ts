import { getDroits, peut } from "@/lib/authz";
import { DROIT_MONTANTS_STATS } from "@/lib/permissions";
import { filtrePorteeProformas } from "@/lib/proformaPortee";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { StatusFacture, OperationType, type Prisma } from '@prisma/client';
import { EST_VENTE, estVente, ventesDeLaPeriode } from '@/lib/comptesTiersServeur';
import { paiementEnFcfa, versFcfa } from '@/lib/devises';

/**
 * Définitions (les mêmes partout) :
 * - chiffre d'affaires : HT après remise des proformas validées, en paiement ou soldées (même
 *   archivées ensuite), à la date de validation (à défaut, de création) ;
 * - encours client : reste à payer TTC de ces mêmes proformas ;
 * - recettes et dépenses : journal de caisse, sans les transferts entre caisses ni les écritures annulées.
 */
import { format, eachMonthOfInterval, startOfYear, endOfYear } from 'date-fns';
import { fr } from 'date-fns/locale';

interface ClientStat {
  name: string;
  amount: number;
  count: number;
}

interface ProductStat {
  name: string;
  amount: number;
  quantity: number;
}

interface MonthlyStat {
  month: string;
  revenue: number;
  expenses: number;
}

export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("proforma")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  // Portée « les siennes » : statistiques calculées sur ses seules proformas, sans les totaux
  // globaux du journal de caisse.
  const portee = filtrePorteeProformas(droits);
  try {
    const { searchParams } = new URL(request.url);
    const clientId = searchParams.get('clientId');
    const gestionnaireId = searchParams.get('gestionnaireId');
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    const yearParam = searchParams.get('year');
    const monthParam = searchParams.get('month');

    let startDate: Date;
    let endDate: Date;

    if (startDateParam) {
      startDate = new Date(startDateParam);
    } else if (yearParam) {
      const year = parseInt(yearParam);
      if (monthParam) {
        const month = parseInt(monthParam);
        startDate = new Date(year, month, 1);
      } else {
        startDate = startOfYear(new Date(year, 0, 1));
      }
    } else {
      startDate = startOfYear(new Date());
    }

    if (endDateParam) {
      endDate = new Date(endDateParam);
    } else if (yearParam) {
      const year = parseInt(yearParam);
      if (monthParam) {
        const month = parseInt(monthParam);
        endDate = new Date(year, month + 1, 0, 23, 59, 59, 999);
      } else {
        endDate = endOfYear(new Date(year, 11, 31));
      }
    } else {
      endDate = endOfYear(new Date());
    }

    const periode = { gte: startDate, lte: endDate };
    const invoiceWhere: Prisma.InvoiceWhereInput = {
      OR: [
        ventesDeLaPeriode(periode),
        { NOT: EST_VENTE, dateCreation: periode },
      ],
      ...(clientId ? { clientId } : {}),
      ...(gestionnaireId ? { gestionnaires: { some: { gestionnaireId } } } : {}),
    };

    const paiementWhere: {
      datePaiement: { gte: Date; lte: Date };
      invoice?: {
        clientId?: string;
        gestionnaires?: { some: { gestionnaireId: string } };
      };
    } = {
      datePaiement: {
        gte: startDate,
        lte: endDate,
      },
    };

    if (clientId) {
      paiementWhere.invoice = { clientId };
    }
    if (gestionnaireId) {
      paiementWhere.invoice = {
        ...paiementWhere.invoice,
        gestionnaires: { some: { gestionnaireId } },
      };
    }

    const [invoices, cashEntries, invoicePaiements] = await Promise.all([
      prisma.invoice.findMany({
        where: portee ? { AND: [invoiceWhere, portee] } : invoiceWhere,
        include: {
          client: true,
          produits: true,
        },
      }),
      prisma.cashJournal.findMany({
        where: portee ? { id: { in: [] } } : {
          date_operation: {
            gte: startDate,
            lte: endDate,
          },
          transfertId: null,
          ecritureAnnuleeId: null,
          annulation: { is: null },
          // Anciens transferts dont l'autre côté n'a pas été retrouvé.
          NOT: [{ libelle: { startsWith: 'Transfert vers caisse ID ' } }, { libelle: { startsWith: 'Transfert depuis caisse ID ' } }],
        },
      }),
      prisma.paiement.findMany({
        where: portee ? { AND: [paiementWhere, { invoice: portee }] } : paiementWhere,
        include: {
          invoice: {
            include: {
              client: true
            }
          }
        }
      })
    ]);

    const stats = {
      totalInvoices: invoices.length,
      nbVentes: 0,
      invoiceStats: {
        brouillon: { count: 0, sum: 0 },
        envoyées: { count: 0, sum: 0 },
        validées: { count: 0, sum: 0 },   // Total TTC
        payées: { count: 0, sum: 0 },     // Montant réellement payé sur factures "Payer"
        soldées: { count: 0, sum: 0 },    // Montant total (car soldé)
        annulées: { count: 0, sum: 0 },
        archivées: { count: 0, sum: 0 },
      },
      cashStats: {
        recettes: 0,
        depenses: 0,
        balance: 0,
      },
      outstandingPayments: 0,
      revenueRealized: 0, // Chiffre d'affaires HT après remise
      topClients: [] as ClientStat[],
      topProducts: [] as ProductStat[],
      monthlyEvolution: [] as MonthlyStat[],
      proformaEvolution: [] as MonthlyStat[],
    };

    const clientsMap = new Map<string, ClientStat>();
    const productsMap = new Map<string, ProductStat>();

    const months = eachMonthOfInterval({ start: startDate, end: endDate });
    const monthlyData = new Map<string, MonthlyStat>();
    const proformaMonthlyData = new Map<string, MonthlyStat>();

    months.forEach(month => {
      const key = format(month, 'yyyy-MM');
      const label = format(month, 'MMM yyyy', { locale: fr });
      monthlyData.set(key, {
        month: label,
        revenue: 0,
        expenses: 0,
      });
      proformaMonthlyData.set(key, {
        month: label,
        revenue: 0,
        expenses: 0,
      });
    });

    for (const invoice of invoices) {
      const totalXOF = versFcfa(Number(invoice.totalTTC), invoice.devise);
      const resteXOF = versFcfa(Number(invoice.resteAPayer), invoice.devise);
      const htBrut = Number(invoice.totalHT);
      const caHT = versFcfa(htBrut - (invoice.isDiscountEnabled ? Number(invoice.discountAmount) : 0), invoice.devise);
      // Remise de la proforma répartie sur ses produits.
      const partNette = htBrut > 0 ? caHT / htBrut : 0;

      switch (invoice.statut) {
        case StatusFacture.Brouillon:
          stats.invoiceStats.brouillon.count++;
          stats.invoiceStats.brouillon.sum += totalXOF;
          break;
        case StatusFacture.Envoyer:
          stats.invoiceStats.envoyées.count++;
          stats.invoiceStats.envoyées.sum += totalXOF;
          break;
        case StatusFacture.Valider:
          stats.invoiceStats.validées.count++;
          stats.invoiceStats.validées.sum += totalXOF;
          break;
        case StatusFacture.Payer:
          stats.invoiceStats.payées.count++;
          stats.invoiceStats.payées.sum += totalXOF; // CA = Total TTC
          break;
        case StatusFacture.Solde:
          stats.invoiceStats.soldées.count++;
          stats.invoiceStats.soldées.sum += totalXOF;
          break;
        case StatusFacture.Annuler:
          stats.invoiceStats.annulées.count++;
          stats.invoiceStats.annulées.sum += totalXOF;
          break;
        case StatusFacture.Archiver:
          stats.invoiceStats.archivées.count++;
          stats.invoiceStats.archivées.sum += totalXOF;
          break;
      }

      // Mise à jour du CA réalisé (Top Clients / Top Produits)
      if (estVente(invoice)) {
        stats.nbVentes++;
        stats.revenueRealized += caHT;
        stats.outstandingPayments += resteXOF; // Reste à recouvrer sur ces factures

        // Top Clients basé sur le CA réalisé (HT)
        const clientName = invoice.client.nom;
        const currentClient = clientsMap.get(clientName) || { name: clientName, amount: 0, count: 0 };
        currentClient.amount += caHT;
        currentClient.count++;
        clientsMap.set(clientName, currentClient);

        // Top Produits basé sur le CA réalisé (HT, remise répartie)
        for (const prod of invoice.produits) {
          const prodName = prod.designation;
          const prodAmount = Number(prod.montantTotal) * partNette;
          const currentProd = productsMap.get(prodName) || { name: prodName, amount: 0, quantity: 0 };
          currentProd.amount += prodAmount;
          currentProd.quantity += prod.quantite;
          productsMap.set(prodName, currentProd);
        }
      }
    }

    // Recettes et Dépenses basées STRICTEMENT sur le journal de caisse
    for (const entry of cashEntries) {
      const monthKey = format(entry.date_operation, 'yyyy-MM');
      if (entry.type === OperationType.RECETTE) {
        stats.cashStats.recettes += entry.montant;
        if (monthlyData.has(monthKey)) {
          monthlyData.get(monthKey)!.revenue += entry.montant;
        }
      } else if (entry.type === OperationType.DEPENSE) {
        stats.cashStats.depenses += entry.montant;
        if (monthlyData.has(monthKey)) {
          monthlyData.get(monthKey)!.expenses += entry.montant;
        }
      }
    }

    // Statistiques liées aux Paiements (Proforma)
    for (const paiement of invoicePaiements) {
      const monthKey = format(paiement.datePaiement, 'yyyy-MM');
      const amount = paiementEnFcfa(paiement, paiement.invoice.devise);

      if (proformaMonthlyData.has(monthKey)) {
        if (paiement.type === 'PAIEMENT') {
          proformaMonthlyData.get(monthKey)!.revenue += amount;
        } else if (paiement.type === 'DEPENSE') {
          proformaMonthlyData.get(monthKey)!.expenses += amount;
        }
      }
    }

    stats.cashStats.balance = stats.cashStats.recettes - stats.cashStats.depenses;

    stats.topClients = Array.from(clientsMap.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    stats.topProducts = Array.from(productsMap.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    stats.monthlyEvolution = Array.from(monthlyData.values());
    stats.proformaEvolution = Array.from(proformaMonthlyData.values());

    // Sans « Voir les montants des statistiques » : les nombres seulement (classements par nombre
    // de ventes et par quantité).
    if (!peut(droits, DROIT_MONTANTS_STATS)) {
      for (const s of Object.values(stats.invoiceStats)) s.sum = 0;
      return NextResponse.json({
        ...stats,
        montantsMasques: true,
        cashStats: { recettes: 0, depenses: 0, balance: 0 },
        outstandingPayments: 0,
        revenueRealized: 0,
        topClients: Array.from(clientsMap.values()).sort((a, b) => b.count - a.count).slice(0, 5).map((c) => ({ ...c, amount: 0 })),
        topProducts: Array.from(productsMap.values()).sort((a, b) => b.quantity - a.quantity).slice(0, 5).map((p) => ({ ...p, amount: 0 })),
        monthlyEvolution: [],
        proformaEvolution: [],
      });
    }

    return NextResponse.json(stats);
  } catch (error) {
    console.error('Erreur lors de la récupération des statistiques :', error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}
