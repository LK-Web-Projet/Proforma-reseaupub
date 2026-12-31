'use client';

import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { AlertTriangle, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BadgeStatutDecaissement } from '@/components/decaissements/BadgeStatutDecaissement';
import type { DecaissementEcran } from '@/components/decaissements/types';
import { useMoyensPaiement } from '@/lib/useMoyensPaiement';
import { moyensProposes } from '@/lib/moyensPaiement';
import { proposerPaiement, referenceRequise } from '@/lib/decaissements/regles';
import { CATEGORIE_DEPENSE_LABELS, type CategorieDepenseValue } from '@/lib/budgetTypes';

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR').format(n)} FCFA`;

/** Envoie une action JSON ; renvoie vrai si c'est fait (message d'erreur affiché sinon). */
export async function actionDecaissement(id: string, corps: Record<string, unknown>): Promise<boolean> {
  const res = await fetch(`/api/decaissements/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast.error(data.error || "L'action n'a pas pu être faite.");
    return false;
  }
  return true;
}

/** Envoie une action avec fichiers (payer, joindre une preuve). */
async function actionAvecFichiers(id: string, champs: Record<string, string>, fichiers: File[]): Promise<boolean> {
  const form = new FormData();
  for (const [k, v] of Object.entries(champs)) form.append(k, v);
  for (const f of fichiers) form.append('fichiers', f);
  const res = await fetch(`/api/decaissements/${id}`, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast.error(data.error || "L'action n'a pas pu être faite.");
    return false;
  }
  return true;
}

/** Résumé d'une demande en tête des fenêtres. */
function Resume({ d }: { d: DecaissementEcran }) {
  return (
    <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-0.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{d.numero}</span>
        <span className="font-semibold">{fcfa(Number(d.montant))}</span>
      </div>
      <div className="text-muted-foreground">{d.objet}</div>
      <div>
        Pour <span className="font-medium">{d.beneficiaireNom}</span>
        {d.beneficiaireTelephone ? ` · ${d.beneficiaireTelephone}` : ''} — demandé par {d.demandeParNom || d.demandeParEmail}
      </div>
      <div className="text-xs text-muted-foreground">
        {d.horsBudget
          ? `Hors budget · ${d.departement?.nom ?? '—'}${d.categorie ? ` · ${CATEGORIE_DEPENSE_LABELS[d.categorie as CategorieDepenseValue] ?? d.categorie}` : ''}`
          : `${d.demandeBudget?.numero ?? ''} · ${d.ligne?.designation ?? ''}`}
      </div>
      {d.invoice && <div className="text-xs text-muted-foreground">Campagne : {d.invoice.numero} — {d.invoice.nomCampagne || d.invoice.objet}</div>}
      {d.fournisseur && (
        <div className="text-xs">
          Prestataire : <span className="font-medium">{d.fournisseur.entreprise}</span>
          {d.commande ? ` · ${d.natureCommande === 'SOLDE' ? 'solde' : 'avance'} du bon ${d.commande.numero}` : d.factureFournisseur && !d.factureAttendue ? ` · facture ${d.factureFournisseur.reference}` : d.factureAttendue ? ' · sur devis' : ''}
        </div>
      )}
      {(d.pieces ?? []).length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {d.pieces!.map((p) => (
            <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline">
              <Paperclip className="h-3 w-3" /> {p.fileName}
            </a>
          ))}
        </div>
      )}
      {d.horsBudget && d.raisonHorsBudget && <div className="text-xs text-amber-800">Pourquoi sans budget : {d.raisonHorsBudget}</div>}
      {d.montantReliquat != null && (
        <div className="text-xs text-emerald-800">
          Reliquat rendu à la caisse : <span className="font-medium">{fcfa(Number(d.montantReliquat))}</span>
          {d.reliquatParNom ? ` (reçu par ${d.reliquatParNom})` : ''}
        </div>
      )}
      {d.demandeurEnRetard && (
        <div className="flex items-center gap-1 text-xs text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5" /> Le demandeur a des preuves en retard (plus de 72 h).
        </div>
      )}
    </div>
  );
}

interface FenetreProps {
  d: DecaissementEcran | null;
  onClose: () => void;
  onFait: () => void;
}

/**
 * Orienter (comptable, direction) : moyen et caisse proposés selon le montant (petites dépenses →
 * espèces ; au-delà → Mobile Money, sinon chèque), à confirmer ou corriger. Hors budget pas encore
 * validée : « Valider et envoyer à la caisse ». Jamais de blocage : un retard de preuves est signalé ⚠.
 */
export function OrienterDialog({ d, onClose, onFait }: FenetreProps) {
  const { moyens } = useMoyensPaiement();
  const [plafond, setPlafond] = useState<number | null>(null);
  const [soldes, setSoldes] = useState<Record<number, number>>({});
  const [mode, setMode] = useState('');
  const [caisseId, setCaisseId] = useState('');
  const [note, setNote] = useState('');
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!d) return;
    fetch('/api/demandes-budget/me-role')
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => setPlafond(Number(x?.plafondPetiteDepense ?? 0)))
      .catch(() => setPlafond(0));
    fetch('/api/cash-registers')
      .then((r) => (r.ok ? r.json() : []))
      .then((liste: { id: number; balance: number }[]) => setSoldes(Object.fromEntries(liste.map((c) => [c.id, Number(c.balance)]))))
      .catch(() => setSoldes({}));
  }, [d]);

  // Proposition (ou choix déjà fait si on réoriente), une fois les réglages chargés.
  useEffect(() => {
    if (!d || plafond === null || moyens.length === 0) return;
    if (d.modePaiement && d.cashRegisterId) {
      setMode(d.modePaiement);
      setCaisseId(String(d.cashRegisterId));
    } else {
      const p = proposerPaiement({ montant: Number(d.montant), plafondPetiteDepense: plafond, moyens });
      setMode(p.modePaiement ?? '');
      setCaisseId(p.cashRegisterId ? String(p.cashRegisterId) : '');
    }
    setNote(d.noteOrientation ?? '');
  }, [d, plafond, moyens]);

  const options = useMemo(() => moyensProposes(moyens, mode).filter((m) => (m.caisses ?? []).some((c) => c.view)), [moyens, mode]);
  const caisses = useMemo(() => (moyens.find((m) => m.code === mode)?.caisses ?? []).filter((c) => c.view), [moyens, mode]);
  const solde = caisseId ? soldes[Number(caisseId)] : undefined;
  const soldeInsuffisant = d && solde !== undefined && solde < Number(d.montant);
  const aValider = d?.statut === 'A_VALIDER';

  const envoyer = async () => {
    if (!d) return;
    if (!mode || !caisseId) return void toast.error('Choisissez le moyen de paiement et la caisse.');
    setEnvoi(true);
    const ok = await actionDecaissement(d.id, { action: 'orienter', modePaiement: mode, cashRegisterId: Number(caisseId), note: note || null });
    setEnvoi(false);
    if (ok) {
      toast.success(aValider ? `${d.numero} validé et envoyé à la caisse.` : `${d.numero} envoyé à la caisse.`);
      onFait();
      onClose();
    }
  };

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{aValider ? 'Valider et envoyer à la caisse' : d?.statut === 'A_PAYER' ? 'Changer le moyen ou la caisse' : 'Envoyer à la caisse'}</DialogTitle>
          <DialogDescription>Le moyen et la caisse sont proposés selon le montant ; vous pouvez les changer.</DialogDescription>
        </DialogHeader>
        {d && (
          <div className="space-y-3">
            <Resume d={d} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-sm font-medium">Moyen de paiement *</label>
                <Select
                  value={mode}
                  onValueChange={(v) => {
                    setMode(v);
                    const premiere = (moyens.find((m) => m.code === v)?.caisses ?? []).filter((c) => c.view).sort((a, b) => a.name.localeCompare(b.name, 'fr'))[0];
                    setCaisseId(premiere ? String(premiere.id) : '');
                  }}
                >
                  <SelectTrigger className="w-full"><SelectValue placeholder="Moyen" /></SelectTrigger>
                  <SelectContent>
                    {options.map((m) => <SelectItem key={m.code} value={m.code}>{m.nom}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Caisse *</label>
                <Select value={caisseId} onValueChange={setCaisseId}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Caisse" /></SelectTrigger>
                  <SelectContent>
                    {caisses.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}{soldes[c.id] !== undefined ? ` (${fcfa(soldes[c.id])})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {soldeInsuffisant && <p className="text-xs text-amber-700">Le solde de cette caisse ne couvre pas le montant aujourd&apos;hui : le paiement sera refusé tant qu&apos;elle n&apos;est pas approvisionnée.</p>}
            <div className="space-y-1">
              <label className="text-sm font-medium">Note pour la caisse</label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Facultatif" maxLength={500} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void envoyer()} loading={envoi} disabled={envoi}>{aValider ? 'Valider et envoyer' : 'Envoyer à la caisse'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Refus d'une demande, ou d'une preuve, avec motif. */
export function MotifDialog({ d, action, onClose, onFait }: FenetreProps & { action: 'refuser' | 'refuserPreuve' }) {
  const [motif, setMotif] = useState('');
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setMotif(''), [d]);
  const preuve = action === 'refuserPreuve';

  const envoyer = async () => {
    if (!d) return;
    if (motif.trim().length < 3) return void toast.error('Indiquez le motif (3 caractères au moins).');
    setEnvoi(true);
    const ok = await actionDecaissement(d.id, { action, motif });
    setEnvoi(false);
    if (ok) {
      toast.success(preuve ? `Preuve de ${d.numero} refusée : une nouvelle preuve est attendue.` : `${d.numero} refusé.`);
      onFait();
      onClose();
    }
  };

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{preuve ? 'Refuser la preuve' : 'Refuser la demande'}</DialogTitle>
          <DialogDescription>
            {preuve ? 'La demande revient à « Payée, preuve attendue » ; le demandeur et le payeur sont prévenus.' : 'Le demandeur est prévenu. Sur une ligne de budget, le montant réservé redevient disponible.'}
          </DialogDescription>
        </DialogHeader>
        {d && <Resume d={d} />}
        <Textarea rows={3} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder={preuve ? 'Ex. : reçu illisible, montant différent…' : 'Motif du refus'} maxLength={1000} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button variant="destructive" onClick={() => void envoyer()} loading={envoi} disabled={envoi}>Refuser</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChoixFichiers({ fichiers, onChange }: { fichiers: File[]; onChange: (f: File[]) => void }) {
  return (
    <div className="space-y-1">
      <Input type="file" multiple accept="image/*,application/pdf" onChange={(e) => onChange(Array.from(e.target.files ?? []))} />
      {fichiers.length > 0 && <p className="text-xs text-muted-foreground">{fichiers.map((f) => f.name).join(', ')}</p>}
    </div>
  );
}

/** Payer (personne autorisée sur la caisse, ou comptable) : référence hors espèces, preuve facultative. */
export function PayerDialog({ d, onClose, onFait }: FenetreProps) {
  const [reference, setReference] = useState('');
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    setReference('');
    setFichiers([]);
  }, [d]);
  const refObligatoire = referenceRequise(d?.modePaiement);

  const envoyer = async () => {
    if (!d) return;
    if (refObligatoire && !reference.trim()) return void toast.error('Indiquez la référence du paiement.');
    setEnvoi(true);
    const ok = await actionAvecFichiers(d.id, { action: 'payer', reference }, fichiers);
    setEnvoi(false);
    if (ok) {
      toast.success(`${d.numero} payé.${fichiers.length === 0 ? ' La preuve est attendue.' : ''}`);
      onFait();
      onClose();
    }
  };

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Payer</DialogTitle>
          <DialogDescription>
            {d ? `${d.moyenPaiement?.nom ?? d.modePaiement ?? '—'} · caisse « ${d.cashRegister?.name ?? '—'} ». La sortie de caisse est enregistrée tout de suite.` : ''}
          </DialogDescription>
        </DialogHeader>
        {d && (
          <div className="space-y-3">
            <Resume d={d} />
            {d.noteOrientation && <p className="text-sm">Note du comptable : {d.noteOrientation}</p>}
            <div className="space-y-1">
              <label className="text-sm font-medium">Référence du paiement {refObligatoire ? '*' : '(facultatif)'}</label>
              <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="N° de transaction, de chèque ou de virement" maxLength={100} />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Preuve (facultatif, peut être jointe plus tard)</label>
              <ChoixFichiers fichiers={fichiers} onChange={setFichiers} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void envoyer()} loading={envoi} disabled={envoi}>Confirmer le paiement</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Joindre la preuve (demandeur, payeur, comptable). */
export function PreuveDialog({ d, onClose, onFait }: FenetreProps) {
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => setFichiers([]), [d]);

  const envoyer = async () => {
    if (!d) return;
    if (fichiers.length === 0) return void toast.error('Choisissez au moins un fichier.');
    setEnvoi(true);
    const ok = await actionAvecFichiers(d.id, { action: 'joindrePreuve' }, fichiers);
    setEnvoi(false);
    if (ok) {
      toast.success(`Preuve de ${d.numero} jointe.`);
      onFait();
      onClose();
    }
  };

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Joindre la preuve</DialogTitle>
          <DialogDescription>Facture, reçu ou capture du paiement.</DialogDescription>
        </DialogHeader>
        {d && <Resume d={d} />}
        {d?.motifPreuveRefusee && <p className="text-sm text-red-700">Preuve précédente refusée : {d.motifPreuveRefusee}</p>}
        <ChoixFichiers fichiers={fichiers} onChange={setFichiers} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void envoyer()} loading={envoi} disabled={envoi}>Joindre</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Facture du prestataire (paiement sur devis) : numéro, date, montant et fichier. Elle devient la
 * preuve du décaissement et une facture « payée » du prestataire. Saisie une seule fois.
 */
export function FactureDialog({ d, onClose, onFait }: FenetreProps) {
  const [reference, setReference] = useState('');
  const [date, setDate] = useState('');
  const [montant, setMontant] = useState('');
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    setReference('');
    setDate(new Date().toISOString().slice(0, 10));
    setMontant(d ? String(Number(d.montant)) : '');
    setFichiers([]);
  }, [d]);
  const paye = d ? Number(d.montant) : 0;
  const montantNum = Number(montant) || 0;

  const envoyer = async () => {
    if (!d) return;
    if (!reference.trim() || !date || !(montantNum > 0)) return void toast.error('Indiquez le numéro, la date et le montant de la facture.');
    if (montantNum > paye + 0.005) return void toast.error(`La facture dépasse le montant payé (${fcfa(paye)}) : voyez le comptable.`);
    if (fichiers.length === 0) return void toast.error('Joignez le fichier de la facture.');
    setEnvoi(true);
    const ok = await actionAvecFichiers(d.id, { action: 'joindreFacture', reference, date, montant: String(montantNum) }, fichiers.slice(0, 1));
    setEnvoi(false);
    if (ok) {
      toast.success(montantNum < paye - 0.005 ? `Facture jointe. Écart de ${fcfa(paye - montantNum)} à rendre en caisse.` : 'Facture jointe : le décaissement est justifié.');
      onFait();
      onClose();
    }
  };

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Joindre la facture du prestataire</DialogTitle>
          <DialogDescription>Elle sert de preuve et s&apos;ajoute aux factures « payées » du prestataire. À saisir une seule fois.</DialogDescription>
        </DialogHeader>
        {d && <Resume d={d} />}
        {d?.motifPreuveRefusee && <p className="text-sm text-red-700">Facture précédente refusée : {d.motifPreuveRefusee}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-sm font-medium">N° de facture *</label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Date *</label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Montant *</label>
            <Input type="number" min={0} value={montant} onChange={(e) => setMontant(e.target.value)} />
          </div>
        </div>
        {montantNum > 0 && montantNum < paye - 0.005 && <p className="text-xs text-amber-700">Facture inférieure au montant payé : l&apos;écart de {fcfa(paye - montantNum)} sera à rendre en caisse.</p>}
        <ChoixFichiers fichiers={fichiers} onChange={setFichiers} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void envoyer()} loading={envoi} disabled={envoi}>Joindre la facture</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Retour de reliquat : une partie de l'argent remis revient à la caisse. Enregistré par qui reçoit
 * l'argent (personne autorisée sur la caisse, ou comptable). Une seule fois ; sur budget, la ligne
 * récupère le montant.
 */
