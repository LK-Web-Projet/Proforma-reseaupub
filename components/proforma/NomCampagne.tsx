'use client';

import Link from 'next/link';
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

/** Proforma courte, telle que renvoyée avec un budget ou un bon de commande. */
export type ProformaCourte = CampagneDeProforma & { id: string; numero: string };

/**
 * Cellule de liste : numéro de la proforma (lien vers sa fiche) et, dessous, son nom de campagne.
 * Plusieurs proformas : la première, puis « +N » (les autres numéros au survol).
 */
export function ProformaEtCampagne({ proformas, className }: { proformas: ProformaCourte[]; className?: string }) {
  if (proformas.length === 0) return null;
  const [p, ...autres] = proformas;
  return (
    <div className={cn('min-w-0', className)}>
      <span className="flex items-center gap-1.5 text-xs">
        <Link href={`/facture/${p.id}`} className="font-mono text-primary hover:underline">
          {p.numero}
        </Link>
        {autres.length > 0 && (
          <span className="text-muted-foreground" title={autres.map((a) => a.numero).join(', ')}>
            +{autres.length}
          </span>
        )}
      </span>
      <NomCampagne proforma={p} />
    </div>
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
