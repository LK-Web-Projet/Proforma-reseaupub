'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { MessageCircle, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ActiviteDialog, type Activite, type ModeActivite } from '@/components/crm/Activites';
import { ecrireEchange, EVENEMENT_ECHANGE, EVENEMENT_ECHANGE_NOTE, lireEchange, type EchangeEnCours } from '@/lib/crmEchangeEnCours';

const signalerNote = () => window.dispatchEvent(new Event(EVENEMENT_ECHANGE_NOTE));

/**
 * Retour de WhatsApp ou d'un appel lancé depuis l'application : propose aussitôt de noter l'échange
 * (avec une capture de la discussion), de dire qu'il n'y a pas eu de réponse, ou de le faire plus tard.
 * La trace du lancement (heure, numéro) est rattachée à l'échange noté.
 */
export function SuiviEchange() {
  const [echange, setEchange] = useState<EchangeEnCours | null>(null);
  const [mode, setMode] = useState<ModeActivite | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const verifier = useCallback(() => {
    const e = lireEchange();
    if (e?.quitte) setEchange(e);
  }, []);

  useEffect(() => {
    // L'utilisateur part dans WhatsApp ou le téléphone : l'onglet passe en arrière-plan.
    const marquerQuitte = () => {
      const e = lireEchange();
      if (e && !e.quitte) ecrireEchange({ ...e, quitte: true });
    };
    const surVisibilite = () => {
      if (document.visibilityState === 'hidden') marquerQuitte();
      else verifier();
    };
    verifier(); // retour par rechargement de la page
    document.addEventListener('visibilitychange', surVisibilite);
    window.addEventListener('pagehide', marquerQuitte);
    window.addEventListener('focus', verifier);
    window.addEventListener(EVENEMENT_ECHANGE, verifier);
    return () => {
      document.removeEventListener('visibilitychange', surVisibilite);
      window.removeEventListener('pagehide', marquerQuitte);
      window.removeEventListener('focus', verifier);
      window.removeEventListener(EVENEMENT_ECHANGE, verifier);
    };
  }, [verifier]);

  if (!echange) return null;

  const whatsapp = echange.canal === 'WHATSAPP';
  const avec = echange.contactNom ? `${echange.contactNom} (${echange.clientNom})` : echange.clientNom;
  // La trace a pu être enregistrée pendant que la fenêtre était ouverte : on relit au dernier moment.
  const trace = () => lireEchange()?.ouvertureId ?? echange.ouvertureId;
  const terminer = () => {
    ecrireEchange(null);
    setEchange(null);
    setMode(null);
  };

  const noter = async () => {
    setEnvoi(true);
    try {
      // Échange lancé depuis une activité prévue (relance, appel prévu) : on la termine.
      if (echange.activiteId) {
        const res = await fetch(`/api/activites/${echange.activiteId}`);
        const a = res.ok ? ((await res.json()) as Activite) : null;
        if (a && a.statut === 'PLANIFIEE') return setMode({ mode: 'terminer', activite: a });
      }
      setMode({ mode: 'creer', type: echange.canal, statut: 'FAITE', contactId: echange.contactId ?? null });
    } finally {
      setEnvoi(false);
    }
  };

  const pasDeReponse = async () => {
    setEnvoi(true);
    try {
      const res = await fetch(`/api/clients/${echange.clientId}/activites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: echange.canal,
          statut: 'FAITE',
          objet: whatsapp ? 'Message WhatsApp sans réponse' : 'Appel sans réponse',
          dateDebut: new Date().toISOString(),
          resultat: 'PAS_DE_REPONSE',
          contactId: echange.contactId ?? null,
          ouvertureId: trace(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof d.error === 'string' ? d.error : "L'enregistrement a échoué.");
      toast.success(`Noté : ${whatsapp ? 'message WhatsApp' : 'appel'} sans réponse.`);
      signalerNote();
      terminer();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <>
      <Dialog open={!mode} onOpenChange={(o) => !o && !envoi && terminer()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {whatsapp ? <MessageCircle className="h-5 w-5 text-emerald-600" /> : <Phone className="h-5 w-5 text-primary" />}
              {whatsapp ? 'Vous revenez de WhatsApp' : "Vous revenez d'un appel"}
            </DialogTitle>
            <DialogDescription>
              Avec <span className="font-medium text-foreground">{avec}</span>, à{' '}
              {new Date(echange.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Notez l&apos;échange maintenant
              {whatsapp ? ', avec une capture de la discussion pour le prouver.' : '.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button className="h-12 w-full text-base" onClick={noter} loading={envoi} disabled={envoi}>
              Noter l&apos;échange
            </Button>
            <Button variant="outline" className="h-11 w-full" onClick={pasDeReponse} disabled={envoi}>
              Pas de réponse
            </Button>
            <Button variant="ghost" className="h-11 w-full text-muted-foreground" onClick={terminer} disabled={envoi}>
              Plus tard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ActiviteDialog
        ouvert={!!mode}
        onFermer={terminer}
        clientId={echange.clientId}
        clientNom={echange.clientNom}
        mode={mode}
        ouvertureId={mode ? trace() : null}
        ouvertureCanal={echange.canal}
        onEnregistre={() => {
          signalerNote();
          terminer();
        }}
      />
    </>
  );
}
