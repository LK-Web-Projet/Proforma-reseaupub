/**
 * Campagnes créées dans CampTrack à partir d'une proforma validée (étape 4 du plan :
 * docs/plan-campagnes-camptrack.md ; contrat de CampTrack : docs/INTEGRATION_CAMPAGNES_PROFORMA.md
 * dans le dépôt CampTrack). Aucun accès à la base : utilisable à l'écran et vérifié par les tests.
 *
 * Décisions du 2026-12-23 :
 * - une campagne par service et par durée (Tuktuk 1 mois + Tuktuk 2 semaines = deux campagnes) ;
 * - nom « Nom de la campagne (Service) », avec la durée quand un même service revient ;
 * - type (masse / proximité) obligatoire ; nombre de prestataires pré-rempli selon le réglage du
 *   service (un par unité, ou nombre à part), toujours modifiable ;
 * - durée en jours = nombre de jours de déploiement, pas forcément à la suite : aucune fin calculée ;
 *   semaines et mois : fin = début + durée ;
 * - date de début facultative : sans elle, la campagne attend « à planifier » dans CampTrack.
 */

import { z } from 'zod';

export const UNITES_DUREE_CAMPAGNE = ['JOUR', 'SEMAINE', 'MOIS'] as const;
export type UniteDureeCampagne = (typeof UNITES_DUREE_CAMPAGNE)[number];
export const TYPES_CAMPAGNE = ['MASSE', 'PROXIMITE'] as const;
export type TypeCampagne = (typeof TYPES_CAMPAGNE)[number];

export const LIBELLES_TYPE_CAMPAGNE: Record<TypeCampagne, string> = { MASSE: 'Masse', PROXIMITE: 'Proximité' };
export const LIBELLES_UNITE_DUREE: Record<UniteDureeCampagne, string> = { JOUR: 'jour(s)', SEMAINE: 'semaine(s)', MOIS: 'mois' };

export interface DureeCampagne {
  valeur: number;
  unite: UniteDureeCampagne;
}

/** Une campagne à créer, telle que saisie dans la fenêtre (dates « AAAA-MM-JJ » ou ''). */
export interface LigneCampagne {
  serviceId: string;
  duree: DureeCampagne | null;
  quantite: number | null;
  nbPrestataires: number | null;
  typeCampagne: TypeCampagne | null;
  dateDebut: string;
  dateFin: string;
}

/** Nombre maximal de campagnes créées en une fois pour une proforma. */
export const CAMPAGNES_MAX = 20;

/** Unité de durée d'une ligne de proforma → unité de campagne (l'heure n'a pas de sens : null). */
export function uniteDepuisProforma(unite: string | null | undefined): UniteDureeCampagne | null {
  if (unite === 'jour') return 'JOUR';
  if (unite === 'semaine') return 'SEMAINE';
  if (unite === 'mois') return 'MOIS';
  return null;
}

/** Durée d'une ligne de proforma (2 semaines, 1 mois…), si elle est entière et positive. */
export function dureeDepuisLigne(duree: unknown, unite: string | null | undefined): DureeCampagne | null {
  const u = uniteDepuisProforma(unite);
  const v = Number(duree);
  if (!u || !Number.isInteger(v) || v <= 0 || v > 1000) return null;
  return { valeur: v, unite: u };
}

/** « 5 jours », « 2 semaines », « 1 mois » ; '' sans durée. */
export function libelleDuree(duree: DureeCampagne | null | undefined): string {
  if (!duree) return '';
  if (duree.unite === 'MOIS') return `${duree.valeur} mois`;
  const mot = duree.unite === 'SEMAINE' ? 'semaine' : 'jour';
  return `${duree.valeur} ${mot}${duree.valeur > 1 ? 's' : ''}`;
}

/** Service + durée : ce qui distingue deux campagnes d'une même proforma. */
export function cleGroupe(serviceId: string, duree: DureeCampagne | null): string {
  return `${serviceId}:${duree ? `${duree.valeur}-${duree.unite}` : 'sans-duree'}`;
}

/** Clé d'envoi à CampTrack : la même à chaque reprise, CampTrack ne crée jamais deux campagnes pour elle. */
export function cleEnvoi(invoiceId: string, serviceId: string, duree: DureeCampagne | null): string {
  return `${invoiceId}:${cleGroupe(serviceId, duree)}`;
}

/**
 * Nom de la campagne dans CampTrack : « Nom (Service) », plus « — 1 mois » quand le même service revient
 * avec une autre durée dans la même proforma.
 */
