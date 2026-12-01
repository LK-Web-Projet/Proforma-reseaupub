'use client';

import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { CheckCircle2, ListPlus, Plus, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { CATEGORIE_DEPENSE_LABELS, CATEGORIE_DEPENSE_VALUES, categorieLabel } from '@/lib/budgetTypes';
import { moyensProposes } from '@/lib/moyensPaiement';
import { useMoyensPaiement } from '@/lib/useMoyensPaiement';
import type { DepartementOption } from '@/lib/departements';

export interface NouvelleLigneDemandee {
  id: string;
  designation: string;
  montant: number | string;
  categorie: string;
  modePaiement: string;
  departement: { id: string; nom: string } | null;
  detail: string | null;
  dateLimite: string | null;
  motif: string;
  statut: 'EN_ATTENTE' | 'ACCEPTEE' | 'REFUSEE';
  demandeParEmail: string;
  demandeParNom: string | null;
  decideParEmail: string | null;
  decideParNom: string | null;
  decideAt: string | null;
  motifRefus: string | null;
  createdAt: string;
  /** Calculés par le serveur pour ce compte. */
  peutDecider: boolean;
  peutAccorder: boolean;
}

const fcfa = (n: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(n);

const STATUTS: Record<NouvelleLigneDemandee['statut'], { label: string; className: string }> = {
  EN_ATTENTE: { label: 'En attente', className: 'bg-orange-50 text-orange-700 border-orange-200' },
  ACCEPTEE: { label: 'Ajoutée au budget', className: 'bg-green-50 text-green-700 border-green-200' },
  REFUSEE: { label: 'Refusée', className: 'bg-red-50 text-red-700 border-red-200' },
};

const VIDE = { designation: '', departementId: '', categorie: '', modePaiement: 'ESPECES', montant: '', dateLimite: '', detail: '', motif: '' };

async function envoyer(url: string, corps: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Action impossible.');
  return data;
}

/**
 * Nouvelles lignes demandées sur un budget déjà soumis ou validé. Le comptable ou l'administrateur
 * accepte (la ligne est créée, son montant reste à accorder par le valideur habituel — ou tout de
 * suite, s'il peut valider ce budget) ou refuse, jamais sur sa propre demande.
 */
export function BudgetNouvellesLignesCard({
  demandeId,
  demandes,
  peutDemander,
  departementIds,
  onChange,
}: {
  demandeId: string;
  demandes: NouvelleLigneDemandee[];
  peutDemander: boolean;
  /** Départements proposés : null = tous. */
  departementIds: string[] | null;
  onChange: () => void;
}) {
  const { moyens, libelle: libelleMoyen } = useMoyensPaiement();
  const [formulaire, setFormulaire] = useState(false);
  const [f, setF] = useState(VIDE);
  const [departements, setDepartements] = useState<DepartementOption[]>([]);
  const [refus, setRefus] = useState<NouvelleLigneDemandee | null>(null);
  const [motifRefus, setMotifRefus] = useState('');
  const [enCours, setEnCours] = useState<string | null>(null);
  const cleDepartements = departementIds?.join(',') ?? null;

  useEffect(() => {
    if (!formulaire) return;
    const permis = cleDepartements === null ? null : cleDepartements.split(',');
    fetch('/api/departements?actifs=1')
      .then((res) => (res.ok ? res.json() : []))
      .then((liste: DepartementOption[]) => {
        const proposes = permis ? liste.filter((d) => permis.includes(d.id)) : liste;
        setDepartements(proposes);
        if (proposes.length === 1) setF((p) => ({ ...p, departementId: p.departementId || proposes[0].id }));
      })
      .catch(() => setDepartements([]));
  }, [formulaire, cleDepartements]);

  if (demandes.length === 0 && !peutDemander) return null;

  const maj = (champ: keyof typeof VIDE) => (valeur: string) => setF((p) => ({ ...p, [champ]: valeur }));

  const demander = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.designation.trim()) return void toast.error('La désignation est requise.');
    if (!f.departementId) return void toast.error('Choisissez le département de la ligne.');
    if (!f.categorie) return void toast.error('Choisissez une catégorie.');
    if (!(Number(f.montant) > 0)) return void toast.error('Indiquez un montant supérieur à 0.');
    if (f.motif.trim().length < 3) return void toast.error('Expliquez pourquoi cette ligne doit être ajoutée.');
    setEnCours('demande');
    try {
      await envoyer(`/api/demandes-budget/${demandeId}/demandes-lignes`, {
        designation: f.designation.trim(),
        departementId: f.departementId,
        categorie: f.categorie,
        modePaiement: f.modePaiement,
        montant: Number(f.montant),
        detail: f.detail.trim() || undefined,
        dateLimite: f.dateLimite || undefined,
        motif: f.motif.trim(),
      });
      toast.success('Demande envoyée : le comptable et le valideur sont prévenus.');
      setFormulaire(false);
      setF(VIDE);
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setEnCours(null);
    }
  };

  const repondre = async (d: NouvelleLigneDemandee, corps: { decision: 'ACCEPTER' | 'REFUSER'; accorder?: boolean; motif?: string }) => {
    setEnCours(d.id);
    try {
      await envoyer(`/api/demandes-budget/${demandeId}/demandes-lignes/${d.id}/decider`, corps);
      toast.success(
        corps.decision === 'REFUSER' ? 'Demande refusée.' : corps.accorder ? 'Ligne ajoutée et montant accordé.' : 'Ligne ajoutée : le valideur doit en accorder le montant.'
      );
      setRefus(null);
      setMotifRefus('');
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setEnCours(null);
    }
  };

  return (
    <Card id="nouvelles-lignes" className="border-t-4 border-t-teal-500 scroll-mt-4">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2 text-teal-700">
            <ListPlus className="h-4 w-4" /> Nouvelles lignes demandées
          </CardTitle>
          {peutDemander && (
            <Button size="sm" variant="outline" className="gap-1" onClick={() => setFormulaire(true)}>
              <Plus className="h-4 w-4" /> Demander une nouvelle ligne
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {demandes.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Une dépense a été oubliée ? Demandez à l&apos;ajouter : le comptable ou l&apos;administrateur accepte la demande, puis le valideur accorde le montant.
          </p>
        )}
        {demandes.map((d) => (
          <div key={d.id} className="rounded-lg border p-3 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">{d.designation} — {fcfa(Number(d.montant))}</p>
                <p className="text-xs text-muted-foreground">
                  {d.departement?.nom} · {categorieLabel(d.categorie)} · {libelleMoyen(d.modePaiement)}
                  {d.dateLimite ? ` · délai ${format(new Date(d.dateLimite), 'dd/MM/yyyy')}` : ''}
                </p>
                <p className="text-xs text-muted-foreground">
                  Demandée par {d.demandeParNom || d.demandeParEmail} le {format(new Date(d.createdAt), 'dd MMM yyyy', { locale: fr })}
                </p>
              </div>
              <Badge variant="outline" className={STATUTS[d.statut].className}>{STATUTS[d.statut].label}</Badge>
            </div>
            <p className="text-sm whitespace-pre-wrap break-words">{d.motif}</p>
            {d.detail && <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words">{d.detail}</p>}
            {d.statut !== 'EN_ATTENTE' && d.decideParEmail && (
              <p className="text-xs text-muted-foreground">
                {d.statut === 'ACCEPTEE' ? 'Acceptée' : 'Refusée'} par {d.decideParNom || d.decideParEmail}
                {d.decideAt ? ` le ${format(new Date(d.decideAt), 'dd MMM yyyy', { locale: fr })}` : ''}
                {d.motifRefus ? ` — ${d.motifRefus}` : ''}
              </p>
            )}
            {d.peutDecider && (
              <div className="flex flex-wrap gap-2">
                {d.peutAccorder && (
                  <Button size="sm" className="gap-1 bg-green-600 hover:bg-green-700" loading={enCours === d.id} disabled={!!enCours} onClick={() => void repondre(d, { decision: 'ACCEPTER', accorder: true })}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Ajouter et accorder le montant
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={d.peutAccorder ? 'outline' : 'default'}
                  className="gap-1"
                  disabled={!!enCours}
                  title="La ligne est ajoutée au budget ; son montant reste à accorder par le valideur"
                  onClick={() => void repondre(d, { decision: 'ACCEPTER' })}
                >
                  <Plus className="h-3.5 w-3.5" /> Ajouter (montant à valider)
                </Button>
                <Button size="sm" variant="outline" className="gap-1 text-red-600 border-red-200 hover:bg-red-50" disabled={!!enCours} onClick={() => { setMotifRefus(''); setRefus(d); }}>
                  <XCircle className="h-3.5 w-3.5" /> Refuser
                </Button>
              </div>
            )}
          </div>
        ))}
      </CardContent>

      <Dialog open={formulaire} onOpenChange={(o) => enCours !== 'demande' && setFormulaire(o)}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Demander une nouvelle ligne</DialogTitle>
            <DialogDescription>Le comptable ou l&apos;administrateur accepte ou refuse la demande, puis le valideur du budget accorde le montant.</DialogDescription>
          </DialogHeader>
          <form onSubmit={demander} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="nl-designation">Désignation *</Label>
              <Input id="nl-designation" maxLength={500} value={f.designation} onChange={(e) => maj('designation')(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Département *</Label>
                <Select value={f.departementId} onValueChange={maj('departementId')}>
                  <SelectTrigger className="w-full" aria-label="Département"><SelectValue placeholder="Département" /></SelectTrigger>
                  <SelectContent>
                    {departements.map((d) => <SelectItem key={d.id} value={d.id}>{d.nom}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Catégorie *</Label>
                <Select value={f.categorie} onValueChange={maj('categorie')}>
                  <SelectTrigger className="w-full" aria-label="Catégorie"><SelectValue placeholder="Catégorie" /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIE_DEPENSE_VALUES.map((c) => <SelectItem key={c} value={c}>{CATEGORIE_DEPENSE_LABELS[c]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="nl-montant">Montant (XOF) *</Label>
                <Input id="nl-montant" type="number" min={0} step="0.01" value={f.montant} onChange={(e) => maj('montant')(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Moyen de paiement *</Label>
                <Select value={f.modePaiement} onValueChange={maj('modePaiement')}>
                  <SelectTrigger className="w-full" aria-label="Moyen de paiement"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {moyensProposes(moyens, f.modePaiement).map((m) => <SelectItem key={m.code} value={m.code}>{m.nom}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="nl-delai">Délai (facultatif)</Label>
                <Input id="nl-delai" type="date" value={f.dateLimite} onChange={(e) => maj('dateLimite')(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="nl-motif">Pourquoi faut-il l&apos;ajouter maintenant ? *</Label>
              <Textarea id="nl-motif" rows={2} maxLength={1000} value={f.motif} onChange={(e) => maj('motif')(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="nl-detail">Détail (facultatif)</Label>
              <Textarea id="nl-detail" rows={2} maxLength={2000} value={f.detail} onChange={(e) => maj('detail')(e.target.value)} placeholder="Quantités, prix unitaires, fournisseur pressenti…" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormulaire(false)} disabled={enCours === 'demande'}>Annuler</Button>
              <Button type="submit" loading={enCours === 'demande'} disabled={!!enCours}>Envoyer la demande</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!refus} onOpenChange={(o) => !o && !enCours && setRefus(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Refuser la nouvelle ligne</DialogTitle>
            <DialogDescription>{refus ? `« ${refus.designation} » (${fcfa(Number(refus.montant))})` : ''}</DialogDescription>
          </DialogHeader>
          <Textarea rows={3} maxLength={1000} value={motifRefus} onChange={(e) => setMotifRefus(e.target.value)} placeholder="Motif du refus" aria-label="Motif du refus" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefus(null)} disabled={!!enCours}>Annuler</Button>
            <Button variant="destructive" loading={!!enCours} disabled={!!enCours || !motifRefus.trim()} onClick={() => refus && void repondre(refus, { decision: 'REFUSER', motif: motifRefus.trim() })}>
              Confirmer le refus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
