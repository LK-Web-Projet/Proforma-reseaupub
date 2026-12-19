import type { EntrepriseConfig } from "@prisma/client";
import { creerDocument, fcfaPdf, jourPdf, montantEnLettres, nombrePdf } from "@/lib/pdf/gabarit";
import { TRANCHES, type BalanceAgee } from "@/lib/comptesTiers";
import type { ReleveCompte } from "@/lib/comptesTiersServeur";

const numeroDe = (prefixe: string, id: number, date: Date) => `${prefixe}-${date.getFullYear()}-${String(id).padStart(5, "0")}`;

export interface PieceCaisseData {
  id: number;
  type: "RECETTE" | "DEPENSE";
  date: Date;
  montant: number;
  libelle: string;
  caisse: string;
  moyen: string | null;
  reference: string | null;
  saisiPar: string | null;
  annulation: { id: number; motif: string | null } | null;
  /** Encaissement d'un client : le document est un reçu à lui remettre. */
  encaissement: { client: string; proforma: string; objet: string; nature: string | null; facture: string | null; total: string; reste: string } | null;
  beneficiaire: string | null;
  rattachement: string | null;
  categorie: string | null;
}

/** Reçu remis au client, ou pièce de caisse (décaissement / entrée) à signer. */
export async function pieceCaissePdf(entreprise: EntrepriseConfig, p: PieceCaisseData) {
  const recu = !!p.encaissement;
  const numero = numeroDe(recu ? "REC" : "PC", p.id, p.date);
  const doc = await creerDocument(entreprise, {
    titre: recu ? "Reçu de paiement" : p.type === "DEPENSE" ? "Pièce de caisse — Décaissement" : "Pièce de caisse — Entrée",
    numero,
    date: `Le ${jourPdf(p.date)}`,
  });
  if (p.annulation) {
    doc.paragraphe(`DOCUMENT ANNULÉ — contre-écriture n° ${p.annulation.id}${p.annulation.motif ? ` : ${p.annulation.motif}` : ""}`, { taille: 11, gras: true });
  }
  doc.montant(recu ? "Montant reçu" : p.type === "DEPENSE" ? "Montant versé" : "Montant entré", p.montant);
  if (p.encaissement) {
    const e = p.encaissement;
    doc.champs([
      ["Reçu de", e.client],
      ["Proforma", `${e.proforma} — ${e.objet}`],
      ["Nature du paiement", e.nature],
      ["Facture normalisée", e.facture],
      ["Moyen de paiement", p.moyen],
      ["Référence", p.reference],
      ["Caisse", p.caisse],
      ["Total de la proforma", e.total],
      ["Reste à payer à ce jour", e.reste],
    ]);
    doc.espace(6);
    doc.paragraphe("Ce reçu atteste du paiement. Il ne remplace pas la facture normalisée.", { gris: true, taille: 8 });
    doc.signatures([{ titre: "Le client" }, { titre: `Pour ${entreprise.nom}`, nom: p.saisiPar }]);
  } else {
    doc.champs([
      ["Libellé", p.libelle],
      ["Bénéficiaire", p.beneficiaire],
      ["Rattachement", p.rattachement],
      ["Catégorie", p.categorie],
      ["Moyen de paiement", p.moyen],
      ["Référence", p.reference],
      ["Caisse", p.caisse],
      ["Saisi par", p.saisiPar],
    ]);
    doc.signatures(
      p.type === "DEPENSE"
        ? [{ titre: "Le bénéficiaire", nom: p.beneficiaire }, { titre: "Le caissier" }, { titre: "Approuvé par" }]
        : [{ titre: "Le déposant" }, { titre: "Le caissier" }]
    );
  }
  return { octets: await doc.terminer(), nom: numero };
}

export interface ArreteCaisseData {
  id: number;
  caisse: string;
  date: Date;
  soldeTheorique: number;
  montantCompte: number;
  ecart: number;
  billets: Record<string, number> | null;
  commentaire: string | null;
  auteur: string;
  derniereEcritureId: number | null;
}

