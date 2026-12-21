import prisma from "@/lib/prisma";
import { escapeHtml } from "@/lib/email/sendEmail";
import { notifier } from "@/lib/notifications/notifier";
import { bornesJourBenin, LIBELLES_TYPE_ACTIVITE, RAPPEL_AVANT_MINUTES, type TypeActivite } from "@/lib/crmActivites";
import { reglagesCrm } from "@/lib/crmEtapesServeur";
import { devisSansReponse } from "@/lib/crmSuiviServeur";

/**
 * Tâches automatiques du suivi commercial (lancées par lib/taches/planificateur.ts) :
 * - relance des devis : une proforma envoyée sans réponse depuis le délai des réglages reçoit une
 *   activité « Relancer » pour son commercial — une seule fois par proforma ;
 * - rappel d'activité : 15 minutes avant un appel ou un rendez-vous prévu, à la personne assignée ;
 * - résumé du matin : à chacun, ses activités du jour et en retard.
 */

const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL || "https://proforma.reseaupub.com";
const heureBenin = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", hour: "2-digit", minute: "2-digit" }).format(d);
const jourBenin = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", day: "numeric", month: "long" }).format(d);

/** Crée l'activité « Relancer » des devis sans réponse qui n'en ont jamais eu. */
export async function creerRelancesDevis(maintenant = new Date()): Promise<string> {
  const { delaiRelanceDevis } = await reglagesCrm(prisma);
  const devis = await devisSansReponse(prisma, { delaiJours: delaiRelanceDevis, maintenant });
  let n = 0;
  for (const d of devis) {
    if (d.actionPrevue) continue;
    // Une seule relance automatique par proforma, même si elle a été faite ou annulée depuis.
    const deja = await prisma.activiteCommerciale.count({ where: { invoiceId: d.id, type: "RELANCE", automatique: true } });
    if (deja > 0) continue;
    await prisma.activiteCommerciale.create({
      data: {
        clientId: d.client.id,
        invoiceId: d.id,
        type: "RELANCE",
        statut: "PLANIFIEE",
        objet: `Relancer le devis ${d.numero}`,
        compteRendu: `Envoyé le ${jourBenin(d.envoyeLe)}, sans réponse depuis ${d.joursSansReponse} jours.`,
        dateDebut: maintenant,
        automatique: true,
        assigneId: d.relanceurId,
      },
    });
    n++;
  }
  return `${n} relance(s) de devis créée(s)`;
}

/**
 * Rappels des activités prévues qui commencent dans les 15 minutes (ou viennent de commencer) : une
 * notification à la personne assignée, une seule fois (le rappel est « pris » avant l'envoi, sans
 * doublon même avec plusieurs serveurs). Lancé à chaque passage de la minuterie.
 */
export async function envoyerRappelsActivites(maintenant = new Date()): Promise<number> {
  const candidates = await prisma.activiteCommerciale.findMany({
    where: {
      statut: "PLANIFIEE",
      type: { notIn: ["NOTE"] },
      automatique: false,
      rappelNotifieAt: null,
      assigneId: { not: null },
      dateDebut: { gte: new Date(maintenant.getTime() - 30 * 60_000), lte: new Date(maintenant.getTime() + RAPPEL_AVANT_MINUTES * 60_000) },
    },
    select: {
      id: true,
      type: true,
      objet: true,
      dateDebut: true,
      lieu: true,
      client: { select: { id: true, nom: true } },
      contact: { select: { nom: true, telephone: true } },
      assigne: { select: { email: true, active: true } },
    },
  });
  let n = 0;
  for (const a of candidates) {
    const pris = await prisma.activiteCommerciale.updateMany({ where: { id: a.id, rappelNotifieAt: null }, data: { rappelNotifieAt: maintenant } });
    if (pris.count === 0 || !a.assigne?.active) continue;
    const quoi = `${LIBELLES_TYPE_ACTIVITE[a.type as TypeActivite]} à ${heureBenin(a.dateDebut)} — ${a.client.nom}`;
    const detail = [a.objet, a.contact ? `avec ${a.contact.nom}${a.contact.telephone ? ` (${a.contact.telephone})` : ""}` : null, a.lieu ? `lieu : ${a.lieu}` : null]
      .filter(Boolean)
      .join(" · ");
    await notifier("CRM_RAPPEL_ACTIVITE", {
      to: a.assigne.email,
      subject: `Rappel : ${quoi}`,
      message: detail,
      lien: `/client/${a.client.id}`,
      html: `<p style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;"><strong>${escapeHtml(quoi)}</strong><br>${escapeHtml(detail)}</p>
<p style="font-family:Arial,sans-serif;"><a href="${APP_URL()}/client/${a.client.id}">Ouvrir la fiche du client</a></p>`,
    }).catch((e) => console.error("[crm] rappel :", e));
    n++;
  }
  return n;
}

