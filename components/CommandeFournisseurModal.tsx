'use client';

import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ChoixProduitCommande,
  NouveauProduitDialog,
  usePeutAjouterProduit,
  type ProduitCatalogue,
} from '@/components/fournisseurs/ChoixProduitCommande';
import { FournisseurCombobox, Fournisseur } from '@/components/FournisseurCombobox';
import { FournisseurModal } from '@/components/FournisseurModal';
import type { InvoiceOption } from '@/components/InvoiceCombobox';
import {
  RattachementCommandeField,
  rattachementInitial,
  LigneBudgetProduitCell,
  LIGNES_BUDGET_VIDES,
  repartitionAEnvoyer,
  type LignesBudgetDuBon,
  type RattachementCommande,
  type RepartitionBudget,
} from '@/components/fournisseurs/RattachementCommandeField';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { PackagePlus, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { TAUX_AIB, TAUX_TVA } from '@/lib/taxes';

// Seules les proformas confirmées côté client peuvent être associées à un BCF.
const STATUTS_PROFORMA_ASSOCIABLES = ['Valider', 'Payer', 'Solde'];

interface LigneCommande {
  produitFournisseurId: string;
  designation: string;
  quantite: number;
  largeur?: number;
  hauteur?: number;
  prixUnitaire: number;
  typeUnite: string;
  // Répartition du produit entre plusieurs lignes du budget (absente : tout sur la ligne du bon).
  budgets?: RepartitionBudget[];
}

interface CommandeFournisseurModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  fournisseurs: Fournisseur[];
  onFournisseurCreated: (fournisseur: Fournisseur) => void;
}

