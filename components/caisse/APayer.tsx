'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { FileText, HandCoins, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { CiblePaiement } from '@/components/fournisseurs/PayerFactureDialog';
import { BoutonRetardPaiement, EcheanceFacture, classeLigneRetard } from '@/components/fournisseurs/RetardPaiement';
import type { EtatEcheance } from '@/lib/retardPaiement';
import { correspondRecherche, texteRecherche } from '@/lib/campagneProforma';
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

/** Texte de recherche d'une facture : prestataire, référence, bon, budget / ligne ou campagne, montants. */
function texteFacture(f: FactureAPayer): string {
  const r = f.rattachement;
  return texteRecherche(
    f.fournisseur.entreprise,
    `facture ${f.reference}`,
    f.commande ? `BC ${f.commande.numero}` : null,
    r.type === 'BUDGET' ? `budget ${r.budgetNumero} ${r.ligne}` : r.type === 'PROFORMA' ? `campagne ${r.proformaNumero}` : 'caisse',
    String(Math.round(f.reste)),
    String(Math.round(f.montant))
  );
}

function texteAvance(c: AvancePossible): string {
  return texteRecherche(`BC ${c.numero}`, c.fournisseur.entreprise, `budget ${c.budgetNumero} ${c.ligne}`, String(Math.round(c.reste)));
}

/**
 * Liste des factures en attente et des avances possibles, avec leur bouton de paiement. Une
 * recherche (prestataire, référence, bon, budget, ligne, campagne, montant) filtre les deux listes.
 */
export function ListeAPayer({
  donnees,
  onPayer,
  avecAvances = true,
}: {
  donnees: DonneesAPayer;
  onPayer: (cible: CiblePaiement) => void;
  avecAvances?: boolean;
}) {
  const [recherche, setRecherche] = useState('');
  const enRecherche = recherche.trim().length > 0;
  const factures = useMemo(
    () => (enRecherche ? donnees.factures.filter((f) => correspondRecherche(texteFacture(f), recherche)) : donnees.factures),
    [donnees.factures, recherche, enRecherche]
  );
  const avances = useMemo(
    () => (enRecherche ? donnees.avances.filter((c) => correspondRecherche(texteAvance(c), recherche)) : donnees.avances),
    [donnees.avances, recherche, enRecherche]
  );
  const compte = (vus: number, total: number) => (enRecherche ? `${vus} sur ${total}` : String(total));

  return (
    <div className="space-y-4 text-sm">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher : prestataire, n° de facture ou de bon, budget, ligne, campagne, montant…"
          className="pl-9"
          autoFocus
        />
      </div>
      <div className="space-y-2">
        <p className="flex items-center gap-2 font-semibold">
          <FileText className="h-4 w-4" /> Factures en attente ({compte(factures.length, donnees.factures.length)})
        </p>
        {factures.length === 0 ? (
          <p className="text-muted-foreground">{enRecherche ? 'Aucune facture ne correspond à la recherche.' : 'Aucune facture en attente.'}</p>
        ) : (
          <div className="divide-y rounded-md border">
            {factures.map((f) => (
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
            <HandCoins className="h-4 w-4" /> Avances possibles sur bon de commande ({compte(avances.length, donnees.avances.length)})
          </p>
          {avances.length === 0 ? (
            <p className="text-muted-foreground">
              {enRecherche ? 'Aucun bon de commande ne correspond à la recherche.' : 'Aucun bon de commande validé avec un reste à payer.'}
            </p>
          ) : (
            <div className="divide-y rounded-md border">
              {avances.map((c) => (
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
