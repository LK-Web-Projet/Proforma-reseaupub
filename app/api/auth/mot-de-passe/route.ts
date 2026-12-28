import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { chiffrerMotDePasse, refusMotDePasse, verifierMotDePasse } from "@/lib/auth/motDePasse";
import { fermerSessionsDuCompte, ouvrirSession } from "@/lib/auth/session";
import { COOKIE_SESSION, optionsCookie } from "@/lib/auth/jeton";
import { origineRequete } from "@/lib/auth/serveur";

const schema = z.object({
  actuel: z.string().min(1).max(200),
  nouveau: z.string().max(200),
});

// POST /api/auth/mot-de-passe — l'utilisateur change son mot de passe (aussi après un mot de passe
// provisoire donné par l'admin). Ses autres sessions sont coupées ; celle-ci est remplacée.
export async function POST(request: NextRequest) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: "Indiquez le mot de passe actuel et le nouveau." }, { status: 400 });
  const { actuel, nouveau } = lu.data;

  const refus = refusMotDePasse(nouveau);
  if (refus) return NextResponse.json({ error: refus }, { status: 400 });
  if (nouveau === actuel) return NextResponse.json({ error: "Le nouveau mot de passe doit être différent de l'actuel." }, { status: 400 });

  const user = await prisma.user.findUnique({
    where: { id: droits.userId },
    select: { id: true, motDePasseHash: true, sessionSansExpiration: true },
  });
  if (!user || !(await verifierMotDePasse(actuel, user.motDePasseHash))) {
    return NextResponse.json({ error: "Mot de passe actuel incorrect." }, { status: 400 });
  }

  await prisma.user.update({ where: { id: user.id }, data: { motDePasseHash: await chiffrerMotDePasse(nouveau), doitChangerMotDePasse: false } });
  await fermerSessionsDuCompte(user.id);
  const { jeton, dureeSecondes } = await ouvrirSession({ ...user, doitChangerMotDePasse: false }, { ...(await origineRequete()), nouvelleConnexion: false });
  const reponse = NextResponse.json({ ok: true });
  reponse.cookies.set(COOKIE_SESSION, jeton, optionsCookie(dureeSecondes));
  return reponse;
}
