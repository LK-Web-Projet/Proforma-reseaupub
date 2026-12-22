'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, Building2, Check, Gauge, Landmark, Plus, Tag, Trash2, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { versFcfa } from '@/lib/devises';
import { COULEURS_ETIQUETTE, MAX_ETIQUETTES_CLIENT, styleEtiquette, type CouleurEtiquette } from '@/lib/crmEtiquettes';
import { LIBELLES_TYPE_ACTIVITE } from '@/lib/crmActivites';
import type { Activite } from '@/components/crm/Activites';
import { useDroits } from '@/components/DroitsProvider';
import { DROIT_MONTANTS_STATS } from '@/lib/permissions';

export type Etiquette = { id: string; nom: string; couleur: string };

export function PastilleEtiquette({ e, className, onRetirer }: { e: Etiquette; className?: string; onRetirer?: () => void }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium', styleEtiquette(e.couleur), className)}>
      {e.nom}
      {onRetirer && (
        <button type="button" onClick={onRetirer} className="opacity-60 hover:opacity-100 pointer-coarse:-my-1 pointer-coarse:p-1.5 pointer-coarse:opacity-100" aria-label={`Retirer l'étiquette ${e.nom}`}>
          ×
        </button>
      )}
    </span>
  );
}

let etiquettesEnCache: Promise<(Etiquette & { nbClients: number })[]> | null = null;
export const viderCacheEtiquettes = () => {
  etiquettesEnCache = null;
};
/** Toutes les étiquettes (lues une fois, relues après une création). */
export function useEtiquettes(): [(Etiquette & { nbClients: number })[], () => void] {
  const [liste, setListe] = useState<(Etiquette & { nbClients: number })[]>([]);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    etiquettesEnCache ??= fetch('/api/crm/etiquettes')
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []);
    let actif = true;
    etiquettesEnCache.then((l) => actif && setListe(Array.isArray(l) ? l : []));
    return () => {
      actif = false;
    };
  }, [version]);
  return [
    liste,
    () => {
      viderCacheEtiquettes();
      setVersion((v) => v + 1);
    },
  ];
}

