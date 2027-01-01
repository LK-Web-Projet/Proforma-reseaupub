/**
 * Décaissements de budget (docs/plan-decaissements-budget.md) : étapes, moyen proposé, preuve et
 * blocage, droits (lib/decaissements/regles.ts) ; demande, paiement et double clic
 * (lib/decaissements/serveur.ts, sur une fausse base). Hors budget : demande « À valider », validation
 * par le comptable ou un administrateur, jamais sa propre demande.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import {
  actionsPossibles,
  ongletsVisibles,
  relanceDue,
  refusReliquat,
  etatPreuve,
  peutOrienter,
  peutRefuser,
  prochainNumeroDecaissement,
  proposerPaiement,
  referenceRequise,
  refusAnnulation,
  refusDemande,
  refusEtape,
  refusPaiement,
  refusDemandeHorsBudget,
  refusPreuve,
  refusValidationHorsBudget,
  type CompteDecaissement,
} from "@/lib/decaissements/regles";
import {
  DecaissementError,
  demanderDecaissement,
  demanderDecaissementHorsBudget,
  orienterDecaissement,
  payerDecaissement,
  validerDecaissement,
  type CompteServeurDecaissement,
  refuserPreuveDecaissement,
  joindreFacturePrestataire,
  caissesPayeesDuCompte,
  retournerReliquatDecaissement,
} from "@/lib/decaissements/serveur";
import { filtreOnglet } from "@/lib/decaissements/vues";
import { ligneDemandable } from "@/lib/decaissements/lignesDemandables";

const compte = (c: Partial<CompteDecaissement> = {}): CompteDecaissement => ({
  email: "agent@exemple.bj",
  departementIds: [],
  canPay: false,
  canValidateMensuel: false,
  canManageUsers: false,
  caissesPayees: [],
  ...c,
});

describe("Décaissements : étapes", () => {
  it("chaque action part des bonnes étapes", () => {
    assert.equal(refusEtape("DEMANDEE", "orienter"), null);
    assert.equal(refusEtape("A_PAYER", "orienter"), null, "réorienter avant paiement reste possible");
    assert.equal(refusEtape("A_PAYER", "payer"), null);
    assert.equal(refusEtape("PAYEE", "joindrePreuve"), null);
    assert.equal(refusEtape("JUSTIFIEE", "refuserPreuve"), null);
  });

  it("refuse ce qui n'a pas de sens", () => {
    assert.match(refusEtape("DEMANDEE", "payer")!, /pas encore été orienté/);
    assert.match(refusEtape("PAYEE", "payer")!, /déjà payée/);
    assert.match(refusEtape("PAYEE", "annuler")!, /ne peut plus être annulé/);
    assert.match(refusEtape("REFUSEE", "orienter")!, /ne peut plus être orienté/);
    assert.match(refusEtape("A_PAYER", "joindrePreuve")!, /une fois le décaissement payé/);
  });

  it("hors budget : « À valider » se valide, s'oriente directement, se refuse ou s'annule ; pas de paiement avant", () => {
    assert.equal(refusEtape("A_VALIDER", "valider"), null);
    assert.equal(refusEtape("A_VALIDER", "orienter"), null, "le comptable valide et oriente en une fois");
    assert.equal(refusEtape("A_VALIDER", "refuser"), null);
    assert.equal(refusEtape("A_VALIDER", "annuler"), null);
    assert.ok(refusEtape("A_VALIDER", "payer"));
    assert.ok(refusEtape("DEMANDEE", "valider"), "déjà validée");
  });
});

describe("Décaissements : moyen et caisse proposés", () => {
  const caisse = (id: number, name: string, view = true) => ({ id, name, view });
  const moyens = [
    { code: "ESPECES", actif: true, ordre: 1, caisses: [caisse(2, "Caisse principale"), caisse(1, "Caisse accueil")] },
    { code: "MOBILE_MONEY", actif: true, ordre: 2, caisses: [caisse(3, "MTN Momo")] },
    { code: "CHEQUE", actif: true, ordre: 3, caisses: [caisse(4, "Banque")] },
  ];

  it("espèces jusqu'au plafond des petites dépenses, première caisse par ordre alphabétique", () => {
    assert.deepEqual(proposerPaiement({ montant: 50_000, plafondPetiteDepense: 50_000, moyens }), { modePaiement: "ESPECES", cashRegisterId: 1 });
  });

  it("au-delà : Mobile Money, sinon chèque", () => {
    assert.deepEqual(proposerPaiement({ montant: 50_001, plafondPetiteDepense: 50_000, moyens }), { modePaiement: "MOBILE_MONEY", cashRegisterId: 3 });
    const sansMomo = moyens.map((m) => (m.code === "MOBILE_MONEY" ? { ...m, actif: false } : m));
    assert.deepEqual(proposerPaiement({ montant: 200_000, plafondPetiteDepense: 50_000, moyens: sansMomo }), { modePaiement: "CHEQUE", cashRegisterId: 4 });
  });

  it("ignore les moyens sans caisse visible ; rien si aucun moyen n'est utilisable", () => {
    const especesMasquee = moyens.map((m) => (m.code === "ESPECES" ? { ...m, caisses: [caisse(1, "Caisse accueil", false)] } : m));
    assert.equal(proposerPaiement({ montant: 10_000, plafondPetiteDepense: 50_000, moyens: especesMasquee }).modePaiement, "MOBILE_MONEY");
    assert.deepEqual(proposerPaiement({ montant: 10_000, plafondPetiteDepense: 50_000, moyens: [] }), { modePaiement: null, cashRegisterId: null });
  });

  it("référence exigée hors espèces", () => {
    assert.equal(referenceRequise("ESPECES"), false);
    assert.equal(referenceRequise("MOBILE_MONEY"), true);
    assert.equal(referenceRequise("CHEQUE"), true);
  });
});

describe("Décaissements : preuve et relances", () => {
  // Lundi 7 décembre 2026, 10 h au Bénin (9 h UTC).
  const payeLundi = new Date("2026-12-07T09:00:00Z");
  const payee = (payeAt: Date, preuveRefuseeAt?: Date) => ({ statut: "PAYEE" as const, payeAt, preuveRefuseeAt });

  it("attendue, puis rappel à 24 h ouvrées, puis retard à 72 h ouvrées", () => {
    assert.equal(etatPreuve(payee(payeLundi), new Date("2026-12-08T08:59:00Z")), "ATTENDUE");
    assert.equal(etatPreuve(payee(payeLundi), new Date("2026-12-08T09:00:00Z")), "RAPPEL");
    assert.equal(etatPreuve(payee(payeLundi), new Date("2026-12-10T08:59:00Z")), "RAPPEL");
    assert.equal(etatPreuve(payee(payeLundi), new Date("2026-12-10T09:00:00Z")), "RETARD");
  });

  it("le week-end ne compte pas", () => {
    const payeVendredi = new Date("2026-12-11T09:00:00Z");
    assert.equal(etatPreuve(payee(payeVendredi), new Date("2026-12-14T08:59:00Z")), "ATTENDUE");
    assert.equal(etatPreuve(payee(payeVendredi), new Date("2026-12-14T09:00:00Z")), "RAPPEL");
  });

  it("après une preuve refusée, le délai repart du refus", () => {
    assert.equal(etatPreuve(payee(payeLundi, new Date("2026-12-10T09:00:00Z")), new Date("2026-12-10T10:00:00Z")), "ATTENDUE");
  });

  it("justifiée ou pas encore payée : rien à attendre", () => {
    assert.equal(etatPreuve({ statut: "JUSTIFIEE", payeAt: payeLundi }), "JUSTIFIEE");
    assert.equal(etatPreuve({ statut: "A_PAYER" }), "SANS_OBJET");
  });

  it("relance : rappel à 24 h, puis retard à 72 h, une fois chacun", () => {
    assert.equal(relanceDue(payee(payeLundi), new Date("2026-12-08T08:59:00Z")), null);
    assert.equal(relanceDue(payee(payeLundi), new Date("2026-12-08T09:00:00Z")), "RAPPEL");
    const rappele = { ...payee(payeLundi), rappelPreuveAt: new Date("2026-12-08T09:05:00Z") };
    assert.equal(relanceDue(rappele, new Date("2026-12-09T09:00:00Z")), null, "rappel déjà envoyé");
    assert.equal(relanceDue(rappele, new Date("2026-12-10T09:00:00Z")), "RETARD");
    assert.equal(relanceDue({ ...rappele, alertePreuveAt: new Date("2026-12-10T09:05:00Z") }, new Date("2026-12-11T09:00:00Z")), null, "alerte déjà envoyée");
    assert.equal(relanceDue(payee(payeLundi), new Date("2026-12-10T09:00:00Z")), "RETARD", "le retard passe avant un rappel jamais envoyé");
    assert.equal(relanceDue({ statut: "JUSTIFIEE", payeAt: payeLundi }, new Date("2026-12-10T09:00:00Z")), null);
  });

  it("facture du prestataire attendue : relance tous les 3 jours ouvrés tant qu'elle manque", () => {
    const surDevis = { ...payee(payeLundi), factureAttendue: true, factureFournisseurId: null };
    assert.equal(relanceDue(surDevis, new Date("2026-12-10T08:59:00Z")), null);
    assert.equal(relanceDue(surDevis, new Date("2026-12-10T09:00:00Z")), "FACTURE");
    const relancee = { ...surDevis, relanceFactureAt: new Date("2026-12-10T09:00:00Z") };
    assert.equal(relanceDue(relancee, new Date("2026-12-14T09:00:00Z")), null, "pas avant 3 jours ouvrés (week-end exclu)");
    assert.equal(relanceDue(relancee, new Date("2026-12-15T09:00:00Z")), "FACTURE");
    assert.equal(relanceDue({ ...surDevis, factureFournisseurId: "fac-1" }, new Date("2026-12-15T09:00:00Z")), null, "facture jointe");
  });
});

describe("Décaissements : qui peut faire quoi", () => {
  const ligne = { departementId: "info", demandeurBudgetEmail: "Demandeur@exemple.bj" };

  it("demande : membre du département de la ligne ou demandeur du budget", () => {
    assert.equal(refusDemande(compte({ departementIds: ["info"] }), ligne), null);
    assert.equal(refusDemande(compte({ email: "demandeur@exemple.bj" }), ligne), null, "e-mail sans tenir compte des majuscules");
    assert.match(refusDemande(compte({ departementIds: ["rh"] }), ligne)!, /membres du département/);
  });

  it("orientation : comptable ou direction", () => {
    assert.equal(peutOrienter(compte({ canPay: true })), true);
    assert.equal(peutOrienter(compte({ canValidateMensuel: true })), true);
    assert.equal(peutOrienter(compte()), false);
  });

  it("paiement : comptable partout, payeur sur sa caisse, jamais sa propre demande", () => {
    const d = { cashRegisterId: 2, demandeParEmail: "agent@exemple.bj" };
    assert.equal(refusPaiement(compte({ email: "comptable@exemple.bj", canPay: true }), d), null);
    assert.equal(refusPaiement(compte({ email: "caisse@exemple.bj", caissesPayees: [2] }), d), null);
    assert.match(refusPaiement(compte({ email: "caisse@exemple.bj", caissesPayees: [1] }), d)!, /pas autorisé à payer sur cette caisse/);
    assert.match(refusPaiement(compte({ email: "agent@exemple.bj", canPay: true }), d)!, /propre demande/);
  });

  it("annulation par le demandeur seul ; preuve par le demandeur, le payeur ou le comptable", () => {
    const d = { demandeParEmail: "agent@exemple.bj", payeParEmail: "caisse@exemple.bj" };
    assert.equal(refusAnnulation(compte(), d), null);
    assert.match(refusAnnulation(compte({ email: "autre@exemple.bj", canPay: true }), d)!, /Seule la personne/);
    assert.equal(refusPreuve(compte({ email: "caisse@exemple.bj" }), d), null);
    assert.equal(refusPreuve(compte({ email: "comptable@exemple.bj", canPay: true }), d), null);
    assert.match(refusPreuve(compte({ email: "autre@exemple.bj" }), d)!, /Seuls le demandeur/);
  });

  it("hors budget : pour un de ses départements", () => {
    assert.equal(refusDemandeHorsBudget(compte({ departementIds: ["info"] }), "info"), null);
    assert.match(refusDemandeHorsBudget(compte({ departementIds: ["info"] }), "rh")!, /un de vos départements/);
    assert.match(refusDemandeHorsBudget(compte(), "info")!, /aucun département/);
  });

  it("validation hors budget : comptable ou administrateur, jamais sa propre demande", () => {
    const d = { demandeParEmail: "agent@exemple.bj" };
    assert.equal(refusValidationHorsBudget(compte({ email: "comptable@exemple.bj", canPay: true }), d), null);
    assert.equal(refusValidationHorsBudget(compte({ email: "dg@exemple.bj", canValidateMensuel: true }), d), null);
    assert.equal(refusValidationHorsBudget(compte({ email: "admin@exemple.bj", canManageUsers: true }), d), null);
    assert.match(refusValidationHorsBudget(compte({ email: "autre@exemple.bj" }), d)!, /Réservé au comptable/);
    assert.match(refusValidationHorsBudget(compte({ canPay: true }), d)!, /propre demande/, "le comptable fait valider la sienne par un administrateur");
  });

  it("refus : l'administrateur peut refuser une demande hors budget à valider, pas une demande à payer", () => {
    const admin = compte({ canManageUsers: true });
    assert.equal(peutRefuser(admin, { statut: "A_VALIDER" }), true);
    assert.equal(peutRefuser(admin, { statut: "A_PAYER" }), false);
    assert.equal(peutRefuser(compte({ canPay: true }), { statut: "A_PAYER" }), true);
  });

  it("numéro suivant de l'année", () => {
    assert.equal(prochainNumeroDecaissement(2026, []), "DEC-2026-0001");
    assert.equal(prochainNumeroDecaissement(2026, ["DEC-2026-0009", "DEC-2025-0040", "DEC-2026-0002"]), "DEC-2026-0010");
  });
});

// ── Serveur, sur une fausse base ─────────────────────────────────────────────────────────────

const agent: CompteServeurDecaissement = { ...compte({ departementIds: ["info"] }), userId: "u-agent", nom: "Agent" };

function fausseBaseDemande(
  s: {
    consomme?: number;
    reserve?: number;
    paiementsDuDemandeur?: { statut: "PAYEE"; payeAt: Date }[];
    budgetsDeLaCampagne?: { numero: string }[];
    fournisseur?: { id: string; entreprise: string; typeFournisseur: string | null; actif: boolean };
  } = {}
) {
  const crees: Record<string, unknown>[] = [];
  const journal: Record<string, unknown>[] = [];
  const historique: Record<string, unknown>[] = [];
  const pieces: unknown[] = [];
  const ligne = {
    id: "ligne-1",
    designation: "Abonnement Claude",
    departementId: "info",
    montant: 100_000,
    montantAccorde: 100_000,
    statutValidation: "ACCORDEE",
    demandeBudget: { id: "budget-1", numero: "DB-2026-0001", type: "PONCTUEL", statut: "VALIDEE", requesterEmail: "demandeur@exemple.bj" },
  };
  const tx = {
    demandeBudgetLigne: { findUnique: async () => ligne, count: async () => 0, findMany: async () => [] },
    entrepriseConfig: { findUnique: async () => null },
    demandeBudgetAttachment: { count: async () => 1, findFirst: async () => null },
    $queryRaw: async () => [],
    $executeRaw: async () => 0,
    budgetDepense: { aggregate: async () => ({ _sum: { montant: s.consomme ?? 0 } }) },
    budgetDepassement: { aggregate: async () => ({ _sum: { montant: 0 } }) },
    decaissementBudget: {
      aggregate: async () => ({ _sum: { montant: s.reserve ?? 0 } }),
      findMany: async (q: { where: { statut?: string } }) => (q.where.statut === "PAYEE" ? s.paiementsDuDemandeur ?? [] : [{ numero: "DEC-2026-0004" }]),
      create: async (q: { data: Record<string, unknown> }) => (crees.push(q.data), { id: "dec-1", ...q.data }),
    },
    budgetHistorique: { create: async (q: { data: Record<string, unknown> }) => (journal.push(q.data), q.data) },
    historiqueDecaissement: { create: async (q: { data: Record<string, unknown> }) => (historique.push(q.data), q.data) },
    departement: { findUnique: async (q: { where: { id: string } }) => (q.where.id === "ferme" ? { nom: "Fermé", actif: false } : { nom: "Informatique", actif: true }) },
    invoice: { findUnique: async () => ({ numero: "PRO-2026-0010" }) },
    demandeBudget: { findMany: async () => s.budgetsDeLaCampagne ?? [] },
    fournisseur: { findUnique: async () => s.fournisseur ?? null },
    pieceDecaissement: { createMany: async (q: { data: unknown[] }) => (pieces.push(...q.data), { count: q.data.length }) },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, crees, journal, historique, pieces };
}

const refusDecaissement = (motif: RegExp) => (err: unknown) => {
  assert.ok(err instanceof DecaissementError, `DecaissementError attendue, reçu : ${String(err)}`);
  assert.match((err as Error).message, motif);
  return true;
};

const entree = (montant: number) => ({ ligneId: "ligne-1", montant, objet: "Abonnement de janvier", beneficiaireNom: "Agent" });

describe("Décaissements : demande (serveur)", () => {
  const maintenant = new Date("2026-12-10T09:00:00Z");

  it("réserve le montant et donne le numéro suivant", async () => {
    const b = fausseBaseDemande({ consomme: 20_000 });
    const d = await demanderDecaissement(b.tx, agent, entree(80_000), maintenant);
    assert.equal(d.numero, "DEC-2026-0005");
    assert.equal(b.crees[0].demandeParEmail, "agent@exemple.bj");
    assert.equal(b.journal[0].action, "DECAISSEMENT_DEMANDE");
    assert.equal(b.historique[0].action, "DECAISSEMENT_DEMANDE", "historique du décaissement aussi");
    assert.equal(b.crees[0].departementId, "info", "département repris de la ligne");
  });

  it("refuse au-delà du disponible, réservations comprises", async () => {
    const b = fausseBaseDemande({ consomme: 20_000, reserve: 30_000 });
    await assert.rejects(demanderDecaissement(b.tx, agent, entree(50_001), maintenant), refusDecaissement(/Il reste 50\s000 FCFA disponibles.*30\s000 FCFA déjà réservés/));
  });

  it("refuse une personne hors du département de la ligne", async () => {
    const b = fausseBaseDemande();
    await assert.rejects(demanderDecaissement(b.tx, { ...agent, departementIds: ["rh"] }, entree(1_000), maintenant), refusDecaissement(/membres du département/));
  });

  it("demandeur en retard de preuves : jamais bloqué (seulement averti à l'écran)", async () => {
    const b = fausseBaseDemande({ paiementsDuDemandeur: [{ statut: "PAYEE", payeAt: new Date("2026-12-07T09:00:00Z") }] });
    await demanderDecaissement(b.tx, agent, entree(1_000), maintenant);
    assert.equal(b.crees[0].bloquee, undefined);
    assert.equal(b.crees[0].statut, undefined, "étape par défaut : Demandée");
  });
});

describe("Décaissements : paiement (serveur)", () => {
  const aPayer = {
    id: "dec-1",
    numero: "DEC-2026-0001",
    demandeBudgetId: "budget-1",
    ligneId: "ligne-1",
    montant: 30_000,
    objet: "Carburant",
    beneficiaireNom: "Agent",
    statut: "A_PAYER",
    modePaiement: "MOBILE_MONEY",
    cashRegisterId: 3,
    demandeParEmail: "agent@exemple.bj",
    ligne: { designation: "Carburant" },
  };
  const base = (count: number) =>
    ({
      decaissementBudget: { findUnique: async () => aPayer, updateMany: async () => ({ count }) },
    }) as unknown as Prisma.TransactionClient;
  const comptable: CompteServeurDecaissement = { ...compte({ email: "comptable@exemple.bj", canPay: true }), userId: "u-c", nom: "Comptable" };

  it("référence exigée pour Mobile Money", async () => {
    await assert.rejects(payerDecaissement(base(1), comptable, "dec-1", {}), refusDecaissement(/référence du paiement/));
  });

  it("jamais sa propre demande", async () => {
    await assert.rejects(payerDecaissement(base(1), { ...agent, canPay: true }, "dec-1", { reference: "MP123" }), refusDecaissement(/propre demande/));
  });

  it("un second clic (déjà payé entre-temps) est refusé, sans nouvelle sortie de caisse", async () => {
    await assert.rejects(payerDecaissement(base(0), comptable, "dec-1", { reference: "MP123" }), refusDecaissement(/vient d'être traité/));
  });
});

describe("Décaissements : hors budget (serveur)", () => {
  const maintenant = new Date("2026-12-10T09:00:00Z");
  const entreeHB = (e: Partial<{ departementId: string; raisonHorsBudget: string }> = {}) => ({
    departementId: "info",
    categorie: "MAINTENANCE" as const,
    raisonHorsBudget: "Panne imprévue du groupe électrogène",
    montant: 45_000,
    objet: "Réparation du groupe",
    beneficiaireNom: "Agent",
    ...e,
  });

  it("enregistrée « À valider », sans ligne ni budget, historique du décaissement seul", async () => {
    const b = fausseBaseDemande();
    const d = await demanderDecaissementHorsBudget(b.tx, agent, entreeHB(), maintenant);
    assert.equal(d.numero, "DEC-2026-0005");
    assert.equal(b.crees[0].statut, "A_VALIDER");
    assert.equal(b.crees[0].horsBudget, true);
    assert.equal(b.crees[0].demandeBudgetId, undefined);
    assert.equal(b.historique.length, 1);
    assert.equal(b.journal.length, 0, "pas de budget : rien dans l'historique d'un budget");
  });

  it("refuse un département qui n'est pas le sien, désactivé, ou une raison vide", async () => {
    await assert.rejects(demanderDecaissementHorsBudget(fausseBaseDemande().tx, agent, entreeHB({ departementId: "rh" }), maintenant), refusDecaissement(/un de vos départements/));
    await assert.rejects(
      demanderDecaissementHorsBudget(fausseBaseDemande().tx, { ...agent, departementIds: ["ferme"] }, entreeHB({ departementId: "ferme" }), maintenant),
      refusDecaissement(/désactivé/)
    );
    await assert.rejects(demanderDecaissementHorsBudget(fausseBaseDemande().tx, agent, entreeHB({ raisonHorsBudget: "  " }), maintenant), refusDecaissement(/pourquoi/));
  });

  const aValider = {
    id: "dec-2",
    numero: "DEC-2026-0002",
    demandeBudgetId: null,
    ligneId: null,
    horsBudget: true,
    montant: 45_000,
    statut: "A_VALIDER",
    bloquee: false,
    motifDeblocage: null,
    demandeParEmail: "agent@exemple.bj",
    ligne: null,
    departement: { nom: "Informatique" },
  };
  const baseValidation = (count = 1) => {
    const misesAJour: Record<string, unknown>[] = [];
    const tx = {
      decaissementBudget: {
        findUnique: async () => aValider,
        updateMany: async (q: { data: Record<string, unknown> }) => (misesAJour.push(q.data), { count }),
      },
      historiqueDecaissement: { create: async () => ({}) },
    } as unknown as Prisma.TransactionClient;
    return { tx, misesAJour };
  };
  const admin: CompteServeurDecaissement = { ...compte({ email: "admin@exemple.bj", canManageUsers: true }), userId: "u-a", nom: "Admin" };
  const comptable: CompteServeurDecaissement = { ...compte({ email: "comptable@exemple.bj", canPay: true }), userId: "u-c", nom: "Comptable" };

  it("validée par un administrateur : passe « Demandée » (au comptable pour l'orientation)", async () => {
    const b = baseValidation();
    await validerDecaissement(b.tx, admin, "dec-2");
    assert.equal(b.misesAJour[0].statut, "DEMANDEE");
    assert.equal(b.misesAJour[0].valideParEmail, "admin@exemple.bj");
  });

  it("le demandeur ne valide pas sa propre demande, même administrateur", async () => {
    await assert.rejects(validerDecaissement(baseValidation().tx, { ...agent, canManageUsers: true }, "dec-2"), refusDecaissement(/propre demande/));
  });

  it("le comptable ne peut pas valider-orienter sa propre demande hors budget", async () => {
    await assert.rejects(
      orienterDecaissement(baseValidation().tx, { ...comptable, email: "agent@exemple.bj" }, "dec-2", { modePaiement: "ESPECES", cashRegisterId: 1 }),
      refusDecaissement(/propre demande/)
    );
  });

  it("validation en double (déjà faite par quelqu'un d'autre) : refusée", async () => {
    await assert.rejects(validerDecaissement(baseValidation(0).tx, comptable, "dec-2"), refusDecaissement(/vient d'être traité/));
  });
});

describe("Décaissements : boutons et onglets", () => {
  const d = (statut: Parameters<typeof actionsPossibles>[1]["statut"], e: Partial<Parameters<typeof actionsPossibles>[1]> = {}) => ({
    statut,
    demandeParEmail: "agent@exemple.bj",
    payeParEmail: null,
    cashRegisterId: 2,
    ...e,
  });
  const comptableR = compte({ email: "comptable@exemple.bj", canPay: true });
  const admin = compte({ email: "admin@exemple.bj", canManageUsers: true });
  const caissier = compte({ email: "caisse@exemple.bj", caissesPayees: [2] });

  it("comptable : valide et oriente un hors budget, oriente, paie, refuse une preuve", () => {
    assert.deepEqual(actionsPossibles(comptableR, d("A_VALIDER")), ["valider", "orienter", "refuser"]);
    assert.deepEqual(actionsPossibles(comptableR, d("DEMANDEE")), ["orienter", "refuser"]);
    assert.deepEqual(actionsPossibles(comptableR, d("A_PAYER")), ["orienter", "refuser", "payer"]);
    assert.deepEqual(actionsPossibles(comptableR, d("JUSTIFIEE")), ["joindrePreuve", "refuserPreuve", "reliquat"]);
  });

  it("retour de reliquat : qui reçoit l'argent à la caisse (ou le comptable), une fois, jamais le demandeur, pas avec un bon", () => {
    assert.deepEqual(actionsPossibles(caissier, d("PAYEE")), ["reliquat"]);
    assert.equal(refusReliquat(caissier, d("PAYEE", { cashRegisterId: 1 })), "Seuls le comptable et les personnes autorisées sur cette caisse enregistrent un retour de reliquat.");
    assert.match(refusReliquat(compte(), d("PAYEE"))!, /propre décaissement/);
    assert.match(refusReliquat(comptableR, d("PAYEE", { montantReliquat: 5000 }))!, /déjà rendu/);
    assert.match(refusReliquat(comptableR, d("PAYEE", { commandeId: "bc-1" }))!, /bon de commande/);
    assert.ok(!actionsPossibles(comptableR, d("A_PAYER")).includes("reliquat"), "pas avant le paiement");
  });

  it("le comptable ne valide ni n'oriente sa propre demande hors budget ; il oriente sa demande sur budget", () => {
    const sienne = { demandeParEmail: "comptable@exemple.bj" };
    assert.deepEqual(actionsPossibles(comptableR, d("A_VALIDER", sienne)), ["refuser", "annuler"]);
    assert.ok(actionsPossibles(comptableR, d("DEMANDEE", sienne)).includes("orienter"));
    assert.ok(!actionsPossibles(comptableR, d("A_PAYER", sienne)).includes("payer"), "jamais payer sa propre demande");
  });

  it("administrateur : valide ou refuse un hors budget, rien d'autre", () => {
    assert.deepEqual(actionsPossibles(admin, d("A_VALIDER")), ["valider", "refuser"]);
    assert.deepEqual(actionsPossibles(admin, d("DEMANDEE")), []);
  });

  it("caissier : paie sur sa caisse seulement ; demandeur : annule, puis joint la preuve", () => {
    assert.deepEqual(actionsPossibles(caissier, d("A_PAYER")), ["payer"]);
    assert.deepEqual(actionsPossibles(caissier, d("A_PAYER", { cashRegisterId: 1 })), []);
    const agentR = compte();
    assert.deepEqual(actionsPossibles(agentR, d("DEMANDEE")), ["annuler"]);
    assert.deepEqual(actionsPossibles(agentR, d("PAYEE")), ["joindrePreuve"]);
  });

  it("onglets selon le compte", () => {
    assert.deepEqual(ongletsVisibles(compte()), ["mes"]);
    assert.deepEqual(ongletsVisibles(admin), ["mes", "a-valider", "historique"]);
    assert.deepEqual(ongletsVisibles(caissier), ["mes", "a-payer", "preuve-attendue", "en-retard"]);
    assert.deepEqual(ongletsVisibles(comptableR), ["mes", "a-valider", "a-orienter", "a-payer", "preuve-attendue", "en-retard", "historique"]);
  });

  it("filtres : le caissier ne voit que ses caisses ; onglet non visible refusé", () => {
    assert.deepEqual(filtreOnglet("a-payer", caissier), { statut: "A_PAYER", cashRegisterId: { in: [2] } });
    assert.deepEqual(filtreOnglet("a-payer", comptableR), { statut: "A_PAYER" });
    assert.equal(filtreOnglet("a-orienter", caissier), null);
    assert.equal(filtreOnglet("historique", compte()), null);
    assert.deepEqual(filtreOnglet("mes", compte()), { demandeParEmail: { equals: "agent@exemple.bj", mode: "insensitive" } });
  });
});

describe("Décaissements : preuve refusée (serveur)", () => {
  const justifiee = { id: "dec-3", numero: "DEC-2026-0003", demandeBudgetId: "budget-1", statut: "JUSTIFIEE", demandeParEmail: "agent@exemple.bj", ligne: { designation: "Carburant" }, departement: null };
  const base = () => {
    const misesAJour: Record<string, unknown>[] = [];
    const tx = {
      decaissementBudget: { findUnique: async () => justifiee, updateMany: async (q: { data: Record<string, unknown> }) => (misesAJour.push(q.data), { count: 1 }) },
      historiqueDecaissement: { create: async () => ({}) },
      budgetHistorique: { create: async () => ({}) },
    } as unknown as Prisma.TransactionClient;
    return { tx, misesAJour };
  };
  const comptableS: CompteServeurDecaissement = { ...compte({ email: "comptable@exemple.bj", canPay: true }), userId: "u-c", nom: "Comptable" };

  it("retour à « Payée », délai relancé depuis le refus", async () => {
    const b = base();
    await refuserPreuveDecaissement(b.tx, comptableS, "dec-3", "Reçu illisible");
    assert.equal(b.misesAJour[0].statut, "PAYEE");
    assert.equal(b.misesAJour[0].motifPreuveRefusee, "Reçu illisible");
    assert.ok(b.misesAJour[0].preuveRefuseeAt instanceof Date);
  });

  it("réservé au comptable et à la direction, avec un motif", async () => {
    await assert.rejects(refuserPreuveDecaissement(base().tx, { ...agent }, "dec-3", "Reçu illisible"), refusDecaissement(/Réservé/));
    await assert.rejects(refuserPreuveDecaissement(base().tx, comptableS, "dec-3", " "), refusDecaissement(/motif|pourquoi/));
  });
});

describe("Décaissements : campagne et prestataire (serveur)", () => {
  const maintenant = new Date("2026-12-30T09:00:00Z");
  const base = {
    categorie: "PRESTATION" as const,
    raisonHorsBudget: "Campagne sans budget prévu",
    montant: 60_000,
    objet: "Animation du stand",
    beneficiaireNom: "Studio X",
  };
  const presta = { id: "f-1", entreprise: "Studio X", typeFournisseur: "Prestataire externe", actif: true };

  it("campagne sans budget : pas de département exigé, proforma gardée", async () => {
    const b = fausseBaseDemande();
    await demanderDecaissementHorsBudget(b.tx, { ...agent, departementIds: [] }, { ...base, invoiceId: "pro-1" }, maintenant);
    assert.equal(b.crees[0].invoiceId, "pro-1");
    assert.equal(b.crees[0].departementId, null);
    assert.equal(b.crees[0].statut, "A_VALIDER");
  });

  it("campagne qui a un budget : refusée, avec le budget à ouvrir", async () => {
    const b = fausseBaseDemande({ budgetsDeLaCampagne: [{ numero: "DB-2026-0042" }] });
    await assert.rejects(demanderDecaissementHorsBudget(b.tx, agent, { ...base, invoiceId: "pro-1" }, maintenant), refusDecaissement(/DB-2026-0042.*dépassement ou une nouvelle ligne/));
  });

  it("prestataire sans bon : sur devis joint, sa facture est attendue", async () => {
    const b = fausseBaseDemande({ fournisseur: presta });
    const devis = [{ url: "/Upload/x.pdf", fileName: "devis.pdf", fileType: "application/pdf" }];
    await demanderDecaissementHorsBudget(b.tx, agent, { ...base, departementId: "info", prestataire: { fournisseurId: "f-1" }, devis }, maintenant);
    assert.equal(b.crees[0].factureAttendue, true);
    assert.equal(b.crees[0].fournisseurId, "f-1");
    assert.equal(b.pieces.length, 1);
  });

  it("prestataire sans bon ni devis : refusé ; un fournisseur passe par un bon", async () => {
    await assert.rejects(
      demanderDecaissementHorsBudget(fausseBaseDemande({ fournisseur: presta }).tx, agent, { ...base, departementId: "info", prestataire: { fournisseurId: "f-1" } }, maintenant),
      refusDecaissement(/Joignez le devis/)
    );
    const fournisseur = { ...presta, typeFournisseur: "Fournisseur" };
    await assert.rejects(
      demanderDecaissementHorsBudget(fausseBaseDemande({ fournisseur }).tx, agent, { ...base, departementId: "info", prestataire: { fournisseurId: "f-1" }, devis: [{ url: "u", fileName: "d.pdf", fileType: "application/pdf" }] }, maintenant),
      refusDecaissement(/passe par un bon de commande/)
    );
  });
});

describe("Décaissements : facture du prestataire (serveur)", () => {
  const paye = {
    id: "dec-9",
    numero: "DEC-2026-0009",
    demandeBudgetId: null,
    ligneId: null,
    horsBudget: true,
    montant: 60_000,
    statut: "PAYEE",
    demandeParEmail: "agent@exemple.bj",
    payeParEmail: "caisse@exemple.bj",
    fournisseurId: "f-1",
    factureAttendue: true,
    factureFournisseurId: null,
    budgetDepenseId: null,
    cashJournalEntryId: 77,
    ligne: null,
    departement: { nom: "Informatique" },
  };
  const base = (doublon = false) => {
    const factures: Record<string, unknown>[] = [];
    const pieces: Record<string, unknown>[] = [];
    const tx = {
      decaissementBudget: { findUnique: async () => paye, updateMany: async () => ({ count: 1 }), update: async () => ({}) },
      factureFournisseur: { findFirst: async () => (doublon ? { id: "x" } : null), create: async (q: { data: Record<string, unknown> }) => (factures.push(q.data), { id: "fac-1", ...q.data }) },
      cashJournalAttachment: { create: async (q: { data: Record<string, unknown> }) => (pieces.push(q.data), q.data) },
      historiqueDecaissement: { create: async () => ({}) },
    } as unknown as Prisma.TransactionClient;
    return { tx, factures, pieces };
  };
  const fichier = { url: "/Upload/f.pdf", fileName: "facture.pdf", fileType: "application/pdf" };

  it("devient une facture payée du prestataire, réglée par l'écriture de caisse, et la preuve", async () => {
    const b = base();
    const r = await joindreFacturePrestataire(b.tx, agent, "dec-9", { reference: "F-12", date: new Date("2026-12-29"), montant: 55_000, fichier });
    assert.equal(b.factures[0].status, "PAYEE");
    assert.equal(b.factures[0].paiementCaisseId, 77);
    assert.equal(b.pieces.length, 1);
    assert.equal(r.ecart, 5_000, "écart à rendre (reliquat)");
  });

  it("refuse une facture plus chère que le paiement, ou déjà enregistrée", async () => {
    await assert.rejects(joindreFacturePrestataire(base().tx, agent, "dec-9", { reference: "F-12", date: new Date(), montant: 61_000, fichier }), refusDecaissement(/dépasse le montant payé/));
    await assert.rejects(joindreFacturePrestataire(base(true).tx, agent, "dec-9", { reference: "F-12", date: new Date(), montant: 60_000, fichier }), refusDecaissement(/déjà une facture/));
  });
});

describe("Décaissements : qui paie sur une caisse (serveur)", () => {
  it("la liste de la caisse ne compte que pour un compte actif qui a le droit d'écrire au journal", async () => {
    let filtre: unknown;
    const db = {
      caissePayeur: {
        findMany: async (q: { where: unknown }) => ((filtre = q.where), [{ cashRegisterId: 2 }]),
      },
    } as unknown as Prisma.TransactionClient;
    assert.deepEqual(await caissesPayeesDuCompte(db, "u-1"), [2]);
    assert.deepEqual(filtre, { userId: "u-1", user: { active: true, role: { canSaisirCaisse: true } } });
  });
});

describe("Décaissements : retour de reliquat (serveur)", () => {
  const comptableS: CompteServeurDecaissement = {
    userId: "u-c",
    nom: "Comptable",
    email: "comptable@exemple.bj",
    departementIds: [],
    canPay: true,
    canValidateMensuel: false,
    canManageUsers: false,
    caissesPayees: [],
  };
  const base = (d: Record<string, unknown>, avecProforma = false) => {
    const ecritures: Record<string, unknown>[] = [];
    const depenses: Record<string, unknown>[] = [];
    const paiements: Record<string, unknown>[] = [];
    const maj: Record<string, unknown>[] = [];
    const modeles: Record<string, unknown> = {
      decaissementBudget: {
        findUnique: async () => ({ ligne: { designation: "Transport" }, departement: null, ...d }),
        updateMany: async (q: { data: Record<string, unknown> }) => (maj.push(q.data), { count: 1 }),
        update: async (q: { data: Record<string, unknown> }) => (maj.push(q.data), {}),
      },
      budgetDepense: {
        findUnique: async () => ({ cashJournalEntryId: 40, modePaiement: "ESPECES", invoiceId: null, ligneId: "l-1", demandeBudgetId: "b-1", annuleeAt: null }),
        create: async (q: { data: Record<string, unknown> }) => (depenses.push(q.data), q.data),
        groupBy: async () => [],
      },
      cashJournal: {
        findUnique: async () => ({ cashRegisterId: 2, categorie: "TRANSPORT", annulation: null, paiement: avecProforma ? { invoiceId: "pro-1", methode: "ESPECES" } : null }),
        create: async (q: { data: Record<string, unknown> }) => (ecritures.push(q.data), { id: 99, ...q.data }),
      },
      cashRegister: { update: async () => ({}) },
      verrouillagePeriode: { findFirst: async () => null },
      paiement: { create: async (q: { data: Record<string, unknown> }) => (paiements.push(q.data), q.data) },
      user: { findUnique: async () => ({ id: "u-c" }) },
      demandeBudget: { findUnique: async () => null }, // budget introuvable : statut inchangé
      // Verrous (caisse, proforma, budget) : la caisse n° 2 et son solde.
      $queryRaw: async () => [{ id: 2, name: "Caisse", balance: 10_000 }],
    };
    // Tout autre accès (historiques) : écriture sans effet.
    const tx = new Proxy(modeles, {
      get: (cible, nom: string) => cible[nom] ?? { create: async () => ({}) },
    }) as unknown as Prisma.TransactionClient;
    return { tx, ecritures, depenses, paiements, maj };
  };
  const paye = {
    id: "dec-5",
    numero: "DEC-2026-0005",
    demandeBudgetId: "b-1",
    ligneId: "l-1",
    horsBudget: false,
    montant: 50_000,
    statut: "PAYEE",
    demandeParEmail: "agent@exemple.bj",
    beneficiaireNom: "Koffi",
    cashRegisterId: 2,
    budgetDepenseId: "dep-1",
    cashJournalEntryId: null,
    commandeId: null,
    montantReliquat: null,
  };

  it("sur budget : entrée en caisse et dépense négative sur la même ligne", async () => {
    const b = base(paye);
    const r = await retournerReliquatDecaissement(b.tx, comptableS, "dec-5", { montant: 5_000 });
    assert.equal(r.montant, 5_000);
    assert.equal(b.ecritures[0].type, "RECETTE");
    assert.equal(b.ecritures[0].solde, 15_000, "la caisse récupère l'argent");
    assert.equal(b.depenses[0].montant, -5_000);
    assert.equal(b.depenses[0].ligneId, "l-1");
    assert.equal(b.depenses[0].cashJournalEntryId, 99);
    assert.equal(b.maj[0].montantReliquat, 5_000);
    assert.equal(b.maj[1].reliquatEcritureId, 99);
    assert.equal(b.paiements.length, 0);
  });

  it("campagne sans budget : la dépense de la proforma diminue d'autant", async () => {
    const b = base({ ...paye, horsBudget: true, demandeBudgetId: null, ligneId: null, budgetDepenseId: null, cashJournalEntryId: 40, ligne: null }, true);
    await retournerReliquatDecaissement(b.tx, comptableS, "dec-5", { montant: 5_000 });
    assert.equal(b.depenses.length, 0, "pas de ligne de budget");
    assert.equal(b.paiements[0].montant, -5_000);
    assert.equal(b.paiements[0].invoiceId, "pro-1");
  });

  it("refuse plus que le montant payé, et le demandeur lui-même", async () => {
    await assert.rejects(retournerReliquatDecaissement(base(paye).tx, comptableS, "dec-5", { montant: 60_000 }), refusDecaissement(/dépasse le montant payé/));
    await assert.rejects(
      retournerReliquatDecaissement(base(paye).tx, { ...comptableS, email: "agent@exemple.bj" }, "dec-5", { montant: 1_000 }),
      refusDecaissement(/propre décaissement/)
    );
    await assert.rejects(retournerReliquatDecaissement(base({ ...paye, montantReliquat: 2_000 }).tx, comptableS, "dec-5", { montant: 1_000 }), refusDecaissement(/déjà rendu/));
  });
});

describe("Décaissements : bouton « Décaissement sur budget »", () => {
  const budget = { requesterEmail: "chef@exemple.bj" };
  const accordee = { statutValidation: "ACCORDEE", departementId: "dep-1" };

  it("propose les lignes accordées de ses départements, et toutes celles des budgets qu'on a demandés", () => {
    assert.equal(ligneDemandable(compte({ departementIds: ["dep-1"] }), budget, accordee), true);
    assert.equal(ligneDemandable(compte({ email: "CHEF@exemple.bj" }), budget, accordee), true);
    assert.equal(ligneDemandable(compte({ email: "chef@exemple.bj" }), budget, { ...accordee, departementId: null }), true);
  });

  it("n'offre ni les lignes d'un autre département, ni les lignes non accordées", () => {
    assert.equal(ligneDemandable(compte({ departementIds: ["dep-2"] }), budget, accordee), false);
    assert.equal(ligneDemandable(compte({ departementIds: ["dep-1"] }), budget, { ...accordee, statutValidation: "EN_ATTENTE" }), false);
    assert.equal(ligneDemandable(compte({ email: "chef@exemple.bj" }), budget, { ...accordee, statutValidation: "RETIREE" }), false);
  });
});
