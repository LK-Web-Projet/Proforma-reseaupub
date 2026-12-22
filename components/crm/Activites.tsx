'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  AlertCircle,
  Ban,
  CalendarClock,
  CalendarPlus,
  Check,
  Clock,
  FileText,
  Mail,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Phone,
  PhoneCall,
  Repeat,
  StickyNote,
  UserRound,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  aUnLieu,
  DUREES_PROPOSEES,
  estNote,
  LIBELLES_RESULTAT,
  LIBELLES_TYPE_ACTIVITE,
  numeroWhatsApp,
  RESULTATS_ACTIVITE,
  TYPES_ACTIVITE,
  type MomentActivite,
  type ResultatActivite,
  type StatutActivite,
  type TypeActivite,
} from '@/lib/crmActivites';
import type { EtapeClient } from '@/lib/crmEtapes';

/** Activité telle que la renvoient les routes (dates en texte). */
export interface Activite {
  id: string;
  clientId: string;
  type: TypeActivite;
  statut: StatutActivite;
  objet: string;
  dateDebut: string;
  dureeMinutes: number | null;
  lieu: string | null;
  resultat: ResultatActivite | null;
  compteRendu: string | null;
  faiteLe: string | null;
  automatique: boolean;
  createdAt: string;
  assigneId: string | null;
  createdById: string | null;
  client: { id: string; nom: string; statut: EtapeClient; telephone: string | null };
  assigne: { id: string; nom: string } | null;
  createdBy: { id: string; nom: string } | null;
  contact: { id: string; nom: string; fonction: string | null; telephone: string | null; email: string | null } | null;
  invoice: { id: string; numero: string; statut: string; totalTTC: string | number } | null;
  moment?: MomentActivite;
}

export interface MembreEquipe {
  id: string;
  nom: string;
  email: string;
  moi: boolean;
  commercial: { id: string; nom: string; prenom: string } | null;
}

export interface ContactChoix {
  id?: string | null;
  nom: string;
  fonction?: string | null;
  telephone?: string | null;
  principal?: boolean;
}

export interface ProformaChoix {
  id: string;
  numero: string;
  objet: string;
  statut: string;
}

/** Réponse des routes de création et de modification. */
export interface EnregistrementActivite {
  activite: Activite;
  suite: Activite | null;
  proposerDiscussion: boolean;
}

export const ICONES_ACTIVITE: Record<TypeActivite, LucideIcon> = {
  APPEL: PhoneCall,
  RENDEZ_VOUS: Users,
  EMAIL: Mail,
  WHATSAPP: MessageCircle,
  VISITE: MapPin,
  NOTE: StickyNote,
  RELANCE: Repeat,
};

export const COULEURS_ACTIVITE: Record<TypeActivite, string> = {
  APPEL: 'bg-sky-100 text-sky-700',
  RENDEZ_VOUS: 'bg-violet-100 text-violet-700',
  EMAIL: 'bg-slate-100 text-slate-700',
  WHATSAPP: 'bg-emerald-100 text-emerald-700',
  VISITE: 'bg-orange-100 text-orange-700',
  NOTE: 'bg-amber-100 text-amber-800',
  RELANCE: 'bg-indigo-100 text-indigo-700',
};

export function IconeActivite({ type, className }: { type: TypeActivite; className?: string }) {
  const Icone = ICONES_ACTIVITE[type] ?? StickyNote;
  return (
    <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', COULEURS_ACTIVITE[type], className)}>
      <Icone className="h-3.5 w-3.5" />
    </span>
  );
}

// ─── Équipe (à qui confier une activité) ────────────────────────────────────────────────────

let equipeEnCache: Promise<MembreEquipe[]> | null = null;

/** Comptes qui ont la page Clients (lus une fois par page). */
export function useEquipe(): MembreEquipe[] {
  const [equipe, setEquipe] = useState<MembreEquipe[]>([]);
  useEffect(() => {
    equipeEnCache ??= fetch('/api/crm/equipe')
      .then((r) => (r.ok ? r.json() : []))
      .then((l) => (Array.isArray(l) ? l : []))
      .catch(() => {
        equipeEnCache = null;
        return [];
      });
    let actif = true;
    equipeEnCache.then((l) => actif && setEquipe(l));
    return () => {
      actif = false;
    };
  }, []);
  return equipe;
}

