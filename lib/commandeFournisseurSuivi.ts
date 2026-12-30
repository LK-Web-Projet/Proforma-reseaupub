import { NatureDepense, Prisma, StatutCommandeFournisseur, StatutDemandeBudget, StatutFactureFournisseur } from "@prisma/client";
import { BUDGET_EPSILON, getLigneDisponible, signatureBloqueDepenses } from "@/lib/budgetSuivi";
import { TYPES_BUDGET_BON_HORS_CAMPAGNE, typeBudgetLabel } from "@/lib/budgetTypes";
import { etatLiasse, partsBudgetCommande, payeSurCommande, repartirSurParts, type PartBudgetCommande } from "@/lib/commandeFournisseurLiasse";
import { exigeBonDeCommande } from "@/lib/typeFournisseur";

type Db = Prisma.TransactionClient;

/**
 * Montant réservé sur un bon de commande ou une facture par les décaissements en cours (pas encore
 * payés, docs/plan-decaissements-budget.md) : il n'est plus payable depuis un autre écran. Le
 * décaissement en train d'être payé n'y est plus (il est passé « Payée » juste avant).
 */
export async function reserveParDecaissements(tx: Db, ou: { commandeId: string } | { factureFournisseurId: string }): Promise<number> {
  const r = await tx.decaissementBudget.aggregate({
    where: { ...ou, statut: { in: ["A_VALIDER", "DEMANDEE", "A_PAYER"] } },
    _sum: { montant: true },
  });
  return Number(r?._sum?.montant ?? 0);
}

const mentionReserve = (reserve: number) => (reserve > BUDGET_EPSILON ? ` (${fmt(reserve)} réservés par des décaissements en cours)` : "");

/** Erreur métier d'un paiement sur bon de commande → 400 avec le message tel quel. */
export class PaiementCommandeError extends Error {}

const fmt = (n: number) => `${Math.max(n, 0).toLocaleString("fr-FR")} FCFA`;

/** Répartition saisie d'un produit entre des lignes de budget : part H.T. sur chaque ligne. */
export interface BudgetProduitSaisi {
  ligneBudgetId: string;
  montantHT: number;
}

/**
 * Lignes de budget d'un bon, à partir de ce qui est saisi : la répartition choisie pour un produit
 * (une ou plusieurs lignes, montants H.T. dont la somme = prix total du produit), sinon tout le produit
 * sur la ligne principale. La ligne principale enregistrée sur le bon est la première ligne du premier
 * produit. Aucune ligne : bon sans budget (campagne sans budget). `erreur` : répartition incohérente.
 */
export function lignesBudgetDuBon(
  principale: string | null | undefined,
  produits: { designation?: string; prixTotal: number; budgets?: BudgetProduitSaisi[] | null }[]
): { principale: string | null; parProduit: BudgetProduitSaisi[][]; erreur: string | null } {
  const defaut = principale || produits.find((p) => p.budgets?.length)?.budgets?.[0].ligneBudgetId || null;
  let erreur: string | null = null;
  const parProduit = produits.map((p, i) => {
    const nom = p.designation ? `« ${p.designation} »` : `n° ${i + 1}`;
    if (!p.budgets || p.budgets.length === 0) return defaut ? [{ ligneBudgetId: defaut, montantHT: p.prixTotal }] : [];
    if (new Set(p.budgets.map((b) => b.ligneBudgetId)).size !== p.budgets.length) {
      erreur ??= `Le produit ${nom} est réparti deux fois sur la même ligne de budget.`;
    }
    if (p.budgets.some((b) => !(b.montantHT > 0)) && p.prixTotal > 0) {
      erreur ??= `Le produit ${nom} : chaque ligne de budget de la répartition doit avoir un montant.`;
    }
    const somme = p.budgets.reduce((s, b) => s + b.montantHT, 0);
    if (Math.abs(somme - p.prixTotal) > 1) {
      erreur ??= `Le produit ${nom} : la répartition (${fmt(somme)}) doit être égale à son prix total H.T. (${fmt(p.prixTotal)}).`;
    }
    // Écart d'arrondi (≤ 1 F) reporté sur la dernière ligne : la somme est exacte.
    const ecart = Math.round((p.prixTotal - somme) * 100) / 100;
    return p.budgets.map((b, k) => ({ ligneBudgetId: b.ligneBudgetId, montantHT: k === p.budgets!.length - 1 ? b.montantHT + ecart : b.montantHT }));
  });
  return { principale: parProduit[0]?.[0]?.ligneBudgetId ?? defaut, parProduit, erreur };
}

/** Ce qu'il faut charger d'un bon pour calculer ses parts par produit et par ligne de budget. */
export const SELECT_PARTS_BON = {
  montantNet: true,
  totalHT: true,
  ligneBudgetId: true,
  lignes: { select: { id: true, designation: true, prixTotal: true, budgets: { select: { ligneBudgetId: true, montantHT: true } } } },
  imputations: { select: { ligneCommandeId: true, ligneBudgetId: true, montant: true, annuleeAt: true } },
} satisfies Prisma.CommandeFournisseurSelect;

/** Parts d'un bon (produit × ligne de budget) avec payé et reste : voir partsBudgetCommande. */
export function partsDuBon(c: Parameters<typeof partsBudgetCommande>[0]): PartBudgetCommande[] {
  return partsBudgetCommande(c);
}

/**
 * Contrôles d'une avance ou d'un solde sur un bon de commande (procédure, section 4), à appeler
 * dans la transaction de la dépense, APRÈS les contrôles de la ligne de budget éventuelle :
 * - avec budget : le BC finance CETTE ligne de budget ; sans budget (campagne sans budget) : le BC
 *   n'est rattaché à aucune ligne de budget et il est lié à la proforma de la dépense ;
 * - le BC est validé (signé par la DG) ou livré ; AVANCE : BC signé joint ; SOLDE : liasse complète
 *   et facture fournisseur du BC choisie ;
 * - le montant ne dépasse ni le reste du BC, ni celui de la ligne de produit visée ; sans ligne de
 *   produit (« tout le bon »), il est réparti au prorata du reste de chaque ligne.
 * Le payé vient des imputations (ImputationCommande), quelle que soit l'origine du paiement.
 * Verrouille le BC (deux paiements simultanés ne peuvent pas dépasser son montant ensemble).
 */
