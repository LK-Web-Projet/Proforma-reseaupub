'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeftRight, Check, GitMerge } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { CHAMPS_FUSION, choixParDefaut, estVide, LIBELLES_CHAMP_FUSION, type ChampFusion, type CoteFusion } from '@/lib/crmFusion';
import { libelleTypeClient, lireEcheancierHabituel, resumeEcheancier } from '@/lib/ficheClient';
import { LIBELLES_ETAPE, libelleOrigine, rangEtape, type EtapeClient } from '@/lib/crmEtapes';
import { PastilleEtiquette, type Etiquette } from '@/components/crm/FicheExtras';
import { ChoixClient, type ClientTrouve } from '@/components/crm/ChoixClient';

type FicheApercu = Partial<Record<ChampFusion, unknown>> & {
  id: string;
  nom: string;
  statut: EtapeClient;
  createdAt: string;
  remarques: string | null;
  responsable: { id: string; nom: string; prenom: string } | null;
  etiquettes: Etiquette[];
  compte: { proformas: number; ventes: number; activites: number; contacts: number };
};

export type ResultatFusion = { clientId: string; nom: string };

function afficher(champ: ChampFusion, f: FicheApercu): string | null {
  const v = f[champ];
  if (estVide(v)) return null;
  switch (champ) {
    case 'type':
      return libelleTypeClient(v as string);
    case 'origine':
      return libelleOrigine(v as string);
    case 'responsableId':
      return f.responsable ? `${f.responsable.nom} ${f.responsable.prenom}` : null;
    case 'potentiel':
      return `${Number(v).toLocaleString('fr-FR')} FCFA / an`;
    case 'echeancierHabituel': {
      const e = lireEcheancierHabituel(v);
      return e ? resumeEcheancier(e) : null;
    }
    default:
      return String(v);
  }
}

const memes = (a: unknown, b: unknown) => (estVide(a) && estVide(b)) || JSON.stringify(a) === JSON.stringify(b);

/**
 * Fusion de deux fiches du même client : on choisit la fiche gardée (l'autre disparaît), puis, pour
 * chaque champ rempli des deux côtés avec des valeurs différentes, la valeur à garder. Proformas,
 * activités, contacts, historiques et étiquettes passent tous sur la fiche gardée.
 */
