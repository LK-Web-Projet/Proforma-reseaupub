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
import { AlertTriangle } from 'lucide-react';
import { FicheClientFormulaire } from '@/components/client/FicheClientFormulaire';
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
  const [doublons, setDoublons] = useState<{ id: string; nom: string; raisons: string[] }[]>([]);

  useEffect(() => {
    if (isOpen) {
      setFiche(ficheClientVide());
      setErreur(null);
      setDoublons([]);
    }
  }, [isOpen]);

  // Alerte de doublon (avertissement seulement) : recherchée après une courte pause dans la saisie.
  const telephoneContact = fiche.contacts.find((c) => c.telephone)?.telephone ?? null;
  const emailContact = fiche.contacts.find((c) => c.email)?.email ?? null;
  useEffect(() => {
    if (!isOpen) return;
    const params = new URLSearchParams();
    if (fiche.nom.trim().length >= 3) params.set('nom', fiche.nom.trim());
    if (fiche.ifu) params.set('ifu', fiche.ifu);
    const tel = fiche.telephone || telephoneContact;
    if (tel) params.set('telephone', tel);
    const email = fiche.email || emailContact;
    if (email) params.set('email', email);
    if ([...params.keys()].length === 0) {
      setDoublons([]);
      return;
    }
    const controleur = new AbortController();
    const minuterie = setTimeout(() => {
      fetch(`/api/clients/doublons?${params}`, { signal: controleur.signal })
        .then((r) => (r.ok ? r.json() : { doublons: [] }))
        .then((d) => setDoublons(Array.isArray(d.doublons) ? d.doublons : []))
        .catch(() => undefined);
    }, 400);
    return () => {
      clearTimeout(minuterie);
      controleur.abort();
    };
  }, [isOpen, fiche.nom, fiche.ifu, fiche.telephone, fiche.email, telephoneContact, emailContact]);

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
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
          {doublons.length > 0 && (
            <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4" /> Ce client existe peut-être déjà :
              </p>
              <ul className="mt-1 space-y-0.5 pl-6">
                {doublons.map((d) => (
                  <li key={d.id}>
                    <a href={`/client/${d.id}`} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
                      {d.nom}
                    </a>{' '}
                    <span className="text-amber-800">({d.raisons.join(', ')})</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-amber-800">Vérifiez avant de créer une nouvelle fiche : sur une proforma, choisissez-le plutôt dans la liste.</p>
            </div>
          )}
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
