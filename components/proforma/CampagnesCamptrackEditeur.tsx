'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, CalendarCheck, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  CAMPAGNES_MAX,
  issueLigne,
  LIBELLES_TYPE_CAMPAGNE,
  LIBELLES_UNITE_DUREE,
  nomsCampagnes,
  proposerCampagnes,
  refusLigneCampagne,
  TYPES_CAMPAGNE,
  UNITES_DUREE_CAMPAGNE,
  type FichePourCampagne,
  type LigneCampagne,
  type LigneProformaPourCampagne,
  type UniteDureeCampagne,
} from '@/lib/campagnesCamptrack';

/** Service proposé dans la liste des campagnes. */
export interface ServiceCamptrack {
  id: string;
  nom: string;
  actif: boolean;
  prestatairesParUnite: boolean;
}

/** Ce que renvoie GET /api/factures/:id/camptrack. */
export interface DonneesCamptrack {
  statut: string;
  nomCampagne: string | null;
  envoiPossible: boolean;
  lignes: (LigneProformaPourCampagne & { designation: string })[];
  serviceDuProduit: Record<string, string | null>;
  services: ServiceCamptrack[];
  servicesProforma: string[];
  fiches: (FichePourCampagne & {
    id: string;
    serviceNom: string;
    nomCampagne: string;
    etat: string;
    resultat: string | null;
    campagneId: string | null;
    campagneNumero: string | null;
    erreur: string | null;
    tentatives: number;
    dernierEssaiLe: string | null;
  })[];
  campagnes?: { ok: true; liste: CampagneVueCamptrack[] } | { ok: false; erreur: string };
}

/** Campagne telle que CampTrack la liste pour une proforma. */
export interface CampagneVueCamptrack {
  id: string;
  nom: string;
  numero: string | null;
  statut: string;
  dateDebut: string | null;
  dateFin: string | null;
  cle?: string | null;
  service?: { id: string; nom: string } | null;
  duree?: { valeur: number; unite: string } | null;
  a_planifier?: boolean;
}

