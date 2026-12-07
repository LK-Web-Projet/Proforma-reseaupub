'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, ChevronLeft, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDroits } from '@/components/DroitsProvider';
import { chargerServicesCampagne } from '@/components/proforma/CampagneProformaDialog';
import { cn } from '@/lib/utils';

interface Service {
  id: string;
  nom: string;
  description: string | null;
  ordre: number;
  actif: boolean;
  nbProformas: number;
}

async function appeler(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Opération impossible.');
  return data;
}

/**
 * Paramètres → Services de campagne : la liste fixe dans laquelle on choisit le ou les services d'une
 * campagne à la validation de sa proforma. Ajouter, renommer, ordonner, désactiver ; supprimer
 * seulement un service jamais utilisé.
 */
export default function ServicesCampagnePage() {
  const { peut } = useDroits();
  const peutGerer = peut('parametres.servicesCampagne');
  const [services, setServices] = useState<Service[] | null>(null);
  const [edition, setEdition] = useState<{ id: string | null; nom: string; description: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    try {
      setServices(await appeler('/api/services-campagne', 'GET'));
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

  const enregistrer = async () => {
    if (!edition) return;
    setEnvoi(true);
    try {
      const corps = { nom: edition.nom, description: edition.description };
      if (edition.id) await appeler(`/api/services-campagne/${edition.id}`, 'PUT', corps);
      else await appeler('/api/services-campagne', 'POST', corps);
      toast.success(edition.id ? 'Service modifié.' : 'Service ajouté.');
      setEdition(null);
      await charger();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur.');
    } finally {
      setEnvoi(false);
    }
  };

  const action = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn();
      toast.success(message);
      await charger();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erreur.');
    }
  };

  // Monter / descendre : les deux services voisins échangent leur place.
  const deplacer = (index: number, sens: -1 | 1) => {
    if (!services) return;
    const a = services[index];
    const b = services[index + sens];
    if (!a || !b) return;
    const corps = (s: Service, ordre: number) => ({ nom: s.nom, description: s.description, ordre: Math.max(0, ordre) });
    const ordreA = b.ordre === a.ordre ? a.ordre + sens : b.ordre;
    action(
      () =>
        Promise.all([
          appeler(`/api/services-campagne/${a.id}`, 'PUT', corps(a, ordreA)),
          appeler(`/api/services-campagne/${b.id}`, 'PUT', corps(b, a.ordre)),
        ]),
      'Ordre modifié.'
    );
  };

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
          campagne en combine). Ils s&apos;affichent ensuite « Nom de la campagne (Service) » sous le numéro de la proforma.
        </p>
      </div>

      {!peutGerer && (
        <p className="rounded-md border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
          Consultation seule : votre rôle n&apos;a pas le droit de gérer les services de campagne.
        </p>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 pb-3">
          <CardTitle className="text-base">
            {services ? `${services.filter((s) => s.actif).length} service(s) proposé(s)` : 'Chargement…'}
          </CardTitle>
          {peutGerer && (
            <Button size="sm" onClick={() => setEdition({ id: null, nom: '', description: '' })}>
              <Plus className="mr-1 h-4 w-4" /> Ajouter un service
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                {peutGerer && <TableHead className="w-20">Ordre</TableHead>}
                <TableHead>Service</TableHead>
                <TableHead className="w-28 text-right">Proformas</TableHead>
                <TableHead className="w-24 text-center">Proposé</TableHead>
                {peutGerer && <TableHead className="w-24" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {services?.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                    Aucun service : ajoutez le premier.
                  </TableCell>
                </TableRow>
              )}
              {services?.map((s, index) => (
                <TableRow key={s.id} className={cn(!s.actif && 'opacity-60')}>
                  {peutGerer && (
                    <TableCell>
                      <div className="flex gap-0.5">
                        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={index === 0} onClick={() => deplacer(index, -1)} aria-label="Monter">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          disabled={index === services.length - 1}
                          onClick={() => deplacer(index, 1)}
                          aria-label="Descendre"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                  <TableCell>
                    <span className="font-medium">{s.nom}</span>
                    {!s.actif && (
                      <Badge variant="outline" className="ml-2 text-[10px]">
                        désactivé
                      </Badge>
                    )}
                    {s.description && <span className="block text-xs text-muted-foreground">{s.description}</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s.nbProformas}</TableCell>
                  <TableCell className="text-center">
                    <Switch
                      checked={s.actif}
                      disabled={!peutGerer}
                      onCheckedChange={(actif) =>
                        action(
                          () => appeler(`/api/services-campagne/${s.id}`, 'PATCH', { actif }),
                          actif ? 'Service de nouveau proposé.' : 'Service désactivé : il n’est plus proposé.'
                        )
                      }
                      aria-label={s.actif ? 'Désactiver' : 'Activer'}
                    />
                  </TableCell>
                  {peutGerer && (
                    <TableCell>
                      <div className="flex justify-end gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setEdition({ id: s.id, nom: s.nom, description: s.description ?? '' })}
                          aria-label="Modifier"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-red-600"
                          disabled={s.nbProformas > 0}
                          title={s.nbProformas > 0 ? 'Déjà utilisé : désactivez-le plutôt' : 'Supprimer'}
                          onClick={() => {
                            if (window.confirm(`Supprimer le service « ${s.nom} » ?`)) {
                              action(() => appeler(`/api/services-campagne/${s.id}`, 'DELETE'), 'Service supprimé.');
                            }
                          }}
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={edition !== null} onOpenChange={(o) => !o && !envoi && setEdition(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{edition?.id ? 'Modifier le service' : 'Ajouter un service'}</DialogTitle>
            <DialogDescription>
              {edition?.id
                ? 'Le nouveau nom s’affiche aussi sur les proformas qui utilisent déjà ce service.'
                : 'Le service sera proposé à la validation des proformas.'}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              enregistrer();
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="nom-service" className="text-sm font-medium">
                Nom *
              </label>
              <Input
                id="nom-service"
                autoFocus
                maxLength={80}
                value={edition?.nom ?? ''}
                onChange={(e) => setEdition((p) => (p ? { ...p, nom: e.target.value } : p))}
                placeholder="Ex. : Affichage (panneaux)"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="description-service" className="text-sm font-medium">
                Description (facultatif)
              </label>
              <Input
                id="description-service"
                maxLength={300}
                value={edition?.description ?? ''}
                onChange={(e) => setEdition((p) => (p ? { ...p, description: e.target.value } : p))}
                placeholder="Ce que couvre ce service"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEdition(null)} disabled={envoi}>
                Annuler
              </Button>
              <Button type="submit" loading={envoi} disabled={envoi || (edition?.nom.trim().length ?? 0) < 2}>
                Enregistrer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
