'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Calculator, CheckCircle2, FileText, Lock, LockOpen } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useDroits } from '@/components/DroitsProvider';
import { cn } from '@/lib/utils';

/** Billets et pièces du FCFA (BCEAO). */
const COUPURES = [10000, 5000, 2000, 1000, 500, 200, 100, 50, 25, 10, 5];

const fcfa = (n: number) => `${n.toLocaleString('fr-FR')} FCFA`;
const dateHeure = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const jour = (d: string) => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'UTC' });

interface Caisse {
  id: number;
  name: string;
  balance: number;
  view: boolean;
}
interface Arrete {
  id: number;
  cashRegister: { name: string };
  soldeTheorique: number;
  montantCompte: number;
  ecart: number;
  commentaire: string | null;
  auteurNom: string | null;
  auteurEmail: string;
  createdAt: string;
}
interface Cloture {
  dateCloture: string | null;
  historique: { id: number; dateVerrouillage: string | null; motif: string | null; auteurNom: string | null; auteurEmail: string; createdAt: string }[];
  controles: { libelle: string; nb: number; href: string | null }[] | null;
}

async function lire<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const corps = await res.json().catch(() => null);
  if (!res.ok) throw new Error(corps?.error ?? 'Une erreur est survenue.');
  return corps as T;
}
function envoyer<T>(url: string, corps: unknown) {
  return lire<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
}
const message = (e: unknown) => (e instanceof Error ? e.message : 'Erreur réseau.');

