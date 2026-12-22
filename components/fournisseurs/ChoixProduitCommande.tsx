'use client';

/**
 * Choix d'un produit du prestataire sur une ligne de bon de commande, avec recherche.
 * Produit absent du catalogue (ou catalogue vide) : « Nouveau produit » ouvre un petit dialogue
 * (désignation, unité, prix) ; le produit créé est ajouté au catalogue du prestataire et choisi
 * aussitôt sur la ligne. Ouvert à qui gère les produits, crée ou modifie un bon de commande
 * (voir POST /api/fournisseurs/produits).
 */

import * as React from 'react';
import { Check, ChevronsUpDown, PackagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDroits } from '@/components/DroitsProvider';

/** Ce dont la ligne a besoin d'un produit (le catalogue renvoie davantage). */
export interface ProduitCatalogue {
  id: string;
  designation: string;
  prixUnitaire: number | string | { toString(): string };
  typeUnite: string;
}

export const UNITES_PRODUIT: { valeur: string; libelle: string }[] = [
  { valeur: 'UNITE', libelle: 'Unité' },
  { valeur: 'METRE_CARRE', libelle: 'Mètre carré (m²)' },
  { valeur: 'ROULEAU', libelle: 'Rouleau' },
  { valeur: 'METRE_LINEAIRE', libelle: 'Mètre linéaire' },
  { valeur: 'FORFAIT', libelle: 'Forfait' },
];

export const libelleUnite = (u: string) => UNITES_PRODUIT.find((x) => x.valeur === u)?.libelle ?? u;

