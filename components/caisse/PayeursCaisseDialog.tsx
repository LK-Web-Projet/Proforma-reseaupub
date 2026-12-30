'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface Compte {
  id: string;
  nom: string;
  email: string;
  role: { nom: string } | null;
}

/**
 * « Qui peut payer sur cette caisse » (docs/plan-decaissements-budget.md) : ces personnes voient et
 * paient les décaissements envoyés à la caisse. Le comptable, lui, peut toujours payer.
 */
export function PayeursCaisseDialog({ caisse, onClose }: { caisse: { id: number; name: string } | null; onClose: () => void }) {
  const [comptes, setComptes] = useState<Compte[]>([]);
  const [choisis, setChoisis] = useState<string[]>([]);
  const [recherche, setRecherche] = useState('');
  const [chargement, setChargement] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  // Fermeture appelée depuis le chargement sans relancer celui-ci à chaque affichage.
  const fermer = useRef(onClose);
  fermer.current = onClose;

  useEffect(() => {
    if (!caisse) return;
    setRecherche('');
    setChargement(true);
    fetch(`/api/cash-registers/${caisse.id}/payeurs`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Chargement impossible.');
        setComptes(data.comptes ?? []);
        setChoisis(data.payeurIds ?? []);
      })
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : 'Erreur.');
        fermer.current();
      })
      .finally(() => setChargement(false));
  }, [caisse]);

  const affiches = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const liste = q ? comptes.filter((c) => `${c.nom} ${c.email} ${c.role?.nom ?? ''}`.toLowerCase().includes(q)) : comptes;
    // Les personnes autorisées d'abord.
    return [...liste].sort((a, b) => Number(choisis.includes(b.id)) - Number(choisis.includes(a.id)));
  }, [comptes, choisis, recherche]);

  const enregistrer = async () => {
    if (!caisse) return;
    setEnvoi(true);
    try {
      const res = await fetch(`/api/cash-registers/${caisse.id}/payeurs`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: choisis }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Enregistrement impossible.');
      toast.success('Personnes autorisées enregistrées.');
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={!!caisse} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Qui peut payer sur « {caisse?.name} »</DialogTitle>
          <DialogDescription>
            Ces personnes voient et paient les décaissements envoyés à cette caisse. Seuls les comptes qui ont le droit « Saisir au
            journal de caisse » sont proposés. Le comptable peut toujours payer, sur toutes les caisses.
          </DialogDescription>
        </DialogHeader>
        <Input placeholder="Rechercher un nom, un rôle…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        <div className="max-h-80 overflow-y-auto rounded border">
          {chargement ? (
            <p className="p-4 text-center text-sm text-muted-foreground">Chargement…</p>
          ) : affiches.length === 0 ? (
            <p className="p-4 text-center text-sm text-muted-foreground">Aucun compte.</p>
          ) : (
            affiches.map((c) => {
              const coche = choisis.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChoisis((l) => (coche ? l.filter((x) => x !== c.id) : [...l, c.id]))}
                  className={cn('flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted', coche && 'bg-muted/50')}
                >
                  <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded border', coche ? 'border-primary bg-primary text-primary-foreground' : 'border-input')}>
                    {coche && <Check className="h-3 w-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate', coche && 'font-medium')}>{c.nom}</span>
                    <span className="block truncate text-xs text-muted-foreground">{c.role?.nom ?? '—'} · {c.email}</span>
                  </span>
                </button>
              );
            })
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void enregistrer()} loading={envoi} disabled={envoi || chargement}>
            Enregistrer ({choisis.length})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
