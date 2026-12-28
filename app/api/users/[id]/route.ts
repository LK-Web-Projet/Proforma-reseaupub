import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requireCanManageUsers } from "@/lib/authz";
import { chiffrerMotDePasse, refusMotDePasse } from "@/lib/auth/motDePasse";
import { fermerSessionsDuCompte } from "@/lib/auth/session";

const updateUserSchema = z.object({
  roleId: z.string().min(1).optional(),
  active: z.boolean().optional(),
  // Mot de passe provisoire donné par l'admin (mot de passe oublié) : à changer à la connexion suivante.
  password: z.string().max(200).optional(),
  // Compte d'agent (ex. agent IA) : session d'un an au lieu de 7 jours sans venir.
  sessionSansExpiration: z.boolean().optional(),
  // Départements du compte (budgets collectifs) : la liste complète remplace l'ancienne.
  departementIds: z.array(z.string()).optional(),
});

// PATCH /api/users/[id] - Changer le rôle, activer/désactiver un compte, donner un mot de passe
// provisoire, régler la connexion sans expiration. Désactivé ou mot de passe remis : ses sessions sont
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
      return NextResponse.json({ error: validation.error.format() }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
    }

    const { roleId, active, password, departementIds, sessionSansExpiration } = validation.data;
    if (password !== undefined) {
      const refus = refusMotDePasse(password);
      if (refus) return NextResponse.json({ error: refus }, { status: 400 });
    }
    if (departementIds) {
      const uniques = [...new Set(departementIds)];
      const trouves = await prisma.departement.count({ where: { id: { in: uniques } } });
      if (trouves !== uniques.length) return NextResponse.json({ error: "Un département choisi n'existe plus : rechargez la page." }, { status: 400 });
      await prisma.$transaction([
        prisma.utilisateurDepartement.deleteMany({ where: { userId: id } }),
        prisma.utilisateurDepartement.createMany({ data: uniques.map((departementId) => ({ userId: id, departementId })) }),
      ]);
      if (roleId === undefined && active === undefined && password === undefined && sessionSansExpiration === undefined) return NextResponse.json({ success: true, departementIds: uniques });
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
    if (password !== undefined || (active === false && existing.active)) await fermerSessionsDuCompte(id);

    return NextResponse.json(updated);
  } catch (error) {
    console.error(`Erreur lors de la mise à jour de l'utilisateur ${id}:`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
