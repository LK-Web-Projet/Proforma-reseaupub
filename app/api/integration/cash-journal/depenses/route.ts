import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyIntegrationKey } from "@/lib/integrationAuth";
import { isErreurCaisse, recordCashMovement } from "@/lib/cashJournal";
import { budgetsDeLaProforma, DepenseError, enregistrerDepense } from "@/lib/depenses/enregistrerDepense";
import {
  categorieCampTrack,
  categorieCampTrackSchema,
  ConflitPaiementCampTrack,
  memoriserPaiementCampTrack,
  paiementCampTrackExistant,
  RefusPaiementCampTrack,
  retenirRefusCampTrack,
  verrouillerReferencePaiement,
} from "@/lib/depenses/paiementCampTrack";
import { codeMoyenSchema } from "@/lib/moyensPaiement";
import { erreurMoyensPaiement } from "@/lib/moyensPaiementServeur";
import { recordDepensePaiement } from "@/lib/paiements";
import { OperationType, Prisma, SourceDepense } from "@prisma/client";
import { z } from "zod";

const depenseSchema = z.object({
  cashRegisterId: z.number().int(),
  montant: z.number().positive(),
  libelle: z.string().min(1, "Le libellé est requis."),
  date_operation: z.string().datetime().optional(),
  // Id de la proforma (Invoice) liée, si la dépense provient d'une campagne elle-même
  // rattachée à une proforma côté app appelante (Campagne.id_proforma). Optionnel.
  proformaId: z.string().optional(),
  // Ligne du budget de cette proforma, choisie dans CampTrack (voir GET /api/integration/budgets/lignes).
  ligneBudgetId: z.string().trim().min(1).optional(),
  // CampTrack les envoie toujours ; ils ne servent qu'avec une ligne (l'email y est alors obligatoire).
  comptableEmail: z.string().optional(),
  modePaiement: codeMoyenSchema.default("MOBILE_MONEY"),
  // Catégorie de la sortie de caisse (« PRESTATION » envoyé par CampTrack) ; absente = Prestation.
  // Hors de la comparaison anti-doublon : un nouvel essai ne devient pas « données différentes ».
  categorie: categorieCampTrackSchema,
  // Référence unique du paiement, la même à chaque nouvel essai : protège du double paiement.
  referencePaiement: z
    .string()
    .trim()
    .min(10, "referencePaiement : 10 caractères au moins.")
    .max(100, "referencePaiement : 100 caractères au plus.")
    .optional(),
}).superRefine((d, ctx) => {
  if (!d.ligneBudgetId) return;
  if (!d.proformaId) {
    ctx.addIssue({ code: "custom", path: ["proformaId"], message: "proformaId est requis avec ligneBudgetId." });
  }
  if (!z.string().email().safeParse(d.comptableEmail).success) {
    ctx.addIssue({ code: "custom", path: ["comptableEmail"], message: "comptableEmail est requis avec ligneBudgetId (séparation des tâches)." });
  }
});

