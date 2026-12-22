import { StatusFacture } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits, peut } from "@/lib/authz";
import { filtrePorteeClients } from "@/lib/clientPortee";
import { etapesPermises } from "@/lib/crmEtapes";
import { momentActivite } from "@/lib/crmActivites";
import { reglagesCrm, VENTE } from "@/lib/crmEtapesServeur";
import { DROIT_MONTANTS_STATS } from "@/lib/permissions";

/**
 * GET /api/crm/pipeline — clients et prospects de la portée de l'utilisateur, pour la vue en colonnes
 * par étape : commercial, devis en cours (nombre et montant), prochaine action (et si elle est en
 * retard), dernière activité, étapes où la carte peut être déplacée.
 */
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  try {
    const portee = filtrePorteeClients(droits);
    const clients = await prisma.client.findMany({
      where: portee ?? {},
      orderBy: { statutDepuis: "desc" },
      take: 2000,
      select: {
        id: true,
        nom: true,
        type: true,
        statut: true,
        statutDepuis: true,
        secteur: true,
        ville: true,
        origine: true,
        potentiel: true,
        telephone: true,
        responsableId: true,
        responsable: { select: { id: true, nom: true, prenom: true } },
        etiquettes: { select: { id: true, nom: true, couleur: true }, orderBy: { nom: "asc" } },
        activites: {
          where: { statut: "PLANIFIEE" },
          orderBy: { dateDebut: "asc" },
          take: 1,
          select: { id: true, type: true, objet: true, dateDebut: true, assigne: { select: { nom: true } } },
        },
      },
    });
    const ids = clients.map((c) => c.id);
    const [ventes, devis, reglages] = await Promise.all([
      prisma.invoice.groupBy({ by: ["clientId"], where: { AND: [{ clientId: { in: ids } }, VENTE] }, _count: { _all: true } }),
      prisma.invoice.groupBy({
        by: ["clientId"],
        where: { clientId: { in: ids }, statut: StatusFacture.Envoyer },
        _count: { _all: true },
        _sum: { totalTTC: true },
      }),
      reglagesCrm(prisma),
    ]);
    const nbVentes = new Map(ventes.map((v) => [v.clientId, v._count._all]));
    const devisParClient = new Map(devis.map((d) => [d.clientId, { nb: d._count._all, montant: Number(d._sum.totalTTC ?? 0) }]));
    const peutChanger = peut(droits, "client.changerEtape");
    const peutReculer = peut(droits, "client.reculerEtape");
    const maintenant = new Date();
    // Sans « Voir les montants des statistiques » : nombres de devis seulement (ni montants, ni potentiels).
    const voitMontants = peut(droits, DROIT_MONTANTS_STATS);

    return NextResponse.json({
      peutChangerEtape: peutChanger,
      montantsMasques: !voitMontants,
      probabilites: reglages.probabilites,
      clients: clients.map(({ activites, potentiel, ...c }) => {
        const enCours = devisParClient.get(c.id) ?? { nb: 0, montant: 0 };
        const faits = { nbVentes: nbVentes.get(c.id) ?? 0, devisEnCours: enCours.nb > 0 };
        const prochaine = activites[0] ?? null;
        return {
          ...c,
          potentiel: potentiel === null || !voitMontants ? null : Number(potentiel),
          devisEnCours: voitMontants ? enCours : { ...enCours, montant: 0 },
          nbVentes: faits.nbVentes,
          prochaineAction: prochaine ? { ...prochaine, moment: momentActivite(prochaine.dateDebut, maintenant) } : null,
          etapesPermises: peutChanger ? etapesPermises(c.statut, { faits, seuilFidelisation: reglages.seuilFidelisation, peutReculer }) : [],
        };
      }),
    });
  } catch (error) {
    console.error("Erreur lors de la lecture du pipeline :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
