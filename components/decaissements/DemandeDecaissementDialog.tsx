'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AlertTriangle, Briefcase, Megaphone, Receipt, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ChoixAvecRecherche } from '@/components/decaissements/ChoixAvecRecherche';
import { CATEGORIE_DEPENSE_LABELS, CATEGORIE_DEPENSE_VALUES } from '@/lib/budgetTypes';
import { cn } from '@/lib/utils';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

/** Demande sur une ligne de budget, ou sans ligne (campagne sans budget, hors budget). */
export type CibleDecaissement =
  | { type: 'budget'; ligne: { id: string; designation: string; reste: number } }
  | { type: 'horsBudget'; departements: { id: string; nom: string }[] };

interface Options {
  mesRetards: { nb: number; montant: number };
  mesDepartements: { id: string; nom: string }[];
  prestataires: { id: string; entreprise: string; exigeBon: boolean }[];
  proformas: { id: string; libelle: string }[];
  campagnes: { id: string; libelle: string; budget: { id: string; numero: string } | null }[];
}

interface OptionsPrestataire {
  commandes: { id: string; numero: string; reste: number; factures: { id: string; reference: string }[] }[];
  factures: { id: string; reference: string; reste: number }[];
  montantFactureExact: boolean;
}

/** Comment le prestataire est payé : son bon, sa facture en attente, ou sur devis. */
type Reglement = { type: 'bon'; id: string; nature: 'AVANCE' | 'SOLDE' } | { type: 'facture'; id: string } | { type: 'devis' };

interface Props {
  cible: CibleDecaissement | null;
  /** Bénéficiaire proposé (le demandeur lui-même). */
  nomParDefaut: string;
  onClose: () => void;
  onCree: () => void;
}

