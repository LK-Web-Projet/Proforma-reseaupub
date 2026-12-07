import type { Prisma } from "@prisma/client";
import { escapeHtml } from "./sendEmail";
import { notifier, texteBrut } from "@/lib/notifications/notifier";
import type { EvenementNotification } from "@/lib/notifications/evenements";
import { getBudgetRecipients, requiresValidationAdmin } from "@/lib/budgetAuth";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { groupesBudget, participantsLigne } from "@/lib/budgetParticipants";
import type { LigneVisible } from "@/lib/budgetPortee";

const plafondDelegue = async () => Number((await getEntrepriseConfig()).plafondValidationDeleguee);

export type DemandeBudgetForEmail = Prisma.DemandeBudgetGetPayload<{
  include: { lignes: true };
}>;

function getAppUrl() {
  return process.env.NEXT_PUBLIC_APP_URL || "https://proforma.reseaupub.com";
}

const nf = (n: unknown) => new Intl.NumberFormat("fr-FR").format(Number(n));

/** Statut de validation d'une ligne, tel qu'affiché dans les e-mails (validation ligne par ligne). */
function libelleLigne(l: DemandeBudgetForEmail["lignes"][number]): string {
  switch (l.statutValidation) {
    case "ACCORDEE":
      return l.montantAccorde !== null && Number(l.montantAccorde) < Number(l.montant)
        ? `<span style="color:#c2410c;">accordé ${nf(l.montantAccorde)} XOF</span>${l.motifDecision ? ` — ${escapeHtml(l.motifDecision)}` : ""}`
        : '<span style="color:#15803d;">accordée</span>';
    case "A_CORRIGER":
      return `<span style="color:#c2410c;">à corriger</span>${l.motifDecision ? ` — ${escapeHtml(l.motifDecision)}` : ""}`;
    case "RETIREE":
      return '<span style="color:#64748b;">retirée</span>';
    default:
      return "";
  }
}

function buildLignesRows(lignes: DemandeBudgetForEmail["lignes"]) {
  return lignes
    .map(
      (l, idx) => `
        <tr style="background:${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
          <td style="padding:10px 14px;border-bottom:1px solid #eef0f3;color:#1f2937;font-size:13px;${l.statutValidation === "RETIREE" ? "text-decoration:line-through;color:#94a3b8;" : ""}">${escapeHtml(l.designation)}${libelleLigne(l) ? `<br/><span style="font-size:11px;">${libelleLigne(l)}</span>` : ""}</td>
          <td style="padding:10px 14px;border-bottom:1px solid #eef0f3;color:#1f2937;font-size:13px;text-align:right;">${nf(l.montant)} XOF</td>
        </tr>`
    )
    .join("");
}

function buildBaseHtml(opts: { title: string; intro: string; demande: DemandeBudgetForEmail; footer?: string; partiel?: boolean; lien: string }) {
  const { title, intro, demande, footer, partiel } = opts;
  const url = `${getAppUrl()}${opts.lien}`;

  return `
  <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f4f6f8;padding:32px 0;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.06);">
      <div style="background:#0f172a;padding:26px 30px;">
        <p style="margin:0;color:#94a3b8;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">Demandes de Budget &middot; Réseaupub</p>
        <h1 style="margin:8px 0 0;color:#ffffff;font-size:21px;">${title}</h1>
      </div>

      <div style="padding:26px 30px;">
        <p style="margin:0 0 20px;color:#334155;font-size:14px;line-height:1.5;">${intro}</p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:22px;">
          <tr>
            <td style="padding:5px 0;color:#64748b;font-size:11px;font-weight:700;text-transform:uppercase;width:160px;vertical-align:top;">N° Demande</td>
            <td style="padding:5px 0;color:#0f172a;font-size:14px;font-weight:700;">${escapeHtml(demande.numero)}</td>
          </tr>
          <tr>
            <td style="padding:5px 0;color:#64748b;font-size:11px;font-weight:700;text-transform:uppercase;vertical-align:top;">Demandeur</td>
            <td style="padding:5px 0;color:#0f172a;font-size:13px;">${escapeHtml(demande.requesterName || demande.requesterEmail)}</td>
          </tr>
          ${demande.departement ? `<tr>
            <td style="padding:5px 0;color:#64748b;font-size:11px;font-weight:700;text-transform:uppercase;vertical-align:top;">Département</td>
            <td style="padding:5px 0;color:#0f172a;font-size:13px;">${escapeHtml(demande.departement)}</td>
          </tr>` : ""}
          <tr>
            <td style="padding:5px 0;color:#64748b;font-size:11px;font-weight:700;text-transform:uppercase;vertical-align:top;">Motif</td>
            <td style="padding:5px 0;color:#0f172a;font-size:13px;">${escapeHtml(demande.contexteMotivation)}</td>
          </tr>
        </table>

        ${partiel && demande.lignes.length === 0 ? "" : `<p style="margin:0 0 10px;color:#0f172a;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;">${partiel ? "Ligne(s) concernée(s)" : "Produits / Dépenses"}</p>
        <table style="width:100%;border-collapse:collapse;border:1px solid #eef0f3;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#0f172a;">
              <th style="padding:10px 14px;text-align:left;color:#ffffff;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Désignation</th>
              <th style="padding:10px 14px;text-align:right;color:#ffffff;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Montant</th>
            </tr>
          </thead>
          <tbody>
            ${buildLignesRows(demande.lignes)}
          </tbody>
          ${partiel ? "" : `<tfoot>
            <tr style="background:#eef2ff;">
              <td style="padding:10px 14px;color:#4338ca;font-size:13px;font-weight:700;">Total</td>
              <td style="padding:10px 14px;color:#4338ca;font-size:13px;font-weight:700;text-align:right;">${new Intl.NumberFormat("fr-FR").format(Number(demande.montantTotal))} XOF</td>
            </tr>
          </tfoot>`}
        </table>`}

        ${footer ? `<div style="margin-top:24px;padding:14px 18px;background:#fef2f2;border-radius:10px;border:1px solid #fecaca;">
          <p style="margin:0;color:#991b1b;font-size:13px;line-height:1.5;">${footer}</p>
        </div>` : ""}

        <div style="margin-top:24px;text-align:center;">
          <a href="${url}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 22px;border-radius:8px;font-size:13px;font-weight:700;">Voir la demande</a>
        </div>
      </div>

      <div style="padding:16px 30px;background:#f8fafc;border-top:1px solid #eef0f3;">
        <p style="margin:0;color:#94a3b8;font-size:11px;text-align:center;">Notification automatique &mdash; Réseaupub</p>
      </div>
    </div>
  </div>
  `;
}

