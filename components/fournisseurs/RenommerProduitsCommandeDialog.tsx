'use client';

import React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface LigneARenommer {
  id: string;
  designation: string;
  quantite: number;
  produitFournisseur: { designation: string };
}

interface RenommerProduitsCommandeDialogProps {
  ouvert: boolean;
  onOuvert: (ouvert: boolean) => void;
  commandeId: string;
  lignes: LigneARenommer[];
  /** Appelé après l'enregistrement, pour recharger le bon. */
  onEnregistre: () => void;
}

/**
 * Renommer les produits d'un bon de commande, même validé, livré ou payé : seul le nom écrit sur le
 * bon (et donc sur le PDF) change. Quantités, prix et catalogue du prestataire restent tels quels.
 */
export function RenommerProduitsCommandeDialog({ ouvert, onOuvert, commandeId, lignes, onEnregistre }: RenommerProduitsCommandeDialogProps) {
  const [noms, setNoms] = React.useState<Record<string, string>>({});
  const [envoi, setEnvoi] = React.useState(false);

  React.useEffect(() => {
    if (!ouvert) return;
    setNoms(Object.fromEntries(lignes.map((l) => [l.id, l.designation])));
  }, [ouvert, lignes]);

  const enregistrer = async (e: React.FormEvent) => {
    e.preventDefault();
    const vides = lignes.filter((l) => !(noms[l.id] ?? '').trim());
    if (vides.length > 0) {
      toast.error('Chaque produit doit garder un nom.');
      return;
    }
    const aChanger = lignes
      .map((l) => ({ id: l.id, designation: (noms[l.id] ?? '').trim() }))
      .filter((l, i) => l.designation !== lignes[i].designation);
    if (aChanger.length === 0) {
      onOuvert(false);
      return;
    }
    setEnvoi(true);
    try {
      const res = await fetch(`/api/fournisseurs/commandes/${commandeId}/designations`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lignes: aChanger }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Les noms n'ont pas pu être enregistrés.");
      toast.success(aChanger.length > 1 ? `${aChanger.length} produits renommés.` : 'Produit renommé.');
      onOuvert(false);
      onEnregistre();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Les noms n'ont pas pu être enregistrés.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !envoi && onOuvert(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Renommer les produits</DialogTitle>
          <DialogDescription>
            Seul le nom écrit sur ce bon de commande change. Les quantités, les prix et le catalogue du prestataire restent les mêmes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enregistrer} className="space-y-4">
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            {lignes.map((l, i) => (
              <div key={l.id} className="space-y-1">
                <Label htmlFor={`nom-produit-${l.id}`} className="text-xs text-muted-foreground">
                  Produit {i + 1} · quantité {l.quantite}
                  {l.produitFournisseur.designation !== (noms[l.id] ?? l.designation).trim() && (
                    <> · catalogue : {l.produitFournisseur.designation}</>
                  )}
                </Label>
                <Input
                  id={`nom-produit-${l.id}`}
                  autoFocus={i === 0}
                  maxLength={200}
                  value={noms[l.id] ?? ''}
                  onChange={(e) => setNoms((prev) => ({ ...prev, [l.id]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOuvert(false)} disabled={envoi}>
              Annuler
            </Button>
            <Button type="submit" loading={envoi} disabled={envoi}>
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
