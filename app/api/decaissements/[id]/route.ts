import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireBudgetUser } from "@/lib/budgetAuth";
import { isErreurCaisse } from "@/lib/cashJournal";
import { DepenseError } from "@/lib/depenses/enregistrerDepense";
import { UploadRejectedError } from "@/lib/uploadSecurity";
import { compteDecaissement } from "@/lib/decaissements/compte";
import { enregistrerPreuvesDecaissement } from "@/lib/decaissements/fichiers";
import { actionsPossibles, estAdministrateur, etatPreuve, refusEtape, refusPaiement, refusPreuve, suitTout } from "@/lib/decaissements/regles";
import { SELECT_DECAISSEMENT } from "@/lib/decaissements/select";
import {
  annulerDecaissement,
  DecaissementError,
  joindreFacturePrestataire,
  joindrePreuveDecaissement,
  orienterDecaissement,
  payerDecaissement,
  refuserDecaissement,
  refuserPreuveDecaissement,
  retournerReliquatDecaissement,
  validerDecaissement,
} from "@/lib/decaissements/serveur";
import {
  chargerDecaissementPourEmail,
  notifierDecaissementAPayer,
  notifierDecaissementPaye,
  notifierDecaissementRefuse,
  notifierDecaissementValide,
  notifierPreuveDecaissementRefusee,
  notifierReliquatRendu,
} from "@/lib/email/decaissement";

// Actions sur un décaissement (docs/plan-decaissements-budget.md).

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/decaissements/[id] — détail : la demande, ce que ce compte peut faire, l'historique et
 * les preuves jointes. Visible par le demandeur, le comptable, la direction, les administrateurs et
 * les personnes autorisées sur la caisse (ou qui ont payé).
 */
