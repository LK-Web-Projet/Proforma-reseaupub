import { normaliserNom, nomsCorrespondent, similariteNoms, SEUIL_RESSEMBLANCE } from "@/lib/factureNormalisee";
import { normaliserIfu } from "@/lib/ficheClient";

/**
 * Alerte de doublon à la création d'un client ou d'un prospect (avertissement, pas un refus : deux
 * entreprises peuvent se ressembler). Même IFU, même téléphone, même e-mail, ou nom ressemblant (même
 * recherche que pour les prestataires, tolérante aux fautes et à l'ordre des mots).
 * Fichier utilisable côté écran et côté serveur.
 */

export interface SaisieDoublon {
  nom?: string | null;
  ifu?: string | null;
  telephone?: string | null;
  email?: string | null;
}

export interface CandidatDoublon {
  id: string;
  nom: string;
  ifu: string | null;
  telephone: string | null;
  email: string | null;
  /** Téléphones et e-mails des personnes à contacter. */
  contacts?: { telephone: string | null; email: string | null }[];
}

export interface DoublonProbable {
  id: string;
  nom: string;
  raisons: string[];
  /** Plus c'est haut, plus c'est probable (IFU > téléphone/e-mail > nom). */
  score: number;
}

/** Les 8 derniers chiffres (numéros béninois avec ou sans +229 et 01), ou null si trop court. */
export function cleTelephone(t: string | null | undefined): string | null {
  const chiffres = (t ?? "").replace(/\D/g, "");
  return chiffres.length >= 8 ? chiffres.slice(-8) : null;
}

const cleEmail = (e: string | null | undefined) => (e ?? "").trim().toLowerCase() || null;

export const NB_MAX_DOUBLONS = 5;

export function doublonsProbables(saisie: SaisieDoublon, candidats: CandidatDoublon[], exclureId?: string | null): DoublonProbable[] {
  const ifu = normaliserIfu(saisie.ifu);
  const tel = cleTelephone(saisie.telephone);
  const email = cleEmail(saisie.email);
  const nom = normaliserNom(saisie.nom);

  const resultats: DoublonProbable[] = [];
  for (const c of candidats) {
    if (c.id === exclureId) continue;
    const raisons: string[] = [];
    let score = 0;
    if (ifu && normaliserIfu(c.ifu) === ifu) {
      raisons.push("même IFU");
      score += 100;
    }
    const tels = [c.telephone, ...(c.contacts ?? []).map((x) => x.telephone)].map(cleTelephone);
    if (tel && tels.includes(tel)) {
      raisons.push("même téléphone");
      score += 50;
    }
    const emails = [c.email, ...(c.contacts ?? []).map((x) => x.email)].map(cleEmail);
    if (email && emails.includes(email)) {
      raisons.push("même e-mail");
      score += 50;
    }
    if (nom.length >= 3) {
      const s = similariteNoms(saisie.nom, c.nom);
      const inclus = nom.replace(/ /g, "").length >= 4 && nomsCorrespondent(saisie.nom, c.nom);
      if (s >= SEUIL_RESSEMBLANCE || inclus) {
        raisons.push(normaliserNom(c.nom) === nom ? "même nom" : "nom ressemblant");
        score += Math.round(Math.max(s, inclus ? 0.8 : 0) * 40);
      }
    }
    if (raisons.length > 0) resultats.push({ id: c.id, nom: c.nom, raisons, score });
  }
  return resultats.sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom, "fr")).slice(0, NB_MAX_DOUBLONS);
}