export async function controlerPaiementCommande(
  tx: Db,
  opts: {
    commandeId: string;
    ligneBudgetId: string | null;
    invoiceId?: string | null;
    nature: NatureDepense;
    montant: number;
    factureFournisseurId?: string | null;
    ligneCommandeId?: string | null;
  }
) {
  if (opts.nature === NatureDepense.NORMALE) {
    throw new PaiementCommandeError("Un paiement sur bon de commande est une avance ou un solde.");
  }
  await tx.$queryRaw`SELECT id FROM "CommandeFournisseur" WHERE id = ${opts.commandeId} FOR UPDATE`;
  const commande = await tx.commandeFournisseur.findUnique({
    where: { id: opts.commandeId },
    include: {
      documents: { select: { kind: true } },
      factures: { select: { id: true, reference: true, pieceJointe: true, status: true } },
      lignes: { select: { id: true, designation: true, prixTotal: true, budgets: { select: { ligneBudgetId: true, montantHT: true, ligneBudget: { select: { designation: true } } } } } },
      imputations: { select: { ligneCommandeId: true, ligneBudgetId: true, montant: true, annuleeAt: true } },
      proformas: { select: { invoiceId: true } },
      ligneBudget: { select: { designation: true, demandeBudget: { select: { numero: true } } } },
    },
  });
  if (!commande) throw new PaiementCommandeError("Bon de commande introuvable.");
  // Lignes de budget qui financent le bon (parts de ses produits, toutes du même budget).
  const parts = partsDuBon(commande);
  const lignesDuBon = new Set(parts.map((p) => p.ligneBudgetId).filter(Boolean) as string[]);
  if (opts.ligneBudgetId) {
    if (!lignesDuBon.has(opts.ligneBudgetId)) {
      throw new PaiementCommandeError(`Le bon de commande ${commande.numero} ne finance pas cette ligne de budget.`);
    }
  } else {
    if (lignesDuBon.size > 0) {
      throw new PaiementCommandeError(
        `Le bon de commande ${commande.numero} est financé par le budget ${commande.ligneBudget?.demandeBudget.numero} (ligne « ${commande.ligneBudget?.designation} ») : payez-le depuis ce budget.`
      );
    }
    if (opts.invoiceId && !commande.proformas.some((p) => p.invoiceId === opts.invoiceId)) {
      throw new PaiementCommandeError(`Le bon de commande ${commande.numero} n'est pas lié à cette proforma.`);
    }
  }
  if (commande.statut !== StatutCommandeFournisseur.VALIDEE && commande.statut !== StatutCommandeFournisseur.LIVREE) {
    throw new PaiementCommandeError(
      commande.statut === StatutCommandeFournisseur.PAYEE
        ? `Le bon de commande ${commande.numero} est déjà entièrement payé.`
        : `Le bon de commande ${commande.numero} n'est pas validé : il doit être signé par la DG avant tout paiement.`
    );
  }

  const liasse = etatLiasse(commande.documents, commande.factures);
  if (!liasse.bcSigne) {
    throw new PaiementCommandeError(`Joignez d'abord le scan du bon de commande ${commande.numero} signé par la DG.`);
  }
  let facture: { id: string } | null = null;
  if (opts.nature === NatureDepense.SOLDE) {
    // Liasse complète (bordereau signé ou attestation + facture) exigée par défaut ; réglable dans
    // Paramètres → Rôles. La facture du bon reste exigée dans tous les cas (ci-dessous).
    const config = await tx.entrepriseConfig.findUnique({ where: { id: "singleton" }, select: { liasseExigeePourSolde: true } });
    const liasseExigee = config?.liasseExigeePourSolde ?? true;
    if (liasseExigee && !liasse.complete) {
      throw new PaiementCommandeError(
        `Solde impossible : la liasse du bon de commande ${commande.numero} est incomplète (manque : ${liasse.manquantes.join(", ")}).`
      );
    }
    if (!opts.factureFournisseurId) throw new PaiementCommandeError("Choisissez la facture fournisseur réglée par ce solde.");
    const f = commande.factures.find((x) => x.id === opts.factureFournisseurId);
    if (!f) throw new PaiementCommandeError("Cette facture n'est pas rattachée à ce bon de commande.");
    if (f.status !== StatutFactureFournisseur.EN_ATTENTE) {
      throw new PaiementCommandeError(`La facture ${f.reference} n'est pas en attente de paiement.`);
    }
    facture = { id: f.id };
  }

  const reste = Number(commande.montantNet) - payeSurCommande(commande.imputations);
  const reserveBon = await reserveParDecaissements(tx, { commandeId: commande.id });
  if (opts.montant > reste - reserveBon + BUDGET_EPSILON) {
    throw new PaiementCommandeError(`Montant supérieur au reste du bon de commande ${commande.numero} : il reste ${fmt(Math.max(reste - reserveBon, 0))}${mentionReserve(reserveBon)}.`);
  }

  // Bon réparti sur plusieurs lignes de budget : la dépense d'une ligne ne paie que les parts de cette
  // ligne, dans la limite de leur reste.
  const partsVisees = opts.ligneBudgetId ? parts.filter((p) => p.ligneBudgetId === opts.ligneBudgetId) : parts;
  if (opts.ligneBudgetId && lignesDuBon.size > 1) {
    const resteLigne = partsVisees.reduce((s, p) => s + p.reste, 0);
    if (opts.montant > resteLigne + BUDGET_EPSILON) {
      const nom = commande.lignes.flatMap((l) => l.budgets).find((b) => b.ligneBudgetId === opts.ligneBudgetId)?.ligneBudget.designation ?? "";
      throw new PaiementCommandeError(
        `Le bon de commande ${commande.numero} est réparti sur plusieurs lignes de budget : il reste ${fmt(resteLigne)} à payer sur la part de la ligne « ${nom} ».`
      );
    }
  }

  // Part(s) imputée(s) : un produit précis (sa part sur cette ligne de budget), ou « tout le bon » au
  // prorata du reste de chaque part.
  let repartition: { ligneCommandeId: string; ligneBudgetId: string | null; montant: number }[];
  if (opts.ligneCommandeId) {
    const part = partsVisees.find((p) => p.ligneCommandeId === opts.ligneCommandeId);
    if (!part) {
      throw new PaiementCommandeError(
        parts.some((p) => p.ligneCommandeId === opts.ligneCommandeId)
          ? "Ce produit du bon n'est pas financé par cette ligne de budget."
          : "Cette ligne de produit n'appartient pas au bon de commande."
      );
    }
    if (opts.montant > part.reste + BUDGET_EPSILON) {
      throw new PaiementCommandeError(`Montant supérieur au reste de la ligne « ${part.designation} » du bon : il reste ${fmt(part.reste)}.`);
    }
    repartition = [{ ligneCommandeId: part.ligneCommandeId, ligneBudgetId: part.ligneBudgetId, montant: opts.montant }];
  } else {
    repartition = repartirSurParts(opts.montant, partsVisees);
    if (repartition.length === 0) throw new PaiementCommandeError(`Le bon de commande ${commande.numero} n'a plus de reste à payer.`);
  }
  // Le bon est entièrement payé après ce paiement : sa facture passe « payée » (avec plusieurs lignes de
  // budget, le solde se fait en une dépense par ligne ; la facture attend la dernière).
  const soldeBon = reste - opts.montant <= BUDGET_EPSILON;
  return { commande, facture, liasse, reste, repartition, soldeBon };
}

