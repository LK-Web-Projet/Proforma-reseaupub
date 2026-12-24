'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Megaphone, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { CampagnesCamptrackEditeur, usePropositionCamptrack } from '@/components/proforma/CampagnesCamptrackEditeur';
import { refusLignesCampagne, type LigneCampagne, type LigneProformaPourCampagne } from '@/lib/campagnesCamptrack';
import { useDroits } from '@/components/DroitsProvider';
import {
  EXEMPLE_NOM_CAMPAGNE,
  libelleCampagne,
  NOM_CAMPAGNE_MAX,
  NOM_CAMPAGNE_MIN,
  normaliserNomCampagne,
  SERVICES_CAMPAGNE_MAX,
  servicesDeProforma,
  suggestionNomCampagne,
  type CampagneDeProforma,
  type ServiceCampagneOption,
} from '@/lib/campagneProforma';

export interface ProformaPourCampagne extends CampagneDeProforma {
  id: string;
  numero: string;
  objet?: string | null;
  client?: { nom?: string | null } | null;
}

export interface SaisieCampagne {
  nomCampagne: string;
  servicesCampagneIds: string[];
  /** À la validation : campagnes à créer dans CampTrack (une par service et par durée). */
  campagnesCamptrack?: LigneCampagne[];
}

/** Liste des services de campagne (Paramètres), chargée une fois par page. */
let cacheServices: Promise<ServiceCampagneOption[]> | null = null;
export function chargerServicesCampagne(recharger = false): Promise<ServiceCampagneOption[]> {
  if (!cacheServices || recharger) {
    cacheServices = fetch('/api/services-campagne')
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .catch(() => {
        cacheServices = null;
        return [];
      });
  }
  return cacheServices;
}

/**
 * Fenêtre du nom de campagne d'une proforma : obligatoire pour la valider (mode VALIDATION), ou pour
 * le donner / le corriger ensuite (mode CORRECTION). Un nom libre, proposé à partir de l'objet, et un
 * service (plusieurs possibles) pris dans la liste des Paramètres. `onConfirmer` enregistre ; une
 * erreur levée s'affiche et la fenêtre reste ouverte.
 */
