/**
 * Suivi commercial, étape 1 : activités (lib/crmActivites.ts, lib/crmActivitesServeur.ts avec une fausse
 * base), devis sans réponse (lib/crmSuiviServeur.ts), personnes à contacter gardées une par une
 * (lib/ficheClientServeur.ts).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import { bornesJourBenin, momentActivite, numeroWhatsApp, schemaModifActivite, schemaNouvelleActivite } from "@/lib/crmActivites";
import { creerActivite, modifierActivite, peutModifierActivite, RefusActivite } from "@/lib/crmActivitesServeur";
import { devisSansReponse } from "@/lib/crmSuiviServeur";
import { remplacerContacts } from "@/lib/ficheClientServeur";

const auteur = { userId: "u1", email: "moi@reseaupub.com", nom: "Moi" };
/** Compte rendu valable (obligatoire pour tout échange fait, lib/crmPreuves.ts). */
const CR = "Intéressé, attend le prix lundi";

describe("Activités — dates au Bénin", () => {
  it("le jour commence à minuit heure du Bénin (23 h UTC la veille)", () => {
    const { debut, fin } = bornesJourBenin(new Date("2026-12-21T23:30:00Z")); // 22/12 à 0 h 30 au Bénin
    assert.equal(debut.toISOString(), "2026-12-21T23:00:00.000Z");
    assert.equal(fin.toISOString(), "2026-12-22T23:00:00.000Z");
  });

  it("en retard, aujourd'hui, à venir", () => {
    const maintenant = new Date("2026-12-21T10:00:00Z"); // 11 h au Bénin
    assert.equal(momentActivite(new Date("2026-12-20T15:00:00Z"), maintenant), "EN_RETARD");
    assert.equal(momentActivite(new Date("2026-12-21T08:30:00Z"), maintenant), "EN_RETARD"); // plus d'une heure passée
    assert.equal(momentActivite(new Date("2026-12-21T09:30:00Z"), maintenant), "AUJOURDHUI"); // il y a 30 min : encore du jour
    assert.equal(momentActivite(new Date("2026-12-21T16:00:00Z"), maintenant), "AUJOURDHUI");
    assert.equal(momentActivite(new Date("2026-12-21T23:30:00Z"), maintenant), "A_VENIR"); // demain 0 h 30 au Bénin
  });
});

describe("Activités — lien WhatsApp", () => {
  it("numéros béninois : 10 chiffres (01…), ancien format à 8 chiffres, indicatif déjà présent", () => {
    assert.equal(numeroWhatsApp("01 97 12 34 56"), "2290197123456");
    assert.equal(numeroWhatsApp("97 12 34 56"), "2290197123456");
    assert.equal(numeroWhatsApp("+229 01 97 12 34 56"), "2290197123456");
    assert.equal(numeroWhatsApp("00229 0197123456"), "2290197123456");
    assert.equal(numeroWhatsApp("1234"), null);
    assert.equal(numeroWhatsApp(null), null);
  });
});

describe("Activités — saisie", () => {
  it("une note demande un texte ; une activité prévue demande une date", () => {
    assert.equal(schemaNouvelleActivite.safeParse({ type: "NOTE" }).success, false);
    assert.equal(schemaNouvelleActivite.safeParse({ type: "NOTE", compteRendu: "Client pressé" }).success, true);
    assert.equal(schemaNouvelleActivite.safeParse({ type: "APPEL" }).success, false);
    assert.equal(schemaNouvelleActivite.safeParse({ type: "APPEL", statut: "FAITE", compteRendu: CR }).success, true);
    const r = schemaNouvelleActivite.parse({ type: "RENDEZ_VOUS", dateDebut: "2026-12-22T09:00:00Z", objet: "  ", contactId: "" });
    assert.equal(r.statut, "PLANIFIEE");
    assert.equal(r.objet, null);
    assert.equal(r.contactId, null);
    assert.ok(r.dateDebut instanceof Date);
  });

  it("date invalide et type inconnu refusés", () => {
    assert.equal(schemaNouvelleActivite.safeParse({ type: "APPEL", dateDebut: "demain" }).success, false);
    assert.equal(schemaNouvelleActivite.safeParse({ type: "FAX", statut: "FAITE" }).success, false);
  });

  it("modification : un champ absent reste absent (il ne sera pas effacé)", () => {
    const m = schemaModifActivite.parse({ statut: "ANNULEE" });
    assert.equal(m.compteRendu, undefined);
    assert.equal(m.assigneId, undefined);
    assert.equal(schemaModifActivite.parse({ assigneId: "" }).assigneId, null);
  });

  it("seules la personne assignée, celle qui a prévu, ou qui voit tout peuvent modifier", () => {
    const a = { assigneId: "u2", createdById: "u3" };
    assert.equal(peutModifierActivite(a, "u2", false), true);
    assert.equal(peutModifierActivite(a, "u3", false), true);
    assert.equal(peutModifierActivite(a, "u4", false), false);
    assert.equal(peutModifierActivite(a, "u4", true), true);
  });
});

