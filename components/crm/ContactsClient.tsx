'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AlertCircle, ArrowRightLeft, ChevronDown, History, LogOut, Mail, MoreHorizontal, Phone, RotateCcw, Star, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { LiensContact } from '@/components/crm/Activites';
import { ChoixClient, type ClientTrouve } from '@/components/crm/ChoixClient';
import { cn } from '@/lib/utils';

export interface ContactFiche {
  id: string;
  nom: string;
  fonction: string | null;
  telephone: string | null;
  email: string | null;
  principal: boolean;
  actif: boolean;
  quitteLe: string | null;
  motifDepart: string | null;
  precedent: { id: string; client: { id: string; nom: string } } | null;
  suivant: { id: string; client: { id: string; nom: string } } | null;
  _count?: { activites: number };
}

const jour = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

async function appel(url: string, method: 'POST' | 'DELETE', corps?: unknown) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Action impossible.');
  return data;
}

/**
 * Personnes à contacter de la fiche, et anciens contacts. Chaque contact : appeler, WhatsApp, e-mail ;
 * menu « A quitté ce client » (avec, au choix, son nouveau client), « Supprimer » (droit à part).
 * Un ancien contact peut revenir (« Réactiver »).
 */
export function ContactsClient({
  clientId,
  clientNom,
  contacts,
  anciens,
  peutModifier,
  peutSupprimer,
  onChange,
}: {
  clientId: string;
  clientNom: string;
  contacts: ContactFiche[];
  anciens: ContactFiche[];
  peutModifier: boolean;
  peutSupprimer: boolean;
  onChange: () => void;
}) {
  const [depart, setDepart] = useState<ContactFiche | null>(null);
  const [voirAnciens, setVoirAnciens] = useState(false);

  const supprimer = async (c: ContactFiche) => {
    const n = c._count?.activites ?? 0;
    if (!window.confirm(`Supprimer définitivement ${c.nom} ?${n ? `\n\nSes ${n} échange(s) resteront sur la fiche, sans son nom.` : ''}\n\nS'il a simplement quitté ${clientNom}, choisissez plutôt « A quitté ce client ».`)) return;
    try {
      await appel(`/api/contacts/${c.id}`, 'DELETE');
      toast.success(`${c.nom} supprimé.`);
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    }
  };
  const reactiver = async (c: ContactFiche) => {
    try {
      await appel(`/api/contacts/${c.id}/reactiver`, 'POST');
      toast.success(`${c.nom} est de nouveau un contact de ${clientNom}.`);
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    }
  };

  const menu = (c: ContactFiche) =>
    (peutModifier || peutSupprimer) && (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className="h-7 w-7 shrink-0 p-0" aria-label={`Actions pour ${c.nom}`}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {peutModifier && c.actif && (
            <DropdownMenuItem onClick={() => setDepart(c)}>
              <LogOut className="mr-2 h-4 w-4" /> A quitté ce client…
            </DropdownMenuItem>
          )}
          {peutModifier && !c.actif && (
            <DropdownMenuItem onClick={() => reactiver(c)}>
              <RotateCcw className="mr-2 h-4 w-4" /> De nouveau chez {clientNom}
            </DropdownMenuItem>
          )}
          {peutSupprimer && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => supprimer(c)} className="text-red-600">
                <Trash2 className="mr-2 h-4 w-4" /> Supprimer
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="h-4 w-4 text-primary" /> Personnes à contacter
          {contacts.length > 0 && <span className="text-xs font-normal text-muted-foreground">({contacts.length})</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {contacts.length === 0 ? (
          <p className="text-sm italic text-muted-foreground">Aucun contact enregistré. Ajoutez-en avec « Modifier ».</p>
        ) : (
          contacts.map((c) => (
            <div key={c.id} className="rounded-lg border p-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800">
                  {c.principal && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" aria-label="Contact principal" />}
                  {c.nom}
                  {c.fonction && <span className="font-normal text-muted-foreground">— {c.fonction}</span>}
                </p>
                {menu(c)}
              </div>
              <div className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
                {c.telephone && (
                  <a href={`tel:${c.telephone.replace(/\s/g, '')}`} className="flex items-center gap-1 hover:text-primary">
                    <Phone className="h-3 w-3" /> {c.telephone}
                  </a>
                )}
                {c.email && (
                  <a href={`mailto:${c.email}`} className="flex items-center gap-1 hover:text-primary">
                    <Mail className="h-3 w-3" /> {c.email}
                  </a>
                )}
                {c.telephone && <LiensContact telephone={c.telephone} compact />}
                {c.precedent && (
                  <span className="flex items-center gap-1 text-[11px]">
                    <History className="h-3 w-3" /> Avant chez{' '}
                    <Link href={`/client/${c.precedent.client.id}`} className="font-medium text-primary hover:underline">
                      {c.precedent.client.nom}
                    </Link>
                  </span>
                )}
              </div>
            </div>
          ))
        )}

        {anciens.length > 0 && (
          <div className="border-t pt-2">
            <button type="button" onClick={() => setVoirAnciens(!voirAnciens)} className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:text-sm hover:text-foreground" aria-expanded={voirAnciens}>
              Anciens contacts ({anciens.length})
              <ChevronDown className={cn('h-4 w-4 transition-transform', voirAnciens && 'rotate-180')} />
            </button>
            {voirAnciens && (
              <div className="mt-2 space-y-2">
                {anciens.map((c) => (
                  <div key={c.id} className="rounded-lg border border-dashed bg-slate-50/60 p-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-slate-600">
                        {c.nom}
                        {c.fonction && <span className="font-normal"> — {c.fonction}</span>}
                      </p>
                      {menu(c)}
                    </div>
                    <p className="text-muted-foreground">
                      Parti{c.quitteLe ? ` le ${jour(c.quitteLe)}` : ''}
                      {c.motifDepart && !c.suivant ? ` — ${c.motifDepart}` : ''}
                    </p>
                    {c.suivant && (
                      <p className="flex items-center gap-1 text-muted-foreground">
                        <ArrowRightLeft className="h-3 w-3" /> Désormais chez{' '}
                        <Link href={`/client/${c.suivant.client.id}`} className="font-medium text-primary hover:underline">
                          {c.suivant.client.nom}
                        </Link>
                      </p>
                    )}
                    {(c._count?.activites ?? 0) > 0 && <p className="text-muted-foreground">{c._count!.activites} échange(s) gardé(s) dans le fil.</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
      <DepartContactDialog
        contact={depart}
        clientId={clientId}
        clientNom={clientNom}
        onFermer={() => setDepart(null)}
        onFait={() => {
          setDepart(null);
          onChange();
        }}
      />
    </Card>
  );
}

/** « A quitté ce client » : date, motif, et s'il travaille désormais chez un autre client. */
function DepartContactDialog({
  contact,
  clientId,
  clientNom,
  onFermer,
  onFait,
}: {
  contact: ContactFiche | null;
  clientId: string;
  clientNom: string;
  onFermer: () => void;
  onFait: () => void;
}) {
  const [quitteLe, setQuitteLe] = useState(() => new Date().toISOString().slice(0, 10));
  const [motif, setMotif] = useState('');
  const [chezAutre, setChezAutre] = useState(false);
  const [cible, setCible] = useState<ClientTrouve | null>(null);
  const [fonction, setFonction] = useState('');
  const [garderTel, setGarderTel] = useState(true);
  const [garderEmail, setGarderEmail] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [pour, setPour] = useState<string | null>(null);

  if (contact && pour !== contact.id) {
    setPour(contact.id);
    setQuitteLe(new Date().toISOString().slice(0, 10));
    setMotif('');
    setChezAutre(false);
    setCible(null);
    setFonction(contact.fonction ?? '');
    setGarderTel(true);
    setGarderEmail(false);
    setErreur(null);
  }
  if (!contact) return null;

  const confirmer = async () => {
    if (chezAutre && !cible) return setErreur('Choisissez le client où il travaille désormais (ou décochez).');
    setEnvoi(true);
    setErreur(null);
    try {
      await appel(`/api/contacts/${contact.id}/depart`, 'POST', {
        quitteLe: new Date(`${quitteLe}T12:00:00`).toISOString(),
        motif: motif.trim() || null,
        versClientId: chezAutre ? cible?.id : null,
        nouvelleFonction: chezAutre ? fonction.trim() || null : null,
        garderTelephone: garderTel,
        garderEmail,
      });
      toast.success(chezAutre && cible ? `${contact.nom} est maintenant un contact de ${cible.nom}.` : `${contact.nom} est passé dans les anciens contacts.`);
      onFait();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !envoi && onFermer()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{contact.nom} a quitté {clientNom}</DialogTitle>
          <DialogDescription>Il reste dans les anciens contacts avec ses échanges ; il ne sera plus proposé pour les appels et rendez-vous.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="depart-date">Depuis le</Label>
              <Input id="depart-date" type="date" value={quitteLe} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setQuitteLe(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="depart-motif">Motif (facultatif)</Label>
              <Input id="depart-motif" value={motif} maxLength={300} onChange={(e) => setMotif(e.target.value)} placeholder="Démission, mutation, retraite…" />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="h-4 w-4" checked={chezAutre} onChange={(e) => setChezAutre(e.target.checked)} />
            Il travaille désormais chez un autre client ou prospect
          </label>
          {chezAutre && (
            <div className="space-y-3 rounded-lg border bg-slate-50/60 p-3">
              <div className="space-y-1.5">
                <Label htmlFor="depart-cible">Nouveau client</Label>
                <ChoixClient id="depart-cible" value={cible} onChange={setCible} tous exclure={clientId} placeholder="Nom de l'entreprise…" />
                <p className="text-[11px] text-muted-foreground">Pas encore dans la liste ? Créez d&apos;abord le prospect (Prospect rapide), puis revenez ici.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="depart-fonction">Sa fonction là-bas</Label>
                <Input id="depart-fonction" value={fonction} maxLength={120} onChange={(e) => setFonction(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                {contact.telephone && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={garderTel} onChange={(e) => setGarderTel(e.target.checked)} /> Garder son téléphone ({contact.telephone})
                  </label>
                )}
                {contact.email && (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={garderEmail} onChange={(e) => setGarderEmail(e.target.checked)} /> Garder son e-mail ({contact.email})
                  </label>
                )}
              </div>
            </div>
          )}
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
            Confirmer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
