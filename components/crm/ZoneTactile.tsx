'use client';

import { useEffect } from 'react';

/**
 * Marque l'application (classe `zone-tactile` sur le corps de la page, posée par app/(main)/layout.tsx) :
 * sur une tablette ou un téléphone, les règles de app/globals.css agrandissent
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