/**
 * Notification d'un événement de budget (email et/ou cloche selon Paramètres > Notifications) :
 * même email qu'avant ; dans l'application, l'introduction en texte brut et un lien vers la fiche.
 * `partiel` : destinataires qui ne voient pas tout le budget — l'email ne montre que `demande.lignes`
 * (déjà filtrées par l'appelant), jamais le total du budget. `ancre` : endroit de la fiche à ouvrir.
 */
async function notifierBudget(
  evenement: EvenementNotification,
  demande: DemandeBudgetForEmail,
  opts: { to: string | string[]; cc?: string | string[]; subject: string; title: string; intro: string; footer?: string; partiel?: boolean; ancre?: string }
) {
  const lien = `/budget/demandes/${demande.id}${opts.ancre ? `?${opts.ancre}` : ""}`;
  await notifier(evenement, {
    to: opts.to,
    cc: opts.cc,
    subject: opts.subject,
    html: buildBaseHtml({ title: opts.title, intro: opts.intro, demande, footer: opts.footer, partiel: opts.partiel, lien }),
    message: texteBrut(opts.footer ? `${opts.intro} — ${opts.footer}` : opts.intro),
    lien,
  });
}

/**
 * Événement sur UNE ligne : prévient tous ses participants (personnes concernées, comptables, valideurs,
 * auteurs de la discussion) sauf `acteur`, et ne montre que cette ligne. Le lien ouvre sa discussion.
 */
async function notifierLigne(
  evenement: EvenementNotification,
  demande: DemandeBudgetForEmail,
  ligneId: string,
  opts: { acteur: string; subject: string; title: string; intro: string; footer?: string }
) {
  const ligne = demande.lignes.find((l) => l.id === ligneId);
  if (!ligne) return;
  const to = await participantsLigne(demande, ligne, { acteur: opts.acteur, plafond: await plafondDelegue() });
  if (to.length === 0) return;
  await notifierBudget(evenement, { ...demande, lignes: [ligne] }, { ...opts, to, partiel: true, ancre: `ligne=${ligne.id}` });
}

/** Qui vient d'agir : son adresse (jamais prévenue de sa propre action) et le nom affiché. */
export interface ActeurBudget {
  email: string;
  name: string | null;
}
const nomActeur = (a: ActeurBudget) => escapeHtml(a.name || a.email);

const TYPE_LABELS: Record<string, string> = {
  MENSUEL: "budget mensuel",
  PONCTUEL: "budget ponctuel",
  CAMPAGNE: "budget de campagne",
  TIERS: "budget pour un tiers",
};

/**
 * Notifie les valideurs compétents selon la matrice d'approbation (lib/budgetAuth.ts) :
 * l'admin (canValidateBudgetMensuel) pour un budget mensuel ou au-dessus du plafond délégué,
 * sinon les rôles "canValidateBudget" (Assistant-Direction).
 */
