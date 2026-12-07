'use client';

import { useLayoutEffect, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ProduitCombobox, type Produit } from '@/components/ProduitCombobox';
import { UNITE_DUREE, UNITE_DUREE_OPTIONS } from '@/lib/constants';
import { cn } from '@/lib/utils';

/** Ligne de produit en cours de saisie (nombres tels que tapés : texte ou nombre, convertis au calcul). */
export interface LigneProduitSaisie {
  produitId: string;
  designation?: string;
  quantite?: unknown;
  prixUnitaire?: unknown;
  duree?: unknown;
  uniteDuree?: string;
  includeduree?: boolean;
}

export type ChampLigneProduit = 'designation' | 'quantite' | 'prixUnitaire' | 'duree' | 'uniteDuree' | 'includeduree';

/** Montant d'une ligne : quantité × prix unitaire (× durée si elle est appliquée). */
export function montantLigneProduit(l: LigneProduitSaisie): number {
  const total = (Number(l.quantite) || 0) * (Number(l.prixUnitaire) || 0);
  return l.includeduree ? total * (Number(l.duree) || 1) : total;
}

const nombre = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

/** Valeur d'un champ nombre : vide plutôt que « NaN » quand la saisie est effacée. */
const valeurNombre = (v: unknown) => (v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v)) ? '' : String(v));

/**
 * Lignes de produits d'une proforma, une carte par ligne sur toute la largeur : le produit et sa
 * désignation en haut (la désignation s'agrandit avec le texte, rien n'est caché), puis la quantité,
 * le prix, la durée et le montant en dessous. Les quantités et durées restent donc lisibles même
 * avec une désignation très longue.
 */
