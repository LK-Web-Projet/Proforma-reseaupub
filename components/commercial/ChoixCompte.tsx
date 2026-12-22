'use client';

import { useEffect, useState } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Compte = { id: string; nom: string; email: string; role: string; commercialId: string | null };

const AUCUN = '__aucun__';

/**
 * Choix du compte utilisateur d'un commercial. Les comptes déjà reliés à un autre commercial sont
 * grisés. `emailSuggere` : si aucun compte n'est choisi et qu'un compte a cet e-mail, il est proposé.
 */
export function ChoixCompte({
  value,
  onChange,
  gestionnaireId = null,
  emailSuggere,
  id,
}: {
  value: string | null;
  onChange: (userId: string | null) => void;
  gestionnaireId?: string | null;
  emailSuggere?: string | null;
  id?: string;
}) {
  const [comptes, setComptes] = useState<Compte[]>([]);
  useEffect(() => {
    fetch('/api/gestionnaires/comptes')
      .then((r) => (r.ok ? r.json() : []))
      .then((liste: Compte[]) => setComptes(Array.isArray(liste) ? liste : []))
      .catch(() => setComptes([]));
  }, []);

  const email = (emailSuggere ?? '').trim().toLowerCase();
  const suggere = !value && email ? comptes.find((c) => c.email.toLowerCase() === email && (!c.commercialId || c.commercialId === gestionnaireId)) : undefined;

  return (
    <div className="space-y-1">
      <Select value={value ?? AUCUN} onValueChange={(v) => onChange(v === AUCUN ? null : v)}>
        <SelectTrigger id={id} aria-label="Compte utilisateur du commercial">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={AUCUN}>Aucun compte relié</SelectItem>
          {comptes.map((c) => {
            const pris = !!c.commercialId && c.commercialId !== gestionnaireId;
            return (
              <SelectItem key={c.id} value={c.id} disabled={pris}>
                {c.nom} — {c.email} ({c.role}){pris ? ' · déjà relié' : ''}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
      {suggere && (
        <button type="button" className="text-xs font-medium text-primary underline underline-offset-2" onClick={() => onChange(suggere.id)}>
          Relier au compte de {suggere.nom} (même e-mail)
        </button>
      )}
      <p className="text-[11px] text-muted-foreground">
        C&apos;est par son compte que la personne connectée « est » ce commercial : ses proformas, ses clients et prospects.
      </p>
    </div>
  );
}
