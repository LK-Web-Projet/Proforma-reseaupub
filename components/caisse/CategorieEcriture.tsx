'use client';

import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CategorieDepenseSelect } from '@/components/depenses/CategorieDepenseSelect';
import { categorieLabel } from '@/lib/budgetTypes';
import { cn } from '@/lib/utils';

/** Écriture de transfert entre caisses (sortie de la caisse de départ) : pas de catégorie. */
export function estTransfert(libelle: string) {
  return /^Transfert (vers|depuis) caisse ID \d+/i.test(libelle);
}

/**
 * Catégorie d'une sortie de caisse dans le journal. Celle d'une dépense de budget vient de sa ligne
 * (non modifiable ici) ; les autres — anciennes écritures comprises — peuvent être classées ou
 * corrigées par les personnes qui saisissent au journal de caisse.
 */
export function CategorieEcriture({
  ecriture,
  peutModifier,
  onModifiee,
}: {
  ecriture: { id: number; type: string; libelle: string; categorie?: string | null; budgetDepense?: { ligne: { categorie: string | null } } | null };
  peutModifier: boolean;
  onModifiee: (categorie: string | null) => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  if (ecriture.type !== 'DEPENSE') return null;
  if (estTransfert(ecriture.libelle)) return <span className="text-xs text-blue-700">Transfert</span>;

  const categorieLigne = ecriture.budgetDepense?.ligne.categorie ?? null;
  const categorie = categorieLigne ?? ecriture.categorie ?? null;
  const modifiable = peutModifier && !categorieLigne;

  const enregistrer = async (valeur: string) => {
    setEnvoi(true);
    try {
      const res = await fetch(`/api/cash-journal/${ecriture.id}/categorie`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categorie: valeur }),
      });
      const corps = await res.json().catch(() => null);
      if (!res.ok) throw new Error(corps?.error ?? 'Échec du classement.');
      onModifiee(corps?.categorie ?? valeur);
      toast.success(`Catégorie : ${categorieLabel(valeur)}.`);
      setOuvert(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur.');
    } finally {
      setEnvoi(false);
    }
  };

  const pastille = (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
        categorie ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-800'
      )}
      title={categorieLigne ? 'Catégorie de la ligne de budget' : undefined}
    >
      {categorie ? categorieLabel(categorie) : 'Non catégorisée'}
      {modifiable && <Pencil className="h-3 w-3" />}
    </span>
  );

  if (!modifiable) return pastille;
  return (
    <Popover open={ouvert} onOpenChange={setOuvert}>
      <PopoverTrigger asChild>
        <button type="button" className="cursor-pointer" title="Classer cette dépense">
          {pastille}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2">
        <p className="text-sm font-medium">Catégorie de la dépense</p>
        <CategorieDepenseSelect value={categorie ?? ''} onChange={enregistrer} disabled={envoi} />
        <p className="text-xs text-muted-foreground">Seul le classement change : ni le montant ni le solde.</p>
        <Button variant="ghost" size="sm" className="w-full" onClick={() => setOuvert(false)}>
          Fermer
        </Button>
      </PopoverContent>
    </Popover>
  );
}
