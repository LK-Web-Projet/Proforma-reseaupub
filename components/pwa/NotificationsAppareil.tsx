'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { BellOff, BellRing, Laptop, Send, Smartphone, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { activerPush, desactiverPush, etatPush, type EtatPush } from '@/lib/pwaClient';
import { InstallerApplication } from '@/components/pwa/InstallerApplication';

type Appareil = { id: string; endpoint: string; appareil: string | null; createdAt: string; utiliseAt: string };

const TEXTES: Record<Exclude<EtatPush, 'chargement'>, string> = {
  actif: 'Activées sur cet appareil : vous les recevez même quand l’application est fermée.',
  inactif: 'Recevez les rappels, validations et alertes directement sur cet appareil, même application fermée.',
  refuse:
    'Les notifications sont bloquées pour ce site dans les réglages du navigateur (ou du téléphone). Autorisez-les, puis revenez ici.',
  'installer-ios': 'Sur iPhone et iPad, installez d’abord l’application sur l’écran d’accueil, puis ouvrez-la depuis son icône pour activer les notifications.',
  'non-supporte': 'Ce navigateur ne permet pas les notifications. Utilisez Chrome, Edge, Firefox ou Safari récent.',
  'non-configure': 'Les notifications sur l’appareil ne sont pas encore disponibles sur ce serveur.',
};

const estTel = (nom: string | null) => !!nom && /iPhone|iPad|Android/.test(nom);

/**
 * « Notifications sur cet appareil » (page Notifications) : activer / désactiver, essai, et la liste de mes
 * appareils qui les reçoivent (on peut en retirer un, par exemple un téléphone perdu).
 */
export function NotificationsAppareil() {
  const [etat, setEtat] = useState<EtatPush>('chargement');
  const [envoi, setEnvoi] = useState(false);
  const [appareils, setAppareils] = useState<Appareil[]>([]);
  const [ici, setIci] = useState<string | null>(null);

  const chargerAppareils = useCallback(async () => {
    const r = await fetch('/api/push/abonnements', { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setAppareils(((await r.json()) as { appareils: Appareil[] }).appareils);
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : undefined;
    setIci((await reg?.pushManager?.getSubscription())?.endpoint ?? null);
  }, []);

  useEffect(() => {
    etatPush()
      .then(setEtat)
      .catch(() => setEtat('non-supporte'));
    void chargerAppareils();
  }, [chargerAppareils]);

  const agir = async (f: () => Promise<EtatPush>, succes?: string) => {
    setEnvoi(true);
    try {
      const e = await f();
      setEtat(e);
      if (succes && e === 'actif') toast.success(succes);
      if (e === 'refuse') toast.error('Notifications refusées pour ce site.');
      await chargerAppareils();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  const essai = async () => {
    setEnvoi(true);
    try {
      const r = await fetch('/api/push/essai', { method: 'POST' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof d.error === 'string' ? d.error : 'L’essai n’a pas pu partir.');
      toast.success(`Essai envoyé à ${d.atteints} appareil${d.atteints > 1 ? 's' : ''}.`, { description: 'Il doit apparaître dans quelques secondes.' });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  const retirer = async (a: Appareil) => {
    if (!window.confirm(`Ne plus envoyer les notifications à « ${a.appareil ?? 'cet appareil'} » ?`)) return;
    if (a.endpoint === ici) return agir(desactiverPush);
    await fetch('/api/push/abonnements', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a.id }) }).catch(() => {});
    await chargerAppareils();
  };

  if (etat === 'chargement') return null;
  const actif = etat === 'actif';

  return (
    <Card className={actif ? 'border-emerald-200' : 'border-pink-200 bg-pink-50/40'}>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${actif ? 'bg-emerald-100 text-emerald-700' : 'bg-pink-100 text-pink-700'}`}>
            {actif ? <BellRing className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Notifications sur cet appareil</p>
            <p className="text-sm text-muted-foreground">{TEXTES[etat]}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {etat === 'inactif' && (
            <Button className="h-11 flex-1 sm:flex-none" onClick={() => agir(activerPush, 'Notifications activées sur cet appareil.')} loading={envoi} disabled={envoi}>
              <BellRing className="mr-2 h-4 w-4" /> Activer les notifications
            </Button>
          )}
          {actif && (
            <>
              <Button variant="outline" className="h-11" onClick={essai} disabled={envoi}>
                <Send className="mr-2 h-4 w-4" /> Envoyer un essai
              </Button>
              <Button variant="ghost" className="h-11 text-muted-foreground" onClick={() => agir(desactiverPush)} disabled={envoi}>
                Désactiver ici
              </Button>
            </>
          )}
          {etat === 'installer-ios' && <InstallerApplication className="h-11 w-auto" />}
        </div>
        {appareils.length > 0 && (
          <div className="space-y-1 border-t pt-3">
            <p className="text-xs font-medium text-muted-foreground">Mes appareils qui les reçoivent</p>
            {appareils.map((a) => (
              <div key={a.id} className="flex items-center gap-2 text-sm">
                {estTel(a.appareil) ? <Smartphone className="h-4 w-4 text-muted-foreground" /> : <Laptop className="h-4 w-4 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate">
                  {a.appareil ?? 'Appareil'}
                  {a.endpoint === ici && <span className="ml-1.5 text-xs text-emerald-700">(cet appareil)</span>}
                </span>
                <span className="hidden text-xs text-muted-foreground sm:inline">depuis le {new Date(a.createdAt).toLocaleDateString('fr-FR')}</span>
                <button
                  type="button"
                  onClick={() => retirer(a)}
                  className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-red-50 hover:text-red-600"
                  aria-label={`Retirer ${a.appareil ?? 'cet appareil'}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
