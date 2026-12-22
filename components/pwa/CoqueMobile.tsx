'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bell,
  BarChart,
  Briefcase,
  CalendarDays,
  FileText,
  Gauge,
  ListTodo,
  Menu,
  Package,
  PiggyBank,
  Search,
  Settings,
  Users,
  Wallet,
  Building2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect } from 'react';
import { useSidebar } from '@/components/ui/sidebar';
import { useIsMobile } from '@/hooks/use-mobile';
import { useDroits } from '@/components/DroitsProvider';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { raccourciActif, raccourcisMobile, titrePage, type IconeRaccourci } from '@/lib/navigationMobile';
import type { PageKey } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const ICONES: Record<IconeRaccourci, LucideIcon> = {
  accueil: Gauge,
  journee: ListTodo,
  agenda: CalendarDays,
  clients: Users,
  proformas: FileText,
  budget: PiggyBank,
  caisse: Wallet,
  tableau: BarChart,
  prestataires: Building2,
  produits: Package,
  commerciaux: Briefcase,
  parametres: Settings,
  notifications: Bell,
};

/**
 * Barre du haut sur téléphone (titre de la page, recherche, cloche). À placer en tête du contenu ;
 * cachée à partir de la tablette (le menu latéral prend le relais).
 */
export function BarreHautMobile() {
  const chemin = usePathname();
  const mobile = useIsMobile();
  return (
    <header className="sticky top-0 z-30 -mx-3 mb-3 flex items-center gap-2 border-b bg-white/95 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+0.5rem)] backdrop-blur md:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icones/icone-192.png" alt="" className="h-8 w-8 shrink-0 rounded-lg" />
      <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900">{titrePage(chemin)}</h1>
      <Link href="/recherche" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 active:bg-slate-100" aria-label="Recherche">
        <Search className="h-5 w-5" />
      </Link>
      {/* Une seule cloche active à la fois (celle du menu latéral sur tablette et PC). */}
      {mobile && <NotificationBell />}
    </header>
  );
}

/**
 * Tablette en hauteur (768 à 1 023 px) : le menu latéral démarre fermé pour laisser toute la largeur au
 * contenu ; le bouton du menu l'ouvre.
 */
export function AjustementTablette() {
  const { setOpen } = useSidebar();
  useEffect(() => {
    const l = window.innerWidth;
    if (l >= 768 && l < 1024) setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/**
 * Barre de raccourcis en bas sur téléphone : 4 raccourcis selon le rôle (lib/navigationMobile.ts) et
 * « Plus », qui ouvre le menu complet. Cachée à partir de la tablette.
 */
export function BarreBasMobile() {
  const chemin = usePathname();
  const { setOpenMobile } = useSidebar();
  const { droits } = useDroits();
  const raccourcis = raccourcisMobile((droits?.pages ?? []) as PageKey[]);
  const actif = raccourciActif(raccourcis, chemin);
  return (
    <nav
      aria-label="Raccourcis"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {raccourcis.map((r) => {
        const Icone = ICONES[r.icone];
        const estActif = actif === r.url;
        return (
          <Link
            key={r.url}
            href={r.url}
            aria-current={estActif ? 'page' : undefined}
            className={cn('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', estActif ? 'text-pink-600' : 'text-slate-500 active:bg-slate-50')}
          >
            <Icone className={cn('h-5 w-5', estActif && 'stroke-[2.4]')} />
            <span className="max-w-full truncate px-0.5">{r.titre}</span>
          </Link>
        );
      })}
      <button type="button" onClick={() => setOpenMobile(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500 active:bg-slate-50">
        <Menu className="h-5 w-5" />
        <span>Plus</span>
      </button>
    </nav>
  );
}