/** Enregistre les imputations d'un paiement (une par ligne de produit) sur son écriture de caisse. */
export async function enregistrerImputations(
  tx: Db,
  opts: {
    commandeId: string;
    repartition: { ligneCommandeId: string; ligneBudgetId?: string | null; montant: number }[];
    cashJournalEntryId: number;
    nature: NatureDepense;
    factureFournisseurId?: string | null;
  }
) {
  await tx.imputationCommande.createMany({
    data: opts.repartition.map((r) => ({
      commandeId: opts.commandeId,
      ligneCommandeId: r.ligneCommandeId,
      ligneBudgetId: r.ligneBudgetId ?? null,
      cashJournalEntryId: opts.cashJournalEntryId,
      montant: r.montant,
      nature: opts.nature,
      factureFournisseurId: opts.factureFournisseurId ?? null,
    })),
  });
}

/**
 * Statut « Payée » automatique : un bon validé ou livré dont le reste est nul passe PAYEE ; un bon
 * PAYEE qui retrouve un reste (paiement annulé) revient à LIVREE s'il a son bordereau ou son
 * attestation de service fait, sinon à VALIDEE.
 */
export async function majStatutCommande(tx: Db, commandeId: string) {
  const c = await tx.commandeFournisseur.findUnique({
    where: { id: commandeId },
    select: {
      statut: true,
      montantNet: true,
      imputations: { select: { montant: true, annuleeAt: true } },
      documents: { select: { kind: true } },
    },
  });
  if (!c) return;
  const reste = Number(c.montantNet) - payeSurCommande(c.imputations);
  const solde = reste <= BUDGET_EPSILON;
  if (solde && (c.statut === StatutCommandeFournisseur.VALIDEE || c.statut === StatutCommandeFournisseur.LIVREE)) {
    await tx.commandeFournisseur.update({ where: { id: commandeId }, data: { statut: StatutCommandeFournisseur.PAYEE } });
  } else if (!solde && c.statut === StatutCommandeFournisseur.PAYEE) {
    const livree = etatLiasse(c.documents).livraison;
    await tx.commandeFournisseur.update({
      where: { id: commandeId },
      data: { statut: livree ? StatutCommandeFournisseur.LIVREE : StatutCommandeFournisseur.VALIDEE },
    });
  }
}

/**
 * Annulation d'un paiement (contre-écriture) : ses imputations sont annulées, la facture qu'il
 * soldait redevient à payer et le bon retrouve son statut (PAYEE → LIVREE / VALIDEE).
 */
export async function annulerImputations(tx: Db, cashJournalEntryId: number) {
  const imputations = await tx.imputationCommande.findMany({
    where: { cashJournalEntryId, annuleeAt: null },
    select: { commandeId: true, factureFournisseurId: true },
  });
  if (imputations.length === 0) return;
  await tx.imputationCommande.updateMany({ where: { cashJournalEntryId, annuleeAt: null }, data: { annuleeAt: new Date() } });
  for (const factureId of new Set(imputations.map((i) => i.factureFournisseurId).filter(Boolean) as string[])) {
    await libererFactureApresAnnulation(tx, factureId);
  }
  for (const commandeId of new Set(imputations.map((i) => i.commandeId))) {
    await majStatutCommande(tx, commandeId);
  }
}

/**
 * Après l'annulation d'une dépense : la facture qu'elle soldait redevient à payer. Facture d'un bon :
 * dès que le bon n'est plus entièrement payé (un solde réparti sur plusieurs lignes de budget peut
 * n'être annulé qu'en partie).
 */
export async function libererFactureApresAnnulation(tx: Db, factureFournisseurId: string | null | undefined) {
  if (!factureFournisseurId) return;
  const f = await tx.factureFournisseur.findUnique({
    where: { id: factureFournisseurId },
    select: { status: true, commande: { select: { montantNet: true, imputations: { select: { montant: true, annuleeAt: true } } } } },
  });
  if (!f || f.status !== StatutFactureFournisseur.PAYEE) return;
  const encorePayee = f.commande
    ? Number(f.commande.montantNet) - payeSurCommande(f.commande.imputations) <= BUDGET_EPSILON
    : (await tx.imputationCommande.count({ where: { factureFournisseurId, annuleeAt: null } })) > 0;
  if (!encorePayee) {
    await tx.factureFournisseur.update({
      where: { id: factureFournisseurId },
      data: { status: StatutFactureFournisseur.EN_ATTENTE },
    });
  }
}

/**
 * Ligne de budget qui financera un bon de commande : elle doit exister, ne pas être retirée, et
 * son budget ne pas être rejeté ni clôturé. Renvoie le motif du refus, ou null.
 */
/**
 * Facture d'un prestataire interne / externe rattachée DIRECTEMENT à une ligne de budget (sans bon) :
 * la ligne doit être ACCORDÉE, dans un budget validé — entièrement ou partiellement — et ouvert
 * (tous types : mensuel, ponctuel, campagne, pour tiers), et la facture ne dépasse pas ce qui reste à
 * engager sur la ligne (plafond − dépensé − bons en cours − autres factures en attente). Renvoie le
 * motif du refus, ou null. `factureIdExclu` : facture en cours de modification.
 */
