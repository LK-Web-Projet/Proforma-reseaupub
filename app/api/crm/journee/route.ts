import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, peut } from "@/lib/authz";
import { filtrePorteeClients } from "@/lib/clientPortee";
import { filtrePorteeProformas } from "@/lib/proformaPortee";
import { bornesJourBenin, ETAPES_A_SUIVRE, momentActivite } from "@/lib/crmActivites";
import { SELECT_ACTIVITE } from "@/lib/crmActivitesServeur";
import { reglagesCrm } from "@/lib/crmEtapesServeur";
import { devisSansReponse, filtreMesClients, filtreMesProformas } from "@/lib/crmSuiviServeur";

const JOURS_A_VENIR = 7;

/**
 * GET /api/crm/journee?pour=moi|tous|<userId> — « Ma journée » : activités en retard, du jour et des
 * 7 prochains jours ; devis envoyés sans réponse ; prospects et clients en cours sans prochaine action ;
 * quelques chiffres. « tous » et le choix d'un collègue demandent le droit de voir tous les clients.
 */
export async function GET(request: Request) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  const pour = new URL(request.url).searchParams.get("pour") || "moi";
  const voitTout = peut(droits, "client.voirTout");
  if (pour !== "moi" && pour !== droits.userId && !voitTout) {
    return NextResponse.json({ error: "Vous ne pouvez afficher que votre propre journée." }, { status: 403 });
  }

  try {
    // Personne suivie (null = toute l'équipe, dans la portée de l'utilisateur).
    let compte: { userId: string; email: string | null } | null = null;
    if (pour === "moi" || pour === droits.userId) compte = { userId: droits.userId, email: droits.email };
    else if (pour !== "tous") {
      const u = await prisma.user.findUnique({ where: { id: pour }, select: { id: true, email: true } });
      if (!u) return NextResponse.json({ error: "Personne introuvable." }, { status: 404 });
      compte = { userId: u.id, email: u.email };
    }

    const maintenant = new Date();
    const { debut, fin } = bornesJourBenin(maintenant);
    const horizon = new Date(fin.getTime() + JOURS_A_VENIR * 86_400_000);
    const porteeClients = filtrePorteeClients(droits);
    const dansPortee = (w: Prisma.ActiviteCommercialeWhereInput): Prisma.ActiviteCommercialeWhereInput =>
      porteeClients ? { AND: [w, { client: porteeClients }] } : w;
    const filtreAssigne = compte ? { assigneId: compte.userId } : {};

    const [activites, faitesAujourdhui, reglages] = await Promise.all([
      prisma.activiteCommerciale.findMany({
        where: dansPortee({ statut: "PLANIFIEE", dateDebut: { lt: horizon }, ...filtreAssigne }),
        orderBy: { dateDebut: "asc" },
        take: 500,
        select: SELECT_ACTIVITE,
      }),
      prisma.activiteCommerciale.count({
        where: dansPortee({ statut: "FAITE", faiteLe: { gte: debut, lt: fin }, type: { not: "NOTE" }, ...filtreAssigne }),
      }),
      reglagesCrm(prisma),
    ]);

    const filtreProformas = compte ? filtreMesProformas(compte) : filtrePorteeProformas(droits);
    const devisBruts = await devisSansReponse(prisma, { filtre: filtreProformas, delaiJours: reglages.delaiRelanceDevis, maintenant });
    // Étape de relance déjà atteinte par proforma (relances automatiques en plusieurs temps ; ancienne relance sans numéro = 1).
    const relancesFaites = devisBruts.length
      ? await prisma.activiteCommerciale.findMany({
          where: { automatique: true, invoiceId: { in: devisBruts.map((d) => d.id) }, statut: { not: "ANNULEE" } },
          select: { invoiceId: true, etapeRelance: true },
        })
      : [];
    const etapeAtteinte = new Map<string, number>();
    for (const r of relancesFaites) {
      if (r.invoiceId) etapeAtteinte.set(r.invoiceId, Math.max(etapeAtteinte.get(r.invoiceId) ?? 0, r.etapeRelance ?? 1));
    }
    const totalEtapes = reglages.sequence.length;
    const devis = devisBruts.map((d) => ({ ...d, relance: etapeAtteinte.has(d.id) ? { etape: etapeAtteinte.get(d.id)!, total: totalEtapes } : null }));

    const filtreClients: Prisma.ClientWhereInput[] = [
      { statut: { in: [...ETAPES_A_SUIVRE] } },
      { activites: { none: { statut: "PLANIFIEE" } } },
      ...(compte ? [filtreMesClients(compte)] : []),
      ...(porteeClients ? [porteeClients] : []),
    ];
    const [clientsSansAction, nbSansAction] = await Promise.all([
      prisma.client.findMany({
        where: { AND: filtreClients },
        orderBy: { statutDepuis: "asc" },
        take: 50,
        select: {
          id: true,
          nom: true,
          statut: true,
          statutDepuis: true,
          telephone: true,
          responsable: { select: { nom: true, prenom: true } },
          activites: { where: { statut: "FAITE" }, orderBy: { dateDebut: "desc" }, take: 1, select: { type: true, dateDebut: true, objet: true } },
        },
      }),
      prisma.client.count({ where: { AND: filtreClients } }),
    ]);

    const avecMoment = activites.map((a) => ({ ...a, moment: momentActivite(a.dateDebut, maintenant) }));
    return NextResponse.json({
      pour: compte ? compte.userId : "tous",
      activites: avecMoment,
      devis,
      clientsSansAction: clientsSansAction.map(({ activites: dernieres, ...c }) => ({ ...c, derniereActivite: dernieres[0] ?? null })),
      chiffres: {
        enRetard: avecMoment.filter((a) => a.moment === "EN_RETARD").length,
        aujourdhui: avecMoment.filter((a) => a.moment === "AUJOURDHUI").length,
        faitesAujourdhui,
        devisSansReponse: devis.length,
        sansProchaineAction: nbSansAction,
      },
      delaiRelanceDevis: reglages.delaiRelanceDevis,
      // Dernière relance prévue (jours) : au-delà, le devis est vraiment en retard.
      delaiDerniereRelance: reglages.sequence[reglages.sequence.length - 1].jours,
    });
  } catch (error) {
    console.error("Erreur lors de la lecture de la journée :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
