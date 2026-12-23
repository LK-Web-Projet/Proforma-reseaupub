import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getBudgetCapabilities } from "@/lib/budgetAuth";
import { getDroits, peut, refusDroit, requirePage, requirePermission } from "@/lib/authz";
import { computeLigne, computeTotaux, STATUTS_PROFORMA_ASSOCIABLES } from "@/lib/commandeFournisseurCalc";
import { StatutCommandeFournisseur } from "@prisma/client";
import {
    lignesBudgetDuBon,
    modeValidationCommande,
    refusRattachementLignesCommande,
    TRANSITIONS_COMMANDE,
    validationAutomatiqueCommande,
    type BudgetProduitSaisi,
} from "@/lib/commandeFournisseurSuivi";
import { montantsParLigneBudget } from "@/lib/commandeFournisseurLiasse";

const UNE_SEULE_PROFORMA = "Un bon de commande n'est associé qu'à une seule proforma.";
import { etatLiasse } from "@/lib/commandeFournisseurLiasse";
import { SELECT_CAMPAGNE_PROFORMA } from "@/lib/campagneProforma";
import {
    sendCommandeEmiseNotification,
    sendCommandeFournisseurValideeNotification,
    sendCommandeScanAJoindreNotification,
} from "@/lib/email/commandeFournisseur";

const ligneCommandeSchema = z.object({
    produitFournisseurId: z.string().min(1),
    // Nom écrit sur le bon (renommé à la main) ; absent ou vide : la désignation du produit du catalogue.
    designation: z.string().trim().max(200).optional(),
    quantite: z.number().positive(),
    largeur: z.number().min(0).optional(),
    hauteur: z.number().min(0).optional(),
    prixUnitaire: z.number().min(0),
    // Répartition du produit entre plusieurs lignes du même budget (montants H.T.) ; absente : la ligne du bon.
    budgets: z.array(z.object({ ligneBudgetId: z.string().min(1), montantHT: z.number().min(0) })).optional(),
});

const budgetsProduitSchema = z.array(z.object({ ligneBudgetId: z.string().min(1), montantHT: z.number().min(0) }));

/** Clé d'une répartition (comparaison avant / après). */
const cleRepartition = (parProduit: BudgetProduitSaisi[][]) =>
    JSON.stringify(parProduit.map((bs) => [...bs].sort((a, b) => a.ligneBudgetId.localeCompare(b.ligneBudgetId)).map((b) => [b.ligneBudgetId, Math.round(b.montantHT * 100)])));

const commandeUpdateSchema = z.object({
    dateCommande: z.string().datetime().optional(),
    lignes: z.array(ligneCommandeSchema).min(1),
    appliquerTva: z.boolean().optional().default(false),
    appliquerAib: z.boolean().optional().default(false),
    proformaIds: z.array(z.string()).optional().default([]),
    ligneBudgetId: z.string().nullable().optional(),
});

const commandeInclude = {
    fournisseur: true,
    lignes: {
        orderBy: { id: "asc" as const },
        include: {
            produitFournisseur: true,
            // Lignes de budget qui financent le produit (répartition), avec la part H.T. de chacune.
            budgets: { select: { ligneBudgetId: true, montantHT: true, ligneBudget: { select: { id: true, designation: true, demandeBudget: { select: { id: true, numero: true } } } } } },
        },
    },
    proformas: { include: { invoice: { include: { client: true, servicesCampagne: SELECT_CAMPAGNE_PROFORMA.servicesCampagne } } } },
    // Lot C : ligne de budget qui finance le bon, liasse, factures, avances et solde. La proforma du
    // budget s'affiche en tête quand le bon n'en a pas lui-même (bon hors campagne).
    ligneBudget: {
        select: {
            id: true,
            designation: true,
            demandeBudget: {
                select: {
                    id: true,
                    numero: true,
                    type: true,
                    statut: true,
                    proformas: { select: { invoice: { select: { id: true, numero: true, ...SELECT_CAMPAGNE_PROFORMA } } } },
                },
            },
        },
    },
    documents: { orderBy: { createdAt: "asc" as const } },
    // Ancien rattachement d'un budget entier : seulement pour savoir si le bon est lié (modeValidationCommande).
    demandesBudget: { select: { id: true } },
    factures: { orderBy: { date: "asc" as const } },
    // Imputations des paiements (budget, proforma ou Camptrack) : payé par ligne de produit.
    imputations: {
      orderBy: { createdAt: "asc" as const },
      select: {
        id: true,
        ligneCommandeId: true,
        ligneBudgetId: true,
        montant: true,
        nature: true,
        annuleeAt: true,
        cashJournalEntryId: true,
        factureFournisseurId: true,
        cashJournalEntry: { select: { date_operation: true, libelle: true, budgetDepense: { select: { demandeBudgetId: true } }, paiement: { select: { invoiceId: true } } } },
      },
    },
    depenses: {
        orderBy: { createdAt: "asc" as const },
        select: {
            id: true,
            montant: true,
            nature: true,
            dateDepense: true,
            nomReceveur: true,
            modePaiement: true,
            annuleeAt: true,
            demandeBudgetId: true,
            factureFournisseurId: true,
            cashJournalEntryId: true,
        },
    },
};

