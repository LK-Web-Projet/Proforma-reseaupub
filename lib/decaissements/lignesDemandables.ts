import { Prisma, StatutDemandeBudget, StatutLigneBudget } from "@prisma/client";
import { getLigneDisponible, lignesASignerBloquees, signatureBloqueDepenses } from "@/lib/budgetSuivi";
import { typeBudgetLabel } from "@/lib/budgetTypes";
import { refusDemande, type CompteDecaissement } from "@/lib/decaissements/regles";

type Db = Prisma.TransactionClient;

// Bouton « Décaissement sur budget » de la page Décaissements (ajout du 01/01/2027) : les budgets
// ouverts et leurs lignes sur lesquelles ce compte peut demander un décaissement — les mêmes règles que
// le bouton « Décaissement » d'une ligne sur la fiche du budget.

const STATUTS_OUVERTS: StatutDemandeBudget[] = [StatutDemandeBudget.VALIDEE, StatutDemandeBudget.EN_COURS, StatutDemandeBudget.VALIDATION_PARTIELLE];
/** Au-delà, les plus récents seulement (la recherche de la fenêtre suffit). */
const MAX_BUDGETS = 150;

export interface LigneDemandable {
  id: string;
  designation: string;
  departement: string | null;
  reste: number;
}

export interface BudgetDemandable {
  id: string;
  numero: string;
  libelle: string;
  lignes: LigneDemandable[];
}

/** Ligne où ce compte peut demander : accordée, et il est du département de la ligne ou a demandé le budget. */
export const ligneDemandable = (
  c: Pick<CompteDecaissement, "email" | "departementIds">,
  budget: { requesterEmail: string },
  ligne: { statutValidation: string; departementId: string | null }
): boolean =>
  ligne.statutValidation === StatutLigneBudget.ACCORDEE &&
  refusDemande(c, { departementId: ligne.departementId, demandeurBudgetEmail: budget.requesterEmail }) === null;

const moisFr = (d: Date) => d.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const court = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export async function budgetsDemandables(db: Db, c: Pick<CompteDecaissement, "email" | "departementIds">): Promise<BudgetDemandable[]> {
  const budgets = await db.demandeBudget.findMany({
    where: {
      statut: { in: STATUTS_OUVERTS },
      OR: [
        { requesterEmail: { equals: c.email, mode: "insensitive" } },
        ...(c.departementIds.length > 0 ? [{ lignes: { some: { statutValidation: StatutLigneBudget.ACCORDEE, departementId: { in: [...c.departementIds] } } } }] : []),
      ],
    },
    orderBy: { createdAt: "desc" },
    take: MAX_BUDGETS,
    select: {
      id: true,
      numero: true,
      type: true,
      statut: true,
      validatedAt: true,
      periodeMois: true,
      contexteMotivation: true,
      requesterEmail: true,
      lignes: {
        where: { statutValidation: StatutLigneBudget.ACCORDEE },
        orderBy: { designation: "asc" },
        select: { id: true, designation: true, montant: true, montantAccorde: true, statutValidation: true, departementId: true, departement: { select: { nom: true } } },
      },
    },
  });

  const resultat: BudgetDemandable[] = [];
  for (const b of budgets) {
    const lignes = b.lignes.filter((l) => ligneDemandable(c, b, l));
    if (lignes.length === 0) continue;
    // Budget qui attend son scan signé, ou lignes ajoutées après coup pas encore signées : écartés.
    if (await signatureBloqueDepenses(db, b)) continue;
    const aSigner = await lignesASignerBloquees(db, b);
    const demandables: LigneDemandable[] = [];
    for (const l of lignes) {
      if (aSigner.has(l.id)) continue;
      const dispo = await getLigneDisponible(db, l);
      demandables.push({ id: l.id, designation: l.designation, departement: l.departement?.nom ?? null, reste: Math.max(dispo.reste, 0) });
    }
    if (demandables.length === 0) continue;
    const periode = b.periodeMois ? ` ${moisFr(b.periodeMois)}` : "";
    resultat.push({
      id: b.id,
      numero: b.numero,
      libelle: `${b.numero} — ${typeBudgetLabel(b.type)}${periode} — ${court(b.contexteMotivation.replace(/\s+/g, " ").trim())}`,
      lignes: demandables,
    });
  }
  return resultat;
}
