'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CategorieDepenseSelect } from '@/components/depenses/CategorieDepenseSelect';

export type ModeOperationLibre = 'APPORT' | 'RECETTE' | 'DEPENSE' | 'TRANSFERT';

interface CaisseOption {
  id: number;
  name: string;
  balance: number;
}

const TITRES: Record<ModeOperationLibre, { titre: string; description: string }> = {
  APPORT: { titre: 'Apport de caisse', description: "Argent apporté dans la caisse (approvisionnement), sans lien avec une proforma." },
  RECETTE: { titre: 'Autre recette', description: "Entrée d'argent qui n'est pas l'encaissement d'une proforma (remboursement, divers…)." },
  DEPENSE: {
    titre: 'Dépense hors budget',
    description: "Sortie d'argent rattachée à aucune campagne ni aucun budget. La catégorie est obligatoire : elle sert à l'analyse des dépenses.",
  },
  TRANSFERT: { titre: 'Transfert entre caisses', description: "L'argent sort de la caisse de départ et entre dans la caisse d'arrivée." },
};

const maintenantLocal = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * Saisie libre au journal de caisse (droit « Saisir au journal de caisse ») : apport, autre recette,
 * dépense hors budget (catégorie obligatoire) ou transfert entre caisses.
 */
export function OperationLibreDialog({
  mode,
  cashRegisters,
  selectedCashRegisterId,
  onClose,
  onSuccess,
}: {
  /** null = fenêtre fermée. */
  mode: ModeOperationLibre | null;
  cashRegisters: CaisseOption[];
  selectedCashRegisterId: number | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [dateOperation, setDateOperation] = useState(maintenantLocal());
  const [libelle, setLibelle] = useState('');
  const [montant, setMontant] = useState('');
  const [cashRegisterId, setCashRegisterId] = useState('');
  const [destinationId, setDestinationId] = useState('');
  const [categorie, setCategorie] = useState('');
  const [fichiers, setFichiers] = useState<File[]>([]);
  // Change pour vider le champ « pièce justificative » entre deux saisies enchaînées.
  const [champFichiers, setChampFichiers] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  // Formulaire vidé à l'ouverture seulement : le rechargement des caisses après un enregistrement
  // (« Enregistrer et saisir une autre ») garde la caisse, la date et la catégorie.
  const ouvertPour = useRef<ModeOperationLibre | null>(null);
  useEffect(() => {
    if (!mode) {
      ouvertPour.current = null;
      return;
    }
    if (ouvertPour.current === mode) {
      // Caisses arrivées après l'ouverture : caisse par défaut si aucune n'est choisie.
      if (cashRegisters.length > 0) setCashRegisterId((c) => c || String(selectedCashRegisterId ?? cashRegisters[0].id));
      return;
    }
    ouvertPour.current = mode;
    setDateOperation(maintenantLocal());
    setLibelle('');
    setMontant('');
    setDestinationId('');
    setCategorie('');
    setFichiers([]);
    setErreur(null);
    const defaut = selectedCashRegisterId ?? cashRegisters[0]?.id ?? null;
    setCashRegisterId(defaut !== null ? String(defaut) : '');
  }, [mode, selectedCashRegisterId, cashRegisters]);

  const caisse = cashRegisters.find((c) => String(c.id) === cashRegisterId) ?? null;
  const sortie = mode === 'DEPENSE' || mode === 'TRANSFERT';

  /** `uneAutre` : la fenêtre reste ouverte pour saisir la dépense suivante (même caisse, date et catégorie). */
  const valider = async (uneAutre = false) => {
    if (!mode) return;
    setErreur(null);
    const montantNum = Number(montant);
    if (!libelle.trim()) return setErreur('Indiquez le libellé.');
    if (!(montantNum > 0)) return setErreur('Indiquez un montant supérieur à 0.');
    if (!cashRegisterId) return setErreur('Choisissez la caisse.');
    if (sortie && caisse && montantNum > caisse.balance) {
      return setErreur(`Fonds insuffisants dans la caisse ${caisse.name} : solde actuel ${caisse.balance.toLocaleString('fr-FR')} FCFA.`);
    }
    if (mode === 'TRANSFERT' && (!destinationId || destinationId === cashRegisterId)) return setErreur("Choisissez une caisse d'arrivée différente.");
    if (mode === 'DEPENSE' && !categorie) return setErreur('Choisissez la catégorie de la dépense.');

    setEnvoi(true);
    try {
      const res = await fetch('/api/cash-journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          libelle: libelle.trim(),
          type: mode === 'APPORT' ? 'RECETTE' : mode,
          montant: montantNum,
          date_operation: dateOperation,
          cashRegisterId: Number(cashRegisterId),
          ...(mode === 'TRANSFERT' ? { destinationCashRegisterId: Number(destinationId) } : {}),
          ...(mode === 'APPORT' ? { isApportDeCaisse: true } : {}),
          ...(mode === 'DEPENSE' ? { categorie } : {}),
        }),
      });
      const corps = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof corps?.error === 'string' ? corps.error : "Échec de l'enregistrement de l'opération.");
      toast.success('Opération enregistrée.');

      if (fichiers.length > 0 && corps?.id) {
        const data = new FormData();
        fichiers.forEach((f) => data.append('files', f));
        const up = await fetch(`/api/cash-journal/${corps.id}/upload`, { method: 'POST', body: data });
        if (up.ok) toast.success(`${fichiers.length} pièce(s) jointe(s).`);
        else toast.error("L'opération est enregistrée, mais l'envoi des pièces a échoué : joignez-les depuis le journal.");
      }
      onSuccess();
      if (uneAutre) {
        setLibelle('');
        setMontant('');
        setFichiers([]);
        setChampFichiers((n) => n + 1);
        document.getElementById('ol-libelle')?.focus();
      } else {
        onClose();
      }
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  const destinations = cashRegisters.filter((c) => String(c.id) !== cashRegisterId);

  return (
    <Dialog open={!!mode} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] flex flex-col">
        {mode && (
          <>
            <DialogHeader>
              <DialogTitle>{TITRES[mode].titre}</DialogTitle>
              <DialogDescription>{TITRES[mode].description}</DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ol-date">Date de l&apos;opération *</Label>
                <Input id="ol-date" type="datetime-local" value={dateOperation} onChange={(e) => setDateOperation(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ol-libelle">Libellé *</Label>
                <Input id="ol-libelle" value={libelle} onChange={(e) => setLibelle(e.target.value)} autoFocus />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>{mode === 'TRANSFERT' ? 'Caisse de départ *' : 'Caisse *'}</Label>
                  <Select value={cashRegisterId} onValueChange={setCashRegisterId} disabled={cashRegisters.length === 0}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choisir la caisse" />
                    </SelectTrigger>
                    <SelectContent>
                      {cashRegisters.map((c) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {caisse && sortie && <p className="text-xs text-muted-foreground">Solde : {caisse.balance.toLocaleString('fr-FR')} FCFA</p>}
                </div>
                {mode === 'TRANSFERT' ? (
                  <div className="space-y-2">
                    <Label>Caisse d&apos;arrivée *</Label>
                    <Select value={destinationId} onValueChange={setDestinationId} disabled={destinations.length === 0}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choisir la caisse" />
                      </SelectTrigger>
                      <SelectContent>
                        {destinations.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="ol-montant">Montant (XOF) *</Label>
                    <Input id="ol-montant" type="number" min={0} value={montant} onChange={(e) => setMontant(e.target.value)} />
                  </div>
                )}
                {mode === 'TRANSFERT' && (
                  <div className="space-y-2">
                    <Label htmlFor="ol-montant-t">Montant (XOF) *</Label>
                    <Input id="ol-montant-t" type="number" min={0} value={montant} onChange={(e) => setMontant(e.target.value)} />
                  </div>
                )}
                {mode === 'DEPENSE' && (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="ol-cat">Catégorie *</Label>
                    <CategorieDepenseSelect id="ol-cat" value={categorie} onChange={setCategorie} />
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="ol-pj">Pièce justificative (facultatif)</Label>
                <Input key={champFichiers} id="ol-pj" type="file" multiple onChange={(e) => setFichiers(Array.from(e.target.files ?? []))} />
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
              {mode === 'DEPENSE' && (
                <Button variant="secondary" onClick={() => valider(true)} disabled={envoi}>
                  Enregistrer et saisir une autre
                </Button>
              )}
              <Button onClick={() => valider()} loading={envoi} disabled={envoi}>
                {envoi ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