export async function GET(_request: NextRequest, { params }: Params) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const { id } = await params;
  try {
    const compte = await compteDecaissement(caps);
    const d = await prisma.decaissementBudget.findUnique({
      where: { id },
      select: { ...SELECT_DECAISSEMENT, budgetDepenseId: true, cashJournalEntryId: true, historique: { orderBy: { createdAt: "asc" } } },
    });
    if (!d) return NextResponse.json({ error: "Décaissement introuvable." }, { status: 404 });
    const moi = caps.email.toLowerCase();
    const voit =
      d.demandeParEmail.toLowerCase() === moi ||
      d.payeParEmail?.toLowerCase() === moi ||
      suitTout(compte) ||
      estAdministrateur(compte) ||
      (d.cashRegisterId !== null && compte.caissesPayees.includes(d.cashRegisterId));
    if (!voit) return NextResponse.json({ error: "Vous n'avez pas accès à ce décaissement." }, { status: 403 });

    const preuves = d.budgetDepenseId
      ? await prisma.demandeBudgetAttachment.findMany({ where: { depenseId: d.budgetDepenseId }, select: { id: true, url: true, fileName: true, createdAt: true }, orderBy: { createdAt: "asc" } })
      : d.cashJournalEntryId
        ? await prisma.cashJournalAttachment.findMany({ where: { cashJournalId: d.cashJournalEntryId }, select: { id: true, url: true, fileName: true, createdAt: true }, orderBy: { createdAt: "asc" } })
        : [];
    const { historique, ...reste } = d;
    // Les liens internes (dépense, écriture de caisse) ne sont pas renvoyés à l'écran.
    const decaissement = { ...reste, budgetDepenseId: undefined, cashJournalEntryId: undefined };
    return NextResponse.json({
      decaissement: { ...decaissement, actions: actionsPossibles(compte, d), etatPreuve: etatPreuve(d) },
      historique,
      preuves,
    });
  } catch (error) {
    console.error(`Erreur lors de la lecture du décaissement ${id} :`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

const schemaJson = z.discriminatedUnion("action", [
  z.object({ action: z.literal("annuler") }),
  z.object({ action: z.literal("valider") }),
  z.object({
    action: z.literal("orienter"),
    modePaiement: z.string().min(1, "Choisissez le moyen de paiement."),
    cashRegisterId: z.coerce.number().int().positive("Choisissez la caisse."),
    note: z.string().max(500).optional().nullable(),
  }),
  z.object({ action: z.literal("refuser"), motif: z.string().max(1000) }),
  z.object({ action: z.literal("refuserPreuve"), motif: z.string().max(1000) }),
  z.object({
    action: z.literal("reliquat"),
    montant: z.coerce.number().positive("Indiquez le montant rendu."),
    note: z.string().max(500).optional().nullable(),
  }),
]);

const reponseErreur = (id: string, error: unknown) => {
  if (error instanceof DecaissementError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof DepenseError || error instanceof UploadRejectedError || isErreurCaisse(error)) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
  console.error(`Erreur sur le décaissement ${id} :`, error);
  return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
};

/** Notification après la transaction : un e-mail en échec n'annule jamais l'action. */
async function apres(id: string, numero: string, envoi: (d: Awaited<ReturnType<typeof chargerDecaissementPourEmail>>) => Promise<void>) {
  try {
    await envoi(await chargerDecaissementPourEmail(id));
  } catch (e) {
    console.error(`[décaissements] Notification de ${numero} en échec :`, e);
  }
}

/**
 * POST /api/decaissements/[id]
 * - JSON `{ action }` : annuler (demandeur) ; valider (hors budget : comptable ou administrateur) ;
 *   orienter (moyen, caisse ; hors budget à valider : validé en même temps) ; refuser (motif) ;
 *   refuserPreuve (motif) ; reliquat (montant rendu à la caisse, note).
 * - Formulaire (fichiers) `action=payer` (référence, preuves facultatives) ou `action=joindrePreuve`.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const caps = await requireBudgetUser();
  if (caps instanceof NextResponse) return caps;
  const { id } = await params;
  const acteur = caps.email;

  try {
    const compte = await compteDecaissement(caps);
    const opts = { maxWait: 10_000, timeout: 30_000 };

    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      const action = String(form.get("action") ?? "");
      if (action !== "payer" && action !== "joindrePreuve" && action !== "joindreFacture") return NextResponse.json({ error: "Action inconnue." }, { status: 400 });
      const d = await prisma.decaissementBudget.findUnique({
        where: { id },
        select: { id: true, numero: true, demandeBudgetId: true, montant: true, statut: true, demandeParEmail: true, payeParEmail: true, cashRegisterId: true },
      });
      if (!d) return NextResponse.json({ error: "Décaissement introuvable." }, { status: 404 });
      // Droits vérifiés avant d'écrire les fichiers (la transaction les revérifie).
      const refus = action === "payer" ? refusEtape(d.statut, "payer") ?? refusPaiement(compte, d) : refusEtape(d.statut, "joindrePreuve") ?? refusPreuve(compte, d);
      // Fichiers du devis : pas une preuve. Facture : ce sont les fichiers de la facture (preuve).
      if (refus) return NextResponse.json({ error: refus }, { status: 403 });
      const fichiers = await enregistrerPreuvesDecaissement(d, form.getAll("fichiers") as File[]);

      if (action === "payer") {
        const reference = String(form.get("reference") ?? "");
        await prisma.$transaction((tx) => payerDecaissement(tx, compte, id, { reference, justificatifs: fichiers }), opts);
        await apres(id, d.numero, (x) => notifierDecaissementPaye(x, acteur));
      } else if (action === "joindreFacture") {
        // Facture du prestataire (paiement sur devis) : un fichier, avec son numéro, sa date et son montant.
        if (fichiers.length === 0) return NextResponse.json({ error: "Joignez le fichier de la facture." }, { status: 400 });
        const r = await prisma.$transaction(
          (tx) =>
            joindreFacturePrestataire(tx, compte, id, {
              reference: String(form.get("reference") ?? ""),
              date: new Date(String(form.get("date") ?? "")),
              montant: Number(form.get("montant") ?? 0),
              fichier: fichiers[0],
            }),
          opts
        );
        return NextResponse.json({ ok: true, ecart: r.ecart });
      } else {
        await prisma.$transaction((tx) => joindrePreuveDecaissement(tx, compte, id, fichiers), opts);
      }
      return NextResponse.json({ ok: true });
    }

    const validation = schemaJson.safeParse(await request.json().catch(() => null));
    if (!validation.success) return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Action inconnue." }, { status: 400 });
    const data = validation.data;

    switch (data.action) {
      case "annuler":
        await prisma.$transaction((tx) => annulerDecaissement(tx, compte, id), opts);
        break;
      case "valider": {
        const d = await prisma.$transaction((tx) => validerDecaissement(tx, compte, id), opts);
        await apres(id, d.numero, (x) => notifierDecaissementValide(x, acteur, false));
        break;
      }
      case "orienter": {
        const { decaissement: d, valideEnMemeTemps } = await prisma.$transaction(
          (tx) => orienterDecaissement(tx, compte, id, { modePaiement: data.modePaiement, cashRegisterId: data.cashRegisterId, note: data.note }),
          opts
        );
        await apres(id, d.numero, async (x) => {
          await notifierDecaissementAPayer(x, acteur);
          if (valideEnMemeTemps) await notifierDecaissementValide(x, acteur, true);
        });
        break;
      }
      case "refuser": {
        const d = await prisma.$transaction((tx) => refuserDecaissement(tx, compte, id, data.motif), opts);
        await apres(id, d.numero, (x) => notifierDecaissementRefuse(x, acteur));
        break;
      }
      case "refuserPreuve": {
        const d = await prisma.decaissementBudget.findUnique({ where: { id }, select: { numero: true } });
        await prisma.$transaction((tx) => refuserPreuveDecaissement(tx, compte, id, data.motif), opts);
        await apres(id, d?.numero ?? id, (x) => notifierPreuveDecaissementRefusee(x, acteur));
        break;
      }
      case "reliquat": {
        const r = await prisma.$transaction((tx) => retournerReliquatDecaissement(tx, compte, id, { montant: data.montant, note: data.note }), opts);
        await apres(id, r.decaissement.numero, (x) => notifierReliquatRendu(x, acteur));
        break;
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return reponseErreur(id, error);
  }
}