export function LignesProduitsEditeur({
  lignes,
  produits,
  devise,
  erreurs,
  onProduitChoisi,
  onModifier,
  onSupprimer,
  onAjouter,
  onNouveauProduit,
}: {
  /** Lignes à afficher ; `cle` identifie la ligne (stable pendant la saisie). */
  lignes: (LigneProduitSaisie & { cle: string })[];
  /** Catalogue proposé dans la liste des produits (un produit désactivé n'est proposé que s'il est déjà choisi). */
  produits: Produit[];
  devise: string;
  /** Message d'erreur de chaque ligne (même ordre que `lignes`). */
  erreurs?: (string | undefined)[];
  onProduitChoisi: (index: number, produitId: string) => void;
  onModifier: (index: number, champ: ChampLigneProduit, valeur: string | boolean) => void;
  onSupprimer: (index: number) => void;
  onAjouter: () => void;
  /** Ouvre la création d'un produit du catalogue pour cette ligne. */
  onNouveauProduit: (index: number) => void;
}) {
  const totalHT = lignes.reduce((s, l) => s + montantLigneProduit(l), 0);

  return (
    <div className="space-y-3">
      {lignes.length === 0 && (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm italic text-muted-foreground">
          Aucun produit. Cliquez sur « Ajouter une ligne » pour commencer.
        </p>
      )}

      {lignes.map((l, index) => {
        const montant = montantLigneProduit(l);
        const unite = l.uniteDuree ? UNITE_DUREE[l.uniteDuree as keyof typeof UNITE_DUREE] ?? l.uniteDuree : '';
        const erreur = erreurs?.[index];
        return (
          <div
            key={l.cle}
            className={cn(
              'rounded-xl border bg-white p-4 shadow-sm transition-colors focus-within:border-primary/60',
              erreur && 'border-red-300'
            )}
          >
            <div className="flex items-start gap-3">
              <span className="mt-7 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                {index + 1}
              </span>

              <div className="min-w-0 flex-1 space-y-4">
                {/* Produit et désignation */}
                <div className="grid gap-3 lg:grid-cols-[minmax(220px,320px)_1fr]">
                  <Champ label="Produit du catalogue">
                    <ProduitCombobox
                      produits={produits.filter((p) => p.actif || p.id === l.produitId)}
                      value={l.produitId}
                      onChange={(produitId) => onProduitChoisi(index, produitId)}
                      onAddNew={() => onNouveauProduit(index)}
                    />
                  </Champ>
                  <Champ label="Désignation (texte imprimé sur la proforma)">
                    <DesignationExtensible valeur={l.designation ?? ''} onChange={(v) => onModifier(index, 'designation', v)} />
                  </Champ>
                </div>

                {/* Quantité, prix, durée, montant */}
                <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                  <Champ label="Quantité" className="w-24">
                    <Input
                      type="number"
                      min={1}
                      value={valeurNombre(l.quantite)}
                      onChange={(e) => onModifier(index, 'quantite', e.target.value)}
                      className="text-center"
                    />
                  </Champ>
                  <Champ label="Prix unitaire" className="w-48">
                    <div className="relative">
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        value={valeurNombre(l.prixUnitaire)}
                        onChange={(e) => onModifier(index, 'prixUnitaire', e.target.value)}
                        className="pr-12 text-right"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
                        {devise}
                      </span>
                    </div>
                  </Champ>
                  <Champ label="Durée">
                    <div className="flex h-9 items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                        <Switch checked={!!l.includeduree} onCheckedChange={(v) => onModifier(index, 'includeduree', v)} />
                        {l.includeduree ? 'Appliquée' : 'Non appliquée'}
                      </label>
                      <Input
                        type="number"
                        step="1"
                        min={1}
                        value={valeurNombre(l.duree)}
                        onChange={(e) => onModifier(index, 'duree', e.target.value)}
                        disabled={!l.includeduree}
                        className="w-20 text-center"
                        aria-label="Durée"
                      />
                      <Select value={l.uniteDuree} onValueChange={(v) => onModifier(index, 'uniteDuree', v)} disabled={!l.includeduree}>
                        <SelectTrigger className="w-28" aria-label="Unité de durée">
                          <SelectValue placeholder="Unité" />
                        </SelectTrigger>
                        <SelectContent>
                          {UNITE_DUREE_OPTIONS.map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </Champ>
                  <div className="ml-auto text-right">
                    <p className="text-xs font-medium text-muted-foreground">Montant</p>
                    <p className="whitespace-nowrap text-lg font-bold tabular-nums text-slate-800">
                      {nombre(montant)} {devise}
                    </p>
                    <p className="whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">
                      {nombre(Number(l.quantite) || 0)} × {nombre(Number(l.prixUnitaire) || 0)}
                      {l.includeduree ? ` × ${nombre(Number(l.duree) || 1)} ${unite.toLowerCase()}` : ''}
                    </p>
                  </div>
                </div>

                {erreur && <p className="text-xs font-medium text-red-600">{erreur}</p>}
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => onSupprimer(index)}
                className="mt-6 shrink-0 text-red-400 hover:bg-red-50 hover:text-red-600"
                aria-label={`Supprimer la ligne ${index + 1}`}
                title="Supprimer la ligne"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed bg-slate-50/60 p-3">
        <Button type="button" variant="outline" size="sm" onClick={onAjouter} className="bg-white">
          <Plus className="mr-2 h-4 w-4" /> Ajouter une ligne
        </Button>
        <p className="text-sm text-muted-foreground">
          {lignes.length} ligne{lignes.length > 1 ? 's' : ''} · Total HT{' '}
          <strong className="tabular-nums text-slate-800">
            {nombre(totalHT)} {devise}
          </strong>
        </p>
      </div>
    </div>
  );
}

function Champ({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

/**
 * Désignation sur une seule ligne de données (pas de retour à la ligne, comme avant), mais affichée
 * sur autant de lignes que nécessaire : le texte entier reste visible.
 */
function DesignationExtensible({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Hauteur ajustée au texte, à chaque saisie et quand la largeur change (fenêtre, menu replié).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ajuster = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight + 2}px`;
    };
    ajuster();
    let largeur = el.clientWidth;
    const observateur = new ResizeObserver(() => {
      if (el.clientWidth !== largeur) {
        largeur = el.clientWidth;
        ajuster();
      }
    });
    observateur.observe(el);
    return () => observateur.disconnect();
  }, [valeur]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={valeur ?? ''}
      onChange={(e) => onChange(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault();
      }}
      placeholder="Désignation (modifiable)"
      autoComplete="off"
      className="flex min-h-9 w-full resize-none overflow-hidden rounded-md border border-input bg-background px-3 py-1.5 text-sm leading-6 shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}
