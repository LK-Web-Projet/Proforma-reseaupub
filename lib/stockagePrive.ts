import { randomUUID } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { extensionFichier, refusPreuve } from "@/lib/crmPreuves";

/**
 * Fichiers privés (captures des échanges avec les clients) : rangés HORS du dossier public du site,
 * ils ne s'ouvrent que par une route de l'application qui vérifie les droits. Dossier : variable
 * DOSSIER_STOCKAGE_PRIVE, sinon « stockage-prive » à la racine du projet.
 * ⚠️ En production, ce dossier doit être conservé d'un déploiement à l'autre (volume) : à voir avec le DevOps.
 */

export class RefusFichier extends Error {}

const racine = () => path.resolve(process.env.DOSSIER_STOCKAGE_PRIVE || path.join(process.cwd(), "stockage-prive"));

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
};

/** Type du fichier d'après son extension (on ne se fie pas à ce que dit le navigateur). */
export const typeDepuisNom = (nom: string) => TYPES[extensionFichier(nom)] ?? "application/octet-stream";

/** Chemin absolu d'un fichier rangé, refusé s'il sortait du dossier privé. */
function cheminAbsolu(relatif: string) {
  const r = racine();
  const absolu = path.resolve(r, relatif);
  if (!absolu.startsWith(r + path.sep)) throw new RefusFichier("Chemin de fichier invalide.");
  return absolu;
}

/**
 * Range une capture d'un échange : crm/<client>/<identifiant>.<ext> (le nom d'origine est gardé à part).
 * Renvoie le chemin relatif à enregistrer en base.
 */
export async function rangerPreuve(fichier: File, clientId: string): Promise<{ chemin: string; nomFichier: string; typeFichier: string; taille: number }> {
  const refus = refusPreuve({ name: fichier.name, size: fichier.size });
  if (refus) throw new RefusFichier(refus);
  if (!/^[A-Za-z0-9-]+$/.test(clientId)) throw new RefusFichier("Client invalide.");
  const ext = extensionFichier(fichier.name);
  const chemin = path.posix.join("crm", clientId, `${randomUUID()}.${ext}`);
  const absolu = cheminAbsolu(chemin);
  await mkdir(path.dirname(absolu), { recursive: true });
  await writeFile(absolu, Buffer.from(await fichier.arrayBuffer()));
  return { chemin, nomFichier: path.basename(fichier.name.replace(/\\/g, "/")).slice(0, 200) || `capture.${ext}`, typeFichier: typeDepuisNom(fichier.name), taille: fichier.size };
}

/** Contenu d'un fichier rangé. */
export async function lireFichierPrive(chemin: string): Promise<Buffer> {
  return readFile(cheminAbsolu(chemin));
}
