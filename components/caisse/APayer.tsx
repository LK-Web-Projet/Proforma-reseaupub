'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ChevronDown, ChevronUp, FileText, HandCoins, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PayerFactureDialog, type CiblePaiement } from '@/components/fournisseurs/PayerFactureDialog';
import { BoutonRetardPaiement, EcheanceFacture, classeLigneRetard } from '@/components/fournisseurs/RetardPaiement';
import type { EtatEcheance } from '@/lib/retardPaiement';
import { cn } from '@/lib/utils';

export interface FactureAPayer {
  id: string;
  reference: string;
  montant: number;
  reste: number;
  date: string;
  fournisseur: { id: string; entreprise: string; typeFournisseur: string | null };
  commande: { id: string; numero: string } | null;
  rattachement:
    | { type: 'BUDGET'; budgetId: string; budgetNumero: string; ligne: string; categorie: string | null }
    | { type: 'PROFORMA'; proformaId: string; proformaNumero: string }
    | { type: 'CAISSE' };
  echeance: EtatEcheance | null;
}

export interface AvancePossible {
  id: string;
  numero: string;
  montantNet: number;
  reste: number;
  fournisseur: { id: string; entreprise: string };
  bcSigne: boolean;
  budgetId: string;
  budgetNumero: string;
  ligne: string;
}

export interface DonneesAPayer {
  factures: FactureAPayer[];
  avances: AvancePossible[];
}

const fcfa = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(n);

/** Ce qui reste à payer aux prestataires (factures en attente, avances possibles). */
export function useAPayer(actif: boolean) {
  const [donnees, setDonnees] = useState<DonneesAPayer | null>(null);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const charger = useCallback(async () => {
    setChargement(true);
    setErreur(null);
    try {
      const res = await fetch('/api/cash-journal/a-payer');
      const corps = await res.json().catch(() => null);
      if (!res.ok) throw new Error(corps?.error ?? 'Chargement impossible.');
      setDonnees(corps as DonneesAPayer);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur.');
    } finally {
      setChargement(false);
    }
  }, []);
  useEffect(() => {
    if (actif) void charger();
  }, [actif, charger]);
  return { donnees, chargement, erreur, recharger: charger };
}

function Rattachement({ r }: { r: FactureAPayer['rattachement'] }) {
  if (r.type === 'BUDGET') {
    return (
      <Link href={`/budget/demandes/${r.budgetId}`} className="text-primary hover:underline">
        Budget {r.budgetNumero} · {r.ligne}
      </Link>
    );
  }
  if (r.type === 'PROFORMA') {
    return (
      <Link href={`/facture/${r.proformaId}`} className="text-primary hover:underline">
        Campagne {r.proformaNumero} (sans budget)
      </Link>
    );
  }
  return <span className="text-muted-foreground">Caisse seule (aucun budget)</span>;
}

