import { z } from "zod";

/**
 * Relances d'un devis sans réponse, en plusieurs temps (CRM, étape 3) : une suite d'étapes « J+3 : appeler,
 * J+7 : relancer, J+14 : dernière relance et prévenir la direction commerciale ». Chaque étape crée une
 * activité pour le commercial, une seule fois par proforma ; les jours comptent depuis l'envoi du devis.
 * Calculs purs (écran et serveur) ; la création est dans lib/crmTachesServeur.ts.
 */

export const TYPES_RELANCE = ["APPEL", "RELANCE", "EMAIL", "WHATSAPP", "VISITE"] as const;
export type TypeRelance = (typeof TYPES_RELANCE)[number];

export interface EtapeRelance {
  /** Jours depuis l'envoi du devis. */
  jours: number;
  type: TypeRelance;
  objet: string;
  /** Prévenir aussi la direction commerciale (droit « rapports de toute l'équipe »). */
  alerter: boolean;
}

export const MAX_ETAPES_RELANCE = 6;

export const SEQUENCE_DEFAUT: EtapeRelance[] = [
  { jours: 3, type: "APPEL", objet: "Appeler : le devis est-il bien arrivé ? Des questions ?", alerter: false },
  { jours: 7, type: "RELANCE", objet: "Relancer le devis", alerter: false },
  { jours: 14, type: "RELANCE", objet: "Dernière relance : décision attendue", alerter: true },
];

export const schemaEtapeRelance = z.object({
  jours: z.number().int("Nombre de jours entier.").min(1, "Au moins 1 jour.").max(120, "Au plus 120 jours."),
  type: z.enum(TYPES_RELANCE),
  objet: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length >= 3 && v.length <= 150, "Objet de la relance : de 3 à 150 caractères."),
  alerter: z.boolean().default(false),
});

export const schemaSequenceRelance = z
  .array(schemaEtapeRelance)
  .min(1, "Au moins une relance.")
  .max(MAX_ETAPES_RELANCE, `Au plus ${MAX_ETAPES_RELANCE} relances.`)
  .refine((l) => l.every((e, i) => i === 0 || e.jours > l[i - 1].jours), "Les jours doivent augmenter d'une relance à la suivante.");

/** Suite lue en base ; la suite par défaut si elle est vide ou abîmée. */
export function lireSequence(v: unknown): EtapeRelance[] {
  const lu = schemaSequenceRelance.safeParse(v);
  return lu.success ? lu.data : SEQUENCE_DEFAUT;
}

/**
 * Étape à créer maintenant pour un devis sans réponse depuis `joursSansReponse` jours, sachant les étapes
 * déjà créées (numéros 1, 2…). On ne crée que la plus avancée des étapes échues, et jamais une étape
 * antérieure à une déjà créée (si la minuterie s'est arrêtée quelques jours, on ne rattrape pas toutes
 * les relances d'un coup). Renvoie l'index (0…) de l'étape, ou null.
 */
export function etapeDue(joursSansReponse: number, sequence: EtapeRelance[], dejaCreees: number[]): number | null {
  const derniere = dejaCreees.length ? Math.max(...dejaCreees) : 0;
  let due: number | null = null;
  sequence.forEach((e, i) => {
    if (e.jours <= joursSansReponse && i + 1 > derniere) due = i;
  });
  return due;
}

/** Libellé court : « Relance 2/3 ». */
export const libelleEtapeRelance = (numero: number, total: number) => `Relance ${numero}/${total}`;
