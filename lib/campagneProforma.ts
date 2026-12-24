/**
 * Nom de campagne d'une proforma (2026-12-07) : un nom libre et un ou plusieurs services pris dans
 * la liste des Paramètres (ServiceCampagne). Affiché partout « Nom (Service 1, Service 2) », en
 * petit sous le numéro de la proforma. Aucun accès à la base : utilisable à l'écran.
 */

export const NOM_CAMPAGNE_MIN = 3;
export const NOM_CAMPAGNE_MAX = 150;
export const SERVICES_CAMPAGNE_MAX = 10;

/** Modèle conseillé dans la fenêtre de validation. */
export const EXEMPLE_NOM_CAMPAGNE = 'Campagne Rentrée scolaire 2027 SOBEBRA';

/** Service de campagne (copie d'un service CampTrack : id = son identifiant dans CampTrack). */
export interface ServiceCampagneOption {
  id: string;
  nom: string;
  description?: string | null;
  actif: boolean;
  /** Prestataires proposés à la validation : un par unité (vrai, par défaut) ou nombre à part. */
  prestatairesParUnite?: boolean;
}

/** Ce que renvoie le serveur avec une proforma (champ et relation Prisma). */
export interface CampagneDeProforma {
  nomCampagne?: string | null;
  servicesCampagne?: { service: { id: string; nom: string } }[] | null;
}

/** Espaces en trop retirés (début, fin, doubles). */
export function normaliserNomCampagne(nom: string): string {
  return nom.replace(/\s+/g, ' ').trim();
}

/** Tri des services : par nom, comme dans CampTrack. */
export const trierServices = <T extends { nom: string }>(services: T[]): T[] =>
  [...services].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));

/** Services de la proforma, par nom (id = identifiant du service dans CampTrack). */
export function servicesDeProforma(p: CampagneDeProforma | null | undefined): { id: string; nom: string }[] {
  return trierServices((p?.servicesCampagne ?? []).map((s) => s.service)).map(({ id, nom }) => ({ id, nom }));
}

/** « Nom (Service 1, Service 2) » ; « Nom » sans service ; '' sans nom. */
export function libelleCampagne(nom: string | null | undefined, services: (string | { nom: string })[] = []): string {
  const n = normaliserNomCampagne(nom ?? '');
  if (!n) return '';
  const noms = services.map((s) => (typeof s === 'string' ? s : s.nom)).filter(Boolean);
  return noms.length > 0 ? `${n} (${noms.join(', ')})` : n;
}

/** Libellé de campagne d'une proforma telle que renvoyée par le serveur. */
export function libelleCampagneProforma(p: CampagneDeProforma | null | undefined): string {
  return libelleCampagne(p?.nomCampagne, servicesDeProforma(p));
}

const sansAccent = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Nom proposé à partir de l'objet de la proforma, sur le modèle « Campagne + sujet + client » :
 * sans « Devis » / « Proforma » / « Campagne publicitaire » en tête, avec le client s'il n'y est
 * pas déjà. Ex. « Devis distribution flyer » (client MTN) → « Campagne distribution flyer MTN ».
 */
export function suggestionNomCampagne(objet: string | null | undefined, client?: string | null): string {
  let sujet = normaliserNomCampagne(objet ?? '')
    .replace(/^(devis|proforma|facture( proforma)?)(\s|$|[:–-])[\s:–-]*/i, '')
    .replace(/^campagnes?(\s+publicitaires?)?(\s|$|[:–-])[\s:–-]*/i, '')
    .replace(/^(publicit[ée]s?|prestations?|devis)$/i, '')
    .trim();
  // Objet long tout en majuscules : remis en minuscules ; sinon, minuscule en tête (« Vélos » →
  // « vélos ») sauf pour un sigle (« SOBEBRA »).
  if (sujet.split(' ').length >= 3 && sujet === sujet.toUpperCase() && /[A-Z]{2}/.test(sujet)) sujet = sujet.toLowerCase();
  else if (/^.[a-zà-ÿ]/.test(sujet)) sujet = sujet.charAt(0).toLowerCase() + sujet.slice(1);
  const nomClient = normaliserNomCampagne(client ?? '');
  const avecClient = nomClient && !sansAccent(sujet).includes(sansAccent(nomClient)) ? `${sujet} ${nomClient}` : sujet;
  return avecClient.trim() ? `Campagne ${avecClient.trim()}` : '';
}

/** Texte de recherche : sans accents, en minuscules. */
export function texteRechercheCampagne(p: CampagneDeProforma | null | undefined): string {
  return sansAccent(libelleCampagneProforma(p));
}

/** Texte de recherche fait de plusieurs morceaux (numéros, noms…), sans accents, en minuscules. */
export function texteRecherche(...morceaux: (string | null | undefined)[]): string {
  return sansAccent(morceaux.filter(Boolean).join(' '));
}

/** Vrai si tous les mots de la saisie se trouvent dans le texte (préparé par texteRecherche). */
export function correspondRecherche(texte: string, saisie: string): boolean {
  const mots = sansAccent(saisie).split(/\s+/).filter(Boolean);
  return mots.every((m) => texte.includes(m));
}

/**
 * Nom de campagne tel qu'envoyé aux autres applications (CampTrack) : le nom seul, les services
 * (id = identifiant du service dans CampTrack), et le libellé complet « Nom (Services) ». null tant
 * que la proforma n'a pas de nom.
 */
export function campagnePourIntegration(p: CampagneDeProforma | null | undefined) {
  return {
    nomCampagne: p?.nomCampagne ? normaliserNomCampagne(p.nomCampagne) : null,
    servicesCampagne: servicesDeProforma(p),
    campagne: libelleCampagneProforma(p) || null,
  };
}

/** À inclure dans une requête Prisma sur Invoice pour afficher la campagne. */
export const SELECT_CAMPAGNE_PROFORMA = {
  nomCampagne: true,
  servicesCampagne: { select: { service: { select: { id: true, nom: true } } } },
} as const;
