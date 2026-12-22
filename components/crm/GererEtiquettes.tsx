'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { COULEURS_ETIQUETTE, styleEtiquette, type CouleurEtiquette } from '@/lib/crmEtiquettes';
import { PastilleEtiquette, viderCacheEtiquettes } from '@/components/crm/FicheExtras';

type EtiquetteListee = { id: string; nom: string; couleur: string; nbClients: number };

function Couleurs({ valeur, onChange }: { valeur: string; onChange: (c: CouleurEtiquette) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Couleur">
      {COULEURS_ETIQUETTE.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={valeur === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={cn('h-5 w-5 rounded-full border', styleEtiquette(c), valeur === c && 'ring-2 ring-primary ring-offset-1')}
        />
      ))}
    </div>
  );
}

/** Gestion des étiquettes (droit « Gérer les étiquettes ») : créer, renommer, changer la couleur, supprimer. */
export function GererEtiquettes({ ouvert, onFermer, onChange }: { ouvert: boolean; onFermer: () => void; onChange: () => void }) {
  const [liste, setListe] = useState<EtiquetteListee[]>([]);
  const [nom, setNom] = useState('');
  const [couleur, setCouleur] = useState<CouleurEtiquette>('sky');
  const [edition, setEdition] = useState<{ id: string; nom: string; couleur: string } | null>(null);

  const charger = async () => {
    const r = await fetch('/api/crm/etiquettes');
    setListe(r.ok ? await r.json() : []);
  };
  useEffect(() => {
    if (ouvert) void charger();
  }, [ouvert]);

  const appeler = async (url: string, method: string, corps?: unknown) => {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(typeof d.error === 'string' ? d.error : 'Opération impossible.');
      return false;
    }
    viderCacheEtiquettes();
    await charger();
    onChange();
    return true;
  };

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Étiquettes des clients</DialogTitle>
          <DialogDescription>Pour regrouper les clients (secteur, événement, campagne…) et les filtrer dans la liste et le pipeline.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex gap-2">
              <Input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Nouvelle étiquette" maxLength={40} className="h-9" />
              <Button
                size="sm"
                className="h-9"
                disabled={nom.trim().length < 2}
                onClick={async () => {
                  if (await appeler('/api/crm/etiquettes', 'POST', { nom, couleur })) setNom('');
                }}
              >
                Créer
              </Button>
            </div>
            <Couleurs valeur={couleur} onChange={setCouleur} />
          </div>
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {liste.length === 0 && <p className="text-sm italic text-muted-foreground">Aucune étiquette.</p>}
            {liste.map((e) =>
              edition?.id === e.id ? (
                <div key={e.id} className="space-y-2 rounded-md border p-2">
                  <div className="flex gap-2">
                    <Input value={edition.nom} onChange={(x) => setEdition({ ...edition, nom: x.target.value })} className="h-8 text-sm" maxLength={40} />
                    <Button
                      size="sm"
                      className="h-8"
                      onClick={async () => {
                        if (await appeler(`/api/crm/etiquettes/${e.id}`, 'PATCH', { nom: edition.nom, couleur: edition.couleur })) setEdition(null);
                      }}
                      aria-label="Enregistrer"
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                  </div>
                  <Couleurs valeur={edition.couleur} onChange={(c) => setEdition({ ...edition, couleur: c })} />
                </div>
              ) : (
                <div key={e.id} className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-muted/50">
                  <span className="flex items-center gap-2">
                    <PastilleEtiquette e={e} />
                    <span className="text-xs text-muted-foreground">{e.nbClients} client(s)</span>
                  </span>
                  <span className="flex gap-1">
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setEdition({ id: e.id, nom: e.nom, couleur: e.couleur })} aria-label={`Modifier ${e.nom}`}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 text-red-600 hover:text-red-700"
                      aria-label={`Supprimer ${e.nom}`}
                      onClick={async () => {
                        if (window.confirm(`Supprimer l'étiquette « ${e.nom} » ? Elle sera retirée de ${e.nbClients} client(s) ; les clients restent.`)) {
                          await appeler(`/api/crm/etiquettes/${e.id}`, 'DELETE');
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </span>
                </div>
              )
            )}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
