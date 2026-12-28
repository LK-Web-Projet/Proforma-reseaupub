/**
 * Reprend les mots de passe de Clerk dans la base visée (connexion interne, docs/plan-auth-interne.md).
 * Chacun pourra se connecter avec son mot de passe habituel une fois la connexion interne en place.
 *
 * 1. Tableau de bord Clerk → Users → Export : fichier CSV (mots de passe chiffrés, jamais en clair).
 * 2. Essai (rien n'est écrit) :
 *      npx tsx --env-file=.env scripts/importer-mots-de-passe-clerk.ts chemin/export.csv
 * 3. Écriture :
 *      npx tsx --env-file=.env scripts/importer-mots-de-passe-clerk.ts chemin/export.csv --appliquer
 *
 * Comptes retrouvés par leur identifiant Clerk (= id du compte dans Proforma), sinon par e-mail. Un
 * compte qui a déjà un mot de passe dans Proforma n'est pas touché (sauf avec --remplacer). À lancer
 * une fois dans chaque base (test, production). N'affiche jamais les mots de passe chiffrés.
 * L'export contient des données sensibles : le supprimer une fois l'import fait.
 */
import { readFileSync } from "node:fs";
import prisma from "../lib/prisma";
import { lireExportClerk } from "../lib/auth/importClerk";

async function main() {
  const chemin = process.argv[2];
  const appliquer = process.argv.includes("--appliquer");
  const remplacer = process.argv.includes("--remplacer");
  if (!chemin || chemin.startsWith("--")) throw new Error("Indiquez le fichier d'export Clerk : … importer-mots-de-passe-clerk.ts export.csv [--appliquer]");

  const lignes = lireExportClerk(readFileSync(chemin, "utf8"));
  const comptes = await prisma.user.findMany({ select: { id: true, email: true, nom: true, active: true, motDePasseHash: true } });
  const parId = new Map(comptes.map((c) => [c.id, c]));
  const parEmail = new Map(comptes.map((c) => [c.email.toLowerCase(), c]));

  const repris: string[] = [];
  const dejaFaits: string[] = [];
  const sansMotDePasse: string[] = [];
  const inconnus: string[] = [];
  const vus = new Set<string>();

  for (const l of lignes) {
    const compte = parId.get(l.id) ?? (l.email ? parEmail.get(l.email) : undefined);
    if (!compte) {
      inconnus.push(l.email ?? l.id);
      continue;
    }
    vus.add(compte.id);
    if (!l.hash) {
      sansMotDePasse.push(`${compte.email} (${l.probleme})`);
      continue;
    }
    if (compte.motDePasseHash && !remplacer) {
      dejaFaits.push(compte.email);
      continue;
    }
    if (appliquer) await prisma.user.update({ where: { id: compte.id }, data: { motDePasseHash: l.hash, doitChangerMotDePasse: false } });
    repris.push(compte.email);
  }
  const absents = comptes.filter((c) => !vus.has(c.id) && !c.motDePasseHash).map((c) => `${c.email}${c.active ? "" : " (désactivé)"}`);

  const liste = (titre: string, l: string[]) => console.log(`\n${titre} : ${l.length}${l.length ? "\n  - " + l.join("\n  - ") : ""}`);
  console.log(appliquer ? "IMPORT FAIT." : "ESSAI : rien n'est écrit. Relancer avec --appliquer pour enregistrer.");
  liste(appliquer ? "Mots de passe repris" : "Mots de passe qui seront repris", repris);
  liste("Déjà un mot de passe dans Proforma (non touchés, --remplacer pour forcer)", dejaFaits);
  liste("Sans mot de passe repris (l'admin leur donnera un mot de passe provisoire)", sansMotDePasse);
  liste("Comptes de Proforma absents de l'export, sans mot de passe", absents);
  liste("Comptes Clerk sans fiche dans cette base (ignorés)", inconnus);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
