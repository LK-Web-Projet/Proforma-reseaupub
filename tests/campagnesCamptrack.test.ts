/**
 * Campagnes créées dans CampTrack à la validation d'une proforma (lib/campagnesCamptrack.ts) : une par
 * service et par durée, nom composé, prestataires selon le réglage du service, dates, refus. Vérifie
 * aussi que la validation, le planificateur et les entrées de la fiche utilisent bien ces règles.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  cleEnvoi,
  dureeDepuisLigne,
  finSelonDuree,
  issueLigne,
  jourBenin,
  lignesCampagneSchema,
  nomsCampagnes,
  proposerCampagnes,
  propositionsCamptrack,
  refusLigneCampagne,
  refusLignesCampagne,
  debutIso,
  type LigneCampagne,
} from "@/lib/campagnesCamptrack";
import { messageBilan, payloadEnvoi } from "@/lib/campagnesCamptrackServeur";

const lire = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

const services = [
  { id: "tri", nom: "Tricycle publicitaire", prestatairesParUnite: true },
  { id: "fly", nom: "Distribution de flyers", prestatairesParUnite: false },
];
const ligne = (l: Partial<LigneCampagne> = {}): LigneCampagne => ({
  serviceId: "tri",
  duree: { valeur: 1, unite: "MOIS" },
  quantite: 10,
  nbPrestataires: 10,
  typeCampagne: "MASSE",
  dateDebut: "",
  dateFin: "",
  ...l,
});

describe("Proposition des campagnes", () => {
  it("une campagne par service et par durée, quantités additionnées", () => {
    const lignes = proposerCampagnes({
      lignes: [
        { productId: "tuk1m", quantite: 6, duree: 1, uniteDuree: "mois" },
        { productId: "tuk1m-bis", quantite: 4, duree: 1, uniteDuree: "mois" },
        { productId: "tuk2s", quantite: 3, duree: 2, uniteDuree: "semaine" },
        { productId: "impression", quantite: 500, duree: 0, uniteDuree: "jour" },
      ],
      serviceDuProduit: { tuk1m: "tri", "tuk1m-bis": "tri", tuk2s: "tri", impression: null },
      services,
    });
    assert.equal(lignes.length, 2);
    const unMois = lignes.find((l) => l.duree?.unite === "MOIS")!;
    assert.equal(unMois.quantite, 10);
    assert.equal(unMois.nbPrestataires, 10, "1 prestataire par unité");
    assert.deepEqual(lignes.find((l) => l.duree?.unite === "SEMAINE")!.duree, { valeur: 2, unite: "SEMAINE" });
    assert.ok(lignes.every((l) => l.typeCampagne === null), "le type est toujours demandé");
  });

  it("nombre à part : prestataires laissés vides ; service sans produit : ligne à compléter", () => {
    const lignes = proposerCampagnes({
      lignes: [{ productId: "flyers", quantite: 1000, duree: 5, uniteDuree: "jour" }],
      serviceDuProduit: { flyers: "fly" },
      services,
      servicesProforma: ["fly", "tri"],
    });
    const fly = lignes.find((l) => l.serviceId === "fly")!;
    assert.equal(fly.quantite, 1000);
    assert.equal(fly.nbPrestataires, null);
    assert.deepEqual(fly.duree, { valeur: 5, unite: "JOUR" });
    const tri = lignes.find((l) => l.serviceId === "tri")!;
    assert.equal(tri.quantite, null);
    assert.equal(tri.duree, null);
  });

  it("une campagne déjà envoyée reprend ses valeurs", () => {
    const lignes = proposerCampagnes({
      lignes: [{ productId: "tuk", quantite: 10, duree: 1, uniteDuree: "mois" }],
      serviceDuProduit: { tuk: "tri" },
      services,
      fiches: [
        { serviceId: "tri", dureeValeur: 1, dureeUnite: "MOIS", quantite: 8, nbPrestataires: 8, typeCampagne: "PROXIMITE", dateDebut: "2027-01-10T07:00:00.000Z", dateFin: null },
      ],
    });
    assert.equal(lignes.length, 1);
    assert.equal(lignes[0].typeCampagne, "PROXIMITE");
    assert.equal(lignes[0].quantite, 8);
    assert.equal(lignes[0].dateDebut, "2027-01-10");
  });

  it("durée d'une ligne : l'heure et les durées non entières sont ignorées", () => {
    assert.equal(dureeDepuisLigne(3, "heure"), null);
    assert.equal(dureeDepuisLigne(1.5, "mois"), null);
    assert.equal(dureeDepuisLigne(0, "jour"), null);
    assert.deepEqual(dureeDepuisLigne("2", "semaine"), { valeur: 2, unite: "SEMAINE" });
  });
});

describe("Noms et clés", () => {
  it("« Nom (Service) », avec la durée quand un service revient", () => {
    const noms = nomsCampagnes(
      "Campagne Rentrée 2027 SOBEBRA",
      [
        { serviceId: "tri", duree: { valeur: 1, unite: "MOIS" } },
        { serviceId: "tri", duree: { valeur: 2, unite: "SEMAINE" } },
        { serviceId: "fly", duree: null },
      ],
      (id) => services.find((s) => s.id === id)!.nom
    );
    assert.deepEqual(noms, [
      "Campagne Rentrée 2027 SOBEBRA (Tricycle publicitaire) — 1 mois",
      "Campagne Rentrée 2027 SOBEBRA (Tricycle publicitaire) — 2 semaines",
      "Campagne Rentrée 2027 SOBEBRA (Distribution de flyers)",
    ]);
  });

  it("clé stable par proforma, service et durée", () => {
    assert.equal(cleEnvoi("pf", "tri", { valeur: 1, unite: "MOIS" }), "pf:tri:1-MOIS");
    assert.equal(cleEnvoi("pf", "tri", null), "pf:tri:sans-duree");
  });
});

describe("Dates", () => {
  it("semaines : début + 7 × N jours ; mois : même jour, fin de mois respectée ; jours : rien", () => {
    const debut = new Date(debutIso("2027-01-31"));
    assert.equal(jourBenin(finSelonDuree(debut, { valeur: 2, unite: "SEMAINE" })!), "2027-02-14");
    assert.equal(jourBenin(finSelonDuree(debut, { valeur: 1, unite: "MOIS" })!), "2027-02-28");
    assert.equal(jourBenin(finSelonDuree(new Date(debutIso("2027-01-10")), { valeur: 1, unite: "MOIS" })!), "2027-02-10");
    assert.equal(finSelonDuree(debut, { valeur: 5, unite: "JOUR" }), null);
  });

  it("datée ou « à planifier »", () => {
    assert.deepEqual(issueLigne(ligne({ dateDebut: "2027-01-10" })), { datee: true, debut: "2027-01-10", fin: "2027-02-10" });
    assert.equal(issueLigne(ligne()).datee, false, "sans début");
    assert.equal(issueLigne(ligne({ dateDebut: "2027-01-10", duree: { valeur: 5, unite: "JOUR" } })).datee, false, "jours sans fin");
    assert.deepEqual(issueLigne(ligne({ dateDebut: "2027-01-10", dateFin: "2027-01-31", duree: { valeur: 5, unite: "JOUR" } })), {
      datee: true,
      debut: "2027-01-10",
      fin: "2027-01-31",
    });
  });
});

describe("Refus", () => {
  it("type et prestataires obligatoires, dates cohérentes", () => {
    assert.equal(refusLigneCampagne(ligne()), null);
    assert.match(refusLigneCampagne(ligne({ typeCampagne: null }))!, /type/);
    assert.match(refusLigneCampagne(ligne({ nbPrestataires: null }))!, /prestataires/);
    assert.match(refusLigneCampagne(ligne({ dateFin: "2027-01-10" }))!, /début/);
    assert.match(refusLigneCampagne(ligne({ dateDebut: "2027-01-10", dateFin: "2027-01-05" }))!, /après/);
    assert.match(refusLigneCampagne(ligne({ dateDebut: "2027-02-30" }))!, /invalide/);
  });

  it("même service et même durée deux fois : refusé", () => {
    assert.match(refusLignesCampagne([ligne(), ligne({ quantite: 3, nbPrestataires: 3 })])!, /même service/);
    assert.equal(refusLignesCampagne([ligne(), ligne({ duree: { valeur: 2, unite: "SEMAINE" } })]), null);
  });

  it("le serveur lit les lignes (nombres en texte acceptés, dates coupées au jour)", () => {
    const r = lignesCampagneSchema.safeParse([{ serviceId: "tri", quantite: "4", nbPrestataires: 2, typeCampagne: "MASSE", dateDebut: "2027-01-10T00:00" }]);
    assert.ok(r.success);
    assert.equal(r.data[0].quantite, 4);
    assert.equal(r.data[0].dateDebut, "2027-01-10");
    assert.equal(r.data[0].duree, null);
    assert.equal(lignesCampagneSchema.safeParse([{ serviceId: "tri", typeCampagne: "AUTRE" }]).success, false);
  });
});

describe("Envoi à CampTrack", () => {
  const fiche = {
    id: "f1",
    invoiceId: "pf",
    cle: "pf:tri:1-MOIS",
    serviceId: "tri",
    nomCampagne: "Campagne X (Tricycle publicitaire)",
    quantite: 10,
    nbPrestataires: 10,
    typeCampagne: "MASSE" as const,
    dureeValeur: 1,
    dureeUnite: "MOIS" as const,
    dateDebut: new Date(debutIso("2027-01-10")),
    dateFin: null,
    etat: "A_ENVOYER" as const,
    resultat: null,
    campagneId: null,
    campagneNumero: null,
    erreur: null,
    tentatives: 0,
    dernierEssaiLe: null,
    envoyeLe: null,
    creeParNom: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    invoice: { id: "pf", numero: "PRO-1", client: { id: "cl", nom: "SOBEBRA", email: null, telephone: "+229", adresse: null } },
  };

  it("données envoyées conformes au contrat de CampTrack", () => {
    const p = payloadEnvoi(fiche)!;
    assert.equal(p.cle, "pf:tri:1-MOIS");
    assert.deepEqual(p.proforma, { id: "pf", numero: "PRO-1" });
    assert.equal(p.client.nom, "SOBEBRA");
    assert.equal(p.id_service, "tri");
    assert.equal(p.type_campagne, "MASSE");
    assert.deepEqual(p.duree, { valeur: 1, unite: "MOIS" });
    assert.equal(p.date_debut, "2027-01-10T07:00:00.000Z");
    assert.equal(p.date_fin, null);
  });

  it("message après envoi", () => {
    assert.equal(messageBilan({ envoyees: 2, enAttente: 0, refusees: 0, erreurs: [] }), "2 campagnes envoyées à CampTrack.");
    assert.match(messageBilan({ envoyees: 1, enAttente: 1, refusees: 0, erreurs: ["CampTrack est injoignable."] }), /en attente.*injoignable/);
    assert.equal(messageBilan({ envoyees: 0, enAttente: 0, refusees: 0, erreurs: [] }), "");
  });

  it("validation, planificateur et fiche branchés", () => {
    const route = lire("app/api/factures/[id]/route.ts");
    assert.match(route, /campagnesCamptrack: lignesCampagneSchema\.optional\(\)/);
    assert.match(route, /enregistrerFichesEnvoi\(tx, id/);
    assert.match(route, /envoyerFiches\(fichesAEnvoyer\)/);
    assert.match(route, /"campagnesCamptrack"\] as const/, "même droit que le nom de campagne");
    assert.match(lire("lib/taches/planificateur.ts"), /reprendreEnvoisEnAttente\(\)/);
    const acces = lire("app/api/factures/[id]/camptrack/acces.ts");
    assert.match(acces, /proforma\.valider/);
    assert.match(acces, /refusHorsPortee/);
  });
});

describe("campagnes proposées à CampTrack (création à la main)", () => {
  it("une par service et par durée, avec clé, nom composé et prestataires", () => {
    const props = propositionsCamptrack({
      invoiceId: "inv1",
      nomCampagne: "Lancement",
      lignes: [
        { productId: "tuk1m", quantite: 6, duree: 1, uniteDuree: "mois" },
        { productId: "tuk2s", quantite: 3, duree: 2, uniteDuree: "semaine" },
        { productId: "flyers", quantite: 1000, duree: 5, uniteDuree: "jour" },
      ],
      serviceDuProduit: { tuk1m: "tri", tuk2s: "tri", flyers: "fly" },
      services,
      servicesProforma: [],
      fiches: [],
    });
    assert.equal(props.length, 3);
    const unMois = props.find((p) => p.duree?.unite === "MOIS")!;
    assert.equal(unMois.cle, cleEnvoi("inv1", "tri", { valeur: 1, unite: "MOIS" }));
    assert.equal(unMois.service.nom, "Tricycle publicitaire");
    assert.match(unMois.nomCampagne, /^Lancement \(Tricycle publicitaire\) — /);
    assert.equal(unMois.nbPrestataires, 6);
    const flyers = props.find((p) => p.service.id === "fly")!;
    assert.equal(flyers.nomCampagne, "Lancement (Distribution de flyers)");
    assert.equal(flyers.quantite, 1000);
    assert.equal(flyers.nbPrestataires, null);
    assert.equal(flyers.dateDebut, null);
  });

  it("la liste des proformas pour CampTrack contient les campagnes proposées", () => {
    assert.match(lire("app/api/integration/proformas/route.ts"), /campagnesProposees: propositionsCamptrack\(/);
  });
});
