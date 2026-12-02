'use client';

import { Fragment, type ReactNode } from 'react';
import { CalendarClock, ChevronRight, MessageSquare } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { TableCell, TableRow } from '@/components/ui/table';
import { BudgetProgressBar } from '@/components/budget/BudgetProgressBar';
import { modificationDemandee } from '@/lib/budgetDiscussionPrefixes';
import { etatDelaiLigne } from '@/lib/budgetDelai';
import { totauxLignesBudget, type CategorieGroupee } from '@/lib/budgetTypes';
import { SANS_DEPARTEMENT } from '@/lib/departements';
import { cn } from '@/lib/utils';

const formatMontant = (value: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF' }).format(value);

/** Ligne de budget avec son suivi (fiche du budget). */
interface LigneSuivie {
  id: string;
  statutValidation: string;
  demandeLigne: number;
  prevu: number;
  depassementApprouve: number;
  plafond: number;
  consomme: number;
  reste: number;
  depassementEnAttente: boolean;
  aSigner?: boolean;
  dateLimite: string | null;
  departement: { nom: string } | null;
  commentaires: Parameters<typeof modificationDemandee>[0];
  /** Messages des autres pas encore lus par ce compte. */
  nonLus?: number;
}

/**
 * Lignes d'un budget rangées par catégorie : une rangée par catégorie (totaux et ce qui reste à
 * traiter), à déplier pour voir et décider ses lignes une par une. Le regroupement ne sert qu'à
 * l'affichage : chaque ligne garde son montant accordé, ses dépenses et son reste. Les totaux ne
 * portent que sur les lignes reçues (vue partielle : celles que le compte voit).
 */
export function BudgetCategoriesRows<L extends LigneSuivie>({
  groupes,
  estOuverte,
  onBasculer,
  avecActions,
  peutDecider,
  enValidation,
  delaisActifs,
  renderLigne,
}: {
  groupes: CategorieGroupee<L>[];
  estOuverte: (cle: string) => boolean;
  onBasculer: (cle: string) => void;
  /** La dernière colonne (« Action ») est affichée. */
  avecActions: boolean;
  peutDecider: boolean;
  enValidation: boolean;
  delaisActifs: boolean;
  /** Ligne repliée (`visible` faux) : à masquer sans la retirer, pour garder un commentaire en cours de saisie. */
  renderLigne: (ligne: L, visible: boolean) => ReactNode;
}) {
  const maintenant = new Date();
  return groupes.map((g) => {
    const ouverte = estOuverte(g.cle);
    const t = totauxLignesBudget(g.lignes);
    const nb = (statut: string) => g.lignes.filter((l) => l.statutValidation === statut).length;
    const enAttente = enValidation ? nb('EN_ATTENTE') : 0;
    const aCorriger = enValidation ? nb('A_CORRIGER') : 0;
    const retirees = nb('RETIREE');
    const aSigner = g.lignes.filter((l) => l.aSigner).length;
    const modifications = enValidation ? g.lignes.filter((l) => l.statutValidation === 'EN_ATTENTE' && modificationDemandee(l.commentaires)).length : 0;
    const enRetard = g.lignes.filter((l) => etatDelaiLigne(l, delaisActifs, maintenant) === 'DEPASSE').length;
    const proches = g.lignes.filter((l) => etatDelaiLigne(l, delaisActifs, maintenant) === 'PROCHE').length;
    const messages = g.lignes.reduce((s, l) => s + l.commentaires.length, 0);
    const nonLus = g.lignes.reduce((s, l) => s + (l.nonLus ?? 0), 0);
    const departements = [...new Set(g.lignes.filter((l) => l.statutValidation !== 'RETIREE').map((l) => l.departement?.nom ?? SANS_DEPARTEMENT))].join(', ');

    return (
      <Fragment key={g.cle}>
        <TableRow
          id={`categorie-${g.cle}`}
          className="cursor-pointer border-t border-indigo-100 bg-indigo-50/60 hover:bg-indigo-100/60"
          onClick={() => onBasculer(g.cle)}
        >
          <TableCell className="pl-3 whitespace-normal">
            <div className="flex gap-1.5">
              <ChevronRight className={cn('mt-0.5 h-4 w-4 shrink-0 text-indigo-900 transition-transform', ouverte && 'rotate-90')} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Le clic remonte à la rangée : c'est elle qui déplie ou replie. */}
                  <button type="button" aria-expanded={ouverte} className="rounded text-left font-semibold text-indigo-900">
                    {g.label}
                  </button>
                  <span className="text-xs text-muted-foreground">
                    {t.nbLignes} ligne{t.nbLignes > 1 ? 's' : ''}
                    {retirees > 0 ? ` · ${retirees} retirée${retirees > 1 ? 's' : ''}` : ''}
                  </span>
                  {enAttente > 0 && (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium border-slate-300 bg-white text-slate-700">
                      {enAttente} {peutDecider ? 'à valider' : 'en attente'}
                    </Badge>
                  )}
                  {aCorriger > 0 && (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium border-amber-300 bg-amber-50 text-amber-800">{aCorriger} à corriger</Badge>
                  )}
                  {enValidation && t.nbLignes > 0 && enAttente + aCorriger === 0 && (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium border-green-200 bg-green-50 text-green-700">
                      {t.nbLignes > 1 ? 'Toutes accordées' : 'Accordée'}
                    </Badge>
                  )}
                  {modifications > 0 && (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium border-amber-300 bg-amber-50 text-amber-800">Modification demandée</Badge>
                  )}
                  {aSigner > 0 && (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-medium border-red-300 bg-red-50 text-red-700">Budget signé à joindre</Badge>
                  )}
                  {enRetard + proches > 0 && (
                    <Badge
                      variant="outline"
                      className={cn('h-5 px-1.5 gap-1 text-[10px] font-medium', enRetard > 0 ? 'border-red-300 bg-red-50 text-red-700' : 'border-amber-300 bg-amber-50 text-amber-800')}
                    >
                      <CalendarClock className="h-3 w-3" /> {enRetard > 0 ? 'Délai dépassé' : 'Délai proche'}
                    </Badge>
                  )}
                  {messages > 0 && (
                    <Badge
                      variant={nonLus > 0 ? 'outline' : 'secondary'}
                      className={cn('h-5 px-1.5 gap-1 text-[10px]', nonLus > 0 && 'border-red-300 bg-red-50 text-red-700 font-medium')}
                      title={nonLus > 0 ? `${nonLus} message(s) non lu(s) sur les lignes de cette catégorie` : 'Messages sur les lignes de cette catégorie'}
                    >
                      <MessageSquare className="h-3 w-3" /> {messages}
                      {nonLus > 0 && (
                        <span className="ml-0.5 rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-4 text-white">
                          {nonLus} nouveau{nonLus > 1 ? 'x' : ''}
                        </span>
                      )}
                    </Badge>
                  )}
                </div>
                {departements && <p className="text-xs text-muted-foreground">{departements}</p>}
              </div>
            </div>
          </TableCell>
          <TableCell className="text-right font-semibold">{formatMontant(t.demande)}</TableCell>
          <TableCell className="text-right font-semibold">
            {t.nbAccordees > 0 ? formatMontant(t.accorde) : <span className="font-normal text-muted-foreground">—</span>}
            {t.depassement > 0 && <p className="text-xs font-normal text-orange-700">+ {formatMontant(t.depassement)}</p>}
          </TableCell>
          <TableCell className="text-right font-semibold">{formatMontant(t.consomme)}</TableCell>
          <TableCell className="text-right font-semibold" title="Somme de ce qui reste sur chaque ligne : une ligne ne peut pas utiliser le reste d'une autre">
            {formatMontant(t.reste)}
          </TableCell>
          <TableCell>
            <BudgetProgressBar consomme={t.consomme} prevu={t.plafond} compact />
            {g.lignes.some((l) => l.depassementEnAttente) && <p className="text-[10px] text-orange-700 mt-1">Dépassement en attente</p>}
          </TableCell>
          {avecActions && <TableCell />}
        </TableRow>
        {g.lignes.map((l) => renderLigne(l, ouverte))}
      </Fragment>
    );
  });
}
