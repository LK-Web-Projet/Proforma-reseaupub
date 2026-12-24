import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { escapeHtml } from "@/lib/email/sendEmail";
import { notifier, texteBrut } from "@/lib/notifications/notifier";
import { numeroAvecVersion } from "@/lib/proformaVersion";
import {
  calculerRemise,
  deciderRemise,
  messagePlafond,
  MOTIF_REMISE_MIN,
  pourcent,
  type AccordRemise,
  type CalculRemise,
  type ReglesRemise,
} from "@/lib/remiseProforma";

type Db = Prisma.TransactionClient | typeof prisma;

/** Remise au-dessus du plafond, sans droit hors limite → 400. */
export class RefusRemise extends Error {}
/** Remise au-dessus du seuil sans motif → 409 : l'écran demande le motif. */
export class MotifRemiseRequis extends Error {
  constructor(readonly taux: number, readonly seuil: number) {
    super(`Remise de ${pourcent(taux)} : au-dessus du seuil de ${pourcent(seuil)}. Indiquez le motif de la remise.`);
  }
}

export async function lireReglesRemise(): Promise<ReglesRemise> {
  const c = await getEntrepriseConfig();
  return {
    seuil: Number(c.remiseSeuilAccord ?? 10),
    plafond: c.remisePlafond === null || c.remisePlafond === undefined ? null : Number(c.remisePlafond),
    compterBaissePrix: c.remiseCompterBaissePrix ?? false,
  };
}

/** Taux effectif d'une proforma : remise + prix baissés sous le prix actuel du catalogue. */
export async function calculerRemiseServeur(
  db: Db,
  lignes: { produitId: string; quantite: unknown; prixUnitaire: unknown; duree?: unknown; includeduree?: boolean | null }[],
  remise: { active: boolean | null | undefined; type: string | null | undefined; valeur: unknown },
  devise: string,
  regles: ReglesRemise
): Promise<CalculRemise> {
  const ids = [...new Set(lignes.map((l) => l.produitId).filter(Boolean))];
  const catalogue = new Map(
    (await db.produit.findMany({ where: { id: { in: ids } }, select: { id: true, prixUnitaire: true } })).map((p) => [p.id, Number(p.prixUnitaire)])
  );
  return calculerRemise(
    lignes.map((l) => ({ ...l, prixCatalogue: catalogue.get(l.produitId) ?? null })),
    remise,
    regles,
    devise
  );
}

export interface EtatRemise {
  remiseTaux: number | null;
  remiseMotif: string | null;
  remiseAccord: AccordRemise | null;
  remiseAccordTaux: number | null;
}

/** Champs de la remise encadrée sur la proforma (création ou modification). */
export interface DonneesRemise {
  remiseTaux?: number;
  remiseMotif?: string | null;
  remiseAccord?: AccordRemise | null;
  remiseAccordTaux?: number | null;
  remiseDemandeePar?: string | null;
  remiseDecidePar?: string | null;
  remiseDecideLe?: Date | null;
  remiseDecisionCommentaire?: string | null;
}

export interface ResultatRemise {
  /** Champs à enregistrer sur la proforma. */
  data: DonneesRemise;
  /** Accord après enregistrement. */
  accord: AccordRemise | null;
  /** Ligne d'historique (null : rien de nouveau à dire). */
  historique: string | null;
  /** Prévenir les personnes qui approuvent les remises. */
  aNotifier: boolean;
}

/**
 * Applique la règle de la remise encadrée à une proforma dont les prix ou la remise changent (ou à sa
 * création). Lève RefusRemise (plafond) ou MotifRemiseRequis (seuil dépassé sans motif).
 */
