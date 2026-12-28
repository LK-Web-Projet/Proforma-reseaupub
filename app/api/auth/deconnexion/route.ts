import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_SESSION, lireJeton } from "@/lib/auth/jeton";
import { fermerSession } from "@/lib/auth/session";

// POST /api/auth/deconnexion — ferme la session en cours et retire le cookie. Route ouverte : sans
// session valide, elle retire seulement le cookie.
export async function POST() {
  const magasin = await cookies();
  const jeton = await lireJeton(magasin.get(COOKIE_SESSION)?.value);
  if (jeton) await fermerSession(jeton.sid);
  const reponse = NextResponse.json({ ok: true });
  reponse.cookies.set(COOKIE_SESSION, "", { path: "/", maxAge: 0 });
  return reponse;
}