function ArreteDeCaisse() {
  const { peut } = useDroits();
  const [caisses, setCaisses] = useState<Caisse[]>([]);
  const [arretes, setArretes] = useState<Arrete[] | null>(null);
  const [caisseId, setCaisseId] = useState('');
  const [parBillets, setParBillets] = useState(true);
  const [billets, setBillets] = useState<Record<string, string>>({});
  const [montant, setMontant] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [corriger, setCorriger] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    try {
      const [c, a] = await Promise.all([lire<Caisse[]>('/api/cash-registers'), lire<Arrete[]>('/api/arretes-caisse')]);
      setCaisses(c.filter((x) => x.view));
      setArretes(a);
    } catch (e) {
      toast.error(message(e));
      setArretes((prev) => prev ?? []);
    }
  }, []);
  useEffect(() => {
    charger();
  }, [charger]);

  const caisse = caisses.find((c) => String(c.id) === caisseId) ?? null;
  const compteBillets = useMemo(() => COUPURES.reduce((s, v) => s + v * (parseInt(billets[v] ?? '', 10) || 0), 0), [billets]);
  const compte = parBillets ? compteBillets : Number(montant) || 0;
  const rempli = parBillets ? Object.values(billets).some((v) => v !== '') : montant !== '';
  const ecart = caisse && rempli ? Math.round((compte - caisse.balance) * 100) / 100 : 0;

  const enregistrer = async () => {
    if (!caisse) return void toast.error('Choisissez la caisse comptée.');
    if (!rempli) return void toast.error("Indiquez l'argent compté.");
    if (ecart !== 0 && !commentaire.trim()) return void toast.error("Expliquez l'écart entre l'argent compté et le solde.");
    setEnvoi(true);
    try {
      const a = await envoyer<{ id: number }>('/api/arretes-caisse', {
        cashRegisterId: caisse.id,
        ...(parBillets && compteBillets > 0
          ? { billets: Object.fromEntries(COUPURES.map((v) => [v, parseInt(billets[v] ?? '', 10) || 0])) }
          : { montantCompte: compte }),
        commentaire: commentaire.trim() || null,
        corrigerSolde: ecart !== 0 && corriger,
      });
      toast.success(`Arrêté de caisse n° ${a.id} enregistré.`);
      setBillets({});
      setMontant('');
      setCommentaire('');
      setCorriger(false);
      await charger();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="space-y-6">
      {peut('finance.arrete') && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calculator className="h-5 w-5" /> Compter une caisse
            </CardTitle>
            <CardDescription>
              Comptez l&apos;argent réellement présent (ou lisez le solde du compte), l&apos;application le compare à son propre solde et garde la trace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Caisse *</Label>
                <Select value={caisseId} onValueChange={setCaisseId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choisir la caisse" />
                  </SelectTrigger>
                  <SelectContent>
                    {caisses.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Façon de compter</Label>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant={parBillets ? 'default' : 'outline'} onClick={() => setParBillets(true)}>
                    Billets et pièces
                  </Button>
                  <Button type="button" size="sm" variant={parBillets ? 'outline' : 'default'} onClick={() => setParBillets(false)}>
                    Montant total (banque, Mobile Money)
                  </Button>
                </div>
              </div>
            </div>

            {parBillets ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {COUPURES.map((v) => (
                  <div key={v} className="space-y-1">
                    <Label htmlFor={`coupure-${v}`} className="text-xs text-muted-foreground">
                      {v.toLocaleString('fr-FR')} ×
                    </Label>
                    <Input
                      id={`coupure-${v}`}
                      type="number"
                      min={0}
                      step={1}
                      value={billets[v] ?? ''}
                      onChange={(e) => setBillets((prev) => ({ ...prev, [v]: e.target.value }))}
                      placeholder="0"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="max-w-xs space-y-2">
                <Label htmlFor="montant-compte">Solde lu sur le relevé (FCFA) *</Label>
                <Input id="montant-compte" type="number" min={0} value={montant} onChange={(e) => setMontant(e.target.value)} />
              </div>
            )}

            <div className="grid gap-3 rounded-md bg-muted/50 p-3 text-sm sm:grid-cols-3">
              <p>
                Argent compté
                <br />
                <strong className="text-base tabular-nums">{fcfa(compte)}</strong>
              </p>
              <p>
                Solde de l&apos;application
                <br />
                <strong className="text-base tabular-nums">{caisse ? fcfa(caisse.balance) : '—'}</strong>
              </p>
              <p>
                Écart
                <br />
                <strong className={cn('text-base tabular-nums', ecart < 0 && 'text-red-600', ecart > 0 && 'text-amber-600')}>
                  {caisse && rempli ? (ecart === 0 ? 'Aucun' : `${ecart > 0 ? '+' : '−'} ${fcfa(Math.abs(ecart))}`) : '—'}
                </strong>
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="commentaire-arrete">{ecart !== 0 ? "Explication de l'écart *" : 'Commentaire (facultatif)'}</Label>
              <Textarea id="commentaire-arrete" rows={2} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
            </div>
            {ecart !== 0 && peut('canSaisirCaisse') && (
              <label className="flex items-start gap-3 text-sm">
                <Switch checked={corriger} onCheckedChange={setCorriger} />
                <span>
                  Corriger le solde de l&apos;application
                  <span className="block text-xs text-muted-foreground">Passe une écriture d&apos;écart, pour que le solde redevienne celui compté.</span>
                </span>
              </label>
            )}
            <Button onClick={enregistrer} loading={envoi} disabled={envoi || !caisse}>
              Enregistrer l&apos;arrêté
            </Button>
          </CardContent>
        </Card>
      )}

      <Card className="gap-0 py-0">
        <div className="border-b p-4 text-sm font-semibold">Derniers arrêtés</div>
        <div className="overflow-x-auto">
          <Table className="min-w-[760px]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">N°</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Caisse</TableHead>
                <TableHead className="text-right">Compté</TableHead>
                <TableHead className="text-right">Solde application</TableHead>
                <TableHead className="text-right">Écart</TableHead>
                <TableHead>Par</TableHead>
                <TableHead className="pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {!arretes || arretes.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">
                    {arretes ? 'Aucun arrêté de caisse enregistré.' : 'Chargement…'}
                  </TableCell>
                </TableRow>
              ) : (
                arretes.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="pl-4">{a.id}</TableCell>
                    <TableCell className="whitespace-nowrap">{dateHeure(a.createdAt)}</TableCell>
                    <TableCell>{a.cashRegister.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.montantCompte.toLocaleString('fr-FR')}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.soldeTheorique.toLocaleString('fr-FR')}</TableCell>
                    <TableCell
                      className={cn('text-right font-medium tabular-nums', a.ecart < 0 && 'text-red-600', a.ecart > 0 && 'text-amber-600')}
                      title={a.commentaire ?? undefined}
                    >
                      {a.ecart === 0 ? '0' : `${a.ecart > 0 ? '+' : '−'} ${Math.abs(a.ecart).toLocaleString('fr-FR')}`}
                    </TableCell>
                    <TableCell className="max-w-[160px] truncate">{a.auteurNom ?? a.auteurEmail}</TableCell>
                    <TableCell className="pr-4">
                      <Button asChild variant="ghost" size="sm" className="h-8">
                        <a href={`/api/arretes-caisse/${a.id}/pdf`} target="_blank" rel="noopener noreferrer">
                          <FileText className="mr-1.5 h-4 w-4" /> PDF à signer
                        </a>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}

/** Dernier jour du mois précédent : la clôture habituelle. */
const finMoisPrecedent = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), 0)).toISOString().slice(0, 10);
};

