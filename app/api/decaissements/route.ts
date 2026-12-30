import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { UploadRejectedError } from "@/lib/uploadSecurity";
import { enregistrerFichiersDecaissement } from "@/lib/decaissements/fichiers";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { CATEGORIE_DEPENSE_VALUES } from "@/lib/budgetTypes";
import { compteDecaissement } from "@/lib/decaissements/compte";
import { actionsPossibles, etatPreuve, ONGLETS_DECAISSEMENT, ongletsVisibles, type OngletDecaissement } from "@/lib/decaissements/regles";
import { filtreOnglet } from "@/lib/decaissements/vues";
import { SELECT_DECAISSEMENT } from "@/lib/decaissements/select";
import { DecaissementError, demanderDecaissement, demanderDecaissementHorsBudget, retardsDuDemandeur, type CompteServeurDecaissement } from "@/lib/decaissements/serveur";
import { notifierDecaissementDemande, notifierDecaissementHorsBudget } from "@/lib/email/decaissement";

// Décaissements (docs/plan-decaissements-budget.md).

/**
 * GET /api/decaissements?onglet=… — demandes d'un onglet de la page Décaissements (par défaut « Mes
 * demandes »), avec ce que ce compte peut faire sur chacune, le nombre de demandes de chaque onglet
 * visible, et mes départements (demande hors budget).
 */
