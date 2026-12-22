'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from '@/components/ui/badge';
import { FournisseurCombobox, Fournisseur } from '@/components/FournisseurCombobox';
import { FournisseurModal } from '@/components/FournisseurModal';
import { FactureFournisseurModal } from '@/components/FactureFournisseurModal';
import { AttachmentPreviewButton } from '@/components/AttachmentPreviewButton';
import { PayerFactureDialog } from '@/components/fournisseurs/PayerFactureDialog';
import { BoutonRetardPaiement, EcheanceFacture, classeLigneRetard } from '@/components/fournisseurs/RetardPaiement';
import type { EtatEcheance } from '@/lib/retardPaiement';
import { FactureStatutControl } from '@/components/fournisseurs/FactureStatutControl';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  CalendarIcon, Pencil, Plus, X, Building2, Wallet, Clock, CheckCircle2, AlarmClock,
  SlidersHorizontal, ChevronDown, Search,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { correspondRecherche, texteRecherche } from '@/lib/campagneProforma';
import { DateRange } from 'react-day-picker';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { DROIT_MONTANTS_STATS } from '@/lib/permissions';
import { useDroits } from '@/components/DroitsProvider';

// Define the type for a supplier invoice, including the related supplier
interface FactureFournisseur {
  id: string;
  reference: string;
  montant: number;
  date: string;
  status: 'EN_ATTENTE' | 'PAYEE' | 'ANNULEE';
  pieceJointe: string | null;
  fournisseurId: string;
  fournisseur: Fournisseur;
  commandeId?: string | null;
  /** Bon de commande réglé par la facture (enregistrée depuis sa fiche ou rattachée ici). */
  commande?: { id: string; numero: string; fournisseurId: string } | null;
  ligneBudgetId?: string | null;
  /** Échéance de paiement selon le type du prestataire (null si payée ou annulée). */
  echeance?: EtatEcheance | null;
  // Payée hors plateforme (moyen, date) : affiché sous le statut.
  paiementManuelDate?: string | null;
  paiementManuelMode?: string | null;
}

const formatMontant = (value: number) => `${new Intl.NumberFormat('fr-FR').format(value)} XOF`;

type Period = 'current' | 'previous' | 'all' | 'custom';

const CURRENT_YEAR = new Date().getFullYear();

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: 'current', label: `Cette année (${CURRENT_YEAR})` },
  { value: 'previous', label: `Année dernière (${CURRENT_YEAR - 1})` },
  { value: 'all', label: 'Toutes les périodes' },
  { value: 'custom', label: 'Période personnalisée' },
];

const STATUS_LABELS: Record<string, string> = {
  EN_ATTENTE: 'En attente',
  PAYEE: 'Payée',
  ANNULEE: 'Annulée',
};

const defaultFilters = {
  fournisseurId: '',
  status: '',
  period: 'current' as Period,
  dateRange: undefined as DateRange | undefined,
  /** Seulement les factures en retard de paiement (toutes périodes). */
  retard: false,
};

