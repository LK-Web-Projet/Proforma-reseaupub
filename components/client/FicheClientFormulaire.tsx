'use client';

import { useEffect, useState } from 'react';
import { Building2, CalendarClock, Contact, Landmark, Plus, Star, StickyNote, Target, Trash2, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EcheancierEditeur } from '@/components/proforma/EcheancierEditeur';
import { echeancierParDefaut } from '@/lib/echeancier';
import { MAX_CONTACTS, TYPES_CLIENT, type ContactClient, type FicheClient, type TypeClient } from '@/lib/ficheClient';
import { LIBELLES_ORIGINE, ORIGINES_CLIENT, type OrigineClient } from '@/lib/crmEtapes';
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

type Commercial = { id: string; nom: string; prenom: string; actif: boolean };

/**
 * Formulaire de la fiche client (création et modification) : seul le nom est obligatoire. Le serveur
 * refait tous les contrôles (lib/ficheClient.ts).
 * `creation` : sans commercial choisi, c'est celui qui crée la fiche. `peutChoisirCommercial` : droit de
 * changer le commercial attitré (sinon le choix est affiché en lecture seule).
 */
export function FicheClientFormulaire({
  value,
  onChange,
  creation = false,
  peutChoisirCommercial = true,
}: {
  value: FicheClient;
  onChange: (f: FicheClient) => void;
  creation?: boolean;
  peutChoisirCommercial?: boolean;
}) {
  const [commerciaux, setCommerciaux] = useState<Commercial[]>([]);
  useEffect(() => {
    fetch('/api/gestionnaires')
      .then((r) => (r.ok ? r.json() : []))
      .then((liste: Commercial[]) => setCommerciaux(Array.isArray(liste) ? liste : []))
      .catch(() => setCommerciaux([]));
  }, []);
  // Les commerciaux inactifs ne sont plus proposés, sauf celui déjà attitré.
  const proposes = commerciaux.filter((g) => g.actif || g.id === value.responsableId);
  const [potentielSaisi, setPotentielSaisi] = useState(value.potentiel === null ? '' : String(value.potentiel));
  useEffect(() => {
    setPotentielSaisi((s) => (Number(s.replace(/\s/g, '').replace(',', '.')) === value.potentiel ? s : value.potentiel === null ? '' : String(value.potentiel)));
  }, [value.potentiel]);

  const maj = (champ: Partial<FicheClient>) => onChange({ ...value, ...champ });
  // Particulier : le nom est celui de la personne ; sinon celui de l'entreprise, avec ses contacts.
  const particulier = value.type === 'PARTICULIER';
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
      <Section icone={Building2} titre="Identité" aide="Le type et le nom sont obligatoires : le reste se complète quand on le connaît.">
        <div className="mb-3 space-y-1.5">
          <p className="text-xs font-medium text-slate-700">C&apos;est {creation ? '*' : ''}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Type de client">
            {TYPES_CLIENT.map((t) => {
              const Icone = t.value === 'PARTICULIER' ? UserRound : t.value === 'INSTITUTION' ? Landmark : Building2;
              const choisi = value.type === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={choisi}
                  onClick={() => maj({ type: t.value as TypeClient })}
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                    choisi ? 'border-primary bg-primary/5 font-semibold text-primary ring-1 ring-primary/30' : 'hover:bg-muted'
                  )}
                >
                  <Icone className="h-4 w-4 shrink-0" />
                  <span>
                    {t.value === 'ENTREPRISE' ? 'une entreprise' : t.value === 'INSTITUTION' ? 'une institution / ONG' : 'un particulier'}
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      {t.value === 'ENTREPRISE' ? 'Société, commerce, PME' : t.value === 'INSTITUTION' ? 'Ministère, mairie, projet, association' : 'Une personne, en son nom'}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {!value.type && !creation && <p className="text-[11px] text-amber-700">Type non précisé : choisissez-le pour que la fiche et les rapports soient justes.</p>}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Champ label={particulier ? 'Nom et prénom *' : value.type === 'INSTITUTION' ? "Nom de l'institution *" : "Nom de l'entreprise / raison sociale *"} className="md:col-span-2">
            <Input {...texte('nom')} required maxLength={150} />
          </Champ>
          <Champ label={particulier ? 'Profession / activité' : "Secteur d'activité"}>
            <Input {...texte('secteur')} placeholder={particulier ? 'Commerçant, médecin, artiste…' : 'Télécoms, banque, boissons…'} maxLength={80} />
          </Champ>
          <Champ label={particulier ? 'IFU (facultatif)' : 'IFU'}>
            <Input {...texte('ifu')} placeholder="13 chiffres au Bénin" maxLength={30} />
          </Champ>
          {!particulier && (
            <Champ label="RCCM">
              <Input {...texte('rccm')} placeholder="RB/COT/…" maxLength={60} />
            </Champ>
          )}
        </div>
      </Section>

      <Section
        icone={Contact}
        titre="Coordonnées principales"
        aide={
          particulier
            ? 'Celles de la personne.'
            : "Celles de l'entreprise (standard, e-mail général). Les personnes à joindre s'ajoutent juste en dessous."
        }
      >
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

      <Section
        icone={Contact}
        titre="Personnes à contacter"
        aide={
          particulier
            ? 'Facultatif pour un particulier (ses coordonnées sont au-dessus) : un proche, un assistant… L’étoile désigne le contact principal.'
            : `Autant de personnes que nécessaire (${MAX_CONTACTS} au plus) : directeur, chargé de communication, comptable… L'étoile désigne le contact principal. Retirer une personne qui a déjà eu des échanges la garde en « ancien contact » ; pour un départ vers une autre entreprise, utilisez le menu du contact sur la fiche.`
        }
      >
        <div className="space-y-2">
          {value.contacts.length === 0 && <p className="text-xs italic text-muted-foreground">Aucun contact enregistré.</p>}
          {value.contacts.map((c, i) => (
            <div key={c.id ?? `nouveau-${i}`} className="grid grid-cols-12 items-center gap-2 rounded-lg border bg-white p-2">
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

      <Section icone={Target} titre="Suivi commercial" aide="Qui suit ce client, d'où il vient et ce qu'on peut en espérer.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Champ label="Commercial attitré">
            <Select
              value={value.responsableId ?? AUCUN}
              onValueChange={(v) => maj({ responsableId: v === AUCUN ? null : v })}
              disabled={!peutChoisirCommercial}
            >
              <SelectTrigger aria-label="Commercial attitré">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUCUN}>{creation ? 'Moi (si je suis dans la liste des commerciaux)' : 'Aucun'}</SelectItem>
                {proposes.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.nom} {g.prenom}
                    {!g.actif && ' (inactif)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!peutChoisirCommercial && <p className="text-[11px] text-muted-foreground">Le changer demande le droit « Changer le commercial attitré ».</p>}
          </Champ>
          <Champ label="Origine">
            <Select value={value.origine ?? AUCUN} onValueChange={(v) => maj({ origine: v === AUCUN ? null : (v as OrigineClient) })}>
              <SelectTrigger aria-label="Origine">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUCUN}>Non précisée</SelectItem>
                {ORIGINES_CLIENT.map((o) => (
                  <SelectItem key={o} value={o}>
                    {LIBELLES_ORIGINE[o]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Champ>
          <Champ label="Potentiel estimé (FCFA par an)">
            <Input
              inputMode="numeric"
              value={potentielSaisi}
              placeholder="Facultatif"
              onChange={(e) => {
                setPotentielSaisi(e.target.value);
                const brut = e.target.value.replace(/\s/g, '').replace(',', '.');
                const n = Number(brut);
                maj({ potentiel: brut === '' || !Number.isFinite(n) ? null : n });
              }}
            />
          </Champ>
          <Champ label="Besoin exprimé">
            <Input {...texte('besoin')} placeholder="Affichage grand format à Cotonou, campagne radio…" maxLength={500} />
          </Champ>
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
      ? (c.contacts as ContactClient[]).map((x) => ({ id: x.id ?? null, nom: x.nom, fonction: x.fonction ?? null, telephone: x.telephone ?? null, email: x.email ?? null, principal: !!x.principal }))
      : [],
    responsableId: t(c.responsableId),
    origine: (t(c.origine) as OrigineClient | null) ?? null,
    // Montant reçu en texte (décimal de la base) ou en nombre.
    potentiel: c.potentiel === null || c.potentiel === undefined || c.potentiel === '' ? null : Number(c.potentiel),
    besoin: t(c.besoin),
  };
}
