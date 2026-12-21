'use client';

import { useEffect, useState } from 'react';

export type DoublonClient = { id: string; nom: string; raisons: string[] };

/**
 * Clients qui ressemblent à celui qu'on est en train de créer (même IFU, même téléphone, même e-mail,
 * nom proche) : recherchés après une courte pause dans la saisie. Avertissement seulement.
 */
export function useDoublonsClient(actif: boolean, saisie: { nom?: string | null; ifu?: string | null; telephone?: string | null; email?: string | null }): DoublonClient[] {
  const [doublons, setDoublons] = useState<DoublonClient[]>([]);
  const nom = (saisie.nom ?? '').trim();
  const { ifu, telephone, email } = saisie;
  useEffect(() => {
    if (!actif) return;
    const params = new URLSearchParams();
    if (nom.length >= 3) params.set('nom', nom);
    if (ifu) params.set('ifu', ifu);
    if (telephone) params.set('telephone', telephone);
    if (email) params.set('email', email);
    if ([...params.keys()].length === 0) {
      setDoublons([]);
      return;
    }
    const controleur = new AbortController();
    const minuterie = setTimeout(() => {
      fetch(`/api/clients/doublons?${params}`, { signal: controleur.signal })
        .then((r) => (r.ok ? r.json() : { doublons: [] }))
        .then((d) => setDoublons(Array.isArray(d.doublons) ? d.doublons : []))
        .catch(() => undefined);
    }, 400);
    return () => {
      clearTimeout(minuterie);
      controleur.abort();
    };
  }, [actif, nom, ifu, telephone, email]);
  return actif ? doublons : [];
}
