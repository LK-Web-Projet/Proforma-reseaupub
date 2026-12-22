import type { Prisma, PrismaClient } from "@prisma/client";
import prisma from "@/lib/prisma";
import { escapeHtml } from "@/lib/email/sendEmail";
import { notifier } from "@/lib/notifications/notifier";
import { bornesJourBenin, LIBELLES_TYPE_ACTIVITE, RAPPEL_AVANT_MINUTES, type TypeActivite } from "@/lib/crmActivites";
import { reglagesCrm } from "@/lib/crmEtapesServeur";
import { devisSansReponse } from "@/lib/crmSuiviServeur";
import { etapeDue, libelleEtapeRelance } from "@/lib/crmRelances";

/**
 * Tâches automatiques du suivi commercial (lancées par lib/taches/planificateur.ts) :
 * - relance des devis en plusieurs temps : une proforma envoyée sans réponse reçoit, à chaque étape de
 *   la suite des réglages (J+3 appeler, J+7 relancer…), une activité pour son commercial — une seule fois
 *   par étape ; la dernière peut prévenir la direction commerciale ;
 * - rappel d'activité : 15 minutes avant un appel ou un rendez-vous prévu, à la personne assignée ;
 * - résumé du matin : à chacun, ses activités du jour et en retard.
 */

const APP_URL = () => process.env.NEXT_PUBLIC_APP_URL || "https://proforma.reseaupub.com";
const heureBenin = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", hour: "2-digit", minute: "2-digit" }).format(d);
const jourBenin = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Porto-Novo", day: "numeric", month: "long" }).format(d);

type Db = Prisma.TransactionClient | PrismaClient;
type Envoi = typeof notifier;

/**
 * Relances des devis sans réponse, en plusieurs temps (suite des réglages, lib/crmRelances.ts) : pour chaque
 * proforma « Envoyée », l'étape échue la plus avancée qui n'a pas encore été créée devient une activité
 * pour son commercial. Elle remplace la relance automatique précédente si celle-ci n'a pas été faite (la
 * suite avance quand même, jusqu'à prévenir la direction) ; une action prévue à la main par le
 * commercial sur la proforma, elle, suspend la suite. Une étape « prévenir la direction » envoie aussi
 * une alerte aux personnes qui voient les rapports de toute l'équipe.
 * Avant cela, les relances automatiques encore prévues d'un devis qui n'attend plus de réponse (validé,
 * annulé, archivé…) sont annulées.
 */
export async function creerRelancesDevis(maintenant = new Date(), db: Db = prisma, envoyer: Envoi = notifier): Promise<string> {
  const { sequence } = await reglagesCrm(db);

  const menage = await db.activiteCommerciale.updateMany({
    where: { automatique: true, statut: "PLANIFIEE", invoiceId: { not: null }, invoice: { statut: { not: "Envoyer" } } },
    data: { statut: "ANNULEE", resultat: null },
  });

  const devis = await devisSansReponse(db, { delaiJours: sequence[0].jours, maintenant });
  const ids = devis.map((d) => d.id);
  const [deja, prevuesALaMain] = await Promise.all([
    db.activiteCommerciale.findMany({
      where: { invoiceId: { in: ids }, automatique: true },
      select: { id: true, invoiceId: true, etapeRelance: true, statut: true },
    }),
    db.activiteCommerciale.findMany({ where: { invoiceId: { in: ids }, automatique: false, statut: "PLANIFIEE" }, select: { invoiceId: true } }),
  ]);
  const creees = new Map<string, number[]>();
  // Relance automatique d'avant les étapes (une seule par devis) : comptée comme la première.
  for (const a of deja) if (a.invoiceId) creees.set(a.invoiceId, [...(creees.get(a.invoiceId) ?? []), a.etapeRelance ?? 1]);
  const suspendus = new Set(prevuesALaMain.map((a) => a.invoiceId));

  const alertes: { d: (typeof devis)[number]; numero: number; faites: number }[] = [];
  let n = 0;
  for (const d of devis) {
    if (suspendus.has(d.id)) continue;
    const faites = creees.get(d.id) ?? [];
    const i = etapeDue(d.joursSansReponse, sequence, faites);
    if (i === null) continue;
    const e = sequence[i];
    // La relance automatique précédente, pas faite, est remplacée par celle-ci.
    const enAttente = deja.filter((a) => a.invoiceId === d.id && a.statut === "PLANIFIEE").map((a) => a.id);
    if (enAttente.length) await db.activiteCommerciale.updateMany({ where: { id: { in: enAttente } }, data: { statut: "ANNULEE", resultat: null } });
    await db.activiteCommerciale.create({
      data: {
        clientId: d.client.id,
        invoiceId: d.id,
        type: e.type,
        statut: "PLANIFIEE",
        objet: `${libelleEtapeRelance(i + 1, sequence.length)} — ${e.objet} (${d.numero})`.slice(0, 200),
        compteRendu: `Devis envoyé le ${jourBenin(d.envoyeLe)}, sans réponse depuis ${d.joursSansReponse} jours${
          enAttente.length ? " (la relance précédente n'a pas été faite)" : faites.length ? ` (${faites.length} relance(s) déjà faite(s))` : ""
        }.`,
        dateDebut: maintenant,
        automatique: true,
        etapeRelance: i + 1,
        assigneId: d.relanceurId,
      },
    });
    n++;
    if (e.alerter) alertes.push({ d, numero: i + 1, faites: faites.length });
  }

  if (alertes.length > 0) {
    const [direction, relanceurs] = await Promise.all([
      db.user.findMany({ where: { active: true, role: { permissions: { some: { permission: "client.rapportsEquipe" } } } }, select: { email: true } }),
      db.user.findMany({ where: { id: { in: alertes.map((a) => a.d.relanceurId).filter((x): x is string => !!x) } }, select: { id: true, email: true, nom: true } }),
    ]);
    for (const { d, numero } of alertes) {
      const commercial = relanceurs.find((u) => u.id === d.relanceurId);
      const sujet = `Devis ${d.numero} toujours sans réponse — ${d.client.nom}`;
      const message = `${d.joursSansReponse} jours sans réponse, relance ${numero}/${sequence.length}${commercial ? ` confiée à ${commercial.nom}` : ""}. ${d.totalTTC.toLocaleString("fr-FR")} ${d.devise}.`;
      await envoyer("CRM_RELANCE_ALERTE", {
        to: direction.map((u) => u.email),
        cc: commercial ? [commercial.email] : [],
        subject: sujet,
        message,
        lien: `/client/${d.client.id}`,
        html: `<p style="font-family:Arial,sans-serif;font-size:14px;color:#1f2937;"><strong>${escapeHtml(sujet)}</strong><br>${escapeHtml(message)}</p>
<p style="font-family:Arial,sans-serif;"><a href="${APP_URL()}/client/${d.client.id}">Ouvrir la fiche du client</a></p>`,
      }).catch((err) => console.error("[crm] alerte relance :", err));
    }
  }
  return `${n} relance(s) de devis créée(s), ${alertes.length} alerte(s), ${menage.count} relance(s) devenue(s) inutile(s) annulée(s)`;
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
