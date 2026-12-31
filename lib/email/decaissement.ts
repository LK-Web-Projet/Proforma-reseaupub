/**
 * Notifications des décaissements (docs/plan-decaissements-budget.md) : e-mail et cloche, selon le
 * canal choisi dans Paramètres → Notifications. Jamais à la personne qui vient d'agir.
 */
import prisma from "@/lib/prisma";
import { escapeHtml } from "./sendEmail";
import { notifier, texteBrut } from "@/lib/notifications/notifier";
import type { EvenementNotification } from "@/lib/notifications/evenements";
import { getBudgetRecipients } from "@/lib/budgetDestinataires";
import { PAYEUR_POSSIBLE } from "@/lib/decaissements/payeurs";

function getAppUrl() {
  return process.env.NEXT_PUBLIC_APP_URL || "https://proforma.reseaupub.com";
}

const fcfa = (n: unknown) => `${new Intl.NumberFormat("fr-FR").format(Number(n))} FCFA`;

/** Avertissement ⚠ (jamais un blocage, décision du 30/12/2026). */
const AVERTISSEMENT_RETENUE = '<span style="color:#b45309;">⚠ Sans preuve, ce montant pourra être retenu sur votre rémunération de fin de mois.</span>';

/** Décaissement tel qu'il est présenté dans les notifications. */
export interface DecaissementPourEmail {
  id: string;
  numero: string;
  montant: unknown;
  objet: string;
  beneficiaireNom: string;
  horsBudget: boolean;
  raisonHorsBudget: string | null;
  demandeParEmail: string;
  demandeParNom: string | null;
  departementId: string | null;
  bloquee: boolean;
  departement?: { nom: string } | null;
  ligne?: { designation: string } | null;
  demandeBudget?: { numero: string; requesterEmail: string } | null;
}

/** Lien de l'écran des décaissements (onglet utile au destinataire). */
const lienDecaissements = (onglet: string) => `/budget/decaissements?onglet=${onglet}`;

function html(opts: { titre: string; intro: string; d: DecaissementPourEmail; lien: string }) {
  const { d } = opts;
  const lignes: [string, string][] = [
    ["N°", escapeHtml(d.numero)],
    ["Montant", `<strong>${fcfa(d.montant)}</strong>`],
    ["Objet", escapeHtml(d.objet)],
    ["Bénéficiaire", escapeHtml(d.beneficiaireNom)],
    ["Demandeur", escapeHtml(d.demandeParNom || d.demandeParEmail)],
    d.horsBudget
      ? ["Imputation", `Hors budget${d.departement ? ` — ${escapeHtml(d.departement.nom)}` : ""}`]
      : ["Imputation", `${escapeHtml(d.ligne?.designation ?? "")}${d.demandeBudget ? ` (budget ${escapeHtml(d.demandeBudget.numero)})` : ""}`],
  ];
  if (d.horsBudget && d.raisonHorsBudget) lignes.push(["Pourquoi hors budget", escapeHtml(d.raisonHorsBudget)]);
  return `
  <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f4f6f8;padding:32px 0;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.06);">
      <div style="background:#0f172a;padding:26px 30px;">
        <p style="margin:0;color:#94a3b8;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">Décaissements &middot; Réseaupub</p>
        <h1 style="margin:8px 0 0;color:#ffffff;font-size:21px;">${opts.titre}</h1>
      </div>
      <div style="padding:26px 30px;">
        <p style="margin:0 0 20px;color:#334155;font-size:14px;line-height:1.5;">${opts.intro}</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:22px;">
          ${lignes
            .map(
              ([k, v]) => `<tr>
            <td style="padding:5px 0;color:#64748b;font-size:11px;font-weight:700;text-transform:uppercase;width:160px;vertical-align:top;">${k}</td>
            <td style="padding:5px 0;color:#0f172a;font-size:13px;">${v}</td>
          </tr>`
            )
            .join("")}
        </table>
        <a href="${getAppUrl()}${opts.lien}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-size:13px;font-weight:600;">Ouvrir les décaissements</a>
      </div>
    </div>
  </div>`;
}

async function envoyer(evenement: EvenementNotification, to: string[], acteur: string, opts: { sujet: string; titre: string; intro: string; d: DecaissementPourEmail; lien: string }) {
  const destinataires = Array.from(new Set(to.map((e) => e.toLowerCase()))).filter((e) => e && e !== acteur.toLowerCase());
  if (destinataires.length === 0) return;
  await notifier(evenement, {
    to: destinataires,
    subject: opts.sujet,
    html: html(opts),
    message: texteBrut(`${opts.intro} — ${opts.d.numero}, ${fcfa(opts.d.montant)} : ${opts.d.objet}`),
    lien: opts.lien,
  });
}

