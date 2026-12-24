'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ChevronLeft, Megaphone, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDroits } from '@/components/DroitsProvider';
import { chargerServicesCampagne } from '@/components/proforma/CampagneProformaDialog';
import { cn } from '@/lib/utils';

interface Service {
  id: string;
  nom: string;
  description: string | null;
  actif: boolean;
  synchroniseLe: string;
  nbProformas: number;
  /** Prestataires proposés à la validation : un par unité (vrai) ou nombre à part (faux). */
  prestatairesParUnite: boolean;
  /** Produits actifs reliés à ce service (page Produits). */
  produits?: { id: string; nom: string }[];
}

/**
 * Paramètres → Services de campagne : la liste vient de CampTrack (seule source). Proforma en garde une
 * copie, mise à jour toute seule toutes les 10 minutes au plus, ou tout de suite avec le bouton. Un
 * service retiré de CampTrack n'est plus proposé, mais reste affiché sur les proformas qui l'ont.
 */
export default function ServicesCampagnePage() {
  const { peut } = useDroits();
  const peutMettreAJour = peut('parametres.servicesCampagne');
  const [services, setServices] = useState<Service[] | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [reglageEnCours, setReglageEnCours] = useState<string | null>(null);

  // Réglage « 1 prestataire par unité » / « nombre à part » : enregistré tout de suite.
  const changerPrestataires = async (s: Service, parUnite: boolean) => {
    setReglageEnCours(s.id);
    try {
      const res = await fetch('/api/services-campagne', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: s.id, prestatairesParUnite: parUnite }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Enregistrement impossible.');
      setServices((prev) => prev?.map((x) => (x.id === s.id ? { ...x, prestatairesParUnite: parUnite } : x)) ?? prev);
      toast.success(`${s.nom} : ${parUnite ? '1 prestataire par unité' : 'nombre de prestataires à part'}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Enregistrement impossible.');
    } finally {
      setReglageEnCours(null);
    }
  };

  const charger = useCallback(async () => {
    try {
      const res = await fetch('/api/services-campagne');
      if (!res.ok) throw new Error();
      setServices(await res.json());
    } catch {
      toast.error('Impossible de charger les services.');
      setServices([]);
    }
    // La fenêtre de validation des proformas relira la liste à jour.
    chargerServicesCampagne(true);
  }, []);

  useEffect(() => {
    charger();
  }, [charger]);

  const mettreAJour = async () => {
    setEnvoi(true);
    try {
      const res = await fetch('/api/services-campagne', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Mise à jour impossible.');
      const changements = [
        data.ajoutes ? `${data.ajoutes} ajouté(s)` : '',
        data.modifies ? `${data.modifies} modifié(s)` : '',
        data.retires ? `${data.retires} retiré(s)` : '',
      ].filter(Boolean);
      toast.success(`Liste à jour : ${data.total} service(s) dans CampTrack${changements.length ? ` — ${changements.join(', ')}` : ', aucun changement'}.`);
      await charger();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Mise à jour impossible.');
    } finally {
      setEnvoi(false);
    }
  };

  const derniere = services?.reduce<string | null>((max, s) => (!max || s.synchroniseLe > max ? s.synchroniseLe : max), null);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/parametres" className="mb-2 inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="mr-1 h-4 w-4" /> Paramètres
        </Link>
        <h1 className="flex items-center gap-3 text-2xl font-bold">
          <Megaphone className="h-7 w-7 text-fuchsia-600" />
          Services de campagne
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          À la validation d&apos;une proforma, on donne le nom de la campagne et on choisit un service dans cette liste (plusieurs si la
          campagne en combine). <strong>La liste vient de CampTrack</strong> : pour ajouter, renommer ou retirer un service, faites-le dans
          CampTrack ; Proforma le reprend tout seul (au plus tard 10 minutes après) ou tout de suite avec le bouton.
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 pb-3">
          <div>
            <CardTitle className="text-base">
              {services ? `${services.filter((s) => s.actif).length} service(s) proposé(s)` : 'Chargement…'}
            </CardTitle>
            {derniere && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Dernière mise à jour depuis CampTrack : {new Date(derniere).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
              </p>
            )}
          </div>
          {peutMettreAJour && (
            <Button size="sm" variant="outline" onClick={mettreAJour} disabled={envoi}>
              <RefreshCw className={cn('mr-1 h-4 w-4', envoi && 'animate-spin')} /> Mettre à jour depuis CampTrack
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Service</TableHead>
                <TableHead title="Produits reliés à ce service sur la page Produits">Produits reliés</TableHead>
                <TableHead
                  className="w-56"
                  title="Nombre de prestataires proposé à la validation d’une proforma (toujours modifiable) : égal à la quantité, ou à saisir à part (flyers : 1 000 flyers, 2 personnes)."
                >
                  Prestataires
                </TableHead>
                <TableHead className="w-28 text-right">Proformas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {services?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                    Aucun service reçu de CampTrack pour le moment. Vérifiez que CampTrack répond
                    {peutMettreAJour ? ', puis cliquez sur « Mettre à jour depuis CampTrack ».' : ', ou demandez à un administrateur.'}
                  </TableCell>
                </TableRow>
              )}
              {services?.map((s) => (
                <TableRow key={s.id} className={cn(!s.actif && 'opacity-60')}>
                  <TableCell>
                    <span className="font-medium">{s.nom}</span>
                    {!s.actif && (
                      <Badge variant="outline" className="ml-2 text-[10px]" title="N'existe plus dans CampTrack : n'est plus proposé.">
                        retiré de CampTrack
                      </Badge>
                    )}
                    {s.description && <span className="block text-xs text-muted-foreground">{s.description}</span>}
                  </TableCell>
                  <TableCell className="text-sm">
                    {s.produits && s.produits.length > 0 ? (
                      s.produits.map((p) => p.nom).join(", ")
                    ) : (
                      <span className="text-muted-foreground">Aucun</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <label className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={s.prestatairesParUnite}
                        disabled={!peutMettreAJour || reglageEnCours === s.id}
                        onCheckedChange={(v) => changerPrestataires(s, v)}
                        aria-label={`Prestataires pour ${s.nom}`}
                      />
                      <span className={cn(!s.prestatairesParUnite && 'text-amber-700')}>
                        {s.prestatairesParUnite ? '1 par unité' : 'Nombre à part'}
                      </span>
                    </label>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s.nbProformas}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
