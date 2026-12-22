'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, ChevronRight, Download, FileText, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TRANCHES, type BalanceAgee } from '@/lib/comptesTiers';
import { cn } from '@/lib/utils';

const fcfa = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} FCFA`;
const nombre = (v: number) => (Math.round(v) === 0 ? '—' : Math.round(v).toLocaleString('fr-FR'));
const jour = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const normaliser = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const TEXTES = {
  clients: {
    titre: 'Ventes à percevoir',
    intro:
      "Ce que chaque client doit encore, par ancienneté : proformas validées ou en paiement. L'ancienneté part de la dernière facture normalisée, sinon de la validation.",
    compte: 'Client',
    total: 'Total à recevoir',
    vide: "Aucun client ne doit d'argent.",
    fiche: '/client',
    releve: '/api/clients',
  },
  prestataires: {
    titre: 'Achats fournisseurs à payer',
    intro: 'Ce qui est dû à chaque prestataire, par ancienneté : factures en attente, avances déjà versées déduites.',
    compte: 'Prestataire',
    total: 'Total à payer',
    vide: 'Aucune facture de prestataire à payer.',
    fiche: '/fournisseur',
    releve: '/api/fournisseurs',
  },
} as const;

/** Rapports « Ventes à percevoir » et « Achats fournisseurs » : un compte par ligne, détail des pièces au clic. */
export function RapportBalanceAgee({ type }: { type: BalanceAgee['type'] }) {
  const t = TEXTES[type];
  const [data, setData] = useState<BalanceAgee | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recherche, setRecherche] = useState('');
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch(`/api/rapports/comptes-tiers?type=${type}`)
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok) throw new Error(json?.error ?? 'Échec du chargement du rapport.');
        setData(json);
      })
      .catch((e) => setErreur(e instanceof Error ? e.message : 'Erreur réseau.'));
  }, [type]);

  const comptes = useMemo(() => {
    const mots = normaliser(recherche).split(/\s+/).filter(Boolean);
    return (data?.comptes ?? []).filter((c) => {
      const texte = normaliser(`${c.nom} ${c.pieces.map((p) => `${p.numero} ${p.objet}`).join(' ')}`);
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
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-6">
        <div>
          <Link href="/dashboard/rapports" className="mb-2 inline-flex items-center text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-1 h-3 w-3" /> Rapports
          </Link>
          <h1 className="text-2xl font-extrabold tracking-tight">{t.titre}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t.intro}</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <a href={`/api/rapports/comptes-tiers?type=${type}&format=pdf`} target="_blank" rel="noopener noreferrer">
              <Download className="mr-2 h-4 w-4" /> PDF résumé
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/api/rapports/comptes-tiers?type=${type}&format=pdf&detail=1`} target="_blank" rel="noopener noreferrer">
              <Download className="mr-2 h-4 w-4" /> PDF détaillé
            </a>
          </Button>
        </div>
      </div>

      {erreur ? (
        <p className="py-10 text-center text-sm text-red-600">{erreur}</p>
      ) : !data ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card className="py-0">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{t.total}</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{fcfa(data.totaux.total)}</p>
              </CardContent>
            </Card>
            {TRANCHES.map((tr) => (
              <Card key={tr.cle} className="py-0">
                <CardContent className="p-4">
                  <p className="text-xs text-muted-foreground">{tr.libelle}</p>
                  <p className={cn('mt-1 text-lg font-semibold tabular-nums', tr.cle === 't91' && data.totaux.t91 > 0 && 'text-red-600')}>
                    {fcfa(data.totaux[tr.cle])}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="gap-0 py-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
              <p className="text-sm text-muted-foreground">
                {comptes.length} compte(s) au {jour(data.dateArret)}
              </p>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Nom, numéro, objet…"
                  className="h-9 pl-8"
                  aria-label="Rechercher un compte ou une pièce"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <Table className="min-w-[820px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">{t.compte}</TableHead>
                    {TRANCHES.map((tr) => (
                      <TableHead key={tr.cle} className="text-right">
                        {tr.libelle}
                      </TableHead>
                    ))}
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="w-12 pr-4" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {comptes.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                        {recherche.trim() ? 'Aucun résultat.' : t.vide}
                      </TableCell>
                    </TableRow>
                  )}
                  {comptes.map((c) => (
                    <Fragment key={c.id}>
                      <TableRow>
                        <TableCell className="pl-4">
                          <button
                            type="button"
                            onClick={() => basculer(c.id)}
                            className="flex items-center gap-1.5 text-left font-medium"
                            aria-expanded={ouverts.has(c.id)}
                          >
                            {ouverts.has(c.id) ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                            {c.nom}
                            <span className="text-xs font-normal text-muted-foreground">({c.pieces.length})</span>
                          </button>
                        </TableCell>
                        {TRANCHES.map((tr) => (
                          <TableCell key={tr.cle} className={cn('text-right tabular-nums', tr.cle === 't91' && c.t91 > 0 && 'font-medium text-red-600')}>
                            {nombre(c[tr.cle])}
                          </TableCell>
                        ))}
                        <TableCell className="text-right font-semibold tabular-nums">{nombre(c.total)}</TableCell>
                        <TableCell className="pr-4">
                          <Button asChild variant="ghost" size="icon" className="h-8 w-8" title="Relevé de compte (PDF)">
                            <a href={`${t.releve}/${c.id}/releve`} target="_blank" rel="noopener noreferrer" aria-label={`Relevé de compte de ${c.nom}`}>
                              <FileText className="h-4 w-4" />
                            </a>
                          </Button>
                        </TableCell>
                      </TableRow>
                      {ouverts.has(c.id) && (
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          <TableCell colSpan={7} className="whitespace-normal px-10 py-3">
                            <ul className="space-y-1.5 text-xs">
                              {c.pieces.map((p) => (
                                <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4">
                                  <span className="min-w-0">
                                    <Link href={p.href} className="font-medium text-blue-600 hover:underline">
                                      {p.numero}
                                    </Link>{' '}
                                    {p.objet}{' '}
                                    <span className="text-muted-foreground">
                                      · {jour(p.date)} · {p.jours} jour(s)
                                    </span>
                                  </span>
                                  <span className="whitespace-nowrap tabular-nums">
                                    <strong>{fcfa(p.reste)}</strong> <span className="text-muted-foreground">sur {fcfa(p.total)}</span>
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <Link href={`${t.fiche}/${c.id}`} className="mt-2 inline-block text-xs text-muted-foreground hover:underline">
                              Ouvrir la fiche
                            </Link>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
                {comptes.length > 0 && !recherche.trim() && (
                  <TableFooter>
                    <TableRow>
                      <TableCell className="pl-4">Total</TableCell>
                      {TRANCHES.map((tr) => (
                        <TableCell key={tr.cle} className="text-right tabular-nums">
                          {nombre(data.totaux[tr.cle])}
                        </TableCell>
                      ))}
                      <TableCell className="text-right tabular-nums">{nombre(data.totaux.total)}</TableCell>
                      <TableCell />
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