/** Liste des factures en attente et des avances possibles, avec leur bouton de paiement. */
export function ListeAPayer({
  donnees,
  onPayer,
  avecAvances = true,
}: {
  donnees: DonneesAPayer;
  onPayer: (cible: CiblePaiement) => void;
  avecAvances?: boolean;
}) {
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-2">
        <p className="flex items-center gap-2 font-semibold">
          <FileText className="h-4 w-4" /> Factures en attente ({donnees.factures.length})
        </p>
        {donnees.factures.length === 0 ? (
          <p className="text-muted-foreground">Aucune facture en attente.</p>
        ) : (
          <div className="divide-y rounded-md border">
            {donnees.factures.map((f) => (
              <div key={f.id} className={cn('flex flex-wrap items-center justify-between gap-3 px-3 py-2', classeLigneRetard(f.echeance))}>
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium">
                    <Link href={`/fournisseur/${f.fournisseur.id}`} className="hover:underline">
                      {f.fournisseur.entreprise}
                    </Link>{' '}
                    — facture {f.reference}
                    {f.commande && <span className="text-muted-foreground"> (BC {f.commande.numero})</span>}
                  </p>
                  <p className="text-xs">
                    <Rattachement r={f.rattachement} /> · du {format(new Date(f.date), 'dd/MM/yyyy')}
                  </p>
                  <EcheanceFacture echeance={f.echeance} />
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold whitespace-nowrap">{fcfa(f.reste)}</span>
                  {f.echeance?.enRetard ? (
                    <BoutonRetardPaiement echeance={f.echeance} compact onClick={() => onPayer({ type: 'facture', id: f.id })} />
                  ) : (
                    <Button size="sm" onClick={() => onPayer({ type: 'facture', id: f.id })}>
                      Payer
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {avecAvances && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 font-semibold">
            <HandCoins className="h-4 w-4" /> Avances possibles sur bon de commande ({donnees.avances.length})
          </p>
          {donnees.avances.length === 0 ? (
            <p className="text-muted-foreground">Aucun bon de commande validé avec un reste à payer.</p>
          ) : (
            <div className="divide-y rounded-md border">
              {donnees.avances.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium">
                      <Link href={`/fournisseur/${c.fournisseur.id}/commandes/${c.id}`} className="hover:underline">
                        BC {c.numero}
                      </Link>{' '}
                      — {c.fournisseur.entreprise}
                    </p>
                    <p className="text-xs">
                      <Link href={`/budget/demandes/${c.budgetId}`} className="text-primary hover:underline">
                        Budget {c.budgetNumero} · {c.ligne}
                      </Link>{' '}
                      · bon de {fcfa(c.montantNet)}
                    </p>
                    {!c.bcSigne && <p className="text-xs font-semibold text-red-700">Scan du bon signé à joindre avant toute avance.</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="whitespace-nowrap text-muted-foreground">reste {fcfa(c.reste)}</span>
                    <Button size="sm" variant="outline" disabled={!c.bcSigne} onClick={() => onPayer({ type: 'avance', id: c.id })}>
                      Verser une avance
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Journal de caisse : carte « À payer aux prestataires » — factures en attente (les retards en rouge,
 * dépliée d'office s'il y en a) et avances possibles. Le paiement ouvre « Appliquer le paiement » /
 * « Verser une avance » : caisse, budget, proforma, facture et bon sont mis à jour ensemble.
 */
export function APayerCard({ onPaye, version = 0 }: { onPaye: () => void; /** Change après une opération faite ailleurs : la liste est rechargée. */ version?: number }) {
  const { donnees, chargement, erreur, recharger } = useAPayer(true);
  useEffect(() => {
    if (version > 0) void recharger();
  }, [version, recharger]);
  const [deplie, setDeplie] = useState<boolean | null>(null);
  const [cible, setCible] = useState<CiblePaiement | null>(null);

  const nbRetard = donnees?.factures.filter((f) => f.echeance?.enRetard).length ?? 0;
  const total = donnees?.factures.reduce((s, f) => s + f.reste, 0) ?? 0;
  const ouvert = deplie ?? nbRetard > 0;

  return (
    <Card className="mb-4">
      <button type="button" onClick={() => setDeplie(!ouvert)} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left">
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          À payer aux prestataires
          {chargement && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          {donnees && (
            <>
              <span className="text-sm font-normal text-muted-foreground">
                {donnees.factures.length} facture(s) · {fcfa(total)}
                {donnees.avances.length > 0 ? ` · ${donnees.avances.length} avance(s) possible(s)` : ''}
              </span>
              {nbRetard > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{nbRetard} en retard</span>}
            </>
          )}
        </span>
        {ouvert ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {ouvert && (
        <div className="border-t px-4 py-3">
          {erreur && <p className="text-sm text-red-700">{erreur}</p>}
          {donnees && <ListeAPayer donnees={donnees} onPayer={setCible} />}
        </div>
      )}
      <PayerFactureDialog
        cible={cible}
        open={!!cible}
        onClose={() => setCible(null)}
        onPaye={() => {
          void recharger();
          onPaye();
        }}
        depuisCaisse
      />
    </Card>
  );
}
