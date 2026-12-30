"use client";

import { useState, useEffect, useMemo, useTransition } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { NouvelleOperationCaisse, peutAjouterOperation, type DroitsCaisse } from '@/components/caisse/NouvelleOperationCaisse';
import { CategorieEcriture } from '@/components/caisse/CategorieEcriture';
import { Input } from '@/components/ui/input';
import { categorieLabel } from '@/lib/budgetTypes';

import { AnnulerEcritureDialog, type EcritureAAnnuler } from '@/components/caisse/AnnulerEcritureDialog';
import { OperationLibreDialog } from '@/components/caisse/OperationLibreDialog';
import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { ArrowUpDown, Wallet, Plus, RefreshCcw, Eye, EyeOff, Tags, MinusCircle, Search, X, FileText, Lock, MoreHorizontal, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CashRegisterCard } from '@/components/CashRegisterCard';
import { AddCashRegisterModal } from '@/components/AddCashRegisterModal';
import { PayeursCaisseDialog } from '@/components/caisse/PayeursCaisseDialog';


import { toast } from 'sonner';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { UploadAttachmentModal } from '@/components/UploadAttachmentModal';
import { LotPaiementDetail } from '@/components/depenses/LotPaiementDetail';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useDroits } from '@/components/DroitsProvider';

interface CashJournalEntry {
  id: number;
  date_operation: string;
  libelle: string;
  montant: number;
  type: 'RECETTE' | 'DEPENSE' | 'TRANSFERT';
  solde: number;
  cashRegisterId: number;
  cashRegister: { name: string };
  isApportDeCaisse?: boolean; // New field
  // Catégorie de la sortie ; celle d'une dépense de budget vient de sa ligne.
  categorie?: string | null;
  budgetDepense?: { annuleeAt: string | null; demandeBudgetId: string; ligne: { categorie: string | null } } | null;
  /** Écriture inverse passée à l'annulation, ou écriture que celle-ci annule. */
  annulation?: { id: number; motifAnnulation: string | null } | null;
  ecritureAnnuleeId?: number | null;
  motifAnnulation?: string | null;
  paiement?: { type: 'PAIEMENT' | 'DEPENSE'; invoice: { id: string; numero: string } } | null;
  paiementCampTrack?: { reference: string } | null;

  attachments: {
    id: string;
    url: string;
    fileName: string;
  }[];
  createdAt: string;
  lotPaiement?: {
    reference: string;
    referenceOperateur: string | null;
    campagneNom: string | null;
    nbBeneficiaires: number;
    detail: { numero?: number; beneficiaire: string; numeroMomo?: string; typePaiement?: string; libelle?: string; reference?: string; montant: number }[];
  } | null;
}

/** Texte comparable pour la recherche : minuscules, sans accents. */
const normaliser = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Écritures dessinées d'un coup dans le tableau ; « Afficher plus » ajoute une tranche. */
const LIGNES_PAR_TRANCHE = 100;

/** Écriture annulée, ou écriture d'annulation : les deux se compensent et sortent des totaux. */
const estAnnulee = (e: CashJournalEntry) => !!e.annulation || !!e.ecritureAnnuleeId;

interface CashRegister {
  id: number;
  name: string;
  balance: number;
  createdAt: string;
  view: boolean;
}

