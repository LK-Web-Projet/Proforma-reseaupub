import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requirePage, requirePermission } from "@/lib/authz";
import { clotureEnCours, jourBenin } from "@/lib/cloturePeriode";

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const schema = z.object({
  /** Dernier jour clôturé ; null = tout rouvrir. */
  date: z.string().regex(JOUR).nullable(),
  motif: z.string().trim().max(500).nullish(),
});

/**
 * GET /api/cloture?date=AAAA-MM-JJ — clôture en cours, historique et points à vérifier avant de clôturer à
 * cette date (période : depuis la clôture précédente). Page Finance.
 */
export async function GET(request: NextRequest) {
  const refus = await requirePage("finance");
  if (refus) return refus;
  try {
    const [actuelle, historique] = await Promise.all([clotureEnCours(prisma), prisma.verrouillagePeriode.findMany({ orderBy: { id: "desc" }, take: 30 })]);
    const date = request.nextUrl.searchParams.get("date");
    let controles: { libelle: string; nb: number; href: string | null }[] | null = null;
    if (date && JOUR.test(date)) {
      const fin = new Date(`${date}T23:59:59.999Z`);
      const debut = actuelle?.dateVerrouillage ? new Date(actuelle.dateVerrouillage.getTime() + 86_400_000) : null;
      const periode = { lte: fin, ...(debut && debut < fin ? { gte: debut } : {}) };
      const [sansCategorie, sansPiece, factures, caisses] = await Promise.all([
        prisma.cashJournal.count({
          where: {
            type: "DEPENSE", date_operation: periode, categorie: null, transfertId: null, ecritureAnnuleeId: null, annulation: { is: null },
            NOT: { budgetDepense: { is: { ligne: { categorie: { not: null } } } } },
          },
        }),
        prisma.budgetDepense.count({ where: { annuleeAt: null, sansJustificatif: true, dateDepense: periode } }),
        prisma.factureFournisseur.count({ where: { status: "EN_ATTENTE", date: periode } }),
        prisma.cashRegister.findMany({ where: { view: true, journals: { some: {} } }, select: { name: true, arretes: { where: { createdAt: { gte: new Date(`${date}T00:00:00.000Z`) } }, take: 1, select: { id: true } } } }),
      ]);
      const nonArretees = caisses.filter((c) => c.arretes.length === 0);
      controles = [
        { libelle: `Caisses sans arrêté depuis cette date${nonArretees.length ? ` : ${nonArretees.map((c) => c.name).join(", ")}` : ""}`, nb: nonArretees.length, href: null },
        { libelle: "Dépenses sans catégorie", nb: sansCategorie, href: "/dashboard/rapports/depenses-categorie" },
        { libelle: "Dépenses de budget sans justificatif", nb: sansPiece, href: "/budget/demandes" },
        { libelle: "Factures prestataires encore à payer", nb: factures, href: "/fournisseur/factures" },
      ];
    }
    return NextResponse.json({ dateCloture: actuelle?.dateVerrouillage ?? null, historique, controles });
  } catch (error) {
    console.error("Erreur lors de la lecture de la clôture :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

/** POST /api/cloture { date, motif } — clôture jusqu'à `date` comprise. Reculer la date ou tout rouvrir demande un motif. */
export async function POST(request: NextRequest) {
  const droits = await requirePermission("finance.cloturer");
  if (droits instanceof NextResponse) return droits;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Date de clôture invalide." }, { status: 400 });
  const { date, motif } = parsed.data;
  const nouvelle = date ? new Date(`${date}T00:00:00.000Z`) : null;
  if (nouvelle && Number.isNaN(nouvelle.getTime())) return NextResponse.json({ error: "Date de clôture invalide." }, { status: 400 });
  if (date && date >= jourBenin(new Date())) return NextResponse.json({ error: "On ne clôture qu'une période terminée : choisissez une date avant aujourd'hui." }, { status: 400 });
  try {
    const avant = (await clotureEnCours(prisma))?.dateVerrouillage ?? null;
    const rouvre = !!avant && (!nouvelle || nouvelle < avant);
    if (rouvre && !motif) return NextResponse.json({ error: "Rouvrir une période clôturée demande un motif." }, { status: 400 });
    if (!avant && !nouvelle) return NextResponse.json({ error: "Aucune période n'est clôturée." }, { status: 400 });
    const auteur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
    const cree = await prisma.verrouillagePeriode.create({
      data: { dateVerrouillage: nouvelle, motif: motif || null, auteurEmail: droits.email, auteurNom: auteur?.nom ?? null },
    });
    return NextResponse.json(cree, { status: 201 });
  } catch (error) {
    console.error("Erreur lors de la clôture :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
