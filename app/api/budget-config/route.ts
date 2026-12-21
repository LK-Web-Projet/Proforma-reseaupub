import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { TypeBudget } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { appliquerSeuilFidelisation } from "@/lib/crmEtapesServeur";
import { lireProbabilites } from "@/lib/crmRapports";
import { lireSequence, schemaSequenceRelance } from "@/lib/crmRelances";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

// Paramètres du circuit budget, réservés aux administrateurs (même garde que la page Rôles, où
// ils sont affichés) :
// - plafond de validation déléguée ;
// - types de budget dont le scan signé est exigé (sans lui, la validation n'est pas complète et
//   les lignes accordées ne sont pas dépensables — lib/budgetSuivi.ts) ;
// - maximum d'une petite dépense (droit « accueil ») ;
// - liasse complète exigée pour payer le solde d'un bon de commande ;
// - délais de paiement des factures prestataires selon le type (au-delà : en retard) ;
// - délai de relance proposé pour une facture normalisée envoyée au client ;
// - remise encadrée des proformas : seuil d'accord, plafond, prix baissés comptés (lib/remiseProforma.ts) ;
// - suivi commercial : seuil « Fidélisé » (proformas validées) et délai de relance d'un devis (lib/crmEtapes.ts).
const reponse = (config: {
  plafondValidationDeleguee: unknown;
  typesBudgetSigneRequis: TypeBudget[];
  plafondPetiteDepense: unknown;
  liasseExigeePourSolde: boolean;
  delaiPaiementFournisseur: number;
  delaiPaiementInterne: number;
  delaiPaiementExterne: number;
  delaiRelanceFactureClient: number;
  remiseSeuilAccord: unknown;
  remisePlafond: unknown;
  remiseCompterBaissePrix: boolean;
  seuilFidelisation: number;
  delaiRelanceDevis: number;
  probabilitesEtapes?: unknown;
  sequenceRelanceDevis?: unknown;
}) => ({
  plafondValidationDeleguee: Number(config.plafondValidationDeleguee),
  typesBudgetSigneRequis: config.typesBudgetSigneRequis,
  plafondPetiteDepense: Number(config.plafondPetiteDepense),
  liasseExigeePourSolde: config.liasseExigeePourSolde,
  delaisPaiement: { fournisseur: config.delaiPaiementFournisseur, interne: config.delaiPaiementInterne, externe: config.delaiPaiementExterne },
  delaiRelanceFactureClient: config.delaiRelanceFactureClient,
  remise: {
    seuil: Number(config.remiseSeuilAccord),
    plafond: config.remisePlafond === null || config.remisePlafond === undefined ? null : Number(config.remisePlafond),
    compterBaissePrix: config.remiseCompterBaissePrix,
  },
  crm: {
    seuilFidelisation: config.seuilFidelisation,
    probabilites: lireProbabilites(config.probabilitesEtapes),
    sequenceRelance: lireSequence(config.sequenceRelanceDevis),
  },
});

export async function GET() {
  const droitsAcces = await requirePermission("parametres.reglages");
  if (droitsAcces instanceof NextResponse) return droitsAcces;

  return NextResponse.json(reponse(await getEntrepriseConfig()));
}

