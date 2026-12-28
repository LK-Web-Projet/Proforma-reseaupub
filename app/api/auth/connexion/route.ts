import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { verifierMotDePasse } from "@/lib/auth/motDePasse";
import { attenteAvantEssai, noterEchec, noterReussite } from "@/lib/auth/essaisConnexion";
import { ouvrirSession } from "@/lib/auth/session";
import { COOKIE_SESSION, optionsCookie } from "@/lib/auth/jeton";
import { origineRequete } from "@/lib/auth/serveur";

const schema = z.object({
  email: z.string().trim().min(1).max(200),
  motDePasse: z.string().min(1).max(200),
});

const REFUS = "E-mail ou mot de passe incorrect.";

// POST /api/auth/connexion — connexion par e-mail et mot de passe (docs/plan-auth-interne.md).
// Route ouverte : c'est elle qui vérifie le mot de passe. Même message que l'e-mail existe ou non.
export async function POST(request: NextRequest) {
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: "Indiquez votre e-mail et votre mot de passe." }, { status: 400 });
  const email = lu.data.email.toLowerCase();
  const origine = await origineRequete();

  const attente = attenteAvantEssai(email, origine.ip);
  if (attente > 0) {
    const minutes = Math.ceil(attente / 60);
    return NextResponse.json(
      { error: `Trop d'essais ratés. Réessayez dans ${minutes} minute${minutes > 1 ? "s" : ""}.` },
      { status: 429, headers: { "Retry-After": String(attente) } }
    );
  }

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, active: true, motDePasseHash: true, sessionSansExpiration: true, doitChangerMotDePasse: true },
  });
  const bon = await verifierMotDePasse(lu.data.motDePasse, user?.motDePasseHash);
  if (!user || !bon) {
    noterEchec(email, origine.ip);
    return NextResponse.json({ error: REFUS }, { status: 401 });
  }
  if (!user.active) {
    return NextResponse.json({ error: "Ce compte est désactivé. Voyez avec l'administrateur." }, { status: 403 });
  }

  noterReussite(email);
  const { jeton, dureeSecondes } = await ouvrirSession(user, origine);
  const reponse = NextResponse.json({ doitChangerMotDePasse: user.doitChangerMotDePasse });
  reponse.cookies.set(COOKIE_SESSION, jeton, optionsCookie(dureeSecondes));
  return reponse;
}
