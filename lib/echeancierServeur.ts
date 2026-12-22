import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getBudgetRecipients } from "@/lib/budgetDestinataires";
import { escapeHtml } from "@/lib/email/sendEmail";
import { notifier, texteBrut } from "@/lib/notifications/notifier";
import { journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { fcfa } from "@/lib/proformaHistorique";
import { numeroAvecVersion } from "@/lib/proformaVersion";
import { versFcfa } from "@/lib/devises";
import { jourBenin } from "@/lib/cloturePeriode";
import { libelleJour, lireJour } from "@/lib/validiteProforma";
import { calculerEcheancier, lireEcheancier, PERIODES_ATTENDUES, type ClePeriode, type ClientAttendu, type Echeance, type EncaissementsAttendus, type TrancheCalculee } from "@/lib/echeancier";

type Db = Prisma.TransactionClient;

/** Remplace l'échéancier d'une proforma (dans la transaction de la création ou de la modification). */
export async function enregistrerEcheancier(db: Db, invoiceId: string, e: Echeance[]) {
  await db.echeanceProforma.deleteMany({ where: { invoiceId } });
  await db.echeanceProforma.createMany({
    data: e.map((t, i) => ({
      invoiceId,
      ordre: i + 1,
      libelle: t.libelle,
      pourcentage: t.pourcentage,
      type: t.type,
      jours: t.type === "DATE_FIXE" ? 0 : t.jours,
      dateFixe: t.type === "DATE_FIXE" ? lireJour(t.dateFixe) : null,
    })),
  });
}

/** Proformas acceptées avec un reste à payer, et leurs tranches calculées. */
async function tranchesDues(db: Db, portee: Prisma.InvoiceWhereInput | null, maintenant: Date) {
  const where: Prisma.InvoiceWhereInput = { statut: { in: ["Valider", "Payer"] }, resteAPayer: { gt: 0 } };
  const proformas = await db.invoice.findMany({
    where: portee ? { AND: [where, portee] } : where,
    select: {
      id: true, numero: true, version: true, objet: true, devise: true, statut: true, totalTTC: true, resteAPayer: true,
      dateValidation: true, dateFinPrestation: true,
      client: { select: { id: true, nom: true } },
      echeances: { orderBy: { ordre: "asc" } },
    },
  });
  return proformas.map((p) => ({ p, tranches: calculerEcheancier(lireEcheancier(p.echeances), p, maintenant) }));
}

// ─── Encaissements attendus (Rapports) ──────────────────────────────────────────────────────────

function periodeDe(t: TrancheCalculee, aujourdhui: string): ClePeriode {
  if (t.statut === "EN_RETARD") return "retard";
  if (!t.date) return "aPreciser";
  const jours = Math.round((t.date.getTime() - Date.parse(`${aujourdhui}T00:00:00Z`)) / 86_400_000);
  return jours <= 30 ? "j30" : jours <= 60 ? "j60" : jours <= 90 ? "j90" : "plus";
}

/** Ce qui doit rentrer (en FCFA), client par client : en retard, à 30 / 60 / 90 jours, au-delà, date à préciser. */
export async function encaissementsAttendus(db: Db, portee: Prisma.InvoiceWhereInput | null = null, maintenant = new Date()): Promise<EncaissementsAttendus> {
  const aujourdhui = jourBenin(maintenant);
  const vide = () => Object.fromEntries(PERIODES_ATTENDUES.map((x) => [x.cle, 0])) as Record<ClePeriode, number>;
  const parClient = new Map<string, ClientAttendu>();
  const totaux = { ...vide(), total: 0 };
  for (const { p, tranches } of await tranchesDues(db, portee, maintenant)) {
    for (const t of tranches) {
      if (t.statut === "PAYEE" || t.reste <= 0) continue;
      const reste = Math.round(versFcfa(t.reste, p.devise));
      const periode = periodeDe(t, aujourdhui);
      const c = parClient.get(p.client.id) ?? { id: p.client.id, nom: p.client.nom, total: 0, tranches: [], ...vide() };
      c.tranches.push({
        proformaId: p.id, numero: numeroAvecVersion(p.numero, p.version), objet: p.objet, libelle: t.libelle,
        echeance: t.date ? libelleJour(t.date) : "à préciser", date: t.date ? jourBenin(t.date) : null, joursRetard: t.joursRetard, reste, periode,
      });
      c[periode] += reste;
      c.total += reste;
      totaux[periode] += reste;
      totaux.total += reste;
      parClient.set(p.client.id, c);
    }
  }
  const clients = [...parClient.values()].sort((a, b) => b.retard - a.retard || b.total - a.total);
  for (const c of clients) c.tranches.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  return { dateArret: aujourdhui, clients, totaux };
}

// ─── Alerte du matin : tranches en retard ───────────────────────────────────────────────────────

/**
 * Tâche du matin (jours ouvrés, 8 h) : les tranches d'échéancier passées en retard et pas encore
 * signalées sont envoyées en UNE notification aux comptables et à la direction, puis marquées
 * (retardNotifieAt) pour ne pas revenir chaque jour. Le rouge reste affiché à l'écran.
 */
export async function notifierEcheancesEnRetard(maintenant: Date = new Date()): Promise<string> {
  const dues = await tranchesDues(prisma, null, maintenant);
  const aSignaler = dues.flatMap(({ p, tranches }) =>
    tranches
      .map((t, i) => ({ p, t, ligne: p.echeances.find((e) => e.ordre === i + 1) }))
      .filter((x) => x.t.statut === "EN_RETARD" && x.ligne && !x.ligne.retardNotifieAt)
  );
  if (aSignaler.length === 0) return "aucune échéance client en retard";
  aSignaler.sort((a, b) => b.t.joursRetard - a.t.joursRetard);

  const [comptables, direction] = await Promise.all([getBudgetRecipients("canPayBudget"), getBudgetRecipients("canValidateBudgetMensuel")]);
  const to = Array.from(new Set([...comptables, ...direction].map((e) => e.toLowerCase())));
  if (to.length > 0) {
    const total = aSignaler.reduce((s, x) => s + versFcfa(x.t.reste, x.p.devise), 0);
    const lignes = aSignaler
      .map(
        ({ p, t }, i) => `
        <tr style="background:${i % 2 === 0 ? "#ffffff" : "#fef2f2"};">
          <td style="padding:9px 12px;border-bottom:1px solid #fee2e2;font-size:13px;color:#1f2937;">${escapeHtml(p.client.nom)}<br><span style="color:#64748b;font-size:11px;">${escapeHtml(numeroAvecVersion(p.numero, p.version))} · ${escapeHtml(p.objet)}</span></td>
          <td style="padding:9px 12px;border-bottom:1px solid #fee2e2;font-size:13px;color:#1f2937;">${escapeHtml(t.libelle)}</td>
          <td style="padding:9px 12px;border-bottom:1px solid #fee2e2;font-size:13px;color:#b91c1c;font-weight:700;white-space:nowrap;">${t.date ? libelleJour(t.date) : ""}<br><span style="font-weight:400;font-size:11px;">${t.joursRetard} j de retard</span></td>
          <td style="padding:9px 12px;border-bottom:1px solid #fee2e2;font-size:13px;color:#1f2937;text-align:right;white-space:nowrap;">${fcfa(versFcfa(t.reste, p.devise))}</td>
        </tr>`
      )
      .join("");
    const premier = aSignaler[0];
    const intro =
      aSignaler.length === 1
        ? `La tranche « ${escapeHtml(premier.t.libelle)} » de la proforma ${escapeHtml(numeroAvecVersion(premier.p.numero, premier.p.version))} (${escapeHtml(premier.p.client.nom)}) est en retard : ${fcfa(versFcfa(premier.t.reste, premier.p.devise))} attendus.`
        : `${aSignaler.length} tranches d'échéancier client sont passées en retard (${fcfa(total)} attendus au total).`;
    const url = `${process.env.NEXT_PUBLIC_APP_URL || "https://proforma.reseaupub.com"}/dashboard/rapports/encaissements-attendus`;
    const html = `
  <div style="font-family:'Segoe UI',Arial,sans-serif;background:#f4f6f8;padding:32px 0;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.06);">
      <div style="background:#991b1b;padding:24px 30px;">
        <p style="margin:0;color:#fecaca;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700;">Proformas &middot; Réseaupub</p>
        <h1 style="margin:8px 0 0;color:#ffffff;font-size:21px;">⏰ Échéances clients en retard</h1>
      </div>
      <div style="padding:24px 30px;">
        <p style="margin:0 0 18px;color:#334155;font-size:14px;line-height:1.5;">${intro}</p>
        <table style="width:100%;border-collapse:collapse;border:1px solid #fee2e2;">
          <tr style="background:#fee2e2;">
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:#7f1d1d;text-transform:uppercase;">Client / proforma</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:#7f1d1d;text-transform:uppercase;">Tranche</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:#7f1d1d;text-transform:uppercase;">Échéance</th>
            <th style="padding:8px 12px;text-align:right;font-size:11px;color:#7f1d1d;text-transform:uppercase;">Attendu</th>
          </tr>
          ${lignes}
        </table>
        <p style="margin:22px 0 0;"><a href="${url}" style="display:inline-block;background:#b91c1c;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;font-weight:600;">Voir les encaissements attendus</a></p>
      </div>
    </div>
  </div>`;
    await notifier("PROFORMA_RELANCE_PAIEMENT", {
      to,
      subject:
        aSignaler.length === 1
          ? `Échéance en retard : proforma ${numeroAvecVersion(premier.p.numero, premier.p.version)} (${premier.p.client.nom})`
          : `${aSignaler.length} échéances clients en retard`,
      html,
      message: texteBrut(intro),
      lien: aSignaler.length === 1 ? `/facture/${premier.p.id}` : "/dashboard/rapports/encaissements-attendus",
    });
  }

  for (const { p, t, ligne } of aSignaler) {
    await prisma.echeanceProforma.update({ where: { id: ligne!.id }, data: { retardNotifieAt: maintenant } });
    await journaliserProforma(
      prisma,
      p.id,
      "RELANCE_NOTIFIEE",
      `Échéance en retard : « ${t.libelle} » due le ${t.date ? libelleJour(t.date) : "?"} — ${fcfa(versFcfa(t.reste, p.devise))} attendus ; comptables et direction prévenus`,
      { nom: "Système" },
      { echeanceId: ligne!.id, joursRetard: t.joursRetard }
    );
  }
  return `${aSignaler.length} échéance(s) client en retard notifiée(s)${to.length === 0 ? " (aucun destinataire)" : ""}`;
}
