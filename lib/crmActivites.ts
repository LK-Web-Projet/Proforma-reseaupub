import { z } from "zod";
import { refusPointEchange } from "@/lib/crmPreuves";

/**
 * Activités commerciales (CRM, étape 1 — docs/plan-crm.md) : appel, rendez-vous, e-mail, WhatsApp,
 * visite, note, relance. Une même liste pour ce qui est prévu (PLANIFIEE : date, personne assignée) et
 * ce qui est fait (FAITE : compte rendu, résultat), comme Pipedrive : on coche « fait » une activité
 * prévue. Règle de Pipedrive aussi : chaque prospect en cours a toujours une prochaine action.
 * Fichier utilisable côté écran et côté serveur.
 */

export const TYPES_ACTIVITE = ["APPEL", "RENDEZ_VOUS", "EMAIL", "WHATSAPP", "VISITE", "NOTE", "RELANCE"] as const;
export type TypeActivite = (typeof TYPES_ACTIVITE)[number];

export const LIBELLES_TYPE_ACTIVITE: Record<TypeActivite, string> = {
  APPEL: "Appel",
  RENDEZ_VOUS: "Rendez-vous",
  EMAIL: "E-mail",
  WHATSAPP: "WhatsApp",
  VISITE: "Visite",
  NOTE: "Note",
  RELANCE: "Relance",
};

export const STATUTS_ACTIVITE = ["PLANIFIEE", "FAITE", "ANNULEE"] as const;
export type StatutActivite = (typeof STATUTS_ACTIVITE)[number];

export const LIBELLES_STATUT_ACTIVITE: Record<StatutActivite, string> = {
  PLANIFIEE: "Prévue",
  FAITE: "Faite",
  ANNULEE: "Annulée",
};

export const RESULTATS_ACTIVITE = ["JOINT", "PAS_DE_REPONSE", "A_RAPPELER", "INTERESSE", "PAS_INTERESSE"] as const;
export type ResultatActivite = (typeof RESULTATS_ACTIVITE)[number];

export const LIBELLES_RESULTAT: Record<ResultatActivite, string> = {
  JOINT: "Joint",
  PAS_DE_REPONSE: "Pas de réponse",
  A_RAPPELER: "À rappeler",
  INTERESSE: "Intéressé",
  PAS_INTERESSE: "Pas intéressé",
};

/** Une note n'a ni date prévue ni résultat : elle est « faite » dès qu'elle est écrite. */
export const estNote = (t: TypeActivite) => t === "NOTE";

/** Un vrai échange avec le client (pour proposer « En discussion » à un prospect). */
export const estEchange = (t: TypeActivite) => t === "APPEL" || t === "RENDEZ_VOUS" || t === "VISITE" || t === "WHATSAPP" || t === "EMAIL";

/** Activités qui ont un lieu (le reste se fait à distance). */
export const aUnLieu = (t: TypeActivite) => t === "RENDEZ_VOUS" || t === "VISITE";

export const DUREES_PROPOSEES = [15, 30, 45, 60, 90, 120] as const;

const texte = (max: number, nom: string) =>
  z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim() || null)
    .refine((v) => v === null || v.length <= max, `${nom} : ${max} caractères au plus.`);

const date = (nom: string) =>
  z
    .string({ message: `${nom} : date manquante.` })
    .refine((v) => !Number.isNaN(Date.parse(v)), `${nom} : date invalide.`)
    .transform((v) => new Date(v));

/** Prochaine action, proposée en marquant une activité comme faite. */
const schemaSuite = z.object({
  type: z.enum(TYPES_ACTIVITE, { message: "Type d'activité inconnu." }),
  objet: texte(200, "Objet de la suite"),
  dateDebut: date("Date de la suite"),
});

