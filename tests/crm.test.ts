/**
 * Suivi commercial (CRM) : étapes du client (lib/crmEtapes.ts), passage automatique sur les
 * proformas (lib/crmEtapesServeur.ts, avec une fausse base), alerte de doublon (lib/doublonsClient.ts).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import {
  etapeApresEvenement,
  etapeProuvee,
  etapesPermises,
  evenementDuStatut,
  refusChangementEtape,
  type EtapeClient,
  type FaitsClient,
} from "@/lib/crmEtapes";
import { suivreProformaPourCrm } from "@/lib/crmEtapesServeur";
import { cleTelephone, doublonsProbables } from "@/lib/doublonsClient";
import { differencesFicheClient } from "@/lib/ficheClientHistorique";
import { filtreCommercialDuCompte } from "@/lib/commercialDuCompte";

const rien: FaitsClient = { nbVentes: 0, devisEnCours: false };
const devis: FaitsClient = { nbVentes: 0, devisEnCours: true };
const uneVente: FaitsClient = { nbVentes: 1, devisEnCours: false };
const troisVentes: FaitsClient = { nbVentes: 3, devisEnCours: false };

describe("CRM — étape prouvée par les proformas", () => {
  it("devis ouvert → Devis ; une vente → Client ; seuil atteint → Fidélisé", () => {
    assert.equal(etapeProuvee(rien, 3), null);
    assert.equal(etapeProuvee(devis, 3), "DEVIS");
    assert.equal(etapeProuvee(uneVente, 3), "CLIENT");
    assert.equal(etapeProuvee({ nbVentes: 2, devisEnCours: true }, 3), "CLIENT");
    assert.equal(etapeProuvee(troisVentes, 3), "FIDELE");
    assert.equal(etapeProuvee({ nbVentes: 2, devisEnCours: false }, 2), "FIDELE");
  });

  it("un seuil absurde retombe sur une valeur sûre", () => {
    assert.equal(etapeProuvee(uneVente, 0), "CLIENT");
    assert.equal(etapeProuvee(uneVente, Number.NaN), "CLIENT");
  });

  it("statut de proforma → événement", () => {
    assert.equal(evenementDuStatut("Envoyer"), "ENVOI");
    for (const s of ["Valider", "Payer", "Solde"]) assert.equal(evenementDuStatut(s), "VALIDATION");
    for (const s of ["Brouillon", "Archiver", "Annuler"]) assert.equal(evenementDuStatut(s), "AUTRE");
  });
});

describe("CRM — passage automatique", () => {
  it("avance vers l'étape prouvée, jamais en arrière", () => {
    assert.equal(etapeApresEvenement("PROSPECT", devis, 3, "ENVOI"), "DEVIS");
    assert.equal(etapeApresEvenement("DISCUSSION", devis, 3, "ENVOI"), "DEVIS");
    assert.equal(etapeApresEvenement("DEVIS", uneVente, 3, "VALIDATION"), "CLIENT");
    assert.equal(etapeApresEvenement("PROSPECT", uneVente, 3, "VALIDATION"), "CLIENT");
    assert.equal(etapeApresEvenement("CLIENT", troisVentes, 3, "VALIDATION"), "FIDELE");
    // Un client qui envoie un nouveau devis reste client ; un devis perdu ne le fait pas reculer.
    assert.equal(etapeApresEvenement("CLIENT", { nbVentes: 1, devisEnCours: true }, 3, "ENVOI"), null);
    assert.equal(etapeApresEvenement("DEVIS", rien, 3, "AUTRE"), null);
    assert.equal(etapeApresEvenement("FIDELE", uneVente, 3, "AUTRE"), null);
  });

  it("« En discussion » ne se pose jamais tout seul", () => {
    assert.equal(etapeApresEvenement("PROSPECT", rien, 3, "AUTRE"), null);
  });

  it("un client perdu ne repart que sur un envoi ou une validation", () => {
    assert.equal(etapeApresEvenement("PERDU", devis, 3, "ENVOI"), "DEVIS");
    assert.equal(etapeApresEvenement("PERDU", uneVente, 3, "VALIDATION"), "CLIENT");
    // Une autre proforma archivée alors qu'un vieux devis est encore ouvert : il reste perdu.
    assert.equal(etapeApresEvenement("PERDU", devis, 3, "AUTRE"), null);
  });
});

describe("CRM — changement à la main", () => {
  const opts = (faits: FaitsClient, peutReculer = false) => ({ faits, seuilFidelisation: 3, peutReculer });

  it("Prospect → En discussion, et marquer perdu avant toute vente", () => {
    assert.equal(refusChangementEtape("PROSPECT", "DISCUSSION", opts(rien)), null);
    assert.equal(refusChangementEtape("PROSPECT", "PERDU", opts(rien)), null);
    assert.equal(refusChangementEtape("DEVIS", "PERDU", opts(devis)), null);
  });

  it("refuse les étapes que seules les proformas prouvent", () => {
    assert.match(refusChangementEtape("DISCUSSION", "DEVIS", opts(rien))!, /proforma est envoyée/);
    assert.match(refusChangementEtape("DEVIS", "CLIENT", opts(devis))!, /proforma est validée/);
    assert.match(refusChangementEtape("CLIENT", "FIDELE", opts(uneVente))!, /3 proformas validées/);
  });

  it("un client qui a commandé n'est pas « perdu »", () => {
    assert.match(refusChangementEtape("CLIENT", "PERDU", opts(uneVente))!, /déjà validé/);
    assert.match(refusChangementEtape("FIDELE", "PERDU", opts(troisVentes))!, /déjà validé/);
  });

  it("reculer demande le droit, et jamais sous ce que les proformas prouvent", () => {
    // Le devis a été archivé : l'étape « Devis envoyé » n'est plus prouvée.
    assert.match(refusChangementEtape("DEVIS", "DISCUSSION", opts(rien))!, /droit à part/);
    assert.equal(refusChangementEtape("DEVIS", "DISCUSSION", opts(rien, true)), null);
    assert.match(refusChangementEtape("CLIENT", "DISCUSSION", opts(uneVente, true))!, /impossible de descendre/);
    // Seuil relevé : un fidélisé avec 3 ventes et un seuil de 5 peut redevenir client.
    assert.equal(refusChangementEtape("FIDELE", "CLIENT", { faits: troisVentes, seuilFidelisation: 5, peutReculer: true }), null);
  });

  it("reprendre un client perdu : en discussion, ou à l'étape que ses proformas prouvent", () => {
    assert.equal(refusChangementEtape("PERDU", "DISCUSSION", opts(rien)), null);
    assert.equal(refusChangementEtape("PERDU", "PROSPECT", opts(rien)), null);
    assert.equal(refusChangementEtape("PERDU", "DEVIS", opts(devis)), null);
    assert.match(refusChangementEtape("PERDU", "CLIENT", opts(devis))!, /proforma est validée/);
  });

  it("la même étape est refusée ; la liste des étapes permises suit les mêmes règles", () => {
    assert.match(refusChangementEtape("CLIENT", "CLIENT", opts(uneVente))!, /déjà/);
    assert.deepEqual(etapesPermises("PROSPECT", opts(rien)), ["DISCUSSION", "PERDU"]);
    assert.deepEqual(etapesPermises("CLIENT", opts(uneVente, true)), []);
    assert.deepEqual(etapesPermises("PERDU", opts(rien)), ["PROSPECT", "DISCUSSION"]);
    // Un devis est encore ouvert : la reprise se fait à « Devis envoyé », pas en dessous.
    assert.deepEqual(etapesPermises("PERDU", opts(devis)), ["DEVIS"]);
  });
});

/** Fausse base : une proforma qui change de statut, son client, les réglages. */
function fausseBaseCrm(init: {
  statutClient: EtapeClient;
  responsableId?: string | null;
  proformas: { id: string; statut: string; resteAPayer?: number; totalTTC?: number }[];
  modifiee: string;
  commerciaux?: { id: string; nom: string; prenom: string; actif: boolean }[];
  seuil?: number;
}) {
  const client = { id: "c1", statut: init.statutClient, responsableId: init.responsableId ?? null, statutDepuis: new Date(0) };
  const etapes: { ancienne: EtapeClient | null; nouvelle: EtapeClient; automatique: boolean; reference: string | null }[] = [];
  const fiche: { champ: string; nouvelleValeur: string | null; source: string }[] = [];
  const estVente = (p: { statut: string; resteAPayer?: number; totalTTC?: number }) =>
    ["Valider", "Payer", "Solde"].includes(p.statut) || (p.statut === "Archiver" && (p.resteAPayer ?? 1) <= 0 && (p.totalTTC ?? 0) > 0);
  const db = {
    invoice: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const p = init.proformas.find((x) => x.id === where.id);
        if (!p) return null;
        return {
          numero: `PRO-${p.id}`,
          statut: p.statut,
          clientId: client.id,
          client: { statut: client.statut, responsableId: client.responsableId },
          gestionnaires: (init.commerciaux ?? []).map((g) => ({ gestionnaire: g })),
        };
      },
      count: async ({ where }: { where: { AND?: unknown; statut?: string } }) =>
        where.AND ? init.proformas.filter(estVente).length : init.proformas.filter((p) => p.statut === where.statut).length,
    },
    entrepriseConfig: { findUnique: async () => ({ seuilFidelisation: init.seuil ?? 3, delaiRelanceDevis: 7 }) },
    client: {
      findUniqueOrThrow: async () => ({ statut: client.statut }),
      update: async ({ data }: { data: Partial<typeof client> }) => Object.assign(client, data),
    },
    clientEtapeHistorique: { create: async ({ data }: { data: (typeof etapes)[number] }) => etapes.push(data) },
    clientFicheHistorique: { createMany: async ({ data }: { data: typeof fiche }) => fiche.push(...data) },
  };
  return { db: db as unknown as Prisma.TransactionClient, client, etapes, fiche };
}

