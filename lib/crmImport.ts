import { ficheClientVide, messageErreurFiche, schemaFicheClient, type FicheClient, type TypeClient } from "@/lib/ficheClient";
import { LIBELLES_ORIGINE, ORIGINES_CLIENT, type OrigineClient } from "@/lib/crmEtapes";

/**
 * Import de prospects depuis un tableau (Excel ou CSV) — CRM, étape 2. Les colonnes sont reconnues par
 * leur titre (« Nom », « Raison sociale », « Téléphone », « Contact »…, sans tenir compte des accents ni
 * des majuscules). Chaque ligne devient une fiche, contrôlée avec les mêmes règles que la saisie à la main.
 * Fichier utilisable côté écran (modèle) et côté serveur.
 */

export const CHAMPS_IMPORT = {
  nom: { libelle: "Nom (entreprise ou personne)", synonymes: ["nom", "raison sociale", "entreprise", "societe", "client", "prospect", "denomination", "nom du client"] },
  type: { libelle: "Type", synonymes: ["type", "type de client", "categorie", "forme"] },
  telephone: { libelle: "Téléphone", synonymes: ["telephone", "tel", "phone", "portable", "mobile", "numero", "contact telephonique"] },
  email: { libelle: "E-mail", synonymes: ["email", "e mail", "mail", "courriel", "adresse email", "adresse mail"] },
  adresse: { libelle: "Adresse", synonymes: ["adresse", "adresse postale", "quartier"] },
  ville: { libelle: "Ville", synonymes: ["ville", "commune", "localite"] },
  secteur: { libelle: "Secteur", synonymes: ["secteur", "secteur d activite", "activite", "domaine", "profession"] },
  ifu: { libelle: "IFU", synonymes: ["ifu", "numero ifu", "identifiant fiscal"] },
  origine: { libelle: "Origine", synonymes: ["origine", "source", "provenance", "canal"] },
  besoin: { libelle: "Besoin", synonymes: ["besoin", "demande", "projet", "interet"] },
  potentiel: { libelle: "Potentiel (FCFA / an)", synonymes: ["potentiel", "budget", "montant", "potentiel estime", "ca potentiel"] },
  contactNom: { libelle: "Personne à contacter", synonymes: ["contact", "personne a contacter", "interlocuteur", "nom du contact", "nom contact"] },
  contactFonction: { libelle: "Fonction du contact", synonymes: ["fonction", "poste", "titre", "fonction du contact"] },
  contactTelephone: { libelle: "Téléphone du contact", synonymes: ["telephone contact", "tel contact", "telephone du contact", "portable contact"] },
  contactEmail: { libelle: "E-mail du contact", synonymes: ["email contact", "mail contact", "email du contact", "e mail du contact", "e mail contact"] },
  commercial: { libelle: "Commercial (e-mail ou nom)", synonymes: ["commercial", "commercial attitre", "suivi par", "charge de compte"] },
  etiquettes: { libelle: "Étiquettes (séparées par des virgules)", synonymes: ["etiquettes", "etiquette", "tags", "tag", "groupe"] },
  remarques: { libelle: "Remarques", synonymes: ["remarques", "remarque", "notes", "note", "commentaire", "commentaires", "observations"] },
} as const;

export type ChampImport = keyof typeof CHAMPS_IMPORT;
export const MAX_LIGNES_IMPORT = 1000;

/** Minuscules, sans accents ni ponctuation, espaces simples. */
export const normaliserEntete = (t: unknown) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Colonne → champ, d'après les titres. Le titre exact d'un synonyme l'emporte ; une colonne n'est prise
 * qu'une fois, et un champ aussi (la première colonne qui lui correspond).
 */
export function detecterColonnes(entetes: unknown[]): (ChampImport | null)[] {
  const pris = new Set<ChampImport>();
  const titres = entetes.map(normaliserEntete);
  const r: (ChampImport | null)[] = titres.map(() => null);
  const champs = Object.keys(CHAMPS_IMPORT) as ChampImport[];
  // 1er passage : titres exacts ; 2e : titre qui commence par un synonyme (« Téléphone portable »).
  for (const exact of [true, false]) {
    titres.forEach((t, i) => {
      if (!t || r[i]) return;
      const champ = champs.find((c) => !pris.has(c) && (CHAMPS_IMPORT[c].synonymes as readonly string[]).some((s) => (exact ? t === s : t.startsWith(`${s} `))));
      if (champ) {
        r[i] = champ;
        pris.add(champ);
      }
    });
  }
  return r;
}

const texte = (v: unknown) => {
  const t = String(v ?? "").trim();
  return t ? t : null;
};

