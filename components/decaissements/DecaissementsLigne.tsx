'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { HandCoins } from 'lucide-react';
import { BadgeStatutDecaissement } from '@/components/decaissements/BadgeStatutDecaissement';
import type { DecaissementEcran } from '@/components/decaissements/types';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const ENCORE_ANNULABLE = ['A_VALIDER', 'DEMANDEE', 'A_PAYER'];

/** Annule sa propre demande (avant paiement). Renvoie vrai si c'est fait. */
export async function annulerDemandeDecaissement(d: Pick<DecaissementEcran, 'id' | 'numero'>): Promise<boolean> {
  if (!window.confirm(`Annuler la demande ${d.numero} ? Le montant réservé redevient disponible.`)) return false;
  const res = await fetch(`/api/decaissements/${d.id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'annuler' }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast.error(data.error || "La demande n'a pas pu être annulée.");
    return false;
  }
  toast.success(`Demande ${d.numero} annulée.`);
  return true;
}

/**
 * Décaissements demandés sur une ligne de budget (fiche budget) : numéro, montant, étape. La personne
 * qui a fait la demande peut l'annuler tant qu'elle n'est pas payée. Les refusées et annulées sont
 * repliées par défaut.
 */
export function DecaissementsLigne({ decaissements, email, onChange }: { decaissements: DecaissementEcran[]; email: string; onChange: () => void }) {
  const [tout, setTout] = useState(false);
  const [enCours, setEnCours] = useState<string | null>(null);
  if (decaissements.length === 0) return null;
  const actifs = decaissements.filter((d) => d.statut !== 'REFUSEE' && d.statut !== 'ANNULEE');
  const affiches = tout ? decaissements : actifs;
  const caches = decaissements.length - actifs.length;

  return (
    <div className="mt-1 space-y-0.5">
      {affiches.map((d) => {
        const mienne = d.demandeParEmail.toLowerCase() === email.toLowerCase();
        return (
          <div key={d.id} className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <HandCoins className="h-3 w-3 shrink-0" />
            <span className="font-medium text-foreground">{d.numero}</span>
            <span>{fcfa(Number(d.montant))}</span>
            <BadgeStatutDecaissement statut={d.statut} />
            <span className="truncate max-w-[220px]" title={`${d.objet} — pour ${d.beneficiaireNom}, demandé par ${d.demandeParNom || d.demandeParEmail}`}>
              {d.objet}
            </span>
            {d.statut === 'REFUSEE' && d.motifRefus && <span className="text-red-600" title={d.motifRefus}>— {d.motifRefus}</span>}
            {mienne && d.statut === 'PAYEE' && (
              <Link href="/budget/decaissements" className="text-amber-700 underline">
                Joindre la preuve
              </Link>
            )}
            {mienne && ENCORE_ANNULABLE.includes(d.statut) && (
              <button
                type="button"
                className="text-red-600 underline disabled:opacity-50"
                disabled={enCours === d.id}
                onClick={async () => {
                  setEnCours(d.id);
                  if (await annulerDemandeDecaissement(d)) onChange();
                  setEnCours(null);
                }}
              >
                Annuler
              </button>
            )}
          </div>
        );
      })}
      {caches > 0 && (
        <button type="button" className="text-[11px] text-muted-foreground underline" onClick={() => setTout((v) => !v)}>
          {tout ? 'Masquer les refusées et annulées' : `Voir les refusées et annulées (${caches})`}
        </button>
      )}
    </div>
  );
}