export async function refusLigneBudgetFacture(
  db: Db,
  opts: { ligneBudgetId: string | null | undefined; montant: number; factureIdExclu?: string | null }
): Promise<string | null> {
  if (!opts.ligneBudgetId) return null;
  const ligne = await db.demandeBudgetLigne.findUnique({
    where: { id: opts.ligneBudgetId },
    select: { designation: true, statutValidation: true, demandeBudget: { select: { numero: true, statut: true, clotureeAt: true } } },
  });
  if (!ligne) return "Ligne de budget introuvable.";
  if (ligne.statutValidation !== "ACCORDEE") {
    return `La ligne « ${ligne.designation} » n'est pas accordée : seules les lignes validées par la direction peuvent recevoir une facture.`;
  }
  if (!budgetOuvert(ligne.demandeBudget)) {
    return `Le budget ${ligne.demandeBudget.numero} n'est pas validé et ouvert (validé, validé partiellement ou en cours) : choisissez une ligne d'un budget validé.`;
  }
  const e = await engagementLigne(db, opts.ligneBudgetId, null, opts.factureIdExclu);
  if (opts.montant > e.reste + BUDGET_EPSILON) {
    return (
      `Cette facture (${fmt(opts.montant)}) dépasse ce qui reste à engager sur la ligne « ${ligne.designation} » du budget ${ligne.demandeBudget.numero} : ${fmt(e.reste)} ` +
      `(déjà dépensé ${fmt(e.consomme)}, bons et factures en attente ${fmt(e.engage)}). Demandez un dépassement sur la ligne ou choisissez une autre ligne.`
    );
  }
  return null;
}

/**
 * Facture d'un bon de commande : le bon doit être validé (validé, livré ou payé par avances) — un
 * brouillon n'a pas encore son budget, un bon annulé n'attend plus de facture. Renvoie le motif du
 * refus, ou null. Le budget de la facture est celui du bon (sa ligne, ou sa proforma sans budget).
 */
export async function refusCommandeFacture(db: Db, opts: { commandeId: string; fournisseurId?: string | null }): Promise<string | null> {
  const commande = await db.commandeFournisseur.findUnique({ where: { id: opts.commandeId }, select: { numero: true, statut: true, fournisseurId: true } });
  if (!commande) return "Bon de commande introuvable.";
  if (opts.fournisseurId && commande.fournisseurId !== opts.fournisseurId) return "Ce bon de commande n'appartient pas à ce prestataire.";
  if (commande.statut === StatutCommandeFournisseur.ANNULEE) return `Le bon de commande ${commande.numero} est annulé.`;
  if (commande.statut === StatutCommandeFournisseur.BROUILLON) {
    return `Le bon de commande ${commande.numero} est encore en brouillon : rattachez-le à une ligne accordée (ou faites-le valider par la direction) avant d'enregistrer sa facture.`;
  }
  return null;
}

/**
 * Facture d'un bon de commande : son montant est celui du bon (montant net, à 1 F près) et un bon n'a
 * qu'une facture active (non annulée). Renvoie le motif de refus, sinon null. Les avances déjà
 * versées sont déduites au paiement (on ne paie que le reste).
 */
export async function refusMontantFactureCommande(
  db: Db,
  opts: { commandeId: string; montant: number; factureIdExclu?: string | null }
): Promise<string | null> {
  const commande = await db.commandeFournisseur.findUnique({
    where: { id: opts.commandeId },
    select: {
      numero: true,
      montantNet: true,
      factures: { where: { status: { not: StatutFactureFournisseur.ANNULEE } }, select: { id: true, reference: true } },
    },
  });
  if (!commande) return "Bon de commande introuvable.";
  const autre = commande.factures.find((f) => f.id !== opts.factureIdExclu);
  if (autre) {
    return `Le bon de commande ${commande.numero} a déjà une facture (${autre.reference}). Annulez-la d'abord si elle doit être remplacée.`;
  }
  if (Math.abs(opts.montant - Number(commande.montantNet)) > 1) {
    return `Le montant de la facture (${fmt(opts.montant)}) doit être celui du bon de commande ${commande.numero} : ${fmt(Number(commande.montantNet))}.`;
  }
  return null;
}

const STATUTS_BUDGET_OUVERT = ["VALIDEE", "EN_COURS", "VALIDATION_PARTIELLE"];
const STATUTS_COMMANDE_ENGAGEE: StatutCommandeFournisseur[] = [
  StatutCommandeFournisseur.BROUILLON,
  StatutCommandeFournisseur.VALIDEE,
  StatutCommandeFournisseur.LIVREE,
];

/**
 * Engagement d'une ligne de budget : plafond, consommé (dépenses), et ce qui reste à payer sur ses
 * bons de commande en cours (brouillon, validés, livrés), hors `commandeIdExclu`, et sur ses factures
 * de prestataires en attente rattachées directement (hors `factureIdExclu`). Le payé des bons et
 * factures est déjà dans le consommé. `reste` = ce qui peut encore être engagé (bon ou facture).
 */
