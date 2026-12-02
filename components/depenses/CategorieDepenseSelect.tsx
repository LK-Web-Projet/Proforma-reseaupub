'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CATEGORIE_DEPENSE_LABELS, CATEGORIE_DEPENSE_VALUES } from '@/lib/budgetTypes';

/** Choix de la catégorie d'une dépense : les mêmes catégories que les lignes de budget. */
export function CategorieDepenseSelect({
  value,
  onChange,
  id,
  placeholder = 'Choisir la catégorie',
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {CATEGORIE_DEPENSE_VALUES.map((c) => (
          <SelectItem key={c} value={c}>
            {CATEGORIE_DEPENSE_LABELS[c]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
