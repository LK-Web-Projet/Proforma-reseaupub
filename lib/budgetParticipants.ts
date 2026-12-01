import type { Prisma, TypeBudget } from "@prisma/client";
import prisma from "@/lib/prisma";
import { estConcerneLigne, estResponsable, ligneVisible, type CompteBudget, type LigneVisible } from "@/lib/budgetPortee";
import { aLeDroit, isPageKey, type RoleFlag } from "@/lib/permissions";
import { typeValideParAdmin } from "@/lib/budgetTypes";

/**
 * Qui prévenir d'un événement sur un budget ou l'une de ses lignes : les trois profils (valideur,
 * comptable, personnes concernées par la ligne), jamais celui qui vient d'agir, et toujours
 * seulement ceux qui ont le droit de voir la ligne. Sans dépendance à Clerk.
 */

type Db = Prisma.TransactionClient;

export interface CompteParticipant extends CompteBudget {
  canPay: boolean;
  canValidate: boolean;
  canValidateMensuel: boolean;
}

interface Budget {
  id: string;
  type: TypeBudget;
  statut: string;
  montantTotal: unknown;
  requesterEmail: string;
  responsableEmail: string | null;
  collectif: boolean;
}

const minuscule = (e: string) => e.trim().toLowerCase();

/** Comptes actifs avec leurs droits budget, et toutes les adresses connues (comptes désactivés compris). */
export async function chargerComptes(db: Db = prisma): Promise<{ actifs: CompteParticipant[]; connus: Set<string> }> {
  const users = await db.user.findMany({
    select: {
      email: true,
      active: true,
      role: {
        select: {
          canManageUsers: true,
          canValidateBudgetMensuel: true,
          canValidateBudget: true,
          canPayBudget: true,
          canSaisirCaisse: true,
          canSaisirPetiteDepense: true,
          pages: { select: { page: true } },
          permissions: { where: { permission: { in: ["budget.toutesLignes", "budget.preparer"] } }, select: { permission: true } },
        },
      },
      departements: { select: { departementId: true } },
    },
  });
  const actifs = users
    .filter((u) => u.active)
    .map((u): CompteParticipant => {
      const { pages, permissions, ...flags } = u.role;
      const droits = { pages: pages.map((p) => p.page).filter(isPageKey), permissions: permissions.map((p) => p.permission), flags: flags as Record<RoleFlag, boolean> };
      return {
        email: minuscule(u.email),
        toutesLignes: aLeDroit(droits, "budget.toutesLignes"),
        preparer: aLeDroit(droits, "budget.preparer"),
        departementIds: u.departements.map((d) => d.departementId),
        canPay: flags.canPayBudget,
        canValidate: flags.canValidateBudget,
        canValidateMensuel: flags.canValidateBudgetMensuel,
      };
    });
  return { actifs, connus: new Set(users.map((u) => minuscule(u.email))) };
}

/** Peut valider ce budget (même matrice que refusValidation, demandeur exclu). */
function estValideur(c: CompteParticipant, b: Budget, plafond: number): boolean {
  if (c.email === minuscule(b.requesterEmail)) return false;
  return typeValideParAdmin(b.type) || Number(b.montantTotal) > plafond ? c.canValidateMensuel : c.canValidate || c.canValidateMensuel;
}

const estCompta = (c: CompteParticipant, b: Budget) => c.canPay || (b.collectif && c.preparer);

/**
 * Participants à une ligne, sans `acteur` : personnes concernées (auteur, son département dans un
 * budget collectif, demandeur, responsable), comptables, valideurs, et ceux qui ont déjà écrit dans
 * la discussion. Pendant la préparation, les valideurs ne sont prévenus que s'ils y participent :
 * côté comptable, on prévient ceux qui préparent le budget (sans les administrateurs, sauf s'ils
 * sont les seuls à pouvoir le préparer).
 */
