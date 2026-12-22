import { z } from "zod";
import { libelleEcheance, lireEcheancier, refusEcheancier, type Echeance } from "@/lib/echeancier";
import { ORIGINES_CLIENT, type OrigineClient } from "@/lib/crmEtapes";

/**
 * Fiche client (écran et serveur) : seul le nom est obligatoire, tout le reste se complète quand on le
 * connaît. Plusieurs contacts par client, dont un principal. Le délai de paiement habituel est un
 * échéancier sans date fixe, repris par défaut sur une nouvelle proforma de ce client.
 */

export type TypeClient = "ENTREPRISE" | "INSTITUTION" | "PARTICULIER";

export const TYPES_CLIENT: { value: TypeClient; label: string }[] = [
  { value: "ENTREPRISE", label: "Entreprise" },
  { value: "INSTITUTION", label: "Institution / ONG" },
  { value: "PARTICULIER", label: "Particulier" },
];

export const libelleTypeClient = (t: string | null | undefined) => TYPES_CLIENT.find((x) => x.value === t)?.label ?? null;

export const MAX_CONTACTS = 10;

export type ContactClient = {
  /** Contact déjà enregistré : gardé (et modifié) à l'enregistrement de la fiche, pas recréé. */
  id?: string | null;
  nom: string;
  fonction: string | null;
  telephone: string | null;
  email: string | null;
  principal: boolean;
};

export type FicheClient = {
  nom: string;
  email: string | null;
  telephone: string | null;
  adresse: string | null;
  type: TypeClient | null;
  ifu: string | null;
  rccm: string | null;
  secteur: string | null;
  ville: string | null;
  remarques: string | null;
  echeancierHabituel: Echeance[] | null;
  contacts: ContactClient[];
  // Suivi commercial (lib/crmEtapes.ts). Changer le commercial attitré d'un client existant demande le
  // droit « client.reattribuer » ; à la création, il vaut par défaut celui qui crée la fiche.
  responsableId: string | null;
  origine: OrigineClient | null;
  potentiel: number | null;
  besoin: string | null;
};

export const ficheClientVide = (): FicheClient => ({
  nom: "",
  email: null,
  telephone: null,
  adresse: null,
  type: null,
  ifu: null,
  rccm: null,
  secteur: null,
  ville: null,
  remarques: null,
  echeancierHabituel: null,
  contacts: [],
  responsableId: null,
  origine: null,
  potentiel: null,
  besoin: null,
});

/** Texte facultatif : espaces retirés, vide → null, longueur bornée. */
const optionnel = (max: number, nom: string) =>
  z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim() || null)
    .refine((v) => v === null || v.length <= max, `${nom} : ${max} caractères au plus.`);

const emailOptionnel = (nom: string) =>
  optionnel(120, nom).refine((v) => v === null || z.string().email().safeParse(v).success, `${nom} : adresse e-mail invalide.`);

/** IFU sans espaces ni tirets, en majuscules (13 chiffres au Bénin ; d'autres pays ont d'autres formats). */
export const normaliserIfu = (v: string | null | undefined) => (v ?? "").replace(/[\s.\-/]/g, "").toUpperCase() || null;

const contactSchema = z.object({
  id: z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim() || null),
  nom: z.string().nullish().transform((v) => (v ?? "").trim()),
  fonction: optionnel(80, "Fonction du contact"),
  telephone: optionnel(40, "Téléphone du contact"),
  email: emailOptionnel("E-mail du contact"),
  principal: z.boolean().nullish().transform((v) => !!v),
});

/** Échéancier habituel : mêmes règles que sur une proforma, sans date fixe (elle ne se répète pas). */
export function refusEcheancierHabituel(e: Echeance[]): string | null {
  if (e.some((t) => t.type === "DATE_FIXE")) return "Délai de paiement habituel : une date fixe n'a pas de sens ici (choisissez un nombre de jours).";
  const refus = refusEcheancier(e);
  return refus ? `Délai de paiement habituel : ${refus}` : null;
}

