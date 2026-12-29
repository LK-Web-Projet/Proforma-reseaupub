'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { HandCoins, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDroits } from '@/components/DroitsProvider';
import { BadgeStatutDecaissement } from '@/components/decaissements/BadgeStatutDecaissement';
import { DemandeDecaissementDialog, type CibleDecaissement } from '@/components/decaissements/DemandeDecaissementDialog';
import { annulerDemandeDecaissement } from '@/components/decaissements/DecaissementsLigne';
import type { DecaissementEcran } from '@/components/decaissements/types';
import { CATEGORIE_DEPENSE_LABELS, type CategorieDepenseValue } from '@/lib/budgetTypes';
import { cn } from '@/lib/utils';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;
const ENCORE_ANNULABLE = ['A_VALIDER', 'DEMANDEE', 'A_PAYER'];

type Filtre = 'en-cours' | 'toutes';

/**
 * Décaissements (docs/plan-decaissements-budget.md) : mes demandes, sur une ligne de budget ou hors
 * budget. Une demande sur une ligne se fait depuis la fiche du budget ; une demande hors budget se
 * fait ici et doit être validée par le comptable ou un administrateur.
 */
export default function DecaissementsPage() {
  const { utilisateur } = useDroits();
  const [decaissements, setDecaissements] = useState<DecaissementEcran[]>([]);
  const [departements, setDepartements] = useState<{ id: string; nom: string }[]>([]);
  const [chargement, setChargement] = useState(true);
  const [filtre, setFiltre] = useState<Filtre>('en-cours');
  const [cible, setCible] = useState<CibleDecaissement | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      const res = await fetch('/api/decaissements');
      if (!res.ok) throw new Error();
      const data = await res.json();
      setDecaissements(data.decaissements ?? []);
      setDepartements(data.mesDepartements ?? []);
    } catch {
      setDecaissements([]);
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const enCoursListe = useMemo(() => decaissements.filter((d) => !['REFUSEE', 'ANNULEE', 'JUSTIFIEE'].includes(d.statut)), [decaissements]);
  const affiches = filtre === 'en-cours' ? enCoursListe : decaissements;

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Décaissements</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Mes demandes. Pour une ligne de budget, ouvrez le budget et cliquez sur « Décaissement » sur la ligne.
          </p>
        </div>
        <Button
          onClick={() => setCible({ type: 'horsBudget', departements })}
          disabled={departements.length === 0}
          title={departements.length === 0 ? "Vous n'êtes rattaché à aucun département (Paramètres → Utilisateurs)" : undefined}
        >
          <Plus className="mr-2 h-4 w-4" />
          Demande hors budget
        </Button>
      </div>

      <div className="flex gap-2 mb-3" role="group" aria-label="Filtre">
        {(['en-cours', 'toutes'] as const).map((f) => (
          <Button key={f} size="sm" variant={filtre === f ? 'default' : 'outline'} onClick={() => setFiltre(f)}>
            {f === 'en-cours' ? `En cours (${enCoursListe.length})` : `Toutes (${decaissements.length})`}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50">
                <TableHead className="pl-6">Numéro</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Pour</TableHead>
                <TableHead>Objet</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead>Étape</TableHead>
                <TableHead className="pr-6" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {chargement ? (
                <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Chargement…</TableCell></TableRow>
              ) : affiches.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-10">
                    <HandCoins className="mx-auto mb-2 h-6 w-6 opacity-50" />
                    {filtre === 'en-cours' ? 'Aucune demande en cours.' : 'Aucune demande pour le moment.'}
                  </TableCell>
                </TableRow>
              ) : (
                affiches.map((d) => (
                  <TableRow key={d.id} className="align-top">
                    <TableCell className="pl-6 font-medium whitespace-nowrap">{d.numero}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{format(new Date(d.createdAt), 'dd/MM/yyyy')}</TableCell>
                    <TableCell className="text-sm">
                      {d.horsBudget ? (
                        <>
                          <span className="font-medium text-amber-800">Hors budget</span>
                          <span className="text-muted-foreground"> · {d.departement?.nom ?? '—'}</span>
                          {d.categorie && <div className="text-xs text-muted-foreground">{CATEGORIE_DEPENSE_LABELS[d.categorie as CategorieDepenseValue] ?? d.categorie}</div>}
                        </>
                      ) : d.demandeBudget ? (
                        <Link href={`/budget/demandes/${d.demandeBudget.id}?ligne=${d.ligne?.id ?? ''}`} className="hover:underline">
                          <span className="font-medium">{d.demandeBudget.numero}</span>
                          {d.ligne && <div className="text-xs text-muted-foreground">{d.ligne.designation}</div>}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="text-sm max-w-[280px]">
                      <div className="truncate" title={d.objet}>{d.objet}</div>
                      <div className="text-xs text-muted-foreground">Pour {d.beneficiaireNom}</div>
                      {d.statut === 'REFUSEE' && d.motifRefus && <div className="text-xs text-red-600">Refus : {d.motifRefus}</div>}
                      {d.motifPreuveRefusee && d.statut === 'PAYEE' && <div className="text-xs text-red-600">Preuve refusée : {d.motifPreuveRefusee}</div>}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">{fcfa(Number(d.montant))}</TableCell>
                    <TableCell>
                      <BadgeStatutDecaissement statut={d.statut} />
                      {d.bloquee && <div className="text-[11px] text-red-600 mt-1">Bloquée : preuve en retard</div>}
                    </TableCell>
                    <TableCell className="pr-6 text-right">
                      {ENCORE_ANNULABLE.includes(d.statut) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className={cn('h-7 px-2 text-xs text-red-600')}
                          loading={enCours === d.id}
                          onClick={async () => {
                            setEnCours(d.id);
                            if (await annulerDemandeDecaissement(d)) await charger();
                            setEnCours(null);
                          }}
                        >
                          Annuler
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <DemandeDecaissementDialog cible={cible} nomParDefaut={utilisateur?.nom ?? ''} onClose={() => setCible(null)} onCree={() => void charger()} />
    </div>
  );
}