export async function GET(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  try {
    const compte = await compteDecaissement(caps);
    const demande = new URL(request.url).searchParams.get("onglet");
    const onglet: OngletDecaissement = (ONGLETS_DECAISSEMENT as readonly string[]).includes(demande ?? "") ? (demande as OngletDecaissement) : "mes";
    const filtre = filtreOnglet(onglet, compte);
    if (!filtre) return NextResponse.json({ error: "Vous n'avez pas accès à cet onglet." }, { status: 403 });
    const maintenant = new Date();
    const visibles = ongletsVisibles(compte);

    const [liste, departements, compteurs] = await Promise.all([
      prisma.decaissementBudget.findMany({
        where: filtre,
        orderBy: onglet === "a-payer" || onglet === "a-orienter" || onglet === "a-valider" ? { createdAt: "asc" } : { createdAt: "desc" },
        take: 300,
        select: SELECT_DECAISSEMENT,
      }),
      prisma.departement.findMany({ where: { id: { in: caps.departementIds }, actif: true }, select: { id: true, nom: true }, orderBy: { nom: "asc" } }),
      compterOnglets(compte, visibles, maintenant),
    ]);
    // Demandeurs qui ont des preuves en retard (plus de 72 h) : avertissement ⚠, jamais un blocage.
    const emails = [...new Set(liste.map((d) => d.demandeParEmail.toLowerCase()))];
    const payeesDesDemandeurs = emails.length
      ? await prisma.decaissementBudget.findMany({ where: { statut: "PAYEE", demandeParEmail: { in: emails } }, select: { demandeParEmail: true, statut: true, payeAt: true, preuveRefuseeAt: true } })
      : [];
    const enRetard = new Set(payeesDesDemandeurs.filter((d) => etatPreuve(d, maintenant) === "RETARD").map((d) => d.demandeParEmail.toLowerCase()));
    const mesRetards = await retardsDuDemandeur(prisma, caps.email, maintenant);
    const decaissements = liste
      .map((d) => ({ ...d, actions: actionsPossibles(compte, d), etatPreuve: etatPreuve(d, maintenant), demandeurEnRetard: enRetard.has(d.demandeParEmail.toLowerCase()) }))
      .filter((d) => (onglet === "en-retard" ? d.etatPreuve === "RETARD" : onglet === "preuve-attendue" ? d.etatPreuve !== "RETARD" : true));
    return NextResponse.json({ onglet, onglets: visibles.map((cle) => ({ cle, nb: compteurs[cle] ?? null })), decaissements, mesDepartements: departements, mesRetards });
  } catch (error) {
    console.error("Erreur lors de la lecture des décaissements :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

/** Nombre de demandes à traiter par onglet (pas pour « Mes demandes » ni l'historique). */
async function compterOnglets(compte: CompteServeurDecaissement, visibles: OngletDecaissement[], maintenant: Date) {
  const nb: Partial<Record<OngletDecaissement, number>> = {};
  await Promise.all(
    visibles.map(async (o) => {
      if (o === "mes" || o === "historique" || o === "preuve-attendue" || o === "en-retard") return;
      nb[o] = await prisma.decaissementBudget.count({ where: filtreOnglet(o, compte)! });
    })
  );
  if (visibles.includes("en-retard")) {
    const payees = await prisma.decaissementBudget.findMany({ where: filtreOnglet("en-retard", compte)!, select: { statut: true, payeAt: true, preuveRefuseeAt: true } });
    const retard = payees.filter((d) => etatPreuve(d, maintenant) === "RETARD").length;
    nb["en-retard"] = retard;
    nb["preuve-attendue"] = payees.length - retard;
  }
  return nb;
}

const commun = {
  montant: z.coerce.number().positive("Le montant doit être supérieur à 0."),
  objet: z.string().trim().min(3, "Indiquez l'objet du décaissement (3 caractères au moins).").max(300),
  beneficiaireNom: z.string().trim().min(2, "Indiquez à qui remettre l'argent.").max(150),
  beneficiaireTelephone: z.string().trim().max(30).optional().nullable(),
  // Prestataire payé (ajout du 30/12/2026) : son bon de commande (avance ou solde), sa facture, ou sur devis.
  prestataire: z
    .object({
      fournisseurId: z.string().min(1),
      commandeId: z.string().optional().nullable(),
      natureCommande: z.enum(["AVANCE", "SOLDE"]).optional().nullable(),
      factureFournisseurId: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
};

const schema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("budget"), ligneId: z.string().min(1), invoiceId: z.string().optional().nullable(), ...commun }),
  z.object({
    type: z.literal("horsBudget"),
    // Campagne sans budget : la proforma (département facultatif) ; sinon hors budget pur.
    invoiceId: z.string().optional().nullable(),
    departementId: z.string().optional().nullable(),
    categorie: z.enum(CATEGORIE_DEPENSE_VALUES, { message: "Choisissez la catégorie." }),
    raisonHorsBudget: z.string().trim().min(5, "Expliquez pourquoi cette dépense n'est pas dans un budget (5 caractères au moins).").max(1000),
    ...commun,
  }),
]);

/**
 * POST /api/decaissements — demande sur une ligne de budget, pour une campagne sans budget ou hors
 * budget (à valider). JSON, ou formulaire : `donnees` (le même JSON) + `devis` (fichiers du devis ou de
 * la proforma du prestataire, paiement sur devis).
 */
export async function POST(request: NextRequest) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  let brut: unknown = null;
  let fichiersDevis: File[] = [];
  if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await request.formData();
    try {
      brut = JSON.parse(String(form.get("donnees") ?? "null"));
    } catch {
      brut = null;
    }
    fichiersDevis = (form.getAll("devis") as File[]).filter((f) => f && f.size > 0);
  } else {
    brut = await request.json().catch(() => null);
  }
  const validation = schema.safeParse(brut);
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
  }
  const data = validation.data;
  try {
    const compte = await compteDecaissement(caps);
    // Devis écrits avant la transaction (le disque n'est pas transactionnel), sous l'identifiant de la demande.
    const id = randomUUID();
    let demandeBudgetId: string | null = null;
    if (data.type === "budget" && fichiersDevis.length > 0) {
      demandeBudgetId = (await prisma.demandeBudgetLigne.findUnique({ where: { id: data.ligneId }, select: { demandeBudgetId: true } }))?.demandeBudgetId ?? null;
    }
    const devis = await enregistrerFichiersDecaissement({ id, numero: "Devis", demandeBudgetId, montant: data.montant }, fichiersDevis, "DEVIS");
    const entree = { ...data, id, devis };
    const cree = await prisma.$transaction(
      (tx) => (entree.type === "budget" ? demanderDecaissement(tx, compte, entree) : demanderDecaissementHorsBudget(tx, compte, entree)),
      { maxWait: 10_000, timeout: 30_000 }
    );
    const d = await prisma.decaissementBudget.findUniqueOrThrow({
      where: { id: cree.id },
      include: { ligne: { select: { designation: true } }, departement: { select: { nom: true } }, demandeBudget: { select: { numero: true, requesterEmail: true } } },
    });
    // Notification après la transaction : un e-mail en échec n'annule jamais la demande.
    await (d.horsBudget ? notifierDecaissementHorsBudget(d, caps.email) : notifierDecaissementDemande(d, caps.email)).catch((e) =>
      console.error(`[décaissements] Notification de ${d.numero} en échec :`, e)
    );
    return NextResponse.json({ id: d.id, numero: d.numero, statut: d.statut }, { status: 201 });
  } catch (error) {
    if (error instanceof DecaissementError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof UploadRejectedError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors de la demande de décaissement :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