export async function sendDemandeSoumiseNotification(demande: DemandeBudgetForEmail, plafond: number) {
  const recipients = await getBudgetRecipients(
    requiresValidationAdmin(demande, plafond) ? "canValidateBudgetMensuel" : "canValidateBudget"
  );
  if (recipients.length === 0) return;
  await notifierBudget("BUDGET_SOUMIS", demande, {
    to: recipients,
    subject: `Nouvelle demande de budget ${demande.numero} à valider`,
    title: "📝 Nouvelle demande de budget",
    intro: `Une nouvelle demande (${TYPE_LABELS[demande.type] ?? "budget"}) vient d'être soumise et attend votre validation.`,
  });
}

// ── Budget collectif (préparation) ───────────────────────────────────────────────────────────
// Chaque destinataire ne voit dans l'email que les lignes qui le concernent (`lignes` filtrées par
// l'appelant) : jamais celles des autres départements.

const dateFr = (d: Date | null | undefined) => (d ? new Date(d).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : null);

/** Ouverture ou nouvelle invitation : les membres des départements invités saisissent leurs lignes. */
export async function sendBudgetCollectifInvitation(demande: DemandeBudgetForEmail, opts: { to: string[]; departements: string[]; auteur: string }) {
  if (opts.to.length === 0) return;
  const limite = dateFr(demande.dateLimiteSaisie);
  await notifierBudget("BUDGET_COLLECTIF_INVITATION", { ...demande, lignes: [] }, {
    partiel: true,
    to: opts.to,
    subject: `Budget ${demande.numero} : saisissez les lignes de votre département`,
    title: "🗂️ Budget collectif à remplir",
    intro: `${escapeHtml(opts.auteur)} a ouvert le ${TYPE_LABELS[demande.type] ?? "budget"} <strong>${escapeHtml(demande.numero)}</strong>. Votre département (${escapeHtml(opts.departements.join(", "))}) est invité à y saisir ses lignes${limite ? ` avant le <strong>${limite}</strong>` : ""}.`,
    footer: "Vous ne voyez dans ce budget que les lignes de votre département et leur total.",
  });
}

/** Veille de la date limite de saisie. */
export async function sendBudgetCollectifRappel(demande: DemandeBudgetForEmail, opts: { to: string[] }) {
  if (opts.to.length === 0) return;
  await notifierBudget("BUDGET_COLLECTIF_RAPPEL", { ...demande, lignes: [] }, {
    partiel: true,
    to: opts.to,
    subject: `Budget ${demande.numero} : date limite de saisie demain`,
    title: "⏰ Date limite de saisie demain",
    intro: `La saisie des lignes du budget <strong>${escapeHtml(demande.numero)}</strong> se termine le <strong>${dateFr(demande.dateLimiteSaisie)}</strong>. Pensez à saisir ou vérifier les lignes de votre département.`,
  });
}

/** Pendant la préparation : ligne à corriger (comptable), ou retirée (comptable, ou son département). */
export async function sendBudgetCollectifCorrection(
  demande: DemandeBudgetForEmail,
  opts: { acteur: ActeurBudget; ligneId: string; designation: string; retiree: boolean; motif: string }
) {
  await notifierLigne("BUDGET_COLLECTIF_CORRECTION", demande, opts.ligneId, {
    acteur: opts.acteur.email,
    subject: opts.retiree ? `Budget ${demande.numero} : une ligne a été retirée` : `Budget ${demande.numero} : ligne à corriger`,
    title: opts.retiree ? "➖ Ligne retirée du budget" : "✏️ Ligne à corriger",
    intro: `<strong>${nomActeur(opts.acteur)}</strong> ${opts.retiree ? "a retiré" : "demande de corriger"} la ligne « ${escapeHtml(opts.designation)} » du budget <strong>${escapeHtml(demande.numero)}</strong> :<br/><em>${escapeHtml(opts.motif)}</em><br/>Vous pouvez répondre dans la discussion de la ligne.`,
  });
}

/** Le responsable d'une campagne signale que le budget est prêt : le comptable vérifie et soumet. */
export async function sendBudgetCollectifPret(demande: DemandeBudgetForEmail, opts: { to: string[]; auteur: string }) {
  if (opts.to.length === 0) return;
  await notifierBudget("BUDGET_COLLECTIF_PRET", demande, {
    to: opts.to,
    subject: `Budget ${demande.numero} prêt à soumettre`,
    title: "📤 Budget collectif prêt à soumettre",
    intro: `${escapeHtml(opts.auteur)} signale que le budget <strong>${escapeHtml(demande.numero)}</strong> est complet. Vérifiez les lignes des départements, puis soumettez-le à la direction.`,
  });
}

/**
 * Événement sur le budget ENTIER (validé, rejeté) : un seul message, à tous ses participants sauf
 * `acteur`, chacun ne voyant que les lignes auxquelles il a accès.
 */
