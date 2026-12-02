import { useCallback, useLayoutEffect, useRef } from 'react';

const estVisible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight;
};

/**
 * Garde la page au même endroit quand ses données sont actualisées : des encadrés peuvent apparaître
 * ou disparaître au-dessus, et tout décaler. Juste avant de remplacer les données, `memoriser` retient
 * où se trouve un élément à l'écran (`id`, ou le premier visible parmi `autres` s'il est hors de
 * l'écran). Dès que `donnees` change, la page est replacée pour qu'il n'ait pas bougé.
 */
export function useGarderPosition(donnees: unknown) {
  const repere = useRef<{ id: string; haut: number } | null>(null);

  const memoriser = useCallback((id: string, autres: string) => {
    const choisi = document.getElementById(id);
    const el = choisi && estVisible(choisi) ? choisi : Array.from(document.querySelectorAll(autres)).find(estVisible);
    repere.current = el ? { id: el.id, haut: el.getBoundingClientRect().top } : null;
  }, []);

  useLayoutEffect(() => {
    const r = repere.current;
    repere.current = null;
    const el = r && document.getElementById(r.id);
    if (!r || !el || el.getClientRects().length === 0) return; // masqué : rien à replacer
    const ecart = el.getBoundingClientRect().top - r.haut;
    if (Math.abs(ecart) >= 1) window.scrollBy({ top: ecart, behavior: 'instant' });
  }, [donnees]);

  return memoriser;
}