// POST /api/integration/cash-journal/depenses
// Enregistre une DEPENSE dans la caisse choisie par l'utilisateur côté app appelante
// (campagnes). Le type est volontairement fixé à DEPENSE côté serveur : cet endpoint
// ne permet ni RECETTE ni TRANSFERT.
//
// Avec `ligneBudgetId` : dépense de budget sur cette ligne, comme un lot (enregistrerDepense : budget
// ouvert et signé, ligne accordée, plafond, séparation des tâches, solde de caisse) + dépense sur la
// proforma, une seule écriture de caisse. La ligne doit appartenir à un budget de `proformaId`.
// Refus → 400 / 404 avec un message affiché tel quel par CampTrack, rien n'est enregistré.
//
// Sans ligne, si `proformaId` est fourni et correspond à une proforma existante, la dépense est
// enregistrée comme un Paiement (type DEPENSE) rattaché à cette facture, avec UNE SEULE
// écriture dans le journal de caisse (voir lib/paiements.ts). Si `proformaId` est absent,
// ou ne correspond à aucune facture, la dépense reste une simple écriture de caisse
// (repli silencieux, aucune erreur renvoyée à l'app appelante dans ce cas).
//
// Avec `referencePaiement` (une par paiement, identique à chaque nouvel essai) : jamais payé deux fois.
// - 201 : enregistré maintenant ;
// - 200 { deja: true, … } : déjà enregistré, aucun second paiement ;
// - 409 { code: "PAIEMENT_ANNULE" } : enregistré puis annulé ici (argent revenu en caisse) ;
// - 409 { code: "DONNEES_DIFFERENTES" } : référence déjà utilisée avec d'autres données ;
// - 400 / 404 { enregistre: false } : refusé POUR TOUJOURS, cette référence n'est pas et ne sera
//   jamais payée (un nouveau paiement prend une nouvelle référence).
// Toute autre réponse (500, coupure…) n'apprend rien : renvoyer la même demande, avec la même référence.
export async function POST(request: NextRequest) {
  const authError = verifyIntegrationKey(request);
  if (authError) return authError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const validation = depenseSchema.safeParse(body);
  const brute = (body as { referencePaiement?: unknown } | null)?.referencePaiement;
  const reference = typeof brute === "string" && brute.trim() ? brute.trim() : null;
  const messageInvalide = validation.success ? null : validation.error.issues[0]?.message ?? "Données invalides.";
  if (!validation.success && !reference) {
    return NextResponse.json({ error: messageInvalide }, { status: 400 });
  }

  try {
    const { deja, ...resultat } = await prisma.$transaction(async (tx) => {
      if (reference) {
        // Deux envois de la même référence passent l'un après l'autre, et la référence est cherchée
        // AVANT tout contrôle : un paiement déjà fait n'est jamais annoncé « refusé ».
        await verrouillerReferencePaiement(tx, reference);
        const existant = await paiementCampTrackExistant(tx, reference, validation.success ? validation.data : null);
        if (existant) return { deja: true, ...existant };
      }
      if (!validation.success) throw new RefusPaiementCampTrack(messageInvalide!, 400);
      const enregistre = await enregistrerPaiement(tx, validation.data);
      if (reference) await memoriserPaiementCampTrack(tx, reference, validation.data, { cashJournalEntryId: enregistre.cashJournalEntry.id });
      return { deja: false, ...enregistre };
    });
    return NextResponse.json({ ...resultat, ...(reference ? { deja } : {}) }, { status: deja ? 200 : 201 });
  } catch (error) {
    const refus = refusDe(error);
    // Des données invalides le resteront à chaque envoi : seul un refus « métier » est à retenir.
    if (!refus || !reference || !validation.success) return reponseErreur(error, !!reference);
    try {
      const existant = await prisma.$transaction((tx) => retenirRefusCampTrack(tx, reference, validation.data, refus.message));
      if (existant) return NextResponse.json({ ...existant, deja: true }, { status: 200 });
      return reponseErreur(error, true);
    } catch (e) {
      // Déjà refusée, conflit, ou refus non retenu (panne : 500, CampTrack réessaiera).
      return reponseErreur(e, true);
    }
  }
}

/** Refus « métier » (message pour l'utilisateur) ; null pour un conflit de référence ou une panne. */
function refusDe(error: unknown): { message: string; status: 400 | 404 } | null {
  if (error instanceof RefusPaiementCampTrack) return { message: error.message, status: error.status };
  if (error instanceof DepenseError || isErreurCaisse(error)) return { message: (error as Error).message, status: 400 };
  return null;
}

function reponseErreur(error: unknown, avecReference: boolean) {
  if (error instanceof ConflitPaiementCampTrack) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 409 });
  }
  const refus = refusDe(error);
  if (refus) {
    return NextResponse.json({ error: refus.message, ...(avecReference ? { enregistre: false } : {}) }, { status: refus.status });
  }
  console.error("Erreur API intégration - création dépense caisse:", error);
  const errorMessage = error instanceof Error ? error.message : "Erreur interne du serveur";
  return NextResponse.json({ error: errorMessage }, { status: 500 });
}