async function notifierBudgetEntier(
  evenement: EvenementNotification,
  demande: DemandeBudgetForEmail,
  acteur: string,
  message: (groupe: { comptable: boolean; complet: boolean }) => { subject: string; title: string; intro: string; footer?: string }
) {
  const groupes = await groupesBudget(demande, { acteur, plafond: await plafondDelegue() });
  for (const g of groupes) {
    const lignes = g.complet ? demande.lignes : demande.lignes.filter((l) => g.ligneIds.includes(l.id));
    // Un envoi qui échoue n'empêche pas les autres groupes d'être prévenus.
    await notifierBudget(evenement, { ...demande, lignes }, { ...message(g), to: g.emails, partiel: !g.complet }).catch((err) =>
      console.error(`[notifications] Échec de l'envoi (${evenement}) :`, err)
    );
  }
}

/** Budget entièrement validé → comptables (à payer), valideurs et personnes concernées par ses lignes. */
export async function sendDemandeValideeNotification(demande: DemandeBudgetForEmail, acteur: ActeurBudget) {
  const parQui = demande.validatedByEmail ? ` par ${escapeHtml(demande.validatedByEmail)}` : "";
  await notifierBudgetEntier("BUDGET_VALIDE", demande, acteur.email, (g) => ({
    subject: g.comptable ? `Demande de budget ${demande.numero} validée — à traiter` : `Budget ${demande.numero} validé`,
    title: "✅ Demande de budget validée",
    intro: `La demande de budget <strong>${escapeHtml(demande.numero)}</strong> a été validée${parQui}.${g.comptable ? " Vous pouvez désormais enregistrer les dépenses ligne par ligne." : g.complet ? "" : " Voici le résultat pour les lignes qui vous concernent."}`,
  }));
}

const fmt = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} XOF`;

/** Demande de dépassement → administrateurs (seuls habilités à l'approuver). */
export async function sendDepassementDemandeNotification(
  demande: DemandeBudgetForEmail,
  opts: { designation: string; montant: number; motif: string; auteur: string }
) {
  const recipients = await getBudgetRecipients("canValidateBudgetMensuel");
  if (recipients.length === 0) return;
  await notifierBudget("DEPASSEMENT_DEMANDE", demande, {
    to: recipients,
    subject: `Demande de dépassement sur le budget ${demande.numero}`,
    title: "⚠️ Demande de dépassement de budget",
    intro: `<strong>${escapeHtml(opts.auteur)}</strong> demande un dépassement de <strong>${fmt(opts.montant)}</strong> sur la ligne « ${escapeHtml(opts.designation)} ».<br/>Motif : <em>${escapeHtml(opts.motif)}</em>`,
  });
}

/** Décision sur un dépassement → auteur de la demande de dépassement et demandeur du budget. */
export async function sendDepassementDecisionNotification(
  demande: DemandeBudgetForEmail,
  opts: { designation: string; montant: number; approuve: boolean; motifRejet?: string | null; demandeParEmail: string }
) {
  const to = Array.from(new Set([opts.demandeParEmail, demande.requesterEmail].map((e) => e.toLowerCase())));
  await notifierBudget("DEPASSEMENT_DECIDE", demande, {
    to,
    subject: `Dépassement ${opts.approuve ? "approuvé" : "refusé"} — budget ${demande.numero}`,
    title: opts.approuve ? "✅ Dépassement approuvé" : "❌ Dépassement refusé",
    intro: `Le dépassement de <strong>${fmt(opts.montant)}</strong> sur la ligne « ${escapeHtml(opts.designation)} » a été ${opts.approuve ? "approuvé : le plafond de la ligne est augmenté d'autant" : "refusé"}.`,
    footer: !opts.approuve && opts.motifRejet ? `Motif du refus : ${escapeHtml(opts.motifRejet)}` : undefined,
  });
}

/** Alerte de consommation d'une ligne (80 % ou 100 %) → demandeur et administrateurs. */
export async function sendAlerteConsommationNotification(
  demande: DemandeBudgetForEmail,
  opts: { designation: string; seuil: 80 | 100; consomme: number; plafond: number }
) {
  const admins = await getBudgetRecipients("canValidateBudgetMensuel");
  const to = Array.from(new Set([demande.requesterEmail, ...admins].map((e) => e.toLowerCase())));
  await notifierBudget("ALERTE_CONSOMMATION", demande, {
    to,
    subject: `Budget ${demande.numero} : ligne « ${opts.designation} » consommée à ${opts.seuil} %`,
    title: opts.seuil === 100 ? "🔴 Ligne de budget épuisée" : "🟠 Ligne de budget consommée à 80 %",
    intro: `La ligne « ${escapeHtml(opts.designation)} » est consommée à hauteur de <strong>${fmt(opts.consomme)}</strong> sur <strong>${fmt(opts.plafond)}</strong>.${opts.seuil === 100 ? " Toute nouvelle dépense sur cette ligne nécessite un dépassement approuvé par l'administrateur." : ""}`,
  });
}

/** Annulation d'une dépense → demandeur et comptables. */
export async function sendDepenseAnnuleeNotification(
  demande: DemandeBudgetForEmail,
  opts: { designation: string; montant: number; motif: string; auteur: string }
) {
  const comptables = await getBudgetRecipients("canPayBudget");
  const to = Array.from(new Set([demande.requesterEmail, ...comptables].map((e) => e.toLowerCase())));
  await notifierBudget("DEPENSE_ANNULEE", demande, {
    to,
    subject: `Dépense annulée sur le budget ${demande.numero}`,
    title: "↩️ Dépense annulée",
    intro: `<strong>${escapeHtml(opts.auteur)}</strong> a annulé une dépense de <strong>${fmt(opts.montant)}</strong> sur la ligne « ${escapeHtml(opts.designation)} ». Une contre-écriture a été passée au journal de caisse.`,
    footer: `Motif : ${escapeHtml(opts.motif)}`,
  });
}

/** Ligne renvoyée en correction par un valideur ou le comptable (budget soumis). */
export async function sendLigneACorrigerNotification(
  demande: DemandeBudgetForEmail,
  opts: { acteur: ActeurBudget; ligneId: string; designation: string; motif: string }
) {
  await notifierLigne("LIGNE_A_CORRIGER", demande, opts.ligneId, {
    acteur: opts.acteur.email,
    subject: `Budget ${demande.numero} : une ligne est à corriger`,
    title: "✏️ Ligne à corriger",
    intro: `<strong>${nomActeur(opts.acteur)}</strong> demande une correction sur la ligne « ${escapeHtml(opts.designation)} » :<br/><em>${escapeHtml(opts.motif)}</em><br/>La personne qui l'a saisie (ou son département) la modifie ou la retire depuis la fiche du budget ; chacun peut répondre dans la discussion de la ligne.`,
  });
}

