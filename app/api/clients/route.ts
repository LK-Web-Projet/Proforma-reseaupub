import { getDroits, peut, refusDroit, requireAnyPage } from "@/lib/authz";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { StatusFacture } from '@prisma/client';
import { lireEcheancierHabituel, messageErreurFiche, schemaFicheClient } from '@/lib/ficheClient';
import { enregistrerFicheClient, messageRefusFiche } from '@/lib/ficheClientServeur';

// GET /api/clients
export async function GET() {
  const refusAcces = await requireAnyPage(["client", "proforma"]);
  if (refusAcces) return refusAcces;
  try {
    const clients = await prisma.client.findMany({
      include: {
        _count: {
          select: {
            factures: true,
          }
        },
        factures: {
          select: {
            statut: true,
          }
        },
        contacts: { where: { principal: true }, select: { nom: true, fonction: true, telephone: true } },
      },
      orderBy: {
        nom: 'asc'
      }
    });

    // Transformer les données pour avoir des compteurs par statut
    const clientsWithStats = clients.map(client => {
      const stats = {
        total: client._count.factures,
        validees: client.factures.filter(f => f.statut === StatusFacture.Valider).length,
        payees: client.factures.filter(f => f.statut === StatusFacture.Payer).length,
        soldees: client.factures.filter(f => f.statut === StatusFacture.Solde).length,
      };
      
      return {
        id: client.id,
        nom: client.nom,
        email: client.email,
        telephone: client.telephone,
        adresse: client.adresse,
        type: client.type,
        ifu: client.ifu,
        ville: client.ville,
        secteur: client.secteur,
        contactPrincipal: client.contacts[0] ?? null,
        // Délai de paiement habituel : repris dans l'échéancier d'une nouvelle proforma de ce client.
        echeancierHabituel: lireEcheancierHabituel(client.echeancierHabituel),
        stats
      };
    });

    return NextResponse.json(clientsWithStats);
  } catch (error) {
    console.error("Erreur lors de la récupération des clients :", error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}

// POST /api/clients
export async function POST(request: Request) {
  // Créer un client : depuis la page Clients, ou depuis le formulaire de proforma.
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!["client.creer", "proforma.creer", "proforma.modifier"].some((k) => peut(droits, k))) {
    return refusDroit("client.creer");
  }
  try {
    // Seuls les champs de la fiche sont acceptés, contrôlés (nom obligatoire, le reste facultatif).
    const lu = schemaFicheClient.safeParse(await request.json().catch(() => null));
    if (!lu.success) return NextResponse.json({ error: messageErreurFiche(lu.error) }, { status: 400 });
    const nouveauClient = await prisma.$transaction((tx) => enregistrerFicheClient(tx, null, lu.data));
    return NextResponse.json(nouveauClient, { status: 201 });
  } catch (error) {
    const refus = messageRefusFiche(error);
    if (refus) return NextResponse.json({ error: refus }, { status: 409 });
    console.error("Erreur lors de la création du client :", error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}
