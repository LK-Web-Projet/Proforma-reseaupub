'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PERIODES_ATTENDUES, type EncaissementsAttendus } from '@/lib/echeancier';
import { cn } from '@/lib/utils';

const fcfa = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} FCFA`;
const nombre = (v: number) => (Math.round(v) === 0 ? '—' : Math.round(v).toLocaleString('fr-FR'));
const jour = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const normaliser = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Rapport « Encaissements attendus » : prévision des rentrées d'après les échéanciers des proformas
 * validées ou en paiement, client par client, avec le détail des tranches au clic.
 */
export default function EncaissementsAttendusPage() {
  const [data, setData] = useState<EncaissementsAttendus | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recherche, setRecherche] = useState('');
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch('/api/rapports/encaissements-attendus')
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error ?? 'Échec du chargement du rapport.');
        setData(json);
      })
      .catch((e) => setErreur(e instanceof Error ? e.message : 'Erreur réseau.'));
  }, []);

  const clients = useMemo(() => {
    const mots = normaliser(recherche).split(/\s+/).filter(Boolean);
    return (data?.clients ?? []).filter((c) => {
      const texte = normaliser(`${c.nom} ${c.tranches.map((t) => `${t.numero} ${t.objet}`).join(' ')}`);
      return mots.every((m) => texte.includes(m));
    });
  }, [data, recherche]);

  const basculer = (id: string) =>
    setOuverts((prev) => {
      const suite = new Set(prev);
      if (!suite.delete(id)) suite.add(id);
      return suite;
    });

  return (
    <div className="container mx-auto space-y-6 py-10">
      <div className="border-b pb-6">
        <Link href="/dashboard/rapports" className="mb-2 inline-flex items-center text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="mr-1 h-3 w-3" /> Rapports
        </Link>
        <h1 className="text-2xl font-extrabold tracking-tight">Encaissements attendus</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Ce qui doit rentrer, d&apos;après l&apos;échéancier de chaque proforma validée ou en paiement : les tranches en retard, puis celles attendues dans les 30, 60 et 90
          jours. « Date à préciser » : tranches payables à la fin de la prestation, dont la date n&apos;est pas encore saisie sur la fiche. Montants en FCFA.
        </p>
      </div>

      {erreur ? (
        <p className="py-10 text-center text-sm text-red-600">{erreur}</p>
      ) : !data ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Card className="py-0">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Total attendu</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{fcfa(data.totaux.total)}</p>
              </CardContent>
            </Card>
            {PERIODES_ATTENDUES.map((p) => (
              <Card key={p.cle} className="py-0">
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">{p.libelle}</p>
                  <p
                    className={cn(
                      'mt-1 text-lg font-semibold tabular-nums',
                      p.cle === 'retard' && data.totaux.retard > 0 && 'text-red-600',
                      p.cle === 'aPreciser' && data.totaux.aPreciser > 0 && 'text-amber-700'
                    )}
                  >
                    {fcfa(data.totaux[p.cle])}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="gap-0 py-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
              <p className="text-sm text-muted-foreground">
                {clients.length} client(s) au {jour(data.dateArret)}
              </p>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Client, numéro, objet…"
                  className="h-9 pl-8"
                  aria-label="Rechercher un client ou une proforma"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <Table className="min-w-[900px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Client</TableHead>
                    {PERIODES_ATTENDUES.map((p) => (
                      <TableHead key={p.cle} className="text-right">
                        {p.libelle}
                      </TableHead>
                    ))}
                    <TableHead className="pr-4 text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {clients.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={PERIODES_ATTENDUES.length + 2} className="py-10 text-center text-sm text-muted-foreground">
                        {recherche.trim() ? 'Aucun résultat.' : 'Aucun encaissement attendu.'}
                      </TableCell>
                    </TableRow>
                  )}
                  {clients.map((c) => (
                    <Fragment key={c.id}>
                      <TableRow>
                        <TableCell className="pl-4">
                          <button type="button" onClick={() => basculer(c.id)} className="flex items-center gap-1.5 text-left font-medium" aria-expanded={ouverts.has(c.id)}>
                            {ouverts.has(c.id) ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                            {c.nom}
                            <span className="text-xs font-normal text-muted-foreground">({c.tranches.length})</span>
                          </button>
                        </TableCell>
                        {PERIODES_ATTENDUES.map((p) => (
                          <TableCell
                            key={p.cle}
                            className={cn('text-right tabular-nums', p.cle === 'retard' && c.retard > 0 && 'font-medium text-red-600', p.cle === 'aPreciser' && c.aPreciser > 0 && 'text-amber-700')}
                          >
                            {nombre(c[p.cle])}
                          </TableCell>
                        ))}
                        <TableCell className="pr-4 text-right font-semibold tabular-nums">{nombre(c.total)}</TableCell>
                      </TableRow>
                      {ouverts.has(c.id) && (
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          <TableCell colSpan={PERIODES_ATTENDUES.length + 2} className="whitespace-normal px-10 py-3">
                            <ul className="space-y-1.5 text-xs">
                              {c.tranches.map((t, i) => (
                                <li key={`${t.proformaId}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-4">
                                  <span className="min-w-0">
                                    <Link href={`/facture/${t.proformaId}`} className="font-medium text-blue-600 hover:underline">
                                      {t.numero}
                                    </Link>{' '}
                                    {t.objet} — <strong>{t.libelle}</strong>
                                  </span>
                                  <span className={cn('whitespace-nowrap tabular-nums', t.periode === 'retard' && 'font-semibold text-red-600')}>
                                    {t.date ? `échéance le ${t.echeance}` : 'date à préciser'}
                                    {t.joursRetard > 0 ? ` · ${t.joursRetard} j de retard` : ''} · {fcfa(t.reste)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
                {clients.length > 0 && (
                  <TableFooter>
                    <TableRow>
                      <TableCell className="pl-4 font-semibold">Total</TableCell>
                      {PERIODES_ATTENDUES.map((p) => (
                        <TableCell key={p.cle} className="text-right font-semibold tabular-nums">
                          {nombre(clients.reduce((s, c) => s + c[p.cle], 0))}
                        </TableCell>
                      ))}
                      <TableCell className="pr-4 text-right font-bold tabular-nums">{nombre(clients.reduce((s, c) => s + c.total, 0))}</TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
