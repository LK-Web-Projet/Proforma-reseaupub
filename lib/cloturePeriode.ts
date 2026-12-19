import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

/**
 * Clôture de période (Finance → Clôture) : aucune écriture de caisse datée du jour de clôture ou d'avant
 * ne peut être ajoutée. La dernière ligne de VerrouillagePeriode fait foi ; les précédentes gardent
 * l'historique (qui a clôturé ou rouvert, quand, pourquoi).
 */
export async function clotureEnCours(db: Db) {
  return db.verrouillagePeriode.findFirst({ orderBy: { id: "desc" } });
}

/** Jour (AAAA-MM-JJ) d'une date de clôture ou d'opération, à l'heure du Bénin (UTC+1, sans heure d'été). */
export function jourBenin(d: Date): string {
  return new Date(d.getTime() + 3600_000).toISOString().slice(0, 10);
}

/** Message de refus si la date tombe dans une période clôturée, sinon null. */
export function refusPeriodeClose(dateOperation: Date, dateVerrouillage: Date | null | undefined): string | null {
  if (!dateVerrouillage) return null;
  if (jourBenin(dateOperation) > jourBenin(dateVerrouillage)) return null;
  const jour = dateVerrouillage.toLocaleDateString("fr-FR", { timeZone: "UTC" });
  return `Période clôturée : aucune opération de caisse ne peut porter une date antérieure ou égale au ${jour}. Choisissez une date plus récente, ou demandez la réouverture de la période.`;
}
