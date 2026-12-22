import { getDroits, peut } from "@/lib/authz";
import { DROIT_MONTANTS_STATS } from "@/lib/permissions";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { StatusFacture, OperationType, PaiementType } from '@prisma/client';
import {
  format,
  eachMonthOfInterval,
  eachDayOfInterval,
  startOfMonth,
  startOfYear,
  endOfMonth,
  subMonths,
  subDays,
  differenceInDays,
} from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  type DetailClient,
  type RecetteDetailLine,
  type DepenseDetailLine,
  type ProformaValideeDetailLine,
  type AnnulationFields,
  isInternalTransferOut,
  isEcritureAnnulee,
  ANNULATION_SELECT,
} from '@/lib/dashboardReporting';
import { EST_VENTE, ventesDeLaPeriode } from '@/lib/comptesTiersServeur';
import { paiementEnFcfa, versFcfa } from '@/lib/devises';

// Marge d'une campagne : chiffre d'affaires HT (après remise) moins dépensé, sur les ventes réelles —
// même définition que la carte « Rentabilité » de la proforma.

// Statuts pouvant avoir un reste à payer : le client a accepté (une proforma seulement envoyée n'est pas une créance).
const IMPAYE_STATUSES: StatusFacture[] = [
  StatusFacture.Valider,
  StatusFacture.Payer,
];

// --- Trésorerie : soldes + tendance 30 jours, partagés par les deux vues ------------
async function getTresorerieSnapshot(now: Date) {
  const cashRegisters = await prisma.cashRegister.findMany({
    where: { view: true },
    orderBy: { name: 'asc' },
  });
  const visibleIds = cashRegisters.map((r) => r.id);
  const visibleIdsSet = new Set(visibleIds);
  const soldeTotal = cashRegisters.reduce((s, r) => s + r.balance, 0);

  // Fenêtre de 13 mois : sert à la fois à la tendance 30 jours et à l'évolution 12 mois
  // (vue Général), une seule requête pour les deux.
  const windowStart = startOfMonth(subMonths(now, 12));
  const entries = await prisma.cashJournal.findMany({
    where: {
      cashRegisterId: { in: visibleIds },
      type: { in: [OperationType.RECETTE, OperationType.DEPENSE] },
      date_operation: { gte: windowStart, lte: now },
    },
    select: {
      id: true,
      date_operation: true,
      type: true,
      montant: true,
      libelle: true,
      cashRegister: { select: { name: true } },
      paiement: {
        select: {
          invoice: {
            select: {
              resteAPayer: true,
              client: { select: { id: true, nom: true } },
            },
          },
        },
      },
      ...ANNULATION_SELECT,
    },
  });

  const thirtyDaysAgo = subDays(now, 30);
  const netFlow30 = entries
    .filter((e) => e.date_operation >= thirtyDaysAgo)
    .reduce((s, e) => s + (e.type === OperationType.RECETTE ? e.montant : -e.montant), 0);

  return {
    cashRegisters: cashRegisters.map((r) => ({ id: r.id, name: r.name, balance: r.balance })),
    soldeTotal,
    trend: {
      direction: (netFlow30 >= 0 ? 'up' : 'down') as 'up' | 'down',
      amount: netFlow30,
    },
    visibleIds,
    visibleIdsSet,
    entries13Mois: entries,
  };
}

