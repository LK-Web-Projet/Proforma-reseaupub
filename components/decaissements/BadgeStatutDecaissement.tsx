import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { LIBELLES_STATUT_DECAISSEMENT, type StatutDecaissementValue } from '@/lib/decaissements/regles';

const COULEURS: Record<StatutDecaissementValue, string> = {
  A_VALIDER: 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-800',
  DEMANDEE: 'border-sky-300 bg-sky-50 text-sky-800',
  A_PAYER: 'border-indigo-300 bg-indigo-50 text-indigo-800',
  PAYEE: 'border-amber-300 bg-amber-50 text-amber-800',
  JUSTIFIEE: 'border-green-300 bg-green-50 text-green-800',
  REFUSEE: 'border-red-300 bg-red-50 text-red-700',
  ANNULEE: 'border-slate-300 bg-slate-50 text-slate-600',
};

/** Étape d'un décaissement, en couleur. */
export function BadgeStatutDecaissement({ statut, className }: { statut: StatutDecaissementValue; className?: string }) {
  return (
    <Badge variant="outline" className={cn('h-5 px-1.5 text-[10px] font-medium whitespace-nowrap', COULEURS[statut], className)}>
      {LIBELLES_STATUT_DECAISSEMENT[statut]}
    </Badge>
  );
}
