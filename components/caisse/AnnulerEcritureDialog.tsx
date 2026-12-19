'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export interface EcritureAAnnuler {
  id: number;
  libelle: string;
  montant: number;
  type: string;
}

/**
 * Annulation d'une écriture de caisse (journal de caisse et fiche proforma) : motif obligatoire, rien
 * n'est effacé — une écriture inverse est passée et la proforma, la facture ou le bon reviennent en
 * arrière. Le serveur refait tous les contrôles.
 */
export function AnnulerEcritureDialog({ ecriture, onClose, onSuccess }: { ecriture: EcritureAAnnuler | null; onClose: () => void; onSuccess: () => void }) {
  const [motif, setMotif] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    setMotif('');
    setErreur(null);
  }, [ecriture?.id]);

  const annuler = async () => {
    if (!ecriture) return;
    if (motif.trim().length < 5) return setErreur("Expliquez pourquoi l'opération est annulée.");
    setErreur(null);
    setEnvoi(true);
    try {
      const res = await fetch(`/api/cash-journal/${ecriture.id}/annuler`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motif: motif.trim() }),
      });
      const corps = await res.json().catch(() => null);
      if (!res.ok) throw new Error(corps?.error ?? "Échec de l'annulation.");
      toast.success(`Écriture n° ${ecriture.id} annulée.`);
      onSuccess();
      onClose();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={!!ecriture} onOpenChange={(o) => !o && !envoi && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Undo2 className="h-5 w-5 text-red-600" /> Annuler l&apos;écriture n° {ecriture?.id}
          </DialogTitle>
          <DialogDescription>
            Rien n&apos;est effacé : une écriture inverse est passée aujourd&apos;hui dans la même caisse, et la proforma, la facture ou le bon concerné revient à son état
            d&apos;avant.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {ecriture && (
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <p className="break-words">{ecriture.libelle}</p>
              <p className={ecriture.type === 'RECETTE' ? 'font-semibold text-green-700' : 'font-semibold text-red-700'}>
                {ecriture.type === 'RECETTE' ? '+' : '−'} {ecriture.montant.toLocaleString('fr-FR')} FCFA
              </p>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="motif-annulation">Motif de l&apos;annulation *</Label>
            <Textarea
              id="motif-annulation"
              rows={3}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              placeholder="Ex. : saisie en double, mauvaise caisse, chèque revenu impayé…"
            />
          </div>
          {erreur && (
            <div className="flex items-center gap-2 rounded-md border border-red-100 bg-red-50 p-3 text-xs font-medium text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" /> {erreur}
            </div>
          )}
        </DialogBody>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={envoi}>
            Fermer
          </Button>
          <Button variant="destructive" onClick={annuler} loading={envoi} disabled={envoi}>
            Annuler cette écriture
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