const formatMontant = (value: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF' }).format(value);


export function CommandeFournisseurModal({
  isOpen,
  onClose,
  onSuccess,
  fournisseurs,
  onFournisseurCreated,
}: CommandeFournisseurModalProps) {
  const [fournisseurId, setFournisseurId] = useState('');
  const [dateCommande, setDateCommande] = useState(new Date().toISOString().split('T')[0]);
  const [produits, setProduits] = useState<ProduitCatalogue[]>([]);
  const peutAjouterProduit = usePeutAjouterProduit();
  const [nouveauProduit, setNouveauProduit] = useState(false);
  const [lignes, setLignes] = useState<LigneCommande[]>([]);
  const [appliquerTva, setAppliquerTva] = useState(false);
  const [appliquerAib, setAppliquerAib] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
  // Rattachement obligatoire : campagne (proforma, et ligne de son budget s'il existe) ou hors campagne
  // (budget mensuel, ponctuel… et sa ligne). Voir RattachementCommandeField.
  const [rattachement, setRattachement] = useState<RattachementCommande>(rattachementInitial());
  const [erreurRattachement, setErreurRattachement] = useState<string | null>(null);
  // Lignes du budget du bon, proposées pour chaque produit (colonne « Ligne de budget »).
  const [lignesBudgetBon, setLignesBudgetBon] = useState<LignesBudgetDuBon>(LIGNES_BUDGET_VIDES);
  const { proformaId, ligneBudgetId } = rattachement;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFournisseurModalOpen, setIsFournisseurModalOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFournisseurId('');
    setDateCommande(new Date().toISOString().split('T')[0]);
    setProduits([]);
    setLignes([]);
    setAppliquerTva(false);
    setAppliquerAib(false);
    setRattachement(rattachementInitial());

    fetch('/api/factures?choix=1')
      .then((res) => (res.ok ? res.json() : []))
      .then((data: (InvoiceOption & { statut: string })[]) =>
        setInvoices(data.filter((inv) => STATUTS_PROFORMA_ASSOCIABLES.includes(inv.statut)))
      )
      .catch(() => setInvoices([]));
  }, [isOpen]);

  useEffect(() => {
    if (!fournisseurId) {
      setProduits([]);
      return;
    }
    fetch(`/api/fournisseurs/produits?fournisseurId=${fournisseurId}`)
      .then((res) => (res.ok ? res.json() : []))
      .then(setProduits)
      .catch(() => setProduits([]));
  }, [fournisseurId]);

  const handleFournisseurCreated = (newFournisseur: Fournisseur) => {
    onFournisseurCreated(newFournisseur);
    setFournisseurId(newFournisseur.id);
  };

  const addLigne = () => {
    setLignes((prev) => [
      ...prev,
      { produitFournisseurId: '', designation: '', quantite: 1, prixUnitaire: 0, typeUnite: 'UNITE' },
    ]);
  };

  // Produit créé depuis le bon : ajouté au catalogue chargé et posé sur la ligne `index`
  // (nouvelle ligne si `index` est absent).
  const produitCree = (p: ProduitCatalogue, index?: number) => {
    setProduits((prev) => [...prev, p].sort((a, b) => a.designation.localeCompare(b.designation, 'fr')));
    const champs = { produitFournisseurId: p.id, designation: p.designation, prixUnitaire: Number(p.prixUnitaire), typeUnite: p.typeUnite };
    setLignes((prev) =>
      index === undefined ? [...prev, { quantite: 1, ...champs }] : prev.map((l, i) => (i === index ? { ...l, ...champs } : l))
    );
  };

  const removeLigne = (index: number) => {
    setLignes((prev) => prev.filter((_, i) => i !== index));
  };

  const updateLigne = (index: number, field: keyof LigneCommande, value: string) => {
    setLignes((prev) => {
      const newLignes = [...prev];
      const ligne = { ...newLignes[index] };

      if (field === 'produitFournisseurId') {
        const prod = produits.find((p) => p.id === value);
        if (prod) {
          ligne.produitFournisseurId = prod.id;
          ligne.designation = prod.designation;
          ligne.prixUnitaire = Number(prod.prixUnitaire);
          ligne.typeUnite = prod.typeUnite;
        }
      } else if (field === 'quantite' || field === 'largeur' || field === 'hauteur' || field === 'prixUnitaire') {
        (ligne[field] as number | undefined) = value === '' ? undefined : Number(value);
      }

      newLignes[index] = ligne;
      return newLignes;
    });
  };

  const calculateSurface = (ligne: LigneCommande) => {
    if (ligne.typeUnite !== 'METRE_CARRE' || !ligne.largeur || !ligne.hauteur) return null;
    // Dimensions saisies en cm, conversion géométrique standard en m² : (L×H)/10000.
    return (Number(ligne.largeur) * Number(ligne.hauteur)) / 10000;
  };

  const calculateTotalLigne = (ligne: LigneCommande) => {
    const qte = Number(ligne.quantite) || 0;
    const pu = Number(ligne.prixUnitaire) || 0;
    const surfaceM2 = calculateSurface(ligne);
    if (surfaceM2 !== null) {
      return surfaceM2 * qte * pu;
    }
    return qte * pu;
  };

  const totalGeneral = lignes.reduce((acc, l) => acc + calculateTotalLigne(l), 0);
  const montantTva = appliquerTva ? totalGeneral * TAUX_TVA : 0;
  const totalTTC = totalGeneral + montantTva;
  const montantAib = appliquerAib ? totalGeneral * TAUX_AIB : 0;
  const montantNet = totalTTC - montantAib;

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!fournisseurId) {
      toast.error('Veuillez sélectionner un prestataire.');
      return;
    }

    const lignesValides = lignes.filter((l) => l.produitFournisseurId);
    if (lignesValides.length === 0) {
      toast.error('Veuillez ajouter au moins une ligne de produit.');
      return;
    }
    if (erreurRattachement) {
      toast.error(erreurRattachement);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        fournisseurId,
        dateCommande: new Date(dateCommande).toISOString(),
        lignes: lignesValides.map((l) => ({
          produitFournisseurId: l.produitFournisseurId,
          quantite: Number(l.quantite),
          largeur: l.largeur ? Number(l.largeur) : undefined,
          hauteur: l.hauteur ? Number(l.hauteur) : undefined,
          prixUnitaire: Number(l.prixUnitaire),
          budgets: ligneBudgetId ? repartitionAEnvoyer(l.budgets, ligneBudgetId, calculateTotalLigne(l)) : undefined,
        })),
        appliquerTva,
        appliquerAib,
        proformaIds: proformaId ? [proformaId] : [],
        ligneBudgetId: ligneBudgetId || undefined,
      };

      const res = await fetch('/api/fournisseurs/commandes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(typeof errorData.error === 'string' ? errorData.error : 'Erreur lors de la création du bon de commande.');
      }

      toast.success('Bon de commande créé avec succès !');
      onSuccess();
      onClose();
    } catch (error: unknown) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Erreur lors de la création.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <FournisseurModal
        isOpen={isFournisseurModalOpen}
        onClose={() => setIsFournisseurModalOpen(false)}
        onSuccess={handleFournisseurCreated}
      />
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-3xl lg:max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nouveau Bon de Commande Prestataire</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label>Prestataire *</label>
                <FournisseurCombobox
                  fournisseurs={fournisseurs}
                  value={fournisseurId}
                  onChange={setFournisseurId}
                  onAddNew={() => setIsFournisseurModalOpen(true)}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="dateCommande">Date de commande *</label>
                <Input
                  id="dateCommande"
                  type="date"
                  value={dateCommande}
                  onChange={(e) => setDateCommande(e.target.value)}
                  required
                />
              </div>
            </div>

            <RattachementCommandeField
              valeur={rattachement}
              onChange={setRattachement}
              invoices={invoices}
              montantNet={montantNet}
              produits={lignes.map((l) => ({ designation: l.designation, montantHT: calculateTotalLigne(l), budgets: l.budgets }))}
              onRepartitionProduit={(index, budgets) => setLignes((prev) => prev.map((l, i) => (i === index ? { ...l, budgets } : l)))}
              onLignesBudget={setLignesBudgetBon}
              onEtat={setErreurRattachement}
            />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label>Produits *</label>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {peutAjouterProduit && fournisseurId && (
                    <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => setNouveauProduit(true)}>
                      <PackagePlus className="mr-2 h-4 w-4" /> Nouveau produit
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={addLigne} disabled={!fournisseurId}>
                    <Plus className="mr-2 h-4 w-4" /> Ajouter une ligne
                  </Button>
                </div>
              </div>
              {peutAjouterProduit && fournisseurId && (
                <NouveauProduitDialog
                  ouvert={nouveauProduit}
                  onOuvert={setNouveauProduit}
                  fournisseurId={fournisseurId}
                  onCree={(p) => produitCree(p)}
                />
              )}
              {fournisseurId && produits.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Ce prestataire n&apos;a encore aucun produit : « Nouveau produit » l&apos;ajoute à son catalogue sans quitter le bon.
                </p>
              )}

              {!fournisseurId ? (
                <p className="text-sm text-muted-foreground py-4 text-center border rounded-md">
                  Sélectionnez d&apos;abord un prestataire pour choisir ses produits.
                </p>
              ) : (
                <div className="rounded-md border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[25%]">Produit</TableHead>
                        <TableHead className="w-[14%]">Dimensions (cm)</TableHead>
                        <TableHead className="w-[10%]">Surface (m²)</TableHead>
                        <TableHead className="w-[9%]">Qté</TableHead>
                        <TableHead className="w-[13%]">P.U.</TableHead>
                        <TableHead className="w-[22%]">Ligne de budget *</TableHead>
                        <TableHead className="w-[14%] text-right">Total</TableHead>
                        <TableHead className="w-[5%]"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lignes.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} className="text-center h-16 text-muted-foreground">
                            Aucune ligne. Cliquez sur &quot;Ajouter une ligne&quot;.
                          </TableCell>
                        </TableRow>
                      ) : (
                        lignes.map((ligne, index) => (
                          <TableRow key={index}>
                            <TableCell>
                              <ChoixProduitCommande
                                fournisseurId={fournisseurId}
                                produits={produits}
                                valeur={ligne.produitFournisseurId}
                                designation={ligne.designation}
                                onChoix={(val) => updateLigne(index, 'produitFournisseurId', val)}
                                onProduitCree={(p) => produitCree(p, index)}
                              />
                            </TableCell>
                            <TableCell>
                              {ligne.typeUnite === 'METRE_CARRE' ? (
                                <div className="flex items-center gap-1">
                                  <Input
                                    placeholder="L"
                                    type="number"
                                    step="0.01"
                                    value={ligne.largeur ?? ''}
                                    onChange={(e) => updateLigne(index, 'largeur', e.target.value)}
                                    className="h-8 min-w-[60px] text-xs"
                                  />
                                  <span>x</span>
                                  <Input
                                    placeholder="H"
                                    type="number"
                                    step="0.01"
                                    value={ligne.hauteur ?? ''}
                                    onChange={(e) => updateLigne(index, 'hauteur', e.target.value)}
                                    className="h-8 min-w-[60px] text-xs"
                                  />
                                </div>
                              ) : (
                                <span className="text-muted-foreground text-xs italic">N/A</span>
                              )}
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {calculateSurface(ligne) !== null
                                ? `${calculateSurface(ligne)!.toFixed(3)} m²`
                                : <span className="text-xs italic">N/A</span>}
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={ligne.quantite}
                                onChange={(e) => updateLigne(index, 'quantite', e.target.value)}
                                className="h-9 min-w-[70px]"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                step="0.01"
                                value={ligne.prixUnitaire}
                                onChange={(e) => updateLigne(index, 'prixUnitaire', e.target.value)}
                                className="h-9 min-w-[100px]"
                              />
                            </TableCell>
                            <TableCell className="align-top">
                              <LigneBudgetProduitCell
                                info={lignesBudgetBon}
                                montantHT={calculateTotalLigne(ligne)}
                                budgets={ligne.budgets}
                                onChange={(budgets) => setLignes((prev) => prev.map((l, i) => (i === index ? { ...l, budgets } : l)))}
                                onLigneDuBon={(id) => setRattachement((prev) => ({ ...prev, ligneBudgetId: id }))}
                              />
                            </TableCell>
                            <TableCell className="text-right font-medium whitespace-nowrap">
                              {formatMontant(calculateTotalLigne(ligne))}
                            </TableCell>
                            <TableCell>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeLigne(index)}
                                className="text-red-500 hover:text-red-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1 flex items-center justify-between p-3 bg-slate-50 rounded-lg border">
                  <div>
                    <p className="text-sm font-semibold text-slate-700">TVA (18%)</p>
                    <p className="text-[11px] text-muted-foreground">Appliquer la TVA à ce bon de commande</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={appliquerTva ? 'default' : 'outline'} className="text-[10px] uppercase">
                      {appliquerTva ? 'Appliquée' : 'Non appliquée'}
                    </Badge>
                    <Switch checked={appliquerTva} onCheckedChange={setAppliquerTva} />
                  </div>
                </div>
                <div className="flex-1 flex items-center justify-between p-3 bg-slate-50 rounded-lg border">
                  <div>
                    <p className="text-sm font-semibold text-slate-700">AIB (3%)</p>
                    <p className="text-[11px] text-muted-foreground">Appliquer l&apos;AIB à ce bon de commande</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={appliquerAib ? 'default' : 'outline'} className="text-[10px] uppercase">
                      {appliquerAib ? 'Appliqué' : 'Non appliqué'}
                    </Badge>
                    <Switch checked={appliquerAib} onCheckedChange={setAppliquerAib} />
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <div className="w-full sm:w-72 space-y-1 text-sm">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Total H.T.</span>
                    <span>{formatMontant(totalGeneral)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      TVA (18%)
                      {!appliquerTva && <span className="text-[10px] italic"> — non appliquée</span>}
                    </span>
                    <span>{formatMontant(montantTva)}</span>
                  </div>
                  <div className="flex justify-between font-semibold border-t pt-1">
                    <span>Total T.T.C.</span>
                    <span>{formatMontant(totalTTC)}</span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      AIB (3%) — déduite
                      {!appliquerAib && <span className="text-[10px] italic"> — non appliqué</span>}
                    </span>
                    <span>− {formatMontant(montantAib)}</span>
                  </div>
                  <div className="flex justify-between text-lg font-bold border-t pt-1">
                    <span>Montant Net</span>
                    <span>{formatMontant(montantNet)}</span>
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Annuler
              </Button>
              <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
                {isSubmitting ? 'Création...' : 'Créer le bon de commande'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
