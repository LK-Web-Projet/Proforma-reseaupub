'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { FileText, HandCoins } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FactureDialog } from '@/components/decaissements/ActionsDecaissement';
import type { DecaissementEcran } from '@/components/decaissements/types';
import { cn } from '@/lib/utils';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

/**
 * Fiche du prestataire : décaissements payés sur devis dont sa facture est attendue
 * (docs/plan-decaissements-budget.md, ajout du 30/12/2026). « Joindre la facture » : elle devient
 * une facture payée du prestataire et la preuve du décaissement. Rien d'affiché s'il n'y en a pas.
 */
export function FacturesAttenduesPrestataire({ fournisseurId, onChange }: { fournisseurId: string; onChange?: () => void }) {
  const [liste, setListe] = useState<DecaissementEcran[]>([]);
  const [cible, setCible] = useState<DecaissementEcran | null>(null);

  const charger = useCallback(() => {
    fetch(`/api/decaissements/factures-attendues?fournisseurId=${fournisseurId}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((l: DecaissementEcran[]) => setListe(Array.isArray(l) ? l : []))
      .catch(() => setListe([]));
  }, [fournisseurId]);

  useEffect(() => {
    charger();
  }, [charger]);

  if (liste.length === 0) return null;
  return (
    <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
      <p className="mb-2 flex items-center gap-2 font-medium text-amber-900">
        <HandCoins className="h-4 w-4" /> Factures attendues ({liste.length}) : payé sur devis, la facture du prestataire n&apos;est pas encore jointe.
      </p>
      <ul className="space-y-1.5">
        {liste.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-2">
            <Link href="/budget/decaissements" className="font-medium hover:underline">{d.numero}</Link>
            <span>{fcfa(Number(d.montant))}</span>
            <span className="text-muted-foreground">payé le {d.payeAt ? format(new Date(d.payeAt), 'dd/MM/yyyy') : '—'} · {d.objet}</span>
            {d.etatPreuve === 'RETARD' && <span className={cn('text-xs font-medium text-red-700')}>en retard</span>}
            {d.actions?.includes('joindrePreuve') && (
              <Button size="sm" variant="outline" className="ml-auto h-7 gap-1 px-2 text-xs" onClick={() => setCible(d)}>
                <FileText className="h-3 w-3" /> Joindre la facture
              </Button>
            )}
          </li>
        ))}
      </ul>
      <FactureDialog
        d={cible}
        onClose={() => setCible(null)}
        onFait={() => {
          charger();
          onChange?.();
        }}
      />
    </div>
  );
}