describe("CRM — suivi des proformas (serveur)", () => {
  it("proforma envoyée : le prospect passe « Devis envoyé », avec une ligne d'historique automatique", async () => {
    const b = fausseBaseCrm({ statutClient: "PROSPECT", proformas: [{ id: "1", statut: "Envoyer" }], modifiee: "1" });
    await suivreProformaPourCrm(b.db, "1", { email: "Com@Reseaupub.com", nom: "Com" });
    assert.equal(b.client.statut, "DEVIS");
    assert.deepEqual(
      b.etapes.map((e) => [e.ancienne, e.nouvelle, e.automatique, e.reference]),
      [["PROSPECT", "DEVIS", true, "PRO-1"]]
    );
  });

  it("troisième vente : le client passe « Fidélisé » ; une archivée payée compte", async () => {
    const b = fausseBaseCrm({
      statutClient: "CLIENT",
      proformas: [
        { id: "1", statut: "Solde" },
        { id: "2", statut: "Archiver", resteAPayer: 0, totalTTC: 100 },
        { id: "3", statut: "Valider" },
      ],
      modifiee: "3",
    });
    await suivreProformaPourCrm(b.db, "3");
    assert.equal(b.client.statut, "FIDELE");
  });

  it("une proforma archivée sans être payée ne fait rien reculer", async () => {
    const b = fausseBaseCrm({ statutClient: "DEVIS", proformas: [{ id: "1", statut: "Archiver", resteAPayer: 100, totalTTC: 100 }], modifiee: "1" });
    await suivreProformaPourCrm(b.db, "1");
    assert.equal(b.client.statut, "DEVIS");
    assert.equal(b.etapes.length, 0);
  });

  it("donne au client sans commercial celui de la proforma (s'il est seul et actif)", async () => {
    const b = fausseBaseCrm({
      statutClient: "PROSPECT",
      proformas: [{ id: "1", statut: "Envoyer" }],
      modifiee: "1",
      commerciaux: [{ id: "g1", nom: "AHOUANSOU", prenom: "Marc", actif: true }],
    });
    await suivreProformaPourCrm(b.db, "1");
    assert.equal(b.client.responsableId, "g1");
    assert.deepEqual(b.fiche, [{ clientId: "c1", champ: "responsable", ancienneValeur: null, nouvelleValeur: "AHOUANSOU Marc", source: "PROFORMA", reference: "PRO-1", auteurEmail: null, auteurNom: null }]);
  });

  it("ne touche pas au commercial déjà attitré, ni quand la proforma en a plusieurs", async () => {
    const deja = fausseBaseCrm({
      statutClient: "PROSPECT",
      responsableId: "g9",
      proformas: [{ id: "1", statut: "Envoyer" }],
      modifiee: "1",
      commerciaux: [{ id: "g1", nom: "A", prenom: "B", actif: true }],
    });
    await suivreProformaPourCrm(deja.db, "1");
    assert.equal(deja.client.responsableId, "g9");

    const plusieurs = fausseBaseCrm({
      statutClient: "PROSPECT",
      proformas: [{ id: "1", statut: "Envoyer" }],
      modifiee: "1",
      commerciaux: [
        { id: "g1", nom: "A", prenom: "B", actif: true },
        { id: "g2", nom: "C", prenom: "D", actif: true },
      ],
    });
    await suivreProformaPourCrm(plusieurs.db, "1");
    assert.equal(plusieurs.client.responsableId, null);
  });
});

