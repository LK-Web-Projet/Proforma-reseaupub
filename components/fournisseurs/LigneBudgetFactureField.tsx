'use client';

import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { AlertTriangle } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { categorieLabel, typeBudgetLabel } from '@/lib/budgetTypes';
import type { BudgetPourFacture } from '@/lib/commandeFournisseurSuivi';

const AUCUN = '__aucun__';
const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n)} F`;

const STATUTS: Record<string, string> = {
  VALIDEE: 'validé',
  VALIDATION_PARTIELLE: 'validé partiellement',
  EN_COURS: 'en cours',
};

function libelleBudget(b: BudgetPourFacture) {
  const periode = b.periodeMois ? ` ${format(new Date(b.periodeMois), 'MMMM yyyy', { locale: fr })}` : '';
  return `${b.numero} · ${typeBudgetLabel(b.type)}${periode} · ${STATUTS[b.statut] ?? b.statut}`;
}

/**
 * Facture d'un prestataire interne / externe sans bon de commande : budget qui la paie, puis sa ligne.
 * Tous les budgets validés (entièrement ou partiellement) et ouverts ; seulement leurs lignes
 * accordées, avec ce qui reste à engager. Une ligne trop juste pour la facture est désactivée.
 * « Aucun » : la facture sera payée par la caisse seule, sans toucher un budget.
 */
export function LigneBudgetFactureField({
  montant,
  value,
  onChange,
  onBudgetChoisi,
}: {
  montant: number;
  value: string;
  onChange: (ligneBudgetId: string) => void;
  /** Un budget est choisi (sa ligne est alors obligatoire). */
  onBudgetChoisi?: (choisi: boolean) => void;
}) {
  const [budgets, setBudgets] = useState<BudgetPourFacture[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [budgetId, setBudgetId] = useState('');

  useEffect(() => {
    let annule = false;
    fetch('/api/factures-fournisseurs/lignes-budget')
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((d: BudgetPourFacture[]) => !annule && setBudgets(d))
      .catch(() => !annule && setErreur(true));
    return () => {
      annule = true;
    };
  }, []);

  // Ligne déjà choisie (réouverture) : son budget est présélectionné.
  useEffect(() => {
    if (!budgets || !value) return;
    const b = budgets.find((x) => x.lignes.some((l) => l.id === value));
    if (b) {
      setBudgetId(b.id);
      onBudgetChoisi?.(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgets, value]);

  const budget = useMemo(() => budgets?.find((b) => b.id === budgetId) ?? null, [budgets, budgetId]);
  const ligne = budget?.lignes.find((l) => l.id === value) ?? null;

  if (erreur) return <p className="text-xs text-destructive">Impossible de charger les budgets.</p>;
  if (!budgets) return <p className="text-xs text-muted-foreground">Chargement des budgets…</p>;

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label className="text-sm">Budget qui paie cette facture (facultatif)</label>
        <Select
          value={budgetId || AUCUN}
          onValueChange={(v) => {
            setBudgetId(v === AUCUN ? '' : v);
            onBudgetChoisi?.(v !== AUCUN);
            onChange('');
          }}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={AUCUN}>Aucun (paiement par la caisse seule)</SelectItem>
            {budgets.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {libelleBudget(b)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {budgets.length === 0 && <p className="text-xs text-muted-foreground">Aucun budget validé avec une ligne accordée.</p>}
        {budget && (
          <div className="space-y-1 text-xs text-muted-foreground">
            <p className="line-clamp-2" title={budget.contexte}>
              {budget.contexte}
              {budget.proforma ? ` · campagne ${budget.proforma}` : ''}
            </p>
            {budget.statut === 'VALIDATION_PARTIELLE' && (
              <p>Budget validé en partie : seules ses lignes déjà accordées sont proposées.</p>
            )}
            {budget.signatureAttendue && (
              <p className="flex items-start gap-1 font-medium text-amber-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Le budget signé n&apos;est pas encore joint : la facture peut être enregistrée, mais elle ne pourra être payée qu&apos;après.
              </p>
            )}
          </div>
        )}
      </div>

      {budget && (
        <div className="space-y-1.5">
          <label className="text-sm">Ligne du budget *</label>
          <Select value={value || undefined} onValueChange={onChange}>
            <SelectTrigger>
              <SelectValue placeholder="Choisir la ligne accordée" />
            </SelectTrigger>
            <SelectContent>
              {budget.lignes.map((l) => (
                <SelectItem key={l.id} value={l.id} disabled={montant > l.reste + 0.5}>
                  {l.designation}
                  {l.departement ? ` (${l.departement})` : ''} · {categorieLabel(l.categorie)} · reste {fcfa(l.reste)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {ligne ? (
            montant > ligne.reste + 0.5 ? (
              <p className="text-xs text-destructive">
                La facture ({fcfa(montant)}) dépasse ce qui reste sur cette ligne ({fcfa(ligne.reste)}) : demandez un dépassement sur la ligne
                ou choisissez-en une autre.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Accordé {fcfa(ligne.plafond)} · déjà dépensé {fcfa(ligne.consomme)} · bons et factures en attente {fcfa(ligne.engage)}. Au
                paiement, l&apos;argent sort de la caisse et est retiré de cette ligne.
              </p>
            )
          ) : (
            <p className="text-xs text-amber-700">Choisissez la ligne : une facture rattachée à un budget l&apos;est toujours à une ligne accordée.</p>
          )}
        </div>
      )}
    </div>
  );
}