/** Montant accordé inférieur au montant demandé : le motif ouvre aussi la discussion de la ligne. */
export async function sendLigneReduiteNotification(
  demande: DemandeBudgetForEmail,
  opts: { acteur: ActeurBudget; ligneId: string; designation: string; demande: number; accorde: number; motif: string }
) {
  await notifierLigne("LIGNE_REDUITE", demande, opts.ligneId, {
    acteur: opts.acteur.email,
    subject: `Budget ${demande.numero} : montant d'une ligne réduit`,
    title: "⚖️ Montant réduit",
    intro: `<strong>${nomActeur(opts.acteur)}</strong> a accordé <strong>${fmt(opts.accorde)}</strong> sur ${fmt(opts.demande)} demandés pour la ligne « ${escapeHtml(opts.designation)} » :<br/><em>${escapeHtml(opts.motif)}</em><br/>Vous pouvez répondre dans la discussion de la ligne.`,
  });
}

/** Ligne renvoyée en correction, puis retirée du budget soumis. */
export async function sendLigneRetireeNotification(
  demande: DemandeBudgetForEmail,
  opts: { acteur: ActeurBudget; ligneId: string; designation: string; reponse?: string }
) {
  await notifierLigne("LIGNE_RETIREE", demande, opts.ligneId, {
    acteur: opts.acteur.email,
    subject: `Budget ${demande.numero} : une ligne a été retirée`,
    title: "➖ Ligne retirée du budget",
    intro: `<strong>${nomActeur(opts.acteur)}</strong> a retiré la ligne « ${escapeHtml(opts.designation)} » du budget.${opts.reponse ? `<br/><em>${escapeHtml(opts.reponse)}</em>` : ""}`,
  });
}

/**
 * Budget signé : la DG a accordé des lignes, le demandeur doit maintenant imprimer le budget, le
 * faire signer et joindre le scan. Sans lui, la validation n'est pas complète et rien n'est dépensable.
 */
export async function sendBudgetSigneDemandeNotification(demande: DemandeBudgetForEmail, opts: { toutDecide: boolean }) {
  await notifierBudget("BUDGET_SIGNE_A_JOINDRE", demande, {
    to: [demande.requesterEmail, ...(demande.responsableEmail ? [demande.responsableEmail] : [])],
    subject: `Budget ${demande.numero} : joignez le budget signé`,
    title: "✍️ Budget signé à joindre",
    intro: opts.toutDecide
      ? "Toutes les lignes de votre budget ont été décidées. Il ne manque plus que le <strong>budget signé</strong> : imprimez-le depuis la fiche du budget, faites-le signer par la Direction générale et joignez le scan. Le budget passera alors « Validé » ; d'ici là, aucune dépense n'est possible."
      : "Des lignes de votre budget ont été accordées : elles sont utilisables dès maintenant. Préparez le <strong>budget signé</strong> (impression depuis la fiche du budget, signature par la Direction générale, scan joint) : il sera exigé une fois toutes les lignes décidées, et sans lui plus aucune dépense ne sera alors possible.",
  });
}

