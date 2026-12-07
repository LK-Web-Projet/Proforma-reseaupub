'use client';

import Link from 'next/link';
import { Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { CommandeDeLigne } from '@/components/budget/BudgetDepenseDialog';
import { categorieLabel, typeBudgetLabel } from '@/lib/budgetTypes';

export interface LigneDepenseOption {
  id: string;
  designation: string;
  modePaiement: string | null;
  reste: number;
  commandes: CommandeDeLigne[];
  categorie?: string | null;
}

export interface BudgetDepenseOption {
  id: string;
  numero: string;
  /** Type du budget (MENSUEL, CAMPAGNE…). */
  type?: string;
  statut: string;
  modePaiement: string;
  depensable: boolean;
  /** Pourquoi le budget n'accepte pas de dépense (non validé, clôturé, budget signé manquant). */
  motif?: string | null;
  /** Objet du budget (contexte saisi par le demandeur). */
  contexte?: string | null;
  lignes: LigneDepenseOption[];
}

const fcfa = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(n);

/**
 * Dépense depuis la fiche proforma d'une campagne QUI A UN BUDGET : on choisit d'abord la ligne de
 * budget payée (la dépense sera ensuite saisie comme depuis la fiche budget — même opération).
 */
export function ChoixLigneBudgetDialog({
  open,
  budgets,
  onClose,
  onChoisir,
  description,
}: {
  open: boolean;
  budgets: BudgetDepenseOption[];
  onClose: () => void;
  onChoisir: (budget: BudgetDepenseOption, ligne: LigneDepenseOption) => void;
  /** Texte d'explication (par défaut : dépense d'une campagne qui a un budget). */
  description?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Wallet className="h-5 w-5" /> Sur quelle ligne de budget ?</DialogTitle>
          <DialogDescription>
            {description ??
              'Cette campagne a un budget : chaque dépense est enregistrée sur une de ses lignes accordées (caisse, budget, proforma et bon de commande sont mis à jour ensemble).'}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {budgets.length === 0 && <p className="text-sm text-muted-foreground">Aucun budget validé à dépenser.</p>}
          {budgets.map((b) => (
            <div key={b.id} className="space-y-2">
              <div className="flex items-center justify-between">
                <Link href={`/budget/demandes/${b.id}`} className="text-sm font-semibold text-primary hover:underline">Budget {b.numero}</Link>
                {!b.depensable && <span className="text-xs text-red-700">aucune dépense possible</span>}
              </div>
              {(b.type || b.contexte) && (
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {[b.type ? typeBudgetLabel(b.type) : null, b.contexte].filter(Boolean).join(' — ')}
                </p>
              )}
              {!b.depensable && <p className="text-xs text-red-700">{b.motif ?? "Budget pas encore validé ou clôturé."}</p>}
              {b.depensable && b.lignes.length === 0 && <p className="text-xs text-muted-foreground">Aucune ligne accordée.</p>}
              {b.lignes.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium break-words line-clamp-2" title={l.designation}>{l.designation}</p>
                    <p className="text-xs text-muted-foreground">
                      Reste {fcfa(l.reste)}
                      {l.categorie !== undefined ? ` · ${categorieLabel(l.categorie)}` : ''}
                      {l.commandes.length > 0 ? ` · ${l.commandes.length} bon(s) de commande` : ''}
                    </p>
                  </div>
                  <Button size="sm" className="shrink-0" disabled={l.reste <= 0} onClick={() => onChoisir(b, l)}>Dépense</Button>
                </div>
              ))}
            </div>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