export function appliquerRegleRemise(p: {
  calcul: CalculRemise;
  regles: ReglesRemise;
  horsLimite: boolean;
  motif: string | null | undefined;
  actuel: EtatRemise | null;
  auteur: { email?: string | null; nom?: string | null } | null;
}): ResultatRemise {
  const { calcul, regles, actuel } = p;
  const taux = calcul.taux;
  const decision = deciderRemise(taux, regles, p.horsLimite);

  if (decision === "LIBRE") {
    const avaitAccord = !!actuel?.remiseAccord;
    return {
      data: {
        remiseTaux: taux, remiseMotif: null, remiseAccord: null, remiseAccordTaux: null,
        remiseDemandeePar: null, remiseDecidePar: null, remiseDecideLe: null, remiseDecisionCommentaire: null,
      },
      accord: null,
      historique: avaitAccord ? `Remise ramenée à ${pourcent(taux)} (seuil ${pourcent(regles.seuil)}) : plus d'accord nécessaire` : null,
      aNotifier: false,
    };
  }
  if (decision === "PLAFOND") throw new RefusRemise(messagePlafond(taux, regles));

  const memeTaux = actuel?.remiseTaux !== null && actuel?.remiseTaux !== undefined && Math.abs(taux - actuel.remiseTaux) < 0.01;
  // Déjà accordée pour un taux au moins aussi fort : rien à redemander.
  if (actuel?.remiseAccord === "ACCORDEE" && actuel.remiseAccordTaux !== null && taux <= actuel.remiseAccordTaux + 0.001) {
    return { data: { remiseTaux: taux }, accord: "ACCORDEE", historique: null, aNotifier: false };
  }
  // Même taux, déjà en attente ou refusée, sans nouveau motif : on ne relance pas la demande.
  const motifSaisi = (p.motif ?? "").trim();
  if (memeTaux && (actuel?.remiseAccord === "EN_ATTENTE" || actuel?.remiseAccord === "REFUSEE") && !motifSaisi && decision === "ACCORD") {
    return { data: { remiseTaux: taux }, accord: actuel.remiseAccord, historique: null, aNotifier: false };
  }

  const motif = motifSaisi || (actuel?.remiseMotif ?? "").trim();
  if (motif.length < MOTIF_REMISE_MIN) throw new MotifRemiseRequis(taux, regles.seuil);

  if (decision === "HORS_LIMITE") {
    return {
      data: {
        remiseTaux: taux, remiseMotif: motif, remiseAccord: "ACCORDEE", remiseAccordTaux: taux,
        remiseDemandeePar: p.auteur?.email ?? null, remiseDecidePar: p.auteur?.nom ?? p.auteur?.email ?? null,
        remiseDecideLe: new Date(), remiseDecisionCommentaire: "Droit « remise hors limite »",
      },
      accord: "ACCORDEE",
      historique: `Remise de ${pourcent(taux)} accordée d'office (droit « remise hors limite ») — motif : ${motif}`,
      aNotifier: false,
    };
  }
  return {
    data: {
      remiseTaux: taux, remiseMotif: motif, remiseAccord: "EN_ATTENTE", remiseAccordTaux: null,
      remiseDemandeePar: p.auteur?.email ?? null, remiseDecidePar: null, remiseDecideLe: null, remiseDecisionCommentaire: null,
    },
    accord: "EN_ATTENTE",
    historique: `Remise de ${pourcent(taux)} au-dessus du seuil de ${pourcent(regles.seuil)} — motif : ${motif} — en attente d'accord`,
    aNotifier: true,
  };
}

/** Message d'un envoi ou d'une validation refusés à cause de la remise (null = rien ne bloque). */
export function refusParRemise(accord: string | null | undefined, taux: unknown): string | null {
  if (accord === "EN_ATTENTE") {
    return `La remise de ${pourcent(Number(taux) || 0)} attend l'accord d'un responsable : la proforma ne peut être ni envoyée ni validée avant.`;
  }
  if (accord === "REFUSEE") {
    return `La remise de ${pourcent(Number(taux) || 0)} a été refusée : modifiez-la avant d'envoyer ou de valider la proforma.`;
  }
  return null;
}

/** Emails des comptes actifs autorisés à approuver les remises (page Proforma + droit). */
export async function approbateursRemise(db: Db = prisma): Promise<string[]> {
  const users = await db.user.findMany({
    where: { active: true, role: { permissions: { some: { permission: "proforma.approuverRemise" } }, pages: { some: { page: "proforma" } } } },
    select: { email: true },
  });
  return [...new Set(users.map((u) => u.email.toLowerCase()))];
}

