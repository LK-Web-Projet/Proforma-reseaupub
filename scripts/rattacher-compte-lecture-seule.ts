/**
 * Passe un compte EXISTANT de la base visée au rôle « Lecture seule (agent IA) » (créé ou remis à jour) :
 * toutes les sections, voir toutes les proformas et toutes les lignes de budget, exports — aucun droit
 * de création, modification, validation ni paiement. Coche aussi « connexion sans expiration » (session
 * d'un an renouvelée à l'usage, docs/plan-auth-interne.md).
 *
 * Le compte se crée d'abord dans Paramètres → Utilisateurs (dans chaque base : test et production ont
 * chacune leurs comptes). Ne touche jamais au mot de passe. Relançable sans risque.
 *
 * Usage : npx tsx --env-file=.env scripts/rattacher-compte-lecture-seule.ts agent-ia@reseaupub.com
 */
import prisma from "../lib/prisma";
import { PAGE_KEYS, permissionsCoherentes } from "../lib/permissions";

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

  // 1. Le compte doit exister dans cette base (créé dans Paramètres → Utilisateurs).
  const compte = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (!compte) {
    console.log(`Aucun compte ${email} dans cette base. Créez-le d'abord : Paramètres → Utilisateurs. Rien n'a été modifié.`);
    return;
  }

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

  // 3. Le compte passe à ce rôle (corrige aussi un rattachement Admin), connexion sans expiration.
  const avant = await prisma.user.findUnique({ where: { id: compte.id }, include: { role: { select: { nom: true } } } });
  await prisma.user.update({ where: { id: compte.id }, data: { roleId: role.id, active: true, sessionSansExpiration: true } });

  console.log(
    avant
      ? `Fiche existante (rôle « ${avant.role.nom} ») passée au rôle « ${NOM_ROLE_LECTURE} ».`
      : `Compte passé au rôle « ${NOM_ROLE_LECTURE} ».`
  );
  console.log(`Compte ${email} : ${pages.length} sections, droits : ${permissions.join(", ")}. Connexion sans expiration.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
