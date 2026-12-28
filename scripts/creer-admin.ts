/**
 * Crée un compte administrateur (rôle « Admin » : toutes les sections et la gestion des comptes) dans
 * la base visée, avec un mot de passe provisoire affiché une seule fois : il sera à changer à la
 * première connexion. Sert pour le premier compte d'une base neuve, ou pour reprendre la main si plus
 * aucun admin ne peut se connecter (--remettre : nouveau mot de passe provisoire, rôle Admin, compte
 * réactivé, sessions coupées).
 *
 * Usage :
 *   npx tsx --env-file=.env scripts/creer-admin.ts admin@reseaupub.com "Nom Prénom"
 *   npx tsx --env-file=.env scripts/creer-admin.ts admin@reseaupub.com --remettre
 */
import { randomUUID } from "node:crypto";
import prisma from "../lib/prisma";
import { PAGE_KEYS } from "../lib/permissions";
import { chiffrerMotDePasse, motDePasseProvisoire } from "../lib/auth/motDePasse";

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  const remettre = process.argv.includes("--remettre");
  const nom = process.argv.slice(3).find((a) => !a.startsWith("--"))?.trim();
  if (!email.includes("@")) throw new Error('Indiquez l\'e-mail : … creer-admin.ts admin@exemple.com "Nom Prénom"');

  const role = await prisma.role.upsert({
    where: { nom: "Admin" },
    update: { canManageUsers: true },
    create: { nom: "Admin", canManageUsers: true, pages: { create: PAGE_KEYS.map((page) => ({ page })) } },
  });

  const existant = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (existant && !remettre) throw new Error(`Le compte ${email} existe déjà. Relancez avec --remettre pour lui donner un nouveau mot de passe provisoire et le rôle Admin.`);
  if (!existant && !nom) throw new Error('Indiquez aussi le nom : … creer-admin.ts admin@exemple.com "Nom Prénom"');

  const provisoire = motDePasseProvisoire();
  const donnees = { roleId: role.id, active: true, motDePasseHash: await chiffrerMotDePasse(provisoire), doitChangerMotDePasse: true };
  if (existant) {
    await prisma.$transaction([
      prisma.user.update({ where: { id: existant.id }, data: donnees }),
      prisma.sessionUtilisateur.deleteMany({ where: { userId: existant.id } }),
    ]);
  } else {
    await prisma.user.create({ data: { id: randomUUID(), email, nom: nom!, ...donnees } });
  }
  console.log(`${existant ? "Compte remis" : "Compte créé"} : ${email} (rôle Admin).`);
  console.log(`Mot de passe provisoire (affiché une seule fois) : ${provisoire}`);
  console.log("Il devra être changé à la première connexion.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