/** Enregistre le paiement, dans la transaction de l'appelant (voir les cas décrits sur POST). */
async function enregistrerPaiement(tx: Prisma.TransactionClient, donnees: z.infer<typeof depenseSchema>) {
  const { cashRegisterId, montant, libelle, date_operation, proformaId, ligneBudgetId, comptableEmail, modePaiement } = donnees;
  const dateOperation = date_operation ? new Date(date_operation) : new Date();
  const categorie = categorieCampTrack(donnees.categorie);

  const cashRegister = await tx.cashRegister.findUnique({ where: { id: cashRegisterId } });
  if (!cashRegister || !cashRegister.view) throw new RefusPaiementCampTrack("Caisse introuvable ou indisponible.", 404);

  const invoice = proformaId
    ? await tx.invoice.findUnique({
        where: { id: proformaId },
        select: { id: true, numero: true, objet: true, client: { select: { nom: true } } },
      })
    : null;
  if (ligneBudgetId && !invoice) throw new RefusPaiementCampTrack("Proforma introuvable.", 404);

  if (!invoice) {
    const cashJournalEntry = await recordCashMovement(tx, {
      cashRegisterId,
      type: OperationType.DEPENSE,
      montant,
      libelle,
      date_operation: dateOperation,
      categorie,
    });
    return { cashJournalEntry, budgetDepenseId: null, aRattacher: false };
  }

  const enrichedLibelle = `${libelle} (Proforma ${invoice.numero} de ${invoice.client.nom} pour ${invoice.objet})`;

  if (ligneBudgetId) {
    // Comme pour un lot : le moyen doit exister, CampTrack choisit lui-même sa caisse.
    const erreurMoyen = await erreurMoyensPaiement(tx, [modePaiement], new Set([modePaiement]));
    if (erreurMoyen) throw new DepenseError(erreurMoyen);
    const ligneDeLaProforma = await tx.demandeBudgetLigne.count({
      where: { id: ligneBudgetId, demandeBudget: { proformas: { some: { invoiceId: invoice.id } } } },
    });
    if (ligneDeLaProforma === 0) {
      throw new DepenseError("Cette ligne n'appartient pas au budget de la proforma de la campagne : rechargez la page et choisissez une autre ligne.");
    }
    const d = await enregistrerDepense(tx, {
      source: SourceDepense.CAMPTRACK,
      auteur: { userId: null, email: comptableEmail!.toLowerCase(), name: null },
      montant,
      dateDepense: dateOperation,
      cashRegisterId,
      // CampTrack n'envoie pas le bénéficiaire à part : son libellé contient le nom du prestataire.
      nomReceveur: libelle,
      modePaiement,
      ligneBudgetId,
      invoiceId: invoice.id,
      justifieAilleurs: true,
      libelle: enrichedLibelle,
      categorie,
    });
    return { paiement: d.paiement, cashJournalEntry: d.cashJournalEntry, budgetDepenseId: d.budgetDepense?.id ?? null, aRattacher: false };
  }

  // Sans ligne de budget. Si la campagne a un budget, la dépense est enregistrée ET marquée
  // « à rattacher » : le comptable la rattache ensuite à une ligne depuis la fiche du budget
  // (plafond contrôlé, sans nouveau mouvement de caisse).
  const { paiement, cashJournalEntry } = await recordDepensePaiement(tx, {
    invoiceId: invoice.id,
    cashRegisterId,
    montant,
    libelle: enrichedLibelle,
    reference: enrichedLibelle,
    date_operation: dateOperation,
    auteur: { nom: "CampTrack" },
    categorie,
  });
  const aRattacher = (await budgetsDeLaProforma(tx, invoice.id)).length > 0;
  if (aRattacher) {
    await tx.paiement.update({ where: { id: paiement.id }, data: { aRattacherBudget: true } });
  }
  return { paiement, cashJournalEntry, budgetDepenseId: null, aRattacher };
}