/** Ligne corrigée : de nouveau à valider (budget soumis), ou à vérifier (budget en préparation). */
export async function sendLigneCorrigeeNotification(
  demande: DemandeBudgetForEmail,
  opts: { acteur: ActeurBudget; ligneId: string; designation: string; reponse?: string }
) {
  const preparation = demande.statut === "EN_PREPARATION";
  await notifierLigne("LIGNE_CORRIGEE", demande, opts.ligneId, {
    acteur: opts.acteur.email,
    subject: `Budget ${demande.numero} : ligne corrigée${preparation ? "" : ", à valider"}`,
    title: "🔁 Ligne corrigée",
    intro: `<strong>${nomActeur(opts.acteur)}</strong> a corrigé la ligne « ${escapeHtml(opts.designation)} ».${opts.reponse ? `<br/><em>${escapeHtml(opts.reponse)}</em><br/>` : ""}${preparation ? "" : " Elle attend de nouveau la validation."}`,
  });
}

/** Commentaire, réponse ou demande de modification → tous les participants de la ligne. */
export async function sendCommentaireLigneNotification(
  demande: DemandeBudgetForEmail,
  opts: { acteur: ActeurBudget; ligneId: string; designation: string; contenu: string; nature: "COMMENTAIRE" | "REPONSE" | "DEMANDE_MODIFICATION" }
) {
  const textes = {
    COMMENTAIRE: { sujet: "commentaire sur une ligne", titre: "💬 Nouveau commentaire", action: "a commenté la ligne", suite: "Vous pouvez répondre depuis la fiche du budget." },
    REPONSE: { sujet: "réponse sur une ligne", titre: "💬 Nouvelle réponse", action: "a répondu sur la ligne", suite: "Vous pouvez répondre depuis la fiche du budget." },
    DEMANDE_MODIFICATION: {
      sujet: "demande de modification d'une ligne",
      titre: "✋ Demande de modification",
      action: "demande à modifier la ligne",
      suite: "Pour l'accepter, le valideur ou le comptable renvoie la ligne en correction depuis la fiche du budget ; sinon, répondez dans la discussion.",
    },
  }[opts.nature];
  await notifierLigne(opts.nature === "DEMANDE_MODIFICATION" ? "LIGNE_MODIFICATION_DEMANDEE" : "COMMENTAIRE_LIGNE", demande, opts.ligneId, {
    acteur: opts.acteur.email,
    subject: `Budget ${demande.numero} : ${textes.sujet}`,
    title: textes.titre,
    intro: `<strong>${nomActeur(opts.acteur)}</strong> ${textes.action} « ${escapeHtml(opts.designation)} » :<br/><em>${escapeHtml(opts.contenu)}</em><br/>${textes.suite}`,
  });
}

/**
 * Budget rejeté → demandeur, responsable, personnes concernées par ses lignes, comptables et valideurs.
 * Un budget collectif revient en préparation : chaque département corrige ses lignes.
 */
export async function sendDemandeRejeteeNotification(demande: DemandeBudgetForEmail, acteur: ActeurBudget) {
  const suite =
    demande.statut === "EN_PREPARATION"
      ? " Il revient en préparation : chaque département corrige ses lignes, puis le comptable le soumet à nouveau."
      : "";
  await notifierBudgetEntier("BUDGET_REJETE", demande, acteur.email, () => ({
    subject: `Demande de budget ${demande.numero} rejetée`,
    title: "❌ Demande de budget rejetée",
    intro: `La demande de budget <strong>${escapeHtml(demande.numero)}</strong> a été rejetée.${suite}`,
    footer: demande.rejectionReason ? `Motif du rejet : ${escapeHtml(demande.rejectionReason)}` : undefined,
  }));
}

// ── Nouvelle ligne demandée sur un budget soumis ou validé ───────────────────────────────────

interface DemandeLigneNotifiee {
  designation: string;
  montant: unknown;
  motif: string;
  departementId: string;
  demandeParEmail: string;
  demandeParNom: string | null;
}

/** Participants d'une ligne demandée, pas encore créée : comme si elle était au budget. */
const participantsDemandeLigne = async (demande: DemandeBudgetForEmail, d: DemandeLigneNotifiee, acteur: string) => {
  const ligne: LigneVisible = { departementId: d.departementId, ajouteeParEmail: d.demandeParEmail };
  return participantsLigne(demande, ligne, { acteur, plafond: await plafondDelegue() });
};

