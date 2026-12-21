import { getDroits, peut, refusDroit, requirePermission } from "@/lib/authz";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { messageErreurFiche, schemaModifFicheClient } from '@/lib/ficheClient';
import { enregistrerFicheClient, INCLURE_CONTACTS, messageRefusFiche } from '@/lib/ficheClientServeur';
import { refusClientHorsPortee } from '@/lib/clientPortee';
import { etapesPermises, etapeProuvee } from '@/lib/crmEtapes';
import { faitsClient, gestionnaireDuCompte, reglagesCrm } from '@/lib/crmEtapesServeur';
import { auteurDepuisUtilisateur } from '@/lib/proformaHistoriqueServeur';

// GET /api/clients/[id]
// Fiche, plus le suivi commercial : commercial attitré, historiques des étapes et de la fiche, ce que
// les proformas prouvent et les étapes que l'utilisateur peut choisir à la main.
export async function GET(
  request: Request,
  {params}: { params: Promise<{ id: string }> }
) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  try {
    const { id } = await params;
    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        ...INCLURE_CONTACTS,
        responsable: { select: { id: true, nom: true, prenom: true, email: true, actif: true } },
        createdBy: { select: { nom: true } },
        etapesHistorique: { orderBy: { createdAt: "desc" }, take: 100 },
        ficheHistorique: { orderBy: { createdAt: "desc" }, take: 200 },
      },
    });
    if (!client) {
      return NextResponse.json({ error: "Client non trouvé" }, { status: 404 });
    }
    const horsPortee = await refusClientHorsPortee(droits, id);
    if (horsPortee) return horsPortee;

    const [faits, reglages] = await Promise.all([faitsClient(prisma, id), reglagesCrm(prisma)]);
    const opts = { faits, seuilFidelisation: reglages.seuilFidelisation, peutReculer: peut(droits, "client.reculerEtape") };
    return NextResponse.json({
      ...client,
      crm: {
        faits,
        etapeProuvee: etapeProuvee(faits, reglages.seuilFidelisation),
        seuilFidelisation: reglages.seuilFidelisation,
        etapesPermises: peut(droits, "client.changerEtape") ? etapesPermises(client.statut, opts) : [],
        peutModifier: peut(droits, "client.modifier"),
        peutChangerEtape: peut(droits, "client.changerEtape"),
        peutReculer: opts.peutReculer,
        peutReattribuer: peut(droits, "client.reattribuer"),
      },
    });
  } catch (error) {
    console.error("Erreur lors de la récupération du client :", error);
    return NextResponse.json(
      { error: "Erreur Interne du Serveur" },
      { status: 500 }
    );
  }
}

// PUT /api/clients/[id]
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const droitsAcces = await requirePermission("client.modifier");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  try {
    const { id } = await params;
    // Seuls les champs de la fiche sont acceptés, contrôlés ; ceux qui ne sont pas envoyés ne changent pas.
    const lu = schemaModifFicheClient.safeParse(await request.json().catch(() => null));
    if (!lu.success) return NextResponse.json({ error: messageErreurFiche(lu.error) }, { status: 400 });
    const existe = await prisma.client.findUnique({ where: { id }, select: { id: true, responsableId: true } });
    if (!existe) return NextResponse.json({ error: "Client non trouvé" }, { status: 404 });
    const horsPortee = await refusClientHorsPortee(droitsAcces, id);
    if (horsPortee) return horsPortee;

    // Commercial attitré : le changer demande le droit de réattribuer — sauf prendre pour soi un client
    // qui n'en a pas encore.
    if (lu.data.responsableId !== undefined && lu.data.responsableId !== existe.responsableId && !peut(droitsAcces, "client.reattribuer")) {
      const moi = await gestionnaireDuCompte(prisma, droitsAcces);
      if (existe.responsableId !== null || lu.data.responsableId !== moi) return refusDroit("client.reattribuer");
    }

    const auteur = await auteurDepuisUtilisateur(prisma, droitsAcces.userId);
    const clientMisAJour = await prisma.$transaction((tx) =>
      enregistrerFicheClient(tx, id, lu.data, { userId: droitsAcces.userId, email: auteur?.email ?? droitsAcces.email, nom: auteur?.nom ?? null })
    );
    return NextResponse.json(clientMisAJour);
  } catch (error) {
    const refus = messageRefusFiche(error);
    if (refus) return NextResponse.json({ error: refus }, { status: 409 });
    console.error("Erreur lors de la mise à jour du client :", error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}

// DELETE /api/clients/[id]
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const droitsAcces = await requirePermission("client.supprimer");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  try {
    const { id } = await params;
    const horsPortee = await refusClientHorsPortee(droitsAcces, id);
    if (horsPortee) return horsPortee;
    // Un client qui a déjà des proformas garde son historique : suppression refusée.
    const nbProformas = await prisma.invoice.count({ where: { clientId: id } });
    if (nbProformas > 0) {
      return NextResponse.json(
        { error: `Ce client a ${nbProformas} proforma(s) : il ne peut pas être supprimé.` },
        { status: 409 }
      );
    }
    // Un suivi commercial (appels, rendez-vous…) se garde aussi : marquer le prospect « Perdu » à la place.
    const nbActivites = await prisma.activiteCommerciale.count({ where: { clientId: id } });
    if (nbActivites > 0) {
      return NextResponse.json(
        { error: `Ce prospect a ${nbActivites} activité(s) commerciale(s) : il ne peut pas être supprimé. Marquez-le « Perdu » à la place.` },
        { status: 409 }
      );
    }
    await prisma.client.delete({ where: { id: id } });
    return new NextResponse(null, { status: 204 }); // No Content
  } catch (error) {
    console.error("Erreur lors de la suppression du client :", error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}
