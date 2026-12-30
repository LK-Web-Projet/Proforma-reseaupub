/**
 * Décaissements (docs/plan-decaissements-budget.md) : quelles demandes chaque onglet de la page
 * montre à un compte. Pur (sans accès à la base) : renvoie le filtre Prisma, testé à part.
 */
import type { Prisma } from "@prisma/client";
import { ongletsVisibles, suitTout, type CompteDecaissement, type OngletDecaissement } from "@/lib/decaissements/regles";

const memeEmail = (email: string) => ({ equals: email.trim(), mode: "insensitive" as const });

/**
 * Filtre de l'onglet pour ce compte, ou null s'il ne voit pas cet onglet. « Preuve attendue » et
 * « En retard » partagent le même filtre (payées) : le partage se fait ensuite selon le délai.
 * Une personne autorisée sur une caisse ne voit que ce qui est envoyé à ses caisses (et ce qu'elle a
 * payé) ; le comptable et la direction voient tout.
 */
export function filtreOnglet(onglet: OngletDecaissement, c: CompteDecaissement): Prisma.DecaissementBudgetWhereInput | null {
  if (!ongletsVisibles(c).includes(onglet)) return null;
  const toutVoir = suitTout(c);
  const sesCaisses = { cashRegisterId: { in: [...c.caissesPayees] } };
  switch (onglet) {
    case "mes":
      return { demandeParEmail: memeEmail(c.email) };
    case "a-valider":
      return { statut: "A_VALIDER" };
    case "a-orienter":
      return { statut: "DEMANDEE" };
    case "a-payer":
      return toutVoir ? { statut: "A_PAYER" } : { statut: "A_PAYER", ...sesCaisses };
    case "preuve-attendue":
    case "en-retard":
      return toutVoir ? { statut: "PAYEE" } : { statut: "PAYEE", OR: [sesCaisses, { payeParEmail: memeEmail(c.email) }] };
    case "historique":
      return {};
  }
}