/** Nouvelle activité (prévue, ou déjà faite : « noter un appel »). */
export const schemaNouvelleActivite = z
  .object({
    type: z.enum(TYPES_ACTIVITE, { message: "Type d'activité inconnu." }),
    statut: z.enum(["PLANIFIEE", "FAITE"]).default("PLANIFIEE"),
    objet: texte(200, "Objet"),
    dateDebut: date("Date").optional(),
    dureeMinutes: z.number().int().min(5, "Durée : 5 minutes au moins.").max(24 * 60, "Durée : 24 heures au plus.").nullish(),
    lieu: texte(200, "Lieu"),
    resultat: z.enum(RESULTATS_ACTIVITE).nullish(),
    compteRendu: texte(4000, "Compte rendu"),
    assigneId: texte(100, "Personne assignée"),
    contactId: texte(100, "Contact"),
    invoiceId: texte(100, "Proforma"),
    suite: schemaSuite.nullish(),
    /** WhatsApp ou appel lancé depuis l'application, dont cette activité rend compte. */
    ouvertureId: texte(100, "Ouverture"),
  })
  .superRefine((a, ctx) => {
    if (a.type === "NOTE" && !a.compteRendu) ctx.addIssue({ code: "custom", message: "Écrivez la note." });
    if (a.statut === "PLANIFIEE" && a.type !== "NOTE" && !a.dateDebut) ctx.addIssue({ code: "custom", message: "Indiquez la date prévue." });
    const point = refusPointEchange(a);
    if (point) ctx.addIssue({ code: "custom", message: point });
  });

export type NouvelleActivite = z.infer<typeof schemaNouvelleActivite>;

/** Modification : marquer faite (avec compte rendu et suite), décaler, réassigner, annuler. */
export const schemaModifActivite = z.object({
  statut: z.enum(STATUTS_ACTIVITE).optional(),
  objet: texte(200, "Objet").optional(),
  dateDebut: date("Date").optional(),
  dureeMinutes: z.number().int().min(5).max(24 * 60).nullish(),
  lieu: texte(200, "Lieu").optional(),
  resultat: z.enum(RESULTATS_ACTIVITE).nullish(),
  compteRendu: texte(4000, "Compte rendu").optional(),
  assigneId: texte(100, "Personne assignée").optional(),
  contactId: texte(100, "Contact").optional(),
  suite: schemaSuite.nullish(),
  ouvertureId: texte(100, "Ouverture").optional(),
}).superRefine((m, ctx) => {
  const point = refusPointEchange(m);
  if (point) ctx.addIssue({ code: "custom", message: point });
});

export type ModifActivite = z.infer<typeof schemaModifActivite>;

/** Objet par défaut : « Appel », « Rendez-vous »… */
export const objetParDefaut = (type: TypeActivite, objet: string | null | undefined) => (objet && objet.trim()) || LIBELLES_TYPE_ACTIVITE[type];

/** Début et fin du jour (heure du Bénin = UTC+1, sans heure d'été) contenant `d`. */
export function bornesJourBenin(d: Date): { debut: Date; fin: Date } {
  const decalage = 60 * 60_000; // UTC+1
  const local = new Date(d.getTime() + decalage);
  const debut = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - decalage);
  return { debut, fin: new Date(debut.getTime() + 86_400_000) };
}

export type MomentActivite = "EN_RETARD" | "AUJOURDHUI" | "A_VENIR";

/**
 * Où se place une activité prévue par rapport à maintenant : en retard (jour passé, ou heure passée
 * depuis plus d'une heure aujourd'hui), aujourd'hui, à venir.
 */
export function momentActivite(dateDebut: Date, maintenant = new Date()): MomentActivite {
  const { debut, fin } = bornesJourBenin(maintenant);
  if (dateDebut < debut) return "EN_RETARD";
  if (dateDebut >= fin) return "A_VENIR";
  return dateDebut.getTime() < maintenant.getTime() - 60 * 60_000 ? "EN_RETARD" : "AUJOURDHUI";
}

/** Étapes où un client doit avoir une prochaine action (le travail commercial est en cours). */
export const ETAPES_A_SUIVRE = ["PROSPECT", "DISCUSSION", "DEVIS"] as const;

/** Délai avant qu'un rappel parte pour une activité prévue (minutes avant l'heure). */
export const RAPPEL_AVANT_MINUTES = 15;

/**
 * Numéro pour un lien WhatsApp (wa.me), au format international sans « + ». Bénin : 10 chiffres
 * commençant par 01 (depuis 2024) → 229 01… ; ancien numéro à 8 chiffres → 229 01 + numéro.
 * Null si le numéro est trop court.
 */
export function numeroWhatsApp(tel: string | null | undefined): string | null {
  let n = (tel ?? "").replace(/\D/g, "");
  if (n.startsWith("00")) n = n.slice(2);
  if (n.length === 10 && n.startsWith("01")) return `229${n}`;
  if (n.length === 8) return `22901${n}`;
  return n.length >= 10 ? n : null;
}
