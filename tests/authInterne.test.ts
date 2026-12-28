/**
 * Connexion interne (docs/plan-auth-interne.md), étape 1 : mots de passe (bcrypt, comme Clerk), jeton
 * de session, limite des essais ratés, lecture de l'export Clerk.
 */
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { chiffrerMotDePasse, estHashBcrypt, motDePasseProvisoire, refusMotDePasse, verifierMotDePasse } from "@/lib/auth/motDePasse";
import { aRenouveler, dureeSessionSecondes, lireJeton, signerJeton, RENOUVELER_APRES_SECONDES } from "@/lib/auth/jeton";
import { attenteAvantEssai, noterEchec, noterReussite, viderEssais, ESSAIS_MAX } from "@/lib/auth/essaisConnexion";
import { lireCsv, lireExportClerk } from "@/lib/auth/importClerk";
import { libelleAppareil } from "@/lib/auth/appareil";

process.env.AUTH_SECRET = "secret-de-test-assez-long-pour-hs256-0123456789";

describe("Mots de passe", () => {
  it("chiffrés puis vérifiés ; faux mot de passe ou compte sans mot de passe refusés", async () => {
    const hash = await chiffrerMotDePasse("Bonjour2027!");
    assert.ok(estHashBcrypt(hash));
    assert.equal(await verifierMotDePasse("Bonjour2027!", hash), true);
    assert.equal(await verifierMotDePasse("bonjour2027!", hash), false);
    assert.equal(await verifierMotDePasse("Bonjour2027!", null), false);
    assert.equal(await verifierMotDePasse("Bonjour2027!", "pas-un-hash"), false);
  });

  it("les mots de passe chiffrés de Clerk ($2a$, $2y$) sont reconnus", async () => {
    const a = bcrypt.hashSync("motdepasse-clerk", 4); // $2b$ ; Clerk exporte en $2a$
    const a2a = a.replace(/^\$2b\$/, () => "$2a$");
    const a2y = a.replace(/^\$2b\$/, () => "$2y$");
    assert.equal(await verifierMotDePasse("motdepasse-clerk", a2a), true);
    assert.equal(await verifierMotDePasse("motdepasse-clerk", a2y), true);
  });

  it("règles d'un nouveau mot de passe", () => {
    assert.match(refusMotDePasse("court") ?? "", /au moins 8/);
    assert.match(refusMotDePasse("é".repeat(40)) ?? "", /trop long/);
    assert.equal(refusMotDePasse("assez-long-2027"), null);
  });
});

describe("Jeton de session", () => {
  const contenu = { sid: "s1", uid: "user_abc", pages: ["facture", "client"] };

  it("signé puis relu ; modifié ou expiré : refusé", async () => {
    const t0 = Date.UTC(2027, 0, 10);
    const jeton = await signerJeton(contenu, 60, t0);
    const lu = await lireJeton(jeton, t0 + 1000);
    assert.equal(lu?.uid, "user_abc");
    assert.deepEqual(lu?.pages, ["facture", "client"]);
    assert.equal(lu?.changerMdp, false);
    assert.equal(await lireJeton(jeton, t0 + 61_000), null);
    const [h, , s] = jeton.split(".");
    const autre = Buffer.from(JSON.stringify({ ...contenu, uid: "admin", iat: t0 / 1000, exp: t0 / 1000 + 60 })).toString("base64url");
    assert.equal(await lireJeton(`${h}.${autre}.${s}`, t0 + 1000), null);
    assert.equal(await lireJeton(null), null);
  });

  it("réémis après quelques minutes ; 7 jours, ou 1 an sans expiration", async () => {
    const t0 = Date.UTC(2027, 0, 10);
    const lu = (await lireJeton(await signerJeton({ ...contenu, changerMdp: true }, 3600, t0), t0))!;
    assert.equal(lu.changerMdp, true);
    assert.equal(aRenouveler(lu, t0 + 1000), false);
    assert.equal(aRenouveler(lu, t0 + RENOUVELER_APRES_SECONDES * 1000), true);
    assert.equal(dureeSessionSecondes(false), 7 * 86400);
    assert.equal(dureeSessionSecondes(true), 365 * 86400);
  });
});

describe("Essais de connexion ratés", () => {
  beforeEach(() => viderEssais());

  it("bloqué 15 minutes au 5e échec, débloqué ensuite ; réussite : compteur à zéro", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < ESSAIS_MAX - 1; i++) noterEchec("A@x.bj", "1.2.3.4", t0);
    assert.equal(attenteAvantEssai("a@x.bj", "1.2.3.4", t0), 0);
    noterEchec("a@x.bj", "1.2.3.4", t0);
    assert.equal(attenteAvantEssai("a@x.bj", null, t0), 15 * 60);
    assert.equal(attenteAvantEssai("autre@x.bj", "1.2.3.4", t0), 0); // l'IP a plus de marge
    assert.equal(attenteAvantEssai("a@x.bj", null, t0 + 15 * 60 * 1000), 0);
    noterReussite("a@x.bj");
    noterEchec("a@x.bj", null, t0 + 16 * 60 * 1000);
    assert.equal(attenteAvantEssai("a@x.bj", null, t0 + 16 * 60 * 1000), 0);
  });
});

