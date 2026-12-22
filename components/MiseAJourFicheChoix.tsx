'use client';

import { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { champsParDefaut, LIBELLES_CHAMP_FICHE, type ChampFiche, type PropositionFiche } from '@/lib/miseAJourFiche';

/**
 * Champs cochés pour compléter la fiche : remis aux valeurs par défaut (champs vides de la fiche)
 * à chaque nouvelle proposition (autre facture, autre prestataire, autre proforma).
 */
export function useChoixFiche(proposition: PropositionFiche | null | undefined) {
  const [choix, setChoix] = useState<ChampFiche[]>([]);
  const cle = proposition ? `${proposition.cible}:${proposition.id}:${proposition.champs.map((c) => `${c.champ}=${c.lu}`).join('|')}` : '';
  useEffect(() => {
    setChoix(champsParDefaut(proposition));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé résume la proposition
  }, [cle]);
  return [choix, setChoix] as const;
}

/** Champs à envoyer avec le formulaire (« ifu,adresse »), seulement ceux qui seront vraiment écrits. */
export const champsFicheAEnvoyer = (proposition: PropositionFiche | null | undefined, choix: ChampFiche[]) =>
  proposition
    ? proposition.champs
        .filter((c) => choix.includes(c.champ) && (!c.remplace || proposition.peutRemplacer))
        .map((c) => c.champ)
        .join(',')
    : '';

/** « Compléter la fiche de … » : une case par information lue sur la facture et absente ou différente sur la fiche. */
export function MiseAJourFicheChoix({
  proposition,
  choix,
  onChange,
}: {
  proposition: PropositionFiche | null | undefined;
  choix: ChampFiche[];
  onChange: (choix: ChampFiche[]) => void;
}) {
  if (!proposition) return null;
  const qui = proposition.cible === 'CLIENT' ? 'du client' : 'du prestataire';
  const droit = proposition.cible === 'CLIENT' ? '« Modifier un client »' : '« Modifier un prestataire »';
  return (
    <div className="space-y-1.5 rounded-md border border-emerald-200 bg-emerald-50/60 p-2 text-xs" data-fiche={proposition.cible}>
      {proposition.champs.length > 0 && (
        <p className="flex items-center gap-1.5 font-medium text-emerald-800">
          <UserCheck className="h-3.5 w-3.5" /> Mettre à jour la fiche {qui} « {proposition.nom} » avec la facture :
        </p>
      )}
      <ul className="space-y-1">
        {proposition.champs.map((c) => {
          const interdit = c.remplace && !proposition.peutRemplacer;
          const coche = choix.includes(c.champ) && !interdit;
          return (
            <li key={c.champ}>
              <label className={`flex items-start gap-2 ${interdit ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  className="mt-0.5 h-3.5 w-3.5 accent-emerald-600"
                  name={`fiche-${c.champ}`}
                  checked={coche}
                  disabled={interdit}
                  onChange={(e) => onChange(e.target.checked ? [...choix, c.champ] : choix.filter((x) => x !== c.champ))}
                />
                <span>
                  <strong>{LIBELLES_CHAMP_FICHE[c.champ]}</strong> : {c.lu}{' '}
                  <span className="text-muted-foreground">
                    {c.remplace ? `(remplace « ${c.actuel} »${interdit ? ` — droit ${droit} nécessaire` : ''})` : '(vide sur la fiche)'}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {proposition.remarques.map((r, i) => (
        <p key={i} className="text-amber-700">{r}</p>
      ))}
    </div>
  );
}
