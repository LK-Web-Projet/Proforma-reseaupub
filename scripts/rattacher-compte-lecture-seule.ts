/**
 * Rattache un compte Clerk EXISTANT à la base visée, avec le rôle « Lecture seule (agent IA) »
 * (créé ou remis à jour) : toutes les sections, voir toutes les proformas et toutes les lignes
 * de budget, exports — aucun droit de création, modification, validation ni paiement.
 *
 * Pourquoi : la base locale et la base de production sont différentes mais partagent le même
 * Clerk. Le compte se crée une fois (Paramètres → Utilisateurs, en production) ; ce script lui
 * donne sa fiche dans l'autre base. Sans fiche, le démarrage du serveur le rattacherait au rôle
 * Admin (lib/bootstrapAdminUsers.ts) : lancer ce script AVANT de redémarrer le serveur.
 *
 * Ne crée jamais de compte Clerk et ne touche jamais au mot de passe. Relançable sans risque.
 *
 * Usage : npx tsx --env-file=.env scripts/rattacher-compte-lecture-seule.ts agent-ia@reseaupub.com
 */
import { clerkClient } from "@clerk/nextjs/server";
import prisma from "../lib/prisma";
import { PAGE_KEYS, permissionsCoherentes } from "../lib/permissions";
import { syncUserMetadata } from "../lib/authz";

export const NOM_ROLE_LECTURE = "Lecture seule (agent IA)";

/** Droits de lecture : voir tout, et exporter (PDF / Excel), qui ne fait que lire. */
const DROITS_LECTURE = [
  "proforma.voirTout",
  "budget.toutesLignes",
  "dashboard.exporter",
  "proforma.exporter",
  "finance.exporter",
  "budget.exporter",
  "fournisseurs.commandeExporter",
];

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  if (!email.includes("@")) throw new Error("Indiquez l'e-mail du compte : … rattacher-compte-lecture-seule.ts agent-ia@exemple.com");

  // 1. Le compte Clerk doit exister (créé depuis l'application, en production).
  const client = await clerkClient();
  const { data: trouves } = await client.users.getUserList({ emailAddress: [email], limit: 2 });
  if (trouves.length === 0) {
    console.log(`Aucun compte Clerk pour ${email}. Créez-le d'abord : Paramètres → Utilisateurs (en production). Rien n'a été modifié.`);
    return;
  }
  const compte = trouves[0];

  // 2. Le rôle lecture seule, exactement avec ces droits (aucune case « historique » cochée).
  const pages = [...PAGE_KEYS];
  const permissions = permissionsCoherentes(DROITS_LECTURE, pages);
  const role = await prisma.$transaction(async (tx) => {
    const r = await tx.role.upsert({
      where: { nom: NOM_ROLE_LECTURE },
      update: {
        canManageUsers: false,
        canValidateBudgetMensuel: false,
        canValidateBudget: false,
        canPayBudget: false,
        canSaisirCaisse: false,
        canSaisirPetiteDepense: false,
      },
      create: { nom: NOM_ROLE_LECTURE },
    });
    await tx.rolePage.deleteMany({ where: { roleId: r.id } });
    await tx.rolePage.createMany({ data: pages.map((page) => ({ roleId: r.id, page })) });
    await tx.rolePermission.deleteMany({ where: { roleId: r.id } });
    await tx.rolePermission.createMany({ data: permissions.map((permission) => ({ roleId: r.id, permission })) });
    return r;
  });

  // 3. La fiche du compte dans cette base, avec ce rôle (corrige aussi un rattachement Admin).
  const autre = await prisma.user.findUnique({ where: { email } });
  if (autre && autre.id !== compte.id) {
    throw new Error(`Une autre fiche utilise déjà ${email} dans cette base (id ${autre.id}). Rien n'a été rattaché.`);
  }
  const avant = await prisma.user.findUnique({ where: { id: compte.id }, include: { role: { select: { nom: true } } } });
  const nom = [compte.firstName, compte.lastName].filter(Boolean).join(" ") || "Agent IA (lecture seule)";
  await prisma.user.upsert({
    where: { id: compte.id },
    update: { roleId: role.id, active: true },
    create: { id: compte.id, email, nom, roleId: role.id, active: true },
  });

  // 4. Sections du menu enregistrées dans Clerk (commun aux deux bases).
  await syncUserMetadata(compte.id);

  console.log(
    avant
      ? `Fiche existante (rôle « ${avant.role.nom} ») passée au rôle « ${NOM_ROLE_LECTURE} ».`
      : `Fiche créée avec le rôle « ${NOM_ROLE_LECTURE} ».`
  );
  console.log(`Compte ${email} : ${pages.length} sections, droits : ${permissions.join(", ")}.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