describe("Export des utilisateurs de Clerk", () => {
  const hash = bcrypt.hashSync("x", 4).replace(/^\$2b\$/, () => "$2a$");

  it("CSV : guillemets, virgules et retours à la ligne dans un champ", () => {
    assert.deepEqual(lireCsv('a,b\r\n"x, ""y""",2\n"multi\nligne",3\n'), [["a", "b"], ['x, "y"', "2"], ["multi\nligne", "3"]]);
  });

  it("mots de passe repris (bcrypt) ; absents ou autre format : signalés", () => {
    const csv = [
      "id,first_name,primary_email_address,password_digest,password_hasher",
      `user_1,Awa,Awa@Reseaupub.com,${hash},bcrypt`,
      "user_2,Koffi,koffi@reseaupub.com,,",
      "user_3,Ida,ida@reseaupub.com,abc,argon2",
    ].join("\n");
    const lignes = lireExportClerk(csv);
    assert.deepEqual(lignes[0], { id: "user_1", email: "awa@reseaupub.com", hash, probleme: null });
    assert.equal(lignes[1].hash, null);
    assert.match(lignes[1].probleme ?? "", /pas de mot de passe/);
    assert.match(lignes[2].probleme ?? "", /argon2/);
  });

  it("autre fichier : refusé clairement", () => {
    assert.throws(() => lireExportClerk("nom,prenom\nA,B"), /export des utilisateurs de Clerk/);
  });
});

describe("Bascule : plus de Clerk, routes et écrans branchés", () => {
  const lire = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

  it("mot de passe provisoire : 12 caractères, sans caractères faciles à confondre", () => {
    const vus = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const mdp = motDePasseProvisoire();
      assert.match(mdp, /^[a-km-np-zA-HJ-NP-Z2-9]{12}$/);
      vus.add(mdp);
    }
    assert.equal(vus.size, 50);
  });

  it("plus aucun import de Clerk dans le code", () => {
    const dossiers = ["app", "lib", "components", "scripts", "e2e", "e2e-captures"];
    const fichiers = dossiers.flatMap((d) =>
      (readdirSync(path.join(process.cwd(), d), { recursive: true }) as string[])
        .filter((f) => /\.(ts|tsx)$/.test(f))
        .map((f) => path.join(d, f))
    );
    const avecClerk = [...fichiers, "middleware.ts", "instrumentation.ts"].filter((f) => /from ["']@clerk\//.test(lire(f)));
    assert.deepEqual(avecClerk, []);
  });

  it("middleware : session interne, pages ouvertes limitées, mot de passe provisoire imposé", () => {
    const m = lire("middleware.ts");
    assert.match(m, /lireJeton\(req\.cookies\.get\(COOKIE_SESSION\)/);
    assert.match(m, /\/changer-mot-de-passe/);
    assert.match(m, /runtime: "nodejs"/);
  });

  it("le mot de passe chiffré ne sort jamais par l'API des comptes", () => {
    assert.match(lire("app/api/users/route.ts"), /aUnMotDePasse: !!motDePasseHash/);
    assert.match(lire("app/api/users/route.ts"), /omit: \{ motDePasseHash: true \}/);
    assert.match(lire("app/api/users/[id]/route.ts"), /omit: \{ motDePasseHash: true \}/);
  });

  it("compte désactivé ou mot de passe remis : sessions coupées", () => {
    assert.match(lire("app/api/users/[id]/route.ts"), /fermerSessionsDuCompte\(id\)/);
    assert.match(lire("app/api/auth/mot-de-passe/route.ts"), /fermerSessionsDuCompte\(user\.id\)/);
  });
});

describe("Profil et gestion des comptes", () => {
  const lire = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

  it("nom lisible des appareils connectés", () => {
    assert.equal(libelleAppareil("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"), "Chrome sur Windows");
    assert.equal(libelleAppareil("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"), "Safari sur iPhone");
    assert.equal(libelleAppareil("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"), "Edge sur Windows");
    assert.equal(libelleAppareil("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"), "Chrome sur Android");
    assert.equal(libelleAppareil("python-requests/2.32"), "Autre appareil (programme, agent)");
    assert.equal(libelleAppareil(null), "Appareil inconnu");
  });

  it("la connexion précédente est gardée à chaque connexion (pas au changement de mot de passe)", () => {
    assert.match(lire("lib/auth/session.ts"), /"connexionPrecedente" = "derniereConnexion"/);
    assert.match(lire("app/api/auth/mot-de-passe/route.ts"), /nouvelleConnexion: false/);
  });

  it("profil : l'utilisateur change seulement son nom ; ses sessions seulement", () => {
    const profil = lire("app/api/me/profil/route.ts");
    assert.match(profil, /where: \{ id: droits\.userId \}, data: \{ nom: lu\.data\.nom \}/);
    assert.doesNotMatch(profil, /email:\s*lu\.data/);
    assert.match(lire("app/api/me/sessions/route.ts"), /where: \{ id: lu\.data\.id, userId: droits\.userId \}/);
  });

  it("admin : nom, e-mail (unique), déconnexion ; ne peut pas se bloquer lui-même", () => {
    const route = lire("app/api/users/[id]/route.ts");
    assert.match(route, /Un autre compte utilise déjà cet e-mail/);
    assert.match(route, /Vous ne pouvez pas désactiver votre propre compte/);
    assert.match(route, /ne permet pas de gérer les comptes/);
    assert.match(route, /deconnecter \|\| password !== undefined/);
  });
});