// Reconstruit l'évolution de trésorerie des 12 derniers mois à rebours depuis le solde
// RÉEL actuel (fiable) — plutôt que de faire confiance à CashJournal.solde historique, qui
// peut dériver si une écriture rétroactive a été insérée (voir bouton "recalculer" caché
// dans journal-caisse).
function buildCashFlowEvolution(
  entries13Mois: { date_operation: Date; type: OperationType; montant: number }[],
  soldeTotal: number,
  now: Date
) {
  const monthlyNet = new Map<string, number>();
  for (const e of entries13Mois) {
    const key = format(e.date_operation, 'yyyy-MM');
    monthlyNet.set(key, (monthlyNet.get(key) ?? 0) + (e.type === OperationType.RECETTE ? e.montant : -e.montant));
  }

  const months = eachMonthOfInterval({ start: subMonths(now, 11), end: now }).reverse();
  let running = soldeTotal;
  const points: { month: string; solde: number }[] = [];
  for (const m of months) {
    points.unshift({ month: format(m, 'MMM yy', { locale: fr }), solde: Math.round(running) });
    running -= monthlyNet.get(format(m, 'yyyy-MM')) ?? 0;
  }
  return points;
}

// Évolution mensuelle (12 derniers mois) pour la vue "Général" : recettes/dépenses réelles de
// caisse (mêmes exclusions de transferts internes que la vue "Ce mois") + montant des proformas
// validées/payées/soldées sur chaque mois, classées sur dateValidation si connue, sinon
// dateCreation (proformas validées avant l'ajout de ce champ — voir HISTORIQUE.md).
interface MonthlyFluctuationBucket {
  recettes: number;
  depenses: number;
  proformasValidees: number;
  recettesDetail: RecetteDetailLine[];
  depensesDetail: DepenseDetailLine[];
  proformasValideesDetail: ProformaValideeDetailLine[];
}

async function getMonthlyEvolution(
  now: Date,
  entries13Mois: ({
    id: number;
    date_operation: Date;
    type: OperationType;
    montant: number;
    libelle: string;
    cashRegister: { name: string };
    paiement: { invoice: { resteAPayer: unknown; client: DetailClient | null } | null } | null;
  } & AnnulationFields)[],
  visibleIdsSet: Set<number>
) {
  const windowStart = startOfMonth(subMonths(now, 11));

  // Proformas ayant atteint "Valider" (même si elles ont depuis progressé vers Payer/Solde),
  // classées sur dateValidation si connue, sinon dateCreation (proformas validées avant
  // l'ajout de ce champ — voir HISTORIQUE.md).
  const validatedInvoices = await prisma.invoice.findMany({
    where: ventesDeLaPeriode({ gte: windowStart, lte: now }),
    select: {
      id: true,
      numero: true,
      totalTTC: true,
      dateValidation: true,
      dateCreation: true,
      client: { select: { id: true, nom: true } },
    },
  });

  const months = eachMonthOfInterval({ start: windowStart, end: now });
  const monthlyMap = new Map<string, MonthlyFluctuationBucket>();
  for (const m of months) {
    monthlyMap.set(format(m, 'yyyy-MM'), {
      recettes: 0,
      depenses: 0,
      proformasValidees: 0,
      recettesDetail: [],
      depensesDetail: [],
      proformasValideesDetail: [],
    });
  }

  let autresMouvementsTotal = 0;
  for (const e of entries13Mois) {
    const bucket = monthlyMap.get(format(e.date_operation, 'yyyy-MM'));
    if (!bucket || isEcritureAnnulee(e)) continue;
    const client = e.paiement?.invoice?.client ?? null;

    if (e.type === OperationType.RECETTE && !!e.paiement?.invoice) {
      bucket.recettes += e.montant;
      bucket.recettesDetail.push({
        id: e.id,
        libelle: e.libelle,
        montant: e.montant,
        caisse: e.cashRegister.name,
        client,
        resteAPayer: e.paiement?.invoice ? Number(e.paiement.invoice.resteAPayer) : 0,
      });
    } else if (e.type === OperationType.RECETTE) {
      autresMouvementsTotal += e.montant;
    } else if (e.type === OperationType.DEPENSE && !isInternalTransferOut(e.libelle, visibleIdsSet)) {
      bucket.depenses += e.montant;
      bucket.depensesDetail.push({
        id: e.id,
        libelle: e.libelle,
        montant: e.montant,
        caisse: e.cashRegister.name,
        client,
      });
    }
  }
  for (const inv of validatedInvoices) {
    const refDate = inv.dateValidation ?? inv.dateCreation;
    const bucket = monthlyMap.get(format(refDate, 'yyyy-MM'));
    if (!bucket) continue;
    const totalTTC = Number(inv.totalTTC);
    bucket.proformasValidees += totalTTC;
    bucket.proformasValideesDetail.push({
      id: inv.id,
      numero: inv.numero,
      totalTTC,
      client: inv.client ? { id: inv.client.id, nom: inv.client.nom } : null,
    });
  }

  return {
    monthlyEvolution: months.map((m) => {
      const key = format(m, 'yyyy-MM');
      return {
        month: format(m, 'MMM yy', { locale: fr }),
        monthLabel: format(m, 'MMMM yyyy', { locale: fr }),
        ...monthlyMap.get(key)!,
      };
    }),
    autresMouvementsTotal,
  };
}

