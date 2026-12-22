import { Prisma, StatusFacture } from "@prisma/client";
import { filtreCommercialDuCompte } from "@/lib/commercialDuCompte";

/**
 * Suivi commercial côté serveur, partagé par « Ma journée », le pipeline et les tâches du matin :
 * « mes » proformas et « mes » clients, devis envoyés sans réponse. La base est passée en paramètre.
 */

type Db = Prisma.TransactionClient;
const JOUR = 86_400_000;

export interface Compte {
  userId: string;
  email: string | null;
}

/** Proformas d'une personne : créées par elle, ou dont elle est l'un des commerciaux. */
export const filtreMesProformas = (c: Compte): Prisma.InvoiceWhereInput => ({
  OR: [{ createdById: c.userId }, { gestionnaires: { some: { gestionnaire: filtreCommercialDuCompte(c) } } }],
});

/** Clients d'une personne : dont elle est le commercial attitré, ou créés par elle et sans commercial. */
export const filtreMesClients = (c: Compte): Prisma.ClientWhereInput => ({
  OR: [{ responsable: filtreCommercialDuCompte(c) }, { responsableId: null, createdById: c.userId }],
});

/**
 * Date d'envoi de chaque proforma « Envoyée » : dernier passage au statut Envoyée ou dernier envoi par
 * e-mail (historique) ; à défaut, sa date de création.
 */
export async function datesEnvoi(db: Db, proformas: { id: string; dateCreation: Date }[]): Promise<Map<string, Date>> {
  const lignes = proformas.length
    ? await db.invoiceHistorique.findMany({
        where: { invoiceId: { in: proformas.map((p) => p.id) }, action: { in: ["STATUT", "EMAIL_ENVOYE"] } },
        orderBy: { createdAt: "desc" },
        select: { invoiceId: true, createdAt: true },
      })
    : [];
  const dates = new Map<string, Date>();
  for (const l of lignes) if (!dates.has(l.invoiceId)) dates.set(l.invoiceId, l.createdAt);
  for (const p of proformas) if (!dates.has(p.id)) dates.set(p.id, p.dateCreation);
  return dates;
}

export const SELECT_DEVIS = {
  id: true,
  numero: true,
  objet: true,
  totalTTC: true,
  devise: true,
  dateCreation: true,
  createdById: true,
  client: { select: { id: true, nom: true, responsable: { select: { userId: true } } } },
  gestionnaires: { select: { gestionnaire: { select: { userId: true, actif: true, nom: true, prenom: true } } } },
  activites: { where: { statut: "PLANIFIEE" }, select: { id: true, dateDebut: true }, orderBy: { dateDebut: "asc" } },
} satisfies Prisma.InvoiceSelect;

export interface DevisSansReponse {
  id: string;
  numero: string;
  objet: string;
  totalTTC: number;
  devise: string;
  client: { id: string; nom: string };
  envoyeLe: Date;
  joursSansReponse: number;
  /** Une activité est déjà prévue sur cette proforma (relance, appel…). */
  actionPrevue: { id: string; dateDebut: Date } | null;
  /** Qui doit relancer : le commercial de la proforma, sinon celui du client, sinon son auteur. */
  relanceurId: string | null;
}

/** Proformas « Envoyée » sans réponse depuis au moins `delaiJours` jours (les plus anciennes d'abord). */
export async function devisSansReponse(
  db: Db,
  opts: { filtre?: Prisma.InvoiceWhereInput | null; delaiJours: number; maintenant?: Date }
): Promise<DevisSansReponse[]> {
  const maintenant = opts.maintenant ?? new Date();
  const proformas = await db.invoice.findMany({
    where: { AND: [{ statut: StatusFacture.Envoyer }, ...(opts.filtre ? [opts.filtre] : [])] },
    select: SELECT_DEVIS,
  });
  const dates = await datesEnvoi(db, proformas);
  return proformas
    .map((p) => {
      const envoyeLe = dates.get(p.id) ?? p.dateCreation;
      const commercial = p.gestionnaires.map((g) => g.gestionnaire).find((g) => g.actif && g.userId);
      return {
        id: p.id,
        numero: p.numero,
        objet: p.objet,
        totalTTC: Number(p.totalTTC),
        devise: p.devise,
        client: { id: p.client.id, nom: p.client.nom },
        envoyeLe,
        joursSansReponse: Math.floor((maintenant.getTime() - envoyeLe.getTime()) / JOUR),
        actionPrevue: p.activites[0] ?? null,
        relanceurId: commercial?.userId ?? p.client.responsable?.userId ?? p.createdById ?? null,
      };
    })
    .filter((d) => d.joursSansReponse >= Math.max(1, opts.delaiJours))
    .sort((a, b) => b.joursSansReponse - a.joursSansReponse);
}