export async function chargerDonneesCamptrack(invoiceId: string, avecCampagnes = false): Promise<DonneesCamptrack> {
  const res = await fetch(`/api/factures/${invoiceId}/camptrack${avecCampagnes ? '?avec_campagnes=1' : ''}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Chargement impossible.');
  return data as DonneesCamptrack;
}

/**
 * Campagnes proposées pour une proforma (une par service et par durée), chargées à l'ouverture.
 * `lignesProforma` : lignes en cours de modification à l'écran (sinon, celles enregistrées).
 */
export function usePropositionCamptrack(invoiceId: string | null, actif: boolean, lignesProforma?: LigneProformaPourCampagne[]) {
  const [etat, setEtat] = useState<{ pour: string; donnees: DonneesCamptrack; lignes: LigneCampagne[] } | { pour: string; erreur: string } | null>(null);
  useEffect(() => {
    if (!actif || !invoiceId) return;
    let annule = false;
    chargerDonneesCamptrack(invoiceId)
      .then((donnees) => {
        if (annule) return;
        const lignes = proposerCampagnes({
          lignes: lignesProforma ?? donnees.lignes,
          serviceDuProduit: donnees.serviceDuProduit,
          services: donnees.services,
          servicesProforma: donnees.servicesProforma,
          fiches: donnees.fiches,
        });
        setEtat({ pour: invoiceId, donnees, lignes });
      })
      .catch((e) => !annule && setEtat({ pour: invoiceId, erreur: e instanceof Error ? e.message : 'Chargement impossible.' }));
    return () => {
      annule = true;
    };
    // Les lignes à l'écran ne sont lues qu'à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId, actif]);
  return etat && etat.pour === invoiceId && actif ? etat : null;
}

const ligneVide = (serviceId = ''): LigneCampagne => ({
  serviceId,
  duree: null,
  quantite: null,
  nbPrestataires: null,
  typeCampagne: null,
  dateDebut: '',
  dateFin: '',
});

const entier = (v: string): number | null => {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

const jourFr = (jour: string) => (jour ? new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * Liste des campagnes à créer dans CampTrack : une par service et par durée. Pour chacune : service,
 * durée, quantité, prestataires, type (obligatoire), dates facultatives. Le nom est composé tout seul.
 */
export function CampagnesCamptrackEditeur({
  lignes,
  onChange,
  services,
  nomCampagne,
}: {
  lignes: LigneCampagne[];
  onChange: (lignes: LigneCampagne[]) => void;
  services: ServiceCamptrack[];
  nomCampagne: string;
}) {
  const parId = new Map(services.map((s) => [s.id, s]));
  const noms = nomsCampagnes(nomCampagne || 'Campagne', lignes, (id) => parId.get(id)?.nom ?? 'service à choisir');
  const maj = (index: number, change: Partial<LigneCampagne>) => onChange(lignes.map((l, i) => (i === index ? { ...l, ...change } : l)));

  const changerType = (index: number, type: LigneCampagne['typeCampagne']) =>
    // Le premier type choisi remplit aussi les campagnes qui n'en ont pas encore.
    onChange(lignes.map((l, i) => (i === index || (!l.typeCampagne && lignes.every((x) => !x.typeCampagne)) ? { ...l, typeCampagne: type } : l)));

  const changerQuantite = (index: number, quantite: number | null) => {
    const l = lignes[index];
    const parUnite = parId.get(l.serviceId)?.prestatairesParUnite !== false;
    // « 1 prestataire par unité » : les prestataires suivent la quantité tant qu'on ne les a pas changés.
    const suit = parUnite && (l.nbPrestataires === null || l.nbPrestataires === l.quantite);
    maj(index, { quantite, ...(suit ? { nbPrestataires: quantite } : {}) });
  };

  const changerService = (index: number, serviceId: string) => {
    const l = lignes[index];
    const parUnite = parId.get(serviceId)?.prestatairesParUnite !== false;
    maj(index, { serviceId, nbPrestataires: parUnite ? l.quantite : l.nbPrestataires === l.quantite ? null : l.nbPrestataires });
  };

  const changerDuree = (index: number, valeur: number | null, unite: UniteDureeCampagne | null) =>
    maj(index, { duree: valeur && unite ? { valeur, unite } : null });

  return (
    <div className="space-y-3">
      {lignes.map((l, index) => {
        const service = parId.get(l.serviceId);
        const refus = refusLigneCampagne(l);
        const issue = issueLigne(l);
        const proposes = services.filter((s) => (s.actif || s.id === l.serviceId));
        return (
          <div key={index} className={cn('rounded-lg border p-3', refus ? 'border-amber-200 bg-amber-50/40' : 'bg-muted/20')}>
            <div className="mb-2 flex items-start justify-between gap-2">
              <p className="min-w-0 text-sm font-semibold text-fuchsia-700">{noms[index]}</p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                aria-label="Retirer cette campagne"
                onClick={() => onChange(lignes.filter((_, i) => i !== index))}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Service *</label>
                <Select value={l.serviceId || undefined} onValueChange={(v) => changerService(index, v)}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Choisir le service" />
                  </SelectTrigger>
                  <SelectContent>
                    {proposes.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.nom}
                        {!s.actif ? ' (retiré de CampTrack)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Durée</label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={1000}
                    inputMode="numeric"
                    className="h-9 w-20"
                    placeholder="—"
                    value={l.duree?.valeur ?? ''}
                    onChange={(e) => changerDuree(index, entier(e.target.value), l.duree?.unite ?? 'MOIS')}
                    aria-label="Durée"
                  />
                  <Select
                    value={l.duree?.unite ?? 'AUCUNE'}
                    onValueChange={(v) => (v === 'AUCUNE' ? changerDuree(index, null, null) : changerDuree(index, l.duree?.valeur ?? 1, v as UniteDureeCampagne))}
                  >
                    <SelectTrigger className="h-9 flex-1" aria-label="Unité de durée">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AUCUNE">Sans durée</SelectItem>
                      {UNITES_DUREE_CAMPAGNE.map((u) => (
                        <SelectItem key={u} value={u}>
                          {LIBELLES_UNITE_DUREE[u]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Quantité</label>
                <Input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  className="h-9"
                  placeholder="À définir"
                  value={l.quantite ?? ''}
                  onChange={(e) => changerQuantite(index, entier(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" title={service?.prestatairesParUnite === false ? 'Ce service a un nombre de prestataires à part (Paramètres → Services de campagne).' : '1 prestataire par unité, modifiable.'}>
                  Prestataires *
                </label>
                <Input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  className="h-9"
                  placeholder={service?.prestatairesParUnite === false ? 'À saisir' : 'Nombre'}
                  value={l.nbPrestataires ?? ''}
                  onChange={(e) => maj(index, { nbPrestataires: entier(e.target.value) })}
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Type *</label>
                <div className="flex gap-2">
                  {TYPES_CAMPAGNE.map((t) => (
                    <Button
                      key={t}
                      type="button"
                      size="sm"
                      variant={l.typeCampagne === t ? 'default' : 'outline'}
                      className="flex-1"
                      aria-pressed={l.typeCampagne === t}
                      onClick={() => changerType(index, t)}
                    >
                      {LIBELLES_TYPE_CAMPAGNE[t]}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">Début (facultatif)</label>
                <Input type="date" className="h-9" value={l.dateDebut} onChange={(e) => maj(index, { dateDebut: e.target.value, ...(e.target.value ? {} : { dateFin: '' }) })} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Fin {l.duree && l.duree.unite !== 'JOUR' ? '(calculée si vide)' : '(facultative)'}
                </label>
                <Input
                  type="date"
                  className="h-9"
                  value={l.dateFin}
                  min={l.dateDebut || undefined}
                  disabled={!l.dateDebut}
                  onChange={(e) => maj(index, { dateFin: e.target.value })}
                />
              </div>
            </div>

            <p className={cn('mt-2 flex items-center gap-1.5 text-xs', issue.datee ? 'text-emerald-700' : 'text-slate-600')}>
              {issue.datee ? <CalendarCheck className="h-3.5 w-3.5" /> : <CalendarClock className="h-3.5 w-3.5" />}
              {issue.datee
                ? `Créée dans CampTrack du ${jourFr(issue.debut)} au ${jourFr(issue.fin)}.`
                : `Ira dans « À planifier » de CampTrack (${issue.raison}).`}
            </p>
            {refus && <p className="mt-1 text-xs font-medium text-amber-800">À compléter : {refus}</p>}
          </div>
        );
      })}

      {lignes.length === 0 && (
        <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          Aucune campagne. Reliez les produits à un service (page Produits) ou ajoutez une campagne.
        </p>
      )}
      {lignes.length < CAMPAGNES_MAX && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...lignes, ligneVide()])}>
          <Plus className="mr-1 h-4 w-4" /> Ajouter une campagne
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Le lieu et le gestionnaire se choisissent ensuite dans CampTrack. Une durée en jours est un nombre de jours de déploiement (pas forcément à la suite) :
        la période se donne dans CampTrack.
      </p>
    </div>
  );
}
