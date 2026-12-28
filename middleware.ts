import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { resolvePageKeyFromPathname, resolveLandingUrl, isPageKey } from "@/lib/permissions";
import { COOKIE_SESSION, lireJeton } from "@/lib/auth/jeton";

// Connexion gérée par Proforma (docs/plan-auth-interne.md). Le middleware lit le jeton signé du
// cookie (sans base) : connecté ou non, sections autorisées, mot de passe provisoire à changer.
// Les routes API relisent la session en base (lib/auth/serveur.ts) : une session coupée l'est tout de
// suite pour elles.
//
// "/" est redirigée ici (et pas dans un composant serveur) : voir app/page.tsx (bug React/Next connu
// sur un redirect() juste après une lecture de session).

/** Routes ouvertes sans connexion. Les /api/integration/* sont protégées par une clé (lib/integrationAuth.ts). */
const ROUTES_PUBLIQUES = [/^\/sign-in(\/.*)?$/, /^\/favicon\.ico$/, /^\/acces-refuse$/, /^\/api\/integration(\/.*)?$/, /^\/api\/auth\/(connexion|deconnexion)$/];

/** Seules routes permises tant qu'un mot de passe provisoire n'a pas été changé. */
const ROUTES_CHANGEMENT_MDP = [/^\/changer-mot-de-passe$/, /^\/api\/auth\/mot-de-passe$/, /^\/api\/me\/droits$/];

const estPublique = (chemin: string) => ROUTES_PUBLIQUES.some((r) => r.test(chemin));

// --- Origines autorisées pour CORS depuis .env ---
const allowedOrigins = process.env.NEXT_PUBLIC_ALLOWED_ORIGINS ? process.env.NEXT_PUBLIC_ALLOWED_ORIGINS.split(",") : [];

// Contrôle d'accès par page (rôles) : ENABLE_PAGE_PERMISSIONS=true dans .env.
const ENABLE_PAGE_PERMISSIONS = process.env.ENABLE_PAGE_PERMISSIONS === "true";

function refus(req: NextRequest, status: 401 | 403, page: string, message: string) {
  if (req.nextUrl.pathname.startsWith("/api")) return NextResponse.json({ error: message }, { status });
  const url = new URL(page, req.url);
  if (page === "/sign-in" && req.nextUrl.pathname !== "/") url.searchParams.set("retour", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export default async function middleware(req: NextRequest) {
  const chemin = req.nextUrl.pathname;
  const origin = req.headers.get("origin") || "";
  const jeton = estPublique(chemin) && chemin !== "/sign-in" ? null : await lireJeton(req.cookies.get(COOKIE_SESSION)?.value);
  const pages = (jeton?.pages ?? []).filter(isPageKey);

  // ----- Racine "/" : vers la connexion ou la première section autorisée.
  if (chemin === "/") {
    if (!jeton) return NextResponse.redirect(new URL("/sign-in", req.url));
    if (jeton.changerMdp) return NextResponse.redirect(new URL("/changer-mot-de-passe", req.url));
    return NextResponse.redirect(new URL(ENABLE_PAGE_PERMISSIONS ? resolveLandingUrl(pages) : "/facture", req.url));
  }

  // Déjà connecté : la page de connexion renvoie à l'accueil.
  if (chemin === "/sign-in" && jeton) return NextResponse.redirect(new URL("/", req.url));

  if (!estPublique(chemin)) {
    // ----- Connexion -----
    if (!jeton) return refus(req, 401, "/sign-in", "Non authentifié.");

    // ----- Mot de passe provisoire : à changer avant tout le reste.
    if (jeton.changerMdp && !ROUTES_CHANGEMENT_MDP.some((r) => r.test(chemin))) {
      return refus(req, 403, "/changer-mot-de-passe", "Changez d'abord votre mot de passe provisoire.");
    }

    // ----- Autorisation par page (rôles) -----
    if (ENABLE_PAGE_PERMISSIONS && !chemin.startsWith("/api")) {
      const pageKey = resolvePageKeyFromPathname(chemin);
      if (pageKey && !pages.includes(pageKey)) return NextResponse.redirect(new URL("/acces-refuse", req.url));
    }
  }

  // ----- CORS -----
  const res = NextResponse.next();
  if (allowedOrigins.includes(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  return res;
}

export const config = {
  // Node (et pas Edge) : AUTH_SECRET lu au démarrage du serveur, comme les autres variables.
  runtime: "nodejs",
  matcher: [
    // Toutes les pages sauf assets (_next, fichiers statiques)
    "/((?!_next|.*\\..*).*)",
    // Toutes les API
    "/(api|trpc)(.*)",
    // Fichiers déposés (public/Upload : états de paiement, justificatifs, RIB, bons…). Le premier
    // motif exclut tout chemin avec un point, donc les fichiers : sans cette ligne ils seraient
    // servis à n'importe qui connaissant l'URL. Ici, connexion obligatoire (redirection sign-in).
    "/Upload/(.*)",
    // Documentation interne (public/docs : guides de processus) : connexion obligatoire.
    "/docs/(.*)",
  ],
};