/** Responsables (actifs) du département. */
async function responsablesDuDepartement(departementId: string | null): Promise<string[]> {
  if (!departementId) return [];
  const liens = await prisma.utilisateurDepartement.findMany({
    where: { departementId, responsable: true, user: { active: true } },
    select: { user: { select: { email: true } } },
  });
  return liens.map((l) => l.user.email);
}

/** Administrateurs au sens des décaissements hors budget : direction ou gestion des comptes. */
export async function administrateursDecaissement(): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { active: true, role: { OR: [{ canValidateBudgetMensuel: true }, { canManageUsers: true }] } },
    select: { email: true },
  });
  return users.map((u) => u.email);
}

/** Demande sur une ligne de budget → comptables, responsable du département, demandeur du budget. */
export async function notifierDecaissementDemande(d: DecaissementPourEmail, acteur: string) {
  const [comptables, responsables] = await Promise.all([getBudgetRecipients("canPayBudget"), responsablesDuDepartement(d.departementId)]);
  const nom = escapeHtml(d.demandeParNom || d.demandeParEmail);
  await envoyer("DECAISSEMENT_DEMANDE", [...comptables, ...responsables, ...(d.demandeBudget ? [d.demandeBudget.requesterEmail] : [])], acteur, {
    sujet: `Décaissement demandé : ${d.numero} (${fcfa(d.montant)})`,
    titre: "Décaissement demandé",
    intro: `<strong>${nom}</strong> demande un décaissement de <strong>${fcfa(d.montant)}</strong> sur la ligne « ${escapeHtml(d.ligne?.designation ?? "")} ». Le comptable choisit le moyen de paiement et la caisse.`,
    d,
    lien: lienDecaissements("a-orienter"),
  });
}

/** Demande hors budget → comptables, administrateurs et responsable du département : à valider. */
export async function notifierDecaissementHorsBudget(d: DecaissementPourEmail, acteur: string) {
  const [comptables, admins, responsables] = await Promise.all([getBudgetRecipients("canPayBudget"), administrateursDecaissement(), responsablesDuDepartement(d.departementId)]);
  const nom = escapeHtml(d.demandeParNom || d.demandeParEmail);
  await envoyer("DECAISSEMENT_HORS_BUDGET_A_VALIDER", [...comptables, ...admins, ...responsables], acteur, {
    sujet: `Décaissement hors budget à valider : ${d.numero} (${fcfa(d.montant)})`,
    titre: "Décaissement hors budget à valider",
    intro: `<strong>${nom}</strong> demande un décaissement <strong>hors budget</strong> de <strong>${fcfa(d.montant)}</strong>. Il doit être validé par le comptable ou un administrateur avant d'être payé.`,
    d,
    lien: lienDecaissements("a-valider"),
  });
}

// ── Étape 3 : validation, orientation, refus, paiement, preuve refusée ───────────────────────

/** Décaissement relu après une action, avec ce qu'il faut pour les notifications. */
export async function chargerDecaissementPourEmail(id: string) {
  return prisma.decaissementBudget.findUniqueOrThrow({
    where: { id },
    include: {
      ligne: { select: { designation: true } },
      departement: { select: { nom: true } },
      demandeBudget: { select: { numero: true, requesterEmail: true } },
      cashRegister: { select: { name: true } },
      moyenPaiement: { select: { nom: true } },
      fournisseur: { select: { entreprise: true } },
    },
  });
}
type DecaissementCharge = Awaited<ReturnType<typeof chargerDecaissementPourEmail>>;

/** Personnes autorisées à payer sur la caisse (Finance → Caisses), actives et avec le droit d'écrire au journal. */
async function payeursDeLaCaisse(cashRegisterId: number | null): Promise<string[]> {
  if (cashRegisterId === null) return [];
  const liens = await prisma.caissePayeur.findMany({ where: { cashRegisterId, user: PAYEUR_POSSIBLE }, select: { user: { select: { email: true } } } });
  return liens.map((l) => l.user.email);
}

/**
 * Hors budget validé. Par le comptable en orientant (validation et envoi à la caisse en une fois) : les
 * administrateurs sont prévenus, pour
 * information. Par un administrateur (validation seule) : les comptables (à orienter) et le demandeur.
 */
