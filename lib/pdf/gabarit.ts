import fs from "fs";
import path from "path";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import writtenNumber from "written-number";
import type { EntrepriseConfig } from "@prisma/client";
import { couperTexte } from "@/lib/pdf/bonCommandePdf";

/**
 * Présentation commune des documents financiers (reçu, pièce de caisse, arrêté de caisse, relevés,
 * états) : en-tête de l'entreprise, titre et numéro, tableaux qui passent à la page suivante en répétant
 * leur en-tête, signatures, pied de page numéroté. Chaque bloc prend la hauteur de son texte le plus
 * long : aucun texte n'en chevauche un autre.
 */

const PORTRAIT: [number, number] = [595, 842];
const PAYSAGE: [number, number] = [842, 595];
const MARGE = 40;
const BAS = 52;
const ROSE = rgb(0.937, 0.043, 0.325);
const ROSE_CLAIR = rgb(1, 0.955, 0.965);
const GRIS = rgb(0.42, 0.45, 0.5);
const BORDURE = rgb(0.86, 0.87, 0.9);
const NOIR = rgb(0.1, 0.1, 0.12);

const espaces = (t: string) => t.replace(/[\u202f\u00a0\u2009]/g, " ");
export const nombrePdf = (n: number) => espaces(new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n));
export const fcfaPdf = (n: number) => `${nombrePdf(n)} FCFA`;
export const jourPdf = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Africa/Porto-Novo" });
/** Montant en toutes lettres : « Trente-trois mille francs CFA ». */
export const montantEnLettres = (n: number) => {
  const t = writtenNumber(Math.round(Math.abs(n)), { lang: "fr" });
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} francs CFA`;
};

export interface ColonnePdf {
  titre: string;
  /** Part de la largeur utile (les parts sont ramenées à 100 %). */
  part: number;
  droite?: boolean;
}

export async function creerDocument(
  entreprise: EntrepriseConfig,
  entete: { titre: string; numero?: string; date?: string; sousTitre?: string; paysage?: boolean }
) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${entete.titre}${entete.numero ? ` ${entete.numero}` : ""}`);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const gras = await doc.embedFont(StandardFonts.HelveticaBold);
  const format = entete.paysage ? PAYSAGE : PORTRAIT;
  const [L, H] = format;
  const utile = L - 2 * MARGE;

  // Helvetica standard : un caractère non représentable (emoji, flèche…) ferait échouer tout le PDF.
  const connus = new Map<string, boolean>();
  const sur = (t: string) =>
    Array.from(espaces(t ?? ""))
      .map((c) => {
        if (c === "\n") return c;
        if (!connus.has(c)) {
          try {
            normal.encodeText(c);
            connus.set(c, true);
          } catch {
            connus.set(c, false);
          }
        }
        return connus.get(c) ? c : "?";
      })
      .join("");
  const couper = (t: string, f: PDFFont, taille: number, largeur: number) => couperTexte(sur(t), f, taille, largeur);

  let page: PDFPage = doc.addPage(format);
  let y = H - MARGE;

  const texte = (t: string, o: { x: number; y: number; taille: number; font?: PDFFont; couleur?: RGB; droiteA?: number }) => {
    const f = o.font ?? normal;
    const s = sur(t);
    page.drawText(s, {
      x: o.droiteA !== undefined ? o.droiteA - f.widthOfTextAtSize(s, o.taille) : o.x,
      y: o.y,
      size: o.taille,
      font: f,
      color: o.couleur ?? NOIR,
    });
  };
  const place = (hauteur: number) => {
    if (y - hauteur >= BAS) return false;
    page = doc.addPage(format);
    y = H - MARGE;
    return true;
  };

  // ── En-tête ─────────────────────────────────────────────────────────────────────────────────
  let basLogo = y;
  try {
    const octets = fs.readFileSync(path.join(process.cwd(), "public", entreprise.logoPath || "rplogo.png"));
    const image = octets[0] === 0x89 ? await doc.embedPng(octets) : await doc.embedJpg(octets);
    const echelle = Math.min(120 / image.width, 52 / image.height);
    page.drawImage(image, { x: MARGE, y: y - image.height * echelle, width: image.width * echelle, height: image.height * echelle });
    basLogo = y - image.height * echelle;
  } catch {
    texte(entreprise.nom, { x: MARGE, y: y - 16, taille: 16, font: gras, couleur: ROSE });
    basLogo = y - 22;
  }
  let yDroite = y - 10;
  for (const [i, l] of [entreprise.nom, entreprise.adresse, `${entreprise.telephone} · ${entreprise.emailFinance}`, `IFU ${entreprise.ifu}${entreprise.rccm ? ` · RCCM ${entreprise.rccm}` : ""}`].entries()) {
    for (const ligne of couper(l, i === 0 ? gras : normal, i === 0 ? 10 : 8, utile * 0.55)) {
      texte(ligne, { x: 0, droiteA: L - MARGE, y: yDroite, taille: i === 0 ? 10 : 8, font: i === 0 ? gras : normal, couleur: i === 0 ? NOIR : GRIS });
      yDroite -= i === 0 ? 13 : 11;
    }
  }
  y = Math.min(basLogo, yDroite) - 14;
  page.drawLine({ start: { x: MARGE, y }, end: { x: L - MARGE, y }, thickness: 1.5, color: ROSE });
  y -= 26;
  texte(entete.titre, { x: MARGE, y, taille: 16, font: gras });
  if (entete.numero) texte(entete.numero, { x: 0, droiteA: L - MARGE, y: y + 3, taille: 11, font: gras, couleur: ROSE });
  y -= 15;
  if (entete.date) texte(entete.date, { x: 0, droiteA: L - MARGE, y: y + 2, taille: 9, couleur: GRIS });
  if (entete.sousTitre) {
    for (const l of couper(entete.sousTitre, normal, 9, utile * 0.72)) {
      texte(l, { x: MARGE, y: y + 2, taille: 9, couleur: GRIS });
      y -= 12;
    }
  }
  y -= 10;

  const api = {
    espace(h: number) {
      y -= h;
    },
    titre(t: string) {
      place(50);
      y -= 14;
      texte(t, { x: MARGE, y, taille: 11, font: gras });
      y -= 8;
    },
    /** Lignes « libellé : valeur ». */
    champs(lignes: [string, string | null | undefined][]) {
      const xVal = MARGE + 140;
      for (const [libelle, valeur] of lignes) {
        if (!valeur) continue;
        const v = couper(valeur, normal, 10, L - MARGE - xVal);
        place(v.length * 14 + 5);
        texte(libelle, { x: MARGE, y: y - 10, taille: 9, couleur: GRIS });
        v.forEach((l, i) => texte(l, { x: xVal, y: y - 10 - i * 14, taille: 10 }));
        y -= v.length * 14 + 5;
      }
    },
    /** Encadré du montant principal, avec le montant en toutes lettres. */
    montant(libelle: string, montant: number, enLettres = true) {
      const lettres = enLettres ? couper(montantEnLettres(montant), normal, 9, utile - 24) : [];
      const h = 40 + lettres.length * 12;
      place(h + 12);
      y -= 6;
      page.drawRectangle({ x: MARGE, y: y - h, width: utile, height: h, color: ROSE_CLAIR, borderColor: ROSE, borderWidth: 0.8 });
      texte(libelle, { x: MARGE + 12, y: y - 24, taille: 10, font: gras });
      texte(fcfaPdf(montant), { x: 0, droiteA: L - MARGE - 12, y: y - 25, taille: 15, font: gras, couleur: ROSE });
      lettres.forEach((l, i) => texte(l, { x: MARGE + 12, y: y - 40 - i * 12, taille: 9, couleur: GRIS }));
      y -= h + 10;
    },
    paragraphe(t: string, o: { taille?: number; gris?: boolean; gras?: boolean } = {}) {
      const taille = o.taille ?? 9;
      const f = o.gras ? gras : normal;
      for (const l of couper(t, f, taille, utile)) {
        place(taille * 1.5);
        y -= taille * 1.45;
        texte(l, { x: MARGE, y, taille, font: f, couleur: o.gris ? GRIS : NOIR });
      }
      y -= 4;
    },
    /** Tableau ; `total` et toute ligne marquée `fort` sont en gras sur fond clair. */
    tableau(colonnes: ColonnePdf[], lignes: { cellules: string[]; fort?: boolean }[], total?: string[], vide = "Aucune ligne.") {
      const somme = colonnes.reduce((s, c) => s + c.part, 0);
      const larg = colonnes.map((c) => (c.part / somme) * utile);
      const xs = larg.map((_, i) => MARGE + larg.slice(0, i).reduce((a, b) => a + b, 0));
      const T = 8.5;
      const pas = 11;
      const dessiner = (cellules: string[], o: { f: PDFFont; fond?: RGB; couleur?: RGB }) => {
        const decoupe = cellules.map((c, i) => couper(c, o.f, T, larg[i] - 8));
        const h = Math.max(...decoupe.map((d) => d.length)) * pas + 7;
        if (o.fond) page.drawRectangle({ x: MARGE, y: y - h, width: utile, height: h, color: o.fond });
        decoupe.forEach((d, i) =>
          d.forEach((l, k) =>
            texte(l, {
              x: xs[i] + 4,
              droiteA: colonnes[i].droite ? xs[i] + larg[i] - 4 : undefined,
              y: y - 11 - k * pas,
              taille: T,
              font: o.f,
              couleur: o.couleur,
            })
          )
        );
        y -= h;
        page.drawLine({ start: { x: MARGE, y }, end: { x: L - MARGE, y }, thickness: 0.5, color: BORDURE });
      };
      const entetes = () => dessiner(colonnes.map((c) => c.titre), { f: gras, fond: ROSE, couleur: rgb(1, 1, 1) });
      const hauteur = (cellules: string[], f: PDFFont) => Math.max(...cellules.map((c, i) => couper(c, f, T, larg[i] - 8).length)) * pas + 7;
      place(60);
      y -= 4;
      entetes();
      if (lignes.length === 0) api.paragraphe(vide, { gris: true });
      for (const l of lignes) {
        const f = l.fort ? gras : normal;
        if (place(hauteur(l.cellules, f))) entetes();
        dessiner(l.cellules, { f, fond: l.fort ? ROSE_CLAIR : undefined });
      }
      if (total) {
        if (place(hauteur(total, gras))) entetes();
        dessiner(total, { f: gras, fond: ROSE_CLAIR });
      }
      y -= 8;
    },
    /** Cadres de signature côte à côte. */
    signatures(noms: { titre: string; nom?: string | null }[]) {
      const h = 78;
      place(h + 20);
      y -= 12;
      const ecart = 14;
      const l = (utile - ecart * (noms.length - 1)) / noms.length;
      noms.forEach((s, i) => {
        const x = MARGE + i * (l + ecart);
        page.drawRectangle({ x, y: y - h, width: l, height: h, borderColor: BORDURE, borderWidth: 0.8 });
        texte(couper(s.titre, gras, 8.5, l - 16)[0], { x: x + 8, y: y - 14, taille: 8.5, font: gras });
        if (s.nom) texte(couper(s.nom, normal, 8.5, l - 16)[0], { x: x + 8, y: y - 26, taille: 8.5, couleur: GRIS });
      });
      y -= h + 8;
    },
    async terminer(): Promise<Uint8Array> {
      const pages = doc.getPages();
      const edite = `Édité le ${new Date().toLocaleString("fr-FR", { timeZone: "Africa/Porto-Novo", dateStyle: "short", timeStyle: "short" })}`;
      pages.forEach((p, i) => {
        const droite = `Page ${i + 1} / ${pages.length}`;
        p.drawText(sur(`${entreprise.nom} · ${edite}`), { x: MARGE, y: 26, size: 7.5, font: normal, color: GRIS });
        p.drawText(droite, { x: L - MARGE - normal.widthOfTextAtSize(droite, 7.5), y: 26, size: 7.5, font: normal, color: GRIS });
      });
      return doc.save();
    },
  };
  return api;
}

/** Réponse PDF affichée dans le navigateur. */
export function reponsePdf(octets: Uint8Array, nom: string): Response {
  const fichier = nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-");
  return new Response(Buffer.from(octets), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${fichier}.pdf"`, "Cache-Control": "no-store" },
  });
}