export async function GET(
    _request: Request,
    { params }: { params: Promise<{ commandeId: string }> }
) {
    const { commandeId } = await params;

    if (!commandeId) {
        return NextResponse.json(
            { error: "Commande ID is required" },
            { status: 400 }
        );
    }

    try {
        const commande = await prisma.commandeFournisseur.findUnique({
            where: { id: commandeId },
            include: commandeInclude,
        });

        if (!commande) {
            return NextResponse.json(
                { error: "Commande not found" },
                { status: 404 }
            );
        }

        // Comment ce brouillon se valide à la main (fiche : choix « Validée » de la direction).
        const modeValidation = await modeValidationCommande(prisma, {
            ligneBudgetId: commande.ligneBudgetId,
            proformaId: commande.proformas[0]?.invoiceId,
            nbBudgetsRattaches: commande.demandesBudget.length,
        });
        return NextResponse.json({ ...commande, modeValidation });
    } catch (error) {
        console.error("Error fetching commande details:", error);
        return NextResponse.json(
            { error: "Error fetching commande details" },
            { status: 500 }
        );
    }
}

const patchSchema = z.object({
    statut: z.nativeEnum(StatutCommandeFournisseur).optional(),
    ligneBudgetId: z.string().nullable().optional(),
    // Rattachement depuis la fiche (brouillon sans paiement) : proforma de la campagne, ou null (hors campagne).
    proformaId: z.string().nullable().optional(),
    // Répartition de produits du bon entre plusieurs lignes du même budget (les autres : ligneBudgetId).
    repartition: z.array(z.object({ ligneCommandeId: z.string().min(1), budgets: budgetsProduitSchema })).optional(),
});

