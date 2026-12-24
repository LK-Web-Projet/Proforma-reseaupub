'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Calendar, Link2, Megaphone, Plus, RefreshCw, Search, Send } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDroits } from '@/components/DroitsProvider';
import { useActionEnCours } from '@/lib/useActionEnCours';
import { cn } from '@/lib/utils';
import { libelleDuree, libelleEtatEnvoi, libelleStatutCamptrack, proposerCampagnes, refusLignesCampagne, type DureeCampagne, type LigneCampagne } from '@/lib/campagnesCamptrack';
import { CampagnesCamptrackEditeur, chargerDonneesCamptrack, type CampagneVueCamptrack, type DonneesCamptrack } from '@/components/proforma/CampagnesCamptrackEditeur';

const COULEURS_STATUT: Record<string, string> = {
  A_PLANIFIER: 'bg-amber-50 text-amber-800 border-amber-200',
  PLANIFIEE: 'bg-blue-50 text-blue-700 border-blue-200',
  EN_COURS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  TERMINEE: 'bg-slate-100 text-slate-700 border-slate-200',
  ANNULEE: 'bg-red-50 text-red-700 border-red-200',
};

const dateFr = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('fr-FR') : '');

async function appeler(url: string, corps?: unknown): Promise<{ message?: string; enAttente?: number; refusees?: number } & Record<string, unknown>> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corps ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Opération impossible.');
  return data;
}

function toastBilan(data: { message?: string; enAttente?: number; refusees?: number }) {
  if (!data.message) return;
  (data.enAttente || data.refusees ? toast.warning : toast.success)(data.message);
}

/**
 * Encadré « Campagnes CampTrack » de la fiche d'une proforma : les campagnes vues dans CampTrack (y
 * compris « à planifier »), les envois pas encore reçus (en attente ou refusés) avec « Renvoyer », et,
 * pour une proforma validée, « Créer dans CampTrack » et « Joindre une campagne existante ».
 */
