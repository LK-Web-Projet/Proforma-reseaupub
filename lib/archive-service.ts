import { prisma } from './prisma';
import { jourBenin } from './cloturePeriode';
import { journaliserProforma } from './proformaHistoriqueServeur';
import { libelleStatutProforma } from './proformaHistorique';
import { DUREE_VALIDITE_JOURS, libelleJour, lireJour, STATUTS_EN_ATTENTE_CLIENT, validiteEffective } from './validiteProforma';

/**
 * Archivage automatique des proformas expirées : une proforma Brouillon ou Envoyée dont la date de
 * validité est passée est archivée, avec une ligne dans son historique (motif « expirée sans
 * réponse ») et le motif de perte « Sans réponse du client ». Lancé au plus une fois par heure depuis app/layout.tsx.
 */
export async function archiveOldInvoices() {
  const aujourdhui = lireJour(jourBenin(new Date()))!;
  const creeesAvant = new Date(aujourdhui.getTime() - DUREE_VALIDITE_JOURS * 86_400_000);
  const statuts = [...STATUTS_EN_ATTENTE_CLIENT];

  try {
    const expirees = await prisma.invoice.findMany({
      where: {
        statut: { in: statuts },
        OR: [{ dateValidite: { lt: aujourdhui } }, { dateValidite: null, dateCreation: { lt: creeesAvant } }],
      },
      select: { id: true, statut: true, dateValidite: true, dateCreation: true },
    });

    let archivees = 0;
    for (const p of expirees) {
      const validite = validiteEffective(p);
      await prisma.$transaction(async (tx) => {
        // Seulement si personne ne l'a validée ou prolongée entre-temps.
        const { count } = await tx.invoice.updateMany({
          where: { id: p.id, statut: { in: statuts }, OR: [{ dateValidite: { lt: aujourdhui } }, { dateValidite: null }] },
          // Motif de perte « Sans réponse du client » (lib/motifPerte.ts).
          data: {
            statut: 'Archiver',
            motifPerte: 'SANS_REPONSE',
            motifPerteDetail: `Offre expirée le ${libelleJour(validite)} sans réponse (archivage automatique)`,
            perteLe: new Date(),
            perteParNom: 'Archivage automatique',
          },
        });
        if (count === 0) return;
        archivees++;
        await journaliserProforma(
          tx,
          p.id,
          'STATUT',
          `Statut : ${libelleStatutProforma(p.statut)} → Archivée (offre expirée le ${libelleJour(validite)} sans réponse du client)`,
          { email: null, nom: 'Archivage automatique' },
          { ancien: p.statut, nouveau: 'Archiver', motif: 'EXPIREE', motifPerte: 'SANS_REPONSE', validite: jourBenin(validite) }
        );
      });
    }

    if (archivees > 0) {
      console.log(`[Archivage Auto] ${archivees} proforma(s) expirée(s) archivée(s).`);
    }
    return archivees;
  } catch (error) {
    console.error('[Archivage Auto] Erreur :', error);
    throw error;
  }
}

// Permet l'exécution directe via `ts-node` ou `tsx`
if (require.main === module) {
  archiveOldInvoices()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
