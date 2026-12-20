'use client';

import { Building2, CalendarClock, Contact, Plus, Star, StickyNote, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EcheancierEditeur } from '@/components/proforma/EcheancierEditeur';
import { echeancierParDefaut } from '@/lib/echeancier';
import { MAX_CONTACTS, TYPES_CLIENT, type ContactClient, type FicheClient, type TypeClient } from '@/lib/ficheClient';
import { cn } from '@/lib/utils';

const AUCUN = '__aucun__';

function Champ({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1', className)}>
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function Section({ icone: Icone, titre, aide, children }: { icone: typeof Building2; titre: string; aide?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Icone className="h-4 w-4 text-primary" /> {titre}
        </h3>
        {aide && <p className="text-xs text-muted-foreground">{aide}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Formulaire de la fiche client (création et modification) : seul le nom est obligatoire. Le serveur
 * refait tous les contrôles (lib/ficheClient.ts).
 */
export function FicheClientFormulaire({ value, onChange }: { value: FicheClient; onChange: (f: FicheClient) => void }) {
  const maj = (champ: Partial<FicheClient>) => onChange({ ...value, ...champ });
  const texte = (champ: keyof FicheClient) => ({
    value: (value[champ] as string | null) ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => maj({ [champ]: e.target.value } as Partial<FicheClient>),
  });

  const majContact = (i: number, champ: Partial<ContactClient>) =>
    maj({ contacts: value.contacts.map((c, j) => (j === i ? { ...c, ...champ } : champ.principal ? { ...c, principal: false } : c)) });
  const ajouterContact = () =>
    maj({ contacts: [...value.contacts, { nom: '', fonction: null, telephone: null, email: null, principal: value.contacts.length === 0 }] });
  const retirerContact = (i: number) => {
    const reste = value.contacts.filter((_, j) => j !== i);
    if (reste.length > 0 && !reste.some((c) => c.principal)) reste[0] = { ...reste[0], principal: true };
    maj({ contacts: reste });
  };

  return (
    <div className="space-y-6">
      <Section icone={Building2} titre="Identité" aide="Seul le nom est obligatoire : le reste se complète quand on le connaît.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Champ label="Nom / raison sociale *" className="md:col-span-2">
            <Input {...texte('nom')} required maxLength={150} />
          </Champ>
          <Champ label="Type de client">
            <Select value={value.type ?? AUCUN} onValueChange={(v) => maj({ type: v === AUCUN ? null : (v as TypeClient) })}>
              <SelectTrigger aria-label="Type de client">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUCUN}>Non précisé</SelectItem>
                {TYPES_CLIENT.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Champ>
          <Champ label="Secteur d'activité">
            <Input {...texte('secteur')} placeholder="Télécoms, banque, boissons…" maxLength={80} />
          </Champ>
          <Champ label="IFU">
            <Input {...texte('ifu')} placeholder="13 chiffres au Bénin" maxLength={30} />
          </Champ>
          <Champ label="RCCM">
            <Input {...texte('rccm')} placeholder="RB/COT/…" maxLength={60} />
          </Champ>
        </div>
      </Section>

      <Section icone={Contact} titre="Coordonnées">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Champ label="E-mail">
            <Input type="email" {...texte('email')} maxLength={120} />
          </Champ>
          <Champ label="Téléphone">
            <Input {...texte('telephone')} maxLength={40} />
          </Champ>
          <Champ label="Adresse">
            <Input {...texte('adresse')} maxLength={250} />
          </Champ>
          <Champ label="Ville">
            <Input {...texte('ville')} placeholder="Cotonou, Porto-Novo…" maxLength={80} />
          </Champ>
        </div>
      </Section>

      <Section icone={Contact} titre="Personnes à contacter" aide="L'étoile désigne le contact principal.">
        <div className="space-y-2">
          {value.contacts.length === 0 && <p className="text-xs italic text-muted-foreground">Aucun contact enregistré.</p>}
          {value.contacts.map((c, i) => (
            <div key={i} className="grid grid-cols-12 items-center gap-2 rounded-lg border bg-white p-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn('col-span-1 h-8 w-8', c.principal ? 'text-amber-500' : 'text-muted-foreground')}
                aria-label={c.principal ? `Contact ${i + 1} : contact principal` : `Faire du contact ${i + 1} le contact principal`}
                title={c.principal ? 'Contact principal' : 'Faire de ce contact le contact principal'}
                onClick={() => majContact(i, { principal: true })}
              >
                <Star className={cn('h-4 w-4', c.principal && 'fill-current')} />
              </Button>
              <Input aria-label={`Nom du contact ${i + 1}`} className="col-span-11 h-8 sm:col-span-3" placeholder="Nom *" value={c.nom} onChange={(e) => majContact(i, { nom: e.target.value })} />
              <Input aria-label={`Fonction du contact ${i + 1}`} className="col-span-6 h-8 sm:col-span-2" placeholder="Fonction" value={c.fonction ?? ''} onChange={(e) => majContact(i, { fonction: e.target.value })} />
              <Input aria-label={`Téléphone du contact ${i + 1}`} className="col-span-6 h-8 sm:col-span-2" placeholder="Téléphone" value={c.telephone ?? ''} onChange={(e) => majContact(i, { telephone: e.target.value })} />
              <Input aria-label={`E-mail du contact ${i + 1}`} type="email" className="col-span-10 h-8 sm:col-span-3" placeholder="E-mail" value={c.email ?? ''} onChange={(e) => majContact(i, { email: e.target.value })} />
              <Button type="button" variant="ghost" size="icon" className="col-span-2 h-8 w-8 justify-self-end text-red-500 sm:col-span-1" aria-label={`Retirer le contact ${i + 1}`} onClick={() => retirerContact(i)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={ajouterContact} disabled={value.contacts.length >= MAX_CONTACTS}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Ajouter un contact
          </Button>
        </div>
      </Section>

      <Section
        icone={CalendarClock}
        titre="Délai de paiement habituel"
        aide="Repris automatiquement dans l'échéancier d'une nouvelle proforma de ce client (modifiable sur la proforma)."
      >
        {value.echeancierHabituel ? (
          <div className="space-y-2">
            <EcheancierEditeur value={value.echeancierHabituel} onChange={(e) => maj({ echeancierHabituel: e })} />
            <Button type="button" variant="ghost" size="sm" className="h-7 text-xs text-red-600" onClick={() => maj({ echeancierHabituel: null })}>
              Retirer le délai habituel
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs italic text-muted-foreground">Aucun : les proformas partent du modèle standard (50 % à la commande, 50 % à la fin de la prestation).</p>
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => maj({ echeancierHabituel: echeancierParDefaut(50) })}>
              <Plus className="mr-1 h-3.5 w-3.5" /> Définir un délai habituel
            </Button>
          </div>
        )}
      </Section>

      <Section icone={StickyNote} titre="Remarques">
        <Textarea {...texte('remarques')} rows={3} maxLength={2000} placeholder="Habitudes du client, interlocuteurs, points d'attention…" />
      </Section>
    </div>
  );
}

/** Fiche reçue du serveur → valeurs du formulaire. */
export function ficheDepuisClient(c: Partial<Record<keyof FicheClient, unknown>> & { nom: string }): FicheClient {
  const t = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    nom: c.nom,
    email: t(c.email),
    telephone: t(c.telephone),
    adresse: t(c.adresse),
    type: (t(c.type) as TypeClient | null) ?? null,
    ifu: t(c.ifu),
    rccm: t(c.rccm),
    secteur: t(c.secteur),
    ville: t(c.ville),
    remarques: t(c.remarques),
    echeancierHabituel: Array.isArray(c.echeancierHabituel) && c.echeancierHabituel.length > 0 ? (c.echeancierHabituel as FicheClient['echeancierHabituel']) : null,
    contacts: Array.isArray(c.contacts)
      ? (c.contacts as ContactClient[]).map((x) => ({ nom: x.nom, fonction: x.fonction ?? null, telephone: x.telephone ?? null, email: x.email ?? null, principal: !!x.principal }))
      : [],
  };
}