export default function FacturesListPage() {
  // Droits d'action (Paramètres → Rôles) : boutons masqués, vérifiés par le serveur.
  const { peut } = useDroits();
  // Sans « Voir les montants des statistiques » : les cartes donnent le nombre de factures.
  const voitMontants = peut(DROIT_MONTANTS_STATS);

  const [factures, setFactures] = useState<FactureFournisseur[]>([]);
  const [fournisseurs, setFournisseurs] = useState<Fournisseur[]>([]);
  const [filters, setFilters] = useState(defaultFilters);
  const [showFilters, setShowFilters] = useState(false);
  // Recherche libre dans la liste affichée (prestataire, référence, bon, montant).
  const [recherche, setRecherche] = useState('');
  const [loading, setLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isFournisseurModalOpen, setIsFournisseurModalOpen] = useState(false);
  const [editingFacture, setEditingFacture] = useState<FactureFournisseur | null>(null);
  // « Appliquer le paiement » : c'est ici que se paient les factures (fournisseur via son BC,
  // prestataire interne / externe via une ligne de budget).
  const [factureAPayer, setFactureAPayer] = useState<string | null>(null);

  // Fetch all suppliers for the filter dropdown and the add-invoice modal
  const fetchFournisseurs = useCallback(async () => {
    try {
      const res = await fetch("/api/fournisseurs");
      if (!res.ok) {
        const errorBody = await res.text();
        console.error('Fournisseurs API error response:', res.status, errorBody);
        throw new Error(`Failed to fetch fournisseurs: ${res.status}`);
      }
      const data = await res.json();
      setFournisseurs(data);
    } catch (error) {
      console.error('Error fetching fournisseurs:', error);
      toast.error("Erreur lors de la récupération des prestataires.");
    }
  }, []);

  useEffect(() => {
    fetchFournisseurs();
  }, [fetchFournisseurs]);

  const handleFournisseurCreated = (newFournisseur: Fournisseur) => {
    setFournisseurs((prev) => [...prev, newFournisseur]);
  };

  // Fetch invoices based on filters
  const fetchFactures = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filters.fournisseurId) params.append('fournisseurId', filters.fournisseurId);
    if (filters.status && filters.status !== 'ALL') params.append('status', filters.status);

    if (filters.retard) {
      params.append('retard', '1');
    } else if (filters.period === 'current') {
      params.append('year', String(CURRENT_YEAR));
    } else if (filters.period === 'previous') {
      params.append('year', String(CURRENT_YEAR - 1));
    } else if (filters.period === 'all') {
      params.append('year', 'ALL');
    } else if (filters.period === 'custom') {
      if (filters.dateRange?.from) params.append('startDate', filters.dateRange.from.toISOString());
      if (filters.dateRange?.to) params.append('endDate', filters.dateRange.to.toISOString());
    }

    try {
      const res = await fetch(`/api/factures-fournisseurs?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch factures");
      setFactures(await res.json());
    } catch (error) {
      console.error(error);
      toast.error("Erreur lors de la récupération des factures.");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchFactures();
  }, [fetchFactures]);

  // Lien « Voir les factures en retard » (notification, liste des prestataires) : ?retard=1.
  // Lu après le montage (pas de useSearchParams : la page reste statique au build).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('retard') === '1' || p.get('fournisseurId')) {
      setFilters(prev => ({ ...prev, retard: p.get('retard') === '1', fournisseurId: p.get('fournisseurId') ?? '' }));
    }
  }, []);

  // Factures en retard, toutes périodes confondues (carte rouge en tête de page).
  const [retards, setRetards] = useState<{ nombre: number; montant: number }>({ nombre: 0, montant: 0 });
  const fetchRetards = useCallback(async () => {
    try {
      const res = await fetch('/api/factures-fournisseurs?retard=1');
      if (!res.ok) return;
      const data: FactureFournisseur[] = await res.json();
      setRetards({ nombre: data.length, montant: data.reduce((s, f) => s + Number(f.montant), 0) });
    } catch {
      // La carte reste à sa dernière valeur.
    }
  }, []);
  useEffect(() => {
    fetchRetards();
  }, [fetchRetards]);
  const rafraichir = () => {
    fetchFactures();
    fetchRetards();
  };

  const resetFilters = () => {
    setFilters(defaultFilters);
  };

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (filters.fournisseurId) {
      const nom = fournisseurs.find(f => f.id === filters.fournisseurId)?.entreprise ?? 'Prestataire';
      chips.push({ key: 'fournisseur', label: nom, onRemove: () => setFilters(prev => ({ ...prev, fournisseurId: '' })) });
    }
    if (filters.status && filters.status !== 'ALL') {
      chips.push({ key: 'status', label: STATUS_LABELS[filters.status] ?? filters.status, onRemove: () => setFilters(prev => ({ ...prev, status: '' })) });
    }
    if (filters.retard) {
      chips.push({ key: 'retard', label: 'En retard de paiement (toutes périodes)', onRemove: () => setFilters(prev => ({ ...prev, retard: false })) });
    } else if (filters.period !== 'current') {
      const label = filters.period === 'custom'
        ? (filters.dateRange?.from
            ? `${format(filters.dateRange.from, 'dd/MM/yy')} - ${filters.dateRange.to ? format(filters.dateRange.to, 'dd/MM/yy') : '...'}`
            : 'Période personnalisée')
        : PERIOD_OPTIONS.find(p => p.value === filters.period)?.label ?? '';
      chips.push({ key: 'period', label, onRemove: () => setFilters(prev => ({ ...prev, period: 'current', dateRange: undefined })) });
    }
    return chips;
  }, [filters, fournisseurs]);

  const summary = useMemo(() => {
    const total = factures.reduce((sum, f) => sum + Number(f.montant), 0);
    const paye = factures.filter(f => f.status === 'PAYEE').reduce((sum, f) => sum + Number(f.montant), 0);
    const enAttente = factures.filter(f => f.status === 'EN_ATTENTE').reduce((sum, f) => sum + Number(f.montant), 0);
    const nbPayees = factures.filter(f => f.status === 'PAYEE').length;
    const nbEnAttente = factures.filter(f => f.status === 'EN_ATTENTE').length;
    return { total, paye, enAttente, count: factures.length, nbPayees, nbEnAttente };
  }, [factures]);

  const facturesVisibles = useMemo(() => {
    if (!recherche.trim()) return factures;
    return factures.filter((f) =>
      correspondRecherche(
        texteRecherche(
          f.fournisseur.entreprise,
          f.reference,
          f.commande ? `BC ${f.commande.numero}` : null,
          STATUS_LABELS[f.status],
          String(Math.round(Number(f.montant))),
          format(new Date(f.date), 'dd/MM/yyyy')
        ),
        recherche
      )
    );
  }, [factures, recherche]);

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Liste des Factures Prestataires</h1>
          <p className="text-sm text-muted-foreground mt-1">{summary.count} facture(s) sur la période sélectionnée</p>
        </div>
        {peut("fournisseurs.factureEnregistrer") && (
        <Button onClick={() => setIsAddModalOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Ajouter une facture
        </Button>
        )}
      </div>

      <FactureFournisseurModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={rafraichir}
        fournisseurs={fournisseurs}
        onFournisseurCreated={handleFournisseurCreated}
      />
      <FournisseurModal
        isOpen={isFournisseurModalOpen}
        onClose={() => setIsFournisseurModalOpen(false)}
        onSuccess={handleFournisseurCreated}
      />
      <PayerFactureDialog cible={factureAPayer ? { type: 'facture', id: factureAPayer } : null} open={!!factureAPayer} onClose={() => setFactureAPayer(null)} onPaye={rafraichir} />
      <FactureFournisseurModal
        isOpen={!!editingFacture}
        onClose={() => setEditingFacture(null)}
        onSuccess={rafraichir}
        fournisseurs={fournisseurs}
        onFournisseurCreated={handleFournisseurCreated}
        initialData={editingFacture}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <Card className="border-t-4 border-t-blue-500">
          <CardContent className="pt-6 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Total facturé</p>
              <p className="truncate text-lg font-bold tabular-nums xl:text-xl">{voitMontants ? formatMontant(summary.total) : `${summary.count} facture(s)`}</p>
            </div>
            <div className="shrink-0 p-3 rounded-xl bg-blue-100 text-blue-700"><Wallet className="w-5 h-5" /></div>
          </CardContent>
        </Card>
        <Card className="border-t-4 border-t-green-500">
          <CardContent className="pt-6 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Payé</p>
              <p className="truncate text-lg font-bold tabular-nums xl:text-xl">{voitMontants ? formatMontant(summary.paye) : `${summary.nbPayees} facture(s)`}</p>
            </div>
            <div className="shrink-0 p-3 rounded-xl bg-green-100 text-green-700"><CheckCircle2 className="w-5 h-5" /></div>
          </CardContent>
        </Card>
        <Card className="border-t-4 border-t-amber-500">
          <CardContent className="pt-6 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">En attente</p>
              <p className="truncate text-lg font-bold tabular-nums xl:text-xl">{voitMontants ? formatMontant(summary.enAttente) : `${summary.nbEnAttente} facture(s)`}</p>
            </div>
            <div className="shrink-0 p-3 rounded-xl bg-amber-100 text-amber-700"><Clock className="w-5 h-5" /></div>
          </CardContent>
        </Card>
        {/* Retards de paiement (toutes périodes) : clignote tant qu'il en reste ; un clic filtre la liste. */}
        <button
          type="button"
          onClick={() => setFilters(prev => ({ ...prev, retard: !prev.retard }))}
          className="text-left rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          title={retards.nombre > 0 ? 'Afficher seulement les factures en retard' : 'Aucune facture en retard'}
        >
          <Card className={cn(
            'h-full border-t-4 transition-colors',
            retards.nombre > 0 ? 'border-t-red-600 bg-red-50 hover:bg-red-100' : 'border-t-slate-300',
            filters.retard && 'ring-2 ring-red-500'
          )}>
            <CardContent className="pt-6 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className={cn('text-sm', retards.nombre > 0 ? 'font-semibold text-red-700' : 'text-muted-foreground')}>
                  En retard de paiement{retards.nombre > 0 ? ` (${retards.nombre})` : ''}
                </p>
                <p className={cn('truncate text-lg font-bold tabular-nums xl:text-xl', retards.nombre > 0 && 'text-red-700')}>{voitMontants ? formatMontant(retards.montant) : `${retards.nombre} facture(s)`}</p>
              </div>
              <div className={cn('shrink-0 p-3 rounded-xl', retards.nombre > 0 ? 'bg-red-600 text-white animate-pulse' : 'bg-slate-100 text-slate-500')}>
                <AlarmClock className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </button>
      </div>

      <div className="mb-6">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Rechercher : prestataire, référence, n° de bon, montant…"
              className="h-9 pl-9"
              aria-label="Rechercher une facture"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFilters(s => !s)}
            className="gap-2"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filtres
            {activeFilterChips.length > 0 && (
              <Badge variant="secondary" className="ml-0.5 px-1.5">{activeFilterChips.length}</Badge>
            )}
            <ChevronDown className={cn('h-4 w-4 transition-transform', showFilters && 'rotate-180')} />
          </Button>

          {activeFilterChips.map(chip => (
            <Badge key={chip.key} variant="outline" className="gap-1.5 py-1.5 pl-3 pr-2 font-normal">
              {chip.label}
              <button
                type="button"
                onClick={chip.onRemove}
                className="rounded-full hover:bg-muted p-0.5"
                aria-label={`Retirer le filtre ${chip.label}`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}

          {activeFilterChips.length > 0 && (
            <Button variant="ghost" size="sm" onClick={resetFilters} className="text-muted-foreground">
              Tout effacer
            </Button>
          )}
        </div>

        {showFilters && (
          <Card className="mt-3">
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-6">
              <FournisseurCombobox
                fournisseurs={fournisseurs}
                value={filters.fournisseurId}
                onChange={(id) => setFilters(prev => ({ ...prev, fournisseurId: id }))}
                onAddNew={() => setIsFournisseurModalOpen(true)}
              />
              <Select value={filters.status} onValueChange={(value) => setFilters(prev => ({ ...prev, status: value }))}>
                <SelectTrigger><SelectValue placeholder="Statut" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Tous les statuts</SelectItem>
                  <SelectItem value="EN_ATTENTE">En attente</SelectItem>
                  <SelectItem value="PAYEE">Payée</SelectItem>
                  <SelectItem value="ANNULEE" disabled={!peut("fournisseurs.factureAnnuler")}>Annulée</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filters.period} onValueChange={(value: Period) => setFilters(prev => ({ ...prev, period: value }))}>
                <SelectTrigger><SelectValue placeholder="Période" /></SelectTrigger>
                <SelectContent>
                  {PERIOD_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {filters.period === 'custom' && (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant={"outline"} className="w-full justify-start text-left font-normal">
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {filters.dateRange?.from ? (
                        filters.dateRange.to ? (
                          <>{format(filters.dateRange.from, "dd/MM/yy")} - {format(filters.dateRange.to, "dd/MM/yy")}</>
                        ) : (
                          format(filters.dateRange.from, "dd/MM/yy")
                        )
                      ) : (
                        <span>Choisir les dates</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="range" selected={filters.dateRange} onSelect={(range) => setFilters(prev => ({ ...prev, dateRange: range }))} />
                  </PopoverContent>
                </Popover>
              )}
            </CardContent>
          </Card>
        )}
      </div>
      {/* Tableau sans défilement horizontal : colonnes à largeur fixe, textes longs coupés (texte entier
          au survol). Sur écran étroit, le bon de commande et la date passent sous la référence ; la
          pièce jointe est une icône dans les actions. Le défilement ne reste qu'en secours sur téléphone. */}
      <div className="rounded-md border bg-white max-md:overflow-x-auto">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-[22%]">Prestataire</TableHead>
              <TableHead>Référence</TableHead>
              <TableHead className="hidden xl:table-cell w-[9rem]">Bon de commande</TableHead>
              <TableHead className="hidden md:table-cell w-[8rem]">Date</TableHead>
              <TableHead className="w-[8.5rem] text-right">Montant</TableHead>
              <TableHead className="w-[9.5rem]">Statut</TableHead>
              <TableHead className="w-[12rem] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={7} className="h-24 text-center">Chargement...</TableCell></TableRow>
            ) : facturesVisibles.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center">
                  {factures.length > 0 ? `Aucune facture ne correspond à « ${recherche.trim()} » sur la période.` : 'Aucune facture trouvée.'}
                </TableCell>
              </TableRow>
            ) : (
              facturesVisibles.map((facture) => {
                const isLocked = facture.status === 'PAYEE' || facture.status === 'ANNULEE';
                return (
                <TableRow key={facture.id} className={facture.echeance?.enRetard ? classeLigneRetard(facture.echeance) : 'hover:bg-muted/30'}>
                  <TableCell className="font-medium">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Building2 className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate" title={facture.fournisseur.entreprise}>{facture.fournisseur.entreprise}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="block truncate" title={facture.reference}>{facture.reference}</span>
                    {facture.commande && (
                      <Link
                        href={`/fournisseur/${facture.commande.fournisseurId}/commandes/${facture.commande.id}`}
                        className="block truncate text-[11px] font-medium text-primary hover:underline xl:hidden"
                        title={`Bon de commande ${facture.commande.numero}`}
                      >
                        BC {facture.commande.numero}
                      </Link>
                    )}
                    <span className="block text-[11px] text-muted-foreground md:hidden">{format(new Date(facture.date), "dd/MM/yyyy")}</span>
                    <div className="md:hidden"><EcheanceFacture echeance={facture.echeance} /></div>
                  </TableCell>
                  <TableCell className="hidden xl:table-cell">
                    {facture.commande ? (
                      <Link
                        href={`/fournisseur/${facture.commande.fournisseurId}/commandes/${facture.commande.id}`}
                        className="block truncate text-primary hover:underline font-medium"
                        title={facture.commande.numero}
                      >
                        {facture.commande.numero}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden md:table-cell whitespace-normal">
                    {format(new Date(facture.date), "dd/MM/yyyy")}
                    <EcheanceFacture echeance={facture.echeance} />
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatMontant(facture.montant)}</TableCell>
                  <TableCell className="whitespace-normal">
                    <FactureStatutControl facture={facture} onChange={() => { fetchFactures(); fetchRetards(); }} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1.5">
                    {!peut("canPayBudget") ? null : facture.echeance?.enRetard ? (
                      <BoutonRetardPaiement compact echeance={facture.echeance} onClick={() => setFactureAPayer(facture.id)} />
                    ) : facture.status === 'EN_ATTENTE' && (
                      <Button size="sm" className="h-8 gap-1 px-2.5" title="Appliquer le paiement" onClick={() => setFactureAPayer(facture.id)}>
                        <Wallet className="h-3.5 w-3.5" /> Payer
                      </Button>
                    )}
                    <AttachmentPreviewButton className="h-8 w-8" url={facture.pieceJointe} title={`Facture ${facture.reference}`} />
                    {(isLocked || peut("fournisseurs.factureModifier")) && (
<TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setEditingFacture(facture)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{isLocked ? 'Voir la facture' : 'Modifier la facture'}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
)}
                    </div>
                  </TableCell>
                </TableRow>
              );})
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
