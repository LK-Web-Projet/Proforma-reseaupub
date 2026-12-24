'use client';

import React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ServiceCampagneOption } from '@/lib/campagneProforma';
import { cn } from '@/lib/utils';

/** Valeur de la liste pour « aucun service » (la liste n'accepte pas une valeur vide). */
const AUCUN = '__aucun__';

interface ChoixServiceProduitProps {
  /** Services de campagne (copie de CampTrack), chargés une fois par la page. */
  services: ServiceCampagneOption[];
  valeur: string | null | undefined;
  onChange: (serviceId: string | null) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
}

/**
 * Choix du service CampTrack d'un produit (docs/plan-campagnes-camptrack.md, étape 1). On propose les
 * services actifs, plus celui déjà choisi même s'il a été retiré de CampTrack (signalé).
 */
export function ChoixServiceProduit({ services, valeur, onChange, disabled, className, id }: ChoixServiceProduitProps) {
  const proposes = services.filter((s) => s.actif || s.id === valeur);
  const choisi = services.find((s) => s.id === valeur);

  return (
    <Select value={valeur || AUCUN} onValueChange={(v) => onChange(v === AUCUN ? null : v)} disabled={disabled}>
      <SelectTrigger id={id} className={cn('h-8 text-sm', !valeur && 'text-muted-foreground', className)} aria-label="Service Camptrack">
        <SelectValue placeholder="Aucun service">
          {choisi ? `${choisi.nom}${choisi.actif ? '' : ' (retiré de Camptrack)'}` : 'Aucun service'}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={AUCUN}>
          <span className="text-muted-foreground">Aucun service</span>
        </SelectItem>
        {proposes.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.nom}
            {!s.actif && <span className="text-xs text-amber-700"> (retiré de Camptrack)</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
