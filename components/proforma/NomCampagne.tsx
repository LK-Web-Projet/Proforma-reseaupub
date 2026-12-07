'use client';

import { cn } from '@/lib/utils';
import { libelleCampagneProforma, type CampagneDeProforma } from '@/lib/campagneProforma';

/**
 * Nom de campagne d'une proforma, en petit sous son numéro : « Nom (Services) », coupé s'il est trop
 * long (texte entier au survol). Rien si la proforma n'a pas encore de nom.
 */
export function NomCampagne({ proforma, className }: { proforma: CampagneDeProforma | null | undefined; className?: string }) {
  const libelle = libelleCampagneProforma(proforma);
  if (!libelle) return null;
  return (
    <span className={cn('block truncate text-[11px] font-medium text-fuchsia-700', className)} title={`Campagne : ${libelle}`}>
      {libelle}
    </span>
  );
}

/**
 * Enregistre le nom de campagne (avec, au besoin, d'autres champs comme le statut « Validée ») et
 * renvoie la proforma à jour. Lève une erreur avec le message du serveur en cas de refus.
 */
export async function enregistrerCampagneProforma<T = unknown>(
  id: string,
  saisie: { nomCampagne: string; servicesCampagneIds: string[] },
  autres: Record<string, unknown> = {}
): Promise<T> {
  const res = await fetch(`/api/factures/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...autres, ...saisie }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Enregistrement impossible.');
  return data as T;
}
