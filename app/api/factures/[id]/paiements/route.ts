import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { join } from "path";
import { mkdirSync, existsSync } from "fs";
import { writeFile } from "fs/promises";
import { assertAllowedUpload, safeUploadFileName } from "@/lib/uploadSecurity";
import { auth } from "@clerk/nextjs/server";
import { CategorieDepense, NatureDepense, NatureEncaissement, SourceDepense } from "@prisma/client";
import { codeMoyenSchema } from "@/lib/moyensPaiement";
import { erreurMoyenEtCaisse } from "@/lib/moyensPaiementServeur";
import { DepenseError, enregistrerDepense } from "@/lib/depenses/enregistrerDepense";
import { PaiementCommandeError } from "@/lib/commandeFournisseurSuivi";
import { CaisseError, isErreurCaisse, recordCashMovement } from "@/lib/cashJournal";
import { ENCAISSEMENT_ACTIF, verrouillerProforma } from "@/lib/annulationEcriture";
import { safeCreatedById } from "@/lib/authz";
import { sendProformaPaiementNotification } from "@/lib/email/proformaPaiement";
import { requireCaisseUser } from "@/lib/budgetAuth";
import { peut, requirePermission } from "@/lib/authz";
import { lireChampsFiche } from "@/lib/miseAJourFiche";
import { completerFicheClient } from "@/lib/miseAJourFicheServeur";
import { proformaDansPortee } from "@/lib/proformaPortee";
import { auteurDepuisUtilisateur, journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { fcfa, libelleStatutProforma } from "@/lib/proformaHistorique";
import { erreurNatureEncaissement, NATURE_ENCAISSEMENT_LABELS, TOLERANCE_ENCAISSEMENT } from "@/lib/encaissement";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { descriptionDocument, validerChampsDocument, type ChampsDocument } from "@/lib/documentProformaServeur";
import { saveDocumentProforma } from "@/lib/uploadDocumentProforma";
import { UploadRejectedError } from "@/lib/uploadSecurity";
import { preparerFactureDeposee, type FactureDeposee } from "@/lib/factureNormaliseeServeur";

// ✅ Schéma de validation
const paiementSchema = z.object({
  montant: z.number().positive("Le montant doit être un nombre positif."),
  // Code du moyen de paiement (Finance → Moyens de paiement) : la caisse doit lui être liée.
  methode: codeMoyenSchema,
  reference: z.string().optional(),
  notes: z.string().optional(),
  datePaiement: z.preprocess(
    (arg) =>
      typeof arg === "string" || arg instanceof Date
        ? new Date(arg)
        : undefined,
    z.date().optional(),
  ),
  cashRegisterId: z.number().optional(),
  type: z.enum(["PAIEMENT", "DEPENSE"]).default("PAIEMENT"),
  // Dépense d'une campagne SANS budget : bon de commande facultatif (avance / solde, ligne de
  // produit ou tout le bon). Une campagne avec budget passe par /api/demandes-budget/[id]/depenses.
  commandeId: z.string().optional(),
  nature: z.nativeEnum(NatureDepense).optional(),
  ligneCommandeId: z.string().optional(),
  factureFournisseurId: z.string().optional(),
  nomReceveur: z.string().optional(),
  // Encaissement : nature (paiement total, acompte, tranche, solde) et facture normalisée réglée —
  // une facture déjà jointe à la proforma (factureDocumentId), ou une nouvelle (fichier `factureFile`
  // + informations `facture`). L'une ou l'autre est obligatoire.
  natureEncaissement: z.nativeEnum(NatureEncaissement).optional(),
  // Proforma en euro ou en dollar : montant réellement entré en caisse, en FCFA (obligatoire).
  montantFcfa: z.number().positive("Le montant reçu en FCFA doit être supérieur à 0.").optional(),
  factureDocumentId: z.string().optional(),
  facture: z
    .object({
      numeroFacture: z.string().optional(),
      montant: z.union([z.number(), z.string()]).optional(),
      dateEmission: z.string().optional(),
      dateEnvoiClient: z.string().optional(),
      delaiRelanceJours: z.union([z.number(), z.string()]).optional(),
      precision: z.string().optional(),
    })
    .optional(),
  // Dépense d'une campagne sans budget : catégorie (mêmes catégories que les lignes de budget).
  categorie: z.nativeEnum(CategorieDepense).optional(),
  // Saisie lancée depuis le journal de caisse (origine notée dans l'historique).
  depuisCaisse: z.boolean().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId } = await auth();
    const { id: invoiceId } = await params;
    const formData = await request.formData();

    const paymentDataString = formData.get("paymentData") as string;
    if (!paymentDataString) {
      return NextResponse.json(
        { error: "Payment data is missing" },
        { status: 400 },
      );
    }

    const paymentData = JSON.parse(paymentDataString);
    const files = formData.getAll("files") as File[];
    // Vérifié AVANT la transaction : un fichier refusé ne doit jamais laisser un paiement enregistré.
    try {
      files.forEach((f) => assertAllowedUpload(f));
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Fichier refusé." }, { status: 400 });
    }

    const validation = paiementSchema.safeParse(paymentData);
    if (!validation.success) {
      // ✅ Correction : remplacer formErrors par format()
      return NextResponse.json(
        { error: "Données invalides", details: validation.error.format() },
        { status: 400 },
      );
    }

    const {
      montant, methode, cashRegisterId, type, commandeId, nature, ligneCommandeId, factureFournisseurId, nomReceveur,
      natureEncaissement, factureDocumentId, facture: champsFacture, categorie, depuisCaisse, montantFcfa, ...rest
    } = validation.data;
    const montantDecimal = parseFloat(montant.toFixed(2));

    // Une dépense imputée à une proforma est une sortie de caisse hors budget : même droit que la
    // saisie directe au journal (les encaissements clients restent ouverts comme avant).
    let auteur = { email: "inconnu", name: null as string | null };
    let peutModifierClient = false;
    if (type === "PAIEMENT") {
      // Encaissement d'une recette client : droit « Enregistrer un encaissement » (page Proforma),
      // sur une proforma de sa portée.
      const droits = await requirePermission("proforma.encaisser");
      if (droits instanceof NextResponse) return droits;
      if (!(await proformaDansPortee(prisma, droits, invoiceId))) {
        return NextResponse.json({ error: "Cette proforma n'est pas dans votre portée (vous ne voyez que les vôtres)." }, { status: 403 });
      }
      auteur = { email: droits.email, name: null };
      peutModifierClient = peut(droits, "client.modifier");
    }
    if (type === "DEPENSE") {
      const caisseCaps = await requireCaisseUser();
      if (caisseCaps instanceof NextResponse) return caisseCaps;
      auteur = { email: caisseCaps.email, name: caisseCaps.name };
      if (!categorie) {
        return NextResponse.json({ error: "Choisissez la catégorie de la dépense." }, { status: 400 });
      }
    }

    // La caisse est celle choisie (plus de caisse imposée pour les espèces depuis le 2026-11-24 :
    // la caisse doit être liée au moyen choisi, voir Finance → Moyens de paiement).
    const finalCashRegisterId = cashRegisterId;
    if (!finalCashRegisterId) {
      return NextResponse.json(
        { error: "Choisissez la caisse de cette opération." },
        { status: 400 },
      );
    }
    // Encaissement : moyen actif, caisse visible et liée à ce moyen (pour une dépense, le même
    // contrôle est fait par enregistrerDepense).
    if (type === "PAIEMENT") {
      const erreurMoyen = await erreurMoyenEtCaisse(prisma, methode, finalCashRegisterId);
      if (erreurMoyen) return NextResponse.json({ error: erreurMoyen }, { status: 400 });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        resteAPayer: true,
        numero: true,
        objet: true,
        statut: true,
        totalTTC: true,
        devise: true,
        client: { select: { nom: true } },
        produits: { select: { designation: true, quantite: true } },
        _count: { select: { paiements: { where: ENCAISSEMENT_ACTIF } } },
      },
    });

    if (!invoice) {
      return NextResponse.json(
        { error: "Facture non trouvée." },
        { status: 404 },
      );
    }

    if (type === "PAIEMENT" && ["Annuler", "Archiver"].includes(invoice.statut)) {
      return NextResponse.json({ error: "Cette proforma est annulée ou archivée : elle ne peut pas être encaissée." }, { status: 400 });
    }
    // La caisse est tenue en FCFA : on y entre ce qui a été reçu, jamais le montant en devise.
    const enDevise = type === "PAIEMENT" && invoice.devise !== "XOF";
    if (enDevise && !montantFcfa) {
      return NextResponse.json({ error: `Proforma en ${invoice.devise} : indiquez le montant réellement reçu en FCFA.` }, { status: 400 });
    }
    const montantCaisse = enDevise ? Math.round(montantFcfa! * 100) / 100 : montantDecimal;

    if (
      type === "PAIEMENT" &&
      montantDecimal > parseFloat(invoice.resteAPayer.toString())
    ) {
      return NextResponse.json(
        {
          error:
            "Le montant du paiement ne peut pas dépasser le reste à payer.",
        },
        { status: 400 },
      );
    }

    // Encaissement : nature contrôlée, et facture normalisée obligatoire (déjà jointe, ou jointe ici).
    let nouvelleFacture: { fichier: { url: string; fileName: string; fileType: string }; champs: ChampsDocument & Partial<FactureDeposee["extra"]> } | null = null;
    let factureExistante: { id: string; numeroFacture: string | null; fileName: string | null } | null = null;
    let ficheClient: FactureDeposee["ficheClient"] = null;
    if (type === "PAIEMENT") {
      const reste = parseFloat(invoice.resteAPayer.toString());
      const erreurNature = erreurNatureEncaissement(natureEncaissement, montantDecimal, reste, invoice._count.paiements > 0);
      if (erreurNature) return NextResponse.json({ error: erreurNature }, { status: 400 });
      const factureFile = formData.get("factureFile");
      if (factureDocumentId) {
        const doc = await prisma.documentProforma.findUnique({ where: { id: factureDocumentId } });
        if (!doc || doc.invoiceId !== invoiceId || doc.type !== "FACTURE_NORMALISEE") {
          return NextResponse.json({ error: "Cette facture normalisée n'appartient pas à cette proforma." }, { status: 400 });
        }
        factureExistante = { id: doc.id, numeroFacture: doc.numeroFacture, fileName: doc.fileName };
      } else if (factureFile instanceof File && factureFile.size > 0) {
        const config = await getEntrepriseConfig();
        // Encaissement qui solde la proforma : la facture n'a plus de délai de relance.
        const soldee = montantDecimal >= reste - TOLERANCE_ENCAISSEMENT;
        // Lue dans le PDF : émetteur contrôlé, doublon refusé, numéro / montant / date pris du document.
        const depot = await preparerFactureDeposee(factureFile, invoiceId, (champsFacture ?? {}) as Record<string, unknown>, { peutModifierClient });
        if ("erreur" in depot) return NextResponse.json({ error: depot.erreur }, { status: 400 });
        ficheClient = depot.ficheClient;
        const champs = depot.documentExistantId
          ? null
          : validerChampsDocument("FACTURE_NORMALISEE", depot.brut, config.delaiRelanceFactureClient, { soldee });
        if (champs && "erreur" in champs) return NextResponse.json({ error: champs.erreur }, { status: 400 });
        if (depot.documentExistantId) {
          // La même facture est déjà jointe à la proforma : on la reprend, sans la ranger une 2e fois.
          const doc = await prisma.documentProforma.findUnique({ where: { id: depot.documentExistantId }, select: { id: true, numeroFacture: true, fileName: true } });
          if (doc) factureExistante = doc;
        } else {
          try {
            const fichier = await saveDocumentProforma(factureFile, "FACTURE_NORMALISEE", invoice.numero);
            nouvelleFacture = { fichier, champs: { ...(champs as ChampsDocument), ...depot.extra } };
          } catch (e) {
            if (e instanceof UploadRejectedError) return NextResponse.json({ error: e.message }, { status: 400 });
            throw e;
          }
        }
      } else {
        return NextResponse.json(
          { error: "Joignez la facture normalisée de cet encaissement (ou choisissez une facture déjà jointe à la proforma)." },
          { status: 400 },
        );
      }
    }

    const natureLabel = natureEncaissement ? NATURE_ENCAISSEMENT_LABELS[natureEncaissement] : null;
    const libelle =
      type === "PAIEMENT"
        ? `${natureLabel ?? "Paiement"}${enDevise ? ` de ${montantDecimal.toLocaleString("fr-FR")} ${invoice.devise}` : ""}${rest.reference ? ` — ${rest.reference}` : ""} (Proforma ${invoice.numero} de ${invoice.client.nom} pour ${invoice.objet})`
        : `${rest.reference || "Dépense"} (Proforma ${invoice.numero} de ${invoice.client.nom} pour ${invoice.objet})`;
    const dateOperation = rest.datePaiement
      ? new Date(rest.datePaiement)
      : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const createdById = await safeCreatedById(tx, userId);

      if (type === "DEPENSE") {
        // Même opération que partout ailleurs (lib/depenses/enregistrerDepense.ts) : refusée si la
        // campagne a un budget (la dépense doit alors porter sur une ligne), bon de commande géré.
        const { cashJournalEntry } = await enregistrerDepense(tx, {
          source: depuisCaisse ? SourceDepense.CAISSE : SourceDepense.PROFORMA,
          categorie,
          auteur: { userId: createdById, ...auteur },
          montant: montantDecimal,
          dateDepense: dateOperation,
          cashRegisterId: finalCashRegisterId,
          nomReceveur: nomReceveur?.trim() || rest.reference || "—",
          modePaiement: methode,
          notes: rest.notes,
          invoiceId,
          commandeId,
          nature: commandeId ? nature : NatureDepense.NORMALE,
          ligneCommandeId,
          factureFournisseurId,
          libelle,
          methode,
          reference: rest.reference,
        });

        const updatedInvoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
        return { updatedInvoice, newCashJournalEntryId: cashJournalEntry.id };
      }

      // Proforma verrouillée, puis reste relu : deux encaissements envoyés en même temps (double clic,
      // deux personnes) passent l'un après l'autre, et le second est refusé s'il dépasse le reste.
      await verrouillerProforma(tx, invoiceId);
      const actuelle = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
        select: { resteAPayer: true, statut: true, _count: { select: { paiements: { where: ENCAISSEMENT_ACTIF } } } },
      });
      const currentReste = Number(actuelle.resteAPayer);
      const statutAvant = actuelle.statut;
      const refus = erreurNatureEncaissement(natureEncaissement, montantDecimal, currentReste, actuelle._count.paiements > 0);
      if (refus) throw new CaisseError(`${refus} Un autre encaissement vient peut-être d'être enregistré : rechargez la page.`);

      const newCashJournalEntry = await recordCashMovement(tx, {
        cashRegisterId: finalCashRegisterId,
        type: "RECETTE",
        montant: montantCaisse,
        libelle,
        date_operation: dateOperation,
        createdById,
      });

      // Facture normalisée jointe avec l'encaissement : rangée dans les pièces de la proforma.
      const auteurHisto = (await auteurDepuisUtilisateur(tx, createdById)) ?? { email: auteur.email };
      let factureId = factureExistante?.id ?? null;
      let factureTexte = factureExistante ? `facture ${factureExistante.numeroFacture ?? factureExistante.fileName ?? ""}`.trim() : "";
      if (nouvelleFacture) {
        const doc = await tx.documentProforma.create({
          data: {
            invoiceId,
            type: "FACTURE_NORMALISEE",
            ...nouvelleFacture.fichier,
            ...nouvelleFacture.champs,
            ajouteParEmail: auteurHisto.email ?? auteur.email,
            ajouteParNom: auteurHisto.nom ?? null,
          },
        });
        factureId = doc.id;
        factureTexte = `facture ${doc.numeroFacture ?? doc.fileName ?? ""}`.trim();
        await journaliserProforma(
          tx,
          invoiceId,
          "PIECE_AJOUTEE",
          `${descriptionDocument("FACTURE_NORMALISEE", doc)} ajoutée (avec l'encaissement)`,
          auteurHisto,
          { documentId: doc.id, type: "FACTURE_NORMALISEE", url: doc.url }
        );
      }

      await tx.paiement.create({
        data: {
          invoiceId,
          montant: montantDecimal,
          montantFcfa: enDevise ? montantCaisse : null,
          methode,
          type,
          ...rest,
          reference: rest.reference?.trim() || natureLabel || undefined,
          natureEncaissement: natureEncaissement ?? null,
          factureDocumentId: factureId,
          cashJournalEntryId: newCashJournalEntry.id,
          createdById,
        },
      });

      // ✅ Calcul avec arrondi pour éviter les résidus de virgule flottante
      let newResteAPayer = Math.round((currentReste - montantDecimal) * 100) / 100;

      // ✅ Pour le XOF (et par sécurité), si le reste est inférieur à 1, on considère que c'est soldé
      if (newResteAPayer < 1) {
        newResteAPayer = 0;
      }

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          resteAPayer: newResteAPayer,
          statut: newResteAPayer <= 0 ? "Solde" : "Payer",
        },
      });

      // Historique : l'encaissement, et le statut s'il a changé (posé par l'encaissement).
      const caisse = await tx.cashRegister.findUnique({ where: { id: finalCashRegisterId }, select: { name: true } });
      const moyen = await tx.moyenPaiement.findUnique({ where: { code: methode }, select: { nom: true } });
      await journaliserProforma(
        tx,
        invoiceId,
        "ENCAISSEMENT",
        `Encaissement${natureLabel ? ` (${natureLabel.toLowerCase()})` : ""} de ${enDevise ? `${montantDecimal.toLocaleString("fr-FR")} ${invoice.devise} (${fcfa(montantCaisse)} en caisse)` : fcfa(montantDecimal)} par ${moyen?.nom ?? methode} (caisse ${caisse?.name ?? finalCashRegisterId})${rest.reference ? ` — ${rest.reference}` : ""}${factureTexte ? ` — ${factureTexte}` : ""}${depuisCaisse ? " — saisi depuis le journal de caisse" : ""} — reste à payer ${enDevise ? `${newResteAPayer.toLocaleString("fr-FR")} ${invoice.devise}` : fcfa(newResteAPayer)}`,
        auteurHisto,
        { montant: montantDecimal, methode, cashRegisterId: finalCashRegisterId, resteAPayer: newResteAPayer, natureEncaissement: natureEncaissement ?? null, factureDocumentId: factureId }
      );
      if (updatedInvoice.statut !== statutAvant) {
        await journaliserProforma(
          tx,
          invoiceId,
          "STATUT",
          `Statut : ${libelleStatutProforma(statutAvant)} → ${libelleStatutProforma(updatedInvoice.statut)} (encaissement)`,
          auteurHisto,
          { ancien: statutAvant, nouveau: updatedInvoice.statut, automatique: true }
        );
      }

      return { updatedInvoice, newCashJournalEntryId: newCashJournalEntry.id };
    }, {
      timeout: 30000, // base distante : chaque requête peut prendre une seconde
    });

    // Notification Admin (avec confetti) uniquement pour un vrai paiement client, pas une dépense.
    if (type === "PAIEMENT") {
      const margeSums = await prisma.paiement.groupBy({
        by: ["type"],
        where: { invoiceId },
        _sum: { montant: true },
      });
      const paiementTotal = Number(
        margeSums.find((s) => s.type === "PAIEMENT")?._sum.montant ?? 0,
      );
      const depenseTotal = Number(
        margeSums.find((s) => s.type === "DEPENSE")?._sum.montant ?? 0,
      );

      sendProformaPaiementNotification({
        invoice: {
          id: invoiceId,
          numero: invoice.numero,
          objet: invoice.objet,
          totalTTC: Number(invoice.totalTTC),
          devise: invoice.devise,
          client: { nom: invoice.client.nom },
          produits: invoice.produits,
        },
        montantPaye: montantDecimal,
        resteAPayer: Number(result.updatedInvoice!.resteAPayer),
        margeBrute: paiementTotal - depenseTotal,
      }).catch((err) => {
        console.error("Erreur lors de l'envoi de la notification de paiement proforma :", err);
      });
    }

    if (files.length > 0) {
      const uploadDir = join(
        process.cwd(),
        "public",
        "Upload",
        "CashJournal",
        String(result.newCashJournalEntryId),
      );
      if (!existsSync(uploadDir)) {
        mkdirSync(uploadDir, { recursive: true });
      }

      for (const file of files) {
        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);
        const safeName = safeUploadFileName(file.name);
        const path = join(uploadDir, safeName);
        await writeFile(path, buffer);

        const fileUrl = join(
          "/",
          "Upload",
          "CashJournal",
          String(result.newCashJournalEntryId),
          safeName,
        ).replace(/\\/g, "/");

        await prisma.cashJournalAttachment.create({
          data: {
            cashJournalId: result.newCashJournalEntryId,
            url: fileUrl,
            fileName: file.name,
            fileType: file.type,
          },
        });
      }
    }

    // Fiche du client complétée d'après la facture (champs cochés à l'écran, recontrôlés ici).
    if (ficheClient) await completerFicheClient(invoiceId, ficheClient, lireChampsFiche(formData.get("majFiche")), { email: auteur.email, nom: auteur.name });

    return NextResponse.json(result.updatedInvoice, { status: 201 });
  } catch (error) {
    if (error instanceof DepenseError || error instanceof PaiementCommandeError || isErreurCaisse(error)) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
    console.error("Erreur lors de l'ajout du paiement:", error);
    const errorMessage =
      error instanceof Error
        ? error.message
        : "Une erreur interne est survenue.";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
