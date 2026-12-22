/**
 * Compléter une fiche client ou prestataire d'après une facture normalisée lue : IFU, téléphone,
 * adresse, e-mail. Utilisable à l'écran et au serveur (aucun accès à la base).
 *  - champ vide sur la fiche → proposé, coché d'office ;
 *  - champ différent → proposé en remplacement, décoché d'office (droit de modifier la fiche requis) ;
 *  - l'IFU n'est jamais remplacé : un autre IFU, c'est une autre entreprise.
 */

export type CibleFiche = "CLIENT" | "FOURNISSEUR";
export type ChampFiche = "ifu" | "telephone" | "adresse" | "email";

export const CHAMPS_FICHE: ChampFiche[] = ["ifu", "telephone", "adresse", "email"];

export const LIBELLES_CHAMP_FICHE: Record<ChampFiche, string> = {
  ifu: "IFU",
  telephone: "Téléphone",
  adresse: "Adresse",
  email: "E-mail",
};

export interface ChampPropose {
  champ: ChampFiche;
  /** Valeur actuelle de la fiche (null : vide). */
  actuel: string | null;
  /** Valeur lue sur la facture. */
  lu: string;
  /** La fiche a déjà une autre valeur : la remplacer. */
  remplace: boolean;
}

export interface PropositionFiche {
  cible: CibleFiche;
  id: string;
  nom: string;
  champs: ChampPropose[];
  /** Droit de modifier la fiche : nécessaire pour remplacer une valeur (compléter un champ vide suffit d'enregistrer la facture). */
  peutRemplacer: boolean;
  /** Ce qui ne peut pas être repris (ex. IFU déjà sur une autre fiche). */
  remarques: string[];
}

/** Coordonnées lues sur la facture (émetteur ou client). */
export interface CoordonneesLues {
  ifu?: string | null;
  contact?: string | null;
  adresse?: string | null;
  email?: string | null;
}

/** Champs cochés d'office : ceux qui complètent un champ vide. */
export const champsParDefaut = (p: PropositionFiche | null | undefined): ChampFiche[] => (p ? p.champs.filter((c) => !c.remplace).map((c) => c.champ) : []);

/** Liste reçue du formulaire (« ifu,adresse ») : seuls les champs connus sont gardés. */
export function lireChampsFiche(v: unknown): ChampFiche[] {
  if (typeof v !== "string") return [];
  return [...new Set(v.split(",").map((x) => x.trim()))].filter((x): x is ChampFiche => (CHAMPS_FICHE as string[]).includes(x));
}

const chiffres = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
const simplifier = (v: string | null | undefined) =>
  (v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Téléphone vide (ou bouche-trou comme « 0 ») : moins de 8 chiffres. */
export const telephoneVide = (v: string | null | undefined) => chiffres(v).length < 8;

/** Même numéro : les 8 derniers chiffres (ancien numéro à 8 chiffres, nouveau à 10 avec « 01 », indicatif +229). */
export const memeTelephone = (a: string | null | undefined, b: string | null | undefined) => {
  const x = chiffres(a);
  const y = chiffres(b);
  return x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8);
};

/** Même adresse : l'une contient l'autre (accents, casse et ponctuation ignorés). */
export const memeAdresse = (a: string | null | undefined, b: string | null | undefined) => {
  const x = simplifier(a);
  const y = simplifier(b);
  return !!x && !!y && (x.includes(y) || y.includes(x));
};

/**
 * Champs à proposer, d'après la fiche et ce qui a été lu. `ifuPris` / `emailPris` : la valeur lue est
 * déjà sur une autre fiche (pas reprise, signalée en remarque).
 */
export function comparerFiche(
  fiche: { ifu: string | null; telephone: string | null; adresse: string | null; email: string | null },
  lu: CoordonneesLues,
  autres: { ifuPris?: string | null; emailPris?: string | null } = {}
): { champs: ChampPropose[]; remarques: string[] } {
  const champs: ChampPropose[] = [];
  const remarques: string[] = [];
  const vide = (v: string | null | undefined) => !(v ?? "").trim();

  const ifu = (lu.ifu ?? "").replace(/\s/g, "").toUpperCase();
  if (ifu && vide(fiche.ifu)) {
    if (autres.ifuPris) remarques.push(`IFU ${ifu} déjà sur la fiche de ${autres.ifuPris} : non repris.`);
    else champs.push({ champ: "ifu", actuel: null, lu: ifu, remplace: false });
  }

  const tel = chiffres(lu.contact);
  if (tel.length >= 8 && !memeTelephone(fiche.telephone, tel)) {
    champs.push({ champ: "telephone", actuel: telephoneVide(fiche.telephone) ? null : fiche.telephone, lu: tel, remplace: !telephoneVide(fiche.telephone) });
  }

  const adresse = (lu.adresse ?? "").trim();
  if (adresse && !memeAdresse(fiche.adresse, adresse)) {
    champs.push({ champ: "adresse", actuel: vide(fiche.adresse) ? null : fiche.adresse, lu: adresse, remplace: !vide(fiche.adresse) });
  }

  const email = (lu.email ?? "").trim().toLowerCase();
  if (email && (fiche.email ?? "").trim().toLowerCase() !== email) {
    if (autres.emailPris) remarques.push(`E-mail ${email} déjà sur la fiche de ${autres.emailPris} : non repris.`);
    else champs.push({ champ: "email", actuel: vide(fiche.email) ? null : fiche.email, lu: email, remplace: !vide(fiche.email) });
  }

  return { champs, remarques };
}
