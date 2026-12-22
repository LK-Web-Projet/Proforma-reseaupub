'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Check, FileText, History, RotateCcw, TrendingDown, Undo2, UserRound, Zap } from 'lucide-react';
import { IconeActivite, PreuveEchange, type Activite } from '@/components/crm/Activites';
import { LIBELLES_RESULTAT } from '@/lib/crmActivites';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  DESCRIPTIONS_ETAPE,
  ETAPES_FIL,
  LIBELLES_ETAPE,
  libelleEtape,
  rangEtape,
  type EtapeClient,
} from '@/lib/crmEtapes';
import { LIBELLES_MOTIF_PERTE, MOTIFS_PERTE, PRECISION_MOTIF_PERTE, refusMotifPerte, resumeMotifPerte, type MotifPerte } from '@/lib/motifPerte';
import { libelleChampFicheClient, libelleSourceFicheClient } from '@/lib/ficheClientHistorique';

/** Couleurs d'une étape (pastille, segment actif du fil d'Ariane). */
export const COULEURS_ETAPE: Record<EtapeClient, { pastille: string; actif: string }> = {
  PROSPECT: { pastille: 'bg-slate-100 text-slate-700', actif: 'bg-slate-600 text-white' },
  DISCUSSION: { pastille: 'bg-sky-100 text-sky-800', actif: 'bg-sky-600 text-white' },
  DEVIS: { pastille: 'bg-indigo-100 text-indigo-800', actif: 'bg-indigo-600 text-white' },
  CLIENT: { pastille: 'bg-emerald-100 text-emerald-800', actif: 'bg-emerald-600 text-white' },
  FIDELE: { pastille: 'bg-amber-100 text-amber-800', actif: 'bg-amber-500 text-white' },
  PERDU: { pastille: 'bg-red-100 text-red-700', actif: 'bg-red-600 text-white' },
};

export function BadgeEtape({ etape, className }: { etape: string | null | undefined; className?: string }) {
  const e = (etape ?? 'PROSPECT') as EtapeClient;
  return (
    <Badge variant="outline" className={cn('border-transparent text-[10px] font-semibold', COULEURS_ETAPE[e]?.pastille, className)}>
      {libelleEtape(e)}
    </Badge>
  );
}

export interface EtapeHistorique {
  id: string;
  ancienne: EtapeClient | null;
  nouvelle: EtapeClient;
  automatique: boolean;
  motif: string | null;
  reference: string | null;
  auteurNom: string | null;
  auteurEmail: string | null;
  createdAt: string;
}

export interface FicheHistorique {
  id: string;
  champ: string;
  ancienneValeur: string | null;
  nouvelleValeur: string | null;
  source: string;
  reference: string | null;
  auteurNom: string | null;
  auteurEmail: string | null;
  createdAt: string;
}

const jour = (d: string | Date) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const jourHeure = (d: string | Date) =>
  new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Fil d'Ariane du client : Prospect → En discussion → Devis envoyé → Client → Fidélisé. Étape en cours en
 * couleur, étapes passées cochées, date de passage au survol. « Perdu » : bandeau rouge avec le motif.
 */