function Choix({ actif, onClick, icone: Icone, titre, texte }: { actif: boolean; onClick: () => void; icone: typeof UserRound; titre: string; texte: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={cn('flex flex-1 items-start gap-2 rounded-md border p-2.5 text-left text-sm transition-colors', actif ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted')}
    >
      <Icone className={cn('mt-0.5 h-4 w-4 shrink-0', actif ? 'text-primary' : 'text-muted-foreground')} />
      <span>
        <span className="block font-medium">{titre}</span>
        <span className="block text-xs text-muted-foreground">{texte}</span>
      </span>
    </button>
  );
}

/**
 * Fenêtre « Demander un décaissement » (docs/plan-decaissements-budget.md, ajout du 30/12/2026).
 * Deux questions : c'est pour quoi (ligne de budget ; sinon campagne sans budget ou hors budget) et
 * on paie qui (une personne, ou un prestataire : son bon, sa facture, ou sur devis). Le reste est
 * proposé d'office.
 */
export function DemandeDecaissementDialog({ cible, nomParDefaut, onClose, onCree }: Props) {
  const [options, setOptions] = useState<Options | null>(null);
  const [pour, setPour] = useState<'campagne' | 'autre'>('autre');
  const [invoiceId, setInvoiceId] = useState('');
  const [departementId, setDepartementId] = useState('');
  const [categorie, setCategorie] = useState('');
  const [raison, setRaison] = useState('');
  const [qui, setQui] = useState<'personne' | 'prestataire'>('personne');
  const [fournisseurId, setFournisseurId] = useState('');
  const [optPresta, setOptPresta] = useState<OptionsPrestataire | null>(null);
  const [reglement, setReglement] = useState<Reglement | null>(null);
  const [devis, setDevis] = useState<File[]>([]);
  const [montant, setMontant] = useState('');
  const [objet, setObjet] = useState('');
  const [beneficiaireNom, setBeneficiaireNom] = useState('');
  const [beneficiaireTelephone, setBeneficiaireTelephone] = useState('');
  const [envoi, setEnvoi] = useState(false);

  // Remise à zéro et chargement des choix à chaque ouverture.
  useEffect(() => {
    if (!cible) return;
    setOptions(null);
    setPour('autre');
    setInvoiceId('');
    setDepartementId(cible.type === 'horsBudget' ? cible.departements[0]?.id ?? '' : '');
    setCategorie('');
    setRaison('');
    setQui('personne');
    setFournisseurId('');
    setOptPresta(null);
    setReglement(null);
    setDevis([]);
    setMontant(cible.type === 'budget' && cible.ligne.reste > 0 ? String(cible.ligne.reste) : '');
    setObjet('');
    setBeneficiaireNom(nomParDefaut);
    setBeneficiaireTelephone('');
    const url = cible.type === 'budget' ? `/api/decaissements/options?ligneId=${cible.ligne.id}` : '/api/decaissements/options?campagnes=1';
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((o: Options) => setOptions(o))
      .catch(() => toast.error('Impossible de charger les choix.'));
  }, [cible, nomParDefaut]);

  const ligneId = cible?.type === 'budget' ? cible.ligne.id : null;
  const campagne = pour === 'campagne' ? options?.campagnes.find((c) => c.id === invoiceId) : undefined;
  const campagneAvecBudget = !!campagne?.budget;
  const prestataire = options?.prestataires.find((p) => p.id === fournisseurId);
  const resteLigne = cible?.type === 'budget' ? cible.ligne.reste : null;

  // Montant proposé pour un bon ou une facture : ce qui reste à payer (dans la limite de la ligne).
  const plafonner = (reste: number) => String(resteLigne !== null ? Math.min(reste, resteLigne) : reste);
  const choisirBon = (id: string, nature: 'AVANCE' | 'SOLDE', o: OptionsPrestataire | null = optPresta) => {
    setReglement({ type: 'bon', id, nature });
    const bon = o?.commandes.find((c) => c.id === id);
    if (bon) setMontant(plafonner(bon.reste));
  };
  const choisirFacture = (id: string, o: OptionsPrestataire | null = optPresta) => {
    setReglement({ type: 'facture', id });
    const f = o?.factures.find((x) => x.id === id);
    if (f) setMontant(plafonner(f.reste));
  };

  // Prestataire choisi : ses bons et factures payables ici ; un seul choix possible = choisi d'office.
  useEffect(() => {
    setOptPresta(null);
    setReglement(null);
    if (!fournisseurId) return;
    const contexte = ligneId ? `&ligneId=${ligneId}` : pour === 'campagne' && invoiceId ? `&invoiceId=${invoiceId}` : '';
    let actif = true;
    fetch(`/api/decaissements/options?fournisseurId=${fournisseurId}${contexte}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((o: OptionsPrestataire) => {
        if (!actif) return;
        setOptPresta(o);
        const exigeBon = options?.prestataires.find((p) => p.id === fournisseurId)?.exigeBon ?? false;
        const nb = o.commandes.length + o.factures.length + (exigeBon ? 0 : 1);
        if (nb !== 1) return;
        if (o.commandes.length === 1) choisirBon(o.commandes[0].id, 'AVANCE', o);
        else if (o.factures.length === 1) choisirFacture(o.factures[0].id, o);
        else setReglement({ type: 'devis' });
      })
      .catch(() => actif && toast.error('Impossible de charger les bons et factures du prestataire.'));
    return () => {
      actif = false;
    };
    // Rechargé seulement quand le prestataire ou le contexte change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fournisseurId, ligneId, pour, invoiceId]);

  const montantNum = Number(montant) || 0;
  const depasse = resteLigne !== null && montantNum > resteLigne + 0.005;
  const factureExacte = reglement?.type === 'facture' && !!optPresta?.montantFactureExact;
  const departementsDispo = options?.mesDepartements ?? (cible?.type === 'horsBudget' ? cible.departements : []);

  const optionsCampagnes = useMemo(() => (options?.campagnes ?? []).map((c) => ({ value: c.id, label: `${c.libelle}${c.budget ? ` · budget ${c.budget.numero}` : ''}` })), [options]);
  const optionsPrestataires = useMemo(() => (options?.prestataires ?? []).map((p) => ({ value: p.id, label: p.entreprise })), [options]);

  const envoyer = async () => {
    if (!cible) return;
    if (!(montantNum > 0)) return void toast.error('Indiquez le montant.');
    if (depasse) return void toast.error(`Il reste ${fcfa(resteLigne!)} disponibles sur cette ligne.`);
    if (cible.type === 'budget' && (options?.proformas.length ?? 0) > 1 && !invoiceId) return void toast.error('Choisissez la proforma.');
    if (cible.type === 'horsBudget') {
      if (pour === 'campagne' && !invoiceId) return void toast.error('Choisissez la campagne.');
      if (campagneAvecBudget) return void toast.error('Cette campagne a un budget : ouvrez-le pour demander.');
      if (pour === 'autre' && !departementId) return void toast.error('Choisissez le département.');
      if (!categorie) return void toast.error('Choisissez la catégorie.');
    }
    if (qui === 'prestataire') {
      if (!fournisseurId) return void toast.error('Choisissez le prestataire.');
      if (!reglement) return void toast.error('Choisissez comment payer le prestataire (bon, facture ou devis).');
      if (reglement.type === 'devis' && devis.length === 0) return void toast.error('Joignez le devis (ou la proforma) du prestataire.');
    }
    setEnvoi(true);
    try {
      const prestatairePayload =
        qui === 'prestataire' && reglement
          ? {
              fournisseurId,
              commandeId: reglement.type === 'bon' ? reglement.id : null,
              natureCommande: reglement.type === 'bon' ? reglement.nature : null,
              factureFournisseurId: reglement.type === 'facture' ? reglement.id : null,
            }
          : null;
      const corps =
        cible.type === 'budget'
          ? { type: 'budget', ligneId: cible.ligne.id, invoiceId: invoiceId || null }
          : { type: 'horsBudget', invoiceId: pour === 'campagne' ? invoiceId : null, departementId: departementId || null, categorie, raisonHorsBudget: raison };
      const form = new FormData();
      form.append('donnees', JSON.stringify({ ...corps, montant: montantNum, objet, beneficiaireNom, beneficiaireTelephone: beneficiaireTelephone || null, prestataire: prestatairePayload }));
      if (qui === 'prestataire' && reglement?.type === 'devis') for (const f of devis) form.append('devis', f);
      const res = await fetch('/api/decaissements', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "La demande n'a pas pu être envoyée.");
      toast.success(
        cible.type === 'budget'
          ? `Demande ${data.numero} envoyée au comptable.`
          : `Demande ${data.numero} envoyée : elle doit être validée par le comptable ou un administrateur.`
      );
      onCree();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erreur.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={!!cible} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cible?.type === 'horsBudget' ? 'Demande de décaissement sans budget' : 'Demander un décaissement'}</DialogTitle>
          <DialogDescription>
            {cible?.type === 'budget'
              ? `Ligne « ${cible.ligne.designation} » : ${fcfa(cible.ligne.reste)} disponibles. Le montant est réservé jusqu'au paiement.`
              : 'Pour une campagne sans budget, ou une dépense prévue dans aucun budget. Validée par le comptable ou un administrateur.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {options && options.mesRetards.nb > 0 && (
            <div className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Vous avez <strong>{fcfa(options.mesRetards.montant)}</strong> payés sans preuve depuis plus de 72 h ({options.mesRetards.nb} décaissement{options.mesRetards.nb > 1 ? 's' : ''}). Sans preuve, ce montant pourra être retenu sur votre rémunération de fin de mois.
              </span>
            </div>
          )}

          {/* 1. C'est pour quoi ? */}
          {cible?.type === 'budget' && (options?.proformas.length ?? 0) > 1 && (
            <div className="space-y-1">
              <label className="text-sm font-medium">Proforma de ce décaissement *</label>
              <Select value={invoiceId} onValueChange={setInvoiceId}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Ce budget couvre plusieurs proformas" /></SelectTrigger>
                <SelectContent>
                  {options!.proformas.map((p) => <SelectItem key={p.id} value={p.id}>{p.libelle}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}

          {cible?.type === 'horsBudget' && (
            <div className="space-y-2">
              <p className="text-sm font-medium">C&apos;est pour quoi ?</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Choix actif={pour === 'campagne'} onClick={() => setPour('campagne')} icone={Megaphone} titre="Une campagne" texte="Proforma sans budget : compte dans sa marge" />
                <Choix actif={pour === 'autre'} onClick={() => setPour('autre')} icone={Receipt} titre="Autre dépense" texte="Hors budget, pour un de vos départements" />
              </div>
              {pour === 'campagne' && (
                <>
                  <ChoixAvecRecherche options={optionsCampagnes} valeur={invoiceId} onChange={setInvoiceId} placeholder={options ? 'Choisir la campagne (proforma)' : 'Chargement…'} />
                  {campagneAvecBudget && (
                    <div className="rounded-md border border-sky-300 bg-sky-50 p-2.5 text-sm text-sky-900">
                      Cette campagne a un budget ({campagne!.budget!.numero}) : la demande se fait sur une de ses lignes. S&apos;il manque de l&apos;argent, demandez un dépassement ou une nouvelle ligne.
                      <div className="mt-2">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/budget/demandes/${campagne!.budget!.id}`} onClick={onClose}>Ouvrir le budget</Link>
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
              {!campagneAvecBudget && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Département {pour === 'autre' ? '*' : '(facultatif)'}</label>
                    <Select value={departementId || 'aucun'} onValueChange={(v) => setDepartementId(v === 'aucun' ? '' : v)}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Département" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="aucun">{pour === 'campagne' ? '—' : 'Choisir'}</SelectItem>
                        {departementsDispo.map((d) => <SelectItem key={d.id} value={d.id}>{d.nom}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {pour === 'autre' && departementsDispo.length === 0 && <p className="text-xs text-amber-700">Vous n&apos;êtes rattaché à aucun département (Paramètres → Utilisateurs).</p>}
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Catégorie *</label>
                    <Select value={categorie} onValueChange={setCategorie}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Catégorie" /></SelectTrigger>
                      <SelectContent>
                        {CATEGORIE_DEPENSE_VALUES.map((c) => <SelectItem key={c} value={c}>{CATEGORIE_DEPENSE_LABELS[c]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>
          )}

          {!campagneAvecBudget && (
            <>
              {/* 2. On paie qui ? */}
              <div className="space-y-2">
                <p className="text-sm font-medium">On paie qui ?</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Choix actif={qui === 'personne'} onClick={() => setQui('personne')} icone={UserRound} titre="Une personne" texte="Argent remis à quelqu'un (vous, un agent…)" />
                  <Choix
                    actif={qui === 'prestataire'}
                    onClick={() => {
                      setQui('prestataire');
                      if (beneficiaireNom === nomParDefaut) setBeneficiaireNom('');
                    }}
                    icone={Briefcase}
                    titre="Un prestataire"
                    texte="Avec son bon de commande, sa facture ou son devis"
                  />
                </div>

                {qui === 'prestataire' && (
                  <div className="space-y-2 rounded-md border p-3">
                    <ChoixAvecRecherche
                      options={optionsPrestataires}
                      valeur={fournisseurId}
                      onChange={(v) => {
                        setFournisseurId(v);
                        const p = options?.prestataires.find((x) => x.id === v);
                        if (p) setBeneficiaireNom(p.entreprise);
                      }}
                      placeholder="Choisir le prestataire"
                    />
                    {fournisseurId && !optPresta && <p className="text-xs text-muted-foreground">Chargement de ses bons et factures…</p>}
                    {optPresta && (
                      <div className="space-y-1.5">
                        {optPresta.commandes.map((c) => {
                          const choisi = reglement?.type === 'bon' && reglement.id === c.id;
                          return (
                            <div key={c.id} className={cn('rounded border p-2 text-sm', choisi && 'border-primary bg-primary/5')}>
                              <label className="flex cursor-pointer items-center gap-2">
                                <input type="radio" name="reglement" checked={choisi} onChange={() => choisirBon(c.id, 'AVANCE')} />
                                <span>Bon de commande <strong>{c.numero}</strong> — reste {fcfa(c.reste)}</span>
                              </label>
                              {choisi && reglement?.type === 'bon' && (
                                <div className="mt-1.5 flex flex-wrap gap-3 pl-6 text-xs">
                                  <label className="flex items-center gap-1">
                                    <input type="radio" name="nature" checked={reglement.nature === 'AVANCE'} onChange={() => choisirBon(c.id, 'AVANCE')} /> Avance
                                  </label>
                                  <label className={cn('flex items-center gap-1', c.factures.length === 0 && 'opacity-50')} title={c.factures.length === 0 ? "Le solde se paie sur la facture du bon : elle n'est pas encore enregistrée" : undefined}>
                                    <input type="radio" name="nature" disabled={c.factures.length === 0} checked={reglement.nature === 'SOLDE'} onChange={() => choisirBon(c.id, 'SOLDE')} />
                                    Solde {c.factures[0] ? `(facture ${c.factures[0].reference})` : '(facture du bon à enregistrer)'}
                                  </label>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {optPresta.factures.map((f) => {
                          const choisi = reglement?.type === 'facture' && reglement.id === f.id;
                          return (
                            <label key={f.id} className={cn('flex cursor-pointer items-center gap-2 rounded border p-2 text-sm', choisi && 'border-primary bg-primary/5')}>
                              <input type="radio" name="reglement" checked={choisi} onChange={() => choisirFacture(f.id)} />
                              <span>Facture <strong>{f.reference}</strong> — reste {fcfa(f.reste)}</span>
                            </label>
                          );
                        })}
                        {prestataire?.exigeBon ? (
                          optPresta.commandes.length === 0 && (
                            <p className="text-sm text-amber-800">C&apos;est un fournisseur : son paiement passe par un bon de commande validé. Aucun bon ouvert ici.</p>
                          )
                        ) : (
                          <div className={cn('rounded border p-2 text-sm', reglement?.type === 'devis' && 'border-primary bg-primary/5')}>
                            <label className="flex cursor-pointer items-center gap-2">
                              <input type="radio" name="reglement" checked={reglement?.type === 'devis'} onChange={() => setReglement({ type: 'devis' })} />
                              <span>Sans bon : sur son <strong>devis</strong> (ou sa proforma)</span>
                            </label>
                            {reglement?.type === 'devis' && (
                              <div className="mt-1.5 space-y-1 pl-6">
                                <Input type="file" multiple accept="image/*,application/pdf" onChange={(e) => setDevis(Array.from(e.target.files ?? []))} />
                                <p className="text-xs text-muted-foreground">Après le paiement, sa facture sera demandée : elle servira de preuve.</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="dec-montant" className="text-sm font-medium">Montant (FCFA) *</label>
                  <Input id="dec-montant" type="number" min={0} step="1" value={montant} onChange={(e) => setMontant(e.target.value)} disabled={factureExacte} />
                  {depasse && <p className="text-xs text-red-600">Au-delà du disponible de la ligne ({fcfa(resteLigne!)}).</p>}
                  {factureExacte && <p className="text-xs text-muted-foreground">Sans budget, la facture se règle en une fois.</p>}
                </div>
                <div className="space-y-1">
                  <label htmlFor="dec-objet" className="text-sm font-medium">Objet *</label>
                  <Input id="dec-objet" value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Ex. : carburant de la tournée" maxLength={300} />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="dec-benef" className="text-sm font-medium">À qui remettre l&apos;argent *</label>
                  <Input id="dec-benef" value={beneficiaireNom} onChange={(e) => setBeneficiaireNom(e.target.value)} maxLength={150} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="dec-tel" className="text-sm font-medium">Téléphone (Mobile Money)</label>
                  <Input id="dec-tel" value={beneficiaireTelephone} onChange={(e) => setBeneficiaireTelephone(e.target.value)} placeholder="Facultatif" maxLength={30} />
                </div>
              </div>

              {cible?.type === 'horsBudget' && (
                <div className="space-y-1">
                  <label htmlFor="dec-raison" className="text-sm font-medium">Pourquoi sans budget *</label>
                  <Textarea id="dec-raison" rows={2} value={raison} onChange={(e) => setRaison(e.target.value)} placeholder="Ex. : panne imprévue, urgence client…" maxLength={1000} />
                </div>
              )}
              <p className="text-xs text-muted-foreground">Le comptable choisit le moyen de paiement et la caisse. La preuve est demandée après le paiement.</p>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void envoyer()} loading={envoi} disabled={envoi || depasse || campagneAvecBudget || !options}>Envoyer la demande</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
