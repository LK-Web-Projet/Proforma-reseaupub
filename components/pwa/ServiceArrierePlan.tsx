'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next-nprogress-bar';
import { toast } from 'sonner';
import { WifiOff } from 'lucide-react';
import { ecouterInstallation } from '@/lib/pwaClient';

let demarre = false;

/**
 * Application installable (PWA) : enregistre le service d'arrière-plan (public/sw.js), retient
 * l'invitation à installer, ouvre la page d'une notification touchée, annonce une nouvelle version, et
 * affiche un bandeau quand le réseau est coupé. Monté une fois dans app/(main)/layout.tsx.
 */
export function ServiceArrierePlan() {
  const router = useRouter();
  const [horsLigne, setHorsLigne] = useState(false);

  useEffect(() => {
    if (demarre) return;
    demarre = true;
    ecouterInstallation();
    if (!('serviceWorker' in navigator)) return;
    const avaitControleur = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch((e) => console.warn('[pwa] Service d’arrière-plan non enregistré :', e));
    // Nouvelle version de l'application : elle a pris la main, la page actuelle est encore l'ancienne.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!avaitControleur) return;
      toast('Nouvelle version de l’application', {
        description: 'Rechargez pour en profiter.',
        duration: Infinity,
        action: { label: 'Recharger', onClick: () => window.location.reload() },
      });
    });
  }, []);

  // Notification touchée alors que l'application était ouverte (public/sw.js, « ouvrir »).
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const surMessage = (e: MessageEvent) => {
      if (e.data?.type === 'ouvrir' && typeof e.data.lien === 'string') {
        const u = new URL(e.data.lien, window.location.origin);
        if (u.origin === window.location.origin) router.push(u.pathname + u.search + u.hash);
      }
    };
    navigator.serviceWorker.addEventListener('message', surMessage);
    return () => navigator.serviceWorker.removeEventListener('message', surMessage);
  }, [router]);

  useEffect(() => {
    const maj = () => setHorsLigne(!navigator.onLine);
    maj();
    window.addEventListener('online', maj);
    window.addEventListener('offline', maj);
    return () => {
      window.removeEventListener('online', maj);
      window.removeEventListener('offline', maj);
    };
  }, []);

  if (!horsLigne) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-slate-900 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] text-sm font-medium text-white shadow-md"
    >
      <WifiOff className="h-4 w-4 shrink-0" /> Pas de réseau : ce que vous faites maintenant ne sera pas enregistré.
    </div>
  );
}