export async function engagementLigne(db: Db, ligneBudgetId: string, commandeIdExclu?: string | null, factureIdExclu?: string | null) {
  const ligne = await db.demandeBudgetLigne.findUniqueOrThrow({
    where: { id: ligneBudgetId },
    select: { id: true, montant: true, montantAccorde: true, statutValidation: true },
  });
  const dispo = await getLigneDisponible(db, ligne);
  // Bons en cours dont une part est financée par la ligne (ou bon entier sur la ligne) : seul le reste
  // de ces parts compte.
  const commandes = await db.commandeFournisseur.findMany({
    where: {
      statut: { in: STATUTS_COMMANDE_ENGAGEE },
      OR: [{ lignes: { some: { budgets: { some: { ligneBudgetId } } } } }, { ligneBudgetId }],
      ...(commandeIdExclu ? { id: { not: commandeIdExclu } } : {}),
    },
    select: SELECT_PARTS_BON,
  });
  const engageBons = commandes.reduce((s, c) => {
    if (c.lignes.length === 0) {
      // Ancien bon sans produit : tout le bon sur sa ligne.
      return c.ligneBudgetId === ligneBudgetId ? s + Math.max(Number(c.montantNet) - payeSurCommande(c.imputations), 0) : s;
    }
    return s + partsDuBon(c).filter((p) => p.ligneBudgetId === ligneBudgetId).reduce((a, p) => a + Math.max(p.reste, 0), 0);
  }, 0);
  // Factures de prestataires en attente rattachées directement à la ligne (sans bon) : leur reste à
  // payer est déjà promis (leur part payée est dans le consommé).
  const factures = await db.factureFournisseur.findMany({
    where: { ligneBudgetId, commandeId: null, status: StatutFactureFournisseur.EN_ATTENTE, ...(factureIdExclu ? { id: { not: factureIdExclu } } : {}) },
    select: { montant: true, depenses: { where: { annuleeAt: null }, select: { montant: true } } },
  });
  const engageFactures = factures.reduce((s, f) => s + Math.max(Number(f.montant) - f.depenses.reduce((a, d) => a + Number(d.montant), 0), 0), 0);
  const engage = engageBons + engageFactures;
  return { plafond: dispo.plafond, consomme: dispo.consomme, engage, engageBons, engageFactures, reste: dispo.reste - engage };
}

/**
 * Bon de commande rattaché à une ligne ACCORDÉE d'un budget ouvert : il est validé d'office (la
 * ligne accordée vaut accord de dépense). Le scan du BC signé reste à joindre : sans lui, aucun
 * paiement (controlerPaiementCommande). Refus si le bon dépasse ce qui reste à engager sur la ligne.
 * Ligne non accordée ou budget pas ouvert : le bon reste en brouillon (circuit de validation par la DG).
 */
export async function validationAutomatiqueCommande(
  db: Db,
  opts: {
    /** Montant du bon sur chaque ligne de budget (montantsParLigneBudget) ; vide = bon sans budget. */
    lignes: { ligneBudgetId: string; montant: number }[];
    commandeIdExclu?: string | null;
  }
): Promise<{ valider: boolean; refus: string | null }> {
  if (opts.lignes.length === 0) return { valider: false, refus: null };
  const plusieurs = opts.lignes.length > 1;
  let valider = true;
  for (const part of opts.lignes) {
    const ligne = await db.demandeBudgetLigne.findUnique({
      where: { id: part.ligneBudgetId },
      select: { statutValidation: true, designation: true, demandeBudget: { select: { statut: true, clotureeAt: true } } },
    });
    if (!ligne || ligne.statutValidation !== "ACCORDEE") {
      valider = false;
      continue;
    }
    if (!STATUTS_BUDGET_OUVERT.includes(ligne.demandeBudget.statut) || ligne.demandeBudget.clotureeAt) {
      valider = false;
      continue;
    }
    const e = await engagementLigne(db, part.ligneBudgetId, opts.commandeIdExclu);
    if (part.montant > e.reste + BUDGET_EPSILON) {
      return {
        valider: false,
        refus:
          `${plusieurs ? `La part de ce bon sur la ligne « ${ligne.designation} » (${fmt(part.montant)})` : `Ce bon de commande (${fmt(part.montant)})`} dépasse ce qui reste à engager sur ${plusieurs ? "cette ligne" : `la ligne « ${ligne.designation} »`} : ${fmt(e.reste)} ` +
          `(déjà dépensé ${fmt(e.consomme)}, autres bons et factures en attente ${fmt(e.engage)}). Réduisez le bon ou demandez un dépassement.`,
      };
    }
  }
  return { valider, refus: null };
}

/** Une ligne de budget proposée pour financer un bon de commande, avec ce qui reste à engager. */
export interface LigneBudgetCommande {
  id: string;
  designation: string;
  budgetId: string;
  budgetNumero: string;
  budgetType: string;
  /** Mois d'un budget mensuel (ISO), pour le reconnaître dans la liste. */
  budgetPeriode: string | null;
  /** Numéro de la proforma liée au budget : les paiements du bon lui sont imputés. */
  budgetProforma: string | null;
  plafond: number;
  consomme: number;
  engage: number;
  reste: number;
}