/** Demande d'ajout d'une ligne → comptables et valideurs (à décider), personnes concernées. */
export async function sendDemandeLigneNotification(demande: DemandeBudgetForEmail, d: DemandeLigneNotifiee) {
  const to = await participantsDemandeLigne(demande, d, d.demandeParEmail);
  if (to.length === 0) return;
  await notifierBudget("LIGNE_AJOUT_DEMANDE", { ...demande, lignes: [] }, {
    to,
    partiel: true,
    ancre: "demandes=1",
    subject: `Budget ${demande.numero} : nouvelle ligne demandée`,
    title: "➕ Nouvelle ligne demandée",
    intro: `<strong>${escapeHtml(d.demandeParNom || d.demandeParEmail)}</strong> demande d'ajouter la ligne « ${escapeHtml(d.designation)} » (<strong>${fmt(Number(d.montant))}</strong>) :<br/><em>${escapeHtml(d.motif)}</em><br/>Le comptable ou l'administrateur accepte ou refuse cette demande depuis la fiche du budget.`,
  });
}

/** Réponse à une demande de ligne : refusée, ajoutée (montant à accorder) ou ajoutée et accordée. */
export async function sendDemandeLigneDecisionNotification(
  demande: DemandeBudgetForEmail,
  d: DemandeLigneNotifiee,
  opts: { acteur: ActeurBudget; ligneId: string | null; accordee: boolean; motifRefus?: string | null; aSigner: boolean }
) {
  const to = await participantsDemandeLigne(demande, d, opts.acteur.email);
  if (to.length === 0) return;
  const ligne = demande.lignes.find((l) => l.id === opts.ligneId);
  const suite = opts.accordee
    ? ` et en a accordé le montant.${opts.aSigner ? SUITE_LIGNE_A_SIGNER : " Elle est utilisable."}`
    : ". Le valideur du budget doit maintenant en accorder le montant.";
  await notifierBudget("LIGNE_AJOUT_DECIDE", { ...demande, lignes: ligne ? [ligne] : [] }, {
    to,
    partiel: true,
    ancre: ligne ? `ligne=${ligne.id}` : "demandes=1",
    subject: `Budget ${demande.numero} : nouvelle ligne ${ligne ? (opts.accordee ? "ajoutée et accordée" : "ajoutée, à valider") : "refusée"}`,
    title: ligne ? "✅ Nouvelle ligne ajoutée" : "❌ Nouvelle ligne refusée",
    intro: ligne
      ? `<strong>${nomActeur(opts.acteur)}</strong> a ajouté la ligne « ${escapeHtml(d.designation)} » (${fmt(Number(d.montant))})${suite}`
      : `<strong>${nomActeur(opts.acteur)}</strong> a refusé d'ajouter la ligne « ${escapeHtml(d.designation)} » (${fmt(Number(d.montant))}).`,
    footer: !ligne && opts.motifRefus ? `Motif du refus : ${escapeHtml(opts.motifRefus)}` : undefined,
  });
}

const SUITE_LIGNE_A_SIGNER =
  " Avant toute dépense sur cette ligne, le budget à jour doit être imprimé, signé par la Direction générale et son scan joint. Les autres lignes restent utilisables.";

/** Une ligne ajoutée sur demande vient d'être accordée par le valideur (après son ajout). */
export async function sendLigneAjouteeAccordeeNotification(
  demande: DemandeBudgetForEmail,
  opts: { acteur: ActeurBudget; ligneId: string; designation: string; accorde: number; motif?: string; aSigner: boolean }
) {
  await notifierLigne("LIGNE_AJOUT_DECIDE", demande, opts.ligneId, {
    acteur: opts.acteur.email,
    subject: `Budget ${demande.numero} : ligne ajoutée accordée`,
    title: "✅ Ligne ajoutée accordée",
    intro: `<strong>${nomActeur(opts.acteur)}</strong> a accordé <strong>${fmt(opts.accorde)}</strong> pour la ligne ajoutée « ${escapeHtml(opts.designation)} ».${opts.motif ? `<br/><em>${escapeHtml(opts.motif)}</em><br/>` : ""}${opts.aSigner ? SUITE_LIGNE_A_SIGNER : " Elle est utilisable."}`,
  });
}

export interface JustificatifManquant {
  demandeId: string;
  numero: string;
  designation: string;
  nomReceveur: string;
  montant: number;
  dateDepense: Date;
  echeance: Date;
  enRetard: boolean;
  caisse: string;
  enregistrePar: string;
  motifSansJustificatif: string | null;
}

/**
 * État du soir (procédure de paiement, section 7) : liste des dépenses de budget sans
 * justificatif, les dépenses en retard (24 h ouvrées dépassées) en rouge et en tête.
 * Destinataires : la DG (droit « valider les budgets mensuels »), comptables en copie.
 */
