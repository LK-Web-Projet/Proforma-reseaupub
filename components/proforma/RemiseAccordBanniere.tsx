'use client';

import { useState } from 'react';
import { BadgePercent, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useDroits } from '@/components/DroitsProvider';
import { pourcent } from '@/lib/remiseProforma';
import { cn } from '@/lib/utils';

export interface EtatRemiseProforma {
  remiseTaux?: number | string | null;
  remiseMotif?: string | null;
  remiseAccord?: 'EN_ATTENTE' | 'ACCORDEE' | 'REFUSEE' | null;
  remiseDemandeePar?: string | null;
  remiseDecidePar?: string | null;
  remiseDecideLe?: string | null;
  remiseDecisionCommentaire?: string | null;
}

const date = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('fr-FR') : '');

/**
 * État de la remise d'une proforma au-dessus du seuil : en attente (boutons Accorder / Refuser pour qui
 * a le droit « Approuver les remises »), accordée ou refusée.
 */
export function RemiseAccordBanniere({ proformaId, etat, onDecision }: { proformaId: string; etat: EtatRemiseProforma; onDecision: () => void }) {
  const { peut } = useDroits();
  const [refus, setRefus] = useState(false);
  const [commentaire, setCommentaire] = useState('');
  const [envoi, setEnvoi] = useState(false);
  if (!etat.remiseAccord) return null;
  const taux = pourcent(Number(etat.remiseTaux) || 0);

  const decider = async (decision: 'ACCORDER' | 'REFUSER') => {
    if (decision === 'REFUSER' && commentaire.trim().length < 3) return void toast.error('Indiquez pourquoi la remise est refusée.');
    setEnvoi(true);
    try {
      const res = await fetch(`/api/factures/${proformaId}/remise`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, ...(commentaire.trim() ? { commentaire: commentaire.trim() } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Erreur lors de la décision.');
      toast.success(decision === 'ACCORDER' ? 'Remise accordée.' : 'Remise refusée.');
      setRefus(false);
      setCommentaire('');
      onDecision();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  const couleur =
    etat.remiseAccord === 'EN_ATTENTE'
      ? 'border-amber-200 bg-amber-50 text-amber-900'
      : etat.remiseAccord === 'ACCORDEE'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
        : 'border-red-200 bg-red-50 text-red-900';

  return (
    <div className={cn('space-y-2 rounded-xl border p-4 text-sm', couleur)}>
      <p className="flex items-start gap-2 font-semibold">
        <BadgePercent className="mt-0.5 h-4 w-4 shrink-0" />
        {etat.remiseAccord === 'EN_ATTENTE' && `Remise de ${taux} en attente d'accord : la proforma ne peut être ni envoyée ni validée avant.`}
        {etat.remiseAccord === 'ACCORDEE' && `Remise de ${taux} accordée par ${etat.remiseDecidePar ?? '—'} le ${date(etat.remiseDecideLe)}.`}
        {etat.remiseAccord === 'REFUSEE' && `Remise de ${taux} refusée par ${etat.remiseDecidePar ?? '—'} le ${date(etat.remiseDecideLe)} : modifiez-la pour pouvoir envoyer la proforma.`}
      </p>
      <p className="text-xs">
        Motif : « {etat.remiseMotif ?? '—'} »{etat.remiseDemandeePar ? ` — demandée par ${etat.remiseDemandeePar}` : ''}
        {etat.remiseDecisionCommentaire && etat.remiseAccord !== 'EN_ATTENTE' ? ` — ${etat.remiseDecisionCommentaire}` : ''}
      </p>
      {etat.remiseAccord === 'EN_ATTENTE' && peut('proforma.approuverRemise') && (
        <div className="space-y-2 pt-1">
          {refus && (
            <Textarea
              aria-label="Motif du refus"
              rows={2}
              maxLength={500}
              className="bg-white"
              placeholder="Pourquoi la remise est refusée (le commercial le verra)…"
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
            />
          )}
          <div className="flex flex-wrap gap-2">
            {!refus && (
              <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => decider('ACCORDER')} loading={envoi} disabled={envoi}>
                <Check className="mr-1 h-4 w-4" /> Accorder la remise
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              className="border-red-300 text-red-700 hover:bg-red-50"
              onClick={() => (refus ? decider('REFUSER') : setRefus(true))}
              loading={envoi && refus}
              disabled={envoi}
            >
              <X className="mr-1 h-4 w-4" /> {refus ? 'Confirmer le refus' : 'Refuser'}
            </Button>
            {refus && (
              <Button size="sm" variant="ghost" onClick={() => setRefus(false)} disabled={envoi}>
                Annuler
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
