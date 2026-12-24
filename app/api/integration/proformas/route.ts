import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyIntegrationKey } from "@/lib/integrationAuth";
import { StatusFacture } from "@prisma/client";
import { campagnePourIntegration, SELECT_CAMPAGNE_PROFORMA } from "@/lib/campagneProforma";
import { propositionsCamptrack } from "@/lib/campagnesCamptrack";

// GET /api/integration/proformas?statut=Valider
// Liste les proformas (par défaut : uniquement celles validées) pour l'app campagnes.
export async function GET(request: NextRequest) {
  const authError = verifyIntegrationKey(request);
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const statutParam = searchParams.get("statut");
  const statut = (
    statutParam && Object.values(StatusFacture).includes(statutParam as StatusFacture)
      ? statutParam
      : "Valider"
  ) as StatusFacture;

  try {
    const proformas = await prisma.invoice.findMany({
      where: { statut },
      orderBy: { dateCreation: "desc" },
      include: {
        client: true,
        produits: { include: { produit: { select: { serviceCampagneId: true } } } },
        gestionnaires: { include: { gestionnaire: true } },
        servicesCampagne: SELECT_CAMPAGNE_PROFORMA.servicesCampagne,
        envoisCamptrack: true,
      },
    });
    // Services (avec leur réglage de prestataires) pour les campagnes proposées.
    const services = await prisma.serviceCampagne.findMany({ select: { id: true, nom: true, prestatairesParUnite: true } });

    return NextResponse.json(
      proformas.map((p) => ({
        id: p.id,
        numero: p.numero,
        objet: p.objet,
        // Nom de campagne donné à la validation (nomCampagne, servicesCampagne [{id, nom}], campagne = libellé).
        ...campagnePourIntegration(p),
        statut: p.statut,
        dateCreation: p.dateCreation,
        devise: p.devise,
        totalHT: p.totalHT,
        tva: p.tva,
        totalTTC: p.totalTTC,
        resteAPayer: p.resteAPayer,
        client: {
          id: p.client.id,
          nom: p.client.nom,
          email: p.client.email,
          telephone: p.client.telephone,
          adresse: p.client.adresse,
        },
        gestionnaires: p.gestionnaires.map((g) => ({
          id: g.gestionnaire.id,
          nom: g.gestionnaire.nom,
          prenom: g.gestionnaire.prenom,
          email: g.gestionnaire.email,
        })),
        produits: p.produits.map((prod) => ({
          designation: prod.designation,
          quantite: prod.quantite,
          prixUnitaire: prod.prixUnitaire,
          duree: prod.duree,
          uniteDuree: prod.uniteDuree,
          montantTotal: prod.montantTotal,
          includeduree: prod.includeduree,
        })),
        // Campagnes proposées (une par service et par durée) : CampTrack pré-remplit la création avec.
        campagnesProposees: propositionsCamptrack({
          invoiceId: p.id,
          nomCampagne: p.nomCampagne,
          lignes: p.produits.map((l) => ({ productId: l.productId, quantite: l.quantite, duree: Number(l.duree), uniteDuree: l.uniteDuree })),
          serviceDuProduit: Object.fromEntries(p.produits.map((l) => [l.productId, l.produit.serviceCampagneId])),
          services,
          servicesProforma: p.servicesCampagne.map((s) => s.service.id),
          fiches: p.envoisCamptrack.map((f) => ({
            serviceId: f.serviceId,
            dureeValeur: f.dureeValeur,
            dureeUnite: f.dureeUnite,
            quantite: f.quantite,
            nbPrestataires: f.nbPrestataires,
            typeCampagne: f.typeCampagne,
            dateDebut: f.dateDebut ? f.dateDebut.toISOString() : null,
            dateFin: f.dateFin ? f.dateFin.toISOString() : null,
          })),
        }),
      }))
    );
  } catch (error) {
    console.error("Erreur API intégration - liste proformas:", error);
    return NextResponse.json(
      { error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