export async function sendJustificatifsManquantsNotification(items: JustificatifManquant[]) {
  if (items.length === 0) return { envoye: false, destinataires: 0 };
  const [dg, comptables] = await Promise.all([
    getBudgetRecipients("canValidateBudgetMensuel"),
    getBudgetRecipients("canPayBudget"),
  ]);
  if (dg.length === 0) return { envoye: false, destinataires: 0 };
  const cc = comptables.filter((e) => !dg.includes(e));

  const enRetard = items.filter((i) => i.enRetard);
  const dateFr = (d: Date) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Africa/Porto-Novo" }).format(d);
  const dateHeureFr = (d: Date) =>
    new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Porto-Novo" }).format(d);

  const lignes = items
    .map(
      (i, idx) => `
        <tr style="background:${i.enRetard ? "#fef2f2" : idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
          <td style="padding:8px 10px;border-bottom:1px solid #eef0f3;font-size:12px;white-space:nowrap;">
            <a href="${getAppUrl()}/budget/demandes/${i.demandeId}" style="color:#4f46e5;text-decoration:none;font-weight:700;">${escapeHtml(i.numero)}</a>
          </td>
          <td style="padding:8px 10px;border-bottom:1px solid #eef0f3;font-size:12px;color:#1f2937;">
            ${escapeHtml(i.designation)}<br/><span style="color:#64748b;">${escapeHtml(i.nomReceveur)} · ${escapeHtml(i.caisse)}</span>
            ${i.motifSansJustificatif ? `<br/><span style="color:#64748b;font-style:italic;">Motif déclaré : ${escapeHtml(i.motifSansJustificatif)}</span>` : ""}
          </td>
          <td style="padding:8px 10px;border-bottom:1px solid #eef0f3;font-size:12px;text-align:right;white-space:nowrap;">${nf(i.montant)} XOF</td>
          <td style="padding:8px 10px;border-bottom:1px solid #eef0f3;font-size:12px;white-space:nowrap;color:${i.enRetard ? "#b91c1c" : "#334155"};font-weight:${i.enRetard ? 700 : 400};">
            ${i.enRetard ? "En retard" : "Attendu"}<br/><span style="font-weight:400;">${i.enRetard ? "depuis" : "avant"} le ${dateHeureFr(i.echeance)}</span>
          </td>
        </tr>`
    )
    .join("");

  const total = items.reduce((s, i) => s + i.montant, 0);
  const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f4f6f8;padding:32px 0;">
    <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.06);">
      <div style="background:#0f172a;padding:24px 28px;">
        <p style="margin:0;color:#94a3b8;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">État du soir &middot; Réseaupub</p>
        <h1 style="margin:8px 0 0;color:#ffffff;font-size:20px;">Justificatifs manquants — ${dateFr(new Date())}</h1>
      </div>
      <div style="padding:24px 28px;">
        <p style="margin:0 0 18px;color:#334155;font-size:14px;line-height:1.5;">
          <strong>${items.length}</strong> dépense(s) de budget n'ont pas encore de justificatif, pour <strong>${nf(total)} XOF</strong>.
          ${enRetard.length > 0 ? `<br/><span style="color:#b91c1c;font-weight:700;">${enRetard.length} sont en retard</span> (justificatif attendu sous 24 h ouvrées).` : ""}
        </p>
        <table style="width:100%;border-collapse:collapse;border:1px solid #eef0f3;">
          <thead>
            <tr style="background:#0f172a;">
              <th style="padding:8px 10px;text-align:left;color:#ffffff;font-size:11px;text-transform:uppercase;">Budget</th>
              <th style="padding:8px 10px;text-align:left;color:#ffffff;font-size:11px;text-transform:uppercase;">Dépense</th>
              <th style="padding:8px 10px;text-align:right;color:#ffffff;font-size:11px;text-transform:uppercase;">Montant</th>
              <th style="padding:8px 10px;text-align:left;color:#ffffff;font-size:11px;text-transform:uppercase;">Justificatif</th>
            </tr>
          </thead>
          <tbody>${lignes}</tbody>
        </table>
        <div style="margin-top:22px;text-align:center;">
          <a href="${getAppUrl()}/budget/demandes" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;padding:10px 22px;border-radius:8px;font-size:13px;font-weight:700;">Ouvrir les budgets</a>
        </div>
      </div>
      <div style="padding:14px 28px;background:#f8fafc;border-top:1px solid #eef0f3;">
        <p style="margin:0;color:#94a3b8;font-size:11px;text-align:center;">Envoi automatique chaque soir &mdash; Réseaupub</p>
      </div>
    </div>
  </div>`;

  await notifier("ETAT_DU_SOIR", {
    to: dg,
    cc: cc.length > 0 ? cc : undefined,
    subject: `Justificatifs manquants : ${items.length} dépense(s)${enRetard.length > 0 ? `, dont ${enRetard.length} en retard` : ""}`,
    html,
    message: `${items.length} dépense(s) de budget sans justificatif, dont ${enRetard.length} en retard (plus de 24 h ouvrées).`,
    lien: "/budget/demandes?sansJustificatif=1",
  });
  return { envoye: true, destinataires: dg.length + cc.length };
}
