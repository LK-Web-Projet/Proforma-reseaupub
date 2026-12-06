'use client';

import { ChevronRight, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';

const fcfa = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(n);

/**
 * Journal de caisse : accès direct à la saisie d'une dépense hors budget (droit « Saisir au journal
 * de caisse »), sans passer par les questions de « Nouvelle opération ». Rappelle ce qui a déjà été
 * saisi ainsi ce mois-ci.
 */
export function DepenseHorsBudgetCard({ onClick, ceMois }: { onClick: () => void; ceMois: { nb: number; total: number } | null }) {
  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className="mb-4 flex cursor-pointer items-center gap-4 border-l-4 border-l-red-500 px-4 py-3 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="rounded-xl bg-red-100 p-3 text-red-700">
        <Wallet className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Dépense hors budget</p>
        <p className="text-sm text-muted-foreground">
          Sortie de caisse sans campagne ni budget : libellé, montant, catégorie, justificatif.
          {ceMois && ceMois.nb > 0 && (
            <span className="block text-xs">
              Ce mois-ci : {ceMois.nb} dépense(s) hors budget · {fcfa(ceMois.total)}
            </span>
          )}
        </p>
      </div>
      <span className="hidden items-center gap-1 whitespace-nowrap text-sm font-medium text-primary sm:inline-flex">
        Enregistrer <ChevronRight className="h-4 w-4" />
      </span>
    </Card>
  );
}