export function CampagnesCamptrackCard({ invoiceId, version }: { invoiceId: string; version: number }) {
  const { peut } = useDroits();
  const peutEcrire = peut('proforma.valider') || peut('proforma.modifier');
  const [donnees, setDonnees] = useState<DonneesCamptrack | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fenetre, setFenetre] = useState<'CREER' | 'JOINDRE' | null>(null);
  const { enCours, lancer } = useActionEnCours();

  const charger = useCallback(async () => {
    try {
      setDonnees(await chargerDonneesCamptrack(invoiceId, true));
      setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Chargement impossible.');
    }
  }, [invoiceId]);

  useEffect(() => {
    void charger();
  }, [charger, version]);

  const renvoyer = (id?: string) =>
    lancer(`renvoyer-${id ?? 'tout'}`, async () => {
      try {
        toastBilan(await appeler(`/api/factures/${invoiceId}/camptrack/renvoyer`, id ? { id } : {}));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Renvoi impossible.');
      }
      await charger();
    });

  const campagnes: CampagneVueCamptrack[] = donnees?.campagnes?.ok ? donnees.campagnes.liste : [];
  const enAttente = (donnees?.fiches ?? []).filter((f) => f.etat !== 'ENVOYEE');
  // Envois montrés : ceux pas encore reçus ; tous si CampTrack ne répond pas (sa liste manque).
  const fichesAMontrer = donnees?.campagnes?.ok ? enAttente : donnees?.fiches ?? [];
  const total = campagnes.length;

  return (
    <Card className="border-none shadow-md">
      <CardHeader className="border-b bg-slate-50/50">
        <CardTitle className="flex items-center justify-between gap-2 text-lg text-primary">
          <span className="flex items-center gap-2">
            <Megaphone className="h-5 w-5" /> Campagne{total > 1 ? 's' : ''} CampTrack
          </span>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => void charger()} aria-label="Actualiser" title="Actualiser">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 pt-6">
        {erreur && <p className="text-sm text-destructive">{erreur}</p>}
        {!donnees && !erreur && <p className="text-sm text-muted-foreground">Chargement…</p>}

        {donnees?.campagnes && !donnees.campagnes.ok && (
          <p className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {donnees.campagnes.erreur} Les campagnes ne peuvent pas être affichées pour le moment.
          </p>
        )}

        {campagnes.map((c) => (
          <div key={c.id} className="rounded-xl border bg-slate-50 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-bold text-slate-800">{c.nom}</p>
              <Badge variant="outline" className={cn('shrink-0 text-[10px] font-bold', COULEURS_STATUT[c.statut])}>
                {libelleStatutCamptrack(c.statut)}
              </Badge>
            </div>
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              {c.numero && <span className="font-mono">{c.numero}</span>}
              {c.dateDebut && c.dateFin ? (
                <>
                  {c.numero && ' · '}
                  <Calendar className="h-3 w-3" /> {dateFr(c.dateDebut)} → {dateFr(c.dateFin)}
                </>
              ) : (
                c.a_planifier && 'Dates à donner dans CampTrack (« Planifier »)'
              )}
            </p>
          </div>
        ))}

        {fichesAMontrer.map((f) => (
            <div
              key={f.id}
              className={cn(
                'rounded-xl border p-3',
                f.etat === 'ERREUR' ? 'border-red-200 bg-red-50/50' : f.etat === 'A_ENVOYER' ? 'border-amber-200 bg-amber-50/50' : 'bg-slate-50'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-slate-800">
                  {f.nomCampagne}
                  {f.campagneNumero && <span className="ml-1 font-mono text-xs font-normal text-muted-foreground">{f.campagneNumero}</span>}
                </p>
                <Badge variant="outline" className={cn('shrink-0 text-[10px]', f.etat === 'ERREUR' ? 'text-red-700' : f.etat === 'A_ENVOYER' ? 'text-amber-800' : 'text-slate-700')}>
                  {libelleEtatEnvoi(f.etat, f.resultat)}
                </Badge>
              </div>
              {f.erreur && <p className="mt-1 text-xs text-slate-700">{f.erreur}</p>}
              {f.etat !== 'ENVOYEE' && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {f.etat === 'A_ENVOYER' ? 'Renvoyée automatiquement toutes les quelques minutes.' : 'Corrigez puis renvoyez (« Créer dans CampTrack » pour changer les valeurs).'}
                {f.tentatives > 0 && ` ${f.tentatives} essai(s)${f.dernierEssaiLe ? `, dernier le ${new Date(f.dernierEssaiLe).toLocaleString('fr-FR')}` : ''}.`}
              </p>
              )}
              {peutEcrire && f.etat !== 'ENVOYEE' && (
                <Button size="sm" variant="outline" className="mt-2 h-7 text-xs" loading={enCours(`renvoyer-${f.id}`)} onClick={() => renvoyer(f.id)}>
                  <Send className="mr-1 h-3.5 w-3.5" /> Renvoyer
                </Button>
              )}
            </div>
          ))}

        {donnees && total === 0 && enAttente.length === 0 && !(donnees.campagnes && !donnees.campagnes.ok) && (
          <p className="text-sm italic text-muted-foreground">
            {donnees.envoiPossible ? 'Aucune campagne CampTrack pour cette proforma.' : 'Les campagnes se créent dans CampTrack à la validation de la proforma.'}
          </p>
        )}

        {donnees?.envoiPossible && peutEcrire && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={() => setFenetre('CREER')} disabled={!donnees.nomCampagne} title={donnees.nomCampagne ? undefined : 'Donnez d’abord le nom de la campagne.'}>
              <Plus className="mr-1 h-4 w-4" /> Créer dans CampTrack
            </Button>
            <Button size="sm" variant="outline" onClick={() => setFenetre('JOINDRE')}>
              <Link2 className="mr-1 h-4 w-4" /> Joindre une campagne existante
            </Button>
            {enAttente.length > 1 && (
              <Button size="sm" variant="outline" loading={enCours('renvoyer-tout')} onClick={() => renvoyer()}>
                <Send className="mr-1 h-4 w-4" /> Tout renvoyer
              </Button>
            )}
          </div>
        )}
      </CardContent>

      {donnees && (
        <CreerCampagnesDialog
          open={fenetre === 'CREER'}
          onOpenChange={(o) => !o && setFenetre(null)}
          invoiceId={invoiceId}
          donnees={donnees}
          onFait={async () => {
            setFenetre(null);
            await charger();
          }}
        />
      )}
      <JoindreCampagneDialog
        open={fenetre === 'JOINDRE'}
        onOpenChange={(o) => !o && setFenetre(null)}
        invoiceId={invoiceId}
        onFait={async () => {
          setFenetre(null);
          await charger();
        }}
      />
    </Card>
  );
}

