/**
 * Preuves d'un décaissement (docs/plan-decaissements-budget.md) : écrites sur le disque AVANT la
 * transaction (le disque n'est pas transactionnel ; en cas d'échec, seuls des fichiers orphelins
 * restent). Sur budget : dossier du budget, nommage normalisé des pièces de budget ; hors budget :
 * dossier des décaissements, même nommage avec le numéro du décaissement.
 */
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { assertAllowedUpload, UploadRejectedError } from "@/lib/uploadSecurity";
import { nomNormalise, saveDemandeBudgetFiles, segmentNom, type SavedFile } from "@/lib/uploadDemandeBudget";

const TAILLE_MAX = 10 * 1024 * 1024;

export async function enregistrerFichiersDecaissement(
  d: { id: string; numero: string; demandeBudgetId: string | null; montant: unknown },
  fichiers: File[],
  /** Preuve du paiement, ou devis / proforma du prestataire joint à la demande. */
  kind: "PREUVE_PAIEMENT" | "DEVIS" = "PREUVE_PAIEMENT"
): Promise<SavedFile[]> {
  const utiles = fichiers.filter((f) => f && f.size > 0);
  if (utiles.length === 0) return [];
  // Contrôle d'abord (type, taille) : un fichier refusé n'écrit rien et répond 400.
  for (const f of utiles) {
    assertAllowedUpload(f);
    if (f.size > TAILLE_MAX) throw new UploadRejectedError(`Le fichier "${f.name}" dépasse la taille maximale autorisée (10 Mo).`);
  }
  const nommage = { date: new Date(), montant: Number(d.montant), kind, precision: kind === "DEVIS" ? undefined : d.numero };
  if (d.demandeBudgetId) return saveDemandeBudgetFiles(d.demandeBudgetId, utiles, nommage);

  const dossier = path.join(process.cwd(), "public", "Upload", "Decaissements", d.id);
  await mkdir(dossier, { recursive: true });
  const enregistres: SavedFile[] = [];
  for (const [i, f] of utiles.entries()) {
    const nom = nomNormalise(segmentNom(kind === "DEVIS" ? "Decaissement" : d.numero), { ...nommage, precision: undefined }, f.name, i);
    const fichier = `${Date.now()}-${nom}`;
    await writeFile(path.join(dossier, fichier), Buffer.from(await f.arrayBuffer()));
    enregistres.push({ url: `/Upload/Decaissements/${d.id}/${fichier}`, fileName: nom, fileType: f.type });
  }
  return enregistres;
}

/** Preuves du paiement (nom d'origine de la fonction). */
export const enregistrerPreuvesDecaissement = (d: Parameters<typeof enregistrerFichiersDecaissement>[0], fichiers: File[]) => enregistrerFichiersDecaissement(d, fichiers);
