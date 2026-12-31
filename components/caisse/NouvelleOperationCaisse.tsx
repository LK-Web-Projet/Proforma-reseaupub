'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, Loader2, Briefcase, FileText, Landmark, PiggyBank, Plus, Receipt, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InvoiceCombobox, type InvoiceOption } from '@/components/InvoiceCombobox';
import { BudgetDepenseDialog, type BudgetDepenseDialogLigne, type CommandeDeLigne, type FacturePrestataire } from '@/components/budget/BudgetDepenseDialog';
import { ChoixLigneBudgetDialog, type BudgetDepenseOption } from '@/components/depenses/ChoixLigneBudgetDialog';
import { EncaissementClientDialog } from '@/components/caisse/EncaissementClientDialog';
import { DepenseCampagneDialog } from '@/components/caisse/DepenseCampagneDialog';
import { OperationLibreDialog, type ModeOperationLibre } from '@/components/caisse/OperationLibreDialog';
import { ListeAPayer, useAPayer } from '@/components/caisse/APayer';
import { PayerFactureDialog, type CiblePaiement } from '@/components/fournisseurs/PayerFactureDialog';
import { cn } from '@/lib/utils';

/** Droits de la personne connectée (le serveur reste juge ; ceci ne fait que proposer les bons choix). */
export interface DroitsCaisse {
  /** « Saisir au journal de caisse » : apport, autre recette, dépense hors budget, transfert, campagne sans budget. */
  canSaisirCaisse: boolean;
  /** « Enregistrer les dépenses de budget » (comptable). */
  canPay: boolean;
  /** Petites dépenses (accueil) : sur une ligne de budget, en espèces, plafonnées. */
  canPetiteDepense: boolean;
  plafondPetiteDepense: number;
  /** « Enregistrer un encaissement » (page Proforma). */
  peutEncaisser: boolean;
}

export function peutAjouterOperation(d: DroitsCaisse) {
  return d.canSaisirCaisse || d.canPay || d.canPetiteDepense || d.peutEncaisser;
}

type Etape = 'CHOIX' | 'CAMPAGNE' | 'PROFORMA' | 'BUDGET' | 'A_PAYER';

interface CaisseOption {
  id: number;
  name: string;
  balance: number;
}

/**
 * Journal de caisse, point d'entrée unique des opérations : une fenêtre guidée qui pose les bonnes
 * questions puis ouvre la saisie qui convient — toujours la même opération que depuis les autres
 * écrans (fiche proforma, fiche budget), donc les mêmes contrôles et aucun doublon :
 * - Recette : encaissement d'un client (proforma + facture normalisée), apport, autre recette ;
 * - Dépense : campagne (proforma avec budget → ligne ; sans budget → dépense directe), budget hors
 *   campagne (ligne), ou dépense hors budget (catégorie obligatoire) ;
 * - Payer une facture de prestataire ou verser une avance sur un bon de commande ;
 * - Transfert entre caisses.
 */
