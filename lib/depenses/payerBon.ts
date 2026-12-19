import { Prisma } from "@prisma/client";
import { BUDGET_EPSILON, etatDepensable, getLigneDisponible } from "@/lib/budgetSuivi";
import { partsParLigneBudget, repartirParLigneBudget, type PartLigneBudget } from "@/lib/commandeFournisseurLiasse";
import { partsDuBon, SELECT_PARTS_BON } from "@/lib/commandeFournisseurSuivi";
import { DepenseError, enregistrerDepense, type EntreeDepense } from "@/lib/depenses/enregistrerDepense";

type Db = Prisma.TransactionClient;

/** Un paiement de bon enregistre une dépense par ligne de budget : plus long que les 30 s habituelles. */
export const DUREE_PAIEMENT_BON = { maxWait: 10_000, timeout: 60_000 };

const fmt = (n: number) => `${Math.max(n, 0).toLocaleString("fr-FR")} FCFA`;

/** Une ligne de budget qui finance un bon : sa part du bon, ce qui en reste à payer, et son disponible. */
export interface LigneBudgetDuBon {
  id: string;
  designation: string;
  categorie: string | null;
  budgetId: string;
  budgetNumero: string;
  /** Part nette du bon financée par cette ligne, payé et reste de cette part. */
  partBon: number;
  payeBon: number;
  resteBon: number;
  /** Ce qui reste sur la ligne de budget (plafond − dépensé). */
  resteLigne: number;
}

/** Lignes de budget d'un bon (ordre de ses produits), avec la part du bon de chacune. Vide : bon sans budget. */
export async function lignesBudgetDuBonDetail(db: Db, commandeId: string): Promise<LigneBudgetDuBon[]> {
  const c = await db.commandeFournisseur.findUnique({ where: { id: commandeId }, select: SELECT_PARTS_BON });
  if (!c) return [];
  const groupes = partsParLigneBudget(partsDuBon(c));
  if (groupes.length === 0) return [];
  const lignes = await db.demandeBudgetLigne.findMany({
    where: { id: { in: groupes.map((g) => g.ligneBudgetId) } },
    include: { demandeBudget: { select: { id: true, numero: true } } },
  });
  const resultat: LigneBudgetDuBon[] = [];
  for (const g of groupes) {
    const l = lignes.find((x) => x.id === g.ligneBudgetId);
    if (!l) continue;
    const d = await getLigneDisponible(db, l);
    resultat.push({
      id: l.id,
      designation: l.designation,
      categorie: l.categorie,
      budgetId: l.demandeBudget.id,
      budgetNumero: l.demandeBudget.numero,
      partBon: g.part,
      payeBon: g.paye,
      resteBon: Math.max(g.reste, 0),
      resteLigne: d.reste,
    });
  }
  return resultat;
}

/**
 * Ce qui empêche de payer, vérifié sur TOUTES les lignes de budget du bon (et pas seulement la
 * première) : le paiement de sa facture les consomme toutes d'un coup, une seule bloquée arrête tout.
 * `solde` : contrôle aussi que chaque ligne peut payer le reste de sa part.
 */
export async function blocagesLignesDuBon(db: Db, lignes: LigneBudgetDuBon[], opts: { solde: boolean }): Promise<string[]> {
  const blocages = new Set<string>();
  for (const l of lignes) {
    if (l.resteBon <= BUDGET_EPSILON) continue;
    const demande = await db.demandeBudget.findUnique({
      where: { id: l.budgetId },
      select: { id: true, numero: true, type: true, statut: true, validatedAt: true },
    });
    if (!demande) continue;
    const etat = await etatDepensable(db, demande, l);
    if (!etat.depensable && etat.motif) blocages.add(etat.motif);
    if (opts.solde && l.resteBon > l.resteLigne + BUDGET_EPSILON) {
      blocages.add(`Ligne de budget « ${l.designation} » : il reste ${fmt(l.resteLigne)} pour ${fmt(l.resteBon)} à payer. Demandez un dépassement.`);
    }
  }
  return [...blocages];
}

/**
 * Paiement d'un bon de commande financé par un budget (avance, ou solde de sa facture), pour tout le
 * bon : réparti entre ses lignes de budget au prorata du reste de leur part — UNE dépense par ligne
 * (enregistrerDepense : caisse, ligne, proforma, imputations), toutes dans la transaction appelante.
 * Bon sur une seule ligne : une seule dépense, comme avant. Les notes précisent la part de chaque ligne.
 */
export async function payerBonSurSesLignes(
  tx: Db,
  e: Omit<EntreeDepense, "ligneBudgetId" | "demandeBudgetId" | "ligneCommandeId"> & { commandeId: string }
) {
  const c = await tx.commandeFournisseur.findUnique({ where: { id: e.commandeId }, select: { numero: true, ...SELECT_PARTS_BON } });
  if (!c) throw new DepenseError("Bon de commande introuvable.");
  const groupes: PartLigneBudget[] = partsParLigneBudget(partsDuBon(c));
  if (groupes.length === 0) throw new DepenseError(`Le bon de commande ${c.numero} n'est rattaché à aucune ligne de budget.`);

  const repartition =
    groupes.length === 1 ? [{ ligneBudgetId: groupes[0].ligneBudgetId, montant: e.montant }] : repartirParLigneBudget(e.montant, groupes);
  if (repartition.length === 0) throw new DepenseError(`Le bon de commande ${c.numero} n'a plus de reste à payer.`);

  const lignes = await tx.demandeBudgetLigne.findMany({
    where: { id: { in: repartition.map((r) => r.ligneBudgetId) } },
    select: { id: true, designation: true, demandeBudgetId: true },
  });
  const plusieurs = repartition.length > 1;
  const resultats = [];
  for (const r of repartition) {
    const ligne = lignes.find((l) => l.id === r.ligneBudgetId);
    if (!ligne) throw new DepenseError("Ligne de budget du bon introuvable.");
    resultats.push(
      await enregistrerDepense(tx, {
        ...e,
        montant: r.montant,
        ligneBudgetId: ligne.id,
        demandeBudgetId: ligne.demandeBudgetId,
        notes: plusieurs
          ? `${e.notes ? `${e.notes} — ` : ""}part de la ligne « ${ligne.designation} » : ${fmt(r.montant)} sur ${fmt(e.montant)}`
          : e.notes,
      })
    );
  }
  return { resultats, repartition };
}
