'use client';

import { AlertTriangle, CheckCircle2, Loader2, ScanText, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ResultatLecture } from '@/lib/factureNormaliseeServeur';
import type { ChampFiche, PropositionFiche } from '@/lib/miseAJourFiche';
import { MiseAJourFicheChoix } from '@/components/MiseAJourFicheChoix';

export type { ResultatLecture };

/** Lit une facture normalisée déposée (rien n'est enregistré) ; `invoiceId` : proforma à comparer. */
export async function lireFactureNormalisee(fichier: File, invoiceId?: string | null): Promise<ResultatLecture> {
  const data = new FormData();
  data.append('file', fichier);
  if (invoiceId) data.append('invoiceId', invoiceId);
  const res = await fetch('/api/factures-normalisees/lire', { method: 'POST', body: data });
  const corps = await res.json().catch(() => null);
  if (!res.ok) throw new Error(corps?.error ?? 'Lecture de la facture impossible.');
  return corps as ResultatLecture;
}

/** La lecture interdit l'enregistrement (autre émetteur, facture déjà jointe ailleurs…). */
export const lectureBloquante = (r: ResultatLecture | null) => r?.controles.find((c) => c.niveau === 'BLOQUANT')?.message ?? null;

const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;

/** Résultat de la lecture : taux, ce qui a été lu, contrôles (vert : concordant, orange : à vérifier, rouge : refusé). */
export function LectureFactureApercu({
  resultat,
  enCours,
  messageIllisible = "Lecture automatique impossible (scan, photo ou autre document) : saisissez le numéro, le montant et la date d'émission.",
  piedDePage = "Le numéro, le montant et la date d'émission viennent du document : ils ne se modifient pas.",
  fiche,
  choixFiche = [],
  onChoixFiche,
}: {
  resultat: Pick<ResultatLecture, 'lisible' | 'lecture' | 'detection' | 'controles'> | null;
  enCours: boolean;
  messageIllisible?: string;
  piedDePage?: string;
  /** Fiche client / prestataire à compléter d'après la facture (cases à cocher). */
  fiche?: PropositionFiche | null;
  choixFiche?: ChampFiche[];
  onChoixFiche?: (choix: ChampFiche[]) => void;
}) {
  if (enCours) {
    return (
      <p className="flex items-center gap-2 rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Lecture de la facture…
      </p>
    );
  }
  if (!resultat) return null;
  if (!resultat.lisible || !resultat.lecture) {
    return (
      <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
        <ScanText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {messageIllisible}
      </p>
    );
  }
  const l = resultat.lecture;
  return (
    <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-xs">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
        <ScanText className="h-3.5 w-3.5 text-indigo-600" />
        Facture lue{resultat.detection ? ` à ${resultat.detection.taux} %` : ''} : n° {l.reference ?? '—'}
        {l.total !== null ? ` · ${fcfa(l.total)}` : ''}
        {l.dateEmission ? ` · émise le ${l.dateEmission.split('-').reverse().join('/')}` : ''}
        {l.paiements.length > 0 ? ` · ${l.paiements.map((p) => p.libelle.toLowerCase()).join(', ')}` : ''}
      </p>
      {resultat.detection && resultat.detection.manquants.length > 0 && (
        <p className="text-muted-foreground">Non trouvé : {resultat.detection.manquants.join(', ')}.</p>
      )}
      {l.aibPaye !== null && <p className="text-muted-foreground">AIB de {fcfa(l.aibPaye)} déjà payé en ligne (pas de retenue à faire).</p>}
      <ul className="space-y-1">
        {resultat.controles.map((c, i) => (
          <li
            key={i}
            className={cn(
              'flex items-start gap-1.5',
              c.niveau === 'OK' ? 'text-green-700' : c.niveau === 'AVERTISSEMENT' ? 'text-amber-700' : 'font-semibold text-red-700'
            )}
          >
            {c.niveau === 'OK' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : c.niveau === 'AVERTISSEMENT' ? (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            {c.message}
          </li>
        ))}
      </ul>
      {fiche && onChoixFiche && <MiseAJourFicheChoix proposition={fiche} choix={choixFiche} onChange={onChoixFiche} />}
      <p className="text-muted-foreground">{piedDePage}</p>
    </div>
  );
}
