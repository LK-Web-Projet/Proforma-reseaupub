'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CATEGORIE_DEPENSE_LABELS, CATEGORIE_DEPENSE_VALUES } from '@/lib/budgetTypes';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

/** Demande sur une ligne de budget, ou hors budget (pour un de ses départements). */
export type CibleDecaissement =
  | { type: 'budget'; ligne: { id: string; designation: string; reste: number } }
  | { type: 'horsBudget'; departements: { id: string; nom: string }[] };

interface Props {
  cible: CibleDecaissement | null;
  /** Bénéficiaire proposé (le demandeur lui-même). */
  nomParDefaut: string;
  onClose: () => void;
  onCree: () => void;
}

/**
 * Fenêtre « Demander un décaissement » (docs/plan-decaissements-budget.md). Sur une ligne : montant
 * proposé = disponible de la ligne, modifiable à la baisse. Hors budget : département, catégorie et
 * raison ; la demande doit être validée par le comptable ou un administrateur.
 */
export function DemandeDecaissementDialog({ cible, nomParDefaut, onClose, onCree }: Props) {
  const [montant, setMontant] = useState('');
  const [objet, setObjet] = useState('');
  const [beneficiaireNom, setBeneficiaireNom] = useState('');
  const [beneficiaireTelephone, setBeneficiaireTelephone] = useState('');
  const [departementId, setDepartementId] = useState('');
  const [categorie, setCategorie] = useState('');
  const [raison, setRaison] = useState('');
  const [envoi, setEnvoi] = useState(false);

  // Formulaire remis à zéro à chaque ouverture.
  useEffect(() => {
    if (!cible) return;
    setMontant(cible.type === 'budget' && cible.ligne.reste > 0 ? String(cible.ligne.reste) : '');
    setObjet('');
    setBeneficiaireNom(nomParDefaut);
    setBeneficiaireTelephone('');
    setDepartementId(cible.type === 'horsBudget' ? cible.departements[0]?.id ?? '' : '');
    setCategorie('');
    setRaison('');
  }, [cible, nomParDefaut]);

  const montantNum = Number(montant) || 0;
  const reste = cible?.type === 'budget' ? cible.ligne.reste : null;
  const depasse = reste !== null && montantNum > reste + 0.005;

  const envoyer = async () => {
    if (!cible) return;
    if (!(montantNum > 0)) return void toast.error('Indiquez le montant.');
    if (depasse) return void toast.error(`Il reste ${fcfa(reste!)} disponibles sur cette ligne.`);
    if (cible.type === 'horsBudget' && (!departementId || !categorie)) return void toast.error('Choisissez le département et la catégorie.');
    setEnvoi(true);
    try {
      const corps =
        cible.type === 'budget'
          ? { type: 'budget', ligneId: cible.ligne.id }
          : { type: 'horsBudget', departementId, categorie, raisonHorsBudget: raison };
      const res = await fetch('/api/decaissements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...corps, montant: montantNum, objet, beneficiaireNom, beneficiaireTelephone: beneficiaireTelephone || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "La demande n'a pas pu être envoyée.");
      toast.success(
        cible.type === 'budget'
          ? `Demande ${data.numero} envoyée au comptable.`
          : `Demande hors budget ${data.numero} envoyée : elle doit être validée par le comptable ou un administrateur.`
      );
      if (data.bloquee) {
        toast.warning('Vous avez une preuve en retard (plus de 72 h) : le comptable devra débloquer cette demande. Joignez vos preuves en attente.');
      }
      onCree();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={!!cible} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{cible?.type === 'horsBudget' ? 'Demande de décaissement hors budget' : 'Demander un décaissement'}</DialogTitle>
          <DialogDescription>
            {cible?.type === 'budget' ? (
              <>
                Ligne « {cible.ligne.designation} » : {fcfa(cible.ligne.reste)} disponibles. Prenez tout ou une partie ; le montant est réservé jusqu&apos;au paiement.
              </>
            ) : (
              'Pour une dépense prévue dans aucun budget. Elle doit être validée par le comptable ou un administrateur avant d’être payée.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {cible?.type === 'horsBudget' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-sm font-medium">Département *</label>
                <Select value={departementId} onValueChange={setDepartementId}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Département" /></SelectTrigger>
                  <SelectContent>
                    {cible.departements.map((d) => (
                      <SelectItem key={d.id} value={d.id}>{d.nom}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Catégorie *</label>
                <Select value={categorie} onValueChange={setCategorie}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Catégorie" /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIE_DEPENSE_VALUES.map((c) => (
                      <SelectItem key={c} value={c}>{CATEGORIE_DEPENSE_LABELS[c]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="dec-montant" className="text-sm font-medium">Montant (FCFA) *</label>
            <Input id="dec-montant" type="number" min={0} step="1" value={montant} onChange={(e) => setMontant(e.target.value)} className="max-w-[220px]" />
            {depasse && <p className="text-xs text-red-600">Au-delà du disponible de la ligne ({fcfa(reste!)}).</p>}
          </div>

          <div className="space-y-1">
            <label htmlFor="dec-objet" className="text-sm font-medium">Objet *</label>
            <Input id="dec-objet" value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Ex. : abonnement de janvier, carburant de la tournée…" maxLength={300} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="dec-benef" className="text-sm font-medium">À qui remettre l&apos;argent *</label>
              <Input id="dec-benef" value={beneficiaireNom} onChange={(e) => setBeneficiaireNom(e.target.value)} maxLength={150} />
            </div>
            <div className="space-y-1">
              <label htmlFor="dec-tel" className="text-sm font-medium">Téléphone (Mobile Money)</label>
              <Input id="dec-tel" value={beneficiaireTelephone} onChange={(e) => setBeneficiaireTelephone(e.target.value)} placeholder="Facultatif" maxLength={30} />
            </div>
          </div>

          {cible?.type === 'horsBudget' && (
            <div className="space-y-1">
              <label htmlFor="dec-raison" className="text-sm font-medium">Pourquoi c&apos;est hors budget *</label>
              <Textarea id="dec-raison" rows={3} value={raison} onChange={(e) => setRaison(e.target.value)} placeholder="Ex. : panne imprévue, urgence client…" maxLength={1000} />
            </div>
          )}
          <p className="text-xs text-muted-foreground">Le comptable choisit le moyen de paiement et la caisse. La preuve (facture, reçu) sera demandée après le paiement.</p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void envoyer()} loading={envoi} disabled={envoi || depasse}>Envoyer la demande</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
