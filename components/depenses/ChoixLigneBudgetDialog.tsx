'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ExternalLink, Search, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { CommandeDeLigne } from '@/components/budget/BudgetDepenseDialog';
import { categorieLabel, typeBudgetLabel } from '@/lib/budgetTypes';
import { correspondRecherche, texteRecherche } from '@/lib/campagneProforma';
import { cn } from '@/lib/utils';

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
  /** Ancien moyen du budget (null pour les budgets saisis depuis le 2026-12-31). */
  modePaiement: string | null;
  depensable: boolean;
  /** Pourquoi le budget n'accepte pas de dépense (non validé, clôturé, budget signé manquant). */
  motif?: string | null;
  /** Objet du budget (contexte saisi par le demandeur). */
  contexte?: string | null;
  lignes: LigneDepenseOption[];
}

const fcfa = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(n);

/**
 * Dépense sur une ligne de budget (fiche proforma d'une campagne qui a un budget, journal de caisse) :
 * on choisit d'abord la ligne payée, la dépense est ensuite saisie comme depuis la fiche budget.
 * Les budgets sont des listes repliables (dépliées d'office s'il n'y en a qu'un, ou pendant une
 * recherche) ; la recherche porte sur le numéro, le type, l'objet du budget et ses lignes.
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
        {/* Monté à chaque ouverture : recherche et budgets dépliés repartent de zéro. */}
        <ListeBudgets budgets={budgets} onChoisir={onChoisir} />
      </DialogContent>
    </Dialog>
  );
}

function ListeBudgets({ budgets, onChoisir }: { budgets: BudgetDepenseOption[]; onChoisir: (budget: BudgetDepenseOption, ligne: LigneDepenseOption) => void }) {
  const [recherche, setRecherche] = useState('');
  const [ouverts, setOuverts] = useState<Set<string>>(() => new Set(budgets.length === 1 ? [budgets[0].id] : []));
  const enRecherche = recherche.trim().length > 0;

  // Budgets et lignes qui correspondent à la recherche : un budget trouvé garde toutes ses lignes,
  // sinon seules ses lignes trouvées restent.
  const visibles = useMemo(() => {
    if (!enRecherche) return budgets.map((b) => ({ budget: b, lignes: b.lignes }));
    return budgets.flatMap((b) => {
      const texteBudget = texteRecherche(`budget ${b.numero}`, b.type ? typeBudgetLabel(b.type) : null, b.contexte);
      if (correspondRecherche(texteBudget, recherche)) return [{ budget: b, lignes: b.lignes }];
      const lignes = b.lignes.filter((l) =>
        correspondRecherche(texteRecherche(texteBudget, l.designation, l.categorie ? categorieLabel(l.categorie) : null), recherche)
      );
      return lignes.length > 0 ? [{ budget: b, lignes }] : [];
    });
  }, [budgets, recherche, enRecherche]);

  const basculer = (id: string) =>
    setOuverts((avant) => {
      const s = new Set(avant);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  return (
    <>
      {budgets.length > 1 && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher un budget ou une ligne (numéro, objet, désignation, catégorie)…"
            className="pl-9"
            autoFocus
          />
        </div>
      )}
      <DialogBody className="space-y-2">
        {budgets.length === 0 && <p className="text-sm text-muted-foreground">Aucun budget validé à dépenser.</p>}
        {budgets.length > 0 && visibles.length === 0 && (
          <p className="text-sm text-muted-foreground">Aucun budget ni aucune ligne ne correspond à « {recherche.trim()} ».</p>
        )}
        {visibles.map(({ budget: b, lignes }) => {
          const ouvert = enRecherche || ouverts.has(b.id);
          const resteTotal = b.lignes.reduce((s, l) => s + Math.max(l.reste, 0), 0);
          return (
            <div key={b.id} className={cn('rounded-lg border', ouvert && 'border-primary/40')}>
              <div className="flex items-center gap-2 pr-2">
                <button
                  type="button"
                  onClick={() => basculer(b.id)}
                  disabled={enRecherche}
                  aria-expanded={ouvert}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
                >
                  <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', !ouvert && '-rotate-90')} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                      Budget {b.numero}
                      {b.type && <span className="text-xs font-normal text-muted-foreground">{typeBudgetLabel(b.type)}</span>}
                      {!b.depensable && <span className="text-xs font-medium text-red-700">aucune dépense possible</span>}
                    </p>
                    {b.contexte && (
                      <p className="truncate text-xs text-muted-foreground" title={b.contexte}>
                        {b.contexte}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted-foreground">
                    <p>
                      {b.lignes.length} ligne{b.lignes.length > 1 ? 's' : ''}
                    </p>
                    {b.depensable && <p className="font-medium text-foreground">reste {fcfa(resteTotal)}</p>}
                  </div>
                </button>
                <Link
                  href={`/budget/demandes/${b.id}`}
                  className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-primary"
                  title={`Ouvrir la fiche du budget ${b.numero}`}
                  aria-label={`Ouvrir la fiche du budget ${b.numero}`}
                >
                  <ExternalLink className="h-4 w-4" />
                </Link>
              </div>

              {ouvert && (
                <div className="space-y-2 border-t px-3 py-2.5">
                  {!b.depensable && <p className="text-xs text-red-700">{b.motif ?? 'Budget pas encore validé ou clôturé.'}</p>}
                  {b.depensable && b.lignes.length === 0 && <p className="text-xs text-muted-foreground">Aucune ligne accordée.</p>}
                  {lignes.map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="line-clamp-2 break-words font-medium" title={l.designation}>
                          {l.designation}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Reste {fcfa(l.reste)}
                          {l.categorie !== undefined ? ` · ${categorieLabel(l.categorie)}` : ''}
                          {l.commandes.length > 0 ? ` · ${l.commandes.length} bon(s) de commande` : ''}
                        </p>
                      </div>
                      <Button size="sm" className="shrink-0" disabled={l.reste <= 0} onClick={() => onChoisir(b, l)}>
                        Dépense
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </DialogBody>
    </>
  );
}
