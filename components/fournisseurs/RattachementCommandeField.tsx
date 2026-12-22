'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Building2, Megaphone, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InvoiceCombobox, type InvoiceOption } from '@/components/InvoiceCombobox';
import type { LigneBudgetCommandeOption } from '@/components/fournisseurs/LigneBudgetCommandeField';
import { typeBudgetLabel } from '@/lib/budgetTypes';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { useDroits } from '@/components/DroitsProvider';
import { CampagneProformaDialog } from '@/components/proforma/CampagneProformaDialog';
import { enregistrerCampagneProforma } from '@/components/proforma/NomCampagne';
import { libelleCampagneProforma, type CampagneDeProforma } from '@/lib/campagneProforma';
import { montantsParLigneBudget } from '@/lib/commandeFournisseurLiasse';

export interface RattachementCommande {
  /** null = pas encore choisi. */
  campagne: boolean | null;
  proformaId: string;
  ligneBudgetId: string;
}

/** Part H.T. d'un produit du bon financée par une ligne de budget. */
export interface RepartitionBudget {
  ligneBudgetId: string;
  montantHT: number;
}

/** Un produit du bon, pour sa répartition entre lignes de budget (budgets absent : tout sur la ligne du bon). */
export interface ProduitARepartir {
  designation: string;
  montantHT: number;
  budgets?: RepartitionBudget[];
}

/**
 * Lignes de budget d'un produit telles qu'elles seront enregistrées : rien choisi → tout sur la ligne du
 * bon ; une seule ligne → tout le produit sur elle (son montant suit le prix du produit) ; plusieurs →
 * la répartition saisie.
 */
export function budgetsEffectifs(budgets: RepartitionBudget[] | undefined, ligneDuBon: string, montantHT: number): RepartitionBudget[] {
  if (!budgets || budgets.length === 0) return ligneDuBon ? [{ ligneBudgetId: ligneDuBon, montantHT }] : [];
  if (budgets.length === 1) return [{ ligneBudgetId: budgets[0].ligneBudgetId || ligneDuBon, montantHT }];
  return budgets;
}

/**
 * Répartition d'un produit à envoyer au serveur : absente si le produit est entièrement sur la ligne du
 * bon ; une seule autre ligne : tout le produit sur elle ; plusieurs : la répartition saisie.
 */
export function repartitionAEnvoyer(budgets: RepartitionBudget[] | undefined, ligneDuBon: string, montantHT: number) {
  const bs = budgetsEffectifs(budgets, ligneDuBon, montantHT);
  if (bs.length === 0 || (bs.length === 1 && bs[0].ligneBudgetId === ligneDuBon)) return undefined;
  return bs;
}

/** Répartition existante d'un produit (bon enregistré) → saisie : rien si tout est sur la ligne du bon. */
export function repartitionInitiale(
  budgets: { ligneBudgetId: string; montantHT: number | string }[] | undefined,
  ligneDuBon: string | null | undefined
): RepartitionBudget[] | undefined {
  const bs = (budgets ?? []).map((b) => ({ ligneBudgetId: b.ligneBudgetId, montantHT: Number(b.montantHT) }));
  if (bs.length === 0 || (bs.length === 1 && bs[0].ligneBudgetId === ligneDuBon)) return undefined;
  return bs;
}

/**
 * Ce que la colonne « Ligne de budget » du tableau des produits doit proposer. La colonne est TOUJOURS
 * affichée : sans ligne à proposer, `raison` dit pourquoi (budget pas encore choisi, proforma sans budget…).
 */
export interface LignesBudgetDuBon {
  lignes: LigneBudgetCommandeOption[];
  /** Ligne par défaut des produits sans choix propre ; vide tant qu'aucune ligne n'est choisie. */
  ligneDuBon: string;
  raison: string;
}

export const LIGNES_BUDGET_VIDES: LignesBudgetDuBon = { lignes: [], ligneDuBon: '', raison: 'Choisissez d’abord la campagne ou le budget, plus haut' };