type Ligne = Record<string, unknown> & { id: string };

/** Fausse base : un client, ses contacts, ses proformas, des comptes, les activités enregistrées. */
type Ouverture = { id: string; clientId: string; userId: string; canal: string; createdAt: Date; activiteId: string | null };
type FiltreOuverture = { id?: string; clientId: string; userId: string; activiteId: null; canal?: string; createdAt?: { gte: Date; lte: Date } };

function fausseBase(
  init: { statutClient?: string; contacts?: { id: string; clientId: string }[]; actifs?: string[]; ouvertures?: Ouverture[] } = {}
) {
  const activites: Ligne[] = [];
  const ouvertures = init.ouvertures ?? [];
  let n = 0;
  const lire = (a: Ligne) => ({ ...a, contact: a.contactId ? { id: a.contactId } : null, invoice: a.invoiceId ? { id: a.invoiceId } : null });
  const db = {
    client: { findUnique: async () => ({ statut: init.statutClient ?? "PROSPECT" }) },
    contactClient: {
      findFirst: async ({ where }: { where: { id: string; clientId: string } }) =>
        (init.contacts ?? []).find((c) => c.id === where.id && c.clientId === where.clientId) ?? null,
    },
    invoice: { findFirst: async () => null },
    ouvertureContact: {
      findFirst: async ({ where: w }: { where: FiltreOuverture }) =>
        ouvertures
          .filter(
            (o) =>
              (!w.id || o.id === w.id) &&
              o.clientId === w.clientId &&
              o.userId === w.userId &&
              o.activiteId === null &&
              (!w.canal || o.canal === w.canal) &&
              (!w.createdAt || (o.createdAt >= w.createdAt.gte && o.createdAt <= w.createdAt.lte))
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { activiteId: string } }) =>
        Object.assign(ouvertures.find((o) => o.id === where.id)!, data),
    },
    user: { findUnique: async ({ where }: { where: { id: string } }) => ({ active: (init.actifs ?? ["u1", "u2"]).includes(where.id) }) },
    activiteCommerciale: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const a = { id: `a${++n}`, rappelNotifieAt: null, ...data } as Ligne;
        activites.push(a);
        return lire(a);
      },
      findUnique: async ({ where }: { where: { id: string } }) => activites.find((a) => a.id === where.id) ?? null,
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => lire(activites.find((a) => a.id === where.id)!),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const a = activites.find((x) => x.id === where.id)!;
        Object.assign(a, data);
        return lire(a);
      },
    },
  };
  return { db: db as unknown as Prisma.TransactionClient, activites, ouvertures };
}