export async function notifierDecaissementValide(d: DecaissementCharge, acteur: string, parComptable: boolean) {
  const qui = escapeHtml(d.valideParNom || acteur);
  if (parComptable) {
    await envoyer("DECAISSEMENT_HORS_BUDGET_VALIDE", await administrateursDecaissement(), acteur, {
      sujet: `Hors budget validé et envoyé à la caisse : ${d.numero} (${fcfa(d.montant)})`,
      titre: "Décaissement hors budget validé",
      intro: `Pour information : <strong>${qui}</strong> a validé ce décaissement hors budget et l'a envoyé à la caisse.`,
      d,
      lien: lienDecaissements("historique"),
    });
    return;
  }
  await envoyer("DECAISSEMENT_HORS_BUDGET_VALIDE", [...(await getBudgetRecipients("canPayBudget")), d.demandeParEmail], acteur, {
    sujet: `Hors budget validé : ${d.numero} (${fcfa(d.montant)})`,
    titre: "Décaissement hors budget validé",
    intro: `<strong>${qui}</strong> a validé ce décaissement hors budget. Le comptable choisit maintenant le moyen de paiement et la caisse.`,
    d,
    lien: lienDecaissements("a-orienter"),
  });
}

/** Envoyé à la caisse → personnes autorisées sur la caisse (à défaut, les comptables). */
export async function notifierDecaissementAPayer(d: DecaissementCharge, acteur: string) {
  const payeurs = await payeursDeLaCaisse(d.cashRegisterId);
  const to = payeurs.length > 0 ? payeurs : await getBudgetRecipients("canPayBudget");
  await envoyer("DECAISSEMENT_A_PAYER", to, acteur, {
    sujet: `Décaissement à payer : ${d.numero} (${fcfa(d.montant)})`,
    titre: "Décaissement à payer",
    intro: `À payer à <strong>${escapeHtml(d.beneficiaireNom)}</strong> : <strong>${fcfa(d.montant)}</strong> par ${escapeHtml(d.moyenPaiement?.nom ?? d.modePaiement ?? "—")}, sur la caisse « ${escapeHtml(d.cashRegister?.name ?? "—")} ».${d.noteOrientation ? ` Note du comptable : ${escapeHtml(d.noteOrientation)}` : ""}`,
    d,
    lien: lienDecaissements("a-payer"),
  });
}

/** Refusé → demandeur. */
export async function notifierDecaissementRefuse(d: DecaissementCharge, acteur: string) {
  await envoyer("DECAISSEMENT_REFUSE", [d.demandeParEmail], acteur, {
    sujet: `Décaissement refusé : ${d.numero}`,
    titre: "Décaissement refusé",
    intro: `Votre demande a été refusée. Motif : <strong>${escapeHtml(d.motifRefus ?? "—")}</strong>.${d.horsBudget ? "" : " Le montant réservé redevient disponible sur la ligne."}`,
    d,
    lien: lienDecaissements("mes"),
  });
}

