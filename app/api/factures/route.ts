import { acompteDe, echeancierParDefaut, lireEcheancier, refusEcheancier } from "@/lib/echeancier";
import { lireEcheancierHabituel } from "@/lib/ficheClient";
import { appliquerRegleRemise, calculerRemiseServeur, lireReglesRemise, MotifRemiseRequis, notifierRemiseAApprouver, RefusRemise } from "@/lib/remiseProformaServeur";
import { enregistrerEcheancier } from "@/lib/echeancierServeur";
import { dateValiditeParDefaut, lireJour, refusDateValidite } from "@/lib/validiteProforma";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { TAUX_TVA } from "@/lib/taxes";
import { ENCAISSEMENT_ACTIF } from "@/lib/annulationEcriture";
import { Prisma } from "@prisma/client";
import { auth } from "@clerk/nextjs/server";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { safeCreatedById, getDroits, peut, requirePermission } from "@/lib/authz";
import { filtrePorteeProformas } from "@/lib/proformaPortee";
import { auteurDepuisUtilisateur, journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { fcfa } from "@/lib/proformaHistorique";
import { SELECT_CAMPAGNE_PROFORMA } from "@/lib/campagneProforma";
import { gestionnaireDuCompte, journaliserCreationClient } from "@/lib/crmEtapesServeur";

export async function GET(request: Request) {
  // Liste partagée : les écrans Proforma et Clients reçoivent les proformas complètes ; tout autre
  // utilisateur connecté (formulaire de demande de budget, bons de commande) ne reçoit que de quoi
  // choisir une proforma (numéro, objet, statut, nom du client) — ni montants, ni lignes.
  // Portée : sans « Voir toutes les proformas », la liste complète ne contient que les siennes.
  // La liste réduite (choix d'une proforma, sans montant) reste entière : un demandeur de budget
  // sans la page Proforma doit pouvoir rattacher la proforma de sa campagne.
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const listeComplete = droits.pages.includes("proforma") || droits.pages.includes("client");
  const portee = listeComplete ? filtrePorteeProformas(droits) : null;
  try {
    const { searchParams } = new URL(request.url);

    // Filtres
    const statut = searchParams.get("statut");
    const clientId = searchParams.get("clientId");
    const dateMin = searchParams.get("dateMin");
    const dateMax = searchParams.get("dateMax");
    const objet = searchParams.get("objet");
    const year = searchParams.get("year");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: { [key: string]: any } = {};

    if (statut) where.statut = statut;
    if (clientId) where.clientId = clientId;
    if (objet) where.objet = { contains: objet, mode: "insensitive" };

    if (year) {
      const parsedYear = parseInt(year, 10);
      where.dateCreation = {
        gte: new Date(`${parsedYear}-01-01T00:00:00.000Z`),
        lt: new Date(`${parsedYear + 1}-01-01T00:00:00.000Z`),
      };
    } else if (dateMin || dateMax) {
      where.dateCreation = {};
      if (dateMin) where.dateCreation.gte = new Date(dateMin);
      if (dateMax) where.dateCreation.lte = new Date(dateMax);
    }
    // Si year est vide ET pas de dateMin/dateMax, on affiche TOUTES les factures

    // `?choix=1` : liste légère pour choisir une proforma (caisse, budget, bon de commande), même
    // pour qui a la page Proforma — sans produits, pièces ni gestionnaires, bien plus rapide. Elle
    // garde la portée de la liste complète pour qui l'a.
    if (!listeComplete || searchParams.get("choix") === "1") {
      const choix = await prisma.invoice.findMany({
        where: portee ? { AND: [where, portee] } : where,
        orderBy: { dateCreation: "desc" },
        select: { id: true, numero: true, objet: true, statut: true, client: { select: { nom: true } }, ...SELECT_CAMPAGNE_PROFORMA },
      });
      return NextResponse.json(choix);
    }

    const factures = await prisma.invoice.findMany({
      where: portee ? { AND: [where, portee] } : where,
      orderBy: { dateCreation: "desc" },
      include: {
        client: true,
        produits: true,
        gestionnaires: {
          include: {
            gestionnaire: true,
          },
        },
        servicesCampagne: SELECT_CAMPAGNE_PROFORMA.servicesCampagne,
        // Alertes de la liste (facture normalisée manquante, paiement à réclamer) : pièces et recettes.
        documents: { select: { id: true, type: true, numeroFacture: true, precision: true, dateEnvoiClient: true, delaiRelanceJours: true } },
        _count: { select: { paiements: { where: ENCAISSEMENT_ACTIF } } },
        echeances: { orderBy: { ordre: "asc" } },
      },
    });

    return NextResponse.json(factures.map(({ _count, ...f }) => ({ ...f, aRecette: _count.paiements > 0 })));
  } catch (error) {
    console.error("Erreur lors de la récupération des factures :", error);
    return NextResponse.json(
      { error: "Erreur Interne du Serveur" },
      { status: 500 }
    );
  }
}

// POST /api/factures
export async function POST(request: Request) {
  const droitsAcces = await requirePermission("proforma.creer");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  try {
    const { userId } = await auth();
    const {
      clientNom, objet, produits, gestionnaireId, devise, paymentConditionPercentage, info, isTaxExempt,
      isDiscountEnabled, discountType, discountValue, dateValidite: jourValiditeSaisi, echeancier: echeancierSaisi, motifRemise,
    } = await request.json();

    if (!clientNom || !objet || !produits || !produits.length) {
      return NextResponse.json(
        { error: "Données manquantes pour créer la facture." },
        { status: 400 }
      );
    }
    
    // Date de validité : celle saisie, sinon 30 jours (jamais déjà passée).
    const dateValidite = jourValiditeSaisi ? lireJour(String(jourValiditeSaisi)) : dateValiditeParDefaut();
    const refusValidite = refusDateValidite(dateValidite);
    if (refusValidite) return NextResponse.json({ error: refusValidite }, { status: 400 });
    // Échéancier de paiement : celui saisi, sinon celui qui découle de l'acompte indiqué, sinon le délai
    // de paiement habituel du client, sinon le modèle standard.
    const habituel =
      Array.isArray(echeancierSaisi) || paymentConditionPercentage != null
        ? null
        : lireEcheancierHabituel((await prisma.client.findFirst({ where: { nom: clientNom }, select: { echeancierHabituel: true } }))?.echeancierHabituel);
    const echeancier = Array.isArray(echeancierSaisi)
      ? lireEcheancier(echeancierSaisi)
      : habituel ?? echeancierParDefaut(paymentConditionPercentage);
    const refusEch = refusEcheancier(echeancier);
    if (refusEch) return NextResponse.json({ error: refusEch }, { status: 400 });

    // Vérification : un produit existant (produitId) est requis pour chaque ligne.
    const produitIds = produits.map((p: { produitId?: string }) => p.produitId);
    if (produitIds.some((id: string | undefined) => !id)) {
      return NextResponse.json(
        { error: "Un produit existant (produitId) est requis pour chaque ligne." },
        { status: 400 }
      );
    }

    // Remise encadrée : seuil, plafond et droit « hors limite » (lib/remiseProforma.ts).
    const reglesRemise = await lireReglesRemise();
    const horsLimite = peut(droitsAcces, "proforma.remiseHorsLimite");
    let remiseANotifier = false;
    let demandeurRemise: string | null = null;

    // Utilisation d'une transaction pour garantir l'intégrité des données
    const newInvoice = await prisma.$transaction(async (tx) => {
    // 0. Récupérer la config entreprise depuis la DB
      const entreprise = await getEntrepriseConfig();
      const createdById = await safeCreatedById(tx, userId);

      // 1. Gestion du client : trouver ou créer
      let client: { id: string; nom: string; adresse: string | null; email: string | null; telephone: string | null; } | null = await tx.client.findFirst({
        where: { nom: clientNom },
      });

      if (!client) {
        // Nouveau client saisi sur la proforma : prospect, commercial attitré = celui de la proforma (à
        // défaut, celui qui la crée), première ligne de l'historique des étapes.
        const commercialProforma =
          typeof gestionnaireId === "string" && gestionnaireId
            ? (await tx.gestionnaire.findUnique({ where: { id: gestionnaireId }, select: { id: true } }))?.id ?? null
            : null;
        client = await tx.client.create({
          data: {
            nom: clientNom,
            createdById,
            responsableId: commercialProforma ?? (await gestionnaireDuCompte(tx, droitsAcces)),
          },
        });
        await journaliserCreationClient(tx, client.id, { email: droitsAcces.email }, "Création de la fiche depuis une proforma");
      }

      // 2. Calcul des totaux
      let totalHT = 0;
      for (const prod of produits) {
        const quantite = Number(prod.quantite) || 1;
        const prixUnitaire = Number(prod.prixUnitaire) || 0;
        const duree = Number(prod.duree) || 1;
        const inclureDuree = prod.includeduree ?? false;
        let montantTotalLigne = quantite * prixUnitaire;
        if (inclureDuree) {
          montantTotalLigne *= duree;
        }
        totalHT += montantTotalLigne;
      }
      const discountAmount = isDiscountEnabled
        ? Math.min(
            discountType === "MONTANT" ? Number(discountValue) || 0 : totalHT * ((Number(discountValue) || 0) / 100),
            totalHT
          )
        : 0;
      const totalHTApresRemise = totalHT - discountAmount;
      const tva = isTaxExempt ? 0 : totalHTApresRemise * TAUX_TVA;
      const totalTTC = totalHTApresRemise + tva;

      // 3. Génération du numéro de facture
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      const shortYear = year.toString().slice(-2);
      const lastInvoiceOfTheYear = await tx.invoice.findFirst({
        where: {
          numero: {
            startsWith: `RP-PRO-${shortYear}/`,
          },
        },
        orderBy: {
          numero: 'desc',
        },
      });

      let nextSequence = 1;
      if (lastInvoiceOfTheYear) {
        const lastSequence = parseInt(lastInvoiceOfTheYear.numero.split('-').pop() || '0', 10);
        nextSequence = lastSequence + 1;
      }

      const formattedMonth = month.toString().padStart(2, '0');
      const formattedSequence = nextSequence.toString().padStart(4, '0');
      const newNumero = `RP-PRO-${shortYear}/${formattedMonth}-${formattedSequence}`;

      const auteurRemise = await auteurDepuisUtilisateur(tx, createdById);
      const regleRemise = appliquerRegleRemise({
        calcul: await calculerRemiseServeur(tx, produits, { active: isDiscountEnabled, type: discountType, valeur: discountValue }, devise || "XOF", reglesRemise),
        regles: reglesRemise,
        horsLimite,
        motif: typeof motifRemise === "string" ? motifRemise : null,
        actuel: null,
        auteur: { email: auteurRemise?.email ?? droitsAcces.email, nom: auteurRemise?.nom ?? null },
      });
      remiseANotifier = regleRemise.aNotifier;
      demandeurRemise = auteurRemise?.nom ?? droitsAcces.email;

      // 4. Création de la facture
      const facture = await tx.invoice.create({
        data: {
          numero: newNumero,
          objet,
          clientId: client.id,
          statut: "Brouillon",
          totalHT,
          tva,
          totalTTC,
          resteAPayer: totalTTC, // Initialiser le reste à payer avec le total TTC
          societeNom: entreprise.nom,
          societeIFU: entreprise.ifu,
          societeAdresse: entreprise.adresse,
          devise: devise || "XOF",
          paymentConditionPercentage: acompteDe(echeancier),
          dateValidite,
          info,
          isTaxExempt: isTaxExempt || false,
          isDiscountEnabled: isDiscountEnabled || false,
          discountType: discountType || "POURCENTAGE",
          discountValue: isDiscountEnabled ? (Number(discountValue) || 0) : 0,
          discountAmount,
          ...regleRemise.data,
          createdById,
        },
      });

      await enregistrerEcheancier(tx, facture.id, echeancier);

      // 4. Création des lignes de produits (séquentiel : une transaction interactive Prisma
      // est liée à une seule connexion, donc des requêtes concurrentes via Promise.all ne
      // s'exécutent pas réellement en parallèle — elles ajoutent juste de la latence et
      // risquent de dépasser le timeout de la transaction).
      for (const p of produits as { produitId: string; quantite: number; prixUnitaire: number; duree: number; includeduree: boolean; designation: string; uniteDuree: "jour" | "heure" | "mois"; }[]) {
        const quantite = Number(p.quantite) || 1;
        const prixUnitaire = Number(p.prixUnitaire) || 0;
        const duree = Number(p.duree) || 1;
        const inclureDuree = p.includeduree ?? false;
        let montantTotal = quantite * prixUnitaire;
        if (inclureDuree) {
          montantTotal *= duree;
        }

        const produit = await tx.produit.findUnique({
          where: { id: p.produitId },
        });
        if (!produit) {
          throw new Error(`Produit introuvable (produitId: ${p.produitId}).`);
        }

        await tx.invoiceProduit.create({
          data: {
            invoiceId: facture.id,
            productId: produit.id,
            designation: p.designation,
            quantite,
            prixUnitaire,
            duree,
            uniteDuree: p.uniteDuree || "jour",
            montantTotal,
            includeduree: inclureDuree,
          },
        });
      }

      // 5. Association du gestionnaire (si fourni)
      if (gestionnaireId) {
        await tx.invoiceGestionnaire.create({
          data: {
            invoiceId: facture.id,
            gestionnaireId: gestionnaireId,
          },
        });
      }

      await journaliserProforma(
        tx,
        facture.id,
        "CREATION",
        `Proforma ${facture.numero} créée pour ${client.nom} — ${facture.objet} — ${fcfa(Number(facture.totalTTC))} TTC`,
        await auteurDepuisUtilisateur(tx, createdById),
        { totalTTC: Number(facture.totalTTC) }
      );
      if (regleRemise.historique) {
        await journaliserProforma(tx, facture.id, "REMISE", regleRemise.historique, auteurRemise, { taux: Number(facture.remiseTaux), accord: facture.remiseAccord });
      }

      return facture;
    }, {
      timeout: 15000, // 15 secondes — même valeur que la transaction d'édition (app/api/factures/[id]/route.ts)
    });

    if (remiseANotifier) {
      const p = await prisma.invoice.findUnique({ where: { id: newInvoice.id }, include: { client: { select: { nom: true } } } });
      if (p) await notifierRemiseAApprouver(p, demandeurRemise).catch((e) => console.error("[remise] notification :", e));
    }
    return NextResponse.json(newInvoice, { status: 201 });
  } catch (error) {
    if (error instanceof RefusRemise) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof MotifRemiseRequis) {
      return NextResponse.json({ error: error.message, motifRemiseRequis: true, taux: error.taux, seuil: error.seuil }, { status: 409 });
    }
    console.error("Erreur lors de la création de la facture :", error);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        const target = (error.meta?.target as string[])?.join(', ');
        return NextResponse.json(
          { error: `Unicité violée: le champ '${target}' existe déjà.` },
          { status: 409 }
        );
      }
    }
    if (error instanceof Error && error.message.startsWith("Produit introuvable")) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Erreur Interne du Serveur" },
      { status: 500 }
    );
  }
}
