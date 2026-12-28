import { getDroits, peut, refusDroit, requirePermission } from "@/lib/authz";
import { proformaDansPortee } from "@/lib/proformaPortee";
import { droitChangementStatutProforma } from "@/lib/permissions";
import { NextResponse, NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { StatusFacture } from "@prisma/client";
import { sendProformaValidatedNotification } from "@/lib/email/proformaValidation";
import { journaliserProforma, type AuteurHistorique } from "@/lib/proformaHistoriqueServeur";
import { fcfa, libelleStatutProforma } from "@/lib/proformaHistorique";
import { libelleCampagne, SELECT_CAMPAGNE_PROFORMA } from "@/lib/campagneProforma";
import { verifierCampagneProforma } from "@/lib/servicesCampagneServeur";
import { lignesCampagneSchema } from "@/lib/campagnesCamptrack";
import { enregistrerFichesEnvoi, envoyerFiches, messageBilan, verifierLignesCampagne } from "@/lib/campagnesCamptrackServeur";
import { ENCAISSEMENT_ACTIF, verrouillerProforma } from "@/lib/annulationEcriture";
import { verrouProforma, type VersionProforma } from "@/lib/proformaVerrou";
import { TAUX_TVA } from "@/lib/taxes";
import { MOTIF_REVISION_MIN, versionVueParLeClient } from "@/lib/proformaVersion";
import { acompteDe, cleEcheancier, echeancierParDefaut, lireEcheancier, refusEcheancier } from "@/lib/echeancier";
import { enregistrerEcheancier } from "@/lib/echeancierServeur";
import { appliquerRegleRemise, calculerRemiseServeur, lireReglesRemise, MotifRemiseRequis, notifierRemiseAApprouver, RefusRemise, refusParRemise, type ResultatRemise } from "@/lib/remiseProformaServeur";
import { MOTIFS_PERTE, perteDemandee, refusMotifPerte, resumeMotifPerte } from "@/lib/motifPerte";
import { dateValiditeParDefaut, enAttenteClient, estExpiree, jourValidite, libelleJour, lireJour, refusDateValidite, validiteEffective } from "@/lib/validiteProforma";

/** Modification refusée (proforma verrouillée, statut impossible) → 400, message tel quel. */
class ModificationRefusee extends Error {}
/** Nouvelle version sans motif : l'écran demande le motif puis renvoie la modification. */
class MotifRevisionRequis extends Error {
  constructor(readonly revalidation: boolean, readonly budgetLie: boolean, readonly versionSuivante: number) {
    super(`Cette proforma a déjà été ${revalidation ? "validée" : "envoyée au client"} : la modification crée la version v${versionSuivante}. Indiquez le motif de la révision.`);
  }
}

/** Archivage ou annulation sans motif de perte : l'écran demande le motif puis renvoie le changement. */
class MotifPerteRequis extends Error {
  constructor(readonly cible: string) {
    super(`Indiquez pourquoi cette proforma est ${cible === "Annuler" ? "annulée" : "archivée"} (motif de perte).`);
  }
}

// ---------- Schéma de validation ----------
const productSchema = z.object({
  id: z.string().optional(),
  produitId: z.string().min(1, "produitId est requis"),
  designation: z.string().min(1, "designation est requise"),
  quantite: z.coerce.number().min(1, "quantité min 1"),
  prixUnitaire: z.coerce.number().min(0, "prix unitaire >= 0"),
  duree: z.coerce.number().min(0).optional(),
  uniteDuree: z.enum(["jour", "heure", "mois", "semaine"]).optional(),
  includeduree: z.boolean().optional(),
});

const updateInvoiceSchema = z.object({
  statut: z.nativeEnum(StatusFacture).optional(),
  produits: z.array(productSchema).optional(),
  tva: z.coerce.number().min(0).optional(),
  devise: z.enum(["XOF", "EUR", "USD"]).optional(),
  paymentConditionPercentage: z.number().optional().nullable(),
  objet: z.string().min(1, "L'objet de la facture est requis.").optional(),
  gestionnaireId: z.string().optional().nullable(),
  info: z.string().optional().nullable(),
  isTaxExempt: z.boolean().optional(),
  isDiscountEnabled: z.boolean().optional(),
  discountType: z.enum(["POURCENTAGE", "MONTANT"]).optional(),
  discountValue: z.coerce.number().min(0).optional(),
  // Nom de campagne et services (obligatoires pour passer à « Validée », corrigeables ensuite).
  nomCampagne: z.string().optional().nullable(),
  servicesCampagneIds: z.array(z.string()).optional(),
  // Campagnes à créer dans CampTrack (une par service et par durée), envoyées avec la validation.
  campagnesCamptrack: lignesCampagneSchema.optional(),
  // Offre valable jusqu'au (« AAAA-MM-JJ ») : seulement avant validation.
  dateValidite: z.string().transform((j) => j.slice(0, 10)).optional(),
  // Motif de la révision, exigé quand la modification crée une nouvelle version (v2, v3…).
  motifRevision: z.string().trim().max(500).optional(),
  // Échéancier de paiement (tranches) : fait partie du contenu, comme l'acompte qu'il remplace.
  echeancier: z
    .array(z.object({ libelle: z.string(), pourcentage: z.coerce.number(), type: z.string(), jours: z.coerce.number().optional(), dateFixe: z.string().nullish() }))
    .optional(),
  // Fin de la prestation (« AAAA-MM-JJ », vide pour l'effacer) : modifiable à tout moment, sans nouvelle version.
  dateFinPrestation: z.string().nullable().optional(),
  // Motif d'une remise au-dessus du seuil des réglages (remise encadrée).
  motifRemise: z.string().trim().max(500).optional(),
  // Motif de perte, exigé quand la proforma est archivée ou annulée sans avoir été soldée.
  // Vide (null) = non fourni : l'écran renvoie la fiche entière, où ces champs sont vides hors archivage.
  motifPerte: z.enum(MOTIFS_PERTE, { message: "Motif de perte inconnu." }).nullish().transform((v) => v ?? undefined),
  motifPerteDetail: z.string().trim().max(500).nullish().transform((v) => v ?? undefined),
});

// ---------- Helpers ----------
function toNumber(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** calcule le montant d'une ligne en fonction des champs et de includeduree */
function computeLineTotal(p: z.infer<typeof productSchema>) {
  const quantite = toNumber(p.quantite);
  const prixUnitaire = toNumber(p.prixUnitaire);
  const duree =
    p.duree === undefined || p.duree === null ? 1 : toNumber(p.duree);
  const inclureDuree = p.includeduree ?? false;
  return inclureDuree
    ? quantite * prixUnitaire * (duree || 1)
    : quantite * prixUnitaire;
}

// ---------- GET ----------
export async function GET(
  request: NextRequest,
  {params}: { params: Promise<{ id: string }> }
) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("proforma")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  const { id } = await params;
  if (!(await proformaDansPortee(prisma, droits, id))) {
    return NextResponse.json({ error: "Cette proforma n'est pas dans votre portée (vous ne voyez que les vôtres)." }, { status: 403 });
  }

  try {
    const facture = await prisma.invoice.findUnique({
      where: { id },
      include: {
        client: true,
        produits: { include: { produit: true } },
        gestionnaires: { include: { gestionnaire: true } },
        servicesCampagne: SELECT_CAMPAGNE_PROFORMA.servicesCampagne,
        // Pièces de la proforma (bon de commande du client, factures normalisées, attestation…).
        documents: { orderBy: { createdAt: "desc" } },
        paiements: {
          include: {
            // Encaissement : facture normalisée qu'il règle.
            factureDocument: { select: { id: true, numeroFacture: true, fileName: true, url: true } },
            annulation: { select: { id: true, notes: true } },
            cashJournalEntry: {
              include: {
                attachments: true,
                // Origine de la dépense (colonne « Origine » de la proforma) : ligne de budget, bon
                // de commande, facture, lot CampTrack. Même écriture de caisse : aucun doublon.
                budgetDepense: {
                  select: {
                    id: true,
                    nature: true,
                    source: true,
                    annuleeAt: true,
                    demandeBudget: { select: { id: true, numero: true } },
                    ligne: { select: { designation: true } },
                    commande: { select: { id: true, numero: true, fournisseurId: true } },
                    factureFournisseur: { select: { reference: true } },
                    _count: { select: { attachments: true } },
                  },
                },
                lotPaiement: { select: { reference: true, referenceOperateur: true, campagneNom: true, nbBeneficiaires: true, detail: true } },
              },
            },
          },
        }, // Added to include payment history
        echeances: { orderBy: { ordre: "asc" } },
      },
    });

    if (!facture) {
      return NextResponse.json(
        { error: "Facture non trouvée" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...facture,
      produits: facture.produits.map((p) => ({ ...p, produitId: p.productId })),
    });
  } catch (error) {
    console.error("Erreur lors de la récupération de la facture :", error);
    return NextResponse.json(
      { error: "Erreur Interne du Serveur" },
      { status: 500 }
    );
  }
}

// ---------- Fonction commune mise à jour ----------
async function updateFacture(id: string, body: unknown, auteur: AuteurHistorique | null, options: { horsLimite?: boolean } = {}) {
  console.log(`Début de la mise à jour pour la facture ID: ${id}`);
  console.log("Données reçues:", body);

  const validation = updateInvoiceSchema.safeParse(body);
  if (!validation.success) {
    console.error("Erreur de validation:", validation.error.format());
    return NextResponse.json(
      { error: validation.error.issues.map((i) => i.message).join(" ") },
      { status: 400 }
    );
  }

  console.log("Validation réussie. Données validées:", validation.data);
  const {
    statut, produits, devise, paymentConditionPercentage, objet, gestionnaireId, info, isTaxExempt,
    isDiscountEnabled, discountType, discountValue, nomCampagne, servicesCampagneIds, dateValidite, motifRevision, echeancier, dateFinPrestation,
    motifRemise, motifPerte, motifPerteDetail, campagnesCamptrack,
  } = validation.data;
  // Remise encadrée : réglages lus avant la transaction.
  const reglesRemise = await lireReglesRemise();
  let remiseANotifier = false;

  let previousStatut: StatusFacture | undefined;

  // Nom de campagne : obligatoire au passage à « Validée » (fenêtre de validation), vérifié avant
  // tout enregistrement pour répondre par un refus clair.
  const statutAvant = await prisma.invoice.findUnique({ where: { id }, select: { statut: true } });
  if (!statutAvant) return NextResponse.json({ error: "Facture non trouvée" }, { status: 404 });
  const campagne = await verifierCampagneProforma(
    prisma,
    id,
    { nomCampagne, servicesCampagneIds },
    statut === "Valider" && statutAvant.statut !== "Valider"
  );
  if ("refus" in campagne) return NextResponse.json({ error: campagne.refus }, { status: 400 });
  // Campagnes CampTrack : seulement au passage à « Validée » (ensuite : « Créer dans CampTrack »).
  const validationEnCours = statut === "Valider" && statutAvant.statut !== "Valider";
  if (campagnesCamptrack && campagnesCamptrack.length > 0 && !validationEnCours) {
    return NextResponse.json({ error: "Les campagnes CampTrack s’envoient à la validation, ou depuis la fiche d’une proforma validée." }, { status: 400 });
  }
  const lignesCamptrack = validationEnCours ? campagnesCamptrack ?? [] : [];
  const servicesCamptrack = lignesCamptrack.length > 0 ? await verifierLignesCampagne(prisma, id, lignesCamptrack) : null;
  if (servicesCamptrack && "refus" in servicesCamptrack) return NextResponse.json({ error: servicesCamptrack.refus }, { status: 400 });
  let fichesAEnvoyer: string[] = [];

  try {
    // Start a transaction
    const updatedFacture = await prisma.$transaction(async (tx) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updatedFactureData: any = {};
      // Verrou : un encaissement enregistré au même moment ne peut pas se glisser pendant la modification.
      await verrouillerProforma(tx, id);
      const currentInvoice = await tx.invoice.findUnique({
        where: { id },
        include: {
          produits: true,
          documents: { select: { type: true } },
          echeances: { orderBy: { ordre: "asc" } },
          _count: { select: { paiements: { where: ENCAISSEMENT_ACTIF }, demandesBudget: true } },
        },
      });
      if (!currentInvoice) throw new Error("Facture non trouvée pour la mise à jour");
      previousStatut = currentInvoice.statut;
      const aRecette = currentInvoice._count.paiements > 0;

      // Ce qui change vraiment dans le contenu chiffré (l'écran renvoie toujours toute la proforma).
      const cleLigne = (l: { designation: string; quantite: unknown; prixUnitaire: unknown; duree?: unknown; uniteDuree?: string | null; includeduree?: boolean | null }, produitId: string) =>
        [produitId, l.designation, toNumber(l.quantite), toNumber(l.prixUnitaire), toNumber(l.duree ?? 0), l.uniteDuree ?? "jour", !!l.includeduree].join("|");
      const lignesChangent =
        !!produits &&
        produits.map((l) => cleLigne(l, l.produitId)).sort().join("\n") !== currentInvoice.produits.map((l) => cleLigne(l, l.productId)).sort().join("\n");
      // Échéancier : celui envoyé, ou celui qui découle d'un nouvel acompte (ancien écran).
      const echeancierAvant = currentInvoice.echeances.length > 0 ? lireEcheancier(currentInvoice.echeances) : echeancierParDefaut(currentInvoice.paymentConditionPercentage);
      const echeancierDemande = echeancier
        ? lireEcheancier(echeancier)
        : paymentConditionPercentage !== undefined && paymentConditionPercentage !== currentInvoice.paymentConditionPercentage
          ? echeancierParDefaut(paymentConditionPercentage)
          : null;
      if (echeancierDemande) {
        const refus = refusEcheancier(echeancierDemande);
        if (refus) throw new ModificationRefusee(refus);
      }
      const echeancierChange = !!echeancierDemande && cleEcheancier(echeancierDemande) !== cleEcheancier(echeancierAvant);
      const contenuChange =
        lignesChangent ||
        echeancierChange ||
        (!!devise && devise !== currentInvoice.devise) ||
        (!!objet && objet !== currentInvoice.objet) ||
        (isTaxExempt !== undefined && isTaxExempt !== currentInvoice.isTaxExempt) ||
        (isDiscountEnabled !== undefined && isDiscountEnabled !== currentInvoice.isDiscountEnabled) ||
        ((isDiscountEnabled ?? currentInvoice.isDiscountEnabled) &&
          ((discountType !== undefined && discountType !== currentInvoice.discountType) ||
            (discountValue !== undefined && discountValue !== Number(currentInvoice.discountValue))));
      if (contenuChange) {
        const verrou = verrouProforma({ statut: currentInvoice.statut, documents: currentInvoice.documents, aRecette });
        if (verrou) throw new ModificationRefusee(verrou);
      }
      // Nouvelle version : le client a déjà vu cette proforma (envoyée ou validée) et son contenu change.
      // Motif obligatoire ; elle repasse en brouillon, à renvoyer ou faire valider de nouveau.
      const nouvelleVersion = contenuChange && versionVueParLeClient(currentInvoice);
      const repasseEnBrouillon = nouvelleVersion && currentInvoice.statut !== "Brouillon";
      if (nouvelleVersion) {
        if (statut && statut !== currentInvoice.statut && statut !== "Brouillon") {
          throw new ModificationRefusee("Enregistrez d'abord la nouvelle version, puis changez son statut.");
        }
        if (!motifRevision || motifRevision.length < MOTIF_REVISION_MIN) {
          throw new MotifRevisionRequis(currentInvoice.statut === "Valider", currentInvoice._count.demandesBudget > 0, currentInvoice.version + 1);
        }
        updatedFactureData.version = currentInvoice.version + 1;
        updatedFactureData.versionPartagee = false;
        if (repasseEnBrouillon) updatedFactureData.dateValidation = null;
      }
      if (statut && statut !== currentInvoice.statut) {
        if (statut === "Payer" || statut === "Solde") {
          throw new ModificationRefusee("« Payée » et « Soldée » sont posés par les encaissements : enregistrez le paiement du client.");
        }
        if (aRecette && !(statut === "Archiver" && currentInvoice.statut === "Solde")) {
          throw new ModificationRefusee(
            statut === "Archiver"
              ? "Il reste un montant à recevoir sur cette proforma : elle ne peut être archivée qu'une fois soldée."
              : "Cette proforma a reçu un paiement : annulez d'abord l'encaissement (journal de caisse) pour changer son statut."
          );
        }
      }
      // Motif de perte : archivage (sauf proforma soldée) ou annulation. Effacé si la proforma est reprise.
      let perte: string | null = null;
      if (!repasseEnBrouillon && perteDemandee(currentInvoice.statut, statut)) {
        if (motifPerte === undefined) throw new MotifPerteRequis(statut!);
        const refus = refusMotifPerte(motifPerte, motifPerteDetail);
        if (refus) throw new ModificationRefusee(refus);
        updatedFactureData.motifPerte = motifPerte;
        updatedFactureData.motifPerteDetail = motifPerteDetail || null;
        updatedFactureData.perteLe = new Date();
        updatedFactureData.perteParNom = auteur?.nom ?? auteur?.email ?? null;
        perte = resumeMotifPerte(motifPerte, motifPerteDetail);
      } else if (
        statut && statut !== currentInvoice.statut &&
        (currentInvoice.statut === "Archiver" || currentInvoice.statut === "Annuler") &&
        statut !== "Archiver" && statut !== "Annuler"
      ) {
        updatedFactureData.motifPerte = null;
        updatedFactureData.motifPerteDetail = null;
        updatedFactureData.perteLe = null;
        updatedFactureData.perteParNom = null;
      }

      // Date de validité : une offre en attente de réponse (ou qu'on valide) doit être encore valable.
      // Une proforma expirée (archivée automatiquement) se reprend en lui donnant une nouvelle date.
      const validiteAvant = validiteEffective(currentInvoice);
      let validiteApres = validiteAvant;
      const statutFinal = repasseEnBrouillon ? "Brouillon" : statut ?? currentInvoice.statut;
      const devientValidee = statutFinal === "Valider" && currentInvoice.statut !== "Valider";
      const offreEnCours = enAttenteClient(statutFinal) || devientValidee;
      if (dateValidite !== undefined && dateValidite !== jourValidite(validiteAvant)) {
        if (!offreEnCours) throw new ModificationRefusee("La date de validité ne concerne que les proformas pas encore validées.");
        const nouvelle = lireJour(dateValidite);
        const refus = refusDateValidite(nouvelle);
        if (refus) throw new ModificationRefusee(refus);
        validiteApres = nouvelle!;
        updatedFactureData.dateValidite = nouvelle;
      }
      // Nouvelle version d'une offre expirée (souvent validée il y a longtemps) : 30 jours de plus d'office.
      if (nouvelleVersion && updatedFactureData.dateValidite === undefined && estExpiree(validiteApres)) {
        validiteApres = dateValiditeParDefaut();
        updatedFactureData.dateValidite = validiteApres;
      }
      if (offreEnCours && estExpiree(validiteApres)) {
        throw new ModificationRefusee(
          `Cette proforma a expiré le ${libelleJour(validiteApres)} : donnez-lui une nouvelle date de validité${devientValidee ? " avant de la valider" : ""}.`
        );
      }

      // Fin de prestation : point de départ des tranches « fin de prestation + X jours ». Elle se saisit à
      // tout moment (même proforma payée en partie) et ne crée pas de nouvelle version.
      const finAvant = currentInvoice.dateFinPrestation;
      let finApres = finAvant;
      if (dateFinPrestation !== undefined) {
        const jour = dateFinPrestation ? dateFinPrestation.slice(0, 10) : null;
        const nouvelle = jour ? lireJour(jour) : null;
        if (jour && !nouvelle) throw new ModificationRefusee("Date de fin de prestation invalide.");
        if ((finAvant ? jourValidite(finAvant) : null) !== (nouvelle ? jourValidite(nouvelle) : null)) {
          finApres = nouvelle;
          updatedFactureData.dateFinPrestation = nouvelle;
          // Les tranches qui en dépendent changent de date : un nouveau retard pourra être signalé.
          await tx.echeanceProforma.updateMany({ where: { invoiceId: id, type: "FIN_PRESTATION" }, data: { retardNotifieAt: null } });
        }
      }

      // Copie de la version remplacée, gardée dans l'historique.
      const versionAvant: VersionProforma = {
        objet: currentInvoice.objet,
        devise: currentInvoice.devise,
        totalHT: Number(currentInvoice.totalHT),
        remise: currentInvoice.isDiscountEnabled ? Number(currentInvoice.discountAmount) : 0,
        tva: Number(currentInvoice.tva),
        totalTTC: Number(currentInvoice.totalTTC),
        lignes: currentInvoice.produits.map((l) => ({
          designation: l.designation,
          quantite: l.quantite,
          prixUnitaire: Number(l.prixUnitaire),
          duree: Number(l.duree),
          uniteDuree: l.uniteDuree,
          includeduree: l.includeduree,
          montantTotal: Number(l.montantTotal),
        })),
        version: currentInvoice.version,
        paymentConditionPercentage: currentInvoice.paymentConditionPercentage,
        echeancier: echeancierAvant,
        isTaxExempt: currentInvoice.isTaxExempt,
        discountType: currentInvoice.discountType,
        discountValue: Number(currentInvoice.discountValue),
        info: currentInvoice.info,
        dateValidite: jourValidite(validiteAvant),
      };

      if (statut) {
        updatedFactureData.statut = statut;
        console.log(`Mise à jour du statut: ${statut}`);

        // Horodatage de la validation — uniquement au moment où le statut passe
        // à "Valider" depuis un autre statut (pas à chaque ré-sauvegarde alors
        // qu'il est déjà "Valider").
        if (statut === "Valider" && currentInvoice.statut !== "Valider") {
          updatedFactureData.dateValidation = new Date();
        }
      }
      if (repasseEnBrouillon) updatedFactureData.statut = "Brouillon";
      // Le client voit la version en cours dès qu'elle est envoyée ou validée.
      if (!nouvelleVersion && (statut === "Envoyer" || statut === "Valider") && !currentInvoice.versionPartagee) {
        updatedFactureData.versionPartagee = true;
      }

      if (devise) {
        updatedFactureData.devise = devise;
      }

      if (echeancierChange && echeancierDemande) {
        updatedFactureData.paymentConditionPercentage = acompteDe(echeancierDemande);
        await enregistrerEcheancier(tx, id, echeancierDemande);
      }

      if (objet) {
        updatedFactureData.objet = objet;
        console.log(`Mise à jour de l'objet: ${objet}`);
      }
      if (info) {
        updatedFactureData.info = info;
        console.log(`Mise à jour de l'objet: ${info}`);
      }
       if (isTaxExempt !== undefined) {
        updatedFactureData.isTaxExempt = isTaxExempt;
      }

      if (campagne.nomChange) updatedFactureData.nomCampagne = campagne.nom;
      if (campagne.servicesChangent) {
        await tx.invoiceServiceCampagne.deleteMany({ where: { invoiceId: id } });
        await tx.invoiceServiceCampagne.createMany({ data: campagne.serviceIds.map((serviceId) => ({ invoiceId: id, serviceId })) });
      }


      // Handle gestionnaire update
      let commercialChange = false;
      if (gestionnaireId !== undefined) {
        const avant = await tx.invoiceGestionnaire.findMany({ where: { invoiceId: id }, select: { gestionnaireId: true } });
        commercialChange = avant.length !== (gestionnaireId ? 1 : 0) || avant.some((g) => g.gestionnaireId !== gestionnaireId);
      }
      if (gestionnaireId !== undefined && commercialChange) {
        await tx.invoiceGestionnaire.deleteMany({ where: { invoiceId: id } });
        if (gestionnaireId) { // if not null
          await tx.invoiceGestionnaire.create({
            data: {
              invoiceId: id,
              gestionnaireId: gestionnaireId,
            },
          });
        }
        console.log(`Mise à jour du gestionnaire pour la facture ${id}`);
      }

      if (
        contenuChange &&
        (produits || isTaxExempt !== undefined ||
          isDiscountEnabled !== undefined || discountType !== undefined || discountValue !== undefined)
      ) {
        console.log("Mise à jour des produits, de l'exonération de taxe ou de la remise et calcul des totaux.");

        const finalIsTaxExempt = isTaxExempt ?? currentInvoice.isTaxExempt;
        const finalIsDiscountEnabled = isDiscountEnabled ?? currentInvoice.isDiscountEnabled;
        const finalDiscountType = discountType ?? currentInvoice.discountType;
        const finalDiscountValue = discountValue ?? Number(currentInvoice.discountValue);

        const totalHT = produits ? produits.reduce((acc, p) => acc + computeLineTotal(p), 0) : Number(currentInvoice.totalHT);

        const discountAmount = finalIsDiscountEnabled
          ? Math.min(
              finalDiscountType === "MONTANT" ? finalDiscountValue : totalHT * (finalDiscountValue / 100),
              totalHT
            )
          : 0;
        const totalHTApresRemise = totalHT - discountAmount;
        const montantTVA = finalIsTaxExempt ? 0 : totalHTApresRemise * TAUX_TVA;
        const totalTTC = totalHTApresRemise + montantTVA;

        console.log(`Nouveaux totaux calculés: HT=${totalHT}, Remise=${discountAmount}, TVA_amount=${montantTVA}, TTC=${totalTTC}`);

        updatedFactureData.isDiscountEnabled = finalIsDiscountEnabled;
        updatedFactureData.discountType = finalDiscountType;
        updatedFactureData.discountValue = finalIsDiscountEnabled ? finalDiscountValue : 0;
        updatedFactureData.discountAmount = discountAmount;

        const payments = await tx.paiement.findMany({
          where: { invoiceId: id, type: 'PAIEMENT' },
        });
        const totalPaid = payments.reduce((acc, p) => acc + p.montant.toNumber(), 0);
        let resteAPayer = Math.round((totalTTC - totalPaid) * 100) / 100;

        // ✅ Sécurité pour le XOF : si moins de 1, c'est soldé
        if (resteAPayer < 1) resteAPayer = 0;

        updatedFactureData.resteAPayer = resteAPayer;
        updatedFactureData.totalHT = totalHT;
        updatedFactureData.tva = montantTVA;
        updatedFactureData.totalTTC = totalTTC;
        
        if (resteAPayer <= 0 && totalPaid > 0) {
          if (currentInvoice.statut !== 'Annuler') {
            updatedFactureData.statut = 'Solde';
            console.log(`Statut mis à jour à 'Solde' car resteAPayer=${resteAPayer}`);
          }
        } else if (totalPaid > 0 && resteAPayer > 0) {
          updatedFactureData.statut = 'Payer';
        }

        // Product updates only if they are provided
        if (produits && lignesChangent) {
          await tx.invoiceProduit.deleteMany({ where: { invoiceId: id } });

          for (const p of produits) {
            await tx.invoiceProduit.create({
              data: {
                invoiceId: id,
                productId: p.produitId,
                designation: p.designation,
                quantite: toNumber(p.quantite),
                prixUnitaire: toNumber(p.prixUnitaire),
                duree: p.duree ? toNumber(p.duree) : 0,
                uniteDuree: p.uniteDuree ?? "jour",
                montantTotal: Math.round(computeLineTotal(p)),
                includeduree: p.includeduree ?? false,
              },
            });
          }
          console.log("Produits de la facture mis à jour.");
        }
      }

      // Remise encadrée : recalculée quand les prix, la remise ou la devise changent ; au-dessus du seuil,
      // motif et accord d'un responsable avant tout envoi ou validation.
      const remiseChange =
        (isDiscountEnabled !== undefined && isDiscountEnabled !== currentInvoice.isDiscountEnabled) ||
        (discountType !== undefined && discountType !== currentInvoice.discountType) ||
        (discountValue !== undefined && discountValue !== Number(currentInvoice.discountValue));
      let regleRemise: ResultatRemise | null = null;
      if (contenuChange && (lignesChangent || remiseChange || (!!devise && devise !== currentInvoice.devise))) {
        const lignesFinales = produits
          ? produits.map((p) => ({ produitId: p.produitId, quantite: p.quantite, prixUnitaire: p.prixUnitaire, duree: p.duree, includeduree: p.includeduree }))
          : currentInvoice.produits.map((p) => ({ produitId: p.productId, quantite: p.quantite, prixUnitaire: p.prixUnitaire, duree: p.duree, includeduree: p.includeduree }));
        regleRemise = appliquerRegleRemise({
          calcul: await calculerRemiseServeur(
            tx,
            lignesFinales,
            {
              active: isDiscountEnabled ?? currentInvoice.isDiscountEnabled,
              type: discountType ?? currentInvoice.discountType,
              valeur: discountValue ?? Number(currentInvoice.discountValue),
            },
            devise ?? currentInvoice.devise,
            reglesRemise
          ),
          regles: reglesRemise,
          horsLimite: !!options.horsLimite,
          motif: motifRemise,
          actuel: {
            remiseTaux: currentInvoice.remiseTaux === null ? null : Number(currentInvoice.remiseTaux),
            remiseMotif: currentInvoice.remiseMotif,
            remiseAccord: currentInvoice.remiseAccord,
            remiseAccordTaux: currentInvoice.remiseAccordTaux === null ? null : Number(currentInvoice.remiseAccordTaux),
          },
          auteur,
        });
        Object.assign(updatedFactureData, regleRemise.data);
        remiseANotifier = regleRemise.aNotifier;
      }
      // Envoyée ou Validée : impossible tant que la remise attend un accord ou a été refusée.
      if (statut && statut !== currentInvoice.statut && (statut === "Envoyer" || statut === "Valider") && !repasseEnBrouillon) {
        const refus = refusParRemise(
          regleRemise ? regleRemise.accord : currentInvoice.remiseAccord,
          regleRemise ? updatedFactureData.remiseTaux : currentInvoice.remiseTaux
        );
        if (refus) throw new ModificationRefusee(refus);
      }

      // Final invoice update
      const finalUpdate = await tx.invoice.update({
        where: { id },
        data: updatedFactureData,
        include: {
          produits: { include: { produit: true } },
          client: true,
          gestionnaires: { include: { gestionnaire: true } },
          documents: { orderBy: { createdAt: "desc" } },
          servicesCampagne: SELECT_CAMPAGNE_PROFORMA.servicesCampagne,
        },
      });

      // Historique : nom de campagne (donné ou corrigé), ce qui a changé (contenu), puis le statut.
      if (campagne.nomChange || campagne.servicesChangent) {
        const avant = libelleCampagne(campagne.avant.nom, campagne.avant.services);
        const apres = libelleCampagne(campagne.apres.nom, campagne.apres.services);
        await journaliserProforma(
          tx,
          id,
          "CAMPAGNE",
          avant ? `Campagne : « ${avant} » → « ${apres} »` : `Campagne : « ${apres} »`,
          auteur,
          { avant: campagne.avant, apres: campagne.apres }
        );
      }
      const libellesChamps: [boolean, string][] = [
        [lignesChangent, "lignes"],
        [!!objet && objet !== currentInvoice.objet, "objet"],
        [!!devise && devise !== currentInvoice.devise, "devise"],
        [!!info && info !== currentInvoice.info, "informations"],
        [echeancierChange, "échéancier de paiement"],
        [isTaxExempt !== undefined && isTaxExempt !== currentInvoice.isTaxExempt, "exonération de TVA"],
        [
          (isDiscountEnabled !== undefined && isDiscountEnabled !== currentInvoice.isDiscountEnabled) ||
            (discountType !== undefined && discountType !== currentInvoice.discountType) ||
            (discountValue !== undefined && discountValue !== Number(currentInvoice.discountValue)),
          "remise",
        ],
        [gestionnaireId !== undefined && commercialChange, "commercial"],
      ];
      const champsModifies = libellesChamps.filter(([change]) => change).map(([, libelle]) => libelle);
      if (updatedFactureData.dateValidite) {
        await journaliserProforma(
          tx,
          id,
          "VALIDITE",
          `Validité : jusqu'au ${libelleJour(validiteAvant)} → jusqu'au ${libelleJour(validiteApres)}`,
          auteur,
          { avant: jourValidite(validiteAvant), apres: jourValidite(validiteApres) }
        );
      }
      if (updatedFactureData.dateFinPrestation !== undefined) {
        await journaliserProforma(
          tx,
          id,
          "FIN_PRESTATION",
          finApres
            ? `Fin de prestation : ${libelleJour(finApres)}${finAvant ? ` (au lieu du ${libelleJour(finAvant)})` : ""}`
            : "Date de fin de prestation effacée",
          auteur,
          { avant: finAvant ? jourValidite(finAvant) : null, apres: finApres ? jourValidite(finApres) : null }
        );
      }
      const budgetLie = currentInvoice._count.demandesBudget > 0;
      const enteteVersion = nouvelleVersion
        ? `Nouvelle version v${currentInvoice.version + 1} (motif : ${motifRevision}${budgetLie ? " ; un budget est lié : à vérifier" : ""}) — `
        : "";
      if (champsModifies.length > 0) {
        const totalAvant = Number(currentInvoice.totalTTC);
        const totalApres = Number(finalUpdate.totalTTC);
        await journaliserProforma(
          tx,
          id,
          "MODIFICATION",
          `${enteteVersion}Modifié : ${champsModifies.join(", ")}${Math.abs(totalApres - totalAvant) > 0.5 ? ` — total TTC ${fcfa(totalAvant)} → ${fcfa(totalApres)}` : ""}`,
          auteur,
          { champs: champsModifies, totalAvant, totalApres, ...(nouvelleVersion ? { nouvelleVersion: currentInvoice.version + 1, motif: motifRevision } : {}), ...(contenuChange ? { versionAvant: { ...versionAvant, lignes: versionAvant.lignes.map((l) => ({ ...l })) } } : {}) }
        );
      }
      if (regleRemise?.historique) {
        await journaliserProforma(tx, id, "REMISE", regleRemise.historique, auteur, { taux: Number(finalUpdate.remiseTaux), accord: finalUpdate.remiseAccord });
      }
      if (finalUpdate.statut !== currentInvoice.statut) {
        await journaliserProforma(
          tx,
          id,
          "STATUT",
          `Statut : ${libelleStatutProforma(currentInvoice.statut)} → ${libelleStatutProforma(finalUpdate.statut)}${
            repasseEnBrouillon
              ? ` (nouvelle version v${currentInvoice.version + 1} à ${currentInvoice.statut === "Valider" ? "faire valider" : "renvoyer au client"})`
              : statut === finalUpdate.statut
                ? ""
                : " (recalcul des encaissements)"
          }${perte ? ` — motif de perte : ${perte}` : ""}`,
          auteur,
          { ancien: currentInvoice.statut, nouveau: finalUpdate.statut, ...(perte ? { motifPerte, motifPerteDetail: motifPerteDetail || null } : {}) }
        );
      }

      // Validation : fiches d’envoi des campagnes CampTrack, envoyées une fois l’enregistrement fait.
      if (servicesCamptrack && "services" in servicesCamptrack && finalUpdate.statut === "Valider" && currentInvoice.statut !== "Valider" && campagne.nom) {
        fichesAEnvoyer = await enregistrerFichesEnvoi(tx, id, campagne.nom, lignesCamptrack, servicesCamptrack.services, auteur);
      }

      return finalUpdate;
    }, {
      timeout: 30000, // base distante : chaque requête peut prendre une seconde
    });

    console.log("Mise à jour de la facture réussie.");

    // Envoi de la notification interne uniquement lors du passage au statut "Valider"
    if (
      statut === "Valider" &&
      previousStatut !== "Valider" &&
      updatedFacture.statut === "Valider"
    ) {
      sendProformaValidatedNotification(updatedFacture).catch((emailError) => {
        console.error(
          "Erreur lors de l'envoi de la notification de validation de proforma :",
          emailError
        );
      });
    }

    if (remiseANotifier) {
      await notifierRemiseAApprouver(updatedFacture, auteur?.nom ?? auteur?.email ?? null).catch((e) => console.error("[remise] notification :", e));
    }

    // Envoi à CampTrack : la proforma reste validée même s’il échoue (refait par le planificateur).
    const envoiCamptrack = fichesAEnvoyer.length > 0 ? await envoyerFiches(fichesAEnvoyer) : null;

    return NextResponse.json({ ...updatedFacture, ...(envoiCamptrack ? { envoiCamptrack: { ...envoiCamptrack, message: messageBilan(envoiCamptrack) } } : {}) });

  } catch (error: Error | unknown) {
    if (error instanceof ModificationRefusee) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof RefusRemise) return NextResponse.json({ error: error.message }, { status: 400 });
    if (error instanceof MotifRemiseRequis) {
      return NextResponse.json({ error: error.message, motifRemiseRequis: true, taux: error.taux, seuil: error.seuil }, { status: 409 });
    }
    if (error instanceof MotifPerteRequis) {
      return NextResponse.json({ error: error.message, motifPerteRequis: true, cible: error.cible }, { status: 409 });
    }
    if (error instanceof MotifRevisionRequis) {
      return NextResponse.json(
        { error: error.message, motifRequis: true, revalidation: error.revalidation, budgetLie: error.budgetLie, versionSuivante: error.versionSuivante },
        { status: 409 }
      );
    }
    console.error("Erreur lors de la mise à jour de la facture :", error);
    return NextResponse.json(
      { error: "Erreur Interne du Serveur", details: (error as Error).message || error },
      { status: 500 }
    );
  }
}

