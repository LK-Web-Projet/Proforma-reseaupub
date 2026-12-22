'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Phone, Plus, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { BadgeEtape } from '@/components/client/SuiviCommercial';
import { cn } from '@/lib/utils';
import { libelleTypeClient } from '@/lib/ficheClient';

export type ClientTrouve = { id: string; nom: string; type: string | null; ville: string | null; statut?: string | null; telephone?: string | null };

/**
 * Choix d'un client ou d'un prospect, pensé pour la tablette : un grand champ de recherche et, juste
 * en dessous, la liste des résultats en grandes lignes faciles à toucher (étape, ville, téléphone).
 * Sans rien taper : les clients qui ont bougé récemment. On cherche par nom, téléphone, ville ou nom
 * d'une personne à contacter. `tous` : parmi tous les clients (pour un contact qui part chez un autre),
 * sinon dans sa portée. `onCreer` : propose « Nouveau prospect » avec le texte tapé.
 * Le curseur se place dans la recherche sur ordinateur ; sur tablette, non (le clavier cacherait la liste).
 */
export function ChoixClient({
  value,
  onChange,
  tous = false,
  exclure,
  placeholder = 'Nom, téléphone, ville ou contact…',
  id,
  onCreer,
  autoFocus,
}: {
  value: ClientTrouve | null;
  onChange: (c: ClientTrouve | null) => void;
  tous?: boolean;
  exclure?: string;
  placeholder?: string;
  id?: string;
  onCreer?: (nom: string) => void;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState('');
  const [resultats, setResultats] = useState<ClientTrouve[]>([]);
  const [chargement, setChargement] = useState(false);
  const [actif, setActif] = useState(0);
  const liste = useRef<HTMLUListElement>(null);
  const [tactile] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);

  useEffect(() => {
    if (value) return;
    const c = new AbortController();
    setChargement(true);
    const t = setTimeout(() => {
      fetch(`/api/clients/recherche?q=${encodeURIComponent(q)}${tous ? '&tous=1' : ''}`, { signal: c.signal })
        .then((r) => (r.ok ? r.json() : []))
        .then((l: ClientTrouve[]) => {
          setResultats(Array.isArray(l) ? l.filter((x) => x.id !== exclure) : []);
          setActif(0);
        })
        .catch(() => undefined)
        .finally(() => setChargement(false));
    }, 250);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [q, tous, exclure, value]);

  // La ligne choisie au clavier reste visible.
  useEffect(() => {
    liste.current?.querySelector(`[data-index="${actif}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [actif]);

  const choisir = (c: ClientTrouve) => {
    onChange(c);
    setQ('');
  };

  if (value) {
    return (
      <div className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 px-4 py-2">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{value.nom}</p>
          <p className="truncate text-xs text-muted-foreground">{[libelleTypeClient(value.type), value.ville, value.telephone].filter(Boolean).join(' · ')}</p>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="flex h-11 shrink-0 items-center gap-1 rounded-md px-3 text-sm font-medium text-primary hover:bg-primary/10"
          aria-label="Changer de client"
        >
          <X className="h-4 w-4" /> Changer
        </button>
      </div>
    );
  }

  const texteCreation = q.trim();
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          className="h-12 pl-11 pr-10 text-base"
          value={q}
          placeholder={placeholder}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActif((i) => Math.min(i + 1, resultats.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActif((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && resultats[actif]) {
              e.preventDefault();
              choisir(resultats[actif]);
            }
          }}
          role="combobox"
          aria-expanded
          aria-controls={id ? `${id}-liste` : undefined}
          autoComplete="off"
          autoFocus={autoFocus ?? !tactile}
          enterKeyHint="search"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ('')}
            className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
            aria-label="Effacer la recherche"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <p className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
        {chargement && <Loader2 className="h-3 w-3 animate-spin" />}
        {q ? `${resultats.length}${resultats.length === 30 ? '+' : ''} résultat(s)` : 'Clients et prospects récents'}
      </p>

      <ul
        ref={liste}
        id={id ? `${id}-liste` : undefined}
        role="listbox"
        className="max-h-[min(55vh,26rem)] divide-y overflow-y-auto overscroll-contain rounded-lg border"
      >
        {resultats.map((c, i) => (
          <li key={c.id} data-index={i}>
            <button
              type="button"
              role="option"
              aria-selected={i === actif}
              onClick={() => choisir(c)}
              onMouseEnter={() => setActif(i)}
              className={cn('flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-primary/10', i === actif ? 'bg-muted' : 'hover:bg-muted/60')}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{c.nom}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {libelleTypeClient(c.type) && <span>{libelleTypeClient(c.type)}</span>}
                  {c.ville && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {c.ville}
                    </span>
                  )}
                  {c.telephone && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Phone className="h-3 w-3" /> {c.telephone}
                    </span>
                  )}
                </span>
              </span>
              {c.statut && <BadgeEtape etape={c.statut} className="shrink-0" />}
            </button>
          </li>
        ))}
        {!chargement && resultats.length === 0 && (
          <li className="px-4 py-6 text-center text-sm text-muted-foreground">{q ? `Aucun client ne correspond à « ${q} ».` : 'Aucun client.'}</li>
        )}
      </ul>

      {onCreer && (
        <button
          type="button"
          onClick={() => onCreer(texteCreation)}
          className="flex min-h-12 w-full items-center gap-2 rounded-lg border border-dashed px-4 text-left text-sm font-medium text-primary hover:bg-primary/5 active:bg-primary/10"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="truncate">{texteCreation ? `Nouveau prospect « ${texteCreation} »` : 'Nouveau prospect'}</span>
        </button>
      )}
    </div>
  );
}
