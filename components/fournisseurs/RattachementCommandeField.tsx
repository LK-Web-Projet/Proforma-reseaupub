'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Building2, Megaphone, Plus, Split, X } from 'lucide-react';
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
 * Répartition saisie d'un produit, à envoyer au serveur : absente si le produit est entièrement sur la
 * ligne du bon (aucune répartition, ou une seule ligne qui est celle du bon).
 */
export function repartitionAEnvoyer(budgets: RepartitionBudget[] | undefined, ligneDuBon: string) {
  if (!budgets || budgets.length === 0) return undefined;
  if (budgets.length === 1 && budgets[0].ligneBudgetId === ligneDuBon) return undefined;
  return budgets;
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
  // Lignes proposées pour répartir les produits : celles du budget de la ligne du bon.
  const lignesDuBudget = choisie ? (donnees?.lignes ?? []).filter((l) => l.budgetId === choisie.budgetId) : [];
  const repartitionPossible = !!onRepartitionProduit && !!produits && produits.length > 0 && !!choisie && lignesDuBudget.length > 1;
  const produitsRepartis = (produits ?? []).map((p) => (p.budgets && p.budgets.length > 0 ? p.budgets : null));
  const aRepartition = produitsRepartis.some(Boolean);
  // Montant net du bon sur chaque ligne de budget (TVA et AIB au prorata), comparé à ce qui reste à engager.
  const parLigne = useMemo(() => {
    if (!ligneBudgetId) return [];
    if (!produits || produits.length === 0 || !aRepartition) return [{ ligneBudgetId, montant: montantNet }];
    return montantsParLigneBudget(
      montantNet,
      produits.map((p) => ({ prixTotal: p.montantHT, budgets: p.budgets && p.budgets.length > 0 ? p.budgets : [{ ligneBudgetId, montantHT: p.montantHT }] }))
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
      p.budgets.length > 0 &&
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
    if (!ligneBudgetId) return campagne ? `Choisissez la ligne du budget ${numeros} qui finance le bon.` : 'Choisissez le budget, puis la ligne qui finance le bon.';
    if (repartitionIncomplete >= 0) {
      const p = produits![repartitionIncomplete];
      return `Répartition du produit « ${p.designation || `n° ${repartitionIncomplete + 1}`} » : choisissez chaque ligne et des montants dont la somme fait ${fcfa(p.montantHT)} H.T.`;
    }
    if (tropJuste) {
      const d = depassements[0];
      return `Le bon dépasse ce qui reste à engager sur la ligne « ${d.ligne!.designation} » (${fcfa(d.montant)} pour ${fcfa(d.ligne!.reste)}) : réduisez le bon, répartissez-le autrement ou demandez un dépassement.`;
    }
    return null;
  }, [campagne, proformaId, donnees, erreurChargement, budgetFerme, directe, ligneBudgetId, tropJuste, numeros, repartitionIncomplete, produits, depassements]);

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

      {donnees && !budgetFerme && !directe && (campagne === true || budgetChoisi || ligneHorsListe) && (
        <div className="space-y-1.5">
          <Label>Ligne de budget *{campagne && numeros ? ` (budget ${numeros})` : ''}</Label>
          <Select value={ligneBudgetId} onValueChange={(id) => onChange({ ...valeur, ligneBudgetId: id })}>
            <SelectTrigger><SelectValue placeholder="Choisir la ligne" /></SelectTrigger>
            <SelectContent>
              {ligneHorsListe && <SelectItem value={ligneBudgetId}>Ligne actuelle (n&apos;est plus proposée)</SelectItem>}
              {lignesAffichees.map((l) => (
                <SelectItem key={l.id} value={l.id} disabled={!aRepartition && montantNet > l.reste + 0.5}>
                  {campagne ? `${l.budgetNumero} — ` : ''}{l.designation} · reste à engager {fcfa(l.reste)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {campagne && lignesAffichees.length === 0 && !ligneHorsListe && (
            <p className="text-xs text-destructive">Aucune ligne accordée n&apos;est ouverte sur ce budget.</p>
          )}
          {choisie &&
            (tropJuste ? (
              <p className="text-xs text-destructive">
                {depassements
                  .map((d) => `« ${d.ligne!.designation} » : ${fcfa(d.montant)} pour ${fcfa(d.ligne!.reste)} restant à engager`)
                  .join(' ; ')}
                . Réduisez le bon, répartissez-le autrement ou demandez un dépassement.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Plafond {fcfa(choisie.plafond)} · dépensé {fcfa(choisie.consomme)} · autres bons et factures en attente {fcfa(choisie.engage)}. Le bon sera{' '}
                <strong>validé dès son enregistrement</strong> ; joignez ensuite le scan du bon signé (aucun paiement sans lui).
              </p>
            ))}
        </div>
      )}

      {repartitionPossible && (
        <RepartitionProduits
          produits={produits!}
          ligneDuBon={choisie!}
          lignes={lignesDuBudget}
          parLigne={parLigne}
          onChange={onRepartitionProduit!}
        />
      )}
    </div>
  );
}

/**
 * Répartition des produits du bon entre plusieurs lignes du MÊME budget : par défaut tout le produit est
 * sur la ligne du bon ; « Répartir » permet de partager son montant H.T. entre plusieurs lignes.
 */
function RepartitionProduits({
  produits,
  ligneDuBon,
  lignes,
  parLigne,
  onChange,
}: {
  produits: ProduitARepartir[];
  ligneDuBon: LigneBudgetCommandeOption;
  lignes: LigneBudgetCommandeOption[];
  parLigne: { ligneBudgetId: string; montant: number }[];
  onChange: (index: number, budgets: RepartitionBudget[] | undefined) => void;
}) {
  const nom = (id: string) => lignes.find((l) => l.id === id)?.designation ?? 'Ligne';
  const modifier = (i: number, k: number, maj: Partial<RepartitionBudget>) => {
    const bs = [...(produits[i].budgets ?? [])];
    bs[k] = { ...bs[k], ...maj };
    onChange(i, bs);
  };
  return (
    <div className="space-y-2 rounded-md border border-dashed p-3">
      <div>
        <p className="text-sm font-medium">Lignes de budget des produits</p>
        <p className="text-[11px] text-muted-foreground">
          Par défaut, tout le bon est sur la ligne « {ligneDuBon.designation} ». Un produit peut être réparti entre plusieurs lignes du budget{' '}
          {ligneDuBon.budgetNumero} : chaque ligne paiera sa part (avances et solde répartis d&apos;office).
        </p>
      </div>
      {produits.map((p, i) => {
        const bs = p.budgets ?? [];
        const reparti = bs.length > 0;
        const somme = bs.reduce((s, b) => s + (b.montantHT || 0), 0);
        const resteARepartir = Math.round((p.montantHT - somme) * 100) / 100;
        return (
          <div key={i} className="rounded border bg-muted/20 p-2 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium">
                {p.designation || `Produit n° ${i + 1}`} <span className="font-normal text-muted-foreground">· {fcfa(p.montantHT)} H.T.</span>
              </span>
              {reparti ? (
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => onChange(i, undefined)}>
                  <X className="mr-1 h-3.5 w-3.5" /> Tout sur la ligne du bon
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={!(p.montantHT > 0)}
                  onClick={() => onChange(i, [{ ligneBudgetId: ligneDuBon.id, montantHT: p.montantHT }, { ligneBudgetId: '', montantHT: 0 }])}
                >
                  <Split className="mr-1 h-3.5 w-3.5" /> Répartir sur plusieurs lignes
                </Button>
              )}
            </div>
            {!reparti && <p className="text-xs text-muted-foreground">Ligne « {ligneDuBon.designation} »</p>}
            {reparti && (
              <div className="space-y-1.5">
                {bs.map((b, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <Select value={b.ligneBudgetId} onValueChange={(id) => modifier(i, k, { ligneBudgetId: id })}>
                      <SelectTrigger className="h-8 flex-1 text-xs"><SelectValue placeholder="Ligne de budget" /></SelectTrigger>
                      <SelectContent>
                        {lignes.map((l) => (
                          <SelectItem key={l.id} value={l.id} disabled={bs.some((x, j) => j !== k && x.ligneBudgetId === l.id)}>
                            {l.designation} · reste à engager {fcfa(l.reste)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      min={0}
                      step="1"
                      className="h-8 w-32 text-xs"
                      value={b.montantHT || ''}
                      placeholder="Montant H.T."
                      onChange={(e) => modifier(i, k, { montantHT: Number(e.target.value) || 0 })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      disabled={bs.length <= 1}
                      onClick={() => onChange(i, bs.filter((_, j) => j !== k))}
                      title="Retirer cette ligne"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={bs.length >= lignes.length}
                    onClick={() => onChange(i, [...bs, { ligneBudgetId: '', montantHT: resteARepartir > 0 ? resteARepartir : 0 }])}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> Ajouter une ligne
                  </Button>
                  <span className={cn('text-xs', Math.abs(resteARepartir) > 1 ? 'text-destructive' : 'text-green-700')}>
                    {Math.abs(resteARepartir) > 1
                      ? resteARepartir > 0
                        ? `Reste à répartir : ${fcfa(resteARepartir)}`
                        : `Répartition supérieure de ${fcfa(-resteARepartir)}`
                      : 'Répartition complète'}
                  </span>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {parLigne.length > 1 && (
        <p className="text-xs text-muted-foreground">
          Montant net du bon par ligne :{' '}
          {parLigne.map((pl) => `${nom(pl.ligneBudgetId)} ${fcfa(pl.montant)}`).join(' · ')}
        </p>
      )}
    </div>
  );
}
