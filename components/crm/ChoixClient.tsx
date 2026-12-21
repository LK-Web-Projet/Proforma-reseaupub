'use client';

import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { libelleTypeClient } from '@/lib/ficheClient';

export type ClientTrouve = { id: string; nom: string; type: string | null; ville: string | null };

/**
 * Choix d'un client par son nom (recherche au fil de la frappe). `tous` : parmi tous les clients
 * (pour un contact qui part chez un autre), sinon dans sa portée.
 */
export function ChoixClient({
  value,
  onChange,
  tous = false,
  exclure,
  placeholder = 'Rechercher un client…',
  id,
}: {
  value: ClientTrouve | null;
  onChange: (c: ClientTrouve | null) => void;
  tous?: boolean;
  exclure?: string;
  placeholder?: string;
  id?: string;
}) {
  const [q, setQ] = useState('');
  const [resultats, setResultats] = useState<ClientTrouve[]>([]);
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    if (value) return;
    const c = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/clients/recherche?q=${encodeURIComponent(q)}${tous ? '&tous=1' : ''}`, { signal: c.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((l: ClientTrouve[]) => setResultats(Array.isArray(l) ? l.filter((x) => x.id !== exclure) : []))
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [q, tous, exclure, value]);

  if (value) {
    return (
      <div className="flex h-9 items-center justify-between rounded-md border bg-muted/40 px-3 text-sm">
        <span className="truncate font-medium">{value.nom}</span>
        <button type="button" onClick={() => onChange(null)} className="text-muted-foreground hover:text-foreground" aria-label="Changer de client">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        id={id}
        className="pl-9"
        value={q}
        placeholder={placeholder}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setOuvert(true)}
        onBlur={() => setTimeout(() => setOuvert(false), 150)}
        role="combobox"
        aria-expanded={ouvert}
        autoComplete="off"
      />
      {ouvert && resultats.length > 0 && (
        <ul role="listbox" className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
          {resultats.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(c);
                  setQ('');
                }}
                className={cn('flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted')}
              >
                <span className="truncate">{c.nom}</span>
                <span className="shrink-0 text-[11px] text-muted-foreground">{[libelleTypeClient(c.type), c.ville].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
