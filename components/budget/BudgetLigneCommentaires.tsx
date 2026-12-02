'use client';

import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { Hand, MessageSquare, Send, X } from 'lucide-react';
import { nbNonLus } from '@/lib/budgetLecture';
import { BudgetLigneResume, type BudgetLigneDetailCible } from '@/components/budget/BudgetLigneDetailDialog';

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
  /** Saisie ouverte d'office sur « Demander à modifier ». */
  modeInitial?: 'MODIFICATION';
  /** Messages à signaler comme nouveaux (non lus à l'ouverture de la discussion). */
  estNouveau?: (c: BudgetCommentaire) => boolean;
  onAdded: () => void;
}

/**
 * Discussion d'une ligne de budget, ouverte aux valideurs, au comptable et aux personnes concernées
 * par la ligne. Sans message, seuls les boutons « Commenter » et « Demander à modifier » s'affichent.
 * Le serveur applique la même règle (il la calcule aussi pour l'écran) et prévient les autres
 * participants à chaque message.
 */
export function BudgetLigneCommentaires({ demandeId, ligneId, commentaires, peutEcrire, peutDemanderModification = false, ouvert = false, modeInitial, estNouveau, onAdded }: BudgetLigneCommentairesProps) {
  const [saisie, setSaisie] = useState<'COMMENTAIRE' | 'MODIFICATION' | null>(modeInitial && peutDemanderModification ? 'MODIFICATION' : null);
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
      {commentaires.map((c) => {
        const nouveau = !!estNouveau?.(c);
        return (
        <div key={c.id} id={`commentaire-${c.id}`} className={cn('text-sm', nouveau && '-mx-1.5 rounded border-l-4 border-red-500 bg-red-50 px-1.5 py-1')}>
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{c.auteurNom || c.auteurEmail}</span>
            {' · '}
            {format(new Date(c.createdAt), "dd MMM yyyy 'à' HH:mm", { locale: fr })}
            {nouveau && <span className="ml-1.5 rounded bg-red-600 px-1 py-px text-[10px] font-semibold uppercase text-white">Nouveau</span>}
          </p>
          <p className="whitespace-pre-wrap break-words">{c.contenu}</p>
        </div>
        );
      })}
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

/**
 * Bouton de la discussion d'une ligne : « Commenter » sans message ; sinon le nombre de messages,
 * en rouge avec le nombre de nouveaux messages quand certains ne sont pas encore lus.
 */
export function BoutonDiscussionLigne({
  nb,
  nonLus,
  peutEcrire,
  onClick,
  className,
}: {
  nb: number;
  nonLus: number;
  peutEcrire: boolean;
  onClick: () => void;
  className?: string;
}) {
  if (nb === 0 && !peutEcrire) return null;
  if (nb === 0) {
    return (
      <Button type="button" variant="ghost" size="sm" className={cn('h-7 px-2 text-xs gap-1 text-muted-foreground', className)} onClick={onClick}>
        <MessageSquare className="h-3.5 w-3.5" /> Commenter
      </Button>
    );
  }
  const libelle = `Discussion : ${nb} message${nb > 1 ? 's' : ''}${nonLus > 0 ? `, dont ${nonLus} non lu${nonLus > 1 ? 's' : ''}` : ''}`;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(
        'h-7 px-2 text-xs gap-1.5',
        nonLus > 0 ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-800' : 'text-blue-700 hover:text-blue-800',
        className
      )}
      title={libelle}
      aria-label={libelle}
      onClick={onClick}
    >
      <MessageSquare className="h-3.5 w-3.5" />
      <span>
        {nb} message{nb > 1 ? 's' : ''}
      </span>
      {nonLus > 0 && (
        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">
          {nonLus} nouveau{nonLus > 1 ? 'x' : ''}
        </span>
      )}
    </Button>
  );
}

interface DiscussionLigneDialogProps {
  demandeId: string;
  ligne: { id: string; designation: string } | null;
  /** Sous le titre, par exemple « Ligne du budget B-001 · En attente ». */
  sousTitre?: string;
  /** Rappel de la ligne (département, montants, délai, décision, détail) au-dessus des messages. */
  resume?: BudgetLigneDetailCible | null;
  commentaires: BudgetCommentaire[];
  peutEcrire: boolean;
  peutDemanderModification?: boolean;
  /** Ouvre directement la saisie « Demander à modifier ». */
  modeInitial?: 'MODIFICATION';
  /** Compte connecté et date jusqu'à laquelle il a lu la discussion (messages non lus). */
  emailCompte?: string | null;
  luAt?: string | null;
  onClose: () => void;
  onAdded: () => void;
  /** La discussion a été lue jusqu'à `luAt` (enregistré par le serveur). */
  onLu?: (ligneId: string, luAt: string) => void;
}

