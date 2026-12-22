'use client';

import { useEffect, useState, FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import { FicheClientFormulaire } from '@/components/client/FicheClientFormulaire';
import { AlerteDoublons } from '@/components/client/AlerteDoublons';
import { useDoublonsClient } from '@/components/client/useDoublonsClient';
import { ficheClientVide, type FicheClient } from '@/lib/ficheClient';
import type { Echeance } from '@/lib/echeancier';

export type Client = {
  id: string;
  nom: string;
  email: string | null;
  telephone: string | null;
  adresse: string | null;
  echeancierHabituel?: Echeance[] | null;
};

interface ClientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (client: Client) => void;
}

/** Création d'un client (page Clients et formulaire de proforma) : fiche complète, seul le nom est obligatoire. */
export function ClientModal({ isOpen, onClose, onSuccess }: ClientModalProps) {
  const [fiche, setFiche] = useState<FicheClient>(ficheClientVide());
  const [erreur, setErreur] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFiche(ficheClientVide());
      setErreur(null);
    }
  }, [isOpen]);

  // Alerte de doublon (avertissement seulement) : recherchée après une courte pause dans la saisie.
  const doublons = useDoublonsClient(isOpen, {
    nom: fiche.nom,
    ifu: fiche.ifu,
    telephone: fiche.telephone || fiche.contacts.find((c) => c.telephone)?.telephone,
    email: fiche.email || fiche.contacts.find((c) => c.email)?.email,
  });

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!fiche.type) {
      setErreur("Choisissez d'abord : une entreprise, une institution ou un particulier.");
      return;
    }
    setIsSubmitting(true);
    setErreur(null);

    try {
      const res = await fetch('/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fiche),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErreur(data.error ?? 'La création du client a échoué.');
        return;
      }
      toast.success('Client créé avec succès !');
      onSuccess(data as Client);
      onClose();
    } catch (error) {
      console.error(error);
      setErreur('Impossible de créer le client.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Créer un nouveau client</DialogTitle>
          <DialogDescription>La fiche pourra être complétée plus tard, depuis la page du client.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <FicheClientFormulaire value={fiche} onChange={setFiche} creation />
          <AlerteDoublons doublons={doublons} conseil="Vérifiez avant de créer une nouvelle fiche : sur une proforma, choisissez-le plutôt dans la liste." />
          {erreur &&<p className="rounded-md bg-red-50 p-2 text-sm font-medium text-red-700">{erreur}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
              {isSubmitting ? 'Création en cours...' : 'Créer le client'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
