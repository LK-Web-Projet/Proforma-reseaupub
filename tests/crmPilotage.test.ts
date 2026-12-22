/**
 * Suivi commercial, étape 2 (pilotage) : périodes au Bénin, entonnoir, prévision pondérée, objectifs
 * (lib/crmRapports.ts) ; import Excel (lib/crmImport.ts) ; nouveaux droits avant la grille (lib/permissions.ts).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  avancement,
  douzeMoisJusqua,
  entonnoir,
  lireProbabilites,
  moisDeLaPeriode,
  periodeLibre,
  periodePredefinie,
  previsionPonderee,
  PROBABILITES_DEFAUT,
} from "@/lib/crmRapports";
import { CHAMPS_IMPORT, detecterColonnes, ENTETES_MODELE, lireLigne, lireMontant, lireOrigine, lireTypeClient, type ChampImport } from "@/lib/crmImport";
import { permissionsAvantGrille, ROLE_FLAGS, type RoleFlag } from "@/lib/permissions";

describe("Rapports — périodes au Bénin", () => {
  const maintenant = new Date("2027-02-14T10:00:00Z");

  it("ce mois-ci, le mois dernier, le trimestre, l'année : minuit au Bénin (23 h UTC la veille)", () => {
    const mois = periodePredefinie("mois", maintenant);
    assert.equal(mois.debut.toISOString(), "2027-01-31T23:00:00.000Z");
    assert.equal(mois.fin.toISOString(), "2027-02-28T23:00:00.000Z");
    const precedent = periodePredefinie("moisPrecedent", maintenant);
    assert.equal(precedent.debut.toISOString(), "2026-12-31T23:00:00.000Z");
    const trimestre = periodePredefinie("trimestre", maintenant);
    assert.equal(trimestre.debut.toISOString(), "2026-12-31T23:00:00.000Z");
    assert.equal(trimestre.fin.toISOString(), "2027-03-31T23:00:00.000Z");
    assert.equal(periodePredefinie("annee", maintenant).fin.toISOString(), "2027-12-31T23:00:00.000Z");
  });

  it("le 1er du mois à 0 h 30 au Bénin est déjà dans le nouveau mois", () => {
    const p = periodePredefinie("mois", new Date("2027-02-28T23:30:00Z")); // 1er mars 0 h 30 au Bénin
    assert.equal(p.debut.toISOString(), "2027-02-28T23:00:00.000Z");
  });

  it("dates au choix : jours inclus, refus si à l'envers ou plus de trois ans", () => {
    const p = periodeLibre("2027-01-10", "2027-01-10");
    assert.ok(p);
    assert.equal(p.fin.getTime() - p.debut.getTime(), 86_400_000);
    assert.equal(periodeLibre("2027-02-01", "2027-01-01"), null);
    assert.equal(periodeLibre("2020-01-01", "2027-01-01"), null);
    assert.equal(periodeLibre("01/02/2027", "2027-03-01"), null);
  });

  it("mois couverts (pour additionner les objectifs) et douze derniers mois", () => {
    const p = periodeLibre("2026-11-20", "2027-01-05")!;
    assert.deepEqual(moisDeLaPeriode(p), [
      { annee: 2026, mois: 11 },
      { annee: 2026, mois: 12 },
      { annee: 2027, mois: 1 },
    ]);
    const douze = douzeMoisJusqua(periodePredefinie("mois", maintenant));
    assert.equal(douze.length, 12);
    assert.equal(douze[0], "2026-03");
    assert.equal(douze[11], "2027-02");
  });
});

describe("Rapports — entonnoir et prévision", () => {
  it("l'entonnoir compte jusqu'où chaque nouveau contact est allé (un perdu compte pour les étapes passées)", () => {
    const m = entonnoir([
      { statut: "PROSPECT", etapes: ["PROSPECT"] },
      { statut: "DISCUSSION", etapes: ["PROSPECT", "DISCUSSION"] },
      { statut: "PERDU", etapes: ["PROSPECT", "DISCUSSION", "DEVIS", "PERDU"] },
      { statut: "CLIENT", etapes: ["PROSPECT", "DEVIS", "CLIENT"] },
    ]);
    assert.deepEqual(
      m.map((x) => [x.etape, x.nb]),
      [
        ["PROSPECT", 4],
        ["DISCUSSION", 3],
        ["DEVIS", 2],
        ["CLIENT", 1],
        ["FIDELE", 0],
      ]
    );
    assert.equal(m[0].tauxEtape, null);
    assert.equal(m[2].tauxEtape, 67);
    assert.equal(m[3].tauxGlobal, 25);
  });

  it("prévision : devis en attente × probabilité « devis », sinon potentiel × probabilité de l'étape", () => {
    const p = previsionPonderee(
      [
        { statut: "PROSPECT", potentiel: 1_000_000, devisEnCours: 0 },
        { statut: "DISCUSSION", potentiel: 2_000_000, devisEnCours: 0 },
        { statut: "DEVIS", potentiel: 9_000_000, devisEnCours: 400_000 },
        { statut: "CLIENT", potentiel: 5_000_000, devisEnCours: 0 }, // client : pas de potentiel compté
      ],
      PROBABILITES_DEFAUT
    );
    assert.deepEqual(p, { devis: 200_000, potentiels: 600_000, montant: 800_000 });
  });

  it("probabilités lues en base : valeurs par défaut si absentes ou incohérentes", () => {
    assert.deepEqual(lireProbabilites(null), PROBABILITES_DEFAUT);
    assert.deepEqual(lireProbabilites({ PROSPECT: 5, DISCUSSION: 30, DEVIS: 70 }), { PROSPECT: 5, DISCUSSION: 30, DEVIS: 70 });
    assert.deepEqual(lireProbabilites({ PROSPECT: "x" }), PROBABILITES_DEFAUT);
  });

  it("avancement vers un objectif", () => {
    assert.equal(avancement(750_000, 1_000_000), 75);
    assert.equal(avancement(3, 0), null);
    assert.equal(avancement(3, null), null);
  });
});

describe("Import Excel", () => {
  it("le modèle téléchargé est relu colonne pour colonne", () => {
    const colonnes = detecterColonnes(ENTETES_MODELE);
    assert.deepEqual(colonnes, Object.keys(CHAMPS_IMPORT) as ChampImport[]);
  });

  it("titres approchants reconnus (accents, majuscules, variantes)", () => {
    assert.deepEqual(detecterColonnes(["Raison sociale", "Tél", "Courriel", "Source", "Interlocuteur", "Colonne inutile", "Téléphone portable"]), [
      "nom",
      "telephone",
      "email",
      "origine",
      "contactNom",
      null,
      null, // le champ Téléphone est déjà pris par « Tél »
    ]);
  });

  it("type, origine et montant lus en clair", () => {
    assert.equal(lireTypeClient("SARL"), "ENTREPRISE");
    assert.equal(lireTypeClient("ONG"), "INSTITUTION");
    assert.equal(lireTypeClient("Personne physique"), "PARTICULIER");
    assert.equal(lireTypeClient("???"), null);
    assert.equal(lireOrigine("Salon / événement"), "EVENEMENT");
    assert.equal(lireOrigine("Facebook"), "RESEAUX_SOCIAUX");
    assert.equal(lireOrigine("bouche à oreille"), "RECOMMANDATION");
    assert.equal(lireOrigine("Pigeon voyageur"), "AUTRE");
    assert.equal(lireMontant("1 500 000 FCFA"), 1_500_000);
    assert.equal(lireMontant("1.500.000 F"), 1_500_000);
    assert.equal(lireMontant("2,5 M"), 2_500_000);
    assert.equal(lireMontant(750000), 750_000);
    assert.equal(lireMontant("beaucoup"), null);
  });

  it("une ligne devient une fiche contrôlée ; type absent = Entreprise (avec avertissement si inconnu)", () => {
    const colonnes = detecterColonnes(ENTETES_MODELE);
    const exemple = [
      "Société Exemple SARL", "Entreprise", "+229 01 00 00 00 00", "contact@exemple.bj", "Haie Vive", "Cotonou", "Agroalimentaire", "",
      "Salon", "Affichage 4x3", "5000000", "Jean Dossou", "Directeur marketing", "+229 01 11 11 11 11", "j.dossou@exemple.bj", "Ama K.", "Salon 2027, VIP", "",
    ];
    const l = lireLigne(exemple, colonnes, 2);
    assert.deepEqual(l.erreurs, []);
    assert.equal(l.fiche?.nom, "Société Exemple SARL");
    assert.equal(l.fiche?.type, "ENTREPRISE");
    assert.equal(l.fiche?.origine, "EVENEMENT");
    assert.equal(l.fiche?.potentiel, 5_000_000);
    assert.equal(l.fiche?.contacts.length, 1);
    assert.equal(l.fiche?.contacts[0].principal, true);
    assert.equal(l.commercial, "Ama K.");
    assert.deepEqual(l.etiquettes, ["Salon 2027", "VIP"]);

    const particulier = lireLigne(["Awa Kpadé", "Particulier"], ["nom", "type"], 3);
    assert.equal(particulier.fiche?.type, "PARTICULIER");
    const inconnu = lireLigne(["Bidule", "Martien"], ["nom", "type"], 4);
    assert.equal(inconnu.fiche?.type, "ENTREPRISE");
    assert.equal(inconnu.avertissements.length, 1);
    const sansNom = lireLigne(["", "Entreprise"], ["nom", "type"], 5);
    assert.equal(sansNom.fiche, null);
    assert.deepEqual(sansNom.erreurs, ["Nom manquant."]);
  });
});

describe("Droits du pilotage avant la grille", () => {
  const flags = (actifs: RoleFlag[]) => Object.fromEntries(ROLE_FLAGS.map((f) => [f, actifs.includes(f)])) as Record<RoleFlag, boolean>;
  const PILOTAGE = ["client.rapportsEquipe", "client.objectifs", "client.importer", "client.etiquettes"];

  it("rapports d'équipe, objectifs, import, étiquettes : seulement l'administrateur qui a la page Clients", () => {
    const admin = permissionsAvantGrille(["client"], flags(["canManageUsers"]));
    for (const k of PILOTAGE) assert.ok(admin.includes(k), k);
    const commercial = permissionsAvantGrille(["client"], flags([]));
    for (const k of PILOTAGE) assert.ok(!commercial.includes(k), k);
    assert.ok(commercial.includes("client.activites"));
    const sansPage = permissionsAvantGrille([], flags(["canManageUsers"]));
    for (const k of PILOTAGE) assert.ok(!sansPage.includes(k), k);
  });
});