// ─── Dates ─────────────────────────────────────────────────────────────────────────────────

const deux = (n: number) => String(n).padStart(2, '0');
/** Valeur d'un champ « date et heure » (heure de l'appareil). */
export const versChampDate = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}T${deux(d.getHours())}:${deux(d.getMinutes())}`;
/** Prochaine heure pleine (au moins 30 minutes devant), ou demain 9 h si la journée est finie. */
export function heureProposee(maintenant = new Date()): Date {
  const d = new Date(maintenant.getTime() + 30 * 60_000);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  if (d.getHours() >= 18 || d.getHours() < 8) {
    if (d.getHours() >= 18) d.setDate(d.getDate() + 1);
    d.setHours(9);
  }
  return d;
}
const demain9h = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d;
};
const dansJours = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(9, 0, 0, 0);
  return d;
};

export function dateActivite(iso: string): string {
  const d = new Date(iso);
  const auj = new Date();
  const demain = new Date();
  demain.setDate(auj.getDate() + 1);
  const hier = new Date();
  hier.setDate(auj.getDate() - 1);
  const heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === auj.toDateString()) return `Aujourd'hui à ${heure}`;
  if (d.toDateString() === demain.toDateString()) return `Demain à ${heure}`;
  if (d.toDateString() === hier.toDateString()) return `Hier à ${heure}`;
  return `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === auj.getFullYear() ? undefined : 'numeric' })} à ${heure}`;
}

async function envoyer(url: string, method: 'POST' | 'PATCH', corps: unknown): Promise<EnregistrementActivite> {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : "L'enregistrement a échoué.");
  return data as EnregistrementActivite;
}

/** Propose de passer un prospect « En discussion » après un vrai échange (bouton dans le message). */
export function proposerDiscussion(clientId: string, onFait?: () => void) {
  toast('Premier vrai échange avec ce prospect', {
    description: 'Le passer à l’étape « En discussion » ?',
    duration: 12_000,
    action: {
      label: 'Passer en discussion',
      onClick: async () => {
        const res = await fetch(`/api/clients/${clientId}/etape`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ etape: 'DISCUSSION', motif: 'Après un échange noté dans les activités' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) toast.error(typeof data.error === 'string' ? data.error : 'Le changement a échoué.');
        else {
          toast.success('Prospect passé « En discussion ».');
          onFait?.();
        }
      },
    },
  });
}

// ─── Fenêtre : noter, prévoir, terminer, décaler ────────────────────────────────────────────

export type ModeActivite =
  | { mode: 'creer'; type: TypeActivite; statut: 'PLANIFIEE' | 'FAITE'; invoiceId?: string; objet?: string; /** Date proposée (agenda). */ dateDebut?: string }
  | { mode: 'terminer'; activite: Activite }
  | { mode: 'decaler'; activite: Activite };

const AUCUN = '__aucun__';

function Puces<T extends string>({ valeurs, libelles, valeur, onChange, label }: { valeurs: readonly T[]; libelles: Record<T, string>; valeur: T | null; onChange: (v: T | null) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
      {valeurs.map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valeur === v}
          onClick={() => onChange(valeur === v ? null : v)}
          className={cn('rounded-full border px-3 py-1 text-xs transition-colors', valeur === v ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}
        >
          {libelles[v]}
        </button>
      ))}
    </div>
  );
}

/**
 * Une seule fenêtre pour tout : noter ce qui vient d'être fait (appel, note…), prévoir une activité
 * (pour soi ou un collègue), marquer « fait » une activité prévue (résultat, compte rendu, et la
 * prochaine action dans la foulée), ou la décaler / la confier à quelqu'un d'autre.
 */