/** Payé → demandeur et responsable du département : preuve attendue (sauf si déjà jointe). */
export async function notifierDecaissementPaye(d: DecaissementCharge, acteur: string) {
  const justifie = d.statut === "JUSTIFIEE";
  await envoyer("DECAISSEMENT_PAYE", [d.demandeParEmail, ...(await responsablesDuDepartement(d.departementId))], acteur, {
    sujet: `Décaissement payé${justifie ? "" : ", preuve attendue"} : ${d.numero} (${fcfa(d.montant)})`,
    titre: justifie ? "Décaissement payé" : "Décaissement payé : preuve attendue",
    intro: `<strong>${fcfa(d.montant)}</strong> payés à <strong>${escapeHtml(d.beneficiaireNom)}</strong> par ${escapeHtml(d.payeParNom || acteur)}${d.referencePaiement ? ` (réf. ${escapeHtml(d.referencePaiement)})` : ""}.${
      justifie
        ? " La preuve est déjà jointe."
        : d.factureAttendue
          ? ` Joignez la facture de ${escapeHtml(d.fournisseur?.entreprise ?? "du prestataire")} dès qu'elle arrive (relance tous les 3 jours ouvrés). ${AVERTISSEMENT_RETENUE}`
          : ` Joignez la preuve (facture, reçu) dans les 24 h ouvrées. ${AVERTISSEMENT_RETENUE}`
    }`,
    d,
    lien: lienDecaissements("mes"),
  });
}

/** Preuve refusée → demandeur et payeur. */
export async function notifierPreuveDecaissementRefusee(d: DecaissementCharge, acteur: string) {
  await envoyer("DECAISSEMENT_PREUVE_REFUSEE", [d.demandeParEmail, ...(d.payeParEmail ? [d.payeParEmail] : [])], acteur, {
    sujet: `Preuve refusée : ${d.numero}`,
    titre: "Preuve refusée",
    intro: `La preuve jointe a été refusée. Motif : <strong>${escapeHtml(d.motifPreuveRefusee ?? "—")}</strong>. Joignez une nouvelle preuve.`,
    d,
    lien: lienDecaissements("mes"),
  });
}

// ── Étape 4 : relances (minuterie interne) et retour de reliquat ─────────────────────────────

/** Rappel 24 h ouvrées sans preuve → demandeur et payeur. */
export async function notifierRappelPreuve(d: DecaissementCharge) {
  await envoyer("DECAISSEMENT_RAPPEL_PREUVE", [d.demandeParEmail, ...(d.payeParEmail ? [d.payeParEmail] : [])], "", {
    sujet: `Rappel : preuve attendue pour ${d.numero} (${fcfa(d.montant)})`,
    titre: "Rappel : preuve attendue",
    intro: `Le décaissement payé à <strong>${escapeHtml(d.beneficiaireNom)}</strong> attend toujours sa preuve (facture, reçu). Joignez-la depuis « Mes demandes ». ${AVERTISSEMENT_RETENUE}`,
    d,
    lien: lienDecaissements("mes"),
  });
}

/** Preuve en retard (72 h ouvrées) → comptables, demandeur et payeur. */
export async function notifierPreuveEnRetard(d: DecaissementCharge) {
  const comptables = await getBudgetRecipients("canPayBudget");
  await envoyer("DECAISSEMENT_PREUVE_EN_RETARD", [...comptables, d.demandeParEmail, ...(d.payeParEmail ? [d.payeParEmail] : [])], "", {
    sujet: `⚠ Preuve en retard : ${d.numero} (${fcfa(d.montant)})`,
    titre: "⚠ Preuve en retard",
    intro: `Le décaissement payé à <strong>${escapeHtml(d.beneficiaireNom)}</strong> est sans preuve depuis plus de 72 h ouvrées. ${AVERTISSEMENT_RETENUE}`,
    d,
    lien: lienDecaissements("en-retard"),
  });
}

/** Facture du prestataire toujours attendue (tous les 3 jours ouvrés) → demandeur, payeur, comptables. */
export async function notifierRelanceFacture(d: DecaissementCharge) {
  const comptables = await getBudgetRecipients("canPayBudget");
  const prestataire = escapeHtml(d.fournisseur?.entreprise ?? d.beneficiaireNom);
  await envoyer("DECAISSEMENT_FACTURE_ATTENDUE", [d.demandeParEmail, ...(d.payeParEmail ? [d.payeParEmail] : []), ...comptables], "", {
    sujet: `Facture attendue : ${prestataire} — ${d.numero} (${fcfa(d.montant)})`,
    titre: "Facture du prestataire attendue",
    intro: `<strong>${prestataire}</strong> a été payé sur devis : sa facture n'est pas encore jointe. Récupérez-la et joignez-la (« Joindre la facture »). <span style="color:#b45309;">⚠ Sans facture, ce montant pourra être retenu sur votre rémunération de fin de mois.</span>`,
    d,
    lien: lienDecaissements("mes"),
  });
}

/** Reliquat rendu à la caisse → demandeur (reçu) et comptables. */
export async function notifierReliquatRendu(d: DecaissementCharge, acteur: string) {
  const comptables = await getBudgetRecipients("canPayBudget");
  await envoyer("DECAISSEMENT_RELIQUAT", [d.demandeParEmail, ...comptables], acteur, {
    sujet: `Reliquat rendu : ${fcfa(d.montantReliquat)} — ${d.numero}`,
    titre: "Reliquat rendu à la caisse",
    intro: `<strong>${fcfa(d.montantReliquat)}</strong> ont été rendus à la caisse${d.cashRegister ? ` « ${escapeHtml(d.cashRegister.name)} »` : ""} (reçus par ${escapeHtml(d.reliquatParNom || acteur)}).${d.horsBudget ? "" : " La ligne du budget récupère ce montant."}`,
    d,
    lien: lienDecaissements("mes"),
  });
}

