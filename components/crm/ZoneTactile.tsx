'use client';

import { useEffect } from 'react';

/**
 * Marque la page comme « écran commercial » (classe `zone-tactile` sur le corps de la page) tant
 * qu'elle est affichée : sur une tablette ou un téléphone, les règles de app/globals.css agrandissent
 * alors boutons, champs, listes et fenêtres (y compris les fenêtres qui s'ouvrent par-dessus). Sur
 * ordinateur (souris), rien ne change.
 */
export function ZoneTactile() {
  useEffect(() => {
    document.body.classList.add('zone-tactile');
    return () => document.body.classList.remove('zone-tactile');
  }, []);
  return null;
}
