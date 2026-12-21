/**
 * Lecture d'une facture normalisée (e-MECeF, Bénin) à partir du texte de son PDF : le format est
 * fixe (plateforme des impôts), chaque information se trouve par son étiquette. Utilisable côté
 * écran et côté serveur (aucun accès au fichier ici : voir lib/factureNormaliseeServeur.ts).
 *
 * Particularités du texte lu dans ces PDF :
 *  - certains tirets deviennent un caractère invisible ou disparaissent (« EM01019631734 »,
 *    « RPPRO26/110383 ») : on reconstruit la référence (NIM + compteur) et le numéro de proforma ;
 *  - certains textes sortent lettre par lettre (« R E S E A U P U B », « T o t a l : 1 0 6 . 2 0 0 »).
 */

export interface LigneFactureNormalisee {
  designation: string;
  prixUnitaire: number;
  quantite: number;
  montant: number;
  groupe: string;
}

export interface TaxeFactureNormalisee {
  groupe: string;
  libelle: string;
  total: number;
  imposable: number | null;
  impot: number | null;
}

export interface PaiementFactureNormalisee {
  libelle: string;
  /** Code du moyen de paiement de l'application (ESPECES, MOBILE_MONEY…), si reconnu. */
  moyen: string | null;
  montant: number;
}

export interface LectureFactureNormalisee {
  /** « FV » facture de vente, « FA » facture d'avoir… (compteurs MECeF). */
  nature: string | null;
  reference: string | null;
  nim: string | null;
  compteurs: string | null;
  /** « AAAA-MM-JJ » */
  dateEmission: string | null;
  /** « JJ/MM/AAAA HH:MM:SS » (heure MECeF) */
  heureMecef: string | null;
  codeMecef: string | null;
  /** Adresse, téléphone et e-mail de l'émetteur : facultatifs (servent à préremplir une fiche prestataire). */
  emetteur: { nom: string | null; ifu: string | null; adresse?: string | null; contact?: string | null; email?: string | null };
  /** Adresse, téléphone et e-mail du client : facultatifs (servent à compléter sa fiche). */
  client: { nom: string | null; ifu: string | null; adresse?: string | null; contact?: string | null; email?: string | null };
  /** Numéro de proforma imprimé sur la facture (« RP-PRO-26/11-0383 »). */
  proforma: string | null;
  total: number | null;
  lignes: LigneFactureNormalisee[];
  taxes: TaxeFactureNormalisee[];
  paiements: PaiementFactureNormalisee[];
  /** AIB déjà payé en ligne (« ne doit plus faire l'objet de retenue »). */
  aibPaye: number | null;
}

/** Les informations principales, pour mesurer la lecture (taux de détection). */
export const CHAMPS_PRINCIPAUX = [
  ["reference", "Référence"],
  ["dateEmission", "Date d'émission"],
  ["heureMecef", "Heure MECeF"],
  ["codeMecef", "Code MECeF"],
  ["emetteurNom", "Nom de l'émetteur"],
  ["emetteurIfu", "IFU de l'émetteur"],
  ["clientNom", "Nom du client"],
  ["clientIfu", "IFU du client"],
  ["total", "Total"],
  ["lignes", "Lignes"],
  ["taxes", "Taxes"],
  ["paiements", "Mode de paiement"],
] as const;

export function champsTrouves(l: LectureFactureNormalisee): { trouves: string[]; manquants: string[]; taux: number } {
  const present: Record<(typeof CHAMPS_PRINCIPAUX)[number][0], boolean> = {
    reference: !!l.reference,
    dateEmission: !!l.dateEmission,
    heureMecef: !!l.heureMecef,
    codeMecef: !!l.codeMecef,
    emetteurNom: !!l.emetteur.nom,
    emetteurIfu: !!l.emetteur.ifu,
    clientNom: !!l.client.nom,
    clientIfu: !!l.client.ifu,
    total: l.total !== null,
    lignes: l.lignes.length > 0,
    taxes: l.taxes.length > 0,
    paiements: l.paiements.length > 0,
  };
  const trouves = CHAMPS_PRINCIPAUX.filter(([k]) => present[k]).map(([, libelle]) => libelle);
  const manquants = CHAMPS_PRINCIPAUX.filter(([k]) => !present[k]).map(([, libelle]) => libelle);
  return { trouves, manquants, taux: Math.round((trouves.length / CHAMPS_PRINCIPAUX.length) * 100) };
}

/** Une facture normalisée lisible : au moins sa référence (ou son NIM) et son total. */
export const estFactureNormaliseeLue = (l: LectureFactureNormalisee) => !!(l.reference || l.nim) && l.total !== null;