export const schemaFicheClient = z.object({
  nom: z
    .string({ message: "Le nom du client est requis." })
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .refine((v) => v.length > 0, "Le nom du client est requis.")
    .refine((v) => v.length <= 150, "Nom du client : 150 caractères au plus."),
  email: emailOptionnel("E-mail"),
  telephone: optionnel(40, "Téléphone"),
  adresse: optionnel(250, "Adresse"),
  type: z
    .enum(["ENTREPRISE", "INSTITUTION", "PARTICULIER"], { message: "Type de client inconnu." })
    .nullish()
    .transform((v) => v ?? null),
  ifu: z
    .string()
    .nullish()
    .transform(normaliserIfu)
    .refine((v) => v === null || /^[A-Z0-9]{5,20}$/.test(v), "IFU : uniquement des chiffres et des lettres (13 chiffres au Bénin)."),
  rccm: optionnel(60, "RCCM"),
  secteur: optionnel(80, "Secteur d'activité"),
  ville: optionnel(80, "Ville"),
  remarques: optionnel(2000, "Remarques"),
  echeancierHabituel: z
    .array(z.object({ libelle: z.string(), pourcentage: z.unknown(), type: z.string(), jours: z.number().nullish(), dateFixe: z.string().nullish() }))
    .nullish()
    .transform((v) => (v && v.length > 0 ? lireEcheancier(v) : null))
    .superRefine((e, ctx) => {
      const refus = e ? refusEcheancierHabituel(e) : null;
      if (refus) ctx.addIssue({ code: z.ZodIssueCode.custom, message: refus });
    }),
  contacts: z
    .array(contactSchema)
    .nullish()
    .transform((liste) => {
      // Lignes laissées entièrement vides : ignorées.
      const c = (liste ?? []).filter((x) => x.nom || x.fonction || x.telephone || x.email);
      // Un seul contact principal : le premier coché, sinon le premier de la liste.
      const iPrincipal = Math.max(0, c.findIndex((x) => x.principal));
      return c.map((x, i) => ({ ...x, principal: i === iPrincipal }));
    })
    .superRefine((c, ctx) => {
      if (c.length > MAX_CONTACTS) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${MAX_CONTACTS} contacts au plus par client.` });
      const sansNom = c.findIndex((x) => !x.nom);
      if (sansNom >= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Contact ${sansNom + 1} : indiquez son nom.` });
      if (c.some((x) => x.nom.length > 120)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Nom du contact : 120 caractères au plus." });
    }),
  responsableId: z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim() || null),
  origine: z
    .enum(ORIGINES_CLIENT, { message: "Origine inconnue." })
    .nullish()
    .transform((v) => v ?? null),
  potentiel: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((v) => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", "."));
      return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
    })
    .refine((v) => v === null || (!Number.isNaN(v) && v >= 0 && v < 1e12), "Potentiel estimé : un montant positif."),
  besoin: optionnel(500, "Besoin"),
});

/** Modification : seuls les champs envoyés changent (le nom reste obligatoire s'il est envoyé). */
export const schemaModifFicheClient = schemaFicheClient.partial();

/** Premier message d'erreur lisible d'une validation de fiche. */
export const messageErreurFiche = (e: z.ZodError) => e.issues[0]?.message ?? "Fiche client invalide.";

/** Échéancier habituel enregistré (JSON de la base) → échéancier, ou null s'il est absent ou illisible. */
export function lireEcheancierHabituel(json: unknown): Echeance[] | null {
  if (!Array.isArray(json) || json.length === 0) return null;
  try {
    const e = lireEcheancier(json as Parameters<typeof lireEcheancier>[0]);
    return refusEcheancierHabituel(e) ? null : e;
  } catch {
    return null;
  }
}

/** « 50 % à la commande, 50 % 30 jours après la fin de prestation ». */
export function resumeEcheancier(e: Echeance[]): string {
  return e.map((t) => `${(Math.round(t.pourcentage * 100) / 100).toLocaleString("fr-FR")} % ${libelleEcheance(t).replace(/^À /, "à ")}`).join(", ");
}

/** Contact principal (ou le premier) d'une liste. */
export const contactPrincipal = <T extends { principal: boolean }>(c: T[]): T | null => c.find((x) => x.principal) ?? c[0] ?? null;