export function CampagneProformaDialog({
  open,
  onOpenChange,
  proforma,
  mode,
  onConfirmer,
  lignesProforma,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proforma: ProformaPourCampagne | null;
  mode: 'VALIDATION' | 'CORRECTION';
  onConfirmer: (saisie: SaisieCampagne) => Promise<void>;
  /** Lignes de la proforma en cours de modification (sinon, celles enregistrées). */
  lignesProforma?: LigneProformaPourCampagne[];
}) {
  const { peut } = useDroits();
  const [services, setServices] = useState<ServiceCampagneOption[] | null>(null);
  const [nom, setNom] = useState('');
  const [choisis, setChoisis] = useState<string[]>(['']);
  const [envoi, setEnvoi] = useState(false);
  // Validation : campagnes à créer dans CampTrack, proposées d’après les produits (une par service et
  // par durée). Sans interrupteur, on revient au simple choix des services.
  const validation = mode === 'VALIDATION';
  const [creerCamptrack, setCreerCamptrack] = useState(true);
  const [lignesSaisies, setLignesSaisies] = useState<LigneCampagne[] | null>(null);
  const proposition = usePropositionCamptrack(proforma?.id ?? null, open && validation, lignesProforma);
  const donneesCamptrack = proposition && 'donnees' in proposition ? proposition : null;
  const lignesCamptrack = lignesSaisies ?? donneesCamptrack?.lignes ?? null;
  const avecCamptrack = validation && creerCamptrack;

  const suggestion = useMemo(
    () => suggestionNomCampagne(proforma?.objet, proforma?.client?.nom),
    [proforma?.objet, proforma?.client?.nom]
  );

  // Valeurs de départ à chaque ouverture : celles de la proforma, sinon la suggestion.
  const ouvertPour = useRef<string | null>(null);
  useEffect(() => {
    if (!open || !proforma) {
      ouvertPour.current = null;
      return;
    }
    if (ouvertPour.current === proforma.id) return;
    ouvertPour.current = proforma.id;
    setNom(proforma.nomCampagne || suggestion);
    const actuels = servicesDeProforma(proforma).map((s) => s.id);
    setChoisis(actuels.length > 0 ? actuels : ['']);
    setCreerCamptrack(true);
    setLignesSaisies(null);
    chargerServicesCampagne().then(setServices);
  }, [open, proforma, suggestion]);

  // Proposés : les services actifs, plus ceux déjà sur la proforma (même désactivés depuis).
  const proposes = useMemo(() => {
    const dejaLa = new Set(servicesDeProforma(proforma).map((s) => s.id));
    return (services ?? []).filter((s) => s.actif || dejaLa.has(s.id));
  }, [services, proforma]);
  const nomDuService = (id: string) => proposes.find((s) => s.id === id)?.nom ?? '';

  const nomPropre = normaliserNomCampagne(nom);
  const idsServicesCamptrack = Array.from(new Set((lignesCamptrack ?? []).map((l) => l.serviceId).filter(Boolean)));
  const idsChoisis = avecCamptrack ? idsServicesCamptrack : choisis.filter(Boolean);
  const nomServiceCamptrack = (id: string) => donneesCamptrack?.donnees.services.find((s) => s.id === id)?.nom ?? nomDuService(id);
  const apercu = libelleCampagne(nomPropre, idsChoisis.map(avecCamptrack ? nomServiceCamptrack : nomDuService));
  const nomValide = nomPropre.length >= NOM_CAMPAGNE_MIN && nomPropre.length <= NOM_CAMPAGNE_MAX;
  const refusCamptrack = avecCamptrack
    ? !lignesCamptrack
      ? 'Chargement des campagnes…'
      : lignesCamptrack.length === 0
        ? 'Ajoutez au moins une campagne, ou décochez « Créer les campagnes dans CampTrack ».'
        : refusLignesCampagne(lignesCamptrack)
    : null;
  const pret = nomValide && idsChoisis.length > 0 && !refusCamptrack && !envoi;

  const confirmer = async () => {
    if (!pret) return;
    setEnvoi(true);
    try {
      await onConfirmer({
        nomCampagne: nomPropre,
        servicesCampagneIds: Array.from(new Set(idsChoisis)),
        ...(avecCamptrack && lignesCamptrack ? { campagnesCamptrack: lignesCamptrack } : {}),
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Enregistrement impossible.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !envoi && onOpenChange(o)}>
      <DialogContent className={validation ? 'max-h-[92vh] overflow-y-auto sm:max-w-2xl' : 'sm:max-w-lg'}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-fuchsia-600" />
            {validation ? `Valider la proforma ${proforma?.numero ?? ''}` : `Nom de campagne · ${proforma?.numero ?? ''}`}
          </DialogTitle>
          <DialogDescription>
            {validation
              ? 'Pour valider, donnez le nom de la campagne et ses campagnes CampTrack (une par service et par durée). Le nom s’affiche ensuite sous le numéro de la proforma, dans les budgets et les bons de commande.'
              : 'Le nom et les services s’affichent sous le numéro de la proforma, dans les budgets et les bons de commande. Chaque changement est noté dans l’historique.'}
            {proforma?.objet ? ` Objet : « ${proforma.objet} ».` : ''}
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            // La fenêtre s'ouvre aussi depuis le formulaire d'un budget ou d'un bon de commande : sans
            // cela, l'envoi remonterait jusqu'à ce formulaire et l'enregistrerait.
            e.stopPropagation();
            confirmer();
          }}
        >
          <div className="space-y-1.5">
            <label htmlFor="nom-campagne" className="text-sm font-medium">
              Nom de la campagne *
            </label>
            <Input
              id="nom-campagne"
              autoFocus
              value={nom}
              maxLength={NOM_CAMPAGNE_MAX}
              onChange={(e) => setNom(e.target.value)}
              placeholder={`Ex. : ${EXEMPLE_NOM_CAMPAGNE}`}
            />
            <p className="text-xs text-muted-foreground">
              Modèle conseillé : <span className="font-medium">Campagne + sujet + client</span>, par ex. « {EXEMPLE_NOM_CAMPAGNE} ».
            </p>
            {suggestion && normaliserNomCampagne(nom) !== suggestion && (
              <p className="text-xs text-muted-foreground">
                Suggestion d’après l’objet : « {suggestion} »{' '}
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => setNom(suggestion)}>
                  utiliser
                </button>
              </p>
            )}
            {nom && !nomValide && <p className="text-xs text-destructive">Au moins {NOM_CAMPAGNE_MIN} caractères.</p>}
          </div>

          {validation && (
            <div className="space-y-3 rounded-lg border border-fuchsia-100 p-3">
              <label className="flex items-center justify-between gap-3">
                <span>
                  <span className="block text-sm font-medium">Créer les campagnes dans CampTrack</span>
                  <span className="block text-xs text-muted-foreground">
                    Décochez si la campagne existe déjà dans CampTrack : vous pourrez la joindre depuis la fiche.
                  </span>
                </span>
                <Switch checked={creerCamptrack} onCheckedChange={setCreerCamptrack} aria-label="Créer les campagnes dans CampTrack" />
              </label>
              {creerCamptrack &&
                (proposition && 'erreur' in proposition ? (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {proposition.erreur} Décochez pour valider sans créer les campagnes.
                  </p>
                ) : !donneesCamptrack || !lignesCamptrack ? (
                  <p className="text-xs text-muted-foreground">Chargement des campagnes…</p>
                ) : (
                  <CampagnesCamptrackEditeur
                    lignes={lignesCamptrack}
                    onChange={setLignesSaisies}
                    services={donneesCamptrack.donnees.services}
                    nomCampagne={nomPropre}
                  />
                ))}
            </div>
          )}

          {!avecCamptrack && (
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Service{choisis.length > 1 ? 's' : ''} *</label>
            {services === null ? (
              <p className="text-xs text-muted-foreground">Chargement des services…</p>
            ) : proposes.length === 0 ? (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Aucun service reçu de CampTrack (la liste vient de CampTrack).{' '}
                {peut('parametres.servicesCampagne') ? (
                  <Link href="/parametres/services-campagne" className="font-medium underline">
                    Vérifier dans Paramètres → Services de campagne
                  </Link>
                ) : (
                  'CampTrack ne répond peut-être pas : réessayez dans un instant, ou prévenez un administrateur.'
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {choisis.map((id, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <Select
                      value={id || undefined}
                      onValueChange={(v) => setChoisis((prev) => prev.map((x, i) => (i === index ? v : x)))}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder={index === 0 ? 'Choisir le service' : 'Choisir un autre service'} />
                      </SelectTrigger>
                      <SelectContent>
                        {proposes
                          .filter((s) => s.id === id || !choisis.includes(s.id))
                          .map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.nom}
                              {!s.actif ? ' (retiré de CampTrack)' : ''}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    {choisis.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        aria-label="Retirer ce service"
                        onClick={() => setChoisis((prev) => prev.filter((_, i) => i !== index))}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
                {choisis.length < Math.min(SERVICES_CAMPAGNE_MAX, proposes.length) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setChoisis((prev) => [...prev, ''])}>
                    <Plus className="mr-1 h-4 w-4" /> Ajouter un service
                  </Button>
                )}
              </div>
            )}
          </div>

          )}

          {apercu && (
            <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              Affiché : <span className="font-semibold text-fuchsia-700">{apercu}</span>
            </p>
          )}

          {avecCamptrack && refusCamptrack && lignesCamptrack && lignesCamptrack.length > 1 && (
            <p className="text-xs font-medium text-amber-800">{refusCamptrack}</p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={envoi}>
              Annuler
            </Button>
            <Button
              type="submit"
              loading={envoi}
              disabled={!pret}
              className={validation ? 'bg-green-600 hover:bg-green-700' : undefined}
            >
              {validation ? 'Valider la proforma' : 'Enregistrer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
