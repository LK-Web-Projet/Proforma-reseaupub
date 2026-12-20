'use client';

import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { calculerEcheancier, MAX_TRANCHES, refusEcheancier, TYPES_ECHEANCE, type Echeance, type TypeEcheance } from '@/lib/echeancier';
import { cn } from '@/lib/utils';

/** Modèles proposés en un clic. */
const MODELES: { label: string; tranches: Echeance[] }[] = [
  { label: '100 % à la commande', tranches: [{ libelle: 'Paiement intégral', pourcentage: 100, type: 'COMMANDE', jours: 0, dateFixe: null }] },
  {
    label: '50 % commande / 50 % fin de prestation',
    tranches: [
      { libelle: 'Acompte', pourcentage: 50, type: 'COMMANDE', jours: 0, dateFixe: null },
      { libelle: 'Solde', pourcentage: 50, type: 'FIN_PRESTATION', jours: 0, dateFixe: null },
    ],
  },
  {
    label: '50 % commande / 50 % à 30 jours',
    tranches: [
      { libelle: 'Acompte', pourcentage: 50, type: 'COMMANDE', jours: 0, dateFixe: null },
      { libelle: 'Solde', pourcentage: 50, type: 'JOURS_APRES_VALIDATION', jours: 30, dateFixe: null },
    ],
  },
  {
    label: '30 % / 40 % / 30 %',
    tranches: [
      { libelle: 'Acompte', pourcentage: 30, type: 'COMMANDE', jours: 0, dateFixe: null },
      { libelle: 'Tranche 2', pourcentage: 40, type: 'JOURS_APRES_VALIDATION', jours: 30, dateFixe: null },
      { libelle: 'Solde', pourcentage: 30, type: 'FIN_PRESTATION', jours: 0, dateFixe: null },
    ],
  },
];

/**
 * Saisie de l'échéancier de paiement d'une proforma : tranches (nom, pourcentage, échéance), modèles en
 * un clic, montant de chaque tranche d'après le total TTC. Le serveur refait les mêmes contrôles.
 * Sans total (délai de paiement habituel d'un client) : pas de montants, et pas de date fixe.
 */
export function EcheancierEditeur({
  value,
  onChange,
  totalTTC,
  devise,
  className,
}: {
  value: Echeance[];
  onChange: (e: Echeance[]) => void;
  /** Absent : délai de paiement habituel d'un client (ni montants, ni date fixe). */
  totalTTC?: number;
  devise?: string;
  className?: string;
}) {
  const avecMontants = totalTTC !== undefined;
  const types = avecMontants ? TYPES_ECHEANCE : TYPES_ECHEANCE.filter((o) => o.value !== 'DATE_FIXE');
  const maj = (i: number, champ: Partial<Echeance>) => onChange(value.map((t, j) => (j === i ? { ...t, ...champ } : t)));
  const montants = calculerEcheancier(value, { totalTTC: totalTTC ?? 0, resteAPayer: totalTTC ?? 0, statut: 'Brouillon' });
  const total = value.reduce((s, t) => s + (Number(t.pourcentage) || 0), 0);
  const refus = refusEcheancier(value);
  const ajouter = () => {
    const reste = Math.max(0, Math.round((100 - total) * 100) / 100);
    onChange([...value, { libelle: value.length === 0 ? 'Acompte' : 'Solde', pourcentage: reste || 0, type: 'FIN_PRESTATION', jours: 0, dateFixe: null }]);
  };

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-wrap gap-1.5">
        {MODELES.map((m) => (
          <Button key={m.label} type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange(m.tranches.map((t) => ({ ...t })))}>
            {m.label}
          </Button>
        ))}
      </div>

      <div className="space-y-2">
        {value.map((t, i) => (
          <div key={i} className="grid grid-cols-12 items-center gap-2 rounded-lg border bg-white p-2">
            <Input
              aria-label={`Nom de la tranche ${i + 1}`}
              className="col-span-12 h-8 sm:col-span-3"
              value={t.libelle}
              onChange={(e) => maj(i, { libelle: e.target.value })}
              placeholder="Acompte, Solde…"
            />
            <div className="col-span-4 flex items-center gap-1 sm:col-span-2">
              <Input
                aria-label={`Pourcentage de la tranche ${i + 1}`}
                type="number"
                min={0}
                max={100}
                step="0.01"
                className="h-8 text-right"
                value={Number.isFinite(t.pourcentage) ? t.pourcentage : ''}
                onChange={(e) => maj(i, { pourcentage: e.target.value === '' ? NaN : Number(e.target.value) })}
              />
              <span className="text-xs text-muted-foreground">%</span>
            </div>
            <div className="col-span-8 sm:col-span-3">
              <Select value={t.type} onValueChange={(v) => maj(i, { type: v as TypeEcheance, dateFixe: v === 'DATE_FIXE' ? t.dateFixe : null })}>
                <SelectTrigger aria-label={`Échéance de la tranche ${i + 1}`} className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {types.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className={cn('col-span-6', avecMontants ? 'sm:col-span-2' : 'sm:col-span-3')}>
              {t.type === 'DATE_FIXE' ? (
                <Input aria-label={`Date de la tranche ${i + 1}`} type="date" className="h-8 text-xs" value={t.dateFixe ?? ''} onChange={(e) => maj(i, { dateFixe: e.target.value || null })} />
              ) : t.type === 'COMMANDE' ? (
                <span className="text-xs text-muted-foreground">dès la validation</span>
              ) : (
                <div className="flex items-center gap-1">
                  <Input
                    aria-label={`Jours de la tranche ${i + 1}`}
                    type="number"
                    min={0}
                    max={365}
                    className="h-8 w-16 text-right"
                    value={t.jours}
                    onChange={(e) => maj(i, { jours: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                  />
                  <span className="text-xs text-muted-foreground">jours</span>
                </div>
              )}
            </div>
            {avecMontants ? (
              <span className="col-span-4 text-right text-xs font-semibold tabular-nums sm:col-span-1">
                {Number.isFinite(montants[i]?.montant) ? montants[i].montant.toLocaleString('fr-FR') : '—'}
              </span>
            ) : (
              <span className="col-span-4 sm:hidden" />
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="col-span-2 h-8 w-8 justify-self-end text-red-500 sm:col-span-1"
              aria-label={`Retirer la tranche ${i + 1}`}
              disabled={value.length <= 1}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={ajouter} disabled={value.length >= MAX_TRANCHES}>
          <Plus className="mr-1 h-3.5 w-3.5" /> Ajouter une tranche
        </Button>
        <span className={cn('font-semibold', Math.abs(total - 100) > 0.01 ? 'text-red-600' : 'text-green-700')}>
          Total : {Math.round(total * 100) / 100} %{devise ? ` · ${devise}` : ''}
        </span>
      </div>
      {refus && <p className="text-xs font-medium text-red-600">{refus}</p>}
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <CalendarClock className="h-3 w-3" /> « Fin de prestation » : la date se saisit sur la fiche quand la prestation est terminée (rapport d&apos;exécution).
      </p>
    </div>
  );
}