export function ActiviteDialog({
  ouvert,
  onFermer,
  clientId,
  clientNom,
  mode,
  contacts = [],
  proformas = [],
  onEnregistre,
}: {
  ouvert: boolean;
  onFermer: () => void;
  clientId: string;
  clientNom?: string;
  mode: ModeActivite | null;
  contacts?: ContactChoix[];
  proformas?: ProformaChoix[];
  onEnregistre: (r: EnregistrementActivite) => void;
}) {
  const equipe = useEquipe();
  const moi = equipe.find((m) => m.moi)?.id ?? null;

  const [type, setType] = useState<TypeActivite>('APPEL');
  const [faite, setFaite] = useState(false);
  const [objet, setObjet] = useState('');
  const [date, setDate] = useState('');
  const [duree, setDuree] = useState<number | null>(null);
  const [lieu, setLieu] = useState('');
  const [contactId, setContactId] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [assigneId, setAssigneId] = useState<string | null>(null);
  const [resultat, setResultat] = useState<ResultatActivite | null>(null);
  const [compteRendu, setCompteRendu] = useState('');
  const [avecSuite, setAvecSuite] = useState(false);
  const [suiteType, setSuiteType] = useState<TypeActivite>('APPEL');
  const [suiteDate, setSuiteDate] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  // Remise à zéro à chaque ouverture.
  useEffect(() => {
    if (!ouvert || !mode) return;
    setErreur(null);
    setResultat(null);
    setCompteRendu('');
    setAvecSuite(false);
    setSuiteType('APPEL');
    setSuiteDate(versChampDate(demain9h()));
    if (mode.mode === 'creer') {
      setType(mode.type);
      setFaite(mode.statut === 'FAITE' || estNote(mode.type));
      setObjet(mode.objet ?? '');
      setDate(versChampDate(mode.dateDebut ? new Date(mode.dateDebut) : mode.statut === 'FAITE' ? new Date() : heureProposee()));
      setDuree(aUnLieu(mode.type) ? 60 : null);
      setLieu('');
      setContactId(contacts.find((c) => c.principal)?.id ?? null);
      setInvoiceId(mode.invoiceId ?? null);
      setAssigneId(null);
    } else {
      const a = mode.activite;
      setType(a.type);
      setFaite(mode.mode === 'terminer');
      setObjet(a.objet);
      setDate(versChampDate(new Date(a.dateDebut)));
      setDuree(a.dureeMinutes);
      setLieu(a.lieu ?? '');
      setContactId(a.contact?.id ?? null);
      setInvoiceId(a.invoice?.id ?? null);
      setAssigneId(a.assigneId);
      setCompteRendu(a.compteRendu ?? '');
      // Un devis sans réponse : la suite logique est une nouvelle relance.
      if (mode.mode === 'terminer' && a.type === 'RELANCE') setSuiteType('RELANCE');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, mode]);

  const note = estNote(type);
  const creer = mode?.mode === 'creer';
  const terminer = mode?.mode === 'terminer';
  const decaler = mode?.mode === 'decaler';
  const titre = useMemo(() => {
    if (!mode) return '';
    if (terminer) return `Terminé : ${mode.activite.objet}`;
    if (decaler) return `Décaler ou confier : ${mode.activite.objet}`;
    if (note) return 'Écrire une note';
    return faite ? `Noter : ${LIBELLES_TYPE_ACTIVITE[type].toLowerCase()} fait` : `Prévoir : ${LIBELLES_TYPE_ACTIVITE[type].toLowerCase()}`;
  }, [mode, terminer, decaler, note, faite, type]);

  if (!mode) return null;

  const suite = avecSuite && suiteDate ? { type: suiteType, dateDebut: new Date(suiteDate).toISOString(), objet: null } : null;

  const enregistrer = async () => {
    setErreur(null);
    if (note && !compteRendu.trim()) return setErreur('Écrivez la note.');
    if (!note && !date) return setErreur('Indiquez la date.');
    if (avecSuite && !suiteDate) return setErreur('Indiquez la date de la prochaine action.');
    setEnvoi(true);
    try {
      let r: EnregistrementActivite;
      if (creer) {
        r = await envoyer(`/api/clients/${clientId}/activites`, 'POST', {
          type,
          statut: faite || note ? 'FAITE' : 'PLANIFIEE',
          objet: objet.trim() || null,
          dateDebut: note ? undefined : new Date(date).toISOString(),
          dureeMinutes: aUnLieu(type) ? duree : null,
          lieu: aUnLieu(type) ? lieu.trim() || null : null,
          contactId,
          invoiceId,
          assigneId: faite ? null : assigneId,
          resultat: faite && !note ? resultat : null,
          compteRendu: compteRendu.trim() || null,
          suite: faite ? suite : null,
        });
      } else if (terminer) {
        r = await envoyer(`/api/activites/${mode.activite.id}`, 'PATCH', {
          statut: 'FAITE',
          resultat,
          compteRendu: compteRendu.trim() || null,
          suite,
        });
      } else {
        r = await envoyer(`/api/activites/${mode.activite.id}`, 'PATCH', {
          objet: objet.trim() || null,
          dateDebut: new Date(date).toISOString(),
          ...(aUnLieu(type) ? { dureeMinutes: duree, lieu: lieu.trim() || null } : {}),
          contactId,
          assigneId,
        });
      }
      toast.success(
        terminer ? 'Activité marquée faite.' : decaler ? 'Activité mise à jour.' : faite || note ? 'Activité notée.' : 'Activité prévue.',
        r.suite ? { description: `Prochaine action : ${LIBELLES_TYPE_ACTIVITE[r.suite.type].toLowerCase()} ${dateActivite(r.suite.dateDebut).toLowerCase()}` } : undefined
      );
      onEnregistre(r);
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
          <DialogTitle>{titre}</DialogTitle>
          {clientNom && <DialogDescription>{clientNom}</DialogDescription>}
        </DialogHeader>
        <DialogBody className="space-y-4">
          {creer && (
            <>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type d'activité">
                {TYPES_ACTIVITE.map((t) => {
                  const Icone = ICONES_ACTIVITE[t];
                  return (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={type === t}
                      onClick={() => {
                        setType(t);
                        if (aUnLieu(t) && duree === null) setDuree(60);
                      }}
                      className={cn(
                        'flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors',
                        type === t ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted'
                      )}
                    >
                      <Icone className="h-3.5 w-3.5" /> {LIBELLES_TYPE_ACTIVITE[t]}
                    </button>
                  );
                })}
              </div>
              {!note && (
                <div className="inline-flex rounded-md border p-0.5 text-xs" role="radiogroup" aria-label="Fait ou à prévoir">
                  {[
                    { v: false, l: 'À prévoir' },
                    { v: true, l: 'Déjà fait' },
                  ].map((o) => (
                    <button
                      key={String(o.v)}
                      type="button"
                      role="radio"
                      aria-checked={faite === o.v}
                      onClick={() => {
                        setFaite(o.v);
                        setDate(versChampDate(o.v ? new Date() : heureProposee()));
                      }}
                      className={cn('rounded px-3 py-1 font-medium', faite === o.v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
                    >
                      {o.l}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {(creer || decaler) && !note && (
            <div className="space-y-1.5">
              <Label htmlFor="objet-activite">Objet</Label>
              <Input id="objet-activite" value={objet} maxLength={200} onChange={(e) => setObjet(e.target.value)} placeholder={LIBELLES_TYPE_ACTIVITE[type]} />
            </div>
          )}

          {(creer || decaler) && !note && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="date-activite">{faite ? 'Quand' : 'Prévu le'}</Label>
                <Input id="date-activite" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
                {!faite && (
                  <div className="flex flex-wrap gap-1">
                    {[
                      { l: 'Demain 9 h', d: demain9h() },
                      { l: 'Dans 3 jours', d: dansJours(3) },
                      { l: 'Dans 1 semaine', d: dansJours(7) },
                    ].map((r) => (
                      <button key={r.l} type="button" className="rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted pointer-coarse:min-h-10 pointer-coarse:rounded-md pointer-coarse:px-3 pointer-coarse:text-sm" onClick={() => setDate(versChampDate(r.d))}>
                        {r.l}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {aUnLieu(type) && (
                <div className="space-y-1.5">
                  <Label htmlFor="duree-activite">Durée</Label>
                  <Select value={duree ? String(duree) : AUCUN} onValueChange={(v) => setDuree(v === AUCUN ? null : Number(v))}>
                    <SelectTrigger id="duree-activite">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={AUCUN}>Non précisée</SelectItem>
                      {DUREES_PROPOSEES.map((d) => (
                        <SelectItem key={d} value={String(d)}>
                          {d < 60 ? `${d} min` : `${Math.floor(d / 60)} h${d % 60 ? ` ${d % 60}` : ''}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {aUnLieu(type) && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="lieu-activite">Lieu</Label>
                  <Input id="lieu-activite" value={lieu} maxLength={200} onChange={(e) => setLieu(e.target.value)} placeholder="Dans leurs locaux, à l'agence…" />
                </div>
              )}
            </div>
          )}

          {(creer || decaler) && (contacts.some((c) => c.id) || (creer && proformas.length > 0) || (!faite && equipe.length > 0)) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {contacts.some((c) => c.id) && !note && (
                <div className="space-y-1.5">
                  <Label htmlFor="contact-activite">Avec</Label>
                  <Select value={contactId ?? AUCUN} onValueChange={(v) => setContactId(v === AUCUN ? null : v)}>
                    <SelectTrigger id="contact-activite">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={AUCUN}>Personne en particulier</SelectItem>
                      {contacts
                        .filter((c) => c.id)
                        .map((c) => (
                          <SelectItem key={c.id!} value={c.id!}>
                            {c.nom}
                            {c.fonction ? ` — ${c.fonction}` : ''}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {creer && proformas.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="proforma-activite">Au sujet de la proforma</Label>
                  <Select value={invoiceId ?? AUCUN} onValueChange={(v) => setInvoiceId(v === AUCUN ? null : v)}>
                    <SelectTrigger id="proforma-activite">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={AUCUN}>Aucune</SelectItem>
                      {proformas.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.numero} — {p.objet}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {!faite && equipe.length > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="assigne-activite">Qui s&apos;en charge</Label>
                  <Select value={assigneId ?? moi ?? AUCUN} onValueChange={(v) => setAssigneId(v === AUCUN ? null : v)}>
                    <SelectTrigger id="assigne-activite">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {!moi && <SelectItem value={AUCUN}>Moi</SelectItem>}
                      {equipe.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.moi ? `Moi (${m.nom})` : m.nom}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {assigneId && assigneId !== moi && <p className="text-[11px] text-muted-foreground">La personne sera prévenue.</p>}
                </div>
              )}
            </div>
          )}

          {(faite || note) && !decaler && (
            <>
              {!note && (
                <div className="space-y-1.5">
                  <Label>Résultat</Label>
                  <Puces valeurs={RESULTATS_ACTIVITE} libelles={LIBELLES_RESULTAT} valeur={resultat} onChange={setResultat} label="Résultat" />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="cr-activite">{note ? 'Note *' : 'Compte rendu'}</Label>
                <Textarea
                  id="cr-activite"
                  rows={note ? 5 : 3}
                  maxLength={4000}
                  value={compteRendu}
                  onChange={(e) => setCompteRendu(e.target.value)}
                  placeholder={note ? 'Ce qu’il faut retenir…' : 'Ce qui a été dit, ce qui a été promis…'}
                />
              </div>
              {!note && (
                <div className="space-y-2 rounded-lg border bg-slate-50/60 p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={avecSuite} onChange={(e) => setAvecSuite(e.target.checked)} />
                    <CalendarPlus className="h-4 w-4 text-primary" /> Prévoir la prochaine action
                  </label>
                  {avecSuite && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Select value={suiteType} onValueChange={(v) => setSuiteType(v as TypeActivite)}>
                        <SelectTrigger aria-label="Type de la prochaine action">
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
                      <Input type="datetime-local" aria-label="Date de la prochaine action" value={suiteDate} onChange={(e) => setSuiteDate(e.target.value)} />
                    </div>
                  )}
                </div>
              )}
            </>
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
          <Button onClick={enregistrer} loading={envoi} disabled={envoi}>
            {terminer ? 'Marquer fait' : 'Enregistrer'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Carte d'une activité prévue ────────────────────────────────────────────────────────────

/** Liens rapides : appeler, WhatsApp, e-mail (contact de l'activité, sinon le client). */
export function LiensContact({ telephone, email, compact }: { telephone?: string | null; email?: string | null; compact?: boolean }) {
  const wa = numeroWhatsApp(telephone);
  if (!telephone && !email) return null;
  // Au doigt (tablette, téléphone) : vrais boutons, faciles à toucher sur le terrain.
  const cls =
    'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:min-h-10 pointer-coarse:min-w-10 pointer-coarse:justify-center pointer-coarse:gap-1.5 pointer-coarse:rounded-md pointer-coarse:px-3 pointer-coarse:text-sm pointer-coarse:text-foreground';
  const ico = 'h-3 w-3 pointer-coarse:h-4 pointer-coarse:w-4';
  return (
    <span className="inline-flex flex-wrap gap-1">
      {telephone && (
        <a href={`tel:${telephone.replace(/\s/g, '')}`} className={cls} title={`Appeler le ${telephone}`}>
          <Phone className={ico} /> {compact ? '' : telephone}
        </a>
      )}
      {wa && (
        <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className={cls} title="Écrire sur WhatsApp">
          <MessageCircle className={cn(ico, 'text-emerald-600')} /> {compact ? '' : 'WhatsApp'}
        </a>
      )}
      {email && !compact && (
        <a href={`mailto:${email}`} className={cls} title={`Écrire à ${email}`}>
          <Mail className={ico} />
        </a>
      )}
    </span>
  );
}

const STYLE_MOMENT: Record<MomentActivite, string> = {
  EN_RETARD: 'text-red-600 font-semibold',
  AUJOURDHUI: 'text-primary font-semibold',
  A_VENIR: 'text-muted-foreground',
};

/**
 * Activité prévue : type, objet, date (rouge si en retard), personne, contact avec liens d'appel. Boutons :
 * « Fait » (fenêtre de compte rendu), décaler / confier, annuler.
 */
export function CarteActivite({
  activite: a,
  avecClient,
  onTerminer,
  onDecaler,
  onChange,
}: {
  activite: Activite;
  avecClient?: boolean;
  onTerminer: (a: Activite) => void;
  onDecaler: (a: Activite) => void;
  onChange: () => void;
}) {
  const [annulation, setAnnulation] = useState(false);
  const moment = a.moment ?? null;
  const annuler = async () => {
    if (!window.confirm(`Annuler « ${a.objet} » ?`)) return;
    setAnnulation(true);
    try {
      await envoyer(`/api/activites/${a.id}`, 'PATCH', { statut: 'ANNULEE' });
      toast.success('Activité annulée.');
      onChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur réseau.');
    } finally {
      setAnnulation(false);
    }
  };
  return (
    <div className={cn('flex items-start gap-3 rounded-lg border bg-white p-3', moment === 'EN_RETARD' && 'border-red-200 bg-red-50/40')}>
      <IconeActivite type={a.type} />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium text-slate-800">
          {avecClient && (
            <Link href={`/client/${a.client.id}`} className="font-semibold hover:text-primary hover:underline">
              {a.client.nom}
            </Link>
          )}
          <span className={cn(avecClient && 'font-normal text-slate-700')}>{a.objet}</span>
          {a.automatique && (
            <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1 text-[10px] font-medium text-indigo-700" title="Créée automatiquement">
              <Zap className="h-2.5 w-2.5" /> auto
            </span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          <span className={cn('inline-flex items-center gap-1', moment ? STYLE_MOMENT[moment] : 'text-muted-foreground')}>
            <Clock className="h-3 w-3" /> {moment === 'EN_RETARD' ? 'En retard — ' : ''}
            {dateActivite(a.dateDebut)}
            {a.dureeMinutes ? ` (${a.dureeMinutes} min)` : ''}
          </span>
          {a.assigne && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <UserRound className="h-3 w-3" /> {a.assigne.nom}
            </span>
          )}
          {a.lieu && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <MapPin className="h-3 w-3" /> {a.lieu}
            </span>
          )}
          {a.invoice && (
            <Link href={`/facture/${a.invoice.id}`} className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary">
              <FileText className="h-3 w-3" /> {a.invoice.numero}
            </Link>
          )}
        </p>
        {(a.contact || a.client.telephone) && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-slate-600">
            {a.contact && (
              <span>
                avec <span className="font-medium">{a.contact.nom}</span>
                {a.contact.fonction ? ` (${a.contact.fonction})` : ''}
              </span>
            )}
            <LiensContact telephone={a.contact?.telephone ?? a.client.telephone} email={a.contact?.email} compact={!a.contact} />
          </div>
        )}
        {a.compteRendu && <p className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{a.compteRendu}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onTerminer(a)}>
          <Check className="mr-1 h-3.5 w-3.5" /> Fait
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label="Autres actions" disabled={annulation}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onDecaler(a)}>
              <CalendarClock className="mr-2 h-4 w-4" /> Décaler ou confier
            </DropdownMenuItem>
            <DropdownMenuItem onClick={annuler} className="text-red-600">
              <Ban className="mr-2 h-4 w-4" /> Annuler
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
