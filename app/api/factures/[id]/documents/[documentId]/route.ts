import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { ENCAISSEMENT_ACTIF } from "@/lib/annulationEcriture";
import { reponseMigrationManquante, requirePermission } from "@/lib/authz";
import { refusHorsPortee } from "@/lib/proformaPortee";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { chargerProforma, descriptionDocument, validerChampsDocument } from "@/lib/documentProformaServeur";
import { journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { factureDejaJointe } from "@/lib/factureNormaliseeServeur";
import { proformaSoldee, type TypeDocumentProformaValue } from "@/lib/proformaPieces";

type Params = { params: Promise<{ id: string; documentId: string }> };

async function charger(invoiceId: string, documentId: string) {
  const doc = await prisma.documentProforma.findUnique({ where: { id: documentId } });
  return doc && doc.invoiceId === invoiceId ? doc : null;
}

/**
 * PATCH /api/factures/[id]/documents/[documentId] — compléter ou corriger une pièce (JSON) : précision
 * et, pour une facture normalisée, numéro, montant, dates d'émission et d'envoi, délai de relance.
 * Nouvelle date d'envoi ou nouveau délai : la relance sera recalculée (et renotifiée s'il y a lieu).
 */
export async function PATCH(request: Request, { params }: Params) {
  const droits = await requirePermission("proforma.pieces");
  if (droits instanceof NextResponse) return droits;
  const { id, documentId } = await params;
  const horsPortee = await refusHorsPortee(droits, id);
  if (horsPortee) return horsPortee;

  try {
    const doc = await charger(id, documentId);
    if (!doc) return NextResponse.json({ error: "Pièce introuvable." }, { status: 404 });
    const proforma = await chargerProforma(id);
    if (!proforma) return NextResponse.json({ error: "Proforma introuvable." }, { status: 404 });
    const soldee = proformaSoldee(proforma);
    const config = await getEntrepriseConfig();
    const saisie = (await request.json()) as Record<string, unknown>;
    // Facture lue automatiquement : numéro, montant et date d'émission viennent du document, ils ne se modifient pas.
    const brut = doc.lueAutomatiquement
      ? { ...saisie, numeroFacture: doc.numeroFacture, montant: doc.montant === null ? null : String(doc.montant), dateEmission: doc.dateEmission ? doc.dateEmission.toISOString().slice(0, 10) : null }
      : saisie;
    // Numéro corrigé à la main : pas de doublon avec une autre facture déjà jointe.
    if (!doc.lueAutomatiquement && doc.type === "FACTURE_NORMALISEE" && typeof saisie.numeroFacture === "string" && saisie.numeroFacture.trim()) {
      const deja = await factureDejaJointe(saisie.numeroFacture, documentId);
      if (deja) return NextResponse.json({ error: `Cette facture (${saisie.numeroFacture.trim()}) est déjà jointe à la proforma ${deja.numero}.` }, { status: 400 });
    }
    const valides = validerChampsDocument(doc.type as TypeDocumentProformaValue, brut, config.delaiRelanceFactureClient, { soldee });
    if ("erreur" in valides) return NextResponse.json({ error: valides.erreur }, { status: 400 });
    // Proforma soldée : plus de relance, la date d'envoi et le délai déjà enregistrés restent tels quels.
    const champs = soldee ? { ...valides, dateEnvoiClient: doc.dateEnvoiClient, delaiRelanceJours: doc.delaiRelanceJours } : valides;
    const auteur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
    const relanceChange =
      (champs.dateEnvoiClient?.getTime() ?? null) !== (doc.dateEnvoiClient?.getTime() ?? null) || champs.delaiRelanceJours !== doc.delaiRelanceJours;

    const misAJour = await prisma.$transaction(async (tx) => {
      const d = await tx.documentProforma.update({
        where: { id: documentId },
        data: { ...champs, ...(relanceChange ? { relanceNotifieeAt: null } : {}) },
      });
      await journaliserProforma(
        tx,
        id,
        "PIECE_MODIFIEE",
        `${descriptionDocument(d.type, d)} (modifiée)`,
        { email: droits.email, nom: auteur?.nom },
        { documentId, avant: { dateEmission: doc.dateEmission, dateEnvoiClient: doc.dateEnvoiClient, delaiRelanceJours: doc.delaiRelanceJours } }
      );
      return d;
    });
    return NextResponse.json({ ...misAJour, montant: misAJour.montant === null ? null : Number(misAJour.montant) });
  } catch (error) {
    const migration = reponseMigrationManquante(error);
    if (migration) return migration;
    console.error("Erreur lors de la modification d'une pièce de la proforma :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

/**
 * DELETE /api/factures/[id]/documents/[documentId] — retirer une pièce. Le fichier reste sur le
 * disque (trace) et le retrait est noté dans l'historique de la proforma.
 */
export async function DELETE(_request: Request, { params }: Params) {
  const droits = await requirePermission("proforma.pieces");
  if (droits instanceof NextResponse) return droits;
  const { id, documentId } = await params;
  const horsPortee = await refusHorsPortee(droits, id);
  if (horsPortee) return horsPortee;

  try {
    const doc = await charger(id, documentId);
    if (!doc) return NextResponse.json({ error: "Pièce introuvable." }, { status: 404 });
    // Une facture normalisée liée à un encaissement en est la pièce : elle ne se retire pas.
    const nbEncaissements = await prisma.paiement.count({ where: { factureDocumentId: documentId, ...ENCAISSEMENT_ACTIF } });
    if (nbEncaissements > 0) {
      return NextResponse.json(
        { error: `Cette facture est liée à ${nbEncaissements} encaissement(s) : elle ne peut pas être retirée. Modifiez-la si besoin.` },
        { status: 400 }
      );
    }
    const auteur = await prisma.user.findUnique({ where: { id: droits.userId }, select: { nom: true } });
    await prisma.$transaction(async (tx) => {
      await tx.documentProforma.delete({ where: { id: documentId } });
      await journaliserProforma(tx, id, "PIECE_RETIREE", `${descriptionDocument(doc.type, doc)} retirée`, { email: droits.email, nom: auteur?.nom }, { documentId, type: doc.type, url: doc.url });
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const migration = reponseMigrationManquante(error);
    if (migration) return migration;
    console.error("Erreur lors du retrait d'une pièce de la proforma :", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