// PATCH /api/fournisseurs/commandes/[commandeId] — statut, ligne de budget et/ou proforma, section
// « Prestataires » requise. Statut : BROUILLON → VALIDEE → LIVREE, ANNULEE depuis BROUILLON ou
// VALIDEE (sans paiement), jamais de retour en arrière. Un brouillon rattaché à une ligne de budget
// ACCORDÉE est validé d'office (validationAutomatiqueCommande). À la main, VALIDEE est réservé au droit
// « Valider les budgets mensuels » (direction), selon modeValidationCommande : bon de campagne dont la
// proforma n'a pas de budget → validation directe (scan exigé avant tout paiement, rappel envoyé) ;
// bon lié à rien → refusé, à rattacher d'abord ; autres cas → une fois le scan du BC signé joint.
export async function PATCH(
    request: Request,
    { params }: { params: Promise<{ commandeId: string }> }
) {
    const { commandeId } = await params;
    const refusPage = await requirePage("fournisseurs");
    if (refusPage) return refusPage;
    const caps = await getBudgetCapabilities();
    if (!caps) {
        return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    try {
        const validation = patchSchema.safeParse(await request.json());
        if (!validation.success) {
            return NextResponse.json({ error: "Statut ou ligne de budget invalide." }, { status: 400 });
        }
        const { statut: nouveauStatut, ligneBudgetId, proformaId, repartition } = validation.data;

        const actuelle = await prisma.commandeFournisseur.findUnique({
            where: { id: commandeId },
            // Paiements actifs = imputations non annulées (budget, proforma ou Camptrack).
            include: {
                documents: { select: { kind: true } },
                imputations: { where: { annuleeAt: null }, select: { id: true } },
                proformas: { select: { invoiceId: true } },
                demandesBudget: { select: { id: true } },
                lignes: { orderBy: { id: "asc" }, select: { id: true, designation: true, prixTotal: true, budgets: { select: { ligneBudgetId: true, montantHT: true } } } },
            },
        });
        if (!actuelle) {
            return NextResponse.json({ error: "Bon de commande introuvable" }, { status: 404 });
        }

        const data: { statut?: StatutCommandeFournisseur; ligneBudgetId?: string | null } = {};
        let emisSurBudget = false;
        let valideDirectement = false;

        // Droits d'action : rattacher à une ligne = modifier le bon ; livrer / annuler ont chacun
        // leur droit. Valider reste réservé à la direction (contrôle plus bas).
        const droits = await getDroits();
        if (droits instanceof NextResponse) return droits;
        const droitNecessaire =
            nouveauStatut && nouveauStatut !== actuelle.statut
                ? nouveauStatut === StatutCommandeFournisseur.LIVREE
                    ? "fournisseurs.commandeLivrer"
                    : nouveauStatut === StatutCommandeFournisseur.ANNULEE
                        ? "fournisseurs.commandeAnnuler"
                        : null
                : null;
        if (droitNecessaire && !peut(droits, droitNecessaire)) return refusDroit(droitNecessaire);
        // Rattachement visé (ce qui est envoyé, sinon l'actuel) : proforma et ligne de budget.
        const proformaActuelle = actuelle.proformas[0]?.invoiceId ?? null;
        const proformaVisee = proformaId !== undefined ? proformaId || null : proformaActuelle;
        const ligneVisee = ligneBudgetId !== undefined ? ligneBudgetId || null : actuelle.ligneBudgetId;
        const proformaChange = proformaVisee !== proformaActuelle;
        // Répartition actuelle des produits entre les lignes de budget, et celle demandée (rattachement
        // envoyé : les produits sans répartition vont entièrement sur la ligne choisie).
        const produits = actuelle.lignes.map((l) => ({ designation: l.designation, prixTotal: Number(l.prixTotal) }));
        const avant = actuelle.lignes.map((l) =>
            l.budgets.length > 0
                ? l.budgets.map((b) => ({ ligneBudgetId: b.ligneBudgetId, montantHT: Number(b.montantHT) }))
                : actuelle.ligneBudgetId ? [{ ligneBudgetId: actuelle.ligneBudgetId, montantHT: Number(l.prixTotal) }] : []
        );
        const rattachementEnvoye = ligneBudgetId !== undefined || repartition !== undefined;
        const lignesBudget = rattachementEnvoye
            ? lignesBudgetDuBon(ligneVisee, produits.map((p, i) => ({ ...p, budgets: repartition?.find((r) => r.ligneCommandeId === actuelle.lignes[i].id)?.budgets })))
            : null;
        if (lignesBudget?.erreur) return NextResponse.json({ error: lignesBudget.erreur }, { status: 400 });
        const ligneChange = !!lignesBudget && (lignesBudget.principale !== actuelle.ligneBudgetId || cleRepartition(lignesBudget.parProduit) !== cleRepartition(avant));
        if ((proformaChange || ligneChange) && !peut(droits, "fournisseurs.commandeModifier")) {
            return refusDroit("fournisseurs.commandeModifier");
        }

        if (proformaChange || ligneChange) {
            if (actuelle.imputations.length > 0) {
                return NextResponse.json({ error: "Des paiements ont déjà été faits sur ce bon : son rattachement ne peut plus changer." }, { status: 400 });
            }
            if (proformaChange) {
                // Campagne ↔ hors campagne, ou autre proforma : seulement tant que le bon est en brouillon.
                if (actuelle.statut !== StatutCommandeFournisseur.BROUILLON) {
                    return NextResponse.json({ error: "Seul un bon en brouillon peut changer de proforma." }, { status: 400 });
                }
                if (proformaVisee) {
                    const proforma = await prisma.invoice.findUnique({ where: { id: proformaVisee }, select: { statut: true } });
                    if (!proforma || !STATUTS_PROFORMA_ASSOCIABLES.includes(proforma.statut)) {
                        return NextResponse.json({ error: "Seules les proformas validées, payées ou soldées peuvent être associées à un bon de commande." }, { status: 400 });
                    }
                }
            }
            const parProduit = lignesBudget?.parProduit ?? avant;
            const refusLigne = await refusRattachementLignesCommande(prisma, { ligneBudgetIds: parProduit.flat().map((b) => b.ligneBudgetId), proformaId: proformaVisee });
            if (refusLigne) return NextResponse.json({ error: refusLigne }, { status: 400 });
            if (ligneChange && lignesBudget) data.ligneBudgetId = lignesBudget.principale;
            // Ligne(s) accordée(s) : contrôle de l'engagement, et un brouillon est validé d'office.
            if (parProduit.some((bs) => bs.length > 0)) {
                const auto = await validationAutomatiqueCommande(prisma, {
                    lignes: montantsParLigneBudget(Number(actuelle.montantNet), produits.map((p, i) => ({ prixTotal: p.prixTotal, budgets: parProduit[i] }))),
                    commandeIdExclu: actuelle.id,
                });
                if (auto.refus) return NextResponse.json({ error: auto.refus }, { status: 400 });
                if (auto.valider && actuelle.statut === StatutCommandeFournisseur.BROUILLON && !nouveauStatut) {
                    data.statut = StatutCommandeFournisseur.VALIDEE;
                    emisSurBudget = true;
                }
            }
        }

        if (nouveauStatut && nouveauStatut !== actuelle.statut) {
            if (!TRANSITIONS_COMMANDE[actuelle.statut].includes(nouveauStatut)) {
                return NextResponse.json(
                    { error: `Passage de « ${actuelle.statut} » à « ${nouveauStatut} » non autorisé.` },
                    { status: 400 }
                );
            }
            if (nouveauStatut === StatutCommandeFournisseur.VALIDEE) {
                if (!caps.canValidateMensuel) {
                    return NextResponse.json({ error: "Seule la direction (signataire des bons de commande) peut valider un bon de commande." }, { status: 403 });
                }
                const mode = await modeValidationCommande(prisma, {
                    ligneBudgetId: lignesBudget ? lignesBudget.principale : actuelle.ligneBudgetId,
                    proformaId: proformaVisee,
                    nbBudgetsRattaches: actuelle.demandesBudget.length,
                });
                if (mode === "A_RATTACHER") {
                    return NextResponse.json(
                        { error: "Ce bon n'est rattaché à rien : associez-le d'abord à une proforma (campagne) ou à une ligne de budget (hors campagne)." },
                        { status: 400 }
                    );
                }
                if (mode === "SIGNATURE" && !etatLiasse(actuelle.documents).bcSigne) {
                    return NextResponse.json({ error: "Joignez d'abord le scan du bon de commande signé par la DG." }, { status: 400 });
                }
                valideDirectement = mode === "DIRECTE";
            }
            if (nouveauStatut === StatutCommandeFournisseur.ANNULEE && actuelle.imputations.length > 0) {
                return NextResponse.json({ error: "Ce bon a déjà des paiements : annulez d'abord les dépenses concernées." }, { status: 400 });
            }
            data.statut = nouveauStatut;
        }

        const updatedCommande = await prisma.commandeFournisseur.update({
            where: { id: commandeId },
            data: {
                ...data,
                ...(proformaChange ? { proformas: { deleteMany: {}, create: proformaVisee ? [{ invoiceId: proformaVisee }] : [] } } : {}),
                // Nouvelle répartition des produits entre les lignes de budget.
                ...(ligneChange && lignesBudget
                    ? {
                          lignes: {
                              update: actuelle.lignes.map((l, i) => ({
                                  where: { id: l.id },
                                  data: { budgets: { deleteMany: {}, create: lignesBudget.parProduit[i] } },
                              })),
                          },
                      }
                    : {}),
            },
            include: commandeInclude,
        });

        if (emisSurBudget) {
            sendCommandeEmiseNotification(updatedCommande).catch((err) =>
                console.error("Erreur lors de la notification de bon de commande émis:", err)
            );
            if (!etatLiasse(actuelle.documents).bcSigne) {
                sendCommandeScanAJoindreNotification(updatedCommande).catch((err) =>
                    console.error("Erreur lors du rappel de scan du bon de commande:", err)
                );
            }
        } else if (data.statut === StatutCommandeFournisseur.VALIDEE) {
            sendCommandeFournisseurValideeNotification(updatedCommande).catch((err) =>
                console.error("Erreur lors de la notification de bon de commande validé:", err)
            );
            // Validé directement sans scan signé : le rappel de le joindre part comme pour un bon émis sur budget.
            if (valideDirectement && !etatLiasse(actuelle.documents).bcSigne) {
                sendCommandeScanAJoindreNotification(updatedCommande).catch((err) =>
                    console.error("Erreur lors du rappel de scan du bon de commande:", err)
                );
            }
        }

        return NextResponse.json(updatedCommande);
    } catch (error) {
        console.error("Error updating commande:", error);
        return NextResponse.json(
            { error: "Error updating commande" },
            { status: 500 }
        );
    }
}

// PUT /api/fournisseurs/commandes/[commandeId] - Modifier un bon de commande (lignes, TVA/AIB,
// proformas associées, date) — uniquement tant que le bon est en BROUILLON.
export async function PUT(
    request: Request,
    { params }: { params: Promise<{ commandeId: string }> }
) {
    const { commandeId } = await params;
    const droitsAcces = await requirePermission("fournisseurs.commandeModifier");
    if (droitsAcces instanceof NextResponse) return droitsAcces;

    try {
        const commandeActuelle = await prisma.commandeFournisseur.findUnique({
            where: { id: commandeId },
            select: { statut: true, ligneBudgetId: true, documents: { select: { kind: true } } },
        });
        if (!commandeActuelle) {
            return NextResponse.json({ error: "Bon de commande introuvable" }, { status: 404 });
        }
        if (commandeActuelle.statut !== "BROUILLON") {
            return NextResponse.json(
                { error: "Seuls les bons de commande en brouillon peuvent être modifiés." },
                { status: 403 }
            );
        }

        const body = await request.json();
        const validatedData = commandeUpdateSchema.parse(body);
        if (validatedData.proformaIds.length > 1) {
            return NextResponse.json({ error: UNE_SEULE_PROFORMA }, { status: 400 });
        }
        const ligneVisee = validatedData.ligneBudgetId !== undefined ? validatedData.ligneBudgetId : commandeActuelle.ligneBudgetId;

        if (validatedData.proformaIds.length > 0) {
            const proformasValides = await prisma.invoice.findMany({
                where: { id: { in: validatedData.proformaIds } },
                select: { id: true, statut: true },
            });
            const introuvables = validatedData.proformaIds.filter(
                (id) => !proformasValides.some((p) => p.id === id)
            );
            const nonAssociables = proformasValides.filter(
                (p) => !STATUTS_PROFORMA_ASSOCIABLES.includes(p.statut)
            );
            if (introuvables.length > 0 || nonAssociables.length > 0) {
                return NextResponse.json(
                    { error: "Seules les proformas validées, payées ou soldées peuvent être associées à un bon de commande." },
                    { status: 400 }
                );
            }
        }

        let totalHT = 0;
        const lignesToCreate = validatedData.lignes.map((ligne) => {
            const { surface, prixTotal } = computeLigne(ligne);
            totalHT += prixTotal;
            return {
                produitFournisseurId: ligne.produitFournisseurId,
                designationSaisie: ligne.designation || undefined,
                quantite: ligne.quantite,
                largeur: ligne.largeur,
                hauteur: ligne.hauteur,
                surface,
                prixUnitaire: ligne.prixUnitaire,
                prixTotal,
            };
        });

        const produitIds = lignesToCreate.map((l) => l.produitFournisseurId);
        const produits = await prisma.produitFournisseur.findMany({
            where: { id: { in: produitIds } },
            select: { id: true, designation: true },
        });
        const produitsMap = new Map(produits.map((p) => [p.id, p.designation]));
        const lignesFinales = lignesToCreate.map(({ designationSaisie, ...l }) => ({
            ...l,
            designation: designationSaisie || produitsMap.get(l.produitFournisseurId) || "Produit inconnu",
        }));

        // Lignes de budget de chaque produit (répartition saisie, sinon la ligne du bon).
        const lignesBudget = lignesBudgetDuBon(
            ligneVisee,
            lignesFinales.map((l, i) => ({ designation: l.designation, prixTotal: l.prixTotal, budgets: validatedData.lignes[i].budgets }))
        );
        if (lignesBudget.erreur) {
            return NextResponse.json({ error: lignesBudget.erreur }, { status: 400 });
        }
        // Un brouillon corrigé suit le circuit : campagne (proforma, et ligne de son budget s'il existe)
        // ou hors campagne (ligne d'un budget mensuel ou ponctuel) — jamais lié à rien. Plusieurs lignes :
        // toutes du même budget.
        const refusLigne = await refusRattachementLignesCommande(prisma, {
            ligneBudgetIds: lignesBudget.parProduit.flat().map((b) => b.ligneBudgetId),
            proformaId: validatedData.proformaIds[0],
        });
        if (refusLigne) {
            return NextResponse.json({ error: refusLigne }, { status: 400 });
        }

        const { tva, totalTTC, montantAib, montantNet } = computeTotaux(
            totalHT,
            validatedData.appliquerTva,
            validatedData.appliquerAib
        );

        // Ligne de budget accordée : contrôle de l'engagement, et le brouillon est validé d'office.
        const auto = await validationAutomatiqueCommande(prisma, {
            lignes: montantsParLigneBudget(montantNet, lignesFinales.map((l, i) => ({ prixTotal: l.prixTotal, budgets: lignesBudget.parProduit[i] }))),
            commandeIdExclu: commandeId,
        });
        if (auto.refus) {
            return NextResponse.json({ error: auto.refus }, { status: 400 });
        }

        const updatedCommande = await prisma.$transaction(async (tx) => {
            await tx.ligneCommandeFournisseur.deleteMany({ where: { commandeId } });
            await tx.commandeFournisseurProforma.deleteMany({ where: { commandeId } });

            return tx.commandeFournisseur.update({
                where: { id: commandeId },
                data: {
                    dateCommande: validatedData.dateCommande || undefined,
                    ligneBudgetId: lignesBudget.principale,
                    ...(auto.valider ? { statut: StatutCommandeFournisseur.VALIDEE } : {}),
                    totalHT,
                    appliquerTva: validatedData.appliquerTva,
                    tva,
                    appliquerAib: validatedData.appliquerAib,
                    montantAib,
                    totalTTC,
                    montantNet,
                    lignes: { create: lignesFinales.map((l, i) => ({ ...l, budgets: { create: lignesBudget.parProduit[i] } })) },
                    proformas: {
                        create: validatedData.proformaIds.map((invoiceId) => ({ invoiceId })),
                    },
                },
                include: commandeInclude,
            });
        });

        if (auto.valider) {
            sendCommandeEmiseNotification(updatedCommande).catch((err) =>
                console.error("Erreur lors de la notification de bon de commande émis:", err)
            );
            if (!etatLiasse(commandeActuelle.documents).bcSigne) {
                sendCommandeScanAJoindreNotification(updatedCommande).catch((err) =>
                    console.error("Erreur lors du rappel de scan du bon de commande:", err)
                );
            }
        }

        return NextResponse.json(updatedCommande);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return NextResponse.json({ error: error.issues }, { status: 400 });
        }
        console.error("Error editing commande:", error);
        return NextResponse.json({ error: "Erreur lors de la modification du bon de commande" }, { status: 500 });
    }
}