/** Procès-verbal d'arrêté de caisse. */
export async function arreteCaissePdf(entreprise: EntrepriseConfig, a: ArreteCaisseData) {
  const numero = numeroDe("ARR", a.id, a.date);
  const heure = a.date.toLocaleTimeString("fr-FR", { timeZone: "Africa/Porto-Novo", hour: "2-digit", minute: "2-digit" });
  const doc = await creerDocument(entreprise, { titre: "Arrêté de caisse", numero, date: `Le ${jourPdf(a.date)} à ${heure}`, sousTitre: a.caisse });
  const billets = Object.entries(a.billets ?? {}).map(([v, n]) => [Number(v), Number(n)]).filter(([, n]) => n > 0).sort((x, y) => y[0] - x[0]);
  if (billets.length > 0) {
    doc.titre("Argent compté");
    doc.tableau(
      [{ titre: "Billet ou pièce", part: 40 }, { titre: "Nombre", part: 25, droite: true }, { titre: "Montant (FCFA)", part: 35, droite: true }],
      billets.map(([v, n]) => ({ cellules: [nombrePdf(v), nombrePdf(n), nombrePdf(v * n)] })),
      ["Total compté", "", nombrePdf(a.montantCompte)]
    );
  }
  doc.titre("Comparaison avec l'application");
  doc.tableau(
    [{ titre: "", part: 60 }, { titre: "Montant (FCFA)", part: 40, droite: true }],
    [
      { cellules: [`Solde de l'application${a.derniereEcritureId ? ` (après l'écriture n° ${a.derniereEcritureId})` : ""}`, nombrePdf(a.soldeTheorique)] },
      { cellules: ["Montant compté", nombrePdf(a.montantCompte)] },
    ],
    [a.ecart === 0 ? "Écart" : a.ecart < 0 ? "Écart : il manque" : "Écart : en trop", nombrePdf(Math.abs(a.ecart))]
  );
  doc.paragraphe(`Arrêté à la somme de : ${montantEnLettres(a.montantCompte)}.`);
  if (a.commentaire) doc.champs([["Explication", a.commentaire]]);
  doc.champs([["Compté par", a.auteur]]);
  doc.signatures([{ titre: "Le caissier" }, { titre: "Le contrôleur" }]);
  return { octets: await doc.terminer(), nom: numero };
}

/** Relevé de compte d'un client ou d'un prestataire. */
export async function releveComptePdf(entreprise: EntrepriseConfig, type: "client" | "prestataire", r: ReleveCompte, periode: { du: Date | null; au: Date }) {
  const client = type === "client";
  const fin = jourPdf(periode.au);
  const doc = await creerDocument(entreprise, {
    titre: client ? "Relevé de compte client" : "Relevé de compte prestataire",
    sousTitre: periode.du ? `Du ${periode.du.toLocaleDateString("fr-FR", { timeZone: "UTC" })} au ${fin}` : `Jusqu'au ${fin}`,
  });
  doc.champs([[client ? "Client" : "Prestataire", r.nom], ...r.coordonnees]);
  const n = (x: number) => (Math.abs(x) < 0.005 ? "" : nombrePdf(x));
  doc.tableau(
    [
      { titre: "Date", part: 12 }, { titre: "Pièce", part: 19 }, { titre: "Libellé", part: 33 },
      { titre: client ? "Facturé" : "Payé", part: 12, droite: true },
      { titre: client ? "Payé" : "Facturé", part: 12, droite: true },
      { titre: "Solde", part: 12, droite: true },
    ],
    [
      ...(periode.du ? [{ cellules: ["", "", "Solde au début de la période", "", "", nombrePdf(r.soldeInitial)], fort: true }] : []),
      ...r.mouvements.map((m) => ({ cellules: [jourPdf(m.date), m.piece, m.libelle, n(m.debit), n(m.credit), nombrePdf(m.solde)] })),
    ],
    ["", "", "Total de la période", nombrePdf(r.totalDebit), nombrePdf(r.totalCredit), nombrePdf(r.soldeFinal)],
    "Aucun mouvement sur la période."
  );
  const s = Math.abs(r.soldeFinal);
  doc.montant(
    r.soldeFinal > 0.5 ? (client ? "Reste à payer par le client" : "Reste dû au prestataire") : r.soldeFinal < -0.5 ? (client ? "Trop-perçu du client" : "Avance versée, à déduire") : "Compte soldé",
    s,
    s > 0.5
  );
  doc.paragraphe("Montants en FCFA.", { gris: true, taille: 8 });
  return { octets: await doc.terminer(), nom: `Releve ${r.nom}` };
}

/** Créances clients ou dettes prestataires par ancienneté. */
export async function balanceAgeePdf(entreprise: EntrepriseConfig, b: BalanceAgee, detail: boolean) {
  const clients = b.type === "clients";
  const doc = await creerDocument(entreprise, {
    titre: clients ? "Ventes à percevoir par ancienneté" : "Dettes prestataires par ancienneté",
    sousTitre: `Situation au ${b.dateArret.split("-").reverse().join("/")} — montants en FCFA`,
    paysage: true,
  });
  const n = (x: number) => (x > 0.5 ? nombrePdf(x) : "");
  doc.tableau(
    [{ titre: clients ? "Client" : "Prestataire", part: 34 }, ...TRANCHES.map((t) => ({ titre: t.libelle, part: 13, droite: true })), { titre: "Total", part: 14, droite: true }],
    b.comptes.flatMap((c) => [
      { cellules: [c.nom, ...TRANCHES.map((t) => n(c[t.cle])), nombrePdf(c.total)], fort: detail },
      ...(detail
        ? c.pieces.map((p) => ({
            cellules: [`   ${p.numero} — ${p.objet} (${p.date.split("-").reverse().join("/")})`, ...TRANCHES.map((t) => (p.tranche === t.cle ? nombrePdf(p.reste) : "")), nombrePdf(p.reste)],
          }))
        : []),
    ]),
    ["Total", ...TRANCHES.map((t) => nombrePdf(b.totaux[t.cle])), nombrePdf(b.totaux.total)],
    "Rien n'est dû à cette date."
  );
  return { octets: await doc.terminer(), nom: `${clients ? "Creances" : "Dettes"} ${b.dateArret}` };
}

export { fcfaPdf };