interface Reponse {
  aBudget: boolean;
  budgets: { id: string; numero: string; statut: string; ouvert: boolean }[];
  lignes: LigneBudgetCommandeOption[];
}

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n)} F`;

/** Rattachement de départ d'un bon existant : campagne s'il a une proforma, hors campagne s'il a une ligne. */
export function rattachementInitial(c?: { proformaId?: string | null; ligneBudgetId?: string | null } | null): RattachementCommande {
  const proformaId = c?.proformaId ?? '';
  const ligneBudgetId = c?.ligneBudgetId ?? '';
  return { campagne: proformaId ? true : ligneBudgetId ? false : null, proformaId, ligneBudgetId };
}

/**
 * Rattachement obligatoire d'un bon de commande (même règle que le serveur,
 * refusRattachementCommande) :
 * - « Campagne » → la proforma, puis la ligne de SON budget s'il existe (obligatoire ; budget pas
 *   encore validé : le bon ne peut pas être émis). Proforma sans budget : validation directe par la
 *   direction depuis la fiche du bon.
 * - « Hors campagne » → un budget mensuel ou ponctuel validé, lié à une proforma ou non, puis sa ligne.
 * La ligne se choisit produit par produit, dans la colonne « Ligne de budget » (LigneBudgetProduitCell) :
 * la première choisie est proposée d'office aux autres produits.
 * Avec une ligne accordée, le bon est validé dès son enregistrement. `onEtat` reçoit ce qui manque
 * (message) ou null quand le rattachement est complet.
 */
export function RattachementCommandeField({
  valeur,
  onChange,
  invoices,
  montantNet,
  commandeId,
  onEtat,
  produits,
  onRepartitionProduit,
  onLignesBudget,
}: {
  valeur: RattachementCommande;
  onChange: (v: RattachementCommande) => void;
  invoices: InvoiceOption[];
  montantNet: number;
  /** Bon en cours de modification : son propre montant n'est pas compté comme déjà engagé. */
  commandeId?: string;
  onEtat: (message: string | null) => void;
  /**
   * Produits du bon : chacun peut être réparti entre plusieurs lignes du même budget (règle du
   * 2026-12-10). Sans `onRepartitionProduit`, pas de répartition proposée.
   */
  produits?: ProduitARepartir[];
  onRepartitionProduit?: (index: number, budgets: RepartitionBudget[] | undefined) => void;
  /**
   * Lignes du budget du bon proposées pour ses produits (colonne « Ligne de budget » du tableau des
   * produits, voir LigneBudgetProduitCell), dès que le budget est connu.
   */
  onLignesBudget?: (info: LignesBudgetDuBon) => void;
}) {
  const { campagne, proformaId, ligneBudgetId } = valeur;
  const [donnees, setDonnees] = useState<Reponse | null>(null);
  const [erreurChargement, setErreurChargement] = useState(false);
  const [budgetChoisi, setBudgetChoisi] = useState('');
  // Ligne d'un bon existant, conservée tant que son rattachement ne change pas (elle peut ne plus être proposée).
  const initial = useRef({ proformaId, ligneBudgetId });

  // Nom de campagne de la proforma choisie : à donner sur place s'il manque (anciennes proformas).
  const { peut } = useDroits();
  const [nommees, setNommees] = useState<Record<string, CampagneDeProforma>>({});
  const [nommerProforma, setNommerProforma] = useState(false);
  const listeProformas = useMemo(
    () => invoices.map((inv) => (nommees[inv.id] ? { ...inv, ...nommees[inv.id] } : inv)),
    [invoices, nommees]
  );
  const proformaChoisie = campagne === true && proformaId ? listeProformas.find((inv) => inv.id === proformaId) : undefined;
  const peutNommerProforma =
    (peut('proforma.valider') || peut('proforma.modifier')) && ['Valider', 'Payer', 'Solde'].includes(proformaChoisie?.statut ?? '');

  // Lignes proposées : celles du budget de la proforma (campagne) ou des budgets hors campagne.
  const doitCharger = campagne === false || (campagne === true && !!proformaId);
  useEffect(() => {
    if (!doitCharger) {
      setDonnees(null);
      return;
    }
    let annule = false;
    setDonnees(null);
    setErreurChargement(false);
    const qs = new URLSearchParams();
    if (campagne && proformaId) qs.set('proformaId', proformaId);
    if (commandeId) qs.set('commandeId', commandeId);
    fetch(`/api/fournisseurs/commandes/lignes-budget?${qs.toString()}`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((d: Reponse) => !annule && setDonnees(d))
      .catch(() => !annule && setErreurChargement(true));
    return () => {
      annule = true;
    };
  }, [doitCharger, campagne, proformaId, commandeId]);

  const budgetsHorsCampagne = useMemo(() => {
    const map = new Map<string, { id: string; numero: string; type: string; periode: string | null; proforma: string | null; nbLignes: number }>();
    for (const l of donnees?.lignes ?? []) {
      const b = map.get(l.budgetId) ?? { id: l.budgetId, numero: l.budgetNumero, type: l.budgetType, periode: l.budgetPeriode, proforma: l.budgetProforma, nbLignes: 0 };
      b.nbLignes += 1;
      map.set(l.budgetId, b);
    }
    return [...map.values()];
  }, [donnees]);

  // Hors campagne : le budget se déduit de la ligne déjà choisie.
  useEffect(() => {
    if (campagne !== false || !donnees || !ligneBudgetId) return;
    const l = donnees.lignes.find((x) => x.id === ligneBudgetId);
    if (l) setBudgetChoisi(l.budgetId);
  }, [campagne, donnees, ligneBudgetId]);

  // Ligne qui n'est plus proposée (rattachement changé) : on la retire.
  useEffect(() => {
    if (!donnees || !ligneBudgetId) return;
    const estInitiale = proformaId === initial.current.proformaId && ligneBudgetId === initial.current.ligneBudgetId;
    if (!estInitiale && !donnees.lignes.some((l) => l.id === ligneBudgetId)) onChange({ ...valeur, ligneBudgetId: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [donnees]);

  const lignesAffichees = campagne === false ? (donnees?.lignes ?? []).filter((l) => l.budgetId === budgetChoisi) : donnees?.lignes ?? [];
  const choisie = donnees?.lignes.find((l) => l.id === ligneBudgetId);
  const ligneHorsListe = !!ligneBudgetId && !!donnees && !choisie;
  const proformaDuBudget = campagne === false ? budgetsHorsCampagne.find((b) => b.id === budgetChoisi)?.proforma ?? null : null;
  const numeros = (donnees?.budgets ?? []).map((b) => b.numero).join(', ');
  const budgetFerme = campagne === true && !!donnees?.aBudget && !donnees.budgets.some((b) => b.ouvert);
  const directe = campagne === true && !!proformaId && !!donnees && !donnees.aBudget;
  // Lignes proposées aux produits : celles du budget de la ligne du bon, ou du budget choisi si aucune
  // ligne ne l'est encore (la première ligne choisie dans le tableau devient alors la ligne du bon).
  const lignesDuBudget = choisie
    ? (donnees?.lignes ?? []).filter((l) => l.budgetId === choisie.budgetId)
    : ligneHorsListe || budgetFerme || directe
      ? []
      : lignesAffichees;
  const aRepartition = (produits ?? []).some((p) => p.budgets && p.budgets.length > 0);
  // Lignes proposées aux produits, communiquées au formulaire (colonne du tableau des produits).
  const raison = directe
    ? 'Cette proforma n’a pas de budget'
    : budgetFerme
      ? 'Budget pas encore validé'
      : ligneHorsListe
        ? 'Ligne actuelle du bon (n’est plus proposée)'
        : campagne === null
          ? LIGNES_BUDGET_VIDES.raison
          : campagne && !proformaId
            ? 'Choisissez d’abord la proforma, plus haut'
            : !donnees
              ? (erreurChargement ? 'Budgets non chargés : réessayez' : 'Chargement…')
              : campagne === false && !budgetChoisi
                ? 'Choisissez d’abord le budget, plus haut'
                : 'Aucune ligne accordée sur ce budget';
  const cleLignes = `${choisie?.id ?? ''}|${lignesDuBudget.map((l) => `${l.id}:${l.reste}`).join(',')}|${raison}`;
  useEffect(() => {
    onLignesBudget?.({ lignes: lignesDuBudget, ligneDuBon: choisie?.id ?? '', raison });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleLignes]);
  // Montant net du bon sur chaque ligne de budget (TVA et AIB au prorata), comparé à ce qui reste à engager.
  const parLigne = useMemo(() => {
    if (!ligneBudgetId) return [];
    if (!produits || produits.length === 0 || !aRepartition) return [{ ligneBudgetId, montant: montantNet }];
    return montantsParLigneBudget(
      montantNet,
      produits.map((p) => ({ prixTotal: p.montantHT, budgets: budgetsEffectifs(p.budgets, ligneBudgetId, p.montantHT) }))
    );
  }, [ligneBudgetId, produits, aRepartition, montantNet]);
  const depassements = parLigne
    .map((pl) => ({ ...pl, ligne: donnees?.lignes.find((l) => l.id === pl.ligneBudgetId) }))
    .filter((pl) => pl.ligne && pl.montant > pl.ligne.reste + 0.5);
  const tropJuste = !!choisie && depassements.length > 0;
  // Produit dont la répartition n'est pas complète (somme ≠ son montant H.T., ligne ou montant manquant).
  const repartitionIncomplete = (produits ?? []).findIndex(
    (p) =>
      !!p.budgets &&
      p.budgets.length > 1 &&
      (p.budgets.some((b) => !b.ligneBudgetId || !(b.montantHT > 0)) ||
        Math.abs(p.budgets.reduce((s, b) => s + b.montantHT, 0) - p.montantHT) > 1 ||
        new Set(p.budgets.map((b) => b.ligneBudgetId)).size !== p.budgets.length)
  );

  // La ligne du bon change de budget (ou est retirée) : les répartitions faites sur l'ancien budget sont retirées.
  const budgetDuBon = choisie?.budgetId ?? null;
  const budgetPrecedent = useRef(budgetDuBon);
  useEffect(() => {
    if (!donnees) return;
    if (budgetPrecedent.current && budgetPrecedent.current !== budgetDuBon) {
      (produits ?? []).forEach((p, i) => p.budgets && onRepartitionProduit?.(i, undefined));
    }
    budgetPrecedent.current = budgetDuBon;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgetDuBon, donnees]);

  // Ce qui manque encore (même règle que le serveur) ; null = rattachement complet.
  const message = useMemo(() => {
    if (campagne === null) return 'Indiquez si le bon de commande est pour une campagne ou non.';
    if (campagne && !proformaId) return 'Choisissez la proforma de la campagne.';
    if (!donnees) return erreurChargement ? 'Impossible de charger les budgets : réessayez.' : 'Chargement des budgets…';
    if (budgetFerme) return `Le budget ${numeros} de cette proforma n'est pas encore validé : attendez sa validation pour émettre le bon.`;
    if (directe) return null;
    if (!ligneBudgetId) {
      if (campagne === false && !budgetChoisi) return 'Choisissez le budget qui finance le bon.';
      return 'Choisissez la ligne de budget de chaque produit (colonne « Ligne de budget » du tableau des produits).';
    }
    if (repartitionIncomplete >= 0) {
      const p = produits![repartitionIncomplete];
      return `Répartition du produit « ${p.designation || `n° ${repartitionIncomplete + 1}`} » : choisissez chaque ligne et des montants dont la somme fait ${fcfa(p.montantHT)} H.T.`;
    }
    if (tropJuste) {
      const d = depassements[0];
      return `Le bon dépasse ce qui reste à engager sur la ligne « ${d.ligne!.designation} » (${fcfa(d.montant)} pour ${fcfa(d.ligne!.reste)}) : réduisez le bon, répartissez-le autrement ou demandez un dépassement.`;
    }
    return null;
  }, [campagne, proformaId, donnees, erreurChargement, budgetFerme, directe, ligneBudgetId, budgetChoisi, tropJuste, numeros, repartitionIncomplete, produits, depassements]);

  useEffect(() => {
    onEtat(message);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message]);

  const changerCampagne = (v: boolean) => {
    if (v === campagne) return;
    setBudgetChoisi('');
    onChange({ campagne: v, proformaId: '', ligneBudgetId: '' });
  };

  return (
    <div className="space-y-3 rounded-md border p-4">
      <div className="space-y-1.5">
        <Label>Ce bon de commande est-il pour une campagne ? *</Label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup">
          {[
            { v: true, titre: 'Campagne', sous: 'Lié à la proforma du client', icon: Megaphone },
            { v: false, titre: 'Hors campagne', sous: 'Budget mensuel ou ponctuel', icon: Building2 },
          ].map((o) => (
            <button
              key={o.titre}
              type="button"
              role="radio"
              aria-checked={campagne === o.v}
              onClick={() => changerCampagne(o.v)}
              className={cn(
                'flex items-center gap-3 rounded-md border p-3 text-left transition-colors',
                campagne === o.v ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50'
              )}
            >
              <o.icon className={cn('h-5 w-5 shrink-0', campagne === o.v ? 'text-primary' : 'text-muted-foreground')} />
              <span>
                <span className="block text-sm font-semibold">{o.titre}</span>
                <span className="block text-[11px] text-muted-foreground">{o.sous}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {campagne === true && (
        <div className="space-y-1.5">
          <Label>Proforma de la campagne *</Label>
          <InvoiceCombobox
            invoices={listeProformas}
            value={proformaId}
            placeholder="Choisir la proforma de la campagne"
            onChange={(id) => onChange({ ...valeur, proformaId: id, ligneBudgetId: '' })}
          />
          {proformaChoisie && !proformaChoisie.nomCampagne && (
            <p className="rounded-md border border-dashed border-fuchsia-300 bg-fuchsia-50/60 px-3 py-2 text-xs text-fuchsia-900">
              Cette proforma n&apos;a pas encore de nom de campagne.{' '}
              {peutNommerProforma ? (
                <button type="button" className="font-medium underline" onClick={() => setNommerProforma(true)}>
                  Lui donner un nom
                </button>
              ) : (
                'Demandez à la personne qui l’a validée de le lui donner depuis sa fiche.'
              )}
            </p>
          )}
          {proformaChoisie?.nomCampagne && (
            <p className="truncate text-xs text-fuchsia-700" title={libelleCampagneProforma(proformaChoisie)}>
              Campagne : <span className="font-medium">{libelleCampagneProforma(proformaChoisie)}</span>
            </p>
          )}
          <p className="text-[11px] text-muted-foreground">Une seule proforma par bon de commande : validée, payée ou soldée.</p>
          <CampagneProformaDialog
            open={nommerProforma}
            onOpenChange={setNommerProforma}
            proforma={proformaChoisie ?? null}
            mode="CORRECTION"
            onConfirmer={async (saisie) => {
              if (!proformaChoisie) return;
              const maj = await enregistrerCampagneProforma<CampagneDeProforma>(proformaChoisie.id, saisie);
              setNommees((prev) => ({
                ...prev,
                [proformaChoisie.id]: { nomCampagne: maj.nomCampagne, servicesCampagne: maj.servicesCampagne },
              }));
              toast.success('Nom de campagne enregistré sur la proforma.');
              setNommerProforma(false);
            }}
          />
        </div>
      )}

      {erreurChargement && <p className="text-xs text-destructive">Impossible de charger les budgets.</p>}
      {doitCharger && !donnees && !erreurChargement && <p className="text-xs text-muted-foreground">Chargement des budgets…</p>}

      {budgetFerme && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
          Cette proforma a un budget ({numeros}) qui n&apos;est pas encore validé : le bon de commande ne peut pas être émis tant que la
          Direction ne l&apos;a pas validé.
        </div>
      )}

      {directe && (
        <div className="rounded-md border border-blue-200 bg-blue-50 p-2 text-xs text-blue-800">
          Cette proforma n&apos;a pas de budget : le bon reste en brouillon et la <strong>direction le valide directement</strong> depuis sa fiche.
          Le scan du bon signé restera à joindre avant tout paiement.
        </div>
      )}

      {campagne === false && donnees && (
        budgetsHorsCampagne.length === 0 && !ligneHorsListe ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
            Aucun budget mensuel ou ponctuel validé n&apos;a de ligne accordée : faites-en d&apos;abord valider un.
          </p>
        ) : (
          <div className="space-y-1.5">
            <Label>Budget *</Label>
            <Select
              value={budgetChoisi}
              onValueChange={(id) => {
                setBudgetChoisi(id);
                onChange({ ...valeur, ligneBudgetId: '' });
              }}
            >
              <SelectTrigger><SelectValue placeholder="Choisir le budget" /></SelectTrigger>
              <SelectContent>
                {budgetsHorsCampagne.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.numero} · {typeBudgetLabel(b.type)}
                    {b.periode ? ` · ${format(new Date(b.periode), 'MMMM yyyy', { locale: fr })}` : ''}
                    {b.proforma ? ` · proforma ${b.proforma}` : ''} · {b.nbLignes} ligne(s)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {proformaDuBudget && (
              <p className="text-xs text-muted-foreground">
                Ce budget est lié à la proforma {proformaDuBudget} : les paiements du bon y seront aussi enregistrés en dépense.
              </p>
            )}
          </div>
        )
      )}

      {/* Ancien bon dont la ligne n'est plus proposée : la seule situation où la ligne du bon se change ici. */}
      {ligneHorsListe && !budgetFerme && !directe && (
        <div className="space-y-1.5">
          <Label>Ligne de budget actuelle du bon</Label>
          <Select value={ligneBudgetId} onValueChange={(id) => onChange({ ...valeur, ligneBudgetId: id })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ligneBudgetId}>Ligne actuelle (n&apos;est plus proposée)</SelectItem>
              {lignesAffichees.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {campagne ? `${l.budgetNumero} — ` : ''}{l.designation} · reste à engager {fcfa(l.reste)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {donnees && !budgetFerme && !directe && !ligneHorsListe && (campagne === true || budgetChoisi) && (
        lignesDuBudget.length === 0 ? (
          <p className="text-xs text-destructive">Aucune ligne accordée n&apos;est ouverte sur ce budget.</p>
        ) : (
          <p className="rounded-md bg-blue-50 px-2 py-1.5 text-xs text-blue-900">
            {campagne && numeros ? <>Budget {numeros}. </> : null}
            Choisissez la ou les lignes de budget de chaque produit dans la colonne <strong>« Ligne de budget »</strong> des produits, plus bas.
          </p>
        )
      )}

      {choisie && (
        <div className="space-y-1 rounded-md border border-dashed px-2 py-1.5 text-xs text-muted-foreground">
          <p>Montant net du bon par ligne de budget :</p>
          <ul className="space-y-0.5">
            {parLigne.map((pl) => {
              const l = donnees?.lignes.find((x) => x.id === pl.ligneBudgetId);
              const depasse = !!l && pl.montant > l.reste + 0.5;
              return (
                <li key={pl.ligneBudgetId} className={cn(depasse && 'font-medium text-destructive')}>
                  {l?.designation ?? 'ligne à choisir'} : {fcfa(pl.montant)}
                  {l ? ` (reste à engager ${fcfa(l.reste)}${depasse ? ' : dépassé' : ''})` : ''}
                </li>
              );
            })}
          </ul>
          <p>
            {tropJuste ? (
              <span className="text-destructive">Réduisez le bon, répartissez-le autrement ou demandez un dépassement.</span>
            ) : (
              <>
                Le bon sera <strong>validé dès son enregistrement</strong> ; joignez ensuite le scan du bon signé (aucun paiement sans lui).
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Ligne(s) de budget d'un produit du bon (colonne « Ligne de budget » du tableau des produits) : une
 * ligne du budget du bon (par défaut, celle du bon), ou « Répartir sur plusieurs lignes » avec le montant
 * H.T. pris sur chacune (somme = total du produit). Aucune ligne encore choisie pour le bon : la première
 * choisie ici devient sa ligne par défaut (`onLigneDuBon`).
 */
export function LigneBudgetProduitCell({
  info,
  montantHT,
  budgets,
  onChange,
  onLigneDuBon,
}: {
  info: LignesBudgetDuBon;
  montantHT: number;
  budgets?: RepartitionBudget[];
  onChange: (budgets: RepartitionBudget[] | undefined) => void;
  onLigneDuBon: (ligneBudgetId: string) => void;
}) {
  const { lignes, ligneDuBon, raison } = info;
  if (lignes.length === 0) return <span className="block min-w-[140px] text-xs italic text-muted-foreground">{raison}</span>;
  const bs = budgets ?? [];
  if (bs.length <= 1) {
    const actuelle = bs[0]?.ligneBudgetId || ligneDuBon;
    return (
      <div className="min-w-[190px] space-y-1">
        <Select
          value={actuelle}
          onValueChange={(v) => {
            if (!ligneDuBon) onLigneDuBon(v);
            onChange(!ligneDuBon || v === ligneDuBon ? undefined : [{ ligneBudgetId: v, montantHT }]);
          }}
        >
          <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Choisir la ligne" /></SelectTrigger>
          <SelectContent>
            {lignes.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.designation} · reste {fcfa(l.reste)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {lignes.length > 1 ? (
          <button
            type="button"
            className="flex items-center text-[11px] font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => onChange([{ ligneBudgetId: actuelle, montantHT }, { ligneBudgetId: '', montantHT: 0 }])}
          >
            <Plus className="mr-1 h-3 w-3" /> Répartir sur plusieurs lignes
          </button>
        ) : (
          <p className="text-[11px] text-muted-foreground">Ce budget n&apos;a qu&apos;une ligne accordée.</p>
        )}
      </div>
    );
  }
  const somme = bs.reduce((s, b) => s + (b.montantHT || 0), 0);
  const resteARepartir = Math.round((montantHT - somme) * 100) / 100;
  const modifier = (k: number, maj: Partial<RepartitionBudget>) => onChange(bs.map((b, j) => (j === k ? { ...b, ...maj } : b)));
  return (
    <div className="min-w-[270px] space-y-1">
      {bs.map((b, k) => (
        <div key={k} className="flex items-center gap-1">
          <Select
            value={b.ligneBudgetId}
            onValueChange={(id) => {
              if (!ligneDuBon) onLigneDuBon(id);
              modifier(k, { ligneBudgetId: id });
            }}
          >
            <SelectTrigger className="h-8 flex-1 text-xs"><SelectValue placeholder="Ligne" /></SelectTrigger>
            <SelectContent>
              {lignes.map((l) => (
                <SelectItem key={l.id} value={l.id} disabled={bs.some((x, j) => j !== k && x.ligneBudgetId === l.id)}>
                  {l.designation} · reste {fcfa(l.reste)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="number"
            min={0}
            step="1"
            className="h-8 w-24 text-xs"
            value={b.montantHT || ''}
            placeholder="H.T."
            onChange={(e) => modifier(k, { montantHT: Number(e.target.value) || 0 })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-7"
            title="Retirer cette ligne"
            onClick={() => onChange(bs.length > 2 ? bs.filter((_, j) => j !== k) : [{ ...bs[1 - k], montantHT }])}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-[11px]"
          disabled={bs.length >= lignes.length}
          onClick={() => onChange([...bs, { ligneBudgetId: '', montantHT: resteARepartir > 0 ? resteARepartir : 0 }])}
        >
          <Plus className="mr-1 h-3 w-3" /> Ligne
        </Button>
        <span className={cn('text-[11px]', Math.abs(resteARepartir) > 1 ? 'text-destructive' : 'text-green-700')}>
          {Math.abs(resteARepartir) > 1
            ? resteARepartir > 0
              ? `Reste ${fcfa(resteARepartir)} à répartir`
              : `${fcfa(-resteARepartir)} de trop`
            : 'Répartition complète'}
        </span>
      </div>
    </div>
  );
}
