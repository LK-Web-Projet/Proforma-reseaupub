'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, CalendarPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ficheClientVide, TYPES_CLIENT, type TypeClient } from '@/lib/ficheClient';
import { LIBELLES_ORIGINE, ORIGINES_CLIENT, type OrigineClient } from '@/lib/crmEtapes';
import { estNote, LIBELLES_TYPE_ACTIVITE, TYPES_ACTIVITE, type TypeActivite } from '@/lib/crmActivites';
import { AlerteDoublons } from '@/components/client/AlerteDoublons';
import { useDoublonsClient } from '@/components/client/useDoublonsClient';
import { versChampDate } from '@/components/crm/Activites';

const AUCUNE = '__aucune__';

const demain9h = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
};

/**
 * Nouveau prospect en 30 secondes : nom, téléphone, d'où il vient, ce qu'il cherche, la personne à
 * contacter, et la première action à prévoir (cochée par défaut : un prospect a toujours une suite).
 * Le reste de la fiche se complète plus tard. Le commercial attitré est celui qui le crée.
 * Depuis l'agenda : `nomInitial` reprend le nom tapé dans la recherche, et `sansAction` retire la
 * première action (le rendez-vous se prévoit juste après).
 */
export function ProspectRapideDialog({
  ouvert,
  onFermer,
  onCree,
  nomInitial = '',
  sansAction = false,
}: {
  ouvert: boolean;
  onFermer: () => void;
  onCree?: (id: string, nom: string) => void;
  nomInitial?: string;
  sansAction?: boolean;
}) {
  const router = useRouter();
  const [nom, setNom] = useState('');
  const [type, setType] = useState<TypeClient>('ENTREPRISE');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [origine, setOrigine] = useState<OrigineClient | null>(null);
  const [besoin, setBesoin] = useState('');
  const [contactNom, setContactNom] = useState('');
  const [contactFonction, setContactFonction] = useState('');
  const [contactTel, setContactTel] = useState('');
  const [avecAction, setAvecAction] = useState(true);
  const [actionType, setActionType] = useState<TypeActivite>('APPEL');
  const [actionDate, setActionDate] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!ouvert) return;
    setNom(nomInitial);
    setType('ENTREPRISE');
    setTelephone('');
    setEmail('');
    setOrigine(null);
    setBesoin('');
    setContactNom('');
    setContactFonction('');
    setContactTel('');
    setAvecAction(!sansAction);
    setActionType('APPEL');
    setActionDate(versChampDate(demain9h()));
    setErreur(null);
  }, [ouvert, nomInitial, sansAction]);

  const doublons = useDoublonsClient(ouvert, { nom, telephone: telephone || contactTel, email });
  const particulier = type === 'PARTICULIER';

  const creer = async (ouvrirFiche: boolean) => {
    setErreur(null);
    if (nom.trim().length < 2) return setErreur('Indiquez le nom.');
    if (avecAction && !actionDate) return setErreur('Indiquez la date de la première action.');
    setEnvoi(true);
    try {
      const fiche = {
        ...ficheClientVide(),
        nom: nom.trim(),
        type,
        telephone: telephone.trim() || null,
        email: email.trim() || null,
        origine,
        besoin: besoin.trim() || null,
        contacts:
          !particulier && contactNom.trim()
            ? [{ nom: contactNom.trim(), fonction: contactFonction.trim() || null, telephone: contactTel.trim() || null, email: null, principal: true }]
            : [],
      };
      const res = await fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fiche) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'La création a échoué.');
      const id: string = data.id;

      if (avecAction) {
        const r = await fetch(`/api/clients/${id}/activites`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: actionType, statut: 'PLANIFIEE', dateDebut: new Date(actionDate).toISOString(), objet: null }),
        });
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          toast.warning(`Prospect créé, mais la première action n'a pas été enregistrée : ${typeof d.error === 'string' ? d.error : 'erreur'}`);
        }
      }
      toast.success(`Prospect « ${fiche.nom} » créé.`);
      onCree?.(id, fiche.nom);
      onFermer();
      if (ouvrirFiche) router.push(`/client/${id}`);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && !envoi && onFermer()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nouveau prospect</DialogTitle>
          <DialogDescription>L&apos;essentiel tout de suite ; la fiche se complète plus tard.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type">
            {TYPES_CLIENT.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={type === t.value}
                onClick={() => setType(t.value)}
                className={cn('min-h-9 rounded-full border px-4 py-1.5 text-sm', type === t.value ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prospect-nom">{particulier ? 'Nom et prénom *' : "Nom de l'entreprise *"}</Label>
            <Input id="prospect-nom" value={nom} maxLength={200} onChange={(e) => setNom(e.target.value)} autoFocus />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prospect-tel">Téléphone</Label>
              <Input id="prospect-tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} placeholder="01 …" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prospect-email">E-mail</Label>
              <Input id="prospect-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>
          {!particulier && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="prospect-contact">Personne à contacter</Label>
                <Input id="prospect-contact" value={contactNom} onChange={(e) => setContactNom(e.target.value)} placeholder="Nom" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prospect-fonction">Fonction</Label>
                <Input id="prospect-fonction" value={contactFonction} onChange={(e) => setContactFonction(e.target.value)} placeholder="Chargé com…" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prospect-contact-tel">Son téléphone</Label>
                <Input id="prospect-contact-tel" value={contactTel} onChange={(e) => setContactTel(e.target.value)} />
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prospect-origine">D&apos;où vient-il ?</Label>
              <Select value={origine ?? AUCUNE} onValueChange={(v) => setOrigine(v === AUCUNE ? null : (v as OrigineClient))}>
                <SelectTrigger id="prospect-origine">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={AUCUNE}>Non précisé</SelectItem>
                  {ORIGINES_CLIENT.map((o) => (
                    <SelectItem key={o} value={o}>
                      {LIBELLES_ORIGINE[o]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prospect-besoin">Ce qu&apos;il cherche</Label>
              <Textarea id="prospect-besoin" rows={1} value={besoin} maxLength={2000} onChange={(e) => setBesoin(e.target.value)} placeholder="Affichage 4x3 à Cotonou en mars…" />
            </div>
          </div>
          {!sansAction && (
          <div className="space-y-2 rounded-lg border bg-slate-50/60 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="h-5 w-5" checked={avecAction} onChange={(e) => setAvecAction(e.target.checked)} />
              <CalendarPlus className="h-4 w-4 text-primary" /> Prévoir la première action
            </label>
            {avecAction && (
              <div className="grid gap-2 sm:grid-cols-2">
                <Select value={actionType} onValueChange={(v) => setActionType(v as TypeActivite)}>
                  <SelectTrigger aria-label="Type de la première action">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TYPES_ACTIVITE.filter((t) => !estNote(t)).map((t) => (
                      <SelectItem key={t} value={t}>
                        {LIBELLES_TYPE_ACTIVITE[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input type="datetime-local" aria-label="Date de la première action" value={actionDate} onChange={(e) => setActionDate(e.target.value)} />
              </div>
            )}
          </div>
          )}
          <AlerteDoublons doublons={doublons} conseil="Vérifiez avant de créer : ouvrez la fiche existante plutôt que d'en faire une deuxième." />
          {erreur && (
            <div className="flex items-center gap-2 rounded-md border border-red-100 bg-red-50 p-3 text-xs font-medium text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" /> {erreur}
            </div>
          )}
        </DialogBody>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onFermer} disabled={envoi}>
            Annuler
          </Button>
          {!sansAction && (
            <Button variant="secondary" onClick={() => creer(true)} disabled={envoi}>
              Créer et ouvrir la fiche
            </Button>
          )}
          <Button onClick={() => creer(false)} loading={envoi} disabled={envoi}>
            {sansAction ? 'Créer et continuer' : 'Créer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
