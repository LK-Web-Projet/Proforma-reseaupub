import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { Prisma, StatutFactureFournisseur } from "@prisma/client";
import { auth } from "@clerk/nextjs/server";
import { saveFactureFournisseurPieceJointe, describeFsError } from "@/lib/uploadFactureFournisseur";
import { peut, safeCreatedById, requireAnyPage, requirePermission } from "@/lib/authz";
import { lireChampsFiche } from "@/lib/miseAJourFiche";
import { appliquerFiche } from "@/lib/miseAJourFicheServeur";
import { exigeBonDeCommande } from "@/lib/typeFournisseur";
import { refusCommandeFacture, refusLigneBudgetFacture, refusMontantFactureCommande } from "@/lib/commandeFournisseurSuivi";
import { etatEcheance } from "@/lib/retardPaiement";
import { getDelaisPaiement } from "@/lib/retardPaiementServeur";
import { lireFacturePrestataire, type ResultatLecturePrestataire } from "@/lib/factureNormaliseeServeur";

// GET /api/factures-fournisseurs - Récupérer toutes les factures fournisseurs
export async function GET(req: NextRequest) {
  const refusAcces = await requireAnyPage(["fournisseurs"]);
  if (refusAcces) return refusAcces;
  try {
    const { searchParams } = new URL(req.url);

    const fournisseurId = searchParams.get("fournisseurId");
    const status = searchParams.get("status");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const year = searchParams.get("year");
    // ?retard=1 : seulement les factures en retard de paiement, toutes périodes confondues.
    const retardSeulement = searchParams.get("retard") === "1";

    const where: Prisma.FactureFournisseurWhereInput = {};

    if (fournisseurId) {
      where.fournisseurId = fournisseurId;
    }

    if (status) {
      const parsedStatus = Object.values(StatutFactureFournisseur).find(
        (s) => s === status,
      );

      if (parsedStatus) {
        where.status = parsedStatus;
      }
    }

    if (retardSeulement) {
      // Une facture en retard reste à payer, quelle que soit sa date.
      where.status = "EN_ATTENTE";
    } else if (year === "ALL") {
      // Aucun filtre de date : toutes les périodes.
    } else if (year) {
      const parsedYear = parseInt(year, 10);

      if (!Number.isNaN(parsedYear)) {
        where.date = {
          gte: new Date(parsedYear, 0, 1),
          lt: new Date(parsedYear + 1, 0, 1),
        };
      }
    } else if (startDate || endDate) {
      const dateFilter: Prisma.DateTimeFilter = {};

      if (startDate) {
        dateFilter.gte = new Date(startDate);
      }

      if (endDate) {
        dateFilter.lte = new Date(endDate);
      }

      where.date = dateFilter;
    } else {
      const currentYear = new Date().getFullYear();

      where.date = {
        gte: new Date(currentYear, 0, 1),
        lt: new Date(currentYear + 1, 0, 1),
      };
    }

    const factures = await prisma.factureFournisseur.findMany({
      where,
      include: {
        fournisseur: true,
        // Bon de commande réglé par la facture (colonne de la liste des factures).
        commande: { select: { id: true, numero: true, fournisseurId: true } },
      },
      orderBy: {
        date: "desc",
      },
    });

    // Échéance de paiement selon le type du prestataire (ligne rouge et bouton clignotant à l'écran).
    const delais = await getDelaisPaiement();
    const maintenant = new Date();
    const avecEcheance = factures.map((f) => ({
      ...f,
      echeance: etatEcheance(f, f.fournisseur.typeFournisseur, delais, maintenant),
    }));

    return NextResponse.json(
      retardSeulement ? avecEcheance.filter((f) => f.echeance?.enRetard) : avecEcheance,
      { status: 200 },
    );
  } catch (error) {
    console.error(
      "Erreur lors de la récupération des factures fournisseurs:",
      error,
    );
    return NextResponse.json(
      { message: "Erreur interne du serveur" },
      { status: 500 },
    );
  }
}