export function FusionClientsDialog({
  ouvert,
  onFermer,
  aId,
  bId,
  onFusionne,
}: {
  ouvert: boolean;
  onFermer: () => void;
  aId: string | null;
  bId: string | null;
  onFusionne: (r: ResultatFusion) => void;
}) {
  const [fiches, setFiches] = useState<{ a: FicheApercu; b: FicheApercu } | null>(null);
  const [inverse, setInverse] = useState(false);
  const [choix, setChoix] = useState<Record<ChampFusion, CoteFusion> | null>(null);
  const [compris, setCompris] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!ouvert || !aId || !bId) return;
    setFiches(null);
    setErreur(null);
    setCompris(false);
    fetch(`/api/clients/fusion?a=${encodeURIComponent(aId)}&b=${encodeURIComponent(bId)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof d.error === 'string' ? d.error : 'Lecture impossible.');
        setFiches(d);
        // Par défaut : garder la fiche la plus riche (proformas, puis activités, puis la plus ancienne).
        const poids = (f: FicheApercu) => f.compte.proformas * 1000 + f.compte.activites * 10 + f.compte.contacts;
        setInverse(poids(d.b) > poids(d.a) || (poids(d.b) === poids(d.a) && d.b.createdAt < d.a.createdAt));
      })
      .catch((e) => setErreur(e instanceof Error ? e.message : 'Erreur réseau.'));
  }, [ouvert, aId, bId]);

  const garde = fiches ? (inverse ? fiches.b : fiches.a) : null;
  const absorbe = fiches ? (inverse ? fiches.a : fiches.b) : null;

  useEffect(() => {
    if (garde && absorbe) setChoix(choixParDefaut(garde, absorbe));
    setCompris(false);
  }, [garde, absorbe]);

  const etapeFinale = useMemo(() => {
    if (!garde || !absorbe) return null;
    const vivantes = [garde.statut, absorbe.statut].filter((e) => e !== 'PERDU');
    if (vivantes.length === 0) return 'PERDU' as EtapeClient;
    return vivantes.reduce((m, e) => (rangEtape(e) > rangEtape(m) ? e : m));
  }, [garde, absorbe]);

  const fusionner = async () => {
    if (!garde || !absorbe || !choix) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const res = await fetch('/api/clients/fusion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gardeId: garde.id, absorbeId: absorbe.id, choix }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof d.error === 'string' ? d.error : 'La fusion a échoué.');
      toast.success(`Fiches fusionnées dans « ${d.nom} ».`, {
        description: `${d.deplaces.proformas} proforma(s), ${d.deplaces.activites} activité(s), ${d.deplaces.contacts} contact(s) repris.`,
      });
      onFusionne({ clientId: d.clientId, nom: d.nom });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  const Colonne = ({ f, titre, ton }: { f: FicheApercu; titre: string; ton: 'garde' | 'absorbe' }) => (
    <div className={cn('rounded-lg border p-3', ton === 'garde' ? 'border-emerald-300 bg-emerald-50/50' : 'border-red-200 bg-red-50/40')}>
      <p className={cn('text-[11px] font-semibold uppercase tracking-wide', ton === 'garde' ? 'text-emerald-700' : 'text-red-700')}>{titre}</p>
      <p className="mt-0.5 font-semibold text-slate-900">{f.nom}</p>
      <p className="text-xs text-muted-foreground">
        {LIBELLES_ETAPE[f.statut]} · créée le {new Date(f.createdAt).toLocaleDateString('fr-FR')}
      </p>
      <p className="mt-1 text-xs text-slate-700">
        {f.compte.proformas} proforma(s) dont {f.compte.ventes} vente(s) · {f.compte.activites} activité(s) · {f.compte.contacts} contact(s)
      </p>
      {f.etiquettes.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-1">
          {f.etiquettes.map((e) => (
            <PastilleEtiquette key={e.id} e={e} className="px-1.5 py-0 text-[10px]" />
          ))}
        </p>
      )}
    </div>
  );

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && !envoi && onFermer()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitMerge className="h-5 w-5 text-primary" /> Fusionner deux fiches
          </DialogTitle>
          <DialogDescription>Tout ce qui est attaché à la fiche qui disparaît (proformas, activités, contacts, historiques, étiquettes) passe sur la fiche gardée.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {!fiches && !erreur && <p className="py-8 text-center text-sm text-muted-foreground">Lecture des deux fiches…</p>}
          {garde && absorbe && choix && (
            <>
              <div className="grid items-center gap-2 md:grid-cols-[1fr_auto_1fr]">
                <Colonne f={garde} titre="Fiche gardée" ton="garde" />
                <Button variant="outline" size="sm" onClick={() => setInverse((v) => !v)} title="Garder plutôt l'autre fiche">
                  <ArrowLeftRight className="h-4 w-4" />
                  <span className="ml-1 md:hidden">Inverser</span>
                </Button>
                <Colonne f={absorbe} titre="Disparaît (reprise dans l'autre)" ton="absorbe" />
              </div>

              <div className="overflow-hidden rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="w-40 px-3 py-2 font-medium">Champ</th>
                      <th className="px-3 py-2 font-medium">Fiche gardée</th>
                      <th className="px-3 py-2 font-medium">Fiche qui disparaît</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CHAMPS_FUSION.filter((c) => !estVide(garde[c]) || !estVide(absorbe[c])).map((c) => {
                      const g = afficher(c, garde);
                      const a = afficher(c, absorbe);
                      const conflit = !estVide(garde[c]) && !estVide(absorbe[c]) && !memes(garde[c], absorbe[c]);
                      const Cellule = ({ cote, texte }: { cote: CoteFusion; texte: string | null }) => {
                        const pris = choix[c] === cote;
                        return (
                          <td className="px-3 py-1.5 align-top">
                            {conflit ? (
                              <label className={cn('flex cursor-pointer items-start gap-2 rounded px-1.5 py-1', pris && 'bg-primary/10')}>
                                <input type="radio" name={`fusion-${c}`} className="mt-1 accent-primary" checked={pris} onChange={() => setChoix({ ...choix, [c]: cote })} />
                                <span className={cn(pris ? 'font-medium text-slate-900' : 'text-muted-foreground line-through')}>{texte}</span>
                              </label>
                            ) : (
                              <span className={cn('flex items-start gap-1.5 px-1.5 py-1', texte && pris ? 'text-slate-900' : 'text-muted-foreground')}>
                                {texte && pris && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                                {texte ?? <span className="italic">vide</span>}
                              </span>
                            )}
                          </td>
                        );
                      };
                      return (
                        <tr key={c} className={cn('border-t', conflit && 'bg-amber-50/40')}>
                          <td className="px-3 py-1.5 align-top text-xs font-medium text-slate-600">
                            {LIBELLES_CHAMP_FUSION[c]}
                            {conflit && <span className="block text-[10px] font-normal text-amber-700">à choisir</span>}
                          </td>
                          <Cellule cote="garde" texte={g} />
                          <Cellule cote="absorbe" texte={a} />
                        </tr>
                      );
                    })}
                    {(garde.remarques || absorbe.remarques) && (
                      <tr className="border-t">
                        <td className="px-3 py-1.5 text-xs font-medium text-slate-600">Remarques</td>
                        <td colSpan={2} className="px-3 py-1.5 text-xs text-muted-foreground">
                          Les remarques des deux fiches sont gardées, l&apos;une après l&apos;autre.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <p>
                  Après la fusion : <strong>{garde.compte.proformas + absorbe.compte.proformas}</strong> proforma(s),{' '}
                  <strong>{garde.compte.activites + absorbe.compte.activites}</strong> activité(s), <strong>{garde.compte.contacts + absorbe.compte.contacts}</strong> contact(s)
                  {etapeFinale && (
                    <>
                      {' '}
                      — étape « <strong>{LIBELLES_ETAPE[etapeFinale]}</strong> » au moins (la plus avancée des deux, ou plus si les proformas réunies le prouvent).
                    </>
                  )}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Les anciens liens vers « {absorbe.nom} » mèneront à la fiche gardée, et l&apos;application des campagnes la retrouvera aussi par l&apos;ancien nom.
                </p>
              </div>

              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={compris} onChange={(e) => setCompris(e.target.checked)} />
                <span>
                  J&apos;ai compris : la fiche « <strong>{absorbe.nom}</strong> » va disparaître. La fusion ne peut pas être défaite.
                </span>
              </label>
            </>
          )}
          {erreur && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{erreur}</p>}
        </DialogBody>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onFermer} disabled={envoi}>
            Annuler
          </Button>
          <Button onClick={fusionner} disabled={!compris || envoi || !garde} loading={envoi}>
            <GitMerge className="mr-1.5 h-4 w-4" /> Fusionner
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Sur la fiche d'un client : signale un doublon possible (même règle que l'alerte à la création) et
 * permet de fusionner avec une autre fiche choisie par son nom.
 */
export function FusionDepuisFiche({
  client,
  mode,
  onFusionne,
}: {
  client: { id: string; nom: string; ifu: string | null; telephone: string | null; email: string | null };
  /** « bouton » : bouton « Fusionner… » ; « alerte » : bandeau des doublons possibles (rien s'il n'y en a pas). */
  mode: 'bouton' | 'alerte';
  onFusionne: (r: ResultatFusion) => void;
}) {
  const [doublons, setDoublons] = useState<{ id: string; nom: string; raisons: string[] }[]>([]);
  const [choixOuvert, setChoixOuvert] = useState(false);
  const [autre, setAutre] = useState<ClientTrouve | null>(null);
  const [fusionAvec, setFusionAvec] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'alerte') return;
    const q = new URLSearchParams({ nom: client.nom, exclure: client.id });
    if (client.ifu) q.set('ifu', client.ifu);
    if (client.telephone) q.set('telephone', client.telephone);
    if (client.email) q.set('email', client.email);
    fetch(`/api/clients/doublons?${q}`)
      .then((r) => (r.ok ? r.json() : { doublons: [] }))
      .then((d) => setDoublons(Array.isArray(d.doublons) ? d.doublons : []))
      .catch(() => setDoublons([]));
  }, [mode, client.id, client.nom, client.ifu, client.telephone, client.email]);

  return (
    <>
      {mode === 'alerte' && doublons.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <GitMerge className="h-4 w-4 shrink-0" />
          <span className="font-medium">Doublon possible :</span>
          {doublons.slice(0, 3).map((d) => (
            <span key={d.id} className="inline-flex items-center gap-1">
              <a href={`/client/${d.id}`} target="_blank" rel="noreferrer" className="underline">
                {d.nom}
              </a>
              <span className="text-xs text-amber-800/80">({d.raisons.join(', ')})</span>
              <Button size="sm" variant="outline" className="h-6 bg-white px-2 text-xs" onClick={() => setFusionAvec(d.id)}>
                Fusionner
              </Button>
            </span>
          ))}
        </div>
      )}
      {mode === 'bouton' && (
        <Button variant="outline" size="sm" onClick={() => { setAutre(null); setChoixOuvert(true); }}>
          <GitMerge className="mr-2 h-4 w-4" /> Fusionner…
        </Button>
      )}
      <Dialog open={choixOuvert} onOpenChange={setChoixOuvert}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Fusionner « {client.nom} » avec…</DialogTitle>
            <DialogDescription>Choisissez l&apos;autre fiche du même client. Vous choisirez ensuite laquelle garder.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <ChoixClient id="fusion-autre" value={autre} onChange={setAutre} exclure={client.id} />
          </DialogBody>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setChoixOuvert(false)}>
              Annuler
            </Button>
            <Button
              disabled={!autre}
              onClick={() => {
                setChoixOuvert(false);
                setFusionAvec(autre!.id);
              }}
            >
              Continuer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <FusionClientsDialog ouvert={!!fusionAvec} onFermer={() => setFusionAvec(null)} aId={client.id} bId={fusionAvec} onFusionne={(r) => { setFusionAvec(null); onFusionne(r); }} />
    </>
  );
}
