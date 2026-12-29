/**
 * Fausse base de données pour les tests : juste ce que les fonctions testées appellent, sans
 * connexion. Chaque test décrit l'état de départ (caisse, clôture, consommé d'une ligne…) et relit
 * ensuite ce qui a été écrit.
 */
import type { Prisma } from "@prisma/client";

export interface EtatCaisse {
  caisse?: { id: number; name: string; balance: number } | null;
  /** Date de la dernière clôture de période, ou null. */
  dateVerrouillage?: Date | null;
}

export function fausseBaseCaisse(etat: EtatCaisse) {
  const ecritures: Record<string, unknown>[] = [];
  const majCaisse: { id: number; balance: number }[] = [];
  const caisse = etat.caisse === undefined ? { id: 1, name: "Caisse principale", balance: 100_000 } : etat.caisse;

  const tx = {
    // SELECT … FOR UPDATE de lockCashRegister
    $queryRaw: async () => (caisse ? [{ ...caisse }] : []),
    verrouillagePeriode: {
      findFirst: async () => (etat.dateVerrouillage ? { id: 1, dateVerrouillage: etat.dateVerrouillage } : null),
    },
    user: { findUnique: async () => null },
    cashJournal: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const e = { id: ecritures.length + 1, ...data };
        ecritures.push(e);
        return e;
      },
    },
    cashRegister: {
      update: async ({ where, data }: { where: { id: number }; data: { balance: number } }) => {
        majCaisse.push({ id: where.id, balance: data.balance });
        if (caisse) caisse.balance = data.balance;
        return { ...caisse };
      },
    },
  };

  return { tx: tx as unknown as Prisma.TransactionClient, ecritures, majCaisse };
}

/** Fausse base pour le calcul du disponible d'une ligne de budget (getLigneDisponible). */
export function fausseBaseLigne(etat: { consomme: number | null; depassementsApprouves: number | null; reserve?: number | null }) {
  const tx = {
    budgetDepense: { aggregate: async () => ({ _sum: { montant: etat.consomme } }) },
    budgetDepassement: { aggregate: async () => ({ _sum: { montant: etat.depassementsApprouves } }) },
    // Décaissements demandés ou à payer (montant réservé sur la ligne).
    decaissementBudget: { aggregate: async () => ({ _sum: { montant: etat.reserve ?? null } }) },
  };
  return tx as unknown as Prisma.TransactionClient;
}
