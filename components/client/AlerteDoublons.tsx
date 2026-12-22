'use client';

import { AlertTriangle } from 'lucide-react';
import type { DoublonClient } from '@/components/client/useDoublonsClient';

/** Avertissement « ce client existe peut-être déjà », avec un lien vers chaque fiche proche. */
export function AlerteDoublons({ doublons, conseil }: { doublons: DoublonClient[]; conseil?: string }) {
  if (doublons.length === 0) return null;
  return (
    <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      <p className="flex items-center gap-2 font-medium">
        <AlertTriangle className="h-4 w-4" /> Ce client existe peut-être déjà :
      </p>
      <ul className="mt-1 space-y-0.5 pl-6">
        {doublons.map((d) => (
          <li key={d.id}>
            <a href={`/client/${d.id}`} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
              {d.nom}
            </a>{' '}
            <span className="text-amber-800">({d.raisons.join(', ')})</span>
          </li>
        ))}
      </ul>
      {conseil && <p className="mt-1 text-xs text-amber-800">{conseil}</p>}
    </div>
  );
}