const schema = z
  .object({
    plafondValidationDeleguee: z.number().min(0, "Le plafond ne peut pas être négatif.").optional(),
    typesBudgetSigneRequis: z.array(z.nativeEnum(TypeBudget)).optional(),
    plafondPetiteDepense: z.number().min(0, "Le maximum ne peut pas être négatif.").optional(),
    liasseExigeePourSolde: z.boolean().optional(),
    delaisPaiement: z
      .object({
        fournisseur: z.number().int("Nombre de jours entier.").min(1, "Au moins 1 jour.").max(365, "Au plus 365 jours."),
        interne: z.number().int("Nombre de jours entier.").min(1, "Au moins 1 jour.").max(365, "Au plus 365 jours."),
        externe: z.number().int("Nombre de jours entier.").min(1, "Au moins 1 jour.").max(365, "Au plus 365 jours."),
      })
      .optional(),
    delaiRelanceFactureClient: z.number().int("Nombre de jours entier.").min(1, "Au moins 1 jour.").max(365, "Au plus 365 jours.").optional(),
    remise: z
      .object({
        seuil: z.number().min(0, "Le seuil ne peut pas être négatif.").max(100, "Le seuil est au plus 100 %."),
        plafond: z.number().min(0, "Le plafond ne peut pas être négatif.").max(100, "Le plafond est au plus 100 %.").nullable(),
        compterBaissePrix: z.boolean(),
      })
      .refine((r) => r.plafond === null || r.plafond >= r.seuil, { message: "Le plafond doit être au moins égal au seuil d'accord." })
      .optional(),
    crm: z
      .object({
        seuilFidelisation: z.number().int("Nombre entier.").min(2, "Au moins 2 proformas validées.").max(100, "Au plus 100."),
        // Relances d'un devis sans réponse, en plusieurs temps (lib/crmRelances.ts).
        sequenceRelance: schemaSequenceRelance.optional(),
        // Prévision pondérée : chance de signer selon l'étape (%).
        probabilites: z
          .object({
            PROSPECT: z.number().int().min(0).max(100),
            DISCUSSION: z.number().int().min(0).max(100),
            DEVIS: z.number().int().min(0).max(100),
          })
          .refine((p) => p.PROSPECT <= p.DISCUSSION && p.DISCUSSION <= p.DEVIS, { message: "Les chances doivent augmenter d'une étape à l'autre." })
          .optional(),
      })
      .optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "Aucun réglage à enregistrer.",
  });

export async function PUT(request: NextRequest) {
  const droitsAcces = await requirePermission("parametres.reglages");
  if (droitsAcces instanceof NextResponse) return droitsAcces;

  const validation = schema.safeParse(await request.json());
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Valeur invalide." }, { status: 400 });
  }
  const { plafondValidationDeleguee, typesBudgetSigneRequis, plafondPetiteDepense, liasseExigeePourSolde, delaisPaiement, delaiRelanceFactureClient, remise, crm } = validation.data;

  await getEntrepriseConfig(); // garantit l'existence de la ligne singleton
  const config = await prisma.entrepriseConfig.update({
    where: { id: "singleton" },
    data: {
      ...(plafondValidationDeleguee !== undefined ? { plafondValidationDeleguee } : {}),
      ...(typesBudgetSigneRequis !== undefined ? { typesBudgetSigneRequis: Array.from(new Set(typesBudgetSigneRequis)) } : {}),
      ...(plafondPetiteDepense !== undefined ? { plafondPetiteDepense } : {}),
      ...(liasseExigeePourSolde !== undefined ? { liasseExigeePourSolde } : {}),
      ...(delaiRelanceFactureClient !== undefined ? { delaiRelanceFactureClient } : {}),
      ...(crm ? { seuilFidelisation: crm.seuilFidelisation } : {}),
      // Le délai de la première relance reste aussi dans l'ancienne colonne (devis « sans réponse »).
      ...(crm?.sequenceRelance ? { sequenceRelanceDevis: crm.sequenceRelance, delaiRelanceDevis: crm.sequenceRelance[0].jours } : {}),
      ...(crm?.probabilites ? { probabilitesEtapes: crm.probabilites } : {}),
      ...(remise
        ? { remiseSeuilAccord: remise.seuil, remisePlafond: remise.plafond, remiseCompterBaissePrix: remise.compterBaissePrix }
        : {}),
      ...(delaisPaiement
        ? {
            delaiPaiementFournisseur: delaisPaiement.fournisseur,
            delaiPaiementInterne: delaisPaiement.interne,
            delaiPaiementExterne: delaisPaiement.externe,
          }
        : {}),
    },
  });
  if (crm) {
    // Seuil « Fidélisé » baissé : les clients qui l'atteignent passent tout de suite.
    const auteur = await auteurDepuisUtilisateur(prisma, droitsAcces.userId);
    await prisma.$transaction((tx) => appliquerSeuilFidelisation(tx, crm.seuilFidelisation, auteur ?? { email: droitsAcces.email }), { timeout: 60000 });
  }
  if (delaisPaiement) {
    // Nouveaux délais : les factures à payer seront réévaluées (et renotifiées si toujours en
    // retard) au prochain passage de la tâche du matin.
    await prisma.factureFournisseur.updateMany({
      where: { status: "EN_ATTENTE", retardNotifieAt: { not: null } },
      data: { retardNotifieAt: null },
    });
  }
  return NextResponse.json(reponse(config));
}