/** « Créer dans CampTrack » pour une proforma déjà validée : mêmes campagnes qu'à la validation. */
function CreerCampagnesDialog({
  open,
  onOpenChange,
  invoiceId,
  donnees,
  onFait,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  invoiceId: string;
  donnees: DonneesCamptrack;
  onFait: () => Promise<void>;
}) {
  const [lignes, setLignes] = useState<LigneCampagne[] | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const proposees = lignes ?? proposerCampagnes({
    lignes: donnees.lignes,
    serviceDuProduit: donnees.serviceDuProduit,
    services: donnees.services,
    servicesProforma: donnees.servicesProforma,
    fiches: donnees.fiches,
  });
  const refus = proposees.length === 0 ? 'Ajoutez au moins une campagne.' : refusLignesCampagne(proposees);

  const fermer = (o: boolean) => {
    if (envoi) return;
    if (!o) setLignes(null);
    onOpenChange(o);
  };

  const envoyer = async () => {
    if (refus) return;
    setEnvoi(true);
    try {
      toastBilan(await appeler(`/api/factures/${invoiceId}/camptrack`, { lignes: proposees }));
      setLignes(null);
      await onFait();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Envoi impossible.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={fermer}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-fuchsia-600" /> Créer dans CampTrack
          </DialogTitle>
          <DialogDescription>
            Une campagne par service et par durée, au nom de « {donnees.nomCampagne} ». Une campagne déjà envoyée (même service, même durée) est mise
            à jour tant qu’elle n’a pas commencé ; CampTrack n’en crée jamais deux.
          </DialogDescription>
        </DialogHeader>
        <CampagnesCamptrackEditeur lignes={proposees} onChange={setLignes} services={donnees.services} nomCampagne={donnees.nomCampagne ?? ''} />
        <DialogFooter className="items-center gap-2">
          {refus && proposees.length > 1 && <p className="mr-auto text-xs font-medium text-amber-800">{refus}</p>}
          <Button type="button" variant="outline" onClick={() => fermer(false)} disabled={envoi}>
            Annuler
          </Button>
          <Button type="button" onClick={envoyer} loading={envoi} disabled={!!refus}>
            Envoyer à CampTrack
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** « Joindre une campagne existante » : campagnes du client dans CampTrack, ou recherche par numéro / nom. */
function JoindreCampagneDialog({
  open,
  onOpenChange,
  invoiceId,
  onFait,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  invoiceId: string;
  onFait: () => Promise<void>;
}) {
  const [recherche, setRecherche] = useState('');
  const [resultats, setResultats] = useState<{ pour: string; liste: CampagneVueCamptrack[] } | { pour: string; erreur: string } | null>(null);
  const [choisie, setChoisie] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!open) return;
    const q = recherche.trim();
    if (q.length === 1) return;
    let annule = false;
    const minuterie = setTimeout(async () => {
      try {
        const res = await fetch(`/api/factures/${invoiceId}/camptrack/joindre${q ? `?recherche=${encodeURIComponent(q)}` : ''}`);
        const data = await res.json().catch(() => ({}));
        if (annule) return;
        if (!res.ok) setResultats({ pour: q, erreur: typeof data.error === 'string' ? data.error : 'Recherche impossible.' });
        else setResultats({ pour: q, liste: Array.isArray(data) ? data : [] });
      } catch {
        if (!annule) setResultats({ pour: q, erreur: 'Recherche impossible.' });
      }
    }, q ? 350 : 0);
    return () => {
      annule = true;
      clearTimeout(minuterie);
    };
  }, [open, recherche, invoiceId]);

  const fermer = (o: boolean) => {
    if (envoi) return;
    if (!o) {
      setRecherche('');
      setResultats(null);
      setChoisie(null);
    }
    onOpenChange(o);
  };

  const joindre = async () => {
    if (!choisie) return;
    setEnvoi(true);
    try {
      const data = await appeler(`/api/factures/${invoiceId}/camptrack/joindre`, { campagneId: choisie });
      const precedente = typeof data.proformaPrecedente === 'string' ? data.proformaPrecedente : null;
      toast.success(precedente ? `Campagne jointe (elle était jointe à ${precedente}).` : 'Campagne jointe à cette proforma.');
      fermer(false);
      await onFait();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Rattachement impossible.');
    } finally {
      setEnvoi(false);
    }
  };

  const q = recherche.trim();
  const etat = q.length === 1 ? 'COURT' : !resultats || resultats.pour !== q ? 'CHARGEMENT' : 'erreur' in resultats ? 'ERREUR' : 'OK';
  const liste = etat === 'OK' && resultats && 'liste' in resultats ? resultats.liste : [];

  return (
    <Dialog open={open} onOpenChange={fermer}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-fuchsia-600" /> Joindre une campagne existante
          </DialogTitle>
          <DialogDescription>
            Campagnes du client dans CampTrack. Si sa fiche CampTrack n’est pas encore reliée, cherchez par numéro ou par nom de campagne.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Numéro (RP-CAMP-…) ou nom de campagne" value={recherche} onChange={(e) => setRecherche(e.target.value)} autoFocus />
        </div>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {etat === 'COURT' && <p className="text-sm text-muted-foreground">Tapez au moins 2 caractères.</p>}
          {etat === 'CHARGEMENT' && <p className="text-sm text-muted-foreground">Recherche…</p>}
          {etat === 'ERREUR' && resultats && 'erreur' in resultats && <p className="text-sm text-destructive">{resultats.erreur}</p>}
          {etat === 'OK' && liste.length === 0 && (
            <p className="text-sm text-muted-foreground">{q ? 'Aucune campagne trouvée.' : 'Aucune campagne pour ce client dans CampTrack : cherchez par numéro ou par nom.'}</p>
          )}
          {liste.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setChoisie(c.id)}
                className={cn('w-full rounded-lg border p-3 text-left transition-colors hover:bg-muted/50', choisie === c.id && 'border-primary bg-primary/5')}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold">{c.nom}</span>
                  <Badge variant="outline" className={cn('shrink-0 text-[10px]', COULEURS_STATUT[c.statut])}>
                    {libelleStatutCamptrack(c.statut)}
                  </Badge>
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {c.numero}
                  {c.dateDebut && c.dateFin && ` · ${dateFr(c.dateDebut)} → ${dateFr(c.dateFin)}`}
                  {c.service && ` · ${c.service.nom}`}
                  {c.duree ? ` · ${libelleDuree(c.duree as DureeCampagne)}` : ''}
                </span>
              </button>
            ))}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => fermer(false)} disabled={envoi}>
            Annuler
          </Button>
          <Button type="button" onClick={joindre} loading={envoi} disabled={!choisie}>
            Joindre à cette proforma
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