describe("CRM — commercial relié au compte", () => {
  it("le compte relié d'abord ; l'e-mail seulement pour un commercial pas encore relié", () => {
    assert.deepEqual(filtreCommercialDuCompte({ userId: "u1", email: "com@reseaupub.com" }), {
      OR: [{ userId: "u1" }, { userId: null, email: { equals: "com@reseaupub.com", mode: "insensitive" } }],
    });
    assert.deepEqual(filtreCommercialDuCompte({ userId: "u1", email: null }), { OR: [{ userId: "u1" }] });
  });
});

describe("CRM — historique de la fiche client", () => {
  it("ne garde que les champs envoyés qui ont vraiment changé (vide = effacé)", () => {
    assert.deepEqual(
      differencesFicheClient(
        { nom: "Agence Soleil", telephone: "0197000001", ville: "Cotonou", email: "a@b.bj" },
        { nom: "Agence Soleil", telephone: " 0197000002 ", ville: "" }
      ),
      [
        { champ: "telephone", ancienneValeur: "0197000001", nouvelleValeur: "0197000002" },
        { champ: "ville", ancienneValeur: "Cotonou", nouvelleValeur: null },
      ]
    );
  });
});

describe("CRM — alerte de doublon", () => {
  const clients = [
    { id: "1", nom: "MTN BENIN", ifu: "3201234567890", telephone: "+229 01 97 00 00 01", email: "contact@mtn.bj" },
    { id: "2", nom: "Brasseries du Bénin", ifu: null, telephone: null, email: null, contacts: [{ telephone: "0161616161", email: "achats@brasseries.bj" }] },
    { id: "3", nom: "Agence Soleil", ifu: null, telephone: null, email: null },
  ];

  it("même IFU, même téléphone (avec ou sans indicatif), même e-mail", () => {
    assert.deepEqual(doublonsProbables({ ifu: "3201 2345 67890" }, clients)[0], { id: "1", nom: "MTN BENIN", raisons: ["même IFU"], score: 100 });
    assert.equal(doublonsProbables({ telephone: "97000001" }, clients)[0]?.id, "1");
    assert.equal(doublonsProbables({ telephone: "+229 61 61 61 61" }, clients)[0]?.id, "2");
    assert.equal(doublonsProbables({ email: " ACHATS@brasseries.bj" }, clients)[0]?.id, "2");
  });

  it("nom ressemblant, malgré les accents et une faute", () => {
    assert.equal(doublonsProbables({ nom: "Brasserie du Benin" }, clients)[0]?.id, "2");
    assert.equal(doublonsProbables({ nom: "mtn" }, clients)[0]?.id, "1", "un sigle seul suffit");
    assert.equal(doublonsProbables({ nom: "MTN Bénin SA" }, clients)[0]?.id, "1");
    assert.equal(doublonsProbables({ nom: "Ag" }, clients).length, 0, "moins de 3 lettres : rien");
  });

  it("ne signale rien pour un nom différent, et exclut la fiche en cours", () => {
    assert.deepEqual(doublonsProbables({ nom: "Orange Côte d'Ivoire" }, clients), []);
    assert.deepEqual(doublonsProbables({ ifu: "3201234567890" }, clients, "1"), []);
  });

  it("clé de téléphone : les 8 derniers chiffres, rien si trop court", () => {
    assert.equal(cleTelephone("+229 01 97 00 00 01"), "97000001");
    assert.equal(cleTelephone("1234"), null);
  });
});