export function NouvelleOperationCaisse({
  droits,
  cashRegisters,
  selectedCashRegisterId,
  onSuccess,
}: {
  droits: DroitsCaisse;
  cashRegisters: CaisseOption[];
  selectedCashRegisterId: number | null;
  onSuccess: () => void;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [etape, setEtape] = useState<Etape>('CHOIX');
  const [proformas, setProformas] = useState<InvoiceOption[]>([]);
  const [proformaId, setProformaId] = useState('');
  const [chargement, setChargement] = useState(false);

  // Saisies ouvertes à la fin du parcours.
  const [encaissement, setEncaissement] = useState(false);
  const [paiementPrestataire, setPaiementPrestataire] = useState<CiblePaiement | null>(null);
  const aPayer = useAPayer(ouvert && etape === 'A_PAYER');
  const [operationLibre, setOperationLibre] = useState<ModeOperationLibre | null>(null);
  const [depenseCampagne, setDepenseCampagne] = useState<{ invoice: { id: string; numero: string; objet: string }; commandes: CommandeDeLigne[] } | null>(null);
  const [choixLigne, setChoixLigne] = useState<{ budgets: BudgetDepenseOption[]; facturesPrestataires: FacturePrestataire[]; proforma: InvoiceOption | null } | null>(null);
  const [depenseBudget, setDepenseBudget] = useState<{
    demandeId: string;
    typeBudget?: string;
    modePaiement: string | null;
    ligne: BudgetDepenseDialogLigne;
    proforma: InvoiceOption | null;
  } | null>(null);

  // Proforma imputée par la dépense de budget (liste stable : la fenêtre se remet à zéro si elle change).
  const proformaDepense = depenseBudget?.proforma ?? null;
  const proformasDepense = useMemo(
    () => (proformaDepense ? [{ id: proformaDepense.id, numero: proformaDepense.numero, objet: proformaDepense.objet }] : []),
    [proformaDepense]
  );

  const peutDepenserBudget = droits.canPay || droits.canPetiteDepense;
  const plafondPetite = !droits.canPay && droits.canPetiteDepense ? droits.plafondPetiteDepense : null;

  const ouvrir = () => {
    setEtape('CHOIX');
    setProformaId('');
    setOuvert(true);
  };

  // Liste des proformas (choix de la campagne d'une dépense), chargée à la première demande.
  useEffect(() => {
    if (etape !== 'PROFORMA' || proformas.length > 0) return;
    fetch('/api/factures?choix=1')
      .then((res) => (res.ok ? res.json() : []))
      .then((liste: (InvoiceOption & { statut?: string })[]) =>
        setProformas(
          (Array.isArray(liste) ? liste : [])
            .filter((p) => p.statut !== 'Annuler')
            .map((p) => ({ id: p.id, numero: p.numero, objet: p.objet, client: p.client ? { nom: p.client.nom } : null }))
        )
      )
      .catch(() => setProformas([]));
  }, [etape, proformas.length]);

  const fermerEtLancer = (lancer: () => void) => {
    setOuvert(false);
    lancer();
  };

  // Dépense d'une campagne : selon que sa proforma a un budget ou non.
  const continuerCampagne = async () => {
    const proforma = proformas.find((p) => p.id === proformaId);
    if (!proforma) return void toast.error('Choisissez la proforma de la campagne.');
    setChargement(true);
    try {
      const res = await fetch(`/api/factures/${proforma.id}/lignes-depense`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error ?? 'Impossible de préparer la dépense.');
      if (data.aBudget) {
        if (!peutDepenserBudget) {
          return void toast.error("Cette campagne a un budget : ses dépenses sont enregistrées par le comptable (droit « Enregistrer les dépenses de budget »).");
        }
        fermerEtLancer(() => setChoixLigne({ budgets: data.budgets, facturesPrestataires: data.facturesPrestataires ?? [], proforma }));
        return;
      }
      if (!droits.canSaisirCaisse) {
        return void toast.error('Campagne sans budget : la dépense directe demande le droit « Saisir au journal de caisse ».');
      }
      fermerEtLancer(() => setDepenseCampagne({ invoice: { id: proforma.id, numero: proforma.numero, objet: proforma.objet }, commandes: data.commandesSansBudget ?? [] }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Impossible de préparer la dépense.');
    } finally {
      setChargement(false);
    }
  };

  // Dépense sur un budget hors campagne (mensuel, ponctuel…).
  const choisirBudgetHorsCampagne = async () => {
    setChargement(true);
    try {
      const res = await fetch('/api/cash-journal/budgets-depense');
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error ?? 'Impossible de charger les budgets.');
      fermerEtLancer(() => setChoixLigne({ budgets: data.budgets, facturesPrestataires: data.facturesPrestataires ?? [], proforma: null }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Impossible de charger les budgets.');
    } finally {
      setChargement(false);
    }
  };

  const titreEtape: Record<Etape, string> = {
    CHOIX: 'Nouvelle opération',
    CAMPAGNE: 'Dépense : pour une campagne ?',
    PROFORMA: 'Dépense : quelle campagne ?',
    BUDGET: 'Dépense : sur un budget ?',
    A_PAYER: 'Payer un prestataire',
  };

  return (
    <>
      <Button onClick={ouvrir}>
        <Plus className="mr-2 h-4 w-4" /> Nouvelle opération
      </Button>

      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{titreEtape[etape]}</DialogTitle>
            <DialogDescription>
              {etape === 'CHOIX'
                ? 'Choisissez le type d’opération : la caisse, la proforma, le budget et la facture concernés sont mis à jour ensemble.'
                : 'Répondez à la question : la bonne saisie s’ouvre ensuite.'}
            </DialogDescription>
          </DialogHeader>

          <DialogBody>
          {etape === 'CHOIX' && (
            <div className="space-y-5">
              <Groupe titre="Recette" couleur="text-green-700">
                <Choix
                  icone={TrendingUp}
                  titre="Encaissement d’un client"
                  texte="Paiement d’une proforma (total, acompte, tranche, solde) avec sa facture normalisée."
                  actif={droits.peutEncaisser}
                  refus="Droit « Enregistrer un encaissement » requis."
                  onClick={() => fermerEtLancer(() => setEncaissement(true))}
                />
                <Choix
                  icone={PiggyBank}
                  titre="Apport de caisse"
                  texte="Approvisionnement de la caisse."
                  actif={droits.canSaisirCaisse}
                  refus="Droit « Saisir au journal de caisse » requis."
                  onClick={() => fermerEtLancer(() => setOperationLibre('APPORT'))}
                />
                <Choix
                  icone={Receipt}
                  titre="Autre recette"
                  texte="Remboursement, divers…"
                  actif={droits.canSaisirCaisse}
                  refus="Droit « Saisir au journal de caisse » requis."
                  onClick={() => fermerEtLancer(() => setOperationLibre('RECETTE'))}
                />
              </Groupe>
              <Groupe titre="Dépense" couleur="text-red-700">
                <Choix
                  icone={TrendingDown}
                  titre="Dépense"
                  texte="Pour une campagne, sur un budget, ou hors budget."
                  actif={peutDepenserBudget || droits.canSaisirCaisse}
                  refus="Droit « Enregistrer les dépenses de budget » ou « Saisir au journal de caisse » requis."
                  onClick={() => setEtape('CAMPAGNE')}
                />
                <Choix
                  icone={FileText}
                  titre="Payer une facture ou verser une avance"
                  texte="Facture de prestataire ou avance sur bon de commande : caisse, budget, proforma et statut de la facture mis à jour."
                  actif={droits.canPay}
                  refus="Droit « Enregistrer les dépenses de budget » requis."
                  onClick={() => setEtape('A_PAYER')}
                />
              </Groupe>
              <Groupe titre="Entre caisses" couleur="text-blue-700">
                <Choix
                  icone={ArrowLeftRight}
                  titre="Transfert"
                  texte="D’une caisse à une autre."
                  actif={droits.canSaisirCaisse}
                  refus="Droit « Saisir au journal de caisse » requis."
                  onClick={() => fermerEtLancer(() => setOperationLibre('TRANSFERT'))}
                />
              </Groupe>
            </div>
          )}

          {etape === 'CAMPAGNE' && (
            <div className="space-y-4">
              <p className="text-sm">Cette dépense est-elle faite pour une campagne (une proforma) ?</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Choix icone={Briefcase} titre="Oui, pour une campagne" texte="Je choisis la proforma." actif onClick={() => setEtape('PROFORMA')} />
                <Choix icone={Wallet} titre="Non" texte="Budget mensuel, ponctuel, ou dépense hors budget." actif onClick={() => setEtape('BUDGET')} />
              </div>
              <Retour onClick={() => setEtape('CHOIX')} />
            </div>
          )}

          {etape === 'PROFORMA' && (
            <div className="space-y-4">
              <p className="text-sm">
                Choisissez la proforma de la campagne. Si elle a un budget, vous choisirez ensuite la ligne de budget ; sinon, la dépense est imputée
                directement à la proforma.
              </p>
              <InvoiceCombobox
                invoices={proformas}
                value={proformaId}
                onChange={setProformaId}
                placeholder={proformas.length === 0 ? 'Chargement…' : 'Choisir la proforma (numéro, objet, client)'}
              />
              <div className="flex justify-between">
                <Retour onClick={() => setEtape('CAMPAGNE')} />
                <Button onClick={continuerCampagne} loading={chargement} disabled={!proformaId || chargement}>
                  Continuer
                </Button>
              </div>
            </div>
          )}

          {etape === 'A_PAYER' && (
            <div className="space-y-4">
              <p className="text-sm">
                Choisissez la facture à payer (en retard en premier) ou le bon de commande sur lequel verser une avance. Le budget n&apos;est jamais
                choisi ici : il découle du rattachement de la facture ou du bon.
              </p>
              {aPayer.chargement && !aPayer.donnees && <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />}
              {aPayer.erreur && <p className="text-sm text-red-700">{aPayer.erreur}</p>}
              {aPayer.donnees && <ListeAPayer donnees={aPayer.donnees} onPayer={(c) => fermerEtLancer(() => setPaiementPrestataire(c))} />}
              <Retour onClick={() => setEtape('CHOIX')} />
            </div>
          )}

          {etape === 'BUDGET' && (
            <div className="space-y-4">
              <p className="text-sm">Cette dépense est-elle prévue sur un budget validé (mensuel, ponctuel…) ?</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Choix
                  icone={Landmark}
                  titre="Oui, sur un budget"
                  texte="Je choisis le budget puis la ligne : la catégorie vient de la ligne."
                  actif={peutDepenserBudget && !chargement}
                  refus="Droit « Enregistrer les dépenses de budget » requis."
                  onClick={choisirBudgetHorsCampagne}
                />
                <Choix
                  icone={Wallet}
                  titre="Non, hors budget"
                  texte="Dépense libre : je choisis sa catégorie."
                  actif={droits.canSaisirCaisse}
                  refus="Droit « Saisir au journal de caisse » requis."
                  onClick={() => fermerEtLancer(() => setOperationLibre('DEPENSE'))}
                />
              </div>
              <Retour onClick={() => setEtape('CAMPAGNE')} />
            </div>
          )}
          </DialogBody>
        </DialogContent>
      </Dialog>

      <PayerFactureDialog
        cible={paiementPrestataire}
        open={!!paiementPrestataire}
        onClose={() => setPaiementPrestataire(null)}
        onPaye={onSuccess}
        depuisCaisse
      />

      <EncaissementClientDialog open={encaissement} onClose={() => setEncaissement(false)} onSuccess={onSuccess} depuisCaisse />

      <OperationLibreDialog
        mode={operationLibre}
        cashRegisters={cashRegisters}
        selectedCashRegisterId={selectedCashRegisterId}
        onClose={() => setOperationLibre(null)}
        onSuccess={onSuccess}
      />

      <DepenseCampagneDialog
        invoice={depenseCampagne?.invoice ?? null}
        commandesSansBudget={depenseCampagne?.commandes ?? []}
        onClose={() => setDepenseCampagne(null)}
        onSuccess={onSuccess}
        depuisCaisse
      />

      <ChoixLigneBudgetDialog
        open={!!choixLigne}
        budgets={choixLigne?.budgets ?? []}
        description={
          choixLigne?.proforma
            ? `Campagne ${choixLigne.proforma.numero} : la dépense est enregistrée sur une ligne accordée de son budget (caisse, budget et proforma mis à jour ensemble).`
            : 'Budgets validés hors campagne : choisissez la ligne payée. La catégorie de la dépense est celle de la ligne.'
        }
        onClose={() => setChoixLigne(null)}
        onChoisir={(b, l) => {
          const c = choixLigne;
          setChoixLigne(null);
          setDepenseBudget({
            demandeId: b.id,
            typeBudget: b.type,
            modePaiement: b.modePaiement,
            proforma: c?.proforma ?? null,
            ligne: {
              id: l.id,
              designation: `${l.designation} (budget ${b.numero})`,
              reste: l.reste,
              modePaiement: l.modePaiement,
              commandes: l.commandes,
              facturesPrestataires: (c?.facturesPrestataires ?? []).filter((f) => !f.ligneBudgetId || f.ligneBudgetId === l.id),
            },
          });
        }}
      />

      <BudgetDepenseDialog
        demandeId={depenseBudget?.demandeId ?? ''}
        ligne={depenseBudget?.ligne ?? null}
        proformas={proformasDepense}
        defaultModePaiement={depenseBudget?.modePaiement ?? 'VIREMENT'}
        depuisCaisse
        plafondPetiteDepense={plafondPetite}
        typeBudget={depenseBudget?.typeBudget}
        onClose={() => setDepenseBudget(null)}
        onSuccess={onSuccess}
      />
    </>
  );
}

function Groupe({ titre, couleur, children }: { titre: string; couleur: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className={cn('text-xs font-bold uppercase tracking-wide', couleur)}>{titre}</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{children}</div>
    </div>
  );
}

function Choix({
  icone: Icone,
  titre,
  texte,
  actif,
  refus,
  onClick,
}: {
  icone: React.ElementType;
  titre: string;
  texte: string;
  actif: boolean;
  refus?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={actif ? onClick : undefined}
      disabled={!actif}
      title={!actif ? refus : undefined}
      className={cn(
        'flex h-full flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors',
        actif ? 'hover:border-primary hover:bg-primary/5' : 'cursor-not-allowed opacity-50'
      )}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Icone className="h-4 w-4" /> {titre}
      </span>
      <span className="text-xs text-muted-foreground">{actif ? texte : refus ?? texte}</span>
    </button>
  );
}

function Retour({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="sm" onClick={onClick}>
      <ArrowLeft className="mr-1 h-4 w-4" /> Retour
    </Button>
  );
}