/** Budgets d'une proforma qui comptent pour ses bons de commande : tous ceux qui ne sont pas rejetés. */
async function budgetsDeLaProforma(db: Db, proformaId: string) {
  return db.demandeBudget.findMany({
    where: { proformas: { some: { invoiceId: proformaId } }, statut: { not: "REJETEE" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, numero: true, statut: true, clotureeAt: true },
  });
}

/**
 * Lignes de budget proposées pour un bon de commande (voir refusRattachementCommande) :
 * - campagne, proforma liée à un budget (`aBudget`) → uniquement les lignes ACCORDÉES de ce(s) budget(s)
 *   ouvert(s), ligne obligatoire ;
 * - campagne, proforma sans budget → aucune ligne (validation directe par la direction) ;
 * - hors campagne (pas de proforma) → les lignes accordées de tous les budgets mensuels et ponctuels
 *   ouverts (TYPES_BUDGET_BON_HORS_CAMPAGNE), liés à une proforma ou non — sauf les anciens budgets
 *   liés à plusieurs proformas (voir refusRattachementCommande).
 * `reste` = ce qui peut encore être engagé (plafond − dépensé − autres bons et factures en attente, hors `commandeIdExclu`).
 */
export async function lignesBudgetPourCommande(
  db: Db,
  opts: { proformaId?: string | null; commandeIdExclu?: string | null }
): Promise<{ aBudget: boolean; budgets: { id: string; numero: string; statut: string; ouvert: boolean }[]; lignes: LigneBudgetCommande[] }> {
  const budgetsProforma = opts.proformaId ? await budgetsDeLaProforma(db, opts.proformaId) : [];
  const aBudget = budgetsProforma.length > 0;
  const ouvert = (b: { statut: string; clotureeAt: Date | null }) => STATUTS_BUDGET_OUVERT.includes(b.statut) && !b.clotureeAt;

  // Proforma sans budget : rien à proposer (le bon se valide directement).
  const trouves = opts.proformaId && !aBudget ? [] : await db.demandeBudget.findMany({
    where: aBudget
      ? { id: { in: budgetsProforma.filter(ouvert).map((b) => b.id) } }
      : { statut: { in: STATUTS_BUDGET_OUVERT as StatutDemandeBudget[] }, clotureeAt: null, type: { in: TYPES_BUDGET_BON_HORS_CAMPAGNE } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      numero: true,
      type: true,
      periodeMois: true,
      proformas: { select: { invoice: { select: { numero: true } } } },
      lignes: { where: { statutValidation: "ACCORDEE" }, orderBy: { designation: "asc" }, select: { id: true, designation: true } },
    },
  });
  const budgets = opts.proformaId ? trouves : trouves.filter((b) => b.proformas.length <= 1);

  const lignes: LigneBudgetCommande[] = await Promise.all(
    budgets.flatMap((b) =>
      b.lignes.map(async (l) => {
        const e = await engagementLigne(db, l.id, opts.commandeIdExclu);
        return { id: l.id, designation: l.designation, budgetId: b.id, budgetNumero: b.numero, budgetType: b.type, budgetPeriode: b.periodeMois?.toISOString() ?? null, budgetProforma: b.proformas[0]?.invoice.numero ?? null, plafond: e.plafond, consomme: e.consomme, engage: e.engage, reste: Math.max(e.reste, 0) };
      })
    )
  );
  return {
    aBudget,
    budgets: budgetsProforma.map((b) => ({ id: b.id, numero: b.numero, statut: b.statut, ouvert: ouvert(b) })),
    lignes,
  };
}

const budgetOuvert = (b: { statut: string; clotureeAt: Date | null }) => STATUTS_BUDGET_OUVERT.includes(b.statut) && !b.clotureeAt;

export interface BudgetPourFacture {
  id: string;
  numero: string;
  type: string;
  statut: string;
  periodeMois: string | null;
  contexte: string;
  proforma: string | null;
  /** Budget entièrement décidé dont le scan signé manque : la facture s'enregistre, mais rien ne se paie avant. */
  signatureAttendue: boolean;
  lignes: { id: string; designation: string; categorie: string | null; departement: string | null; plafond: number; consomme: number; engage: number; reste: number }[];
}

/**
 * Budgets auxquels rattacher directement une facture de prestataire interne / externe : tous types,
 * validés entièrement ou partiellement, ouverts ; seulement leurs lignes ACCORDÉES, chacune avec ce
 * qui reste à engager (hors `factureIdExclu`). Budgets les plus récents d'abord.
 */
export async function budgetsPourFacture(db: Db, factureIdExclu?: string | null): Promise<BudgetPourFacture[]> {
  const budgets = await db.demandeBudget.findMany({
    where: { statut: { in: STATUTS_BUDGET_OUVERT as StatutDemandeBudget[] }, clotureeAt: null, lignes: { some: { statutValidation: "ACCORDEE" } } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      numero: true,
      type: true,
      statut: true,
      validatedAt: true,
      periodeMois: true,
      contexteMotivation: true,
      proformas: { select: { invoice: { select: { numero: true } } } },
      lignes: {
        where: { statutValidation: "ACCORDEE" },
        orderBy: { designation: "asc" },
        select: { id: true, designation: true, categorie: true, departement: { select: { nom: true } } },
      },
    },
  });
  return Promise.all(
    budgets.map(async (b) => ({
      id: b.id,
      numero: b.numero,
      type: b.type,
      statut: b.statut,
      periodeMois: b.periodeMois?.toISOString() ?? null,
      contexte: b.contexteMotivation,
      proforma: b.proformas[0]?.invoice.numero ?? null,
      signatureAttendue: await signatureBloqueDepenses(db, b),
      lignes: await Promise.all(
        b.lignes.map(async (l) => {
          const e = await engagementLigne(db, l.id, null, factureIdExclu);
          return { id: l.id, designation: l.designation, categorie: l.categorie, departement: l.departement?.nom ?? null, plafond: e.plafond, consomme: e.consomme, engage: e.engage, reste: Math.max(e.reste, 0) };
        })
      ),
    }))
  );
}

/**
 * Rattachement OBLIGATOIRE d'un bon de commande (règle du 2026-11-25) — plus aucun bon lié à rien :
 * - **campagne** : le bon est associé à SA proforma.
 *   - La proforma a un budget : la ligne qui finance le bon est obligatoire, accordée, dans ce budget
 *     (budget pas encore validé : le bon attend, il ne peut pas être émis).
 *   - La proforma n'a pas de budget : aucune ligne ; la direction valide le bon depuis sa fiche.
 * - **hors campagne** (pas de proforma sur le bon) : une ligne accordée d'un budget mensuel ou ponctuel
 *   validé, lié à une proforma ou non (règle du 2026-11-30). S'il est lié à une proforma, les paiements
 *   du bon lui sont imputés d'office, comme toute dépense de ce budget. Ancien budget lié à plusieurs
 *   proformas : refusé, l'avance sur le bon ne saurait pas laquelle imputer.
 * Avec une ligne accordée, le bon est ensuite validé d'office (validationAutomatiqueCommande).
 * Renvoie le motif du refus, ou null. S'applique à la création, à la modification d'un brouillon et
 * au rattachement depuis la fiche ; les bons existants ne sont pas repris.
 */
export async function refusRattachementCommande(
  db: Db,
  opts: { proformaId?: string | null; ligneBudgetId?: string | null }
): Promise<string | null> {
  const proformaId = opts.proformaId || null;
  const ligneBudgetId = opts.ligneBudgetId || null;
  if (!proformaId && !ligneBudgetId) {
    return "Rattachez le bon de commande : pour une campagne, à sa proforma ; hors campagne, à une ligne d'un budget validé (mensuel, ponctuel…).";
  }
  const ligne = ligneBudgetId
    ? await db.demandeBudgetLigne.findUnique({
        where: { id: ligneBudgetId },
        select: {
          designation: true,
          statutValidation: true,
          demandeBudget: { select: { id: true, numero: true, type: true, statut: true, clotureeAt: true, proformas: { select: { invoiceId: true } } } },
        },
      })
    : null;
  if (ligneBudgetId && !ligne) return "Ligne de budget introuvable.";
  if (ligne && (ligne.statutValidation !== "ACCORDEE" || !budgetOuvert(ligne.demandeBudget))) {
    return `La ligne « ${ligne.designation} » n'est pas une ligne accordée d'un budget validé et ouvert : choisissez une ligne accordée.`;
  }

  if (proformaId) {
    const budgets = await budgetsDeLaProforma(db, proformaId);
    if (budgets.length > 0) {
      const numeros = budgets.map((b) => b.numero).join(", ");
      const ouverts = budgets.filter(budgetOuvert);
      if (ouverts.length === 0) {
        return `Le budget ${numeros} de cette proforma n'est pas ouvert aux dépenses (pas encore validé, ou clôturé) : attendez sa validation pour émettre le bon de commande.`;
      }
      if (!ligne) return `Cette proforma a un budget (${numeros}) : choisissez la ligne de ce budget qui finance le bon de commande.`;
      if (!ouverts.some((b) => b.id === ligne.demandeBudget.id)) {
        return `La ligne « ${ligne.designation} » n'appartient pas au budget de la proforma (${numeros}) : choisissez une ligne de ce budget.`;
      }
      return null;
    }
    if (ligne) {
      return "Cette proforma n'a pas de budget : le bon ne se rattache à aucune ligne, la direction le valide directement depuis sa fiche.";
    }
    return null;
  }

  // Hors campagne : budget mensuel ou ponctuel, lié à une proforma au plus.
  const b = ligne!.demandeBudget;
  if (b.type === "CAMPAGNE") return `Le budget ${b.numero} est un budget de campagne : pour une campagne, associez le bon à sa proforma.`;
  if (!TYPES_BUDGET_BON_HORS_CAMPAGNE.includes(b.type)) {
    return `Le budget ${b.numero} est de type « ${typeBudgetLabel(b.type)} » : hors campagne, choisissez un budget mensuel ou ponctuel.`;
  }
  if (b.proformas.length > 1) {
    return `Le budget ${b.numero} est lié à plusieurs proformas : choisissez « Campagne » et associez le bon à la proforma concernée.`;
  }
  return null;
}

/**
 * Rattachement d'un bon réparti sur plusieurs lignes de budget (une par produit) : chaque ligne suit
 * la règle de refusRattachementCommande, et toutes viennent du MÊME budget. Une seule ligne (ou
 * aucune) : refusRattachementCommande tel quel.
 */
export async function refusRattachementLignesCommande(
  db: Db,
  opts: { proformaId?: string | null; ligneBudgetIds: (string | null | undefined)[] }
): Promise<string | null> {
  const ids = [...new Set(opts.ligneBudgetIds.filter(Boolean) as string[])];
  if (ids.length <= 1) return refusRattachementCommande(db, { proformaId: opts.proformaId, ligneBudgetId: ids[0] ?? null });
  for (const id of ids) {
    const refus = await refusRattachementCommande(db, { proformaId: opts.proformaId, ligneBudgetId: id });
    if (refus) return refus;
  }
  const lignes = await db.demandeBudgetLigne.findMany({ where: { id: { in: ids } }, select: { demandeBudget: { select: { id: true, numero: true } } } });
  const budgets = new Map(lignes.map((l) => [l.demandeBudget.id, l.demandeBudget.numero]));
  if (budgets.size > 1) {
    return `Les lignes de budget d'un même bon de commande doivent venir du même budget (ici : ${[...budgets.values()].join(", ")}).`;
  }
  return null;
}

/**
 * Validation À LA MAIN d'un brouillon (statut « Validée » choisi par la direction) :
 * - `DIRECTE` : bon de campagne dont la proforma n'a pas de budget, sans ligne — validé directement,
 *   sans attendre le scan signé (exigé avant tout paiement) ;
 * - `A_RATTACHER` : bon lié à rien (ancien bon) — à rattacher d'abord (proforma ou budget) ;
 * - `SIGNATURE` : autres cas (anciens bons liés à une proforma avec budget mais sans ligne, ligne pas
 *   encore accordée…) — circuit de la DG, une fois le scan signé joint.
 */
export type ModeValidationCommande = "DIRECTE" | "A_RATTACHER" | "SIGNATURE";

export async function modeValidationCommande(
  db: Db,
  c: { ligneBudgetId?: string | null; proformaId?: string | null; nbBudgetsRattaches?: number }
): Promise<ModeValidationCommande> {
  if (c.ligneBudgetId) return "SIGNATURE";
  if (!c.proformaId) return (c.nbBudgetsRattaches ?? 0) > 0 ? "SIGNATURE" : "A_RATTACHER";
  return (await budgetsDeLaProforma(db, c.proformaId)).length > 0 ? "SIGNATURE" : "DIRECTE";
}

/**
 * Prochain numéro de bon de commande, par année : BCF-AAAA-NNNN (suit le plus grand numéro de
 * l'année, y compris ceux attribués par l'ancien compteur global). À appeler dans la transaction
 * de création ; la contrainte d'unicité protège d'un doublon simultané (l'appelant réessaie).
 */
export async function prochainNumeroCommande(db: Db, annee = new Date().getFullYear()): Promise<string> {
  const prefixe = `BCF-${annee}-`;
  const existants = await db.commandeFournisseur.findMany({
    where: { numero: { startsWith: prefixe } },
    select: { numero: true },
  });
  const max = existants.reduce((m, c) => Math.max(m, Number(c.numero.slice(prefixe.length)) || 0), 0);
  return `${prefixe}${String(max + 1).padStart(4, "0")}`;
}

export { TRANSITIONS_COMMANDE } from "@/lib/commandeFournisseurLiasse";

/**
 * Paiement direct d'une facture de prestataire interne / externe (sans bon de commande) depuis une
 * ligne de budget : facture en attente, pas liée à un bon (sinon : solde du bon), pas d'un
 * « Fournisseur » (bon de commande obligatoire), rattachée à cette ligne ou à aucune, et le montant
 * ne dépasse pas ce qui reste à régler. Verrouille la facture.
 */
export async function controlerPaiementFacture(
  tx: Db,
  opts: { factureFournisseurId: string; ligneBudgetId: string; montant: number }
) {
  await tx.$queryRaw`SELECT id FROM "FactureFournisseur" WHERE id = ${opts.factureFournisseurId} FOR UPDATE`;
  const facture = await tx.factureFournisseur.findUnique({
    where: { id: opts.factureFournisseurId },
    include: {
      fournisseur: { select: { entreprise: true, typeFournisseur: true } },
      commande: { select: { numero: true } },
      depenses: { where: { annuleeAt: null }, select: { montant: true } },
    },
  });
  if (!facture) throw new PaiementCommandeError("Facture introuvable.");
  if (facture.commande) {
    throw new PaiementCommandeError(`La facture ${facture.reference} répond au bon de commande ${facture.commande.numero} : réglez-la par le solde de ce bon.`);
  }
  if (exigeBonDeCommande(facture.fournisseur.typeFournisseur)) {
    throw new PaiementCommandeError(`${facture.fournisseur.entreprise} est un fournisseur : ses factures se règlent par le solde d'un bon de commande.`);
  }
  if (facture.status !== StatutFactureFournisseur.EN_ATTENTE) {
    throw new PaiementCommandeError(`La facture ${facture.reference} n'est pas en attente de paiement.`);
  }
  if (facture.ligneBudgetId && facture.ligneBudgetId !== opts.ligneBudgetId) {
    throw new PaiementCommandeError(`La facture ${facture.reference} est rattachée à une autre ligne de budget.`);
  }
  const reste = Number(facture.montant) - facture.depenses.reduce((s, d) => s + Number(d.montant), 0);
  const reserveFacture = await reserveParDecaissements(tx, { factureFournisseurId: facture.id });
  if (opts.montant > reste - reserveFacture + BUDGET_EPSILON) {
    throw new PaiementCommandeError(`Montant supérieur à ce qui reste à régler sur la facture ${facture.reference} : ${fmt(Math.max(reste - reserveFacture, 0))}${mentionReserve(reserveFacture)}.`);
  }
  return { facture, reste };
}

/**
 * Facture SANS bon de commande payée sans budget (« Appliquer le paiement » d'une facture rattachée à
 * aucune ligne) : en attente, non rattachée à une ligne, réglée en une fois (montant = reste à régler).
 * Tout type de prestataire (ancienne facture de fournisseur sans bon comprise).
 */
export async function controlerPaiementFactureSansBudget(tx: Db, opts: { factureFournisseurId: string; montant: number }) {
  await tx.$queryRaw`SELECT id FROM "FactureFournisseur" WHERE id = ${opts.factureFournisseurId} FOR UPDATE`;
  const facture = await tx.factureFournisseur.findUnique({
    where: { id: opts.factureFournisseurId },
    include: {
      fournisseur: { select: { entreprise: true } },
      commande: { select: { numero: true } },
      depenses: { where: { annuleeAt: null }, select: { montant: true } },
    },
  });
  if (!facture) throw new PaiementCommandeError("Facture introuvable.");
  if (facture.commande) {
    throw new PaiementCommandeError(`La facture ${facture.reference} répond au bon de commande ${facture.commande.numero} : réglez-la par le solde de ce bon.`);
  }
  if (facture.status !== StatutFactureFournisseur.EN_ATTENTE) {
    throw new PaiementCommandeError(`La facture ${facture.reference} n'est pas en attente de paiement.`);
  }
  if (facture.ligneBudgetId) {
    throw new PaiementCommandeError(`La facture ${facture.reference} est rattachée à une ligne de budget : elle se paie sur cette ligne.`);
  }
  const reste = Number(facture.montant) - facture.depenses.reduce((s, d) => s + Number(d.montant), 0);
  if ((await reserveParDecaissements(tx, { factureFournisseurId: facture.id })) > BUDGET_EPSILON) {
    throw new PaiementCommandeError(`Un décaissement en cours règle déjà la facture ${facture.reference}.`);
  }
  if (Math.abs(opts.montant - reste) > BUDGET_EPSILON) {
    throw new PaiementCommandeError(`Sans budget, la facture ${facture.reference} se règle en une fois : ${fmt(reste)}.`);
  }
  return { facture, reste };
}

/**
 * Statut d'une facture de prestataire réglée directement par des dépenses de budget (sans bon) :
 * PAYEE quand la somme des dépenses non annulées atteint son montant, EN_ATTENTE sinon.
 * (Une facture liée à un bon suit l'imputation du solde : voir libererFactureApresAnnulation.)
 */
export async function recalculerStatutFacture(tx: Db, factureFournisseurId: string) {
  const f = await tx.factureFournisseur.findUnique({
    where: { id: factureFournisseurId },
    select: { montant: true, status: true, commandeId: true, depenses: { where: { annuleeAt: null }, select: { montant: true } } },
  });
  if (!f || f.commandeId || f.status === StatutFactureFournisseur.ANNULEE) return;
  const paye = f.depenses.reduce((s, d) => s + Number(d.montant), 0);
  const statut = paye >= Number(f.montant) - BUDGET_EPSILON ? StatutFactureFournisseur.PAYEE : StatutFactureFournisseur.EN_ATTENTE;
  if (statut !== f.status) await tx.factureFournisseur.update({ where: { id: factureFournisseurId }, data: { status: statut } });
}

/**
 * Factures de prestataires internes / externes (sans bon de commande) encore à régler, payables sur
 * ces lignes de budget : rattachées à l'une d'elles, ou à aucune ligne. Avec ce qui reste à régler.
 */
export async function facturesPrestatairesPayables(db: Db, ligneIds: string[]) {
  const factures = await db.factureFournisseur.findMany({
    where: {
      status: StatutFactureFournisseur.EN_ATTENTE,
      commandeId: null,
      OR: [{ ligneBudgetId: null }, { ligneBudgetId: { in: ligneIds } }],
      fournisseur: { OR: [{ typeFournisseur: null }, { typeFournisseur: { not: "Fournisseur" } }] },
    },
    orderBy: { date: "desc" },
    take: 200,
    select: {
      id: true,
      reference: true,
      montant: true,
      date: true,
      ligneBudgetId: true,
      fournisseur: { select: { entreprise: true, typeFournisseur: true } },
      depenses: { where: { annuleeAt: null }, select: { montant: true } },
    },
  });
  return factures.map(({ depenses, ...f }) => ({
    ...f,
    montant: Number(f.montant),
    reste: Math.max(Number(f.montant) - depenses.reduce((s, d) => s + Number(d.montant), 0), 0),
  }));
}