/**
 * Discussion d'une ligne dans une fenêtre : rappel de la ligne, messages (les nouveaux signalés en
 * rouge), réponse et « Demander à modifier ». À l'ouverture, les messages affichés sont enregistrés
 * comme lus pour ce compte.
 */
export function DiscussionLigneDialog(props: DiscussionLigneDialogProps) {
  const { ligne, onClose } = props;
  return (
    <Dialog open={!!ligne} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        {ligne && <ContenuDiscussion key={ligne.id} {...props} ligne={ligne} />}
      </DialogContent>
    </Dialog>
  );
}

function ContenuDiscussion({
  demandeId,
  ligne,
  sousTitre,
  resume,
  commentaires,
  peutEcrire,
  peutDemanderModification = false,
  modeInitial,
  emailCompte,
  luAt,
  onAdded,
  onLu,
}: DiscussionLigneDialogProps & { ligne: { id: string; designation: string } }) {
  // Lecture telle qu'elle était à l'ouverture : les messages non lus restent signalés tant que la
  // fenêtre est ouverte, même une fois enregistrés comme lus.
  const [luOuverture] = useState(luAt ?? null);
  const suivi = !!emailCompte;
  const memeCompte = (e: string) => !!emailCompte && e.trim().toLowerCase() === emailCompte.trim().toLowerCase();
  const estNouveau = (c: BudgetCommentaire) =>
    suivi && !memeCompte(c.auteurEmail) && (!luOuverture || new Date(c.createdAt).getTime() > new Date(luOuverture).getTime());
  const nonLus = suivi ? nbNonLus(commentaires, emailCompte, luAt) : 0;
  const nbNouveaux = commentaires.filter(estNouveau).length;
  const dernier = commentaires.length ? commentaires[commentaires.length - 1].createdAt : null;

  // Enregistre la lecture jusqu'au dernier message affiché (une fois par nouveau message).
  const envoye = useRef('');
  useEffect(() => {
    if (!nonLus || !dernier) return;
    const cle = `${ligne.id}|${dernier}`;
    if (envoye.current === cle) return;
    envoye.current = cle;
    fetch(`/api/demandes-budget/${demandeId}/commentaires/lu`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ligneId: ligne.id, jusqua: dernier }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.luAt) onLu?.(ligne.id, d.luAt);
      })
      .catch(() => {});
  }, [nonLus, dernier, ligne.id, demandeId, onLu]);

  // Ouvre la fenêtre sur le premier message non lu.
  const premierNouveau = commentaires.find(estNouveau)?.id;
  const premierAffiche = useRef(premierNouveau);
  useEffect(() => {
    if (premierAffiche.current) document.getElementById(`commentaire-${premierAffiche.current}`)?.scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 leading-snug">{ligne.designation}</DialogTitle>
        <DialogDescription>{sousTitre ?? 'Les autres participants de la ligne sont prévenus à chaque message.'}</DialogDescription>
      </DialogHeader>
      {resume && <BudgetLigneResume ligne={resume} detailReduit />}
      <div className="space-y-2">
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
          <MessageSquare className="h-4 w-4 text-blue-700" /> Discussion
          {commentaires.length > 0 && (
            <span className="font-normal text-muted-foreground">
              · {commentaires.length} message{commentaires.length > 1 ? 's' : ''}
            </span>
          )}
          {nbNouveaux > 0 && (
            <span className="rounded-full bg-red-600 px-1.5 py-px text-[11px] font-semibold text-white">
              {nbNouveaux} nouveau{nbNouveaux > 1 ? 'x' : ''}
            </span>
          )}
        </p>
        {resume && <p className="text-xs text-muted-foreground">Les autres participants de la ligne sont prévenus à chaque message.</p>}
        <BudgetLigneCommentaires
          demandeId={demandeId}
          ligneId={ligne.id}
          commentaires={commentaires}
          peutEcrire={peutEcrire}
          peutDemanderModification={peutDemanderModification}
          modeInitial={modeInitial}
          estNouveau={estNouveau}
          ouvert
          onAdded={onAdded}
        />
      </div>
    </>
  );
}
