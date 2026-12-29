import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { auth } from "@/lib/auth/serveur";

// GET /api/me/droits — droits et identité de l'utilisateur connecté, pour l'écran (menu, boutons :
// components/DroitsProvider.tsx). La sécurité reste vérifiée par chaque route (requirePermission).
// Réémet au passage le cookie de session (sections à jour) quand il le faut (lib/auth/serveur.ts).
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const { pages, permissions, flags } = droits;
  const [{ doitChangerMotDePasse }, compte] = await Promise.all([
    auth(),
    prisma.user.findUnique({ where: { id: droits.userId }, select: { id: true, email: true, nom: true, role: { select: { nom: true } }, departements: { select: { departementId: true }, orderBy: { createdAt: "asc" } } } }),
  ]);
  const utilisateur = compte
    ? { id: compte.id, email: compte.email, nom: compte.nom, role: compte.role.nom, doitChangerMotDePasse, departementIds: compte.departements.map((d) => d.departementId) }
    : null;
  return NextResponse.json({ pages, permissions, flags, utilisateur });
}
