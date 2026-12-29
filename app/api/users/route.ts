import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import prisma from "@/lib/prisma";
import { requireCanManageUsers } from "@/lib/authz";
import { chiffrerMotDePasse, refusMotDePasse } from "@/lib/auth/motDePasse";

// GET /api/users - Liste des comptes locaux avec leur rôle
export async function GET() {
  const authError = await requireCanManageUsers();
  if (authError) return authError;

  try {
    const users = await prisma.user.findMany({
      include: {
        role: { select: { id: true, nom: true } },
        departements: { select: { departementId: true, responsable: true } },
        // Appareils où le compte est connecté en ce moment.
        _count: { select: { sessions: { where: { expireLe: { gt: new Date() } } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    // Jamais le mot de passe chiffré : seulement s'il y en a un.
    return NextResponse.json(
      users.map(({ motDePasseHash, _count, ...u }) => ({ ...u, aUnMotDePasse: !!motDePasseHash, appareilsConnectes: _count.sessions }))
    );
  } catch (error) {
    console.error("Erreur lors de la récupération des utilisateurs:", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

const createUserSchema = z.object({
  email: z.string().email("Email invalide."),
  nom: z.string().min(1, "Le nom est requis."),
  password: z.string().max(200),
  sessionSansExpiration: z.boolean().optional(),
  roleId: z.string().min(1, "Le rôle est requis."),
});

// POST /api/users - Créer un compte. Le mot de passe donné par l'admin est provisoire : à changer à la
// première connexion.
export async function POST(request: NextRequest) {
  const authError = await requireCanManageUsers();
  if (authError) return authError;

  try {
    const body = await request.json();
    const validation = createUserSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.format() }, { status: 400 });
    }

    const { nom, password, roleId, sessionSansExpiration } = validation.data;
    const email = validation.data.email.trim().toLowerCase();
    const refus = refusMotDePasse(password);
    if (refus) return NextResponse.json({ error: refus }, { status: 400 });

    const role = await prisma.role.findUnique({ where: { id: roleId } });
    if (!role) {
      return NextResponse.json({ error: "Rôle introuvable." }, { status: 400 });
    }
    const dejaPris = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (dejaPris) return NextResponse.json({ error: "Un compte utilise déjà cet e-mail." }, { status: 400 });

    const user = await prisma.user.create({
      data: {
        id: randomUUID(),
        email,
        nom,
        roleId,
        motDePasseHash: await chiffrerMotDePasse(password),
        // Provisoire, sauf pour un compte d'agent (connexion sans expiration) qui garde celui donné.
        doitChangerMotDePasse: !sessionSansExpiration,
        sessionSansExpiration: sessionSansExpiration ?? false,
      },
      omit: { motDePasseHash: true },
      include: { role: true },
    });

    return NextResponse.json(user, { status: 201 });
  } catch (error) {
    console.error("Erreur lors de la création de l'utilisateur:", error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