function ClotureDePeriode() {
  const { peut } = useDroits();
  const [date, setDate] = useState(finMoisPrecedent);
  const [data, setData] = useState<Cloture | null>(null);
  const [motif, setMotif] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    try {
      setData(await lire<Cloture>(`/api/cloture?date=${date}`));
    } catch (e) {
      toast.error(message(e));
    }
  }, [date]);
  useEffect(() => {
    if (date) charger();
  }, [charger, date]);

  const actuelle = data?.dateCloture?.slice(0, 10) ?? null;
  const recule = !!actuelle && !!date && date < actuelle;

  const poster = async (cible: string | null) => {
    if ((cible === null || recule) && motif.trim().length < 5) return void toast.error('Rouvrir une période clôturée demande un motif.');
    setEnvoi(true);
    try {
      await envoyer('/api/cloture', { date: cible, motif: motif.trim() || null });
      toast.success(cible ? `Période clôturée jusqu'au ${jour(cible)}.` : 'Toutes les périodes sont rouvertes.');
      setMotif('');
      await charger();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className={cn('flex items-center gap-3 rounded-md border p-4 text-sm', actuelle ? 'bg-slate-50' : 'border-amber-200 bg-amber-50 text-amber-900')}>
        {actuelle ? <Lock className="h-5 w-5 shrink-0" /> : <LockOpen className="h-5 w-5 shrink-0" />}
        {!data
          ? 'Chargement…'
          : actuelle
            ? `Période clôturée jusqu'au ${jour(actuelle)} : plus aucune écriture de caisse ne peut être datée de ce jour ou d'avant.`
            : "Aucune période n'est clôturée : une opération peut encore être datée de n'importe quel jour passé."}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">À vérifier avant de clôturer</CardTitle>
            <CardDescription>Contrôles à la date choisie. Ils signalent, ils ne bloquent pas.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {(data?.controles ?? []).map((c) => (
                <li key={c.libelle} className="flex items-start justify-between gap-3">
                  <span className="flex items-start gap-2">
                    {c.nb === 0 ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    )}
                    {c.nb > 0 && c.href ? (
                      <Link href={c.href} className="hover:underline">
                        {c.libelle}
                      </Link>
                    ) : (
                      c.libelle
                    )}
                  </span>
                  <strong className="tabular-nums">{c.nb}</strong>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        {peut('finance.cloturer') && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Clôturer ou rouvrir</CardTitle>
              <CardDescription>Après la clôture, une erreur ancienne se corrige par une annulation datée d&apos;aujourd&apos;hui.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="date-cloture">Clôturer jusqu&apos;au (compris) *</Label>
                <Input id="date-cloture" type="date" className="max-w-xs" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="motif-cloture">{recule ? 'Motif de la réouverture *' : 'Motif (obligatoire pour rouvrir)'}</Label>
                <Textarea id="motif-cloture" rows={2} value={motif} onChange={(e) => setMotif(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => poster(date)} loading={envoi} disabled={envoi || !date || date === actuelle}>
                  <Lock className="mr-2 h-4 w-4" /> {recule ? `Rouvrir après le ${jour(date)}` : date ? `Clôturer jusqu'au ${jour(date)}` : 'Clôturer'}
                </Button>
                {actuelle && (
                  <Button variant="outline" onClick={() => poster(null)} disabled={envoi}>
                    <LockOpen className="mr-2 h-4 w-4" /> Tout rouvrir
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {!!data?.historique.length && (
        <Card className="gap-0 py-0">
          <div className="border-b p-4 text-sm font-semibold">Historique des clôtures</div>
          <ul className="divide-y text-sm">
            {data.historique.map((h) => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5">
                <span>
                  {h.dateVerrouillage ? `Clôture au ${jour(h.dateVerrouillage)}` : 'Tout rouvert'}
                  {h.motif && <span className="text-muted-foreground"> — {h.motif}</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {dateHeure(h.createdAt)} · {h.auteurNom ?? h.auteurEmail}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/** Contrôle et clôture : comptage des caisses et verrouillage des périodes terminées. */
export default function ControleCloturePage() {
  return (
    <div className="container mx-auto space-y-6 py-8">
      <div>
        <Link href="/journal-caisse" className="mb-2 inline-flex items-center text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="mr-1 h-3 w-3" /> Journal de caisse
        </Link>
        <h1 className="text-2xl font-bold">Contrôle et clôture</h1>
        <p className="text-sm text-muted-foreground">Compter les caisses, puis fermer les mois terminés pour que leurs chiffres ne bougent plus.</p>
      </div>
      <Tabs defaultValue="arrete">
        <TabsList className="mb-4">
          <TabsTrigger value="arrete">Arrêté de caisse</TabsTrigger>
          <TabsTrigger value="cloture">Clôture de période</TabsTrigger>
        </TabsList>
        <TabsContent value="arrete">
          <ArreteDeCaisse />
        </TabsContent>
        <TabsContent value="cloture">
          <ClotureDePeriode />
        </TabsContent>
      </Tabs>
    </div>
  );
}