/**
 * Prévient la personne à qui quelqu'un d'autre vient de confier une activité prévue. Sans effet si elle
 * se l'est assignée elle-même, si l'activité n'est pas prévue, ou si son compte est inactif.
 */
export async function notifierActiviteAssignee(
  a: { id: string; type: string; statut: string; objet: string; dateDebut: Date; assigneId: string | null; client: { id: string; nom: string } },
  auteur: { userId: string; nom: string | null; email: string }
): Promise<void> {
  if (a.statut !== "PLANIFIEE" || !a.assigneId || a.assigneId === auteur.userId) return;
  const assigne = await prisma.user.findUnique({ where: { id: a.assigneId }, select: { email: true, active: true } });
  if (!assigne?.active) return;
  const quoi = `${LIBELLES_TYPE_ACTIVITE[a.type as TypeActivite]} le ${jourBenin(a.dateDebut)} à ${heureBenin(a.dateDebut)} — ${a.client.nom}`;
  const par = auteur.nom || auteur.email;
  await notifier("CRM_ACTIVITE_ASSIGNEE", {
    to: assigne.email,
    subject: `Activité confiée par ${par} : ${quoi}`,
    message: `${a.objet} (confiée par ${par})`,
    lien: `/client/${a.client.id}`,
    html: `<p style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;">${escapeHtml(par)} vous a confié : <strong>${escapeHtml(quoi)}</strong><br>${escapeHtml(a.objet)}</p>
<p style="font-family:Arial,sans-serif;"><a href="${APP_URL()}/client/${a.client.id}">Ouvrir la fiche du client</a></p>`,
  }).catch((e) => console.error("[crm] activité confiée :", e));
}

/** Résumé du matin : à chaque personne, ses activités du jour et celles en retard. */
export async function envoyerResumesMatin(maintenant = new Date()): Promise<string> {
  const { fin } = bornesJourBenin(maintenant);
  const activites = await prisma.activiteCommerciale.findMany({
    where: { statut: "PLANIFIEE", assigneId: { not: null }, dateDebut: { lt: fin } },
    orderBy: { dateDebut: "asc" },
    select: {
      type: true,
      objet: true,
      dateDebut: true,
      client: { select: { nom: true } },
      assigne: { select: { email: true, nom: true, active: true } },
    },
  });
  const { debut } = bornesJourBenin(maintenant);
  const parPersonne = new Map<string, { nom: string; retard: typeof activites; jour: typeof activites }>();
  for (const a of activites) {
    if (!a.assigne?.active) continue;
    const p = parPersonne.get(a.assigne.email) ?? { nom: a.assigne.nom, retard: [], jour: [] };
    (a.dateDebut < debut ? p.retard : p.jour).push(a);
    parPersonne.set(a.assigne.email, p);
  }
  const ligne = (a: (typeof activites)[number], avecDate: boolean) =>
    `<li>${escapeHtml(avecDate ? jourBenin(a.dateDebut) : heureBenin(a.dateDebut))} — <strong>${escapeHtml(LIBELLES_TYPE_ACTIVITE[a.type as TypeActivite])}</strong> : ${escapeHtml(a.client.nom)} — ${escapeHtml(a.objet)}</li>`;
  for (const [email, p] of parPersonne) {
    const titre = `Votre journée : ${p.jour.length} activité(s)${p.retard.length ? `, ${p.retard.length} en retard` : ""}`;
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;">
<p>Bonjour ${escapeHtml(p.nom)},</p>
${p.retard.length ? `<p style="color:#b91c1c;"><strong>En retard (${p.retard.length})</strong></p><ul>${p.retard.map((a) => ligne(a, true)).join("")}</ul>` : ""}
${p.jour.length ? `<p><strong>Aujourd'hui (${p.jour.length})</strong></p><ul>${p.jour.map((a) => ligne(a, false)).join("")}</ul>` : ""}
<p><a href="${APP_URL()}/client/journee">Ouvrir « Ma journée »</a></p></div>`;
    await notifier("CRM_RESUME_MATIN", { to: email, subject: titre, message: titre, lien: "/client/journee", html }).catch((e) =>
      console.error("[crm] résumé du matin :", e)
    );
  }
  return `${parPersonne.size} résumé(s) envoyé(s)`;
}