export default function CashJournalPage() {
  const { peut } = useDroits();
  const [allEntries, setAllEntries] = useState<CashJournalEntry[]>([]);
  const [cashRegisters, setCashRegisters] = useState<CashRegister[]>([]);
  const [loading, setLoading] = useState(true);
  // Dernier jour clôturé (Contrôle et clôture), et écriture en cours d'annulation.
  const [dateCloture, setDateCloture] = useState<string | null>(null);
  const [aAnnuler, setAAnnuler] = useState<EcritureAAnnuler | null>(null);
  const [sortOrder, setSortOrder] = useState('asc');
  const [selectedCashRegisterId, setSelectedCashRegisterId] = useState<number | null>(null);
  // Caisse dont on règle les personnes autorisées à payer les décaissements.
  const [payeursCaisse, setPayeursCaisse] = useState<{ id: number; name: string } | null>(null);
  const [year, setYear] = useState(new Date().getFullYear().toString());

  const [addRegisterModalOpen, setAddRegisterModalOpen] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [isPending, startTransition] = useTransition();
  // Droits de saisie (Paramètres > Rôles) : « Saisir au journal de caisse », « Enregistrer les
  // dépenses de budget », petites dépenses, « Enregistrer un encaissement ». Le serveur reste juge
  // (403) ; ceci ne fait que proposer les bons choix dans « Nouvelle opération ».
  const [droitsBudget, setDroitsBudget] = useState<Omit<DroitsCaisse, 'peutEncaisser'>>({
    canSaisirCaisse: false,
    canPay: false,
    canPetiteDepense: false,
    plafondPetiteDepense: 0,
  });
  const peutSaisir = droitsBudget.canSaisirCaisse;
  // Recherche dans le tableau (libellé, caisse, catégorie, montant, numéro), sur toute l'année chargée.
  const [recherche, setRecherche] = useState('');
  // Bouton « Dépense hors budget » : ouvre directement la saisie, sans la fenêtre guidée.
  const [depenseHorsBudget, setDepenseHorsBudget] = useState(false);
  const droitsCaisse: DroitsCaisse = { ...droitsBudget, peutEncaisser: peut('proforma.encaisser') };

  useEffect(() => {
    fetch('/api/demandes-budget/me-role')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) =>
        setDroitsBudget({
          canSaisirCaisse: !!data?.canSaisirCaisse,
          canPay: !!data?.canPay,
          canPetiteDepense: !!data?.canPetiteDepense,
          plafondPetiteDepense: Number(data?.plafondPetiteDepense ?? 0),
        })
      )
      .catch(() => undefined);
  }, []);


  const toggleRegisterVisibility = async (register: CashRegister) => {
    try {
      const newViewStatus = !register.view;
      const res = await fetch(`/api/cash-registers/${register.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ view: newViewStatus }),
      });

      if (res.ok) {
        setCashRegisters(prev =>
          prev.map(r => r.id === register.id ? { ...r, view: newViewStatus } : r)
        );
        toast.success(`Visibilité de la caisse "${register.name}" mise à jour.`);
      } else {
        toast.error("Échec de la mise à jour de la visibilité.");
      }
    } catch (error) {
      console.error("Failed to toggle visibility:", error);
      toast.error("Une erreur est survenue.");
    }
  };

  async function fetchData(currentYear: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/cash-journal?year=${currentYear}`);
      const data = await res.json();
      setAllEntries(data.cashJournalEntries || []);
      setCashRegisters(data.cashRegisters || []);
      setDateCloture(data.dateCloture ?? null);
    } catch (error) {
      console.error('Failed to fetch cash journal data:', error);
      toast.error("Échec du chargement des données du journal de caisse.");
    }
    setLoading(false);
  }

  useEffect(() => {
    if (year) {
      fetchData(year);
    }
  }, [year]);

  const filteredEntries = useMemo(() => {
    const parCaisse = selectedCashRegisterId === null ? allEntries : allEntries.filter((entry) => entry.cashRegisterId === selectedCashRegisterId);
    const mots = normaliser(recherche).split(/\s+/).filter(Boolean);
    if (mots.length === 0) return parCaisse;
    // Les transferts citent les caisses par numéro : on cherche aussi sur leur nom.
    const noms = new Map(cashRegisters.map((r) => [r.id, r.name]));
    return parCaisse.filter((e) => {
      const libelle = e.libelle.replace(/caisse ID (\d+)/gi, (m, id) => `${m} ${noms.get(Number(id)) ?? ''}`);
      const nature =
        e.type === 'RECETTE' ? (e.isApportDeCaisse ? 'apport de caisse' : 'recette') : `depense ${categorieLabel(e.budgetDepense?.ligne.categorie ?? e.categorie)}`;
      const texte = normaliser(`${e.id} ${estAnnulee(e) ? 'annulee annulation' : ''} ${e.paiement?.invoice.numero ?? ''} ${libelle} ${e.cashRegister.name} ${nature} ${e.montant} ${e.attachments.map((a) => a.fileName).join(' ')}`);
      return mots.every((m) => texte.includes(m));
    });
  }, [allEntries, selectedCashRegisterId, recherche, cashRegisters]);

  // Affichage par tranches : dessiner toute l'année d'un coup (plus de 1 000 lignes, chacune avec
  // ses bulles d'aide et sa fenêtre d'envoi de pièce) ralentissait chaque clic de la page.
  const [nbAffiche, setNbAffiche] = useState(LIGNES_PAR_TRANCHE);
  useEffect(() => setNbAffiche(LIGNES_PAR_TRANCHE), [year, selectedCashRegisterId, sortOrder, recherche]);

  const sortedEntries = useMemo(() => {
    return [...filteredEntries].sort((a, b) => {
      if (sortOrder === "desc") {
        return a.id - b.id;
      } else {
        return b.id - a.id;
      }
    });
  }, [filteredEntries, sortOrder]);

  const { totalRecettesGlobal, totalDepensesGlobal, soldeFinalGlobal } = useMemo(() => {
    // Compute totals taking into account only visible cash registers and treating transfers as internal when both sides are visible
    const visibleIds = new Set(cashRegisters.filter(r => r.view).map(r => r.id));

    let totalRecettes = 0;
    let totalDepenses = 0;

    for (const e of allEntries) {
      // only consider entries belonging to visible registers
      if (!visibleIds.has(e.cashRegisterId) || estAnnulee(e)) continue;

      if (e.type === 'RECETTE') {
        // Detect transfer-generated recette: "Transfert depuis caisse ID X: ..."
        const m = e.libelle.match(/Transfert depuis caisse ID (\d+)/i);
        if (m) {
          const sourceId = parseInt(m[1], 10);
          // include only if source is NOT visible (external incoming)
          if (!visibleIds.has(sourceId)) totalRecettes += e.montant;
        } else {
          totalRecettes += e.montant;
        }
      } else if (e.type === 'DEPENSE') {
        // Detect transfer-generated depense: "Transfert vers caisse ID X: ..."
        const m = e.libelle.match(/Transfert vers caisse ID (\d+)/i);
        if (m) {
          const destId = parseInt(m[1], 10);
          // include only if destination is NOT visible (external outgoing)
          if (!visibleIds.has(destId)) totalDepenses += e.montant;
        } else {
          totalDepenses += e.montant;
        }
      }
    }

    // Solde global = sum of balances of visible registers (this matches the cards display)
    const solde = cashRegisters.filter(r => r.view).reduce((acc, r) => acc + (r.balance || 0), 0);

    return { totalRecettesGlobal: totalRecettes, totalDepensesGlobal: totalDepenses, soldeFinalGlobal: solde };
  }, [allEntries, cashRegisters]);



  const handleRecalculate = async () => {
    setIsRecalculating(true);
    try {
      const res = await fetch('/api/cash-journal/recalculate', {
        method: 'POST',
      });

      if (res.ok) {
        toast.success("Recalcul des soldes effectué avec succès.");
        fetchData(year); // Refresh data after recalculation
      } else {
        const errorData = await res.json();
        toast.error(errorData.error || "Échec du recalcul des soldes.");
      }
    } catch (error) {
      console.error('Failed to recalculate cash journal:', error);
      toast.error("Une erreur est survenue lors du recalcul des soldes.");
    } finally {
      setIsRecalculating(false);
    }
  };

  const visibleRegisters = useMemo(() => {
    return cashRegisters.filter(r => r.view);
  }, [cashRegisters]);


  // Replace transfer libelle IDs with register names for display
  const getReadableLibelle = (libelle: string) => {
    try {
      // Matches patterns like: "Transfert vers caisse ID 5: ..." or "Transfert depuis caisse ID 3: ..."
      const re = /(Transfert (?:vers|depuis) caisse ID )([0-9]+)(: ?)(.*)/i;
      const m = libelle.match(re);
      if (m) {
        const id = parseInt(m[2], 10);
        const reg = cashRegisters.find(r => r.id === id);
        if (reg) {
          return `${m[1]}${reg.name}${m[3]}${m[4]}`;
        }
      }
    } catch {
      // ignore and return original
    }
    return libelle;
  };

  return (
    <div className="pt-8 ">
       <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl font-bold">Journal de Caisse</h1>
          <div>
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="border-gray-300 rounded-md shadow-sm p-2"
              title="Sélectionnez une année"
            >
              <option value="2030">2030</option>
              <option value="2029">2029</option>
              <option value="2028">2028</option>
              <option value="2027">2027</option>
              <option value="2026">2026</option>
              <option value="2025">2025</option>
              <option value="2024">2024</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {peut('finance.caisses') && (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="icon" title="Gérer la visibilité des caisses">
                <Eye className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56">
              <div className="space-y-2">
                <h4 className="font-medium leading-none mb-2">Visibilité des caisses</h4>
                {cashRegisters.map((register) => (
                  <div key={register.id} className="flex items-center justify-between py-1">
                    <span className="text-sm truncate mr-2">{register.name}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => toggleRegisterVisibility(register)}
                    >
                      {!register.view ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                ))}
                {cashRegisters.length === 0 && (
                  <p className="text-xs text-muted-foreground">Aucune caisse disponible</p>
                )}
              </div>
            </PopoverContent>
          </Popover>
          )}

          {peut('finance.recalculer') && (
          <Button
            onClick={handleRecalculate}
            loading={isRecalculating} disabled={isRecalculating}
            variant="outline"
            className="hidden"
          >
            <RefreshCcw
              className={cn(
                "mr-2 h-4 w-4 hidden",
                isRecalculating && "animate-spin"
              )}
            />
            {isRecalculating ? "Recalcul en cours..." : "Recalculer les soldes"}
          </Button>
          )}
          {(droitsCaisse.canSaisirCaisse || droitsCaisse.canPay || droitsCaisse.canPetiteDepense) && (
            <Button variant="outline" asChild title="Toutes les sorties de caisse rangées par catégorie">
              <Link href="/dashboard/rapports/depenses-categorie">
                <Tags className="mr-2 h-4 w-4" /> Dépenses par catégorie
              </Link>
            </Button>
          )}
          {peutSaisir && (
            <Button variant="outline" onClick={() => setDepenseHorsBudget(true)} title="Sortie de caisse sans campagne ni budget, saisie directe">
              <MinusCircle className="mr-2 h-4 w-4" /> Dépense hors budget
            </Button>
          )}
          <Button variant="outline" asChild title="Compter les caisses et clôturer les mois terminés">
            <Link href="/journal-caisse/controle">
              <Lock className="mr-2 h-4 w-4" /> Contrôle et clôture
            </Link>
          </Button>
          {peutAjouterOperation(droitsCaisse) ? (
            <NouvelleOperationCaisse
              droits={droitsCaisse}
              cashRegisters={visibleRegisters}
              selectedCashRegisterId={selectedCashRegisterId}
              onSuccess={() => fetchData(year)}
            />
          ) : (
            <p className="text-xs text-muted-foreground self-center max-w-[260px]">
              Consultation seule : les sorties d&apos;argent passent par le circuit budget.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 mb-4">
        <Card
          className={cn(
            "cursor-pointer hover:shadow-lg transition-shadow",
            selectedCashRegisterId === null && "border-2 border-primary"
          )}
          onClick={() => startTransition(() => setSelectedCashRegisterId(null))}
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Solde Global ({year})</CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {soldeFinalGlobal.toLocaleString("fr-FR")} FCFA
            </div>
            <div className="text-xs text-muted-foreground">
              <p>Recettes: {totalRecettesGlobal.toLocaleString("fr-FR")}</p>
              <p>Dépenses: {totalDepensesGlobal.toLocaleString("fr-FR")}</p>
            </div>
          </CardContent>
        </Card>
        {visibleRegisters.map((register) => (
          <CashRegisterCard
            key={register.id}
            register={register}
            entries={allEntries}
            isSelected={selectedCashRegisterId === register.id}
            onClick={() => startTransition(() => setSelectedCashRegisterId(register.id))}
            onHide={peutSaisir ? () => toggleRegisterVisibility(register) : undefined}
            onPayeurs={droitsCaisse.canPay || peut('finance.caisses') ? () => setPayeursCaisse({ id: register.id, name: register.name }) : undefined}
          />
        ))}
        {peut('finance.caisses') && (
        <Card
          className="cursor-pointer hover:shadow-lg transition-shadow flex items-center justify-center"
          onClick={() => setAddRegisterModalOpen(true)}
        >
          <CardContent className="flex flex-col items-center justify-center p-4">
            <Plus className="h-8 w-8 text-muted-foreground mb-2" />
            <p className="text-sm font-medium">Ajouter une caisse</p>
          </CardContent>
        </Card>
        )}
      </div>

      <OperationLibreDialog
        mode={depenseHorsBudget ? 'DEPENSE' : null}
        cashRegisters={visibleRegisters}
        selectedCashRegisterId={selectedCashRegisterId}
        onClose={() => setDepenseHorsBudget(false)}
        onSuccess={() => fetchData(year)}
      />

      <AnnulerEcritureDialog ecriture={aAnnuler} onClose={() => setAAnnuler(null)} onSuccess={() => fetchData(year)} />

      {dateCloture && (
        <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="h-4 w-4 shrink-0" /> Période clôturée jusqu&apos;au {new Date(dateCloture).toLocaleDateString('fr-FR', { timeZone: 'UTC' })} : les
          nouvelles opérations doivent être datées après ce jour.
        </p>
      )}

      <Card>
        <div className="px-4 py-2 flex flex-wrap items-center gap-4 text-sm">
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 bg-green-600 rounded-sm"></span>
              <span>Recette (vert)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 bg-red-600 rounded-sm"></span>
              <span>Dépense (rouge)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 bg-blue-600 rounded-sm"></span>
              <span>Approvisionnement (bleu)</span>
            </div>
            <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
              {recherche.trim() && (
                <span className="whitespace-nowrap text-xs text-muted-foreground">{sortedEntries.length} résultat(s)</span>
              )}
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Rechercher : libellé, caisse, catégorie, montant…"
                  className="h-9 pl-8 pr-8"
                  aria-label="Rechercher dans le journal de caisse"
                />
                {recherche && (
                  <button
                    type="button"
                    onClick={() => setRecherche('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    title="Effacer la recherche"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        <div className="relative">
          {isPending && (
            <div className="absolute inset-0 bg-background/50 backdrop-blur-sm flex items-center justify-center z-20">
              <RefreshCcw className="h-10 w-10 animate-spin text-primary" />
            </div>
          )}
          <div className="w-full overflow-x-auto overflow-y-auto max-h-[calc(100vh-250px)]">
          <Table className="min-w-[700px] w-full">
            <TableHeader className="sticky top-0 bg-background z-10">
              <TableRow>
                <TableHead>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      setSortOrder(sortOrder === "desc" ? "asc" : "desc")
                    }
                  >
                    ID
                    <ArrowUpDown className="ml-2 h-4 w-4" />
                  </Button>
                </TableHead>
                <TableHead>Date Opé. / Saisie</TableHead>
                <TableHead>Caisse</TableHead>
                <TableHead>Libellé</TableHead>
                <TableHead>Type / Catégorie</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead className="text-right">Solde</TableHead>
                <TableHead className="hidden md:table-cell">Fichier📄</TableHead>
                <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center">
                    Chargement...
                  </TableCell>
                </TableRow>
              ) : (
                sortedEntries.slice(0, nbAffiche).map((entry) => (
                  <TableRow key={entry.id} className={cn(estAnnulee(entry) && 'bg-muted/40 text-muted-foreground')}>
                    <TableCell>{entry.id}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex flex-col text-xs md:text-sm gap-0.5">
                        <span className="font-semibold" title="Date d'opération">
                          {new Date(entry.date_operation).toLocaleString("fr-FR")}
                        </span>
                        <span className="text-[10px] md:text-xs text-muted-foreground flex items-center gap-1" title="Date de saisie dans le système">
                          <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                          Saisie : {new Date(entry.createdAt).toLocaleString("fr-FR")}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[250px]">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <p className="truncate max-w-[150px] cursor-pointer">
                              {entry.cashRegister.name}
                            </p>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{entry.cashRegister.name}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </TableCell>
                    <TableCell>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <p className={cn('truncate max-w-[250px] cursor-pointer', entry.annulation && 'line-through')}>
                              {getReadableLibelle(entry.libelle)}
                            </p>
                          </TooltipTrigger>
                          <TooltipContent>
                            <p>{getReadableLibelle(entry.libelle)}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      {entry.annulation && (
                        <span className="mt-1 inline-block rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-700" title={entry.annulation.motifAnnulation ?? undefined}>
                          Annulée par l&apos;écriture n° {entry.annulation.id}
                        </span>
                      )}
                      {entry.ecritureAnnuleeId && (
                        <span className="mt-1 inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700" title={entry.motifAnnulation ?? undefined}>
                          Annule l&apos;écriture n° {entry.ecritureAnnuleeId}
                        </span>
                      )}
                      {entry.lotPaiement && <LotPaiementDetail lot={entry.lotPaiement} className="max-w-[420px]" />}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {entry.type === "RECETTE" ? (
                        entry.isApportDeCaisse ? "Apport de Caisse" : "Recette"
                      ) : (
                        <CategorieEcriture
                          ecriture={entry}
                          peutModifier={peutSaisir || droitsBudget.canPay}
                          onModifiee={(categorie) =>
                            setAllEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, categorie } : e)))
                          }
                        />
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {entry.type === "RECETTE" ? (
                        entry.isApportDeCaisse ? (
                          <span className="text-blue-600 font-bold">{`+${entry.montant.toLocaleString("fr-FR")} FCFA`}</span>
                        ) : (
                          <span className="text-green-600 font-bold">{`+${entry.montant.toLocaleString("fr-FR")} FCFA`}</span>
                        )
                      ) : entry.type === "DEPENSE" ? (
                        <span className="text-red-600 font-bold">{`-${entry.montant.toLocaleString("fr-FR")} FCFA`}</span>
                      ) : entry.type === "TRANSFERT" ? (
                        <span className="text-purple-600 font-bold">{`${entry.montant.toLocaleString("fr-FR")} FCFA`}</span>
                      ) : (
                        ''
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {entry.solde.toLocaleString("fr-FR")} FCFA
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {entry.attachments && entry.attachments.length > 0 ? (
                        <div className="flex flex-col">
                          {entry.attachments.map((att) => (
                            <a
                              key={att.id}
                              href={att.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-500 hover:underline truncate max-w-[120px]"
                            >
                              {att.fileName}
                            </a>
                          ))}
                        </div>
                      ) : (
                        peut('finance.justificatifs') ? (
                          <UploadAttachmentModal cashJournalId={entry.id} onUploadComplete={() => fetchData(year)} />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )
                      )}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Actions sur l'écriture ${entry.id}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-60">
                          {entry.type !== 'TRANSFERT' && (
                            <DropdownMenuItem asChild>
                              <a href={`/api/cash-journal/${entry.id}/piece`} target="_blank" rel="noopener noreferrer">
                                <FileText className="h-4 w-4" />
                                {entry.type === 'RECETTE' && entry.paiement?.type === 'PAIEMENT' ? 'Reçu du client (PDF)' : 'Pièce de caisse (PDF)'}
                              </a>
                            </DropdownMenuItem>
                          )}
                          {entry.paiement && (
                            <DropdownMenuItem asChild>
                              <Link href={`/facture/${entry.paiement.invoice.id}`}>
                                <Eye className="h-4 w-4" /> Ouvrir {entry.paiement.invoice.numero}
                              </Link>
                            </DropdownMenuItem>
                          )}
                          {entry.budgetDepense ? (
                            <DropdownMenuItem asChild>
                              <Link href={`/budget/demandes/${entry.budgetDepense.demandeBudgetId}`}>
                                <Wallet className="h-4 w-4" /> {estAnnulee(entry) ? 'Ouvrir le budget' : 'Annuler depuis le budget'}
                              </Link>
                            </DropdownMenuItem>
                          ) : (
                            peut('finance.annuler') &&
                            entry.type !== 'TRANSFERT' &&
                            !estAnnulee(entry) &&
                            !entry.lotPaiement &&
                            !entry.paiementCampTrack && (
                              <DropdownMenuItem
                                className="text-red-600"
                                onSelect={() => setAAnnuler({ id: entry.id, libelle: getReadableLibelle(entry.libelle), montant: entry.montant, type: entry.type })}
                              >
                                <Undo2 className="h-4 w-4" /> Annuler l&apos;écriture
                              </DropdownMenuItem>
                            )
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
              {!loading && recherche.trim() && sortedEntries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="py-6 text-center text-sm text-muted-foreground">
                    Aucune écriture ne correspond à « {recherche.trim()} » sur {year}.
                  </TableCell>
                </TableRow>
              )}
              {!loading && sortedEntries.length > nbAffiche && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center">
                    <div className="flex flex-wrap items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
                      <span>
                        {nbAffiche} écritures affichées sur {sortedEntries.length}
                      </span>
                      <Button variant="outline" size="sm" onClick={() => setNbAffiche((n) => n + LIGNES_PAR_TRANCHE)}>
                        Afficher {Math.min(LIGNES_PAR_TRANCHE, sortedEntries.length - nbAffiche)} de plus
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setNbAffiche(sortedEntries.length)}>
                        Tout afficher
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        </div>
      </Card>

      <AddCashRegisterModal open={addRegisterModalOpen} onOpenChange={setAddRegisterModalOpen} onRegisterAdded={() => fetchData(year)} />
      <PayeursCaisseDialog caisse={payeursCaisse} onClose={() => setPayeursCaisse(null)} />
    </div>
  );
}