// ---------- Droits d'une modification ----------
// Champs de contenu : les modifier exige « Modifier le contenu ». Le statut suit sa propre
// règle : Validée → « Valider », Annulée (ou sortir d'Annulée) → « Annuler », les autres →
// « Changer le statut ». Payée / Soldée posés automatiquement (encaissements, totaux) ne
// demandent aucun droit : ils découlent de l'enregistrement.
const CHAMPS_CONTENU = [
  "produits", "tva", "devise", "paymentConditionPercentage", "objet", "gestionnaireId", "info",
  "isTaxExempt", "isDiscountEnabled", "discountType", "discountValue", "echeancier", "motifRemise",
] as const;
// Nom de campagne : donné à la validation, corrigé ensuite par qui peut valider ou modifier.
const CHAMPS_CAMPAGNE = ["nomCampagne", "servicesCampagneIds", "campagnesCamptrack"] as const;

async function modifierAvecDroits(id: string, body: unknown) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("proforma")) return refusDroit("proforma.modifier");

  const actuelle = await prisma.invoice.findUnique({ where: { id }, select: { statut: true } });
  if (!actuelle) return NextResponse.json({ error: "Facture non trouvée" }, { status: 404 });
  if (!(await proformaDansPortee(prisma, droits, id))) {
    return NextResponse.json({ error: "Cette proforma n'est pas dans votre portée (vous ne voyez que les vôtres)." }, { status: 403 });
  }

  const donnees = (body ?? {}) as Record<string, unknown>;
  if (CHAMPS_CONTENU.some((c) => donnees[c] !== undefined) && !peut(droits, "proforma.modifier")) {
    return refusDroit("proforma.modifier");
  }
  if (
    CHAMPS_CAMPAGNE.some((c) => donnees[c] !== undefined && donnees[c] !== null) &&
    !peut(droits, "proforma.valider") &&
    !peut(droits, "proforma.modifier")
  ) {
    return refusDroit("proforma.valider");
  }
  const cible = typeof donnees.statut === "string" ? (donnees.statut as StatusFacture) : null;
  const droitNecessaire = cible ? droitChangementStatutProforma(actuelle.statut, cible) : null;
  if (cible && cible !== actuelle.statut && (cible === "Payer" || cible === "Solde")) {
    return NextResponse.json({ error: "« Payée » et « Soldée » sont posés par les encaissements : enregistrez le paiement du client." }, { status: 400 });
  }
  if (droitNecessaire && !peut(droits, droitNecessaire)) return refusDroit(droitNecessaire);
  // Fin de prestation : droit de modifier la proforma ou d'en changer le statut.
  if (
    donnees.dateFinPrestation !== undefined &&
    !["proforma.modifier", "proforma.changerStatut", "proforma.valider"].some((k) => peut(droits, k))
  ) {
    return refusDroit("proforma.modifier");
  }
  // Prolonger la validité : droit de modifier, ou nouvelle date donnée en reprenant / validant la proforma.
  if (donnees.dateValidite !== undefined && !peut(droits, "proforma.modifier") && !(cible && cible !== actuelle.statut)) {
    return refusDroit("proforma.modifier");
  }

  const utilisateur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
  return updateFacture(id, body, { email: droits.email, nom: utilisateur?.nom ?? null }, { horsLimite: peut(droits, "proforma.remiseHorsLimite") });
}

