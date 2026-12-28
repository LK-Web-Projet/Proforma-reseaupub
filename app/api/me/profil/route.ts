import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { auth } from "@/lib/auth/serveur";
import { libelleAppareil } from "@/lib/auth/appareil";

// GET /api/me/profil — page Profil de l'utilisateur connecté : son compte, ses connexions et les
// appareils où il est connecté. Chacun ne voit que le sien.
export async function GET() {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const [{ sessionId }, compte] = await Promise.all([
    auth(),
    prisma.user.findUnique({
      where: { id: droits.userId },
      select: {
        id: true,
        nom: true,
        email: true,
        createdAt: true,
        derniereConnexion: true,
        connexionPrecedente: true,
        sessionSansExpiration: true,
        role: { select: { nom: true } },
        departements: { select: { departement: { select: { nom: true } } } },
        sessions: {
          where: { expireLe: { gt: new Date() } },
          select: { id: true, creeLe: true, derniereActivite: true, ip: true, appareil: true },
          orderBy: { derniereActivite: "desc" },
        },
      },
    }),
  ]);
  if (!compte) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
  const { sessions, departements, role, ...reste } = compte;
  return NextResponse.json({
    ...reste,
    role: role.nom,
    departements: departements.map((d) => d.departement.nom),
    sessions: sessions.map((s) => ({ ...s, appareil: libelleAppareil(s.appareil), courante: s.id === sessionId })),
  });
}

const schema = z.object({
  nom: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères.").max(100, "Le nom est trop long (100 caractères au plus)."),
});

// PATCH /api/me/profil — l'utilisateur change son nom. L'e-mail (identifiant de connexion) se change
// par l'administrateur : une faute de frappe bloquerait la connexion.
export async function PATCH(request: NextRequest) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Nom invalide." }, { status: 400 });
  const compte = await prisma.user.update({ where: { id: droits.userId }, data: { nom: lu.data.nom }, select: { nom: true } });
  return NextResponse.json(compte);
}