export async function participantsLigne(
  b: Budget,
  l: LigneVisible & { id?: string },
  opts: { acteur: string; plafond: number; db?: Db }
): Promise<string[]> {
  const db = opts.db ?? prisma;
  const [{ actifs, connus }, commentaires] = await Promise.all([
    chargerComptes(db),
    l.id ? db.budgetCommentaire.findMany({ where: { ligneId: l.id }, select: { auteurEmail: true }, distinct: ["auteurEmail"] }) : [],
  ]);
  const ontEcrit = new Set(commentaires.map((c) => minuscule(c.auteurEmail)));
  const enPreparation = b.statut === "EN_PREPARATION";
  const preparateurs = actifs.filter((c) => c.preparer);
  const preparateursComptables = preparateurs.filter((c) => !c.canValidateMensuel);
  const aPrevenirEnPreparation = new Set((preparateursComptables.length > 0 ? preparateursComptables : preparateurs).map((c) => c.email));

  const emails = actifs
    .filter((c) => ligneVisible(c, b, l))
    .filter(
      (c) =>
        estConcerneLigne(c, b, l) ||
        ontEcrit.has(c.email) ||
        (enPreparation ? aPrevenirEnPreparation.has(c.email) : estCompta(c, b) || estValideur(c, b, opts.plafond))
    )
    .map((c) => c.email);
  // Demandeur, responsable ou auteur sans compte dans l'application : prévenus par e-mail.
  const sansCompte = [b.requesterEmail, b.responsableEmail, l.ajouteeParEmail].filter((e): e is string => !!e).map(minuscule).filter((e) => !connus.has(e));
  const acteur = minuscule(opts.acteur);
  return [...new Set([...emails, ...sansCompte])].filter((e) => e !== acteur);
}

/** Un groupe de destinataires qui voient exactement les mêmes lignes du budget. */
export interface GroupeBudget {
  emails: string[];
  comptable: boolean;
  /** Tout le budget ; sinon seulement `ligneIds`, sans le total. */
  complet: boolean;
  ligneIds: string[];
}

/**
 * Participants à un budget entier (validé, rejeté), sans `acteur`, regroupés par ce qu'ils ont le droit
 * de voir : chacun ne reçoit que ses lignes.
 */
export async function groupesBudget(
  b: Budget & { lignes: (LigneVisible & { id: string })[] },
  opts: { acteur: string; plafond: number; db?: Db }
): Promise<GroupeBudget[]> {
  const { actifs, connus } = await chargerComptes(opts.db ?? prisma);
  const acteur = minuscule(opts.acteur);
  const groupes = new Map<string, GroupeBudget>();
  const ajouter = (email: string, comptable: boolean, visibles: string[]) => {
    if (email === acteur) return;
    const complet = visibles.length === b.lignes.length;
    const cle = `${comptable}|${complet ? "tout" : visibles.join(",")}`;
    const g = groupes.get(cle) ?? { emails: [], comptable, complet, ligneIds: visibles };
    if (!g.emails.includes(email)) g.emails.push(email);
    groupes.set(cle, g);
  };
  for (const c of actifs) {
    const lignes = b.lignes.filter((l) => ligneVisible(c, b, l));
    const concerne = estResponsable(c, b) || c.email === minuscule(b.requesterEmail) || lignes.some((l) => estConcerneLigne(c, b, l));
    const comptable = estCompta(c, b);
    if (!concerne && !comptable && !estValideur(c, b, opts.plafond)) continue;
    // Ne voit aucune ligne : seul le comptable est prévenu (sans aucun détail), comme avant.
    if (lignes.length === 0 && b.lignes.length > 0 && !comptable) continue;
    ajouter(c.email, comptable, lignes.map((l) => l.id));
  }
  for (const e of [b.requesterEmail, b.responsableEmail]) {
    if (e && !connus.has(minuscule(e))) ajouter(minuscule(e), false, b.lignes.map((l) => l.id));
  }
  return [...groupes.values()];
}