/** « 106.200 » ou « 1 0 6 . 2 0 0 » → 106200 (FCFA : le point sépare les milliers). */
export function lireMontant(brut: string | null | undefined): number | null {
  if (!brut) return null;
  const s = brut.replace(/\s/g, "");
  if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(s)) return null;
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Retire les espaces d'un texte écrit lettre par lettre (« R E S E A U P U B » → « RESEAUPUB »). */
function recoller(s: string): string {
  const t = s.trim();
  return /^(\S\s)+\S$/.test(t) ? t.replace(/\s/g, "") : t.replace(/\s+/g, " ");
}

/** Majuscules sans accents ni ponctuation, pour comparer des noms. */
export function normaliserNom(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

/** Deux noms désignent-ils la même personne ou entreprise ? (égalité, inclusion, ou moitié des mots en commun) */
export function nomsCorrespondent(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normaliserNom(a);
  const y = normaliserNom(b);
  if (!x || !y) return false;
  if (x === y || x.replace(/ /g, "") === y.replace(/ /g, "")) return true;
  if (x.includes(y) || y.includes(x)) return true;
  const mx = new Set(x.split(" ").filter((m) => m.length > 2));
  const my = y.split(" ").filter((m) => m.length > 2);
  if (mx.size === 0 || my.length === 0) return false;
  const communs = my.filter((m) => mx.has(m)).length;
  return communs / Math.min(mx.size, my.length) >= 0.5;
}

/** Référence de facture comparable (sans tirets ni espaces). */
export const cleReference = (r: string | null | undefined) => (r ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

const MOYENS: [RegExp, string][] = [
  [/ESP[EÈ]CE/i, "ESPECES"],
  [/MOBILE|MOMO/i, "MOBILE_MONEY"],
  [/CH[EÈ]QUE/i, "CHEQUE"],
  [/VIREMENT/i, "VIREMENT"],
  [/CARTE/i, "CARTE"],
];
export const moyenDepuisLibelle = (libelle: string) => MOYENS.find(([re]) => re.test(libelle))?.[1] ?? null;

/** Référence trouvée dans le nom du fichier (« Facture_EM01019631-734_20261218102219.pdf »). */
export function referenceDepuisNomFichier(nom: string | null | undefined): string | null {
  const m = (nom ?? "").match(/([A-Z]{2}\d{8})[-_ ]?(\d{1,6})(?=[_.\s-]|$)/i);
  return m ? `${m[1].toUpperCase()}-${m[2]}` : null;
}

/** « RPPRO26/110383 » → « RP-PRO-26/11-0383 » ; autre forme : rendue telle quelle. */
function numeroProforma(brut: string): string {
  const s = brut.toUpperCase().replace(/[^A-Z0-9/]/g, "");
  const m = s.match(/^RPPRO(\d{2})\/(\d{2})(\d{3,5})$/);
  return m ? `RP-PRO-${m[1]}/${m[2]}-${m[3]}` : brut.trim();
}

const entre = (texte: string, debut: RegExp, fin: RegExp): string[] => {
  const lignes = texte.split("\n");
  const i = lignes.findIndex((l) => debut.test(l));
  if (i < 0) return [];
  const sortie: string[] = [];
  for (const l of lignes.slice(i + 1)) {
    if (fin.test(l)) break;
    sortie.push(l);
  }
  return sortie;
};

/** Bloc « Adresse … / Contact … / e-mail » (lignes du bloc) : adresse sur une ou plusieurs lignes, téléphone, e-mail. */
function lireCoordonnees(lignesBloc: string[]): { adresse: string | null; contact: string | null; email: string | null } {
  const lignes = lignesBloc.map((l) => l.trim());
  let adresse: string | null = null;
  let contact: string | null = null;
  let email: string | null = null;
  const iAdresse = lignes.findIndex((l) => /^Adresse\b/i.test(l));
  const iContact = lignes.findIndex((l) => /^Contact\b/i.test(l));
  if (iAdresse >= 0) {
    const fin = iContact > iAdresse ? iContact : lignes.length;
    const morceaux = [lignes[iAdresse].replace(/^Adresse\s*:?\s*/i, ""), ...lignes.slice(iAdresse + 1, fin)].filter(Boolean);
    // « Kindonou, Cotonou » puis « Cotonou » : une ville déjà écrite n'est pas répétée.
    adresse = morceaux.reduce((acc, m) => (acc.toLowerCase().includes(m.toLowerCase()) ? acc : acc ? `${acc}, ${m}` : m), "") || null;
  }
  if (iContact >= 0) {
    contact = lignes[iContact].match(/Contact\s*:?\s*(\+?\d[\d ]{6,})/i)?.[1].replace(/\s/g, "") ?? null;
    const reste = lignes.slice(iContact);
    const iMail = reste.findIndex((l) => l.includes("@"));
    if (iMail >= 0) {
      let mail = reste[iMail];
      // Une adresse coupée en fin de ligne (« …@GMAIL.CO » puis « M ») est recollée.
      for (let k = iMail + 1; k < reste.length && /^[A-Za-z.]{1,4}$/.test(reste[k]); k++) mail += reste[k];
      email = mail.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0].toLowerCase() ?? null;
    }
  }
  return { adresse, contact, email };
}

/** Lit le texte d'une facture normalisée. `nomFichier` aide à retrouver la référence exacte. */
export function lireTexteFactureNormalisee(texteBrut: string, nomFichier?: string | null): LectureFactureNormalisee {
  // Caractères invisibles (tiret conditionnel, espaces spéciaux) → retirés ou normalisés.
  const texte = texteBrut.replace(/­/g, "").replace(/[   ]/g, " ").replace(/\r/g, "");

  const nim = texte.match(/NIM\s*:\s*([A-Z]{2}\d{8})/i)?.[1]?.toUpperCase() ?? null;
  const compteursBruts = texte.match(/Compteurs\s*:\s*(\d+\s*\/\s*\d+)\s*([A-Z]{2})?/i);
  const compteurs = compteursBruts ? `${compteursBruts[1].replace(/\s/g, "")}${compteursBruts[2] ? ` ${compteursBruts[2].toUpperCase()}` : ""}` : null;
  const nature = compteursBruts?.[2]?.toUpperCase() ?? null;

  // Référence : « Facture # EM01019631-734 » (tiret parfois perdu) ; le nom du fichier la confirme.
  let reference: string | null = null;
  const refTexte = texte.match(/Facture\s*#\s*([A-Z0-9][A-Z0-9\- ]*[A-Z0-9])/i)?.[1]?.toUpperCase().replace(/\s/g, "") ?? null;
  const refFichier = referenceDepuisNomFichier(nomFichier);
  if (refTexte) {
    const compact = refTexte.replace(/-/g, "");
    if (refTexte.includes("-")) reference = refTexte;
    else if (nim && compact.startsWith(nim) && compact.length > nim.length) reference = `${nim}-${compact.slice(nim.length)}`;
    else reference = refTexte;
  }
  if (refFichier && (!reference || cleReference(refFichier) === cleReference(reference))) reference = refFichier;

  const date = texte.match(/Date\s*:\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  const dateEmission = date ? `${date[3]}-${date[2]}-${date[1]}` : null;
  const heure = texte.match(/MECeF\s*Heure\s*:\s*(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2}(?::\d{2})?)/i);
  const heureMecef = heure ? `${heure[1]} ${heure[2]}` : null;

  // Code MECeF : ligne qui suit « Code MECeF/DGI », groupes de 4 caractères.
  const apresCode = entre(texte, /Code\s*MECeF/i, /NIM|Compteurs|Heure/i).join("").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const codeMecef = apresCode.length >= 16 ? (apresCode.match(/.{1,4}/g) ?? []).join("-") : null;

  // Émetteur : entre « FACTURE DE VENTE » (ou d'avoir) et le premier « IFU ».
  const ifuEmetteur = texte.match(/I\s*F\s*U\s*:\s*((?:\d\s*){13})/);
  let emetteurNom: string | null = null;
  if (ifuEmetteur) {
    const avant = texte.slice(0, ifuEmetteur.index);
    const m = avant.match(/FACTURE\s+D[E']\s*(?:VENTE|AVOIR)\s*([\s\S]*)$/i);
    const brut = (m ? m[1] : avant.split("\n").slice(-1)[0] ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map(recoller).join(" ");
    emetteurNom = brut || null;
  }

  // Client : bloc « CLIENT / Nom … / IFU … ».
  const blocClient = texte.match(/\bCLIENT\s*\n\s*Nom\s+([\s\S]*?)\n\s*IFU\b[ \t]*:?[ \t]*(\d[\d ]*)?/i);
  const clientNom = blocClient ? blocClient[1].split("\n").map((l) => l.trim()).filter(Boolean).join(" ") || null : null;
  const clientIfu = blocClient?.[2]?.replace(/\s/g, "") || null;

  const proformaBrut = texte.match(/Pro\s*Forma\s*:?\s*([A-Z]{2}[\sA-Z0-9/\-]*\d)/i)?.[1] ?? null;
  const proforma = proformaBrut ? numeroProforma(proformaBrut) : null;

  // Total : la dernière ligne « Total : … » (pas l'en-tête « Groupe Total Imposable »).
  const totaux = [...texte.matchAll(/T\s*o\s*t\s*a\s*l\s*:\s*((?:\d[\s.]*)+(?:,\d+)?)/gi)];
  const total = totaux.length > 0 ? lireMontant(totaux[totaux.length - 1][1]) : null;

  const lignes: LigneFactureNormalisee[] = [];
  for (const l of entre(texte, /#\s*Nom\s+Prix/i, /R[ÉE]PARTITION|VENTILATION|Arr[êe]t[ée]/i)) {
    const m = l.trim().match(/^\d+\s+(.+?)\s+([\d.]+)\s+(\d+(?:,\d+)?)\s+([\d.]+)\s*\[([A-Z])\]$/);
    if (m) {
      lignes.push({ designation: m[1], prixUnitaire: lireMontant(m[2]) ?? 0, quantite: Number(m[3].replace(",", ".")), montant: lireMontant(m[4]) ?? 0, groupe: m[5] });
    }
  }

  const taxes: TaxeFactureNormalisee[] = [];
  for (const l of entre(texte, /Groupe\s+Total\s+Imposable/i, /T\s*o\s*t\s*a\s*l\s*:|^\s*$/i)) {
    const m = l.trim().match(/^([A-Z])\s+(.+?)\s+([\d.]+)(?:\s+([\d.]+)\s+([\d.]+))?$/);
    if (m) taxes.push({ groupe: m[1], libelle: m[2].trim(), total: lireMontant(m[3]) ?? 0, imposable: lireMontant(m[4]), impot: lireMontant(m[5]) });
  }

  const paiements: PaiementFactureNormalisee[] = [];
  for (const l of entre(texte, /Type\s+de\s+paiement/i, /Arr[êe]t[ée]|ELÉMENTS|ÉLÉMENTS|ELEMENTS/i)) {
    const m = l.trim().match(/^(.+?)\s+([\d.]+)$/);
    if (m) paiements.push({ libelle: m[1].trim(), moyen: moyenDepuisLibelle(m[1]), montant: lireMontant(m[2]) ?? 0 });
  }

  const aib = texte.match(/AIB\s+de\s+(?:franc\s+CFA\s*)?([\d.]+)/i);

  // Coordonnées : bloc « Adresse … / Contact … / e-mail », pour l'émetteur (entre « MECeF Heure » et
  // « VMCF ») et pour le client (après son IFU, avant la ventilation des impôts).
  const emetteurCoord = lireCoordonnees(entre(texte, /MECeF\s*Heure/i, /^\s*VMCF\b|^\s*CLIENT\s*$/i));
  const clientCoord = lireCoordonnees(entre(texte, /^\s*CLIENT\s*$/i, /VENTILATION|Groupe\s+Total/i).filter((l) => !/^\s*(Nom|IFU)\b/i.test(l)));

  return {
    nature,
    reference,
    nim,
    compteurs,
    dateEmission,
    heureMecef,
    codeMecef,
    emetteur: {
      nom: emetteurNom,
      ifu: ifuEmetteur ? ifuEmetteur[1].replace(/\s/g, "") : null,
      ...emetteurCoord,
    },
    client: { nom: clientNom, ifu: clientIfu, ...clientCoord },
    proforma,
    total,
    lignes,
    taxes,
    paiements,
    aibPaye: aib ? lireMontant(aib[1]) : null,
  };
}

// Mots qui ne disent rien du nom (formes juridiques, liaisons) : ignorés dans la ressemblance.
const MOTS_VIDES = new Set(["SARL", "SARLU", "SA", "SAS", "SASU", "ETS", "ETABLISSEMENT", "ETABLISSEMENTS", "STE", "SOCIETE", "ET", "DE", "DU", "DES", "LA", "LE", "LES", "AND", "THE", "GIE", "SCI"]);

function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prec = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prec + (a[i - 1] === b[j - 1] ? 0 : 1));
      prec = tmp;
    }
  }
  return d[b.length];
}
const ressemblance = (a: string, b: string) => (a && b ? 1 - distance(a, b) / Math.max(a.length, b.length) : 0);

/**
 * Ressemblance de deux noms, de 0 à 1, tolérante aux fautes (« Bryan » / « Brayan »), à l'ordre des
 * mots et aux noms incomplets (« Bryan LEKE » dans « LEKE LEGBA BRYAN ALAN ») : chaque mot du nom le
 * plus court est comparé au mot le plus proche de l'autre.
 */
export function similariteNoms(a: string | null | undefined, b: string | null | undefined): number {
  const mots = (s: string | null | undefined) => normaliserNom(s).split(" ").filter((m) => m.length > 1 && !MOTS_VIDES.has(m));
  const x = mots(a);
  const y = mots(b);
  if (x.length === 0 || y.length === 0) return 0;
  const [court, long] = x.length <= y.length ? [x, y] : [y, x];
  const parMot = court.reduce((total, m) => total + Math.max(...long.map((n) => ressemblance(m, n))), 0) / court.length;
  // Un seul mot en commun compte moins (prénom courant).
  const score = court.length === 1 ? parMot * 0.9 : parMot;
  return Math.max(score, ressemblance(x.join(""), y.join("")));
}

/** Seuil à partir duquel un nom est proposé comme « ressemblant ». */
export const SEUIL_RESSEMBLANCE = 0.75;
