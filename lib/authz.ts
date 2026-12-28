import { auth } from "@/lib/auth/serveur";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  isPageKey,
  aLeDroit,
  DROIT_MONTANTS_STATS,
  libelleDroit,
  pageDeCle,
  PAGE_LABELS as LIBELLES_PAGES,
  permissionsAvantGrille,
  ROLE_FLAGS,
  type DroitsUtilisateur,
  type PageKey,
  type RoleFlag,
} from "@/lib/permissions";

export { PAGE_KEYS, PAGE_LABELS, resolvePageKeyFromPathname, isPageKey } from "@/lib/permissions";
export type { PageKey } from "@/lib/permissions";

/**
 * Vérifie, côté serveur (route API), que l'utilisateur connecté a le droit d'accéder
 * à la section `pageKey`. Relit le rôle en base (source de vérité, pas les sections du cookie
 * de session, qui peuvent avoir quelques minutes de retard) — à utiliser en défense en profondeur sur les routes
 * sensibles, en plus du contrôle de navigation fait par le middleware.
 * Retourne une NextResponse d'erreur si l'accès est refusé, ou `null` si autorisé.
 */
export async function requirePage(pageKey: PageKey): Promise<NextResponse | null> {
  return requireAnyPage([pageKey]);
}

/**
 * Sections autorisées de l'utilisateur connecté, relues en base (source de vérité). Retourne
 * une NextResponse d'erreur si non connecté, compte inconnu ou désactivé.
 */
export async function getAllowedPages(): Promise<{ userId: string; pages: Set<PageKey> } | NextResponse> {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: { include: { pages: true } } },
  });

  if (!user || !user.active) {
    return NextResponse.json({ error: "Compte introuvable ou désactivé." }, { status: 403 });
  }

  return { userId, pages: new Set(user.role.pages.map((p) => p.page).filter(isPageKey)) };
}

/**
 * Comme requirePage, mais l'accès est accordé si l'utilisateur a AU MOINS UNE des sections
 * données — pour les routes partagées par plusieurs écrans (ex. la liste des clients sert à la
 * page Clients et au formulaire de proforma). Retourne `null` si autorisé.
 */
export async function requireAnyPage(pageKeys: PageKey[]): Promise<NextResponse | null> {
  const acces = await getAllowedPages();
  if (acces instanceof NextResponse) return acces;
  if (!pageKeys.some((k) => acces.pages.has(k))) {
    return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  }
  return null;
}

/**
 * Retourne `userId` seulement s'il correspond à une ligne `User` existante en base, sinon
 * `null`. Garde-fou hérité de la migration des comptes Clerk : sans lui, affecter
 * `createdById` à un `userId` qui
 * n'a pas encore de `User` local ferait échouer la création (violation de clé étrangère) —
 * on préfère tracer "auteur inconnu" (null) plutôt que casser l'opération.
 */
export async function safeCreatedById(
  tx: Prisma.TransactionClient,
  userId: string | null | undefined
): Promise<string | null> {
  if (!userId) return null;
  const exists = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
  return exists ? userId : null;
}

/** Vérifie que l'utilisateur connecté a le droit de gérer les comptes/rôles. */
export async function requireCanManageUsers(): Promise<NextResponse | null> {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, include: { role: true } });
  if (!user || !user.active || !user.role.canManageUsers) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  return null;
}

// ─── Droits par action ──────────────────────────────────────────────────────────────────────

export interface DroitsServeur extends DroitsUtilisateur {
  userId: string;
  email: string;
}

/** Vrai tant que la migration 20261122100000_droits_par_action n'est pas appliquée. */
function tableDroitsAbsente(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2021" || error.code === "P2022");
}

/**
 * Réponse claire (503) quand une table ou colonne d'une migration non appliquée manque, au lieu
 * d'une « erreur interne ». Renvoie null pour toute autre erreur.
 */
export function reponseMigrationManquante(error: unknown): NextResponse | null {
  if (!tableDroitsAbsente(error)) return null;
  return NextResponse.json(
    {
      error:
        "La base de données n'est pas à jour : une migration n'a pas été appliquée. Lancez « pnpm prisma migrate deploy » sur le serveur, puis réessayez. Rien n'a été enregistré.",
    },
    { status: 503 }
  );
}

/**
 * Droits de l'utilisateur connecté (pages, clés d'action, cases historiques du rôle), relus en
 * base à chaque appel : une case décochée prend effet immédiatement. Repli tant que la migration
 * n'est pas appliquée : chaque page donne toutes ses actions (comportement d'avant la grille).
 */
export async function getDroits(): Promise<DroitsServeur | NextResponse> {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
  }

  let user;
  let permissions: string[];
  try {
    user = await prisma.user.findUnique({
      where: { id: userId },
      include: { role: { include: { pages: true, permissions: true } } },
    });
    permissions = user?.role.permissions.map((p) => p.permission) ?? [];
  } catch (error) {
    if (!tableDroitsAbsente(error)) throw error;
    console.warn("[droits] Table RolePermission absente : lancez `pnpm prisma migrate deploy`. Repli sur les droits par page.");
    user = await prisma.user.findUnique({ where: { id: userId }, include: { role: { include: { pages: true } } } });
    const role = user?.role;
    permissions = role
      ? permissionsAvantGrille(
          role.pages.map((p) => p.page),
          Object.fromEntries(ROLE_FLAGS.map((f) => [f, !!role[f]])) as Record<RoleFlag, boolean>
        )
      : [];
  }

  if (!user || !user.active) {
    return NextResponse.json({ error: "Compte introuvable ou désactivé." }, { status: 403 });
  }

  const flags = Object.fromEntries(ROLE_FLAGS.map((f) => [f, !!user.role[f]])) as Record<RoleFlag, boolean>;
  return {
    userId,
    email: user.email.toLowerCase(),
    pages: user.role.pages.map((p) => p.page).filter(isPageKey),
    permissions,
    flags,
  };
}

/** Vrai si les droits autorisent l'action (page du module + clé, ou case historique). */
export function peut(droits: DroitsUtilisateur, key: string): boolean {
  return aLeDroit(droits, key);
}

/** Message de refus en français pour une action. */
export function refusDroit(key: string): NextResponse {
  const page = pageDeCle(key);
  const detail = page ? ` (page « ${LIBELLES_PAGES[page]} »)` : "";
  return NextResponse.json(
    { error: `Votre rôle n'a pas le droit : « ${libelleDroit(key)} »${detail}. Voyez avec l'administrateur (Paramètres → Rôles).` },
    { status: 403 }
  );
}

/**
 * Rapports faits uniquement de montants (trésorerie, dépenses, ce qui est dû…) : refus sans
 * « Voir les montants des statistiques ». Renvoie null si autorisé.
 */
export async function refusSansMontants(): Promise<NextResponse | null> {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  return peut(droits, DROIT_MONTANTS_STATS) ? null : refusDroit(DROIT_MONTANTS_STATS);
}

/**
 * Garde de route : exige le droit `key` (et la page de son module). Renvoie les droits si
 * autorisé, sinon la réponse d'erreur à renvoyer telle quelle.
 */
export async function requirePermission(key: string): Promise<DroitsServeur | NextResponse> {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!peut(droits, key)) return refusDroit(key);
  return droits;
}
