'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, GitBranch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MOTIF_REVISION_MIN } from '@/lib/proformaVersion';

/** Ce que le serveur répond quand la modification crée une nouvelle version sans motif. */
export interface RevisionDemandee {
  revalidation: boolean;
  budgetLie: boolean;
  versionSuivante: number;
}

/**
 * Motif d'une nouvelle version de proforma (v2, v3…) : demandé quand le client a déjà vu la proforma
 * (envoyée ou validée). L'ancienne version reste dans l'historique, avec son PDF.
 */
export function MotifRevisionDialog({
  revision,
  onFermer,
  onConfirmer,
}: {
  revision: RevisionDemandee | null;
  onFermer: () => void;
  onConfirmer: (motif: string) => Promise<void>;
}) {
  const [motif, setMotif] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    setMotif('');
    setErreur(null);
  }, [revision]);

  const confirmer = async () => {
    if (motif.trim().length < MOTIF_REVISION_MIN) return setErreur('Indiquez pourquoi la proforma change.');
    setErreur(null);
    setEnvoi(true);
    try {
      await onConfirmer(motif.trim());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={!!revision} onOpenChange={(o) => !o && !envoi && onFermer()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-indigo-600" /> Nouvelle version v{revision?.versionSuivante}
          </DialogTitle>
          <DialogDescription>
            Le client a déjà vu cette proforma. La version actuelle est gardée dans l&apos;historique (avec son PDF) et la modification devient la version v
            {revision?.versionSuivante}.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p>
                {revision?.revalidation
                  ? 'La nouvelle version est en « Brouillon » : le client doit l\'accepter, puis il faudra la valider de nouveau.'
                  : 'La nouvelle version est en « Brouillon » : pensez à l\'envoyer au client.'}
              </p>
              {revision?.budgetLie && <p className="font-semibold">Un budget est lié à cette proforma : vérifiez qu&apos;il correspond encore au nouveau total.</p>}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="motif-revision">Motif de la révision *</Label>
            <Textarea
              id="motif-revision"
              rows={3}
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              placeholder="Ex. : remise accordée au client, quantité réduite, erreur de prix…"
            />
          </div>
          {erreur && (
            <div className="flex items-center gap-2 rounded-md border border-red-100 bg-red-50 p-3 text-xs font-medium text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" /> {erreur}
            </div>
          )}
        </DialogBody>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onFermer} disabled={envoi}>
            Retour
          </Button>
          <Button onClick={confirmer} loading={envoi} disabled={envoi}>
            Créer la version v{revision?.versionSuivante}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
