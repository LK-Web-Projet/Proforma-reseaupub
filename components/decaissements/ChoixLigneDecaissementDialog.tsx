'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ChevronRight } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ChoixAvecRecherche } from '@/components/decaissements/ChoixAvecRecherche';
import type { BudgetDemandable, LigneDemandable } from '@/lib/decaissements/lignesDemandables';
import { cn } from '@/lib/utils';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

/**
 * Bouton « Décaissement sur budget » de la page Décaissements (ajout du 01/01/2027) : choisir le
 * budget puis la ligne, sans ouvrir la fiche du budget. La demande elle-même se remplit ensuite dans
 * la fenêtre habituelle (DemandeDecaissementDialog).
 */
export function ChoixLigneDecaissementDialog({
  ouvert,
  onClose,
  onChoisie,
}: {
  ouvert: boolean;
  onClose: () => void;
  onChoisie: (ligne: LigneDemandable) => void;
}) {
  const [budgets, setBudgets] = useState<BudgetDemandable[] | null>(null);
  const [budgetId, setBudgetId] = useState('');

  useEffect(() => {
    if (!ouvert) return;
    setBudgets(null);
    setBudgetId('');
    fetch('/api/decaissements/options?lignes=1')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((o: { budgets: BudgetDemandable[] }) => {
        setBudgets(o.budgets);
        // Un seul budget possible : choisi d'office.
        if (o.budgets.length === 1) setBudgetId(o.budgets[0].id);
      })
      .catch(() => {
        setBudgets([]);
        toast.error('Impossible de charger vos budgets.');
      });
  }, [ouvert]);

  const budget = budgets?.find((b) => b.id === budgetId);

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Décaissement sur budget</DialogTitle>
          <DialogDescription>Choisissez le budget, puis la ligne à décaisser.</DialogDescription>
        </DialogHeader>

        {budgets === null ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p>
        ) : budgets.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Aucun budget ouvert où vous pouvez demander un décaissement. Il faut être du département de la ligne, ou avoir demandé le budget.
          </p>
        ) : (
          <div className="space-y-3">
            <ChoixAvecRecherche
              options={budgets.map((b) => ({ value: b.id, label: b.libelle }))}
              valeur={budgetId}
              onChange={setBudgetId}
              placeholder="Choisir un budget"
              vide="Aucun budget trouvé."
            />
            {budget && (
              <div className="max-h-[50vh] divide-y overflow-y-auto rounded-md border">
                {budget.lignes.map((l) => {
                  const epuisee = l.reste <= 0;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      disabled={epuisee}
                      onClick={() => onChoisie(l)}
                      title={epuisee ? 'Plus rien de disponible sur la ligne (déjà dépensé ou réservé)' : undefined}
                      className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm', epuisee ? 'cursor-not-allowed opacity-50' : 'hover:bg-muted')}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-words">{l.designation}</span>
                        {l.departement && <span className="block text-xs text-muted-foreground">{l.departement}</span>}
                      </span>
                      <span className="shrink-0 text-right text-xs">
                        <span className="block text-muted-foreground">Disponible</span>
                        <span className="font-semibold tabular-nums">{fcfa(l.reste)}</span>
                      </span>
                      {!epuisee && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