// --- Vue "Général" -------------------------------------------------------------------
async function getGlobalView(now: Date) {
  const [invoices, sums, statutCounts, debiteurs, soldees, impayesAnciens] = await Promise.all([
    prisma.invoice.findMany({
      where: EST_VENTE,
      select: {
        id: true,
        numero: true,
        objet: true,
        dateCreation: true,
        statut: true,
        totalHT: true,
        totalTTC: true,
        isDiscountEnabled: true,
        discountAmount: true,
        devise: true,
        client: { select: { nom: true } },
      },
      orderBy: { dateCreation: 'desc' },
    }),
    prisma.paiement.findMany({
      where: { invoice: EST_VENTE },
      select: { invoiceId: true, type: true, montant: true, montantFcfa: true, invoice: { select: { devise: true } } },
    }),
    prisma.invoice.groupBy({
      by: ['statut'],
      _count: { _all: true },
    }),
    prisma.invoice.groupBy({
      by: ['clientId'],
      where: { resteAPayer: { gt: 0 }, statut: { in: IMPAYE_STATUSES } },
      _sum: { resteAPayer: true },
      _count: { _all: true },
      orderBy: { _sum: { resteAPayer: 'desc' } },
      take: 5,
    }),
    prisma.invoice.findMany({
      where: { statut: StatusFacture.Solde, dateCreation: { gte: subMonths(now, 12) } },
      select: {
        dateCreation: true,
        paiements: {
          where: { type: PaiementType.PAIEMENT },
          orderBy: { datePaiement: 'desc' },
          take: 1,
          select: { datePaiement: true },
        },
      },
    }),
    prisma.invoice.findMany({
      where: {
        statut: { in: IMPAYE_STATUSES },
        resteAPayer: { gt: 0 },
        dateCreation: { lte: subDays(now, 30) },
      },
      select: { id: true, numero: true, resteAPayer: true, dateCreation: true, client: { select: { nom: true } } },
      orderBy: { dateCreation: 'asc' },
    }),
  ]);

  const sumsByInvoice = new Map<string, { encaisse: number; depense: number }>();
  for (const s of sums) {
    const cur = sumsByInvoice.get(s.invoiceId) ?? { encaisse: 0, depense: 0 };
    if (s.type === PaiementType.PAIEMENT) cur.encaisse += paiementEnFcfa(s, s.invoice.devise);
    else cur.depense += paiementEnFcfa(s, s.invoice.devise);
    sumsByInvoice.set(s.invoiceId, cur);
  }
  const margeParProforma = invoices
    .map((inv) => {
      const { encaisse = 0, depense = 0 } = sumsByInvoice.get(inv.id) ?? {};
      const caHT = versFcfa(Number(inv.totalHT) - (inv.isDiscountEnabled ? Number(inv.discountAmount) : 0), inv.devise);
      return {
        id: inv.id,
        numero: inv.numero,
        client: inv.client.nom,
        objet: inv.objet,
        statut: inv.statut,
        caHT,
        encaisse,
        depense,
        margeBrute: caHT - depense,
      };
    })
    .sort((a, b) => b.margeBrute - a.margeBrute);

  // Taux de conversion proforma émise -> payée/soldée.
  const countsByStatut = new Map<StatusFacture, number>();
  for (const s of statutCounts) countsByStatut.set(s.statut, s._count._all);
  const payeesOuSoldees = (countsByStatut.get(StatusFacture.Payer) ?? 0) + (countsByStatut.get(StatusFacture.Solde) ?? 0);
  const totalEmises = Array.from(countsByStatut.entries())
    .filter(([statut]) => statut !== StatusFacture.Brouillon)
    .reduce((acc, [, count]) => acc + count, 0);
  const tauxConversion = totalEmises > 0 ? Math.round((payeesOuSoldees / totalEmises) * 1000) / 10 : 0;

  // Top 5 clients débiteurs.
  const clientIds = debiteurs.map((d) => d.clientId);
  const clients = clientIds.length
    ? await prisma.client.findMany({ where: { id: { in: clientIds } }, select: { id: true, nom: true } })
    : [];
  const clientNameById = new Map(clients.map((c) => [c.id, c.nom]));
  const topDebiteurs = debiteurs.map((d) => ({
    clientId: d.clientId,
    nom: clientNameById.get(d.clientId) ?? 'Client inconnu',
    montant: Number(d._sum.resteAPayer ?? 0),
    nbFactures: d._count._all,
  }));

  // Délai moyen de règlement (proformas soldées des 12 derniers mois).
  const delais = soldees
    .map((inv) => {
      const lastPaiement = inv.paiements[0]?.datePaiement;
      return lastPaiement ? differenceInDays(lastPaiement, inv.dateCreation) : null;
    })
    .filter((d): d is number => d !== null && d >= 0);
  const delaiMoyenReglement = delais.length ? Math.round(delais.reduce((a, b) => a + b, 0) / delais.length) : null;

  // Impayés anciens (+30 jours) — pas de champ échéance dans le schéma, donc "ancienneté"
  // basée sur la date de création, pas un vrai retard contractuel.
  const impayesAnciensTotal = impayesAnciens.reduce((s, inv) => s + Number(inv.resteAPayer), 0);
  const impayesAnciensListe = impayesAnciens.slice(0, 10).map((inv) => ({
    id: inv.id,
    numero: inv.numero,
    client: inv.client.nom,
    montant: Number(inv.resteAPayer),
    anciennete: differenceInDays(now, inv.dateCreation),
  }));

  return {
    margeParProforma,
    tauxConversion,
    topDebiteurs,
    delaiMoyenReglement,
    impayesAnciens: { total: impayesAnciensTotal, count: impayesAnciens.length, liste: impayesAnciensListe },
  };
}