// ---------- PATCH / PUT ----------
export async function PATCH(
  request: NextRequest,
  {params}: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await request.json();
  return modifierAvecDroits(id, body);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json();
  return modifierAvecDroits(id, body);
}

// ---------- DELETE ----------
export async function DELETE(
  request: NextRequest,
  {params}: { params: Promise<{ id: string }> }
) {
  const droitsAcces = await requirePermission("proforma.supprimer");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  const { id } = await params;
  if (!(await proformaDansPortee(prisma, droitsAcces, id))) {
    return NextResponse.json({ error: "Cette proforma n'est pas dans votre portée (vous ne voyez que les vôtres)." }, { status: 403 });
  }

  try {
    // Suppression réservée à une proforma sans historique : encore en brouillon, sans
    // encaissement ni dépense, sans budget ni bon de commande liés. Sinon, l'annuler.
    const proforma = await prisma.invoice.findUnique({
      where: { id },
      select: {
        statut: true,
        _count: { select: { paiements: true, demandesBudget: true, commandesFournisseur: true, budgetDepenses: true } },
      },
    });
    if (!proforma) {
      return NextResponse.json({ error: "Proforma introuvable." }, { status: 404 });
    }
    const c = proforma._count;
    if (proforma.statut !== "Brouillon" || c.paiements + c.demandesBudget + c.commandesFournisseur + c.budgetDepenses > 0) {
      return NextResponse.json(
        { error: "Cette proforma a déjà un historique (envoyée, encaissement, dépense, budget ou bon de commande) : annulez-la au lieu de la supprimer." },
        { status: 409 }
      );
    }

    await prisma.invoiceProduit.deleteMany({ where: { invoiceId: id } });
    await prisma.invoiceGestionnaire.deleteMany({ where: { invoiceId: id } });
    // Anciennes tables des pièces (conservées jusqu'à leur suppression) ; les pièces et
    // l'historique de la nouvelle table partent avec la proforma.
    await prisma.bonCommande.deleteMany({ where: { invoiceId: id } });
    await prisma.factureNormaliser.deleteMany({ where: { invoiceId: id } });

    await prisma.invoice.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("Erreur lors de la suppression de la facture :", error);
    return NextResponse.json(
      { error: "Erreur Interne du Serveur" },
      { status: 500 }
    );
  }
}