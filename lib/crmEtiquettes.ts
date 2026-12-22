import { z } from "zod";

/** Étiquettes des clients (CRM, étape 2) : couleurs proposées et contrôle de saisie. Côté écran et serveur. */

export const COULEURS_ETIQUETTE = ["slate", "red", "orange", "amber", "emerald", "sky", "indigo", "violet", "pink"] as const;
export type CouleurEtiquette = (typeof COULEURS_ETIQUETTE)[number];

/** Classes de la pastille (texte écrit en entier : le générateur de styles doit les voir). */
export const STYLE_ETIQUETTE: Record<CouleurEtiquette, string> = {
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  red: "bg-red-100 text-red-700 border-red-200",
  orange: "bg-orange-100 text-orange-700 border-orange-200",
  amber: "bg-amber-100 text-amber-800 border-amber-200",
  emerald: "bg-emerald-100 text-emerald-700 border-emerald-200",
  sky: "bg-sky-100 text-sky-700 border-sky-200",
  indigo: "bg-indigo-100 text-indigo-700 border-indigo-200",
  violet: "bg-violet-100 text-violet-700 border-violet-200",
  pink: "bg-pink-100 text-pink-700 border-pink-200",
};

export const styleEtiquette = (couleur: string | null | undefined) => STYLE_ETIQUETTE[(couleur as CouleurEtiquette) ?? "slate"] ?? STYLE_ETIQUETTE.slate;

export const schemaEtiquette = z.object({
  nom: z
    .string({ message: "Nom de l'étiquette manquant." })
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .refine((v) => v.length >= 2 && v.length <= 40, "Nom de l'étiquette : de 2 à 40 caractères."),
  couleur: z.enum(COULEURS_ETIQUETTE).default("slate"),
});

export const MAX_ETIQUETTES_CLIENT = 10;