// --- Vue "Ce mois" ---------------------------------------------------------------------
async function getMonthView(now: Date, visibleIds: number[], visibleIdsSet: Set<number>) {
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);

  const [monthEntries, monthPaiements, validatedInvoices] = await Promise.all([
    prisma.cashJournal.findMany({
      where: { cashRegisterId: { in: visibleIds }, date_operation: { gte: monthStart, lte: monthEnd } },
      orderBy: { date_operation: 'desc' },
      select: {
        id: true,
        date_operation: true,
        libelle: true,
        type: true,
        montant: true,
        isApportDeCaisse: true,
        cashRegisterId: true,
        cashRegister: { select: { name: true } },
        paiement: {
          select: {
            invoice: {
              select: {
                resteAPayer: true,
                client: { select: { id: true, nom: true } },
              },
            },
          },
        },
        ...ANNULATION_SELECT,
      },
    }),
    prisma.paiement.findMany({
      where: { datePaiement: { gte: monthStart, lte: monthEnd } },
      select: { type: true, montant: true, montantFcfa: true, invoice: { select: { devise: true } } },
    }),
    // Proformas ayant atteint "Valider" (même si elles ont depuis progressé vers
    // Payer/Solde), classées sur dateValidation si connue, sinon dateCreation
    // (proformas validées avant l'ajout de ce champ — voir HISTORIQUE.md).
    prisma.invoice.findMany({
      where: ventesDeLaPeriode({ gte: monthStart, lte: monthEnd }),
      select: {
        id: true,
        numero: true,
        totalTTC: true,
        dateValidation: true,
        dateCreation: true,
        client: { select: { id: true, nom: true } },
      },
    }),
  ]);

  // "Entrées" = uniquement les recettes liées à un paiement de proforma (CA réel) — les
  // apports de caisse et transferts entre caisses n'ont jamais de `paiement.invoice` lié,
  // donc ce seul critère les exclut naturellement (plus fiable que la détection par regex
  // sur le libellé, encore utilisée côté dépenses où la notion ne s'applique pas).
  // Une dépense de budget annulée et sa contre-écriture s'annulent : exclues des deux côtés.
  const reportingEntries = monthEntries.filter((e) => !isEcritureAnnulee(e));
  const entreesLines = reportingEntries.filter(
    (e) => e.type === OperationType.RECETTE && !!e.paiement?.invoice
  );
  const autresMouvementsLines = reportingEntries.filter(
    (e) => e.type === OperationType.RECETTE && !e.paiement?.invoice
  );
  const sortiesLines = reportingEntries.filter(
    (e) => e.type === OperationType.DEPENSE && !isInternalTransferOut(e.libelle, visibleIdsSet)
  );
  const entreesTotal = entreesLines.reduce((s, e) => s + e.montant, 0);
  const autresMouvementsTotal = autresMouvementsLines.reduce((s, e) => s + e.montant, 0);
  const sortiesTotal = sortiesLines.reduce((s, e) => s + e.montant, 0);

  // Fluctuation quotidienne (recettes/dépenses/proformas validées par jour du mois),
  // avec le détail des lignes concernées pour le dialog de détail au clic.
  interface DailyFluctuationBucket {
    day: string;
    date: string;
    recettes: number;
    depenses: number;
    proformasValidees: number;
    recettesDetail: RecetteDetailLine[];
    depensesDetail: DepenseDetailLine[];
    proformasValideesDetail: ProformaValideeDetailLine[];
  }

  const dailyMap = new Map<string, DailyFluctuationBucket>();
  for (const d of eachDayOfInterval({ start: monthStart, end: monthEnd })) {
    const key = format(d, 'yyyy-MM-dd');
    dailyMap.set(key, {
      day: format(d, 'd'),
      date: key,
      recettes: 0,
      depenses: 0,
      proformasValidees: 0,
      recettesDetail: [],
      depensesDetail: [],
      proformasValideesDetail: [],
    });
  }
  for (const e of reportingEntries) {
    const bucket = dailyMap.get(format(e.date_operation, 'yyyy-MM-dd'));
    if (!bucket) continue;
    const client = e.paiement?.invoice?.client
      ? { id: e.paiement.invoice.client.id, nom: e.paiement.invoice.client.nom }
      : null;

    if (e.type === OperationType.RECETTE && !!e.paiement?.invoice) {
      bucket.recettes += e.montant;
      bucket.recettesDetail.push({
        id: e.id,
        libelle: e.libelle,
        montant: e.montant,
        caisse: e.cashRegister.name,
        client,
        resteAPayer: e.paiement?.invoice ? Number(e.paiement.invoice.resteAPayer) : 0,
      });
    } else if (e.type === OperationType.DEPENSE && !isInternalTransferOut(e.libelle, visibleIdsSet)) {
      bucket.depenses += e.montant;
      bucket.depensesDetail.push({
        id: e.id,
        libelle: e.libelle,
        montant: e.montant,
        caisse: e.cashRegister.name,
        client,
      });
    }
  }
  for (const inv of validatedInvoices) {
    const refDate = inv.dateValidation ?? inv.dateCreation;
    const bucket = dailyMap.get(format(refDate, 'yyyy-MM-dd'));
    if (!bucket) continue;
    const totalTTC = Number(inv.totalTTC);
    bucket.proformasValidees += totalTTC;
    bucket.proformasValideesDetail.push({
      id: inv.id,
      numero: inv.numero,
      totalTTC,
      client: inv.client ? { id: inv.client.id, nom: inv.client.nom } : null,
    });
  }

  const totalPaiements = (type: PaiementType) =>
    monthPaiements.filter((p) => p.type === type).reduce((s, p) => s + paiementEnFcfa(p, p.invoice.devise), 0);
  const paiementSum = totalPaiements(PaiementType.PAIEMENT);
  const depenseSum = totalPaiements(PaiementType.DEPENSE);

  return {
    entreesLines: entreesLines.map((e) => ({
      id: e.id,
      date: e.date_operation,
      libelle: e.libelle,
      montant: e.montant,
      caisse: e.cashRegister.name,
      isApportDeCaisse: !!e.isApportDeCaisse,
      client: e.paiement?.invoice?.client
        ? { id: e.paiement.invoice.client.id, nom: e.paiement.invoice.client.nom }
        : null,
    })),
    entreesTotal,
    autresMouvementsTotal,
    autresMouvementsLines: autresMouvementsLines.map((e) => ({
      id: e.id,
      date: e.date_operation,
      libelle: e.libelle,
      montant: e.montant,
      caisse: e.cashRegister.name,
      isApportDeCaisse: !!e.isApportDeCaisse,
    })),
    sortiesLines: sortiesLines.map((e) => ({
      id: e.id,
      date: e.date_operation,
      libelle: e.libelle,
      montant: e.montant,
      caisse: e.cashRegister.name,
      client: e.paiement?.invoice?.client
        ? { id: e.paiement.invoice.client.id, nom: e.paiement.invoice.client.nom }
        : null,
    })),
    sortiesTotal,
    fluctuation: Array.from(dailyMap.values()),
    margeProformaDuMois: Number(paiementSum) - Number(depenseSum),
  };
}