/** Étiquettes d'un client : pastilles, ajout depuis la liste, création d'une nouvelle (avec le droit). */
export function EtiquettesClient({
  clientId,
  etiquettes,
  peutModifier,
  peutCreer,
  onChange,
}: {
  clientId: string;
  etiquettes: Etiquette[];
  peutModifier: boolean;
  peutCreer: boolean;
  onChange: (l: Etiquette[]) => void;
}) {
  const [toutes, recharger] = useEtiquettes();
  const [nouveau, setNouveau] = useState('');
  const [couleur, setCouleur] = useState<CouleurEtiquette>('sky');
  const [ouvert, setOuvert] = useState(false);

  const enregistrer = async (ids: string[]) => {
    const res = await fetch(`/api/clients/${clientId}/etiquettes`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(typeof data.error === 'string' ? data.error : 'Enregistrement impossible.');
    onChange(data);
  };
  const basculer = (id: string) => {
    const ids = etiquettes.map((e) => e.id);
    void enregistrer(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  };
  const creer = async () => {
    const res = await fetch('/api/crm/etiquettes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nom: nouveau, couleur }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(typeof data.error === 'string' ? data.error : 'Création impossible.');
    setNouveau('');
    recharger();
    await enregistrer([...etiquettes.map((e) => e.id), data.id]);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Tag className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      {etiquettes.length === 0 && !peutModifier && <span className="text-xs italic text-muted-foreground">Aucune étiquette</span>}
      {etiquettes.map((e) => (
        <PastilleEtiquette key={e.id} e={e} onRetirer={peutModifier ? () => basculer(e.id) : undefined} />
      ))}
      {peutModifier && (
        <Popover open={ouvert} onOpenChange={setOuvert}>
          <PopoverTrigger asChild>
            <button type="button" className="inline-flex items-center gap-0.5 rounded-full border border-dashed px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted pointer-coarse:min-h-9 pointer-coarse:px-3 pointer-coarse:text-sm" disabled={etiquettes.length >= MAX_ETIQUETTES_CLIENT}>
              <Plus className="h-3 w-3" /> Étiquette
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-2" align="start">
            <div className="max-h-56 space-y-0.5 overflow-y-auto">
              {toutes.length === 0 && <p className="p-2 text-xs italic text-muted-foreground">Aucune étiquette pour l&apos;instant.</p>}
              {toutes.map((e) => {
                const pose = etiquettes.some((x) => x.id === e.id);
                return (
                  <button key={e.id} type="button" onClick={() => basculer(e.id)} className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs hover:bg-muted pointer-coarse:min-h-11 pointer-coarse:text-sm">
                    <PastilleEtiquette e={e} />
                    {pose && <Check className="h-3.5 w-3.5 text-primary" />}
                  </button>
                );
              })}
            </div>
            {peutCreer && (
              <div className="mt-2 space-y-1.5 border-t pt-2">
                <Input value={nouveau} onChange={(e) => setNouveau(e.target.value)} placeholder="Nouvelle étiquette" maxLength={40} className="h-8 text-xs" />
                <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Couleur">
                  {COULEURS_ETIQUETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={couleur === c}
                      aria-label={c}
                      onClick={() => setCouleur(c)}
                      className={cn('h-5 w-5 rounded-full border', styleEtiquette(c), couleur === c && 'ring-2 ring-primary ring-offset-1')}
                    />
                  ))}
                </div>
                <Button size="sm" className="h-7 w-full text-xs" disabled={nouveau.trim().length < 2} onClick={creer}>
                  Créer et ajouter
                </Button>
              </div>
            )}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

/** Bandeau « Type à préciser » : un clic pour dire entreprise, institution ou particulier. */
export function TypeAPreciser({ clientId, onFait }: { clientId: string; onFait: () => void }) {
  const choisir = async (type: string) => {
    const res = await fetch(`/api/clients/${clientId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return toast.error(typeof data.error === 'string' ? data.error : 'Enregistrement impossible.');
    toast.success('Type enregistré.');
    onFait();
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span className="font-medium">Type à préciser :</span>
      {[
        { v: 'ENTREPRISE', l: 'Entreprise', i: Building2 },
        { v: 'INSTITUTION', l: 'Institution / ONG', i: Landmark },
        { v: 'PARTICULIER', l: 'Particulier', i: UserRound },
      ].map(({ v, l, i: Icone }) => (
        <Button key={v} size="sm" variant="outline" className="h-7 bg-white px-2 text-xs" onClick={() => choisir(v)}>
          <Icone className="mr-1 h-3.5 w-3.5" /> {l}
        </Button>
      ))}
    </div>
  );
}

type FactureIndicateur = { statut: string; totalTTC: number | string; resteAPayer: number | string; devise: string; dateCreation: string; dateValidation?: string | null };

const VENTES = new Set(['Valider', 'Payer', 'Solde']);
const estVente = (f: FactureIndicateur) => VENTES.has(f.statut) || (f.statut === 'Archiver' && Number(f.resteAPayer) <= 0 && Number(f.totalTTC) > 0);
const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;

/**
 * Indicateurs du client (rapport de la fiche) : chiffre d'affaires, reste à encaisser, taux de
 * transformation de ses devis, délai moyen de signature, échanges des 90 derniers jours, dernier échange.
 */
export function IndicateursClient({ factures, activites }: { factures: FactureIndicateur[]; activites: Activite[] }) {
  // Sans « Voir les montants des statistiques » : ni chiffre d'affaires ni reste à encaisser, le nombre de ventes à la place.
  const { peut } = useDroits();
  const voitMontants = peut(DROIT_MONTANTS_STATS);
  const ind = useMemo(() => {
    const emises = factures.filter((f) => f.statut !== 'Brouillon');
    const ventes = factures.filter(estVente);
    const ca = ventes.reduce((s, f) => s + versFcfa(Number(f.totalTTC), f.devise), 0);
    const reste = ventes.reduce((s, f) => s + versFcfa(Number(f.resteAPayer), f.devise), 0);
    const delais = ventes.filter((f) => f.dateValidation).map((f) => (new Date(f.dateValidation!).getTime() - new Date(f.dateCreation).getTime()) / 86_400_000);
    const il90 = Date.now() - 90 * 86_400_000;
    const faites = activites.filter((a) => a.statut === 'FAITE' && a.type !== 'NOTE').sort((a, b) => b.dateDebut.localeCompare(a.dateDebut));
    return {
      ca,
      reste,
      taux: emises.length ? Math.round((ventes.length / emises.length) * 100) : null,
      emises: emises.length,
      ventes: ventes.length,
      delai: delais.length ? Math.round(delais.reduce((s, d) => s + d, 0) / delais.length) : null,
      echanges90: faites.filter((a) => new Date(a.dateDebut).getTime() >= il90).length,
      dernier: faites[0] ?? null,
      panier: ventes.length ? ca / ventes.length : null,
    };
  }, [factures, activites]);

  const tuiles: { l: string; v: string; d?: string }[] = [
    ...(voitMontants
      ? [
          { l: "Chiffre d'affaires", v: fcfa(ind.ca), d: ind.panier ? `Panier moyen ${fcfa(ind.panier)}` : undefined },
          { l: 'Reste à encaisser', v: fcfa(ind.reste) },
        ]
      : [{ l: 'Ventes', v: String(ind.ventes), d: 'Proformas validées, payées ou soldées' }]),
    { l: 'Devis transformés', v: ind.taux === null ? '—' : `${ind.taux} %`, d: `${ind.ventes} vente(s) sur ${ind.emises} proforma(s)` },
    { l: 'Délai de signature', v: ind.delai === null ? '—' : `${ind.delai} j`, d: 'De la proforma à la validation' },
    { l: 'Échanges (90 j)', v: String(ind.echanges90) },
    {
      l: 'Dernier échange',
      v: ind.dernier ? new Date(ind.dernier.dateDebut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '—',
      d: ind.dernier ? `${LIBELLES_TYPE_ACTIVITE[ind.dernier.type]} — il y a ${Math.floor((Date.now() - new Date(ind.dernier.dateDebut).getTime()) / 86_400_000)} j` : 'Aucun échange noté',
    },
  ];
  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Gauge className="h-4 w-4 text-primary" /> Indicateurs du client
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {tuiles.map((t) => (
          <div key={t.l}>
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t.l}</p>
            <p className="text-base font-semibold tabular-nums text-slate-900">{t.v}</p>
            {t.d && <p className="text-[11px] text-muted-foreground">{t.d}</p>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/**
 * Suppression d'une fiche sans proforma (droit « Supprimer un client ») : dit ce qui part avec elle et
 * demande de retaper le nom.
 */
export function SupprimerClient({ clientId, nom, nbActivites }: { clientId: string; nom: string; nbActivites: number }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const supprimer = async () => {
    setEnvoi(true);
    try {
      const res = await fetch(`/api/clients/${clientId}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(typeof d.error === 'string' ? d.error : 'Suppression impossible.');
      }
      toast.success(`« ${nom} » supprimé.`);
      router.push('/client');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
      setEnvoi(false);
    }
  };
  return (
    <>
      <Button variant="outline" size="sm" className="border-red-200 text-red-700 hover:bg-red-50" onClick={() => { setSaisie(''); setOuvert(true); }}>
        <Trash2 className="mr-2 h-4 w-4" /> Supprimer
      </Button>
      <Dialog open={ouvert} onOpenChange={(o) => !envoi && setOuvert(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer « {nom} » ?</DialogTitle>
            <DialogDescription>
              Définitif. Partent avec la fiche : ses personnes à contacter, ses {nbActivites} activité(s) et son historique. Pour un prospect abandonné, « Marquer perdu » garde la trace.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-2">
            <Label htmlFor="confirmer-nom">Retapez le nom pour confirmer</Label>
            <Input id="confirmer-nom" value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" />
          </DialogBody>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOuvert(false)} disabled={envoi}>
              Annuler
            </Button>
            <Button variant="destructive" onClick={supprimer} loading={envoi} disabled={envoi || saisie.trim().toLowerCase() !== nom.trim().toLowerCase()}>
              Supprimer définitivement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