const urlApp = () => process.env.NEXT_PUBLIC_APP_URL || "https://proforma.reseaupub.com";

function gabarit(titre: string, couleur: string, intro: string, lien: string, bouton: string) {
  return `<div style="font-family:Arial,sans-serif;background:#f8fafc;padding:24px;">
    <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
      <div style="background:${couleur};padding:22px 28px;">
        <p style="margin:0;color:#ffffffcc;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">Proformas &middot; Réseaupub</p>
        <h1 style="margin:8px 0 0;color:#ffffff;font-size:20px;">${titre}</h1>
      </div>
      <div style="padding:22px 28px;">
        <p style="margin:0 0 18px;color:#334155;font-size:14px;line-height:1.5;">${intro}</p>
        <p style="margin:0;"><a href="${urlApp()}${lien}" style="display:inline-block;background:${couleur};color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;font-weight:600;">${bouton}</a></p>
      </div>
    </div>
  </div>`;
}

interface ProformaNotif {
  id: string;
  numero: string;
  version: number;
  objet: string;
  client: { nom: string } | null;
  remiseTaux: unknown;
  remiseMotif: string | null;
  remiseDemandeePar: string | null;
}

/** Demande d'accord : aux personnes qui approuvent les remises, sauf l'auteur de la demande. */
export async function notifierRemiseAApprouver(p: ProformaNotif, demandeur: string | null): Promise<void> {
  const to = (await approbateursRemise()).filter((e) => e !== (p.remiseDemandeePar ?? "").toLowerCase());
  if (to.length === 0) return;
  const numero = numeroAvecVersion(p.numero, p.version);
  const intro = `${escapeHtml(demandeur ?? "Un commercial")} demande une remise de <b>${pourcent(Number(p.remiseTaux) || 0)}</b> sur la proforma ${escapeHtml(numero)} (${escapeHtml(p.client?.nom ?? "")} — ${escapeHtml(p.objet)}).<br>Motif : « ${escapeHtml(p.remiseMotif ?? "")} ».<br>La proforma ne peut être ni envoyée ni validée avant votre accord.`;
  await notifier("PROFORMA_REMISE_A_APPROUVER", {
    to,
    subject: `Remise à approuver : proforma ${numero} (${p.client?.nom ?? ""})`,
    html: gabarit("Remise à approuver", "#b45309", intro, `/facture/${p.id}`, "Voir la proforma"),
    message: texteBrut(intro),
    lien: `/facture/${p.id}`,
  });
}

/** Décision : à l'auteur de la demande. */
export async function notifierDecisionRemise(p: ProformaNotif, accordee: boolean, decideur: string, commentaire: string | null): Promise<void> {
  if (!p.remiseDemandeePar) return;
  const numero = numeroAvecVersion(p.numero, p.version);
  const intro = `${escapeHtml(decideur)} a <b>${accordee ? "accordé" : "refusé"}</b> la remise de ${pourcent(Number(p.remiseTaux) || 0)} sur la proforma ${escapeHtml(numero)} (${escapeHtml(p.client?.nom ?? "")}).${commentaire ? `<br>Commentaire : « ${escapeHtml(commentaire)} ».` : ""}${accordee ? "<br>La proforma peut maintenant être envoyée au client." : "<br>Modifiez la remise avant d'envoyer la proforma."}`;
  await notifier("PROFORMA_REMISE_DECIDEE", {
    to: p.remiseDemandeePar,
    subject: `Remise ${accordee ? "accordée" : "refusée"} : proforma ${numero}`,
    html: gabarit(accordee ? "Remise accordée" : "Remise refusée", accordee ? "#047857" : "#b91c1c", intro, `/facture/${p.id}`, "Voir la proforma"),
    message: texteBrut(intro),
    lien: `/facture/${p.id}`,
  });
}
