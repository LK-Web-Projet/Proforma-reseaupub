import { estHashBcrypt } from "@/lib/auth/motDePasse";

/**
 * Lecture de l'export des utilisateurs de Clerk (tableau de bord Clerk → Users → Export, fichier CSV),
 * pour reprendre les mots de passe dans la connexion interne (docs/plan-auth-interne.md). Colonnes
 * utiles : id, primary_email_address, password_digest, password_hasher. Seuls les hash bcrypt sont
 * repris (format de Clerk).
 */

export interface LigneExportClerk {
  id: string;
  email: string | null;
  hash: string | null;
  /** Pourquoi le mot de passe ne peut pas être repris, ou null. */
  probleme: string | null;
}

/** Découpe un CSV (guillemets, virgules et retours à la ligne dans les champs). */
export function lireCsv(texte: string): string[][] {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let entreGuillemets = false;
  const t = texte.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entreGuillemets) {
      if (c === '"' && t[i + 1] === '"') {
        champ += '"';
        i++;
      } else if (c === '"') entreGuillemets = false;
      else champ += c;
    } else if (c === '"') entreGuillemets = true;
    else if (c === ",") {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      ligne.push(champ);
      if (ligne.some((v) => v !== "")) lignes.push(ligne);
      ligne = [];
      champ = "";
    } else champ += c;
  }
  ligne.push(champ);
  if (ligne.some((v) => v !== "")) lignes.push(ligne);
  return lignes;
}

/** Lignes de l'export Clerk ; erreur claire si les colonnes attendues manquent. */
export function lireExportClerk(texte: string): LigneExportClerk[] {
  const [entete, ...lignes] = lireCsv(texte);
  if (!entete) throw new Error("Fichier vide.");
  const col = (nom: string) => entete.findIndex((c) => c.trim().toLowerCase() === nom);
  const iId = col("id");
  const iEmail = col("primary_email_address");
  const iHash = col("password_digest");
  const iHasher = col("password_hasher");
  if (iId < 0 || iHash < 0) throw new Error("Ce n'est pas un export des utilisateurs de Clerk : colonnes « id » et « password_digest » attendues.");
  return lignes.map((l) => {
    const hash = (l[iHash] ?? "").trim() || null;
    const hasher = iHasher >= 0 ? (l[iHasher] ?? "").trim().toLowerCase() : "";
    let probleme: string | null = null;
    if (!hash) probleme = "pas de mot de passe dans l'export";
    else if (hasher && hasher !== "bcrypt") probleme = `format « ${hasher} » non repris (bcrypt seulement)`;
    else if (!estHashBcrypt(hash)) probleme = "mot de passe illisible";
    return {
      id: (l[iId] ?? "").trim(),
      email: iEmail >= 0 ? (l[iEmail] ?? "").trim().toLowerCase() || null : null,
      hash: probleme ? null : hash,
      probleme,
    };
  });
}