const formatMontant = (v: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF' }).format(v);

/** Peut ajouter un produit au catalogue depuis un bon de commande. */
export function usePeutAjouterProduit(): boolean {
  const { peut } = useDroits();
  return peut('fournisseurs.produits') || peut('fournisseurs.commandeCreer') || peut('fournisseurs.commandeModifier');
}

interface NouveauProduitDialogProps {
  ouvert: boolean;
  onOuvert: (o: boolean) => void;
  fournisseurId: string;
  designationInitiale?: string;
  onCree: (produit: ProduitCatalogue) => void;
}

/** Petit dialogue d'ajout rapide d'un produit au catalogue du prestataire. */
export function NouveauProduitDialog({ ouvert, onOuvert, fournisseurId, designationInitiale = '', onCree }: NouveauProduitDialogProps) {
  const [designation, setDesignation] = React.useState('');
  const [typeUnite, setTypeUnite] = React.useState('UNITE');
  const [prix, setPrix] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [envoi, setEnvoi] = React.useState(false);

  React.useEffect(() => {
    if (!ouvert) return;
    setDesignation(designationInitiale.trim());
    setTypeUnite('UNITE');
    setPrix('');
    setDescription('');
  }, [ouvert, designationInitiale]);

  const enregistrer = async (e: React.FormEvent) => {
    // Le dialogue peut s'ouvrir par-dessus le formulaire du bon : ne pas envoyer celui-ci.
    e.preventDefault();
    e.stopPropagation();
    if (!designation.trim()) {
      toast.error('Indiquez la désignation du produit.');
      return;
    }
    const prixNombre = Number(prix.replace(',', '.'));
    if (prix === '' || !Number.isFinite(prixNombre) || prixNombre < 0) {
      toast.error('Indiquez un prix unitaire (0 ou plus).');
      return;
    }
    setEnvoi(true);
    try {
      const fd = new FormData();
      fd.append('designation', designation.trim());
      fd.append('description', description.trim());
      fd.append('prixUnitaire', String(prixNombre));
      fd.append('typeUnite', typeUnite);
      fd.append('fournisseurId', fournisseurId);
      const res = await fetch('/api/fournisseurs/produits', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.error === 'string' ? data.error : "Le produit n'a pas pu être ajouté.");
      }
      toast.success(`« ${data.designation} » ajouté au catalogue du prestataire.`);
      onCree(data as ProduitCatalogue);
      onOuvert(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Le produit n'a pas pu être ajouté.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !envoi && onOuvert(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nouveau produit</DialogTitle>
          <DialogDescription>Il est ajouté au catalogue de ce prestataire et choisi sur la ligne.</DialogDescription>
        </DialogHeader>
        <form onSubmit={enregistrer} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="np-designation">Désignation *</Label>
            <Input id="np-designation" autoFocus value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Ex. Bâche 440 g" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Unité *</Label>
              <Select value={typeUnite} onValueChange={setTypeUnite}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNITES_PRODUIT.map((u) => (
                    <SelectItem key={u.valeur} value={u.valeur}>
                      {u.libelle}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="np-prix">Prix unitaire *</Label>
              <Input id="np-prix" type="number" inputMode="decimal" min="0" step="0.01" value={prix} onChange={(e) => setPrix(e.target.value)} placeholder="0" />
            </div>
          </div>
          {typeUnite === 'METRE_CARRE' && (
            <p className="text-xs text-muted-foreground">Prix au m² : les dimensions se saisissent ensuite sur la ligne du bon.</p>
          )}
          <div className="space-y-2">
            <Label htmlFor="np-description">Description (facultatif)</Label>
            <Input id="np-description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOuvert(false)} disabled={envoi}>
              Annuler
            </Button>
            <Button type="submit" loading={envoi} disabled={envoi}>
              Ajouter le produit
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ChoixProduitCommandeProps {
  fournisseurId: string;
  produits: ProduitCatalogue[];
  valeur: string;
  onChoix: (produitId: string) => void;
  /** Produit créé depuis la liste : à ajouter au catalogue chargé par le formulaire, puis choisi. */
  onProduitCree: (produit: ProduitCatalogue) => void;
  /** Désignation à afficher quand le produit de la ligne n'est plus dans le catalogue chargé. */
  designation?: string;
}

/** Liste de produits avec recherche et ajout rapide. */
export function ChoixProduitCommande({ fournisseurId, produits, valeur, onChoix, onProduitCree, designation }: ChoixProduitCommandeProps) {
  const peutAjouter = usePeutAjouterProduit();
  const [ouvert, setOuvert] = React.useState(false);
  const [recherche, setRecherche] = React.useState('');
  const [dialogue, setDialogue] = React.useState(false);
  const [nomPropose, setNomPropose] = React.useState('');

  const choisi = produits.find((p) => p.id === valeur);
  const libelle = choisi?.designation ?? (valeur ? designation : undefined);

  const ouvrirAjout = () => {
    setNomPropose(recherche);
    setOuvert(false);
    setDialogue(true);
  };

  return (
    <>
      <Popover
        open={ouvert}
        onOpenChange={(o) => {
          setOuvert(o);
          if (!o) setRecherche('');
        }}
      >
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" role="combobox" aria-expanded={ouvert} className="w-full min-w-[180px] justify-between font-normal">
            <span className={cn('truncate', !libelle && 'text-muted-foreground')}>{libelle ?? 'Choisir un produit'}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(360px,calc(100vw-1rem))] p-0" align="start" collisionPadding={8}>
          <Command>
            {produits.length > 0 && <CommandInput placeholder="Rechercher un produit…" value={recherche} onValueChange={setRecherche} />}
            <CommandList>
              {produits.length === 0 ? (
                <div className="px-3 py-4 text-center text-sm text-muted-foreground">Ce prestataire n&apos;a encore aucun produit.</div>
              ) : (
                <CommandEmpty>Aucun produit ne correspond.</CommandEmpty>
              )}
              {produits.length > 0 && (
                <CommandGroup>
                  {produits.map((p) => (
                    <CommandItem
                      key={p.id}
                      value={`${p.designation} ${p.id}`}
                      onSelect={() => {
                        onChoix(p.id);
                        setOuvert(false);
                        setRecherche('');
                      }}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="flex min-w-0 items-center">
                        <Check className={cn('mr-2 h-4 w-4 shrink-0', valeur === p.id ? 'opacity-100' : 'opacity-0')} />
                        <span className="truncate">{p.designation}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatMontant(Number(p.prixUnitaire))} / {libelleUnite(p.typeUnite).toLowerCase()}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
            {peutAjouter && (
              <div className="border-t p-1">
                <Button type="button" variant="ghost" className="w-full justify-start text-primary" onClick={ouvrirAjout}>
                  <PackagePlus className="mr-2 h-4 w-4" />
                  {recherche.trim() ? <span className="truncate">Ajouter « {recherche.trim()} »</span> : 'Nouveau produit'}
                </Button>
              </div>
            )}
          </Command>
        </PopoverContent>
      </Popover>
      {peutAjouter && (
        <NouveauProduitDialog
          ouvert={dialogue}
          onOuvert={setDialogue}
          fournisseurId={fournisseurId}
          designationInitiale={nomPropose}
          onCree={onProduitCree}
        />
      )}
    </>
  );
}
