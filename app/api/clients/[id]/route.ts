import { getDroits, peut, refusDroit, requirePermission } from "@/lib/authz";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { messageErreurFiche, schemaModifFicheClient } from '@/lib/ficheClient';
import { enregistrerFicheClient, messageRefusFiche } from '@/lib/ficheClientServeur';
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
    // Parcours d'un contact : d'où il vient (ancienne fiche chez un autre client) et où il est parti.
    const parcours = {
      precedent: { select: { id: true, client: { select: { id: true, nom: true } } } },
      suivant: { select: { id: true, client: { select: { id: true, nom: true } } } },
      _count: { select: { activites: true } },
    } as const;
    const client = await prisma.client.findUnique({
      where: { id },
      include: {
        contacts: { where: { actif: true }, orderBy: { ordre: "asc" }, include: parcours },
        responsable: { select: { id: true, nom: true, prenom: true, email: true, actif: true } },
        createdBy: { select: { nom: true } },
        etiquettes: { select: { id: true, nom: true, couleur: true }, orderBy: { nom: "asc" } },
        etapesHistorique: { orderBy: { createdAt: "desc" }, take: 100 },
        ficheHistorique: { orderBy: { createdAt: "desc" }, take: 200 },
      },
    });
    if (!client) {
      // Fiche fusionnée dans une autre (doublon) : on indique laquelle, l'écran y renvoie.
      const fusion = await prisma.clientFusion.findUnique({ where: { ancienId: id }, select: { clientId: true, ancienNom: true } });
      if (fusion) {
        return NextResponse.json({ error: `« ${fusion.ancienNom} » a été fusionnée dans une autre fiche.`, fusionneeDans: fusion.clientId }, { status: 404 });
      }
      return NextResponse.json({ error: "Client non trouvé" }, { status: 404 });
    }
    const horsPortee = await refusClientHorsPortee(droits, id);
    if (horsPortee) return horsPortee;

    const [faits, reglages, anciensContacts, nbProformas, nbActivites] = await Promise.all([
      faitsClient(prisma, id),
      reglagesCrm(prisma),
      prisma.contactClient.findMany({ where: { clientId: id, actif: false }, orderBy: { quitteLe: "desc" }, include: parcours }),
      prisma.invoice.count({ where: { clientId: id } }),
      prisma.activiteCommerciale.count({ where: { clientId: id } }),
    ]);
    const opts = { faits, seuilFidelisation: reglages.seuilFidelisation, peutReculer: peut(droits, "client.reculerEtape") };
    return NextResponse.json({
      ...client,
      anciensContacts,
      crm: {
        nbProformas,
        nbActivites,
        peutSupprimer: peut(droits, "client.supprimer") && nbProformas === 0,
        peutSupprimerContact: peut(droits, "client.supprimerContact"),
        peutGererEtiquettes: peut(droits, "client.etiquettes"),
        peutFusionner: peut(droits, "client.fusionner"),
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
      enregistrerFicheClient(tx, id, lu.data, {
        userId: droitsAcces.userId,
        email: auteur?.email ?? droitsAcces.email,
        nom: auteur?.nom ?? null,
        peutSupprimerContact: peut(droitsAcces, "client.supprimerContact"),
      })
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
    // Sans proforma, le droit « Supprimer un client » suffit : ses activités, contacts et historiques
    // partent avec lui (l'écran le dit et demande de retaper le nom). Pour garder la trace d'un prospect
    // abandonné, le marquer « Perdu » plutôt.
    await prisma.client.delete({ where: { id: id } });
    return new NextResponse(null, { status: 204 }); // No Content
  } catch (error) {
    console.error("Erreur lors de la suppression du client :", error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}
