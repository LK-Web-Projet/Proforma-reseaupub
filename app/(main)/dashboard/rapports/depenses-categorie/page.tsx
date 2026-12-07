'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { toast } from 'sonner';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { AlertTriangle, ArrowLeft, Download, Info, Layers, Tags, TrendingDown, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { useDroits } from '@/components/DroitsProvider';
import { CategorieEcriture } from '@/components/caisse/CategorieEcriture';
import { cleCategorie, SANS_CATEGORIE } from '@/lib/budgetTypes';
import { decalerMois, moisCle } from '@/lib/depensesDepartement';
import {
  LIBELLES_ORIGINE_CAISSE,
  libelleCategorie,
  ORIGINES_DEPENSE_CAISSE,
  seriesCategories,
  syntheseCategories,
  type RapportDepensesCategorie,
} from '@/lib/depensesCategorie';
import { cn } from '@/lib/utils';

const fcfa = (v: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(v);
const fcfaCourt = (v: number) =>
  v >= 1_000_000 ? `${(v / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M` : v >= 1000 ? `${Math.round(v / 1000)} k` : String(v);
const moisCourt = (cle: string) => format(new Date(`${cle}-01T12:00:00`), 'MMM yy', { locale: fr });
const pct = (v: number) => `${Math.round(v * 100)} %`;

const TOUTES = 'all';
const PAR_PAGE = 100;

export default function DepensesCategoriePage() {
  const { peut } = useDroits();
  const courant = moisCle(new Date());
  const [periode, setPeriode] = useState({ from: decalerMois(courant, -5), to: courant });
  const [caisse, setCaisse] = useState(TOUTES);
  const [data, setData] = useState<RapportDepensesCategorie | null>(null);
  const [loading, setLoading] = useState(true);
  const [interdit, setInterdit] = useState(false);
  // Filtres du détail.
  const [filtreCategorie, setFiltreCategorie] = useState(TOUTES);
  const [filtreOrigine, setFiltreOrigine] = useState(TOUTES);
  const [nbAffiche, setNbAffiche] = useState(PAR_PAGE);

  const charger = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ from: periode.from, to: periode.to });
      if (caisse !== TOUTES) params.set('cashRegisterId', caisse);
      const res = await fetch(`/api/rapports/depenses-categorie?${params}`);
      if (res.status === 403) return void setInterdit(true);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setData(json);
    } catch {
      toast.error('Échec du chargement du rapport.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [periode.from, periode.to, caisse]);

  useEffect(() => {
    charger();
  }, [charger]);

  const synthese = useMemo(() => syntheseCategories(data?.depenses ?? []), [data]);
  const series = useMemo(() => seriesCategories(synthese.lignes), [synthese]);
  const pointsGraphique = useMemo(() => {
    if (!data) return [];
    return data.mois.map((m) => {
      const point: Record<string, string | number> = { mois: moisCourt(m) };
      for (const s of series) {
        point[s.nom] = synthese.lignes.filter((l) => s.cles.includes(l.cle)).reduce((t, l) => t + (l.parMois.get(m) ?? 0), 0);
      }
      return point;
    });
  }, [data, series, synthese]);
  const totauxMois = useMemo(
    () => new Map((data?.mois ?? []).map((m) => [m, synthese.lignes.reduce((t, l) => t + (l.parMois.get(m) ?? 0), 0)])),
    [data, synthese]
  );

  const detail = useMemo(
    () =>
      (data?.depenses ?? [])
        .filter((d) => filtreCategorie === TOUTES || cleCategorie(d.categorie) === filtreCategorie)
        .filter((d) => filtreOrigine === TOUTES || d.origine === filtreOrigine)
        .slice()
        .reverse(),
    [data, filtreCategorie, filtreOrigine]
  );
  useEffect(() => setNbAffiche(PAR_PAGE), [filtreCategorie, filtreOrigine, data?.from, data?.to]);

  const premiere = synthese.lignes.find((l) => l.cle !== SANS_CATEGORIE);
  const horsBudget = synthese.parOrigine.filter((o) => o.origine !== 'BUDGET').reduce((s, o) => s + o.montant, 0);
  const nomCaisse = caisse === TOUTES ? 'Toutes les caisses' : data?.caisses.find((c) => String(c.id) === caisse)?.name ?? '';

  const voirCategorie = (cle: string) => {
    setFiltreCategorie(cle);
    setFiltreOrigine(TOUTES);
    document.getElementById('detail-depenses')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const categorieModifiee = (id: number, categorie: string | null) =>
    setData((d) => (d ? { ...d, depenses: d.depenses.map((x) => (x.id === id ? { ...x, categorie } : x)) } : d));

  const exporter = () => {
    if (!data) return;
    if (data.depenses.length === 0) return void toast.warning('Aucune dépense à exporter sur cette période.');
    const classeur = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      classeur,
      XLSX.utils.json_to_sheet([
        ...synthese.lignes.map((l) => ({
          Catégorie: l.label,
          ...Object.fromEntries(data.mois.map((m) => [moisCourt(m), l.parMois.get(m) ?? 0])),
          'Total (FCFA)': l.total,
          'Part (%)': Math.round(l.part * 100),
          'Nombre de dépenses': l.nb,
        })),
        {
          Catégorie: 'Total',
          ...Object.fromEntries(data.mois.map((m) => [moisCourt(m), totauxMois.get(m) ?? 0])),
          'Total (FCFA)': synthese.total,
          'Part (%)': 100,
          'Nombre de dépenses': synthese.nb,
        },
      ]),
      'Par catégorie'
    );
    XLSX.utils.book_append_sheet(
      classeur,
      XLSX.utils.json_to_sheet(
        synthese.parOrigine.map((o) => ({
          Origine: LIBELLES_ORIGINE_CAISSE[o.origine],
          'Montant (FCFA)': o.montant,
          'Part (%)': Math.round(o.part * 100),
          'Nombre de dépenses': o.nb,
        }))
      ),
      'Par origine'
    );
    XLSX.utils.book_append_sheet(
      classeur,
      XLSX.utils.json_to_sheet(
        data.depenses.map((d) => ({
          Date: format(new Date(d.date), 'dd/MM/yyyy'),
          Libellé: d.libelle,
          Catégorie: libelleCategorie(cleCategorie(d.categorie)),
          Origine: LIBELLES_ORIGINE_CAISSE[d.origine],
          'Rattachée à': d.lien?.label ?? '',
          Caisse: d.caisse,
          'Montant (FCFA)': d.montant,
        }))
      ),
      'Détail des dépenses'
    );
    XLSX.writeFile(classeur, `Depenses_par_categorie_${data.from}_${data.to}.xlsx`);
    toast.success('Exportation réussie !');
  };

  if (interdit) {
    return (
      <div className="container mx-auto py-20 text-center text-muted-foreground">
        Ce rapport est réservé au circuit budget et aux personnes qui saisissent au journal de caisse.
      </div>
    );
  }

  return (
    <div className="container mx-auto py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b">
        <div className="min-w-0">
          <Link href="/dashboard/rapports" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-2">
            <ArrowLeft className="h-4 w-4 mr-1" /> Retour aux rapports
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight">Dépenses par catégorie</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Toutes les sorties du journal de caisse — budgets, factures de prestataires, campagnes et dépenses libres — rangées par catégorie.
          </p>
        </div>
        {peut('dashboard.exporter') && (
          <Button onClick={exporter} className="w-full md:w-auto" disabled={!data || loading}>
            <Download className="mr-2 h-4 w-4" /> Exporter (Excel)
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="pt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1">Du mois</label>
            <Input type="month" value={periode.from} max={periode.to} onChange={(e) => e.target.value && setPeriode((p) => ({ ...p, from: e.target.value }))} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Au mois</label>
            <Input type="month" value={periode.to} min={periode.from} onChange={(e) => e.target.value && setPeriode((p) => ({ ...p, to: e.target.value }))} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Caisse</label>
            <Select value={caisse} onValueChange={setCaisse}>
              <SelectTrigger><SelectValue placeholder="Toutes les caisses">{nomCaisse || undefined}</SelectValue></SelectTrigger>
              <SelectContent>
                <SelectItem value={TOUTES}>Toutes les caisses</SelectItem>
                {(data?.caisses ?? []).map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 w-full" />)}
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      ) : !data ? (
        <div className="text-center py-10 text-muted-foreground">Le rapport n&apos;a pas pu être chargé.</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-t-4 border-t-red-500">
              <CardContent className="pt-6 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Dépensé sur la période</p>
                  <p className="text-xl font-bold truncate">{fcfa(synthese.total)}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{synthese.nb} sortie(s) de caisse</p>
                </div>
                <div className="p-3 rounded-xl bg-red-100 text-red-700"><TrendingDown className="w-5 h-5" /></div>
              </CardContent>
            </Card>
            <Card className="border-t-4 border-t-blue-500">
              <CardContent className="pt-6 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Première catégorie</p>
                  <p className="text-xl font-bold truncate" title={premiere?.label}>{premiere?.label ?? '—'}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{premiere ? `${fcfa(premiere.total)} · ${pct(premiere.part)} du total` : 'Aucune dépense classée'}</p>
                </div>
                <div className="p-3 rounded-xl bg-blue-100 text-blue-700"><Tags className="w-5 h-5" /></div>
              </CardContent>
            </Card>
            <Card className="border-t-4 border-t-slate-400">
              <CardContent className="pt-6 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Hors ligne de budget</p>
                  <p className="text-xl font-bold truncate">{fcfa(horsBudget)}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Factures, campagnes, CampTrack et dépenses libres</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-100 text-slate-700"><Wallet className="w-5 h-5" /></div>
              </CardContent>
            </Card>
            <Card className={cn('border-t-4', synthese.nonCategorise.nb > 0 ? 'border-t-amber-500' : 'border-t-green-500')}>
              <CardContent className="pt-6 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">Non catégorisées</p>
                  <p className="text-xl font-bold truncate">{fcfa(synthese.nonCategorise.montant)}</p>
                  {synthese.nonCategorise.nb > 0 ? (
                    <button type="button" className="text-xs font-medium text-primary hover:underline mt-0.5" onClick={() => voirCategorie(SANS_CATEGORIE)}>
                      {synthese.nonCategorise.nb} sortie(s) à classer — voir
                    </button>
                  ) : (
                    <p className="text-xs text-muted-foreground mt-0.5">Toutes les sorties sont classées</p>
                  )}
                </div>
                <div className={cn('p-3 rounded-xl', synthese.nonCategorise.nb > 0 ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700')}>
                  <AlertTriangle className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Répartition par catégorie</CardTitle>
                <p className="text-xs text-muted-foreground">Cliquez sur une catégorie pour voir ses dépenses.</p>
              </CardHeader>
              <CardContent>
                {synthese.lignes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune sortie de caisse sur cette période.</p>
                ) : (
                  <ul className="space-y-1">
                    {synthese.lignes.map((l) => (
                      <li key={l.cle}>
                        <button type="button" onClick={() => voirCategorie(l.cle)} className="w-full space-y-1 rounded-md px-2 py-1.5 text-left hover:bg-muted/50">
                          <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span className={cn('min-w-0 truncate', l.cle === SANS_CATEGORIE && 'text-amber-800')}>
                              {l.label} <span className="text-xs text-muted-foreground">· {l.nb}</span>
                            </span>
                            <span className="shrink-0 font-semibold whitespace-nowrap">
                              {fcfa(l.total)} <span className="text-xs font-normal text-muted-foreground">· {pct(l.part)}</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden" aria-hidden>
                            <div className={cn('h-full rounded-full', l.cle === SANS_CATEGORIE ? 'bg-amber-400' : 'bg-[#2a78d6]')} style={{ width: `${l.part * 100}%` }} />
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2"><Layers className="h-4 w-4" /> Par origine</CardTitle>
                <p className="text-xs text-muted-foreground">Ce qui a provoqué la sortie de caisse.</p>
              </CardHeader>
              <CardContent>
                {synthese.parOrigine.length === 0 ? (
                  <p className="text-sm text-muted-foreground">—</p>
                ) : (
                  <ul className="space-y-3">
                    {synthese.parOrigine.map((o) => (
                      <li key={o.origine} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate">{LIBELLES_ORIGINE_CAISSE[o.origine]}</span>
                          <span className="shrink-0 font-semibold whitespace-nowrap">{fcfa(o.montant)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden" aria-hidden>
                            <div className="h-full rounded-full bg-slate-500" style={{ width: `${o.part * 100}%` }} />
                          </div>
                          <span className="text-[11px] text-muted-foreground w-24 text-right">{pct(o.part)} · {o.nb}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Évolution mois par mois</CardTitle>
              <p className="text-xs text-muted-foreground">Dépensé par catégorie, empilé : la hauteur d&apos;une barre est le total du mois.</p>
            </CardHeader>
            <CardContent>
              {series.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune dépense sur cette période.</p>
              ) : (
                <div className="h-[320px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={pointsGraphique} margin={{ left: 0, right: 8, top: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                      <XAxis dataKey="mois" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => fcfaCourt(Number(v))} width={48} />
                      <Tooltip formatter={(value, name) => [fcfa(Number(value)), String(name)]} cursor={{ fill: 'rgba(148,163,184,0.15)' }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      {series.map((s, i) => (
                        <Bar
                          key={s.nom}
                          dataKey={s.nom}
                          name={s.nom}
                          stackId="mois"
                          fill={s.couleur}
                          stroke="#ffffff"
                          strokeWidth={2}
                          radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                          maxBarSize={56}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
            {synthese.lignes.length > 0 && (
              <CardContent className="p-0 border-t overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-6">Catégorie</TableHead>
                      {data.mois.map((m) => (
                        <TableHead key={m} className="text-right capitalize whitespace-nowrap">{moisCourt(m)}</TableHead>
                      ))}
                      <TableHead className="text-right pr-6">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {synthese.lignes.map((l) => (
                      <TableRow key={l.cle}>
                        <TableCell className={cn('pl-6 font-medium whitespace-nowrap', l.cle === SANS_CATEGORIE && 'text-amber-800')}>{l.label}</TableCell>
                        {data.mois.map((m) => (
                          <TableCell key={m} className="text-right text-sm whitespace-nowrap">
                            {l.parMois.get(m) ? fcfaCourt(l.parMois.get(m)!) : '—'}
                          </TableCell>
                        ))}
                        <TableCell className="text-right pr-6 font-semibold whitespace-nowrap">{fcfaCourt(l.total)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="pl-6 font-semibold">Total</TableCell>
                      {data.mois.map((m) => (
                        <TableCell key={m} className="text-right text-sm font-semibold whitespace-nowrap">
                          {totauxMois.get(m) ? fcfaCourt(totauxMois.get(m)!) : '—'}
                        </TableCell>
                      ))}
                      <TableCell className="text-right pr-6 font-bold whitespace-nowrap">{fcfaCourt(synthese.total)}</TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </CardContent>
            )}
          </Card>

          <Card id="detail-depenses" className="scroll-mt-4">
            <CardHeader className="pb-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="text-base">Détail des dépenses</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {detail.length} sortie(s) · {fcfa(detail.reduce((s, d) => s + d.montant, 0))}
                  {data.peutClasser && ' — cliquez sur une catégorie pour la corriger (sauf celles qui viennent d’une ligne de budget).'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Select value={filtreCategorie} onValueChange={setFiltreCategorie}>
                  <SelectTrigger className="w-full sm:w-56"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TOUTES}>Toutes les catégories</SelectItem>
                    {synthese.lignes.map((l) => <SelectItem key={l.cle} value={l.cle}>{l.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={filtreOrigine} onValueChange={setFiltreOrigine}>
                  <SelectTrigger className="w-full sm:w-56"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TOUTES}>Toutes les origines</SelectItem>
                    {ORIGINES_DEPENSE_CAISSE.map((o) => <SelectItem key={o} value={o}>{LIBELLES_ORIGINE_CAISSE[o]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {detail.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-muted-foreground">Aucune dépense pour ce choix.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-6 w-24">Date</TableHead>
                        <TableHead>Libellé</TableHead>
                        <TableHead className="hidden md:table-cell">Origine</TableHead>
                        <TableHead>Catégorie</TableHead>
                        <TableHead className="text-right pr-6">Montant</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.slice(0, nbAffiche).map((d) => (
                        <TableRow key={d.id}>
                          <TableCell className="pl-6 text-sm whitespace-nowrap">{format(new Date(d.date), 'dd/MM/yyyy')}</TableCell>
                          <TableCell className="max-w-[320px]">
                            <span className="block truncate text-sm" title={d.libelle}>{d.libelle}</span>
                            <span className="block truncate text-[11px] text-muted-foreground">
                              {d.lien ? (
                                <Link href={d.lien.href} className="text-primary hover:underline">{d.lien.label}</Link>
                              ) : null}
                              {d.lien ? ' · ' : ''}
                              {d.caisse}
                            </span>
                          </TableCell>
                          <TableCell className="hidden md:table-cell text-xs text-muted-foreground whitespace-nowrap">{LIBELLES_ORIGINE_CAISSE[d.origine]}</TableCell>
                          <TableCell>
                            <CategorieEcriture
                              ecriture={{
                                id: d.id,
                                type: 'DEPENSE',
                                libelle: d.libelle,
                                categorie: d.categorie,
                                budgetDepense: d.categorieLigne ? { ligne: { categorie: d.categorieLigne } } : null,
                              }}
                              peutModifier={data.peutClasser}
                              onModifiee={(c) => categorieModifiee(d.id, c)}
                            />
                          </TableCell>
                          <TableCell className="text-right pr-6 font-semibold whitespace-nowrap">{fcfa(d.montant)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {detail.length > nbAffiche && (
                    <div className="p-4 text-center">
                      <Button variant="outline" size="sm" onClick={() => setNbAffiche((n) => n + PAR_PAGE)}>
                        Afficher {Math.min(PAR_PAGE, detail.length - nbAffiche)} de plus ({detail.length - nbAffiche} restante(s))
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex gap-2 rounded-md border bg-slate-50 p-3 text-xs text-muted-foreground">
            <Info className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>
                Chaque sortie compte à sa date d&apos;écriture au journal de caisse. <strong>Catégorie</strong> : celle de la ligne de budget payée si elle
                en a une, sinon celle choisie à la saisie. Ne comptent pas : les transferts entre caisses, les apports et les dépenses de budget annulées.
              </p>
              <p>
                Les sorties enregistrées avant la catégorie obligatoire apparaissent en « Non catégorisée » : on peut les classer ici ou depuis le
                journal de caisse.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