// POST /api/factures-fournisseurs - Créer une nouvelle facture fournisseur avec pièce jointe
export async function POST(req: NextRequest) {
  const droitsAcces = await requirePermission("fournisseurs.factureEnregistrer");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  try {
    const { userId } = await auth();
    const formData = await req.formData();

    const file = formData.get("pieceJointe") as File | null;
    let reference = formData.get("reference") as string | null;
    let montant = formData.get("montant") as string | null;
    let date = formData.get("date") as string | null;
    const fournisseurId = formData.get("fournisseurId") as string | null;
    const statusValue = formData.get("status");
    // Bon de commande réglé par cette facture (facultatif) : il doit être du même prestataire.
    const commandeId = (formData.get("commandeId") as string | null) || null;
    // Prestataire interne / externe : rattachement direct (facultatif) à une ligne de budget.
    const ligneBudgetId = (formData.get("ligneBudgetId") as string | null) || null;

    // Facture lue dans le PDF (e-MECeF) : contrôles refaits (au nom de l'entreprise, doublon, IFU du
    // prestataire, montant du bon) ; référence et date du document ; montant = celui du bon (facture
    // d'un bon), sinon le total du document. Scan ou photo : saisie à la main, comme avant.
    let lu: ResultatLecturePrestataire | null = null;
    if (file && file.size > 0) {
      const r = await lireFacturePrestataire({ octets: new Uint8Array(await file.arrayBuffer()), nom: file.name, type: file.type }, { fournisseurId, commandeId, peutModifierFournisseur: peut(droitsAcces, "fournisseurs.modifier") });
      if (r.lisible && r.lecture) {
        const refus = r.controles.find((c) => c.niveau === "BLOQUANT");
        if (refus) return NextResponse.json({ message: refus.message }, { status: 400 });
        lu = r;
        reference = r.lecture.reference ?? reference;
        date = r.lecture.dateEmission ?? date;
        if (commandeId) {
          const bon = await prisma.commandeFournisseur.findUnique({ where: { id: commandeId }, select: { montantNet: true } });
          if (bon) montant = String(Number(bon.montantNet));
        } else if (r.lecture.total !== null) {
          montant = String(r.lecture.total);
        }
      }
    }

    const status =
      typeof statusValue === "string"
        ? (Object.values(StatutFactureFournisseur).find(
            (s) => s === statusValue,
          ) ?? StatutFactureFournisseur.EN_ATTENTE)
        : StatutFactureFournisseur.EN_ATTENTE;

    // Procédure de paiement : une facture ne naît jamais « payée » ; elle le devient quand une
    // dépense de budget (solde du bon de commande) la règle.
    if (status === StatutFactureFournisseur.PAYEE) {
      return NextResponse.json(
        { message: "Une facture fournisseur passe « payée » par le paiement de son solde (dépense de budget), pas à la saisie." },
        { status: 400 },
      );
    }

    // Facture d'un « Fournisseur » : bon de commande obligatoire (le solde du bon la passera
    // « payée »). Prestataire interne / externe : bon facultatif, rattachement possible à une ligne de
    // budget (ex. budget mensuel de la comptabilité pour la paie), réglée par des dépenses sur cette ligne.
    const prestataire = fournisseurId
      ? await prisma.fournisseur.findUnique({ where: { id: fournisseurId }, select: { typeFournisseur: true } })
      : null;
    if (exigeBonDeCommande(prestataire?.typeFournisseur) && !commandeId) {
      return NextResponse.json(
        { message: "Ce prestataire est un fournisseur : choisissez le bon de commande auquel répond cette facture." },
        { status: 400 },
      );
    }
    if (commandeId && ligneBudgetId) {
      return NextResponse.json(
        { message: "Une facture est rattachée soit à un bon de commande, soit à une ligne de budget, pas aux deux." },
        { status: 400 },
      );
    }
    // Facture d'un bon : le bon doit être validé (son budget vient de lui).
    if (commandeId) {
      const refusBon = await refusCommandeFacture(prisma, { commandeId, fournisseurId });
      if (refusBon) return NextResponse.json({ message: refusBon }, { status: 400 });
    }

    if (!reference || !montant || !date || !fournisseurId) {
      return NextResponse.json(
        {
          message:
            "Les champs référence, montant, date et fournisseur sont requis.",
        },
        { status: 400 },
      );
    }

    const montantNumber = parseFloat(montant);
    if (Number.isNaN(montantNumber)) {
      return NextResponse.json(
        { message: "Le montant saisi est invalide." },
        { status: 400 },
      );
    }

    const dateValue = new Date(date);
    if (Number.isNaN(dateValue.getTime())) {
      return NextResponse.json(
        { message: "La date saisie est invalide." },
        { status: 400 },
      );
    }

    // Facture d'un bon de commande : même montant que le bon, une seule facture active par bon.
    if (commandeId) {
      const refusMontant = await refusMontantFactureCommande(prisma, { commandeId, montant: montantNumber });
      if (refusMontant) return NextResponse.json({ message: refusMontant }, { status: 400 });
    }
    // Facture directe sur une ligne de budget : ligne accordée d'un budget validé (même
    // partiellement) et ouvert, et pas plus que ce qui reste à engager sur la ligne.
    if (ligneBudgetId) {
      const refusLigne = await refusLigneBudgetFacture(prisma, { ligneBudgetId, montant: montantNumber });
      if (refusLigne) return NextResponse.json({ message: refusLigne }, { status: 400 });
    }

    const existing = await prisma.factureFournisseur.findUnique({
      where: { fournisseurId_reference: { fournisseurId, reference } },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        {
          message: `Ce prestataire a déjà une facture n° « ${reference} » : vérifiez qu'elle n'est pas saisie deux fois.`,
        },
        { status: 409 },
      );
    }

    const pieceJointeUrl = file
      ? await saveFactureFournisseurPieceJointe(file)
      : null;
    const createdById = await safeCreatedById(prisma, userId);

    const newFacture = await prisma.factureFournisseur.create({
      data: {
        reference,
        montant: montantNumber,
        date: dateValue,
        fournisseurId,
        status,
        pieceJointe: pieceJointeUrl,
        createdById,
        commandeId,
        ligneBudgetId,
        ...(lu?.lecture
          ? {
              lueAutomatiquement: true,
              codeMecef: lu.lecture.codeMecef,
              totalDocument: lu.lecture.total,
              aibPayeEnLigne: lu.lecture.aibPaye,
            }
          : {}),
      },
    });
    // Fiche du prestataire complétée d'après la facture (IFU, téléphone, adresse, e-mail cochés à
    // l'écran ; proposition recalculée ici : un champ vide se complète, une valeur ne se remplace
    // qu'avec le droit « Modifier un prestataire »).
    if (lu?.ficheFournisseur) {
      const auteurFiche = await prisma.user.findUnique({ where: { id: droitsAcces.userId }, select: { nom: true } }).catch(() => null);
      await appliquerFiche(lu.ficheFournisseur, lireChampsFiche(formData.get("majFiche")), { reference, auteurEmail: droitsAcces.email, auteurNom: auteurFiche?.nom ?? null });
    }

    return NextResponse.json(newFacture, { status: 201 });
  } catch (error) {
    console.error(
      "Erreur lors de la création de la facture fournisseur:",
      error,
    );

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return NextResponse.json(
          { message: "Ce prestataire a déjà une facture avec ce numéro." },
          { status: 409 },
        );
      }
      if (error.code === "P2003") {
        return NextResponse.json(
          { message: "Le fournisseur sélectionné est introuvable." },
          { status: 400 },
        );
      }
    }

    const fsMessage = describeFsError(error);
    if (fsMessage) {
      return NextResponse.json({ message: fsMessage }, { status: 500 });
    }

    return NextResponse.json(
      { message: "Erreur interne du serveur" },
      { status: 500 },
    );
  }
}
