'use client';

import { useEffect, useState } from 'react';
import { BadgePercent, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useDroits } from '@/components/DroitsProvider';
import { calculerRemise, deciderRemise, detailRemise, pourcent, REGLES_REMISE_DEFAUT, type LigneRemise, type ReglesRemise } from '@/lib/remiseProforma';
import { cn } from '@/lib/utils';

let reglesEnCache: Promise<ReglesRemise> | null = null;
/** Règles de remise (Paramètres), chargées une fois par page. */
export function useReglesRemise(): ReglesRemise {
  const [regles, setRegles] = useState<ReglesRemise>(REGLES_REMISE_DEFAUT);
  useEffect(() => {
    reglesEnCache ??= fetch('/api/remises/regles')
      .then((r) => (r.ok ? r.json() : REGLES_REMISE_DEFAUT))
      .catch(() => REGLES_REMISE_DEFAUT);
    let actif = true;
    reglesEnCache.then((r) => actif && setRegles(r));
    return () => {
      actif = false;
    };
  }, []);
  return regles;
}

/**
 * Contrôle de la remise pendant la saisie d'une proforma : taux effectif (remise + prix baissés sous le
 * catalogue), et au-dessus du seuil, motif obligatoire et avertissement (accord, plafond, hors limite).
 * Le serveur refait le même contrôle à l'enregistrement.
 */
export function RemiseControle({
  lignes,
  remise,
  devise,
  motif,
  onMotif,
  accordActuel,
}: {
  lignes: (Omit<LigneRemise, 'prixCatalogue'> & { prixCatalogue: number | null | undefined })[];
  remise: { active: boolean | null | undefined; type: string | null | undefined; valeur: unknown };
  devise: string;
  motif: string;
  onMotif: (m: string) => void;
  /** Remise déjà accordée sur la proforma (taux accordé) : pas de nouvelle demande en dessous. */
  accordActuel?: { accord: string | null | undefined; tauxAccorde: number | null | undefined };
}) {
  const regles = useReglesRemise();
  const { peut } = useDroits();
  const horsLimite = peut('proforma.remiseHorsLimite');
  const calcul = calculerRemise(
    lignes.map((l) => ({ ...l, prixCatalogue: l.prixCatalogue ?? null })),
    remise,
    regles,
    devise
  );
  const decision = deciderRemise(calcul.taux, regles, horsLimite);

  if (calcul.taux <= 0) return null;
  if (decision === 'LIBRE') {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <BadgePercent className="h-3.5 w-3.5" /> {detailRemise(calcul)} — sous le seuil de {pourcent(regles.seuil)}, aucun accord nécessaire.
      </p>
    );
  }
  const dejaAccordee =
    accordActuel?.accord === 'ACCORDEE' && accordActuel.tauxAccorde !== null && accordActuel.tauxAccorde !== undefined && calcul.taux <= accordActuel.tauxAccorde + 0.001;
  const plafond = decision === 'PLAFOND';

  return (
    <div className={cn('space-y-2 rounded-lg border p-3 text-sm', plafond ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50')}>
      <p className={cn('flex items-start gap-2 font-medium', plafond ? 'text-red-800' : 'text-amber-900')}>
        {plafond ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />}
        <span>
          {detailRemise(calcul)} : au-dessus du seuil de {pourcent(regles.seuil)}.{' '}
          {plafond
            ? `Elle dépasse le plafond de ${pourcent(regles.plafond ?? 100)} : elle ne pourra pas être enregistrée.`
            : dejaAccordee
              ? `Déjà accordée jusqu'à ${pourcent(accordActuel!.tauxAccorde!)}.`
              : decision === 'HORS_LIMITE'
                ? 'Vous pouvez l’accorder vous-même (droit « remise hors limite »).'
                : 'Un responsable devra l’approuver avant que la proforma puisse être envoyée ou validée.'}
        </span>
      </p>
      {!plafond && !dejaAccordee && (
        <div className="space-y-1">
          <Label htmlFor="motif-remise" className="text-xs">
            Motif de la remise *
          </Label>
          <Textarea
            id="motif-remise"
            rows={2}
            maxLength={500}
            value={motif}
            onChange={(e) => onMotif(e.target.value)}
            placeholder="Client fidèle, gros volume, alignement sur un concurrent…"
            className="bg-white"
          />
        </div>
      )}
    </div>
  );
}