describe("Activités — enregistrement (serveur)", () => {
  it("noter un appel fait chez un prospect : faite maintenant, pour soi, et propose « En discussion »", async () => {
    const b = fausseBase();
    const r = await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "APPEL", statut: "FAITE", resultat: "INTERESSE", compteRendu: CR }), auteur);
    assert.equal(r.activite.statut, "FAITE");
    assert.equal(r.activite.assigneId, "u1");
    assert.ok(b.activites[0].faiteLe instanceof Date);
    assert.equal(b.activites[0].objet, "Appel");
    assert.equal(r.proposerDiscussion, true);
  });

  it("une note est toujours « faite », sans proposition d'étape", async () => {
    const b = fausseBase();
    const r = await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "NOTE", compteRendu: "Budget serré" }), auteur);
    assert.equal(r.activite.statut, "FAITE");
    assert.equal(r.proposerDiscussion, false);
  });

  it("prévue chez un client déjà en discussion : pas de proposition ; résultat ignoré", async () => {
    const b = fausseBase({ statutClient: "DISCUSSION" });
    const r = await creerActivite(
      b.db,
      "c1",
      schemaNouvelleActivite.parse({ type: "RENDEZ_VOUS", dateDebut: "2026-12-22T09:00:00Z", resultat: "JOINT", assigneId: "u2" }),
      auteur
    );
    assert.equal(r.activite.statut, "PLANIFIEE");
    assert.equal(b.activites[0].resultat, null);
    assert.equal(b.activites[0].assigneId, "u2");
    assert.equal(r.proposerDiscussion, false);
  });

  it("refuse le contact d'un autre client et un compte inactif", async () => {
    const b = fausseBase({ contacts: [{ id: "k1", clientId: "autre" }], actifs: ["u1"] });
    await assert.rejects(creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "APPEL", statut: "FAITE", contactId: "k1", compteRendu: CR }), auteur), RefusActivite);
    await assert.rejects(
      creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "APPEL", dateDebut: "2026-12-22T09:00:00Z", assigneId: "u9" }), auteur),
      RefusActivite
    );
    assert.equal(b.activites.length, 0);
  });

  it("la suite d'une activité faite est prévue pour la même personne, avec le même contact", async () => {
    const b = fausseBase({ contacts: [{ id: "k1", clientId: "c1" }] });
    const r = await creerActivite(
      b.db,
      "c1",
      schemaNouvelleActivite.parse({ type: "APPEL", statut: "FAITE", contactId: "k1", compteRendu: CR, suite: { type: "RENDEZ_VOUS", dateDebut: "2026-12-23T09:00:00Z" } }),
      auteur
    );
    assert.ok(r.suite);
    assert.equal(r.suite.statut, "PLANIFIEE");
    assert.equal(b.activites[1].contactId, "k1");
    assert.equal(b.activites[1].assigneId, "u1");
    assert.equal(b.activites[1].objet, "Rendez-vous");
  });

  it("marquer faite, décaler, réassigner", async () => {
    const b = fausseBase();
    const { activite } = await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "APPEL", dateDebut: "2026-12-22T09:00:00Z" }), auteur);
    b.activites[0].rappelNotifieAt = new Date();

    // Décalée : le rappel repartira.
    await modifierActivite(b.db, activite.id, schemaModifActivite.parse({ dateDebut: "2026-12-23T09:00:00Z" }), auteur);
    assert.equal(b.activites[0].rappelNotifieAt, null);

    const fait = await modifierActivite(b.db, activite.id, schemaModifActivite.parse({ statut: "FAITE", resultat: "JOINT", compteRendu: CR }), auteur);
    assert.equal(fait.activite.statut, "FAITE");
    assert.ok(b.activites[0].faiteLe instanceof Date);
    assert.equal(b.activites[0].resultat, "JOINT");
    assert.equal(fait.proposerDiscussion, true);

    // Faite : ne se décale plus.
    await assert.rejects(modifierActivite(b.db, activite.id, schemaModifActivite.parse({ dateDebut: "2026-12-24T09:00:00Z" }), auteur), RefusActivite);
  });
});

