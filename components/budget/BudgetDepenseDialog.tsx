'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { receveurObligatoire } from '@/lib/budgetTypes';
import { moyensProposes } from '@/lib/moyensPaiement';
import { useMoyensPaiement } from '@/lib/useMoyensPaiement';
import { etatLiasse, partsLignesCommande, payeSurCommande } from '@/lib/commandeFournisseurLiasse';

// 10 Mo — même limite que côté serveur (lib/uploadDemandeBudget.ts).
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;


const formatMontant = (value: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(value);

interface CashRegisterOption {
  id: number;
  name: string;
  balance: number;
}

/** Bon de commande financé par la ligne (avance / solde) — voir lib/commandeFournisseurLiasse.ts. */
export interface CommandeDeLigne {
  id: string;
  numero: string;
  statut: string;
  montantNet: number | string;
  totalHT: number | string;
  fournisseur: { entreprise: string };
  documents: { kind: string }[];
  factures: { id: string; reference: string; montant: number | string; status: string; pieceJointe: string | null }[];
  depenses: { montant: number | string; annuleeAt: string | null }[];
  lignes: { id: string; designation: string; prixTotal: number | string }[];
  imputations: { ligneCommandeId: string; montant: number | string; annuleeAt: string | null }[];
  /** Part du bon financée par CETTE ligne de budget (bon réparti sur plusieurs lignes : plusieursLignes). */
  partLigne?: number;
  resteLigne?: number;
  plusieursLignes?: boolean;
}

export interface BudgetDepenseDialogLigne {
  id: string;
  designation: string;
  reste: number;
  // Moyen de paiement prévu sur la ligne (pré-sélectionné ; null = celui de la demande).
  modePaiement?: string | null;
  commandes?: CommandeDeLigne[];
  /** Factures de prestataires internes / externes (sans bon) payables sur cette ligne. */
  facturesPrestataires?: FacturePrestataire[];
}

export interface FacturePrestataire {
  id: string;
  reference: string;
  montant: number;
  reste: number;
  ligneBudgetId: string | null;
  fournisseur: { entreprise: string; typeFournisseur: string | null };
}

// Valeur du choix « Paiement » : dépense simple, ou "<commandeId>|AVANCE" / "<commandeId>|SOLDE".
const PAIEMENT_SIMPLE = 'NORMALE';

interface BudgetDepenseDialogProps {
  demandeId: string;
  ligne: BudgetDepenseDialogLigne | null;
  proformas: { id: string; numero: string; objet: string }[];
  defaultModePaiement: string;
  onClose: () => void;
  onSuccess: () => void;
  /** Saisie lancée depuis la fiche proforma (origine tracée dans l'historique). */
  depuisProforma?: boolean;
  /** Saisie lancée depuis le journal de caisse (« Nouvelle opération »). */
  depuisCaisse?: boolean;
  /**
   * Petite dépense (droit « accueil », sans le droit comptable) : maximum en FCFA. Le moyen de
   * paiement est fixé à Espèces ; le serveur applique les mêmes règles.
   */
  plafondPetiteDepense?: number | null;
  /** Type du budget : le receveur est facultatif pour un budget mensuel ou de campagne. */
  typeBudget?: string | null;
}

/**
 * Saisie d'une dépense réelle sur une ligne de budget par le comptable. La dépense crée une
 * écriture DEPENSE dans la caisse choisie (voir app/api/demandes-budget/[id]/depenses/route.ts).
 */
export function BudgetDepenseDialog({ demandeId, ligne, proformas, defaultModePaiement, onClose, onSuccess, depuisProforma, depuisCaisse, plafondPetiteDepense, typeBudget }: BudgetDepenseDialogProps) {
  const receveurRequis = receveurObligatoire(typeBudget);
  const petite = plafondPetiteDepense != null;
  const [cashRegisters, setCashRegisters] = useState<CashRegisterOption[]>([]);
  const [montant, setMontant] = useState('');
  const [dateDepense, setDateDepense] = useState(new Date().toISOString().split('T')[0]);
  const [cashRegisterId, setCashRegisterId] = useState('');
  const [nomReceveur, setNomReceveur] = useState('');
  const [modePaiement, setModePaiement] = useState(defaultModePaiement);
  const [invoiceId, setInvoiceId] = useState('');
  const [notes, setNotes] = useState('');
  const [preuves, setPreuves] = useState<File[]>([]);
  const [sansJustificatif, setSansJustificatif] = useState(false);
  const [motifSansJustificatif, setMotifSansJustificatif] = useState('');
  const [paiement, setPaiement] = useState(PAIEMENT_SIMPLE);
  const [factureFournisseurId, setFactureFournisseurId] = useState('');
  // Ligne de produit du bon payée ; '' = tout le bon (réparti au prorata du reste de chaque ligne).
  const [ligneCommandeId, setLigneCommandeId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { moyens, charge: moyensCharges, caisses: caissesDuMoyen } = useMoyensPaiement();

  // Caisses proposées : visibles et liées au moyen choisi (solde affiché quand il est connu).
  const caissesProposees = useMemo(
    () => caissesDuMoyen(modePaiement).map((c) => ({ ...c, balance: cashRegisters.find((r) => r.id === c.id)?.balance ?? null })),
    [caissesDuMoyen, modePaiement, cashRegisters]
  );
  // Changement de moyen : la caisse choisie doit rester proposée (une seule → choisie d'office).
  useEffect(() => {
    setCashRegisterId((actuelle) =>
      caissesProposees.some((c) => String(c.id) === actuelle) ? actuelle : caissesProposees.length === 1 ? String(caissesProposees[0].id) : ''
    );
  }, [caissesProposees]);

  // Cette fenêtre ne saisit plus que des dépenses hors bon (PAIEMENT_SIMPLE) : avances et factures se
  // paient depuis la fiche du bon et la liste des factures (PayerFactureDialog). Le reste du calcul
  // est conservé tel quel, la route acceptant toujours ces champs (CampTrack, compatibilité).
  const factureDirecte = paiement.startsWith('FACT|') ? ligne?.facturesPrestataires?.find((f) => f.id === paiement.slice(5)) ?? null : null;
  const [commandeChoisieId, natureChoisie] = paiement === PAIEMENT_SIMPLE || factureDirecte ? [null, 'NORMALE'] : paiement.split('|');
  const commandeChoisie = ligne?.commandes?.find((c) => c.id === commandeChoisieId) ?? null;
  const liasse = commandeChoisie ? etatLiasse(commandeChoisie.documents, commandeChoisie.factures) : null;
  const resteCommande = commandeChoisie ? Number(commandeChoisie.montantNet) - payeSurCommande(commandeChoisie.imputations) : 0;
  const partsCommande = commandeChoisie ? partsLignesCommande(commandeChoisie) : [];
  const partChoisie = partsCommande.find((p) => p.id === ligneCommandeId) ?? null;

  useEffect(() => {
    fetch('/api/cash-registers')
      .then((res) => (res.ok ? res.json() : []))
      .then(setCashRegisters)
      .catch(() => setCashRegisters([]));
  }, []);

  // Réinitialise le formulaire à chaque ouverture sur une nouvelle ligne.
  useEffect(() => {
    if (!ligne) return;
    setMontant(ligne.reste > 0 ? String(ligne.reste) : '');
    setDateDepense(new Date().toISOString().split('T')[0]);
    setNomReceveur('');
    setModePaiement(petite ? 'ESPECES' : ligne?.modePaiement || defaultModePaiement);
    setInvoiceId(proformas.length === 1 ? proformas[0].id : '');
    setNotes('');
    setPreuves([]);
    setSansJustificatif(false);
    setMotifSansJustificatif('');
    setPaiement(PAIEMENT_SIMPLE);
    setFactureFournisseurId('');
    setLigneCommandeId('');
  }, [ligne, proformas, defaultModePaiement, petite]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ligne) return;

    const montantNum = Number(montant);
    if (!montantNum || montantNum <= 0) return void toast.error('Indiquez un montant valide.');
    if (petite && montantNum > plafondPetiteDepense! + 0.005) {
      return void toast.error(`Maximum d'une petite dépense : ${formatMontant(plafondPetiteDepense!)}. Au-delà, le comptable l'enregistre.`);
    }
    if (montantNum > ligne.reste + 0.005) {
      return void toast.error(`Budget de la ligne atteint : il reste ${formatMontant(ligne.reste)}.`);
    }
    if (factureDirecte && montantNum > factureDirecte.reste + 0.005) {
      return void toast.error(`Montant supérieur à ce qui reste à régler sur la facture : ${formatMontant(factureDirecte.reste)}.`);
    }
    if (commandeChoisie) {
      if (montantNum > resteCommande + 0.005) {
        return void toast.error(`Montant supérieur au reste du bon de commande : il reste ${formatMontant(resteCommande)}.`);
      }
      if (partChoisie && montantNum > partChoisie.reste + 0.005) {
        return void toast.error(`Montant supérieur au reste de la ligne « ${partChoisie.designation} » : il reste ${formatMontant(partChoisie.reste)}.`);
      }
      if (natureChoisie === 'SOLDE' && !liasse?.complete) {
        return void toast.error(`Liasse incomplète : manque ${liasse?.manquantes.join(', ')}.`);
      }
      if (natureChoisie === 'SOLDE' && !factureFournisseurId) {
        return void toast.error('Choisissez la facture fournisseur réglée par ce solde.');
      }
    }
    if (!cashRegisterId) return void toast.error('Choisissez la caisse concernée.');
    if (receveurRequis && !nomReceveur.trim()) return void toast.error('Le nom du receveur est requis.');
    if (proformas.length > 1 && !invoiceId) return void toast.error('Choisissez la proforma à laquelle imputer la dépense.');
    if (preuves.length === 0 && !sansJustificatif) {
      return void toast.error('Joignez un justificatif, ou cochez « Dépense sans justificatif ».');
    }
    if (preuves.length === 0 && !motifSansJustificatif.trim()) {
      return void toast.error("Indiquez le motif de l'absence de justificatif.");
    }

    setIsSubmitting(true);
    try {
      const data = new FormData();
      data.append('ligneId', ligne.id);
      data.append('montant', String(montantNum));
      data.append('dateDepense', new Date(dateDepense).toISOString());
      data.append('cashRegisterId', cashRegisterId);
      data.append('nomReceveur', nomReceveur.trim());
      data.append('modePaiement', modePaiement);
      if (invoiceId) data.append('invoiceId', invoiceId);
      if (commandeChoisie) {
        data.append('commandeId', commandeChoisie.id);
        data.append('nature', natureChoisie);
        if (natureChoisie === 'SOLDE') data.append('factureFournisseurId', factureFournisseurId);
        if (ligneCommandeId) data.append('ligneCommandeId', ligneCommandeId);
      }
      if (factureDirecte) data.append('factureFournisseurId', factureDirecte.id);
      if (depuisProforma) data.append('depuisProforma', 'true');
      if (depuisCaisse) data.append('depuisCaisse', 'true');
      if (notes.trim()) data.append('notes', notes.trim());
      data.append('sansJustificatif', String(preuves.length === 0 && sansJustificatif));
      if (preuves.length === 0) data.append('motifSansJustificatif', motifSansJustificatif.trim());
      preuves.forEach((f) => data.append('preuves', f));

      const res = await fetch(`/api/demandes-budget/${demandeId}/depenses`, { method: 'POST', body: data });
      if (!res.ok) {
        const err = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
        throw new Error(typeof err?.error === 'string' ? err.error : "Erreur lors de l'enregistrement de la dépense.");
      }
      toast.success('Dépense enregistrée et inscrite au journal de caisse.');
      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={!!ligne} onOpenChange={(open) => !open && onClose()}>
      {/* Fenêtre large, champs sur 3 colonnes : tout tient à l'écran ; le bouton reste visible. */}
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Enregistrer une dépense</DialogTitle>
        </DialogHeader>
        {ligne && (
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-4">
            <DialogBody className="space-y-4">
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <p className="font-medium">{ligne.designation}</p>
              <p className="text-muted-foreground">Reste disponible : <strong>{formatMontant(ligne.reste)}</strong></p>
              {petite && (
                <p className="mt-1 text-xs text-amber-800">
                  Petite dépense : en espèces, maximum <strong>{formatMontant(plafondPetiteDepense!)}</strong>. Au-delà, ou pour un bon de commande, voir le comptable.
                </p>
              )}
            </div>

            {/* Paiements de bons de commande et de factures : depuis les factures (un seul endroit). */}
            {((ligne.commandes?.length ?? 0) > 0 || (ligne.facturesPrestataires?.length ?? 0) > 0) && (
              <p className="text-xs rounded-md border border-blue-200 bg-blue-50 px-3 py-2">
                Cette fenêtre sert aux <strong>dépenses hors bon de commande</strong>. Pour payer une facture :{' '}
                <Link href="/fournisseur/factures" className="text-primary underline">liste des factures</Link> → « Appliquer le paiement ». Une avance
                se verse depuis la fiche du bon de commande.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="dep-montant">Montant (XOF) *</Label>
                <Input id="dep-montant" type="number" step="0.01" min={0} max={ligne.reste} value={montant} onChange={(e) => setMontant(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dep-date">Date *</Label>
                <Input id="dep-date" type="date" value={dateDepense} max={new Date().toISOString().split('T')[0]} onChange={(e) => setDateDepense(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label>Mode de paiement *</Label>
                <Select value={modePaiement} onValueChange={setModePaiement} disabled={petite}>
                  <SelectTrigger><SelectValue placeholder="Choisir le moyen" /></SelectTrigger>
                  <SelectContent>
                    {moyensProposes(moyens, modePaiement).map((m) => (
                      <SelectItem key={m.code} value={m.code}>{m.nom}{!m.actif ? ' (désactivé)' : ''}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Caisse *</Label>
                <Select value={cashRegisterId} onValueChange={setCashRegisterId} disabled={caissesProposees.length === 0}>
                  <SelectTrigger><SelectValue placeholder={caissesProposees.length === 0 ? 'Aucune caisse' : 'Choisir la caisse'} /></SelectTrigger>
                  <SelectContent>
                    {caissesProposees.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}{c.balance !== null ? ` — ${formatMontant(c.balance)}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {moyensCharges && caissesProposees.length === 0 && (
                  <p className="text-xs text-amber-700">Aucune caisse n&apos;est liée à ce moyen de paiement : voyez Finance → Moyens de paiement.</p>
                )}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="dep-receveur">
                  Nom du receveur {receveurRequis ? '*' : <span className="font-normal text-muted-foreground">(facultatif)</span>}
                </Label>
                <Input
                  id="dep-receveur"
                  value={nomReceveur}
                  onChange={(e) => setNomReceveur(e.target.value)}
                  required={receveurRequis}
                  placeholder={receveurRequis ? undefined : 'Facultatif pour un budget mensuel ou de campagne'}
                />
              </div>
              {proformas.length > 0 && (
                <div className="space-y-2 sm:col-span-2 md:col-span-3">
                  <Label>Proforma imputée *</Label>
                  <Select value={invoiceId} onValueChange={setInvoiceId}>
                    <SelectTrigger><SelectValue placeholder="Choisir la proforma" /></SelectTrigger>
                    <SelectContent>
                      {proformas.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.numero} — {p.objet}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">La dépense apparaîtra dans les paiements de cette proforma.</p>
                </div>
              )}
            </div>

            {/* Notes et justificatif côte à côte. */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="dep-notes">Notes</Label>
                <Textarea id="dep-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>

            <div className="space-y-3 rounded-lg border p-3">
              <div className="space-y-2">
                <Label htmlFor="dep-preuves">Justificatif (facture, reçu…)</Label>
                <Input
                  id="dep-preuves"
                  type="file"
                  multiple
                  disabled={sansJustificatif}
                  onChange={(e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    const tooBig = files.find((f) => f.size > MAX_FILE_SIZE_BYTES);
                    if (tooBig) {
                      toast.error(`Le fichier "${tooBig.name}" dépasse la taille maximale autorisée (10 Mo).`);
                      e.target.value = '';
                      return;
                    }
                    setPreuves(files);
                  }}
                />
              </div>
              {preuves.length === 0 && (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={sansJustificatif} onCheckedChange={setSansJustificatif} />
                    Dépense sans justificatif
                  </label>
                  {sansJustificatif && (
                    <Input
                      placeholder="Motif (ex. achat sans facture, reçu à venir…) *"
                      value={motifSansJustificatif}
                      onChange={(e) => setMotifSansJustificatif(e.target.value)}
                    />
                  )}
                </>
              )}
            </div>
            </div>
            </DialogBody>

            <DialogFooter className="-mx-6 border-t px-6 pt-4">
              <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
              <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
                {isSubmitting ? 'Enregistrement...' : 'Enregistrer la dépense'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
