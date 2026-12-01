'use client';

import React, { useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { Hand, MessageSquare, Send, X } from 'lucide-react';

export interface BudgetCommentaire {
  id: string;
  ligneId: string;
  auteurEmail: string;
  auteurNom: string | null;
  contenu: string;
  createdAt: string;
}

/** Ce que le compte peut faire sur une ligne, calculé par le serveur (lib/budgetDiscussion.ts). */
export interface DroitsLigneEcran {
  commenter: boolean;
  renvoyer: boolean;
  corriger: boolean;
  demanderModification: boolean;
}

interface BudgetLigneCommentairesProps {
  demandeId: string;
  ligneId: string;
  commentaires: BudgetCommentaire[];
  /** Ouvrir la discussion et y répondre. */
  peutEcrire: boolean;
  /** « Demander à modifier » sa ligne soumise, pas encore décidée. */
  peutDemanderModification?: boolean;
  /** Zone de saisie affichée d'office (fenêtre de discussion). */
  ouvert?: boolean;
  onAdded: () => void;
}

/**
 * Discussion d'une ligne de budget, ouverte aux valideurs, au comptable et aux personnes concernées
 * par la ligne. Sans message, seuls les boutons « Commenter » et « Demander à modifier » s'affichent.
 * Le serveur applique la même règle (il la calcule aussi pour l'écran) et prévient les autres
 * participants à chaque message.
 */
export function BudgetLigneCommentaires({ demandeId, ligneId, commentaires, peutEcrire, peutDemanderModification = false, ouvert = false, onAdded }: BudgetLigneCommentairesProps) {
  const [saisie, setSaisie] = useState<'COMMENTAIRE' | 'MODIFICATION' | null>(null);
  const [contenu, setContenu] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const filOuvert = commentaires.length > 0;
  if (!filOuvert && !peutEcrire) return ouvert ? <p className="text-sm text-muted-foreground">Aucun message sur cette ligne.</p> : null;

  const demandeModification = saisie === 'MODIFICATION' && peutDemanderModification;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contenu.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/demandes-budget/${demandeId}/commentaires`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ligneId, contenu: contenu.trim(), ...(demandeModification ? { demandeModification: true } : {}) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err.error === 'string' ? err.error : "Erreur lors de l'envoi du commentaire.");
      }
      toast.success(demandeModification ? 'Demande envoyée : le valideur et le comptable sont prévenus.' : 'Message envoyé : les autres participants sont prévenus.');
      setContenu('');
      setSaisie(null);
      onAdded();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const boutonModification = peutDemanderModification && saisie !== 'MODIFICATION' && (
    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 text-amber-800" onClick={() => setSaisie('MODIFICATION')}>
      <Hand className="h-3.5 w-3.5" /> Demander à modifier
    </Button>
  );

  if (!filOuvert && !saisie && !ouvert) {
    return (
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 text-muted-foreground" onClick={() => setSaisie('COMMENTAIRE')}>
          <MessageSquare className="h-3.5 w-3.5" /> Commenter
        </Button>
        {boutonModification}
      </div>
    );
  }

  return (
    <div className={cn('space-y-2 rounded-md border bg-muted/30 p-3 whitespace-normal', !ouvert && 'mt-2 min-w-[240px]')}>
      {commentaires.map((c) => (
        <div key={c.id} className="text-sm">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{c.auteurNom || c.auteurEmail}</span>
            {' · '}
            {format(new Date(c.createdAt), "dd MMM yyyy 'à' HH:mm", { locale: fr })}
          </p>
          <p className="whitespace-pre-wrap break-words">{c.contenu}</p>
        </div>
      ))}
      {peutEcrire && (
        <form onSubmit={handleSubmit} className="space-y-1">
          {demandeModification && (
            <p className="flex items-center justify-between gap-2 text-xs text-amber-800">
              <span>Le valideur ou le comptable devra renvoyer la ligne en correction pour que vous puissiez la modifier.</span>
              <button type="button" title="Annuler la demande de modification" aria-label="Annuler la demande de modification" onClick={() => setSaisie(null)}>
                <X className="h-3.5 w-3.5" />
              </button>
            </p>
          )}
          <div className="flex items-end gap-2">
            <Textarea
              rows={2}
              maxLength={2000}
              value={contenu}
              onChange={(e) => setContenu(e.target.value)}
              placeholder={demandeModification ? 'Que voulez-vous modifier, et pourquoi ?' : filOuvert ? 'Répondre…' : 'Commentaire sur cette ligne…'}
              aria-label={demandeModification ? 'Demande de modification' : filOuvert ? 'Réponse' : 'Commentaire'}
              className="bg-background"
            />
            <Button type="submit" size="icon" loading={isSubmitting} disabled={isSubmitting || !contenu.trim()} aria-label="Envoyer">
              <Send className="h-4 w-4" />
            </Button>
          </div>
          {boutonModification}
        </form>
      )}
    </div>
  );
}

/** Discussion d'une ligne dans une fenêtre (budget collectif en préparation). */
export function DiscussionLigneDialog({
  demandeId,
  ligne,
  commentaires,
  peutEcrire,
  onClose,
  onAdded,
}: {
  demandeId: string;
  ligne: { id: string; designation: string } | null;
  commentaires: BudgetCommentaire[];
  peutEcrire: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  return (
    <Dialog open={!!ligne} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
        {ligne && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-6 leading-snug">Discussion — {ligne.designation}</DialogTitle>
              <DialogDescription>Les autres participants de la ligne sont prévenus à chaque message.</DialogDescription>
            </DialogHeader>
            <BudgetLigneCommentaires key={ligne.id} demandeId={demandeId} ligneId={ligne.id} commentaires={commentaires} peutEcrire={peutEcrire} ouvert onAdded={onAdded} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