describe("Activités — trace de WhatsApp ou de l'appel lancé depuis l'application (serveur)", () => {
  const ilYa = (heures: number) => new Date(Date.now() - heures * 3_600_000);
  const ouverture = (id: string, canal: string, heures: number, autre: Partial<Ouverture> = {}): Ouverture => ({
    id,
    clientId: "c1",
    userId: "u1",
    canal,
    createdAt: ilYa(heures),
    activiteId: null,
    ...autre,
  });

  it("l'échange WhatsApp noté ensuite reprend tout seul la trace la plus récente (même commercial, même client)", async () => {
    const b = fausseBase({ ouvertures: [ouverture("o1", "WHATSAPP", 3), ouverture("o2", "WHATSAPP", 1), ouverture("o3", "APPEL", 0.5)] });
    await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "WHATSAPP", statut: "FAITE", compteRendu: CR }), auteur);
    assert.equal(b.ouvertures.find((o) => o.id === "o2")!.activiteId, "a1");
    assert.equal(b.ouvertures.find((o) => o.id === "o1")!.activiteId, null);
    assert.equal(b.ouvertures.find((o) => o.id === "o3")!.activiteId, null, "un appel n'est pas un échange WhatsApp");
  });

  it("pas de rattachement : trace de plus de 12 h, d'un autre commercial, d'un autre client, ou activité seulement prévue", async () => {
    const b = fausseBase({
      ouvertures: [ouverture("vieux", "WHATSAPP", 13), ouverture("collegue", "WHATSAPP", 1, { userId: "u2" }), ouverture("ailleurs", "WHATSAPP", 1, { clientId: "c2" })],
    });
    await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "WHATSAPP", statut: "FAITE", compteRendu: CR }), auteur);
    await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "WHATSAPP", statut: "PLANIFIEE", dateDebut: "2026-12-30T09:00:00Z" }), auteur);
    assert.ok(b.ouvertures.every((o) => o.activiteId === null));
  });

  it("une trace donnée par l'écran est rattachée même d'un autre canal (relance faite par WhatsApp), une seule fois", async () => {
    const b = fausseBase({ ouvertures: [ouverture("o1", "WHATSAPP", 2)] });
    const { activite } = await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "RELANCE", statut: "PLANIFIEE", dateDebut: "2026-12-23T09:00:00Z" }), auteur);
    await modifierActivite(
      b.db,
      activite.id,
      schemaModifActivite.parse({ statut: "FAITE", ouvertureId: "o1", resultat: "INTERESSE", compteRendu: "Veut 20 bâches, prix attendu lundi" }),
      auteur
    );
    assert.equal(b.ouvertures[0].activiteId, activite.id);
    // Déjà rattachée : un second échange ne la reprend pas.
    await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "WHATSAPP", statut: "FAITE", ouvertureId: "o1", resultat: "PAS_DE_REPONSE" }), auteur);
    assert.equal(b.ouvertures[0].activiteId, activite.id);
  });

  it("au retour de WhatsApp (trace donnée) : résultat et point sur l'échange obligatoires, sauf « Pas de réponse »", () => {
    const base = { type: "WHATSAPP", statut: "FAITE", ouvertureId: "o1" };
    assert.equal(schemaNouvelleActivite.safeParse(base).success, false);
    assert.equal(schemaNouvelleActivite.safeParse({ ...base, resultat: "JOINT", compteRendu: "ok vu" }).success, false);
    assert.equal(schemaNouvelleActivite.safeParse({ ...base, resultat: "JOINT", compteRendu: "Valide le devis, livraison vendredi" }).success, true);
    assert.equal(schemaNouvelleActivite.safeParse({ ...base, resultat: "PAS_DE_REPONSE" }).success, true);
    assert.equal(schemaNouvelleActivite.safeParse({ type: "WHATSAPP", statut: "FAITE", compteRendu: CR }).success, true, "sans trace, le résultat n'est pas imposé");
    assert.equal(schemaModifActivite.safeParse({ statut: "FAITE", ouvertureId: "o1", resultat: "INTERESSE" }).success, false);
    assert.equal(schemaModifActivite.safeParse({ statut: "FAITE", ouvertureId: "o1", resultat: "INTERESSE", compteRendu: "Rappeler mardi pour le visuel" }).success, true);
  });

  it("tout échange marqué fait demande un compte rendu (sauf « Pas de réponse ») ; pas une activité prévue ni annulée", () => {
    for (const type of ["APPEL", "RENDEZ_VOUS", "EMAIL", "WHATSAPP", "VISITE", "RELANCE"]) {
      assert.equal(schemaNouvelleActivite.safeParse({ type, statut: "FAITE" }).success, false, type);
      assert.equal(schemaNouvelleActivite.safeParse({ type, statut: "FAITE", compteRendu: "RAS" }).success, false, `${type} : trop court`);
      assert.equal(schemaNouvelleActivite.safeParse({ type, statut: "FAITE", compteRendu: CR }).success, true, type);
    }
    assert.equal(schemaNouvelleActivite.safeParse({ type: "APPEL", statut: "FAITE", resultat: "PAS_DE_REPONSE" }).success, true);
    assert.equal(schemaNouvelleActivite.safeParse({ type: "APPEL", statut: "PLANIFIEE", dateDebut: "2026-12-30T09:00:00Z" }).success, true);
    assert.equal(schemaModifActivite.safeParse({ statut: "FAITE", resultat: "JOINT" }).success, false);
    assert.equal(schemaModifActivite.safeParse({ statut: "ANNULEE" }).success, true);
    assert.equal(schemaModifActivite.safeParse({ dateDebut: "2026-12-30T09:00:00Z" }).success, true, "décaler ne demande rien");
  });

  it("une note ne prend jamais de trace", async () => {
    const b = fausseBase({ ouvertures: [ouverture("o1", "WHATSAPP", 1)] });
    await creerActivite(b.db, "c1", schemaNouvelleActivite.parse({ type: "NOTE", compteRendu: "RAS", ouvertureId: "o1" }), auteur);
    assert.equal(b.ouvertures[0].activiteId, null);
  });
});

