import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireCanManageUsers } from "@/lib/authz";
import { chiffrerMotDePasse, refusMotDePasse } from "@/lib/auth/motDePasse";
import { fermerSessionsDuCompte } from "@/lib/auth/session";
import { auth } from "@/lib/auth/serveur";

const updateUserSchema = z.object({
  nom: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères.").max(100, "Le nom est trop long (100 caractères au plus).").optional(),
  // E-mail = identifiant de connexion : l'utilisateur se connectera avec le nouveau.
  email: z.string().trim().toLowerCase().email("E-mail invalide.").max(200).optional(),
  // Déconnecter le compte de tous ses appareils.
  deconnecter: z.literal(true).optional(),
  roleId: z.string().min(1).optional(),
  active: z.boolean().optional(),
  // Mot de passe provisoire donné par l'admin (mot de passe oublié) : à changer à la connexion suivante.
  password: z.string().max(200).optional(),
  // Compte d'agent (ex. agent IA) : session d'un an au lieu de 7 jours sans venir.
  sessionSansExpiration: z.boolean().optional(),
  // Départements du compte (budgets collectifs) : la liste complète remplace l'ancienne.
  departementIds: z.array(z.string()).optional(),
  // Départements dont le compte est responsable (prévenu des décaissements demandés) : parmi les siens.
  // Absent : les responsabilités déjà enregistrées sont gardées.
  responsableIds: z.array(z.string()).optional(),
});

// PATCH /api/users/[id] - Changer le nom, l'e-mail, le rôle, activer/désactiver un compte, donner un
// mot de passe provisoire, régler la connexion sans expiration, déconnecter de partout. Désactivé ou mot de passe remis : ses sessions sont
// coupées tout de suite.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireCanManageUsers();
  if (authError) return authError;

  const { id } = await params;

  try {
    const body = await request.json();
    const validation = updateUserSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
    }

    const { nom, email, deconnecter, roleId, active, password, departementIds, responsableIds, sessionSansExpiration } = validation.data;

    // Garde-fou : un admin ne se bloque pas lui-même (compte désactivé, ou rôle sans la gestion des comptes).
    const { userId: moi } = await auth();
    if (id === moi) {
      if (active === false) return NextResponse.json({ error: "Vous ne pouvez pas désactiver votre propre compte." }, { status: 400 });
      if (roleId && roleId !== existing.roleId) {
        const nouveau = await prisma.role.findUnique({ where: { id: roleId }, select: { canManageUsers: true } });
        if (nouveau && !nouveau.canManageUsers) {
          return NextResponse.json({ error: "Ce rôle ne permet pas de gérer les comptes : vous perdriez l'accès à cette page. Demandez à un autre administrateur." }, { status: 400 });
        }
      }
    }
    if (email && email !== existing.email.toLowerCase()) {
      const pris = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, id: { not: id } }, select: { id: true } });
      if (pris) return NextResponse.json({ error: "Un autre compte utilise déjà cet e-mail." }, { status: 400 });
    }
    if (password !== undefined) {
      const refus = refusMotDePasse(password);
      if (refus) return NextResponse.json({ error: refus }, { status: 400 });
    }
    if (departementIds) {
      const uniques = [...new Set(departementIds)];
      const trouves = await prisma.departement.count({ where: { id: { in: uniques } } });
      if (trouves !== uniques.length) return NextResponse.json({ error: "Un département choisi n'existe plus : rechargez la page." }, { status: 400 });
      const responsables = new Set(
        responsableIds ??
          (await prisma.utilisateurDepartement.findMany({ where: { userId: id, responsable: true }, select: { departementId: true } })).map((r) => r.departementId)
      );
      await prisma.$transaction([
        prisma.utilisateurDepartement.deleteMany({ where: { userId: id } }),
        prisma.utilisateurDepartement.createMany({
          data: uniques.map((departementId) => ({ userId: id, departementId, responsable: responsables.has(departementId) })),
        }),
      ]);
      const responsableDe = uniques.filter((d) => responsables.has(d));
      if ([nom, email, deconnecter, roleId, active, password, sessionSansExpiration].every((v) => v === undefined)) return NextResponse.json({ success: true, departementIds: uniques, responsableIds: responsableDe });
    }

    if (roleId) {
      const role = await prisma.role.findUnique({ where: { id: roleId } });
      if (!role) {
        return NextResponse.json({ error: "Rôle introuvable." }, { status: 400 });
      }
    }

    const sansExpiration = sessionSansExpiration ?? existing.sessionSansExpiration;
    const updated = await prisma.user.update({
      where: { id },
      data: {
        nom,
        email,
        roleId,
        active,
        sessionSansExpiration,
        ...(password !== undefined
          ? // Provisoire, sauf pour un compte d'agent (connexion sans expiration) qui garde celui donné.
            { motDePasseHash: await chiffrerMotDePasse(password), doitChangerMotDePasse: !sansExpiration }
          : {}),
      },
      omit: { motDePasseHash: true },
      include: { role: true },
    });

    // Compte désactivé, ou mot de passe remis (doute sur le compte, oubli) : déconnecté de partout.
    if (deconnecter || password !== undefined || (active === false && existing.active)) await fermerSessionsDuCompte(id);

    return NextResponse.json(updated);
  } catch (error) {
    console.error(`Erreur lors de la mise à jour de l'utilisateur ${id}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
