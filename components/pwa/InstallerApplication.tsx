'use client';

import { useState } from 'react';
import { Download, PlusSquare, Share } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useInstallation } from '@/lib/pwaClient';
import { cn } from '@/lib/utils';

/**
 * « Installer l'application » : sur Android et PC, l'invitation du navigateur ; sur iPhone / iPad, le mode
 * d'emploi (Partager → Sur l'écran d'accueil). Rien quand l'application est déjà installée ou que le
 * navigateur ne le permet pas.
 */
export function InstallerApplication({ className, compact }: { className?: string; compact?: boolean }) {
  const { peutInstaller, ios, installer } = useInstallation();
  const [aide, setAide] = useState(false);
  if (!peutInstaller && !ios) return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn('w-full justify-start gap-2', className)}
        onClick={() => (peutInstaller ? void installer() : setAide(true))}
      >
        <Download className="h-4 w-4 text-pink-600" />
        {compact ? 'Installer' : 'Installer l’application'}
      </Button>
      <Dialog open={aide} onOpenChange={setAide}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Installer sur l’iPhone ou l’iPad</DialogTitle>
            <DialogDescription>
              L’application s’ouvrira depuis son icône, en plein écran, et pourra recevoir les notifications.
            </DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 text-sm">
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pink-100 font-semibold text-pink-700">1</span>
              <span>
                Dans Safari, touchez <Share className="mx-0.5 inline h-4 w-4 align-text-bottom text-sky-600" /> <b>Partager</b> (en bas de l’écran, ou en
                haut sur iPad).
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pink-100 font-semibold text-pink-700">2</span>
              <span>
                Choisissez <PlusSquare className="mx-0.5 inline h-4 w-4 align-text-bottom" /> <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pink-100 font-semibold text-pink-700">3</span>
              <span>
                Ouvrez <b>Reseaupub</b> depuis sa nouvelle icône, puis activez les notifications (page Notifications).
              </span>
            </li>
          </ol>
          <DialogFooter>
            <Button onClick={() => setAide(false)}>J’ai compris</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