export function FilAriane({
  etape,
  depuis,
  historique,
  motifPerte,
  motifPerteDetail,
}: {
  etape: EtapeClient;
  depuis: string;
  historique: EtapeHistorique[];
  motifPerte?: string | null;
  motifPerteDetail?: string | null;
}) {
  const perdu = etape === 'PERDU';
  // Dernière étape atteinte avant la perte (pour situer le client sur le fil).
  const avantPerte = perdu ? historique.find((h) => h.nouvelle === 'PERDU')?.ancienne ?? null : null;
  const rangActuel = rangEtape(perdu ? avantPerte ?? 'PROSPECT' : etape);
  const entree = (e: EtapeClient) => historique.find((h) => h.nouvelle === e)?.createdAt ?? null;

  return (
    <div className="space-y-2">
      <ol className="flex w-full overflow-x-auto rounded-lg border bg-white text-xs" aria-label="Étape du client">
        {ETAPES_FIL.map((e, i) => {
          const fait = i < rangActuel;
          const actif = i === rangActuel && !perdu;
          const date = e === etape ? depuis : entree(e);
          return (
            <li
              key={e}
              aria-current={actif ? 'step' : undefined}
              title={`${DESCRIPTIONS_ETAPE[e]}${date ? ` — depuis le ${jour(date)}` : ''}`}
              className={cn(
                'relative flex min-w-[110px] flex-1 items-center justify-center gap-1.5 px-3 py-2.5 font-medium',
                i > 0 && 'border-l',
                actif ? COULEURS_ETAPE[e].actif : fait ? 'bg-slate-50 text-slate-700' : 'text-muted-foreground',
                perdu && 'opacity-60'
              )}
            >
              {fait && <Check className="h-3.5 w-3.5 text-emerald-600" />}
              <span className="whitespace-nowrap">{LIBELLES_ETAPE[e]}</span>
              {actif && <span className="ml-1 hidden text-[10px] font-normal opacity-90 sm:inline">depuis le {jour(depuis)}</span>}
            </li>
          );
        })}
      </ol>
      {perdu && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <TrendingDown className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-semibold">Perdu depuis le {jour(depuis)}</span>
            {motifPerte && <> — {resumeMotifPerte(motifPerte, motifPerteDetail)}</>}
            <p className="text-xs text-red-700">Une nouvelle proforma envoyée ou validée le fera repartir tout seul ; « Reprendre » le remet en discussion.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** Libellé du bouton pour aller vers `cible` depuis `actuelle`. */
export function libelleAction(actuelle: EtapeClient, cible: EtapeClient): string {
  if (cible === 'PERDU') return 'Marquer perdu';
  if (actuelle === 'PERDU') return cible === 'DISCUSSION' ? 'Reprendre' : `Reprendre en « ${LIBELLES_ETAPE[cible]} »`;
  if (rangEtape(cible) < rangEtape(actuelle)) return `Revenir à « ${LIBELLES_ETAPE[cible]} »`;
  return cible === 'DISCUSSION' ? 'Passer en discussion' : `Passer à « ${LIBELLES_ETAPE[cible]} »`;
}

/** Boutons des changements d'étape permis à la main (calculés par le serveur), et leur fenêtre. */
export function ActionsEtape({
  clientId,
  etape,
  permises,
  onChange,
}: {
  clientId: string;
  etape: EtapeClient;
  permises: EtapeClient[];
  onChange: () => void;
}) {
  const [cible, setCible] = useState<EtapeClient | null>(null);
  if (permises.length === 0) return null;
  // Avancer d'abord, puis reprendre, puis perdre, puis reculer.
  const ordre = (e: EtapeClient) => (e === 'PERDU' ? 2 : etape !== 'PERDU' && rangEtape(e) < rangEtape(etape) ? 3 : etape === 'PERDU' ? 1 : 0);
  const triees = [...permises].sort((a, b) => ordre(a) - ordre(b) || rangEtape(b) - rangEtape(a));
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {triees.map((e) => {
          const recul = e !== 'PERDU' && etape !== 'PERDU' && rangEtape(e) < rangEtape(etape);
          return (
            <Button
              key={e}
              type="button"
              size="sm"
              variant={e === 'PERDU' ? 'outline' : recul ? 'ghost' : 'default'}
              className={cn('h-8', e === 'PERDU' && 'border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800')}
              onClick={() => setCible(e)}
            >
              {e === 'PERDU' ? (
                <TrendingDown className="mr-1.5 h-3.5 w-3.5" />
              ) : etape === 'PERDU' ? (
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              ) : recul ? (
                <Undo2 className="mr-1.5 h-3.5 w-3.5" />
              ) : (
                <ArrowRight className="mr-1.5 h-3.5 w-3.5" />
              )}
              {libelleAction(etape, e)}
            </Button>
          );
        })}
      </div>
      <ChangementEtapeDialog
        clientId={clientId}
        actuelle={etape}
        cible={cible}
        onFermer={() => setCible(null)}
        onFait={() => {
          setCible(null);
          onChange();
        }}
      />
    </>
  );
}

/** Fenêtre de changement d'étape (motif de perte, raison d'un recul) ; `cible` null = fermée. */
export function ChangementEtapeDialog({
  clientId,
  actuelle,
  cible,
  onFermer,
  onFait,
}: {
  clientId: string;
  actuelle: EtapeClient;
  cible: EtapeClient | null;
  onFermer: () => void;
  onFait: () => void;
}) {
  const [motifPerte, setMotifPerte] = useState<MotifPerte | null>(null);
  const [precision, setPrecision] = useState('');
  const [note, setNote] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    setMotifPerte(null);
    setPrecision('');
    setNote('');
    setErreur(null);
  }, [cible]);

  if (!cible) return null;
  const perdu = cible === 'PERDU';
  const recul = !perdu && actuelle !== 'PERDU' && rangEtape(cible) < rangEtape(actuelle);
  const aidePrecision = motifPerte ? PRECISION_MOTIF_PERTE[motifPerte] : undefined;

  const confirmer = async () => {
    if (perdu) {
      const refus = refusMotifPerte(motifPerte, precision);
      if (refus) return setErreur(refus);
    }
    if (recul && note.trim().length < 3) return setErreur("Indiquez pourquoi l'étape recule (3 caractères au moins).");
    setErreur(null);
    setEnvoi(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/etape`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          etape: cible,
          motif: note.trim() || null,
          ...(perdu ? { motifPerte, motifPerteDetail: precision.trim() || null } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Le changement a échoué.');
      onFait();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !envoi && onFermer()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{libelleAction(actuelle, cible)}</DialogTitle>
          <DialogDescription>
            {LIBELLES_ETAPE[actuelle]} → {LIBELLES_ETAPE[cible]}. {perdu ? 'Pourquoi ce prospect est-il perdu ?' : DESCRIPTIONS_ETAPE[cible]}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {perdu && (
            <>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Motif de perte">
                {MOTIFS_PERTE.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={motifPerte === m}
                    onClick={() => {
                      setMotifPerte(m);
                      setErreur(null);
                    }}
                    className={cn(
                      'rounded-md border px-3 py-2 text-left text-sm transition-colors',
                      motifPerte === m ? 'border-red-400 bg-red-50 font-semibold text-red-800' : 'hover:bg-muted'
                    )}
                  >
                    {LIBELLES_MOTIF_PERTE[m]}
                  </button>
                ))}
              </div>
              {aidePrecision && (
                <div className="space-y-2">
                  <Label htmlFor="precision-perte-client">
                    {aidePrecision}
                    {motifPerte === 'AUTRE' ? ' *' : ''}
                  </Label>
                  <Input id="precision-perte-client" value={precision} maxLength={300} onChange={(e) => setPrecision(e.target.value)} />
                </div>
              )}
            </>
          )}
          <div className="space-y-2">
            <Label htmlFor="note-etape">{recul ? 'Pourquoi revenir en arrière ? *' : 'Note (facultatif)'}</Label>
            <Textarea
              id="note-etape"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={perdu ? 'Ce qui s’est passé…' : 'Premier rendez-vous fait, besoin confirmé…'}
            />
          </div>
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
          <Button onClick={confirmer} loading={envoi} disabled={envoi} variant={perdu ? 'destructive' : 'default'}>
            Confirmer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Proforma telle qu'affichée dans le fil (création). */
export interface ProformaFil {
  id: string;
  numero: string;
  objet: string;
  dateCreation: string;
  statut: string;
}

type Evenement =
  | { genre: 'etape'; date: string; h: EtapeHistorique }
  | { genre: 'fiche'; date: string; lignes: FicheHistorique[] }
  | { genre: 'activite'; date: string; a: Activite }
  | { genre: 'proforma'; date: string; p: ProformaFil };

type Filtre = 'tout' | 'activites' | 'suivi';

/**
 * Fil d'activité du client, du plus récent au plus ancien : activités faites ou annulées (appels,
 * rendez-vous, notes…), changements d'étape, proformas créées, modifications de la fiche. Les champs
 * modifiés en même temps (même auteur, même minute, même source) sont regroupés.
 */
export function HistoriqueClient({
  etapes,
  fiche,
  activites = [],
  proformas = [],
}: {
  etapes: EtapeHistorique[];
  fiche: FicheHistorique[];
  activites?: Activite[];
  proformas?: ProformaFil[];
}) {
  const [tout, setTout] = useState(false);
  const [filtre, setFiltre] = useState<Filtre>('tout');
  const groupes: Evenement[] = [];
  for (const l of fiche) {
    const cle = `${l.createdAt.slice(0, 16)}|${l.auteurEmail ?? ''}|${l.source}|${l.reference ?? ''}`;
    const dernier = groupes[groupes.length - 1];
    if (dernier?.genre === 'fiche') {
      const d = dernier.lignes[0];
      if (`${d.createdAt.slice(0, 16)}|${d.auteurEmail ?? ''}|${d.source}|${d.reference ?? ''}` === cle) {
        dernier.lignes.push(l);
        continue;
      }
    }
    groupes.push({ genre: 'fiche', date: l.createdAt, lignes: [l] });
  }
  const faites: Evenement[] = activites
    .filter((a) => a.statut !== 'PLANIFIEE')
    .map((a) => ({ genre: 'activite' as const, date: a.statut === 'FAITE' ? a.dateDebut : a.faiteLe ?? a.createdAt, a }));
  const tous: Evenement[] = [
    ...faites,
    ...proformas.map((p) => ({ genre: 'proforma' as const, date: p.dateCreation, p })),
    ...etapes.map((h) => ({ genre: 'etape' as const, date: h.createdAt, h })),
    ...groupes,
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const evenements = tous.filter((ev) => filtre === 'tout' || (filtre === 'activites' ? ev.genre === 'activite' : ev.genre !== 'activite'));
  const affiches = tout ? evenements : evenements.slice(0, 10);

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-primary" /> Fil d&apos;activité
          </CardTitle>
          <div className="inline-flex rounded-md border p-0.5 text-[11px]" role="radiogroup" aria-label="Filtrer le fil">
            {(
              [
                ['tout', 'Tout'],
                ['activites', 'Échanges'],
                ['suivi', 'Étapes et fiche'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={filtre === v}
                onClick={() => setFiltre(v)}
                className={cn('rounded px-2 py-0.5 font-medium', filtre === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {evenements.length === 0 ? (
          <p className="text-sm italic text-muted-foreground">Rien pour l&apos;instant.</p>
        ) : (
          <ol className="relative space-y-4 border-l pl-5">
            {affiches.map((ev) =>
              ev.genre === 'activite' ? (
                <li key={`a-${ev.a.id}`} className="relative">
                  <span className={cn('absolute -left-[31px] top-0 ring-4 ring-white rounded-full', ev.a.statut === 'ANNULEE' && 'opacity-50')}>
                    <IconeActivite type={ev.a.type} className="h-6 w-6" />
                  </span>
                  <p className={cn('text-sm font-medium text-slate-800', ev.a.statut === 'ANNULEE' && 'text-muted-foreground line-through')}>
                    {ev.a.objet}
                    {ev.a.resultat && (
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">{LIBELLES_RESULTAT[ev.a.resultat]}</span>
                    )}
                    {ev.a.statut === 'ANNULEE' && <span className="ml-1.5 text-[10px] font-normal no-underline">(annulée)</span>}
                  </p>
                  {ev.a.compteRendu && <p className="mt-0.5 whitespace-pre-line text-xs text-slate-700">{ev.a.compteRendu}</p>}
                  <p className="text-[11px] text-muted-foreground">
                    {jourHeure(ev.date)} · {ev.a.assigne?.nom ?? ev.a.createdBy?.nom ?? (ev.a.automatique ? 'automatique' : 'auteur inconnu')}
                    {ev.a.contact ? ` · avec ${ev.a.contact.nom}` : ''}
                    {ev.a.invoice ? ` · ${ev.a.invoice.numero}` : ''}
                  </p>
                  <PreuveEchange activite={ev.a} />
                </li>
              ) : ev.genre === 'proforma' ? (
                <li key={`p-${ev.p.id}`} className="relative">
                  <span className="absolute -left-[27px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-blue-700 ring-4 ring-white">
                    <FileText className="h-2.5 w-2.5" />
                  </span>
                  <p className="text-sm">
                    Proforma{' '}
                    <Link href={`/facture/${ev.p.id}`} className="font-medium text-primary hover:underline">
                      {ev.p.numero}
                    </Link>{' '}
                    créée — {ev.p.objet}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{jourHeure(ev.date)}</p>
                </li>
              ) : ev.genre === 'etape' ? (
                <li key={`e-${ev.h.id}`} className="relative">
                  <span className={cn('absolute -left-[27px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full ring-4 ring-white', COULEURS_ETAPE[ev.h.nouvelle].actif)}>
                    {ev.h.automatique ? <Zap className="h-2.5 w-2.5" /> : <UserRound className="h-2.5 w-2.5" />}
                  </span>
                  <p className="text-sm">
                    {ev.h.ancienne ? (
                      <>
                        <BadgeEtape etape={ev.h.ancienne} /> <ArrowRight className="mx-0.5 inline h-3 w-3 text-muted-foreground" /> <BadgeEtape etape={ev.h.nouvelle} />
                      </>
                    ) : (
                      <>
                        Entrée à l&apos;étape <BadgeEtape etape={ev.h.nouvelle} />
                      </>
                    )}
                  </p>
                  {ev.h.motif && <p className="mt-0.5 text-xs text-slate-700">{ev.h.motif}</p>}
                  <p className="text-[11px] text-muted-foreground">
                    {jourHeure(ev.h.createdAt)} · {ev.h.automatique ? 'automatique' : ev.h.auteurNom ?? ev.h.auteurEmail ?? 'auteur inconnu'}
                  </p>
                </li>
              ) : (
                <li key={`f-${ev.lignes[0].id}`} className="relative">
                  <span className="absolute -left-[27px] top-0.5 h-4 w-4 rounded-full bg-slate-200 ring-4 ring-white" />
                  <p className="text-sm font-medium text-slate-800">Fiche modifiée — {libelleSourceFicheClient(ev.lignes[0].source).toLowerCase()}</p>
                  <ul className="mt-0.5 space-y-0.5 text-xs text-slate-700">
                    {ev.lignes.map((l) => (
                      <li key={l.id}>
                        <span className="font-medium">{libelleChampFicheClient(l.champ)}</span> :{' '}
                        <span className="text-muted-foreground line-through decoration-slate-300">{l.ancienneValeur ?? 'vide'}</span> → {l.nouvelleValeur ?? 'vide'}
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-muted-foreground">
                    {jourHeure(ev.date)} · {ev.lignes[0].auteurNom ?? ev.lignes[0].auteurEmail ?? 'auteur inconnu'}
                    {ev.lignes[0].reference ? ` · ${ev.lignes[0].reference}` : ''}
                  </p>
                </li>
              )
            )}
          </ol>
        )}
        {evenements.length > 10 && (
          <Button variant="ghost" size="sm" className="mt-3 h-7 text-xs" onClick={() => setTout(!tout)}>
            {tout ? 'Voir moins' : `Voir tout (${evenements.length})`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
