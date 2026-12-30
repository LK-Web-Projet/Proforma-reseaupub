'use client';

import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** Liste de choix avec recherche (campagnes, prestataires), sur toute la largeur. */
export function ChoixAvecRecherche({
  options,
  valeur,
  onChange,
  placeholder,
  vide = 'Aucun résultat.',
}: {
  options: { value: string; label: string }[];
  valeur: string;
  onChange: (v: string) => void;
  placeholder: string;
  vide?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  const choisi = options.find((o) => o.value === valeur);
  return (
    <Popover open={ouvert} onOpenChange={setOuvert} modal>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={ouvert} className="w-full justify-between font-normal">
          <span className={cn('truncate', !choisi && 'text-muted-foreground')}>{choisi?.label ?? placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command>
          <CommandInput placeholder="Rechercher…" />
          <CommandList>
            <CommandEmpty>{vide}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={`${o.label} ${o.value}`}
                  onSelect={() => {
                    onChange(o.value);
                    setOuvert(false);
                  }}
                >
                  <Check className={cn('mr-2 h-4 w-4', valeur === o.value ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