export function ReliquatDialog({ d, onClose, onFait }: FenetreProps) {
  const [montant, setMontant] = useState('');
  const [note, setNote] = useState('');
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    setMontant('');
    setNote('');
  }, [d]);
  const paye = d ? Number(d.montant) : 0;
  const montantNum = Number(montant) || 0;

  const envoyer = async () => {
    if (!d) return;
    if (!(montantNum > 0)) return void toast.error('Indiquez le montant rendu.');
    if (montantNum > paye + 0.005) return void toast.error(`Le montant rendu dépasse le montant payé (${fcfa(paye)}).`);
    setEnvoi(true);
    const ok = await actionDecaissement(d.id, { action: 'reliquat', montant: montantNum, note });
    setEnvoi(false);
    if (ok) {
      toast.success(`${fcfa(montantNum)} rendus à la caisse.`);
      onFait();
      onClose();
    }
  };

  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Retour de reliquat</DialogTitle>
          <DialogDescription>
            {d
              ? `L'argent rendu entre dans la caisse « ${d.cashRegister?.name ?? '—'} ».${d.horsBudget ? '' : ' La ligne du budget récupère ce montant.'} À faire une seule fois.`
              : ''}
          </DialogDescription>
        </DialogHeader>
        {d && <Resume d={d} />}
        <div className="space-y-1">
          <label className="text-sm font-medium">Montant rendu * (au plus {fcfa(paye)})</label>
          <Input type="number" min={0} value={montant} onChange={(e) => setMontant(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium">Note (facultatif)</label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. : facture de 45 000 sur 50 000 remis" maxLength={500} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={envoi}>Annuler</Button>
          <Button onClick={() => void envoyer()} loading={envoi} disabled={envoi}>Enregistrer le retour</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface Detail {
  decaissement: DecaissementEcran;
  historique: { id: string; action: string; details: string | null; montant: string | number | null; auteurNom: string | null; auteurEmail: string; createdAt: string }[];
  preuves: { id: string | number; url: string; fileName: string; createdAt: string }[];
}

const LIBELLES_HISTORIQUE: Record<string, string> = {
  DECAISSEMENT_DEMANDE: 'Demandé',
  DECAISSEMENT_ORIENTE: 'Validé / orienté',
  DECAISSEMENT_REFUSE: 'Refusé',
  DECAISSEMENT_ANNULE: 'Annulé',
  DECAISSEMENT_PAYE: 'Payé',
  DECAISSEMENT_PREUVE: 'Preuve jointe',
  DECAISSEMENT_PREUVE_REFUSEE: 'Preuve refusée',
  DECAISSEMENT_RELIQUAT: 'Reliquat rendu',
};

/** Détail d'une demande : étapes, historique et preuves jointes. */
export function DetailDecaissementDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  useEffect(() => {
    setDetail(null);
    if (!id) return;
    fetch(`/api/decaissements/${id}`)
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Chargement impossible.');
        setDetail(data);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Erreur.'));
  }, [id]);
  const d = detail?.decaissement;

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Décaissement {d?.numero ?? ''} {d && <BadgeStatutDecaissement statut={d.statut} />}
          </DialogTitle>
          <DialogDescription>Étapes, historique et preuves.</DialogDescription>
        </DialogHeader>
        {!d ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Chargement…</p>
        ) : (
          <div className="space-y-4 text-sm">
            <Resume d={d} />
            <div className="grid gap-1 sm:grid-cols-2">
              {d.modePaiement && <div><span className="text-muted-foreground">Moyen : </span>{d.moyenPaiement?.nom ?? d.modePaiement}</div>}
              {d.cashRegister && <div><span className="text-muted-foreground">Caisse : </span>{d.cashRegister.name}</div>}
              {d.referencePaiement && <div><span className="text-muted-foreground">Référence : </span>{d.referencePaiement}</div>}
              {d.payeParNom && <div><span className="text-muted-foreground">Payé par : </span>{d.payeParNom}</div>}
              {d.motifRefus && <div className="sm:col-span-2 text-red-700">Refus : {d.motifRefus}</div>}
              {d.motifDeblocage && <div className="sm:col-span-2">Débloquée : {d.motifDeblocage}</div>}
              {d.motifPreuveRefusee && d.statut === 'PAYEE' && <div className="sm:col-span-2 text-red-700">Preuve refusée : {d.motifPreuveRefusee}</div>}
            </div>
            <div>
              <p className="font-medium mb-1">Preuves</p>
              {detail.preuves.length === 0 ? (
                <p className="text-muted-foreground">Aucune preuve jointe.</p>
              ) : (
                <ul className="space-y-1">
                  {detail.preuves.map((p) => (
                    <li key={p.id}>
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-700 hover:underline">
                        <Paperclip className="h-3.5 w-3.5" /> {p.fileName}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="font-medium mb-1">Historique</p>
              <ul className="space-y-1.5 border-l pl-3">
                {detail.historique.map((h) => (
                  <li key={h.id}>
                    <span className="text-xs text-muted-foreground">{format(new Date(h.createdAt), 'dd/MM/yyyy HH:mm')}</span>{' '}
                    <span className="font-medium">{LIBELLES_HISTORIQUE[h.action] ?? h.action}</span> — {h.auteurNom || h.auteurEmail}
                    {h.details && <div className="text-xs text-muted-foreground">{h.details}</div>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