export function nomCampagneEnvoi(nom: string, service: string, duree: DureeCampagne | null, serviceRepete: boolean): string {
  const base = `${nom.replace(/\s+/g, ' ').trim()} (${service})`;
  return serviceRepete && duree ? `${base} — ${libelleDuree(duree)}` : base;
}

/** Noms de toutes les lignes (la durée s'ajoute pour un service présent plusieurs fois). */
export function nomsCampagnes(nom: string, lignes: { serviceId: string; duree: DureeCampagne | null }[], nomService: (id: string) => string): string[] {
  const compte = new Map<string, number>();
  for (const l of lignes) compte.set(l.serviceId, (compte.get(l.serviceId) ?? 0) + 1);
  return lignes.map((l) => nomCampagneEnvoi(nom, nomService(l.serviceId), l.duree, (compte.get(l.serviceId) ?? 0) > 1));
}

const DECALAGE_BENIN = 3_600_000; // UTC+1, sans heure d'été
const MS_JOUR = 86_400_000;
const JOUR_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Le jour « AAAA-MM-JJ » existe-t-il vraiment ? */
export function jourValide(jour: string): boolean {
  if (!JOUR_RE.test(jour)) return false;
  const d = new Date(`${jour}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === jour;
}

/** Début envoyé à CampTrack : le jour à 8 h, heure du Bénin (modifiable dans CampTrack). */
export const debutIso = (jour: string) => `${jour}T08:00:00+01:00`;
/** Fin saisie envoyée à CampTrack : le jour à 18 h, heure du Bénin. */
export const finIso = (jour: string) => `${jour}T18:00:00+01:00`;

/** Jour « AAAA-MM-JJ » (heure du Bénin) d'une date. */
export function jourBenin(d: Date): string {
  return new Date(d.getTime() + DECALAGE_BENIN).toISOString().slice(0, 10);
}

/**
 * Fin déduite du début et de la durée, comme CampTrack la calcule : semaines = début + 7 × N jours ;
 * mois = même jour N mois plus tard (31 janvier + 1 mois → fin février). null pour les jours (jours de
 * déploiement non successifs) ou sans durée.
 */
export function finSelonDuree(debut: Date, duree: DureeCampagne | null | undefined): Date | null {
  if (!duree || duree.valeur <= 0 || duree.unite === 'JOUR') return null;
  if (duree.unite === 'SEMAINE') return new Date(debut.getTime() + duree.valeur * 7 * MS_JOUR);
  const local = new Date(debut.getTime() + DECALAGE_BENIN);
  const annee = local.getUTCFullYear();
  const mois = local.getUTCMonth() + duree.valeur;
  const dernierJour = new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();
  const jour = Math.min(local.getUTCDate(), dernierJour);
  const fin = Date.UTC(annee, mois, jour, local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds());
  return new Date(fin - DECALAGE_BENIN);
}

/**
 * Ce que deviendra la ligne dans CampTrack : datée (début et fin connus) ou « à planifier ».
 * Fin : celle saisie, sinon celle déduite de la durée (semaines, mois).
 */
export function issueLigne(l: Pick<LigneCampagne, 'dateDebut' | 'dateFin' | 'duree'>): { datee: true; debut: string; fin: string } | { datee: false; raison: string } {
  if (!l.dateDebut) return { datee: false, raison: 'sans date de début' };
  if (l.dateFin) return { datee: true, debut: l.dateDebut, fin: l.dateFin };
  const fin = finSelonDuree(new Date(debutIso(l.dateDebut)), l.duree);
  if (!fin) return { datee: false, raison: l.duree?.unite === 'JOUR' ? 'durée en jours : la période se donne dans CampTrack' : 'sans durée ni date de fin' };
  return { datee: true, debut: l.dateDebut, fin: jourBenin(fin) };
}

/** Pourquoi la ligne ne peut pas être envoyée, ou null. Mêmes règles que le serveur. */
export function refusLigneCampagne(l: LigneCampagne): string | null {
  if (!l.serviceId) return 'Choisissez le service.';
  if (!l.typeCampagne) return 'Choisissez le type (masse ou proximité).';
  if (l.quantite !== null && (!Number.isInteger(l.quantite) || l.quantite < 1)) return 'La quantité doit être un nombre entier positif.';
  if (l.nbPrestataires === null) return 'Indiquez le nombre de prestataires.';
  if (!Number.isInteger(l.nbPrestataires) || l.nbPrestataires < 1) return 'Le nombre de prestataires doit être un nombre entier positif.';
  if (l.duree && (!Number.isInteger(l.duree.valeur) || l.duree.valeur < 1 || l.duree.valeur > 1000)) return 'La durée doit être un nombre entier entre 1 et 1000.';
  if (l.dateDebut && !jourValide(l.dateDebut)) return 'Date de début invalide.';
  if (l.dateFin && !jourValide(l.dateFin)) return 'Date de fin invalide.';
  if (l.dateFin && !l.dateDebut) return 'Donnez la date de début avant la date de fin.';
  if (l.dateFin && l.dateDebut && l.dateFin < l.dateDebut) return 'La date de fin doit être après la date de début.';
  return null;
}

/** Pourquoi la liste ne peut pas être envoyée (ligne en double, trop de lignes), ou null. */
export function refusLignesCampagne(lignes: LigneCampagne[]): string | null {
  if (lignes.length > CAMPAGNES_MAX) return `${CAMPAGNES_MAX} campagnes au plus à la fois.`;
  const vues = new Set<string>();
  for (const l of lignes) {
    const cle = cleGroupe(l.serviceId, l.duree);
    if (vues.has(cle)) return 'Deux campagnes ont le même service et la même durée : réunissez-les ou changez la durée.';
    vues.add(cle);
  }
  for (const l of lignes) {
    const refus = refusLigneCampagne(l);
    if (refus) return refus;
  }
  return null;
}

const jourOuVide = z
  .string()
  .trim()
  .transform((v) => v.slice(0, 10))
  .refine((v) => v === '' || jourValide(v), 'Date invalide.');

/** Ligne reçue par le serveur (mêmes règles que refusLigneCampagne, vérifiées ensuite). */
export const ligneCampagneSchema = z.object({
  serviceId: z.string().trim().min(1, 'Choisissez le service.'),
  duree: z
    .object({ valeur: z.coerce.number().int().min(1).max(1000), unite: z.enum(UNITES_DUREE_CAMPAGNE) })
    .nullable()
    .default(null),
  quantite: z.coerce.number().int().min(1).nullable().default(null),
  nbPrestataires: z.coerce.number().int().min(1).nullable().default(null),
  typeCampagne: z.enum(TYPES_CAMPAGNE).nullable().default(null),
  dateDebut: jourOuVide.default(''),
  dateFin: jourOuVide.default(''),
});
export const lignesCampagneSchema = z.array(ligneCampagneSchema).max(CAMPAGNES_MAX);

/** Ligne de la proforma utile à la proposition. */
export interface LigneProformaPourCampagne {
  productId: string;
  quantite: number;
  duree: unknown;
  uniteDuree: string | null;
}

/** Service tel que la fenêtre le connaît. */
export interface ServicePourCampagne {
  id: string;
  nom: string;
  prestatairesParUnite: boolean;
}

/** Fiche déjà envoyée (valeurs reprises quand on rouvre la fenêtre). */
export interface FichePourCampagne {
  serviceId: string;
  dureeValeur: number | null;
  dureeUnite: UniteDureeCampagne | null;
  quantite: number | null;
  nbPrestataires: number | null;
  typeCampagne: TypeCampagne;
  dateDebut: string | null; // ISO
  dateFin: string | null; // ISO
}

/**
 * Campagnes proposées à la validation : une par service et par durée, d'après les produits reliés à un
 * service (page Produits). La quantité est la somme des lignes ; les prestataires suivent le réglage du
 * service. Les services de la proforma sans produit relié donnent une ligne à compléter. Les campagnes
 * déjà envoyées reprennent leurs valeurs.
 */
export function proposerCampagnes(params: {
  lignes: LigneProformaPourCampagne[];
  serviceDuProduit: Record<string, string | null | undefined>;
  services: ServicePourCampagne[];
  servicesProforma?: string[];
  fiches?: FichePourCampagne[];
}): LigneCampagne[] {
  const parId = new Map(params.services.map((s) => [s.id, s]));
  const groupes = new Map<string, LigneCampagne>();
  for (const l of params.lignes) {
    const serviceId = params.serviceDuProduit[l.productId];
    if (!serviceId) continue;
    const duree = dureeDepuisLigne(l.duree, l.uniteDuree);
    const cle = cleGroupe(serviceId, duree);
    const g = groupes.get(cle);
    const q = Number.isInteger(l.quantite) && l.quantite > 0 ? l.quantite : 0;
    if (g) g.quantite = (g.quantite ?? 0) + q || null;
    else groupes.set(cle, { serviceId, duree, quantite: q || null, nbPrestataires: null, typeCampagne: null, dateDebut: '', dateFin: '' });
  }
  for (const id of params.servicesProforma ?? []) {
    if (![...groupes.values()].some((g) => g.serviceId === id)) {
      groupes.set(cleGroupe(id, null), { serviceId: id, duree: null, quantite: null, nbPrestataires: null, typeCampagne: null, dateDebut: '', dateFin: '' });
    }
  }
  for (const g of groupes.values()) {
    if (parId.get(g.serviceId)?.prestatairesParUnite !== false) g.nbPrestataires = g.quantite;
  }
  for (const f of params.fiches ?? []) {
    const duree = f.dureeValeur && f.dureeUnite ? { valeur: f.dureeValeur, unite: f.dureeUnite } : null;
    groupes.set(cleGroupe(f.serviceId, duree), {
      serviceId: f.serviceId,
      duree,
      quantite: f.quantite,
      nbPrestataires: f.nbPrestataires,
      typeCampagne: f.typeCampagne,
      dateDebut: f.dateDebut ? jourBenin(new Date(f.dateDebut)) : '',
      dateFin: f.dateFin ? jourBenin(new Date(f.dateFin)) : '',
    });
  }
  const nom = (id: string) => parId.get(id)?.nom ?? '';
  return [...groupes.values()].sort(
    (a, b) => nom(a.serviceId).localeCompare(nom(b.serviceId), 'fr') || (a.duree ? 1 : 0) - (b.duree ? 1 : 0) || libelleDuree(a.duree).localeCompare(libelleDuree(b.duree))
  );
}

/** Libellé de l'état d'un envoi, pour la fiche de la proforma. */
export function libelleEtatEnvoi(etat: string, resultat: string | null | undefined): string {
  if (etat === 'ENVOYEE') {
    if (resultat === 'A_PLANIFIER') return 'À planifier dans CampTrack';
    if (resultat === 'NON_APPLIQUEE') return 'Envoyée — changement non appliqué (campagne commencée)';
    return 'Créée dans CampTrack';
  }
  if (etat === 'ERREUR') return 'Refusée par CampTrack';
  return 'En attente d’envoi';
}

/** Libellé d'un statut de campagne CampTrack. */
export function libelleStatutCamptrack(statut: string | null | undefined): string {
  switch (statut) {
    case 'A_PLANIFIER':
      return 'À planifier';
    case 'PLANIFIEE':
      return 'Planifiée';
    case 'EN_COURS':
      return 'En cours';
    case 'TERMINEE':
      return 'Terminée';
    case 'ANNULEE':
      return 'Annulée';
    default:
      return statut ?? '';
  }
}

/** Campagne proposée à CampTrack pour une proforma (création d'une campagne à la main dans CampTrack). */
export interface PropositionCamptrack {
  /** Même clé que l'envoi automatique : CampTrack ne crée pas deux fois la même campagne. */
  cle: string;
  service: { id: string; nom: string };
  nomCampagne: string;
  duree: DureeCampagne | null;
  quantite: number | null;
  nbPrestataires: number | null;
  typeCampagne: TypeCampagne | null;
  /** « AAAA-MM-JJ » ou null. */
  dateDebut: string | null;
  dateFin: string | null;
}

/**
 * Campagnes proposées pour une proforma, envoyées à CampTrack avec la liste des proformas : une par
 * service et par durée (mêmes règles que la fenêtre de validation), avec les valeurs déjà envoyées.
 */
export function propositionsCamptrack(p: {
  invoiceId: string;
  nomCampagne: string | null;
  lignes: LigneProformaPourCampagne[];
  serviceDuProduit: Record<string, string | null | undefined>;
  services: ServicePourCampagne[];
  servicesProforma: string[];
  fiches: FichePourCampagne[];
}): PropositionCamptrack[] {
  const lignes = proposerCampagnes(p).filter((l) => l.serviceId);
  const nomService = (id: string) => p.services.find((s) => s.id === id)?.nom ?? '';
  const noms = p.nomCampagne ? nomsCampagnes(p.nomCampagne, lignes, nomService) : lignes.map((l) => nomService(l.serviceId));
  return lignes.map((l, i) => ({
    cle: cleEnvoi(p.invoiceId, l.serviceId, l.duree),
    service: { id: l.serviceId, nom: nomService(l.serviceId) },
    nomCampagne: noms[i],
    duree: l.duree,
    quantite: l.quantite,
    nbPrestataires: l.nbPrestataires,
    typeCampagne: l.typeCampagne,
    dateDebut: l.dateDebut || null,
    dateFin: l.dateFin || null,
  }));
}
