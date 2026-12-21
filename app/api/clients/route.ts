import { getDroits, peut, refusDroit, safeCreatedById } from "@/lib/authz";
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { StatusFacture } from '@prisma/client';
import { lireEcheancierHabituel, messageErreurFiche, schemaFicheClient } from '@/lib/ficheClient';
import { enregistrerFicheClient, messageRefusFiche } from '@/lib/ficheClientServeur';
import { filtrePorteeClients } from '@/lib/clientPortee';
import { gestionnaireDuCompte } from '@/lib/crmEtapesServeur';
import { auteurDepuisUtilisateur } from '@/lib/proformaHistoriqueServeur';

// GET /api/clients
// Liste partagée par la page Clients et le formulaire de proforma. `dansPortee` : le client est dans la
// portée de l'utilisateur (lib/clientPortee.ts) — la page Clients n'affiche que ceux-là.
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client") && !droits.pages.includes("proforma")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  try {
    const filtre = filtrePorteeClients(droits);
    const visibles = filtre ? new Set((await prisma.client.findMany({ where: filtre, select: { id: true } })).map((c) => c.id)) : null;
    const clients = await prisma.client.findMany({
      include: {
        responsable: { select: { id: true, nom: true, prenom: true } },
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
        contacts: { where: { principal: true, actif: true }, select: { nom: true, fonction: true, telephone: true } },
        etiquettes: { select: { id: true, nom: true, couleur: true } },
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
        // Suivi commercial.
        statut: client.statut,
        statutDepuis: client.statutDepuis,
        responsable: client.responsable,
        origine: client.origine,
        etiquettes: client.etiquettes,
        dansPortee: visibles ? visibles.has(client.id) : true,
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
    // Entreprise, institution ou particulier : choisi à la création (la fiche et les rapports en dépendent).
    if (!lu.data.type) return NextResponse.json({ error: "Indiquez s'il s'agit d'une entreprise, d'une institution ou d'un particulier." }, { status: 400 });
    // Commercial attitré : par défaut celui qui crée la fiche ; un autre demande le droit de réattribuer.
    if (lu.data.responsableId && !peut(droits, "client.reattribuer")) {
      const moi = await gestionnaireDuCompte(prisma, droits);
      if (lu.data.responsableId !== moi) return refusDroit("client.reattribuer");
    }
    const auteur = await auteurDepuisUtilisateur(prisma, droits.userId);
    const nouveauClient = await prisma.$transaction(async (tx) =>
      enregistrerFicheClient(tx, null, lu.data, {
        userId: await safeCreatedById(tx, droits.userId),
        email: auteur?.email ?? droits.email,
        nom: auteur?.nom ?? null,
      })
    );
    return NextResponse.json(nouveauClient, { status: 201 });
  } catch (error) {
    const refus = messageRefusFiche(error);
    if (refus) return NextResponse.json({ error: refus }, { status: 409 });
    console.error("Erreur lors de la création du client :", error);
    return NextResponse.json({ error: 'Erreur Interne du Serveur' }, { status: 500 });
  }
}