/** « Entreprise », « SARL », « ONG », « Particulier »… → type ; null si vide ou inconnu. */
export function lireTypeClient(v: unknown): TypeClient | null {
  const t = normaliserEntete(v);
  if (!t) return null;
  if (/(particulier|personne|individu|physique)/.test(t)) return "PARTICULIER";
  if (/(institution|ong|ministere|administration|association|mairie|ambassade|organisation|etat|public|projet)/.test(t)) return "INSTITUTION";
  if (/(entreprise|societe|sarl|sas|sa\b|ets|etablissement|pme|startup|groupe|morale|commerce)/.test(t)) return "ENTREPRISE";
  return null;
}

/** Origine reconnue par son libellé ou son code (« Recommandation », « réseaux sociaux », « Facebook »…). */
export function lireOrigine(v: unknown): OrigineClient | null {
  const t = normaliserEntete(v);
  if (!t) return null;
  for (const o of ORIGINES_CLIENT) {
    if (t === normaliserEntete(o) || t === normaliserEntete(LIBELLES_ORIGINE[o])) return o;
  }
  if (/(facebook|instagram|linkedin|tiktok|whatsapp|reseau)/.test(t)) return "RESEAUX_SOCIAUX";
  if (/(salon|foire|evenement)/.test(t)) return "EVENEMENT";
  if (/(site|google|internet|web)/.test(t)) return "SITE_WEB";
  if (/(recommand|bouche|parrain)/.test(t)) return "RECOMMANDATION";
  if (/(appel|entrant)/.test(t)) return "APPEL_ENTRANT";
  if (/(prospection|terrain|porte)/.test(t)) return "PROSPECTION";
  return "AUTRE";
}

/** Montant écrit « 1 500 000 », « 1.500.000 F », « 2,5 M » → nombre ; null si illisible. */
export function lireMontant(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  let t = String(v ?? "").toLowerCase().replace(/fcfa|xof|cfa|f\b/g, "").trim();
  if (!t) return null;
  let mult = 1;
  if (/m(illions?)?$/.test(t)) {
    mult = 1_000_000;
    t = t.replace(/m(illions?)?$/, "");
  } else if (/k$/.test(t)) {
    mult = 1000;
    t = t.replace(/k$/, "");
  }
  t = t.replace(/\s/g, "");
  // « 1.500.000 » (points de milliers) ; « 2,5 » (virgule décimale).
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  t = t.replace(",", ".");
  const n = Number(t) * mult;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export interface LigneImport {
  /** Numéro de la ligne dans le fichier (titres = ligne 1). */
  numero: number;
  fiche: FicheClient | null;
  commercial: string | null;
  etiquettes: string[];
  erreurs: string[];
  avertissements: string[];
}

/** Une ligne du tableau → fiche contrôlée (ou erreurs). Le type manquant est supposé « Entreprise ». */
export function lireLigne(valeurs: unknown[], colonnes: (ChampImport | null)[], numero: number): LigneImport {
  const v: Partial<Record<ChampImport, unknown>> = {};
  colonnes.forEach((c, i) => {
    if (c && texte(valeurs[i]) !== null) v[c] = valeurs[i];
  });
  const avertissements: string[] = [];
  let type = lireTypeClient(v.type);
  if (!type) {
    if (texte(v.type)) avertissements.push(`Type « ${texte(v.type)} » inconnu : Entreprise par défaut.`);
    type = "ENTREPRISE";
  }
  const origine = v.origine !== undefined ? lireOrigine(v.origine) : null;
  const potentiel = v.potentiel !== undefined ? lireMontant(v.potentiel) : null;
  if (v.potentiel !== undefined && potentiel === null) avertissements.push(`Potentiel « ${texte(v.potentiel)} » illisible : ignoré.`);
  const contactNom = texte(v.contactNom);
  const brut = {
    ...ficheClientVide(),
    nom: texte(v.nom) ?? "",
    type,
    telephone: texte(v.telephone),
    email: texte(v.email),
    adresse: texte(v.adresse),
    ville: texte(v.ville),
    secteur: texte(v.secteur),
    ifu: texte(v.ifu)?.replace(/\s/g, "") ?? null,
    origine,
    besoin: texte(v.besoin),
    potentiel,
    remarques: texte(v.remarques),
    contacts: contactNom
      ? [{ nom: contactNom, fonction: texte(v.contactFonction), telephone: texte(v.contactTelephone), email: texte(v.contactEmail), principal: true }]
      : [],
  };
  const lu = schemaFicheClient.safeParse(brut);
  const etiquettes = (texte(v.etiquettes) ?? "")
    .split(/[,;|]/)
    .map((e) => e.trim())
    .filter((e) => e.length >= 2)
    .slice(0, 10);
  return {
    numero,
    fiche: lu.success ? (lu.data as FicheClient) : null,
    commercial: texte(v.commercial),
    etiquettes,
    erreurs: lu.success ? [] : [brut.nom ? messageErreurFiche(lu.error) : "Nom manquant."],
    avertissements,
  };
}

/** Titres du modèle à télécharger (une colonne par champ). */
export const ENTETES_MODELE = (Object.keys(CHAMPS_IMPORT) as ChampImport[]).map((c) => CHAMPS_IMPORT[c].libelle);
