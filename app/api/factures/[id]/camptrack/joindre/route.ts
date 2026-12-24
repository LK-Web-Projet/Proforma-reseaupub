import { NextRequest, NextResponse } from "next/server";
import { getDroits } from "@/lib/authz";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { joindreCampagneCamptrack, listerCampagnesCamptrack } from "@/lib/camptrackClient";
import { journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { STATUTS_ENVOI_CAMPTRACK } from "@/lib/campagnesCamptrackServeur";
import { accesCamptrack } from "../acces";

/**
 * GET /api/factures/:id/camptrack/joindre — campagnes CampTrack qu'on peut joindre à cette proforma :
 * celles de son client (fiche CampTrack déjà reliée), ou `?recherche=` (numéro ou nom, 2 caractères au
 * moins) pour une fiche client pas encore reliée. Les campagnes annulées et celles déjà jointes à cette
 * proforma sont écartées.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const acces = await accesCamptrack(droits, id, true);
  if (acces instanceof NextResponse) return acces;

  const proforma = await prisma.invoice.findUnique({ where: { id }, select: { clientId: true } });
  if (!proforma) return NextResponse.json({ error: "Proforma introuvable." }, { status: 404 });
  const recherche = (new URL(request.url).searchParams.get("recherche") ?? "").trim();
  if (!recherche && !proforma.clientId) return NextResponse.json([]);
  if (recherche && recherche.length < 2) return NextResponse.json([]);

  const r = await listerCampagnesCamptrack(recherche ? { recherche } : { idClientProforma: proforma.clientId! });
  if (!r.ok) return NextResponse.json({ error: r.erreur }, { status: 502 });
  return NextResponse.json(r.data.filter((c) => c.statut !== "ANNULEE" && c.idProforma !== id && !c.a_planifier));
}

const joindreSchema = z.object({ campagneId: z.string().trim().min(1) });

/** POST /api/factures/:id/camptrack/joindre — relie la campagne CampTrack choisie à cette proforma. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const acces = await accesCamptrack(droits, id, true);
  if (acces instanceof NextResponse) return acces;

  const saisie = joindreSchema.safeParse(await request.json().catch(() => null));
  if (!saisie.success) return NextResponse.json({ error: "Choisissez une campagne." }, { status: 400 });

  const proforma = await prisma.invoice.findUnique({
    where: { id },
    select: { statut: true, numero: true, client: { select: { id: true, nom: true, email: true, telephone: true, adresse: true } } },
  });
  if (!proforma) return NextResponse.json({ error: "Proforma introuvable." }, { status: 404 });
  if (!(STATUTS_ENVOI_CAMPTRACK as readonly string[]).includes(proforma.statut)) {
    return NextResponse.json({ error: "Seule une proforma validée (ou payée) se joint à une campagne CampTrack." }, { status: 400 });
  }

  const r = await joindreCampagneCamptrack(saisie.data.campagneId, { id_proforma: id, ...(proforma.client ? { client: proforma.client } : {}) });
  if (!r.ok) return NextResponse.json({ error: r.erreur }, { status: r.temporaire ? 502 : 400 });

  const c = r.data.campagne;
  const precedente = c.id_proforma_precedente && c.id_proforma_precedente !== id
    ? await prisma.invoice.findUnique({ where: { id: c.id_proforma_precedente }, select: { numero: true } })
    : null;
  await journaliserProforma(
    prisma,
    id,
    "CAMPTRACK",
    `Campagne CampTrack jointe : ${c.numero ? `${c.numero} — ` : ""}${c.nom}${precedente ? ` (elle était jointe à ${precedente.numero})` : c.id_proforma_precedente && c.id_proforma_precedente !== id ? " (elle était jointe à une autre proforma)" : ""}`,
    acces.auteur,
    { campagneId: c.id, numero: c.numero ?? null, proformaPrecedente: c.id_proforma_precedente ?? null }
  );
  return NextResponse.json({ campagne: c, proformaPrecedente: precedente?.numero ?? null });
}
