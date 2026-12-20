'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Archive, Ban, TrendingDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  LIBELLES_MOTIF_PERTE,
  MOTIFS_PERTE,
  PRECISION_MOTIF_PERTE,
  refusMotifPerte,
  resumeMotifPerte,
  type MotifPerte,
} from '@/lib/motifPerte';

export interface SaisiePerte {
  motifPerte: MotifPerte;
  motifPerteDetail?: string;
}

/**
 * Motif de perte : demandé quand une proforma est archivée ou annulée sans avoir été soldée
 * (prix, délai, concurrent, sans réponse…). Sert au suivi des affaires perdues.
 */
export function MotifPerteDialog({
  cible,
  onFermer,
  onConfirmer,
}: {
  /** Statut demandé (« Archiver » ou « Annuler ») ; null = fenêtre fermée. */
  cible: string | null;
  onFermer: () => void;
  onConfirmer: (saisie: SaisiePerte) => Promise<void>;
}) {
  const [motif, setMotif] = useState<MotifPerte | null>(null);
  const [precision, setPrecision] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    setMotif(null);
    setPrecision('');
    setErreur(null);
  }, [cible]);

  const annulation = cible === 'Annuler';
  const aidePrecision = motif ? PRECISION_MOTIF_PERTE[motif] : undefined;

  const confirmer = async () => {
    const refus = refusMotifPerte(motif, precision);
    if (refus || !motif) return setErreur(refus ?? 'Choisissez le motif de la perte.');
    setErreur(null);
    setEnvoi(true);
    try {
      await onConfirmer({ motifPerte: motif, ...(precision.trim() ? { motifPerteDetail: precision.trim() } : {}) });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={!!cible} onOpenChange={(o) => !o && !envoi && onFermer()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {annulation ? <Ban className="h-5 w-5 text-red-600" /> : <Archive className="h-5 w-5 text-slate-600" />}
            {annulation ? 'Annuler la proforma' : 'Archiver la proforma'}
          </DialogTitle>
          <DialogDescription>Pourquoi cette affaire est-elle perdue ? Le motif sert au suivi des affaires perdues.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Motif de perte">
            {MOTIFS_PERTE.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={motif === m}
                onClick={() => {
                  setMotif(m);
                  setErreur(null);
                }}
                className={cn(
                  'rounded-md border px-3 py-2 text-left text-sm transition-colors',
                  motif === m ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'hover:bg-muted'
                )}
              >
                {LIBELLES_MOTIF_PERTE[m]}
              </button>
            ))}
          </div>
          {aidePrecision && (
            <div className="space-y-2">
              <Label htmlFor="precision-perte">
                {aidePrecision}
                {motif === 'AUTRE' ? ' *' : ''}
              </Label>
              <Input id="precision-perte" value={precision} maxLength={500} onChange={(e) => setPrecision(e.target.value)} />
            </div>
          )}
          {erreur && (
            <div className="flex items-center gap-2 rounded-md border border-red-100 bg-red-50 p-3 text-xs font-medium text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" /> {erreur}
            </div>
          )}
        </DialogBody>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onFermer} disabled={envoi}>
            Retour
          </Button>
          <Button onClick={confirmer} loading={envoi} disabled={envoi} variant={annulation ? 'destructive' : 'default'}>
            {annulation ? 'Annuler la proforma' : 'Archiver la proforma'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Rappel du motif sur la fiche d'une proforma archivée ou annulée (sauf archivée une fois soldée). */
export function MotifPerteBanniere({
  proforma,
  soldee,
}: {
  proforma: { statut: string; motifPerte?: string | null; motifPerteDetail?: string | null; perteLe?: string | Date | null; perteParNom?: string | null };
  /** Payée en entier : une proforma soldée puis archivée n'est pas une perte. */
  soldee: boolean;
}) {
  if (proforma.statut !== 'Archiver' && proforma.statut !== 'Annuler') return null;
  if (!proforma.motifPerte && proforma.statut === 'Archiver' && soldee) return null;
  const quand = proforma.perteLe ? new Date(proforma.perteLe).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
      <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
      <div>
        <span className="font-semibold">Motif de perte : </span>
        {proforma.motifPerte ? resumeMotifPerte(proforma.motifPerte, proforma.motifPerteDetail) : <span className="italic">non renseigné</span>}
        {(proforma.perteParNom || quand) && (
          <span className="text-muted-foreground">
            {' '}
            — {proforma.perteParNom ? `par ${proforma.perteParNom}` : ''}
            {proforma.perteParNom && quand ? ' ' : ''}
            {quand ? `le ${quand}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