describe("Devis sans réponse", () => {
  const maintenant = new Date("2026-12-21T08:00:00Z");
  const jour = (n: number) => new Date(maintenant.getTime() - n * 86_400_000);
  const proforma = (id: string, creee: Date, extra: Partial<Record<string, unknown>> = {}) => ({
    id,
    numero: `P-${id}`,
    objet: "Affichage",
    totalTTC: 100000,
    devise: "XOF",
    dateCreation: creee,
    createdById: "auteur",
    client: { id: "c1", nom: "Client", responsable: { userId: "resp" } },
    gestionnaires: [] as { gestionnaire: { userId: string | null; actif: boolean; nom: string; prenom: string } }[],
    activites: [] as { id: string; dateDebut: Date }[],
    ...extra,
  });

  it("garde ceux envoyés depuis le délai, date d'envoi prise dans l'historique, relance au bon commercial", async () => {
    const proformas = [
      proforma("1", jour(30)), // créée il y a 30 j, envoyée il y a 3 j (historique) → trop récent
      proforma("2", jour(10), { gestionnaires: [{ gestionnaire: { userId: "com", actif: true, nom: "A", prenom: "B" } }] }),
      proforma("3", jour(20), { client: { id: "c2", nom: "Autre", responsable: null }, gestionnaires: [{ gestionnaire: { userId: "vieux", actif: false, nom: "X", prenom: "Y" } }] }),
    ];
    const db = {
      invoice: { findMany: async () => proformas },
      invoiceHistorique: { findMany: async () => [{ invoiceId: "1", createdAt: jour(3) }] },
    } as unknown as Prisma.TransactionClient;
    const r = await devisSansReponse(db, { delaiJours: 7, maintenant });
    assert.deepEqual(
      r.map((d) => [d.id, d.joursSansReponse, d.relanceurId]),
      [
        ["3", 20, "auteur"], // commercial inactif, client sans commercial → l'auteur de la proforma
        ["2", 10, "com"],
      ]
    );
  });
});

describe("Personnes à contacter — modifiées une par une", () => {
  const fausseBase = (appels: string[], actuels: { id: string; activites: number; suivant?: boolean }[]) =>
    ({
      contactClient: {
        findMany: async () => actuels.map((a) => ({ id: a.id, _count: { activites: a.activites }, suivant: a.suivant ? { id: "ailleurs" } : null })),
        deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => appels.push(`suppr ${where.id.in.join(",")}`),
        updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: { actif: boolean } }) =>
          appels.push(`archive ${where.id.in.join(",")} actif=${data.actif}`),
        update: async ({ where, data }: { where: { id: string }; data: { nom: string; ordre: number } }) => appels.push(`maj ${where.id} ${data.nom} ${data.ordre}`),
        create: async ({ data }: { data: { nom: string; clientId: string } }) => appels.push(`ajout ${data.nom} ${data.clientId}`),
      },
    }) as unknown as Prisma.TransactionClient;
  const c = (id: string | null, nom: string) => ({ id, nom, fonction: null, telephone: null, email: null, principal: false });

  it("garde les contacts existants (même id), ajoute les nouveaux ; un contact retiré est archivé, pas effacé", async () => {
    const appels: string[] = [];
    // k2 gardé (renommé), k1 retiré, un nouveau, et un id inconnu (d'un autre client) traité comme nouveau.
    await remplacerContacts(fausseBase(appels, [{ id: "k1", activites: 0 }, { id: "k2", activites: 0 }]), "c1", [c("k2", "Awa"), c(null, "Koffi"), c("kX", "Intrus")]);
    assert.deepEqual(appels, ["archive k1 actif=false", "maj k2 Awa 1", "ajout Koffi c1", "ajout Intrus c1"]);
  });

  it("avec le droit de supprimer : effacé seulement s'il n'a ni activité ni suite chez un autre client", async () => {
    const appels: string[] = [];
    const actuels = [
      { id: "vide", activites: 0 },
      { id: "avecActivites", activites: 3 },
      { id: "parti", activites: 0, suivant: true },
    ];
    await remplacerContacts(fausseBase(appels, actuels), "c1", [], { peutSupprimer: true });
    assert.deepEqual(appels, ["suppr vide", "archive avecActivites,parti actif=false"]);
  });
});