// --- Sans « Voir les montants des statistiques » : les nombres seulement ------------------
// Aucune somme d'argent : ni caisse, ni chiffre d'affaires, ni marge, ni reste à payer.
async function getVueQuantites(now: Date) {
  const debutAnnee = startOfYear(now);
  const debutMois = startOfMonth(now);
  const finMois = endOfMonth(now);
  const debut12Mois = startOfMonth(subMonths(now, 11));

  const [statutsAnnee, statutsTous, ventes12Mois, soldees, impayesAnciens, encaissementsMois, clientsDebiteurs] = await Promise.all([
    prisma.invoice.groupBy({ by: ['statut'], where: { dateCreation: { gte: debutAnnee, lte: now } }, _count: { _all: true } }),
    prisma.invoice.groupBy({ by: ['statut'], _count: { _all: true } }),
    prisma.invoice.findMany({ where: ventesDeLaPeriode({ gte: debut12Mois, lte: now }), select: { dateValidation: true, dateCreation: true } }),
    prisma.invoice.findMany({
      where: { statut: StatusFacture.Solde, dateCreation: { gte: subMonths(now, 12) } },
      select: {
        dateCreation: true,
        paiements: { where: { type: PaiementType.PAIEMENT }, orderBy: { datePaiement: 'desc' }, take: 1, select: { datePaiement: true } },
      },
    }),
    prisma.invoice.findMany({
      where: { statut: { in: IMPAYE_STATUSES }, resteAPayer: { gt: 0 }, dateCreation: { lte: subDays(now, 30) } },
      select: { id: true, numero: true, dateCreation: true, client: { select: { nom: true } } },
      orderBy: { dateCreation: 'asc' },
    }),
    prisma.paiement.count({ where: { type: PaiementType.PAIEMENT, datePaiement: { gte: debutMois, lte: finMois } } }),
    prisma.invoice.groupBy({ by: ['clientId'], where: { resteAPayer: { gt: 0 }, statut: { in: IMPAYE_STATUSES } } }),
  ]);

  const compte = (lignes: { statut: StatusFacture; _count: { _all: number } }[]) =>
    Object.fromEntries(Object.values(StatusFacture).map((s) => [s, lignes.find((l) => l.statut === s)?._count._all ?? 0])) as Record<StatusFacture, number>;
  const parStatut = compte(statutsAnnee);
  const tous = compte(statutsTous);
  const emises = Object.entries(tous).filter(([s]) => s !== StatusFacture.Brouillon).reduce((a, [, n]) => a + n, 0);
  const tauxConversion = emises > 0 ? Math.round(((tous.Payer + tous.Solde) / emises) * 1000) / 10 : 0;

  const mois = eachMonthOfInterval({ start: debut12Mois, end: now });
  const ventesParMois = mois.map((m) => ({ month: format(m, 'MMM yy', { locale: fr }), ventes: 0, cle: format(m, 'yyyy-MM') }));
  for (const v of ventes12Mois) {
    const p = ventesParMois.find((x) => x.cle === format(v.dateValidation ?? v.dateCreation, 'yyyy-MM'));
    if (p) p.ventes++;
  }
  const ventesDuMois = ventesParMois[ventesParMois.length - 1]?.ventes ?? 0;

  const delais = soldees
    .map((inv) => (inv.paiements[0]?.datePaiement ? differenceInDays(inv.paiements[0].datePaiement, inv.dateCreation) : null))
    .filter((d): d is number => d !== null && d >= 0);

  return {
    montantsMasques: true as const,
    parStatut,
    ventesParMois: ventesParMois.map(({ month, ventes }) => ({ month, ventes })),
    ventesDuMois,
    encaissementsMois,
    clientsDebiteurs: clientsDebiteurs.length,
    tauxConversion,
    delaiMoyenReglement: delais.length ? Math.round(delais.reduce((a, b) => a + b, 0) / delais.length) : null,
    impayesAnciens: {
      count: impayesAnciens.length,
      liste: impayesAnciens.slice(0, 10).map((inv) => ({
        id: inv.id,
        numero: inv.numero,
        client: inv.client.nom,
        anciennete: differenceInDays(now, inv.dateCreation),
      })),
    },
  };
}

export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("dashboard")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const view = searchParams.get('view') === 'month' ? 'month' : 'global';
    const now = new Date();

    if (!peut(droits, DROIT_MONTANTS_STATS)) {
      return NextResponse.json({ view, ...(await getVueQuantites(now)) });
    }

    const snapshot = await getTresorerieSnapshot(now);
    const tresorerie = {
      cashRegisters: snapshot.cashRegisters,
      soldeTotal: snapshot.soldeTotal,
      trend: snapshot.trend,
    };

    if (view === 'month') {
      const month = await getMonthView(now, snapshot.visibleIds, snapshot.visibleIdsSet);
      return NextResponse.json({ view, tresorerie, ...month });
    }

    const cashFlowEvolution = buildCashFlowEvolution(snapshot.entries13Mois, snapshot.soldeTotal, now);
    const { monthlyEvolution, autresMouvementsTotal } = await getMonthlyEvolution(now, snapshot.entries13Mois, snapshot.visibleIdsSet);
    const global = await getGlobalView(now);
    return NextResponse.json({ view, tresorerie, cashFlowEvolution, monthlyEvolution, autresMouvementsTotal, ...global });
  } catch (error) {
    console.error('Erreur lors de la récupération du dashboard :', error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}
