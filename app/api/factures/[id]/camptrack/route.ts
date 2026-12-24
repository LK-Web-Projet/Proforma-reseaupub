import { NextRequest, NextResponse } from "next/server";
import { getDroits } from "@/lib/authz";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { listerCampagnesCamptrack } from "@/lib/camptrackClient";
import { lignesCampagneSchema } from "@/lib/campagnesCamptrack";
import {
  enregistrerFichesEnvoi,
  envoyerFiches,
  messageBilan,
  STATUTS_ENVOI_CAMPTRACK,
  verifierLignesCampagne,
} from "@/lib/campagnesCamptrackServeur";
import { accesCamptrack } from "./acces";

/**
 * GET /api/factures/:id/camptrack — ce qu'il faut pour la fenêtre « Créer dans CampTrack » et l'encadré
 * de la fiche : lignes de la proforma et service de chaque produit, services (avec leur réglage de
 * prestataires), fiches d'envoi. `?avec_campagnes=1` : ajoute les campagnes vues dans CampTrack (y
 * compris « à planifier ») ; CampTrack injoignable → `campagnes: { ok: false, erreur }`.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const acces = await accesCamptrack(droits, id, false);
  if (acces instanceof NextResponse) return acces;

  const proforma = await prisma.invoice.findUnique({
    where: { id },
    select: {
      id: true,
      statut: true,
      nomCampagne: true,
      clientId: true,
      produits: { select: { productId: true, designation: true, quantite: true, duree: true, uniteDuree: true, produit: { select: { serviceCampagneId: true } } } },
      servicesCampagne: { select: { serviceId: true } },
      envoisCamptrack: { orderBy: { createdAt: "asc" }, include: { service: { select: { nom: true } } } },
    },
  });
  if (!proforma) return NextResponse.json({ error: "Proforma introuvable." }, { status: 404 });

  const idsUtiles = new Set([
    ...proforma.servicesCampagne.map((s) => s.serviceId),
    ...proforma.envoisCamptrack.map((f) => f.serviceId),
    ...proforma.produits.map((p) => p.produit.serviceCampagneId).filter((s): s is string => !!s),
  ]);
  const services = await prisma.serviceCampagne.findMany({
    where: { OR: [{ actif: true }, { id: { in: [...idsUtiles] } }] },
    select: { id: true, nom: true, actif: true, prestatairesParUnite: true },
    orderBy: { nom: "asc" },
  });

  const avecCampagnes = new URL(request.url).searchParams.get("avec_campagnes") === "1";
  const campagnes = avecCampagnes ? await listerCampagnesCamptrack({ idProforma: id }) : null;

  return NextResponse.json({
    statut: proforma.statut,
    nomCampagne: proforma.nomCampagne,
    envoiPossible: (STATUTS_ENVOI_CAMPTRACK as readonly string[]).includes(proforma.statut),
    lignes: proforma.produits.map((p) => ({ productId: p.productId, designation: p.designation, quantite: p.quantite, duree: Number(p.duree), uniteDuree: p.uniteDuree })),
    serviceDuProduit: Object.fromEntries(proforma.produits.map((p) => [p.productId, p.produit.serviceCampagneId])),
    services,
    servicesProforma: proforma.servicesCampagne.map((s) => s.serviceId),
    fiches: proforma.envoisCamptrack.map((f) => ({
      id: f.id,
      serviceId: f.serviceId,
      serviceNom: f.service.nom,
      nomCampagne: f.nomCampagne,
      quantite: f.quantite,
      nbPrestataires: f.nbPrestataires,
      typeCampagne: f.typeCampagne,
      dureeValeur: f.dureeValeur,
      dureeUnite: f.dureeUnite,
      dateDebut: f.dateDebut,
      dateFin: f.dateFin,
      etat: f.etat,
      resultat: f.resultat,
      campagneId: f.campagneId,
      campagneNumero: f.campagneNumero,
      erreur: f.erreur,
      tentatives: f.tentatives,
      dernierEssaiLe: f.dernierEssaiLe,
    })),
    ...(campagnes ? { campagnes: campagnes.ok ? { ok: true, liste: campagnes.data } : { ok: false, erreur: campagnes.erreur } } : {}),
  });
}

const creationSchema = z.object({ lignes: lignesCampagneSchema.min(1, "Ajoutez au moins une campagne.") });

/**
 * POST /api/factures/:id/camptrack — « Créer dans CampTrack » pour une proforma déjà validée : enregistre
 * les fiches (même service et même durée qu'une fiche existante : elle est mise à jour) puis les envoie.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const acces = await accesCamptrack(droits, id, true);
  if (acces instanceof NextResponse) return acces;

  const saisie = creationSchema.safeParse(await request.json().catch(() => null));
  if (!saisie.success) return NextResponse.json({ error: saisie.error.issues.map((i) => i.message).join(" ") }, { status: 400 });

  const proforma = await prisma.invoice.findUnique({ where: { id }, select: { statut: true, nomCampagne: true, clientId: true } });
  if (!proforma) return NextResponse.json({ error: "Proforma introuvable." }, { status: 404 });
  if (!(STATUTS_ENVOI_CAMPTRACK as readonly string[]).includes(proforma.statut)) {
    return NextResponse.json({ error: "Seule une proforma validée (ou payée) crée ses campagnes dans CampTrack." }, { status: 400 });
  }
  if (!proforma.nomCampagne) return NextResponse.json({ error: "Donnez d’abord le nom de la campagne à cette proforma." }, { status: 400 });

  const verif = await verifierLignesCampagne(prisma, id, saisie.data.lignes);
  if ("refus" in verif) return NextResponse.json({ error: verif.refus }, { status: 400 });

  try {
    const ids = await prisma.$transaction(
      (tx) => enregistrerFichesEnvoi(tx, id, proforma.nomCampagne!, saisie.data.lignes, verif.services, acces.auteur),
      { timeout: 30000 }
    );
    const bilan = await envoyerFiches(ids);
    return NextResponse.json({ ...bilan, message: messageBilan(bilan) });
  } catch (error) {
    console.error("Création des campagnes CampTrack :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
