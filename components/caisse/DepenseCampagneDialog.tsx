'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, TrendingDown } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { CommandeDeLigne } from '@/components/budget/BudgetDepenseDialog';
import { CategorieDepenseSelect } from '@/components/depenses/CategorieDepenseSelect';
import { etatLiasse, partsLignesCommande, payeSurCommande } from '@/lib/commandeFournisseurLiasse';
import { moyensProposes } from '@/lib/moyensPaiement';
import { useMoyensPaiement } from '@/lib/useMoyensPaiement';

const aujourdhui = () => new Date().toISOString().split('T')[0];
const nombreFr = (n: number) => new Intl.NumberFormat('fr-FR').format(Math.round(n));

/**
 * Dépense d'une campagne SANS budget : sortie directe de la caisse choisie, imputée à la proforma
 * (marge), avec sa catégorie ; bon de commande lié à la proforma facultatif (avance ou solde).
 * Fiche proforma (bouton « Dépense ») et journal de caisse (« Nouvelle opération » → Dépense →
 * campagne). Une campagne avec budget passe par une ligne de budget (BudgetDepenseDialog).
 */
export function DepenseCampagneDialog({
  invoice,
  commandesSansBudget,
  onClose,
  onSuccess,
  depuisCaisse,
}: {
  /** Proforma imputée ; null = fenêtre fermée. */
  invoice: { id: string; numero: string; objet: string } | null;
  commandesSansBudget: CommandeDeLigne[];
  onClose: () => void;
  onSuccess: () => void;
  depuisCaisse?: boolean;
}) {
  const [montant, setMontant] = useState('');
  const [datePaiement, setDatePaiement] = useState(aujourdhui());
  const [methode, setMethode] = useState('VIREMENT');
  const [cashRegisterId, setCashRegisterId] = useState('');
  const [reference, setReference] = useState('');
  const [categorie, setCategorie] = useState('');
  const [fichiers, setFichiers] = useState<File[]>([]);
  // Bon de commande : 'NORMALE' (aucun) ou "<commandeId>|AVANCE" / "<commandeId>|SOLDE".
  const [paiementBc, setPaiementBc] = useState('NORMALE');
  const [ligneBc, setLigneBc] = useState('');
  const [factureBc, setFactureBc] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const { moyens, charge: moyensCharges, caisses: caissesDuMoyen } = useMoyensPaiement();

  // Remise à zéro à l'ouverture (sur l'identifiant : l'objet `invoice` change à chaque affichage).
  const invoiceId = invoice?.id ?? null;
  useEffect(() => {
    if (!invoiceId) return;
    setMontant('');
    setDatePaiement(aujourdhui());
    setReference('');
    setCategorie('');
    setFichiers([]);
    setPaiementBc('NORMALE');
    setLigneBc('');
    setFactureBc('');
    setErreur(null);
  }, [invoiceId]);

  useEffect(() => {
    if (!moyensCharges || moyens.length === 0) return;
    setMethode((m) => (moyens.some((x) => x.code === m && x.actif) ? m : moyens.find((x) => x.actif)?.code ?? m));
  }, [moyensCharges, moyens]);

  const caisses = useMemo(() => caissesDuMoyen(methode), [caissesDuMoyen, methode]);
  useEffect(() => {
    setCashRegisterId((actuelle) => (caisses.some((c) => String(c.id) === actuelle) ? actuelle : caisses.length > 0 ? String(caisses[0].id) : ''));
  }, [caisses]);

  const [commandeId, natureBc] = paiementBc === 'NORMALE' ? [null, 'NORMALE'] : paiementBc.split('|');
  const commande = commandesSansBudget.find((c) => c.id === commandeId) ?? null;
  const liasse = commande ? etatLiasse(commande.documents, commande.factures) : null;
  const parts = commande ? partsLignesCommande(commande) : [];

  const valider = async () => {
    if (!invoice) return;
    setErreur(null);
    const montantNum = Number(montant);
    if (!(montantNum > 0)) return setErreur('Indiquez le montant.');
    if (!categorie) return setErreur('Choisissez la catégorie de la dépense.');
    if (!cashRegisterId) return setErreur('Choisissez la caisse : seules les caisses liées au moyen de paiement sont proposées (Finance → Moyens de paiement).');
    if (commande && natureBc === 'SOLDE' && !factureBc) return setErreur('Choisissez la facture du fournisseur réglée par ce solde.');

    const data = new FormData();
    data.append(
      'paymentData',
      JSON.stringify({
        type: 'DEPENSE',
        montant: montantNum,
        methode,
        reference: reference.trim() || undefined,
        datePaiement,
        cashRegisterId: Number(cashRegisterId),
        categorie,
        depuisCaisse: !!depuisCaisse,
        ...(commande
          ? { commandeId: commande.id, nature: natureBc, ligneCommandeId: ligneBc || undefined, factureFournisseurId: factureBc || undefined }
          : {}),
      })
    );
    fichiers.forEach((f) => data.append('files', f));

    setEnvoi(true);
    try {
      const res = await fetch(`/api/factures/${invoice.id}/paiements`, { method: 'POST', body: data });
      const corps = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof corps?.error === 'string' ? corps.error : "Erreur lors de l'enregistrement de la dépense.");
      toast.success(`Dépense enregistrée (caisse et proforma ${invoice.numero}).`);
      onSuccess();
      onClose();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={!!invoice} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TrendingDown className="h-5 w-5 text-red-500" /> Dépense de la campagne
          </DialogTitle>
          <DialogDescription>
            {invoice ? `Proforma ${invoice.numero} — ${invoice.objet}. ` : ''}Campagne sans budget : sortie directe de la caisse choisie, imputée à cette proforma.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="dc-montant">Montant (XOF) *</Label>
              <Input id="dc-montant" type="number" min={0} value={montant} onChange={(e) => setMontant(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dc-date">Date *</Label>
              <Input id="dc-date" type="date" value={datePaiement} max={aujourdhui()} onChange={(e) => setDatePaiement(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Moyen de paiement *</Label>
              <Select value={methode} onValueChange={setMethode}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {moyensProposes(moyens, methode).map((m) => (
                    <SelectItem key={m.code} value={m.code}>
                      {m.nom}
                      {!m.actif ? ' (désactivé)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Caisse *</Label>
              <Select value={cashRegisterId} onValueChange={setCashRegisterId} disabled={caisses.length === 0}>
                <SelectTrigger>
                  <SelectValue placeholder={caisses.length === 0 ? 'Aucune caisse' : 'Choisir la caisse'} />
                </SelectTrigger>
                <SelectContent>
                  {caisses.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {moyensCharges && caisses.length === 0 && (
                <p className="text-xs text-amber-700">Aucune caisse n&apos;est liée à ce moyen : voyez Finance → Moyens de paiement.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="dc-cat">Catégorie *</Label>
              <CategorieDepenseSelect id="dc-cat" value={categorie} onChange={setCategorie} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dc-ref">Objet</Label>
              <Input id="dc-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex. : achat de consommables" />
            </div>
          </div>

          {commandesSansBudget.length > 0 && (
            <div className="space-y-2 rounded-md border p-3">
              <Label>Bon de commande (facultatif)</Label>
              <Select
                value={paiementBc}
                onValueChange={(v) => {
                  setPaiementBc(v);
                  setLigneBc('');
                  setFactureBc('');
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NORMALE">Aucun (dépense simple)</SelectItem>
                  {commandesSansBudget.map((b) => (
                    <SelectItem key={`${b.id}a`} value={`${b.id}|AVANCE`} disabled={!etatLiasse(b.documents).bcSigne}>
                      Avance — {b.numero} ({b.fournisseur.entreprise})
                    </SelectItem>
                  ))}
                  {commandesSansBudget.map((b) => (
                    <SelectItem key={`${b.id}s`} value={`${b.id}|SOLDE`} disabled={!etatLiasse(b.documents, b.factures).complete}>
                      Solde — {b.numero} ({b.fournisseur.entreprise})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {commande && liasse && (
                <p className="text-xs text-muted-foreground">
                  Reste du bon : {nombreFr(Number(commande.montantNet) - payeSurCommande(commande.imputations))} F · liasse {liasse.nbPieces}/4
                  {!liasse.complete ? ` (manque : ${liasse.manquantes.join(', ')})` : ''}
                </p>
              )}
              {commande && (
                <Select value={ligneBc || '__TOUT__'} onValueChange={(v) => setLigneBc(v === '__TOUT__' ? '' : v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__TOUT__">Tout le bon (réparti au prorata des lignes)</SelectItem>
                    {parts.map((p) => (
                      <SelectItem key={p.id} value={p.id} disabled={p.reste <= 0.004}>
                        {p.designation} — reste {nombreFr(Math.max(p.reste, 0))} F
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {commande && natureBc === 'SOLDE' && (
                <Select value={factureBc} onValueChange={setFactureBc}>
                  <SelectTrigger>
                    <SelectValue placeholder="Facture fournisseur réglée" />
                  </SelectTrigger>
                  <SelectContent>
                    {commande.factures
                      .filter((f) => f.status === 'EN_ATTENTE')
                      .map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.reference} — {nombreFr(Number(f.montant))} F
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="dc-pj">Pièce(s) jointe(s)</Label>
            <Input id="dc-pj" type="file" multiple onChange={(e) => setFichiers(Array.from(e.target.files ?? []))} />
          </div>

          {erreur && (
            <div className="flex items-center gap-2 rounded-md border border-red-100 bg-red-50 p-3 text-xs font-medium text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" /> {erreur}
            </div>
          )}
        </DialogBody>

        <DialogFooter className="-mx-6 gap-2 border-t px-6 pt-4">
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={valider} loading={envoi} disabled={envoi} className="bg-red-600 hover:bg-red-700">
            {envoi ? 'Enregistrement…' : 'Enregistrer la dépense'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
