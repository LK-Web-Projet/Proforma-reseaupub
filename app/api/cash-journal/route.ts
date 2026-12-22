import { NextResponse } from 'next/server';
import { OperationType, CategorieDepense } from '@prisma/client';
import prisma from '@/lib/prisma';
import { isErreurCaisse, recordCashMovement, transfererEntreCaisses } from '@/lib/cashJournal';
import { clotureEnCours } from '@/lib/cloturePeriode';
import { requireCaisseUser } from '@/lib/budgetAuth';
import { requirePage } from '@/lib/authz';

// GET — écritures et soldes des caisses : réservé aux rôles qui ont la page Finance.
export async function GET(request: Request) {
  const refus = await requirePage('finance');
  if (refus) return refus;
  try {
    const { searchParams } = new URL(request.url);
    const cashRegisterId = searchParams.get('cashRegisterId');
    const year = searchParams.get('year');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: any = {};

    if (cashRegisterId) {
      where.cashRegisterId = parseInt(cashRegisterId);
    }
    
    if (year) {
      const targetYear = parseInt(year, 10);
      where.date_operation = {
        gte: new Date(targetYear, 0, 1),
        lt: new Date(targetYear + 1, 0, 1),
      };
    }

    // Caisses et écritures lues en même temps (la base est distante : chaque attente compte).
    const [cashRegisters, cloture, cashJournalEntries] = await Promise.all([
      prisma.cashRegister.findMany({ orderBy: { name: 'asc' } }),
      clotureEnCours(prisma),
      prisma.cashJournal.findMany({
      where,
      orderBy: {
        id: 'asc',
      },
      include: {
        cashRegister: { select: { name: true } },
        attachments: true,
        // Lot de paiement des prestataires reçu de CampTrack : détail consultable depuis l'écriture.
        lotPaiement: { select: { reference: true, referenceOperateur: true, campagneNom: true, nbBeneficiaires: true, detail: true } },
        // Catégorie : une dépense de budget dont la ligne est catégorisée garde celle de sa ligne.
        budgetDepense: { select: { annuleeAt: true, demandeBudgetId: true, ligne: { select: { categorie: true } } } },
        paiement: { select: { type: true, invoice: { select: { id: true, numero: true } } } },
        paiementCampTrack: { select: { reference: true } },
        annulation: { select: { id: true, motifAnnulation: true } },
      },
      }),
    ]);

    return NextResponse.json({ cashRegisters, cashJournalEntries, dateCloture: cloture?.dateVerrouillage ?? null });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'An error occurred while fetching cash journal data.' }, { status: 500 });
  }
}

// POST — saisie directe au journal de caisse (recette, dépense, transfert), hors circuit budget :
// réservée au droit « Saisir au journal de caisse » (Paramètres > Rôles).
export async function POST(request: Request) {
  const caps = await requireCaisseUser();
  if (caps instanceof NextResponse) return caps;
  const userId = caps.userId;
  try {
    const body = await request.json();
    const { libelle, type, montant, date_operation, cashRegisterId, destinationCashRegisterId, isApportDeCaisse: isApportDeCaisseFromFrontend, categorie } = body;

    if (!libelle || !type || !montant || !date_operation || !cashRegisterId) {
      return NextResponse.json({ error: 'Missing required fields.' }, { status: 400 });
    }

    // Dépense hors budget : la catégorie est obligatoire (analyse des dépenses par catégorie).
    if (type === OperationType.DEPENSE && !Object.values(CategorieDepense).includes(categorie)) {
      return NextResponse.json({ error: 'Choisissez la catégorie de la dépense.' }, { status: 400 });
    }

    if (!Object.values(OperationType).includes(type)) {
      return NextResponse.json({ error: "Type d'opération inconnu." }, { status: 400 });
    }

    const parsedCashRegisterId = parseInt(cashRegisterId);
    const parsedMontant = parseFloat(montant);
    const parsedDateOperation = new Date(date_operation);

    const commun = { montant: parsedMontant, libelle, date_operation: parsedDateOperation, createdById: userId };
    const result = await prisma.$transaction(async (tx) => {
      if (type === OperationType.TRANSFERT) {
        return transfererEntreCaisses(tx, { ...commun, sourceId: parsedCashRegisterId, destinationId: parseInt(destinationCashRegisterId) });
      }
      return recordCashMovement(tx, {
        ...commun,
        cashRegisterId: parsedCashRegisterId,
        type,
        isApportDeCaisse: isApportDeCaisseFromFrontend,
        categorie: type === OperationType.DEPENSE ? (categorie as CategorieDepense) : null,
      });
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error: Error | unknown) {
    if (isErreurCaisse(error)) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
    console.error(error);
    return NextResponse.json({ error: (error as Error).message || 'An error occurred while creating the cash journal entry.' }, { status: 500 });
  }
}
