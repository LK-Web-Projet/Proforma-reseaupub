'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, FileText, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InvoiceCombobox } from '@/components/InvoiceCombobox';
import { moyensProposes } from '@/lib/moyensPaiement';
import { useMoyensPaiement } from '@/lib/useMoyensPaiement';
import { versFcfa } from '@/lib/devises';
import { LectureFactureApercu, lectureBloquante, lireFactureNormalisee, type ResultatLecture } from '@/components/proforma/LectureFactureNormalisee';
import { champsFicheAEnvoyer, useChoixFiche } from '@/components/MiseAJourFicheChoix';
import {
  erreurNatureEncaissement,
  NATURE_ENCAISSEMENT_LABELS,
  NATURE_ENCAISSEMENT_VALUES,
  natureRegleLeReste,
  TOLERANCE_ENCAISSEMENT,
  type NatureEncaissementValue,
} from '@/lib/encaissement';

interface FactureNormalisee {
  id: string;
  numeroFacture: string | null;
  montant: number | null;
  dateEmission: string | null;
  precision: string | null;
  fileName: string | null;
  url: string;
  dejaEncaisse: number;
}

interface ProformaAEncaisser {
  id: string;
  numero: string;
  objet: string;
  statut: string;
  devise: string;
  totalTTC: number;
  resteAPayer: number;
  client: { nom: string } | null;
  nbEncaissements: number;
  factures: FactureNormalisee[];
}

const aujourdhui = () => new Date().toISOString().split('T')[0];
const montantFr = (n: number, devise = 'XOF') =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: devise || 'XOF', maximumFractionDigits: 0 }).format(n);
const jourFr = (d: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : null);

/**
 * Encaissement d'un client sur une proforma — journal de caisse (« Nouvelle opération » → Recette)
 * et fiche proforma (bouton « Paiement », proforma déjà choisie). Nature du paiement (total, acompte,
 * tranche, solde) et facture normalisée obligatoires : une facture déjà jointe à la proforma, ou une
 * nouvelle, jointe ici (elle est alors rangée dans les pièces de la proforma).
 */
export function EncaissementClientDialog({
  open,
  onClose,
  onSuccess,
  invoiceId: invoiceIdImpose,
  depuisCaisse,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** Proforma déjà choisie (fiche proforma) : pas de choix de proforma. */
  invoiceId?: string | null;
  depuisCaisse?: boolean;
}) {
  const [proformas, setProformas] = useState<ProformaAEncaisser[]>([]);
  const [chargement, setChargement] = useState(false);
  const [invoiceId, setInvoiceId] = useState('');
  const [nature, setNature] = useState<NatureEncaissementValue | ''>('');
  const [montant, setMontant] = useState('');
  // Proforma dans une autre devise : FCFA réellement reçus, c'est ce montant qui entre en caisse.
  const [montantFcfa, setMontantFcfa] = useState('');
  const [datePaiement, setDatePaiement] = useState(aujourdhui());
  const [methode, setMethode] = useState('VIREMENT');
  const [cashRegisterId, setCashRegisterId] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [preuves, setPreuves] = useState<File[]>([]);
  // Facture normalisée : une déjà jointe (EXISTANTE) ou une nouvelle (NOUVELLE).
  const [modeFacture, setModeFacture] = useState<'EXISTANTE' | 'NOUVELLE'>('NOUVELLE');
  const [factureDocumentId, setFactureDocumentId] = useState('');
  const [factureFile, setFactureFile] = useState<File | null>(null);
  const [numeroFacture, setNumeroFacture] = useState('');
  const [montantFacture, setMontantFacture] = useState('');
  const [dateEmission, setDateEmission] = useState(aujourdhui());
  const [dateEnvoiClient, setDateEnvoiClient] = useState('');
  const [delaiRelance, setDelaiRelance] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // Lecture automatique de la facture déposée : proforma, montant, date et moyen préremplis.
  const [lecture, setLecture] = useState<ResultatLecture | null>(null);
  const [lectureEnCours, setLectureEnCours] = useState(false);
  // Proforma à laquelle la lecture a été comparée (relue si l'on en choisit une autre).
  const [lectureCible, setLectureCible] = useState<string | null>(null);
  // Fiche du client à compléter d'après la facture (cases cochées).
  const [choixFiche, setChoixFiche] = useChoixFiche(lecture?.ficheClient);
  const [infoLecture, setInfoLecture] = useState<string | null>(null);
  const { moyens, charge: moyensCharges, caisses: caissesDuMoyen } = useMoyensPaiement();

  // Chargement des proformas à encaisser à chaque ouverture (une seule si elle est imposée).
  useEffect(() => {
    if (!open) return;
    setErreur(null);
    setChargement(true);
    fetch(`/api/factures/a-encaisser${invoiceIdImpose ? `?id=${encodeURIComponent(invoiceIdImpose)}` : ''}`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error ?? 'Impossible de charger les proformas à encaisser.');
        return data as ProformaAEncaisser[];
      })
      .then((liste) => {
        setProformas(liste);
        setInvoiceId(invoiceIdImpose && liste.some((p) => p.id === invoiceIdImpose) ? invoiceIdImpose : '');
      })
      .catch((e) => {
        setProformas([]);
        setErreur(e instanceof Error ? e.message : 'Erreur.');
      })
      .finally(() => setChargement(false));
    // Formulaire remis à zéro.
    setNature('');
    setMontant('');
    setMontantFcfa('');
    setDatePaiement(aujourdhui());
    setReference('');
    setNotes('');
    setPreuves([]);
    setFactureFile(null);
    setLecture(null);
    setLectureCible(null);
    setInfoLecture(null);
    setNumeroFacture('');
    setMontantFacture('');
    setDateEmission(aujourdhui());
    setDateEnvoiClient('');
    setDelaiRelance('');
  }, [open, invoiceIdImpose]);

  const proforma = proformas.find((p) => p.id === invoiceId) ?? null;

  // Proforma choisie : facture déjà jointe proposée d'office s'il y en a une.
  useEffect(() => {
    if (!proforma) return;
    if (proforma.factures.length > 0) {
      setModeFacture('EXISTANTE');
      setFactureDocumentId(proforma.factures[0].id);
    } else {
      setModeFacture('NOUVELLE');
      setFactureDocumentId('');
    }
    setNature('');
    setMontant('');
  }, [proforma]);

  // Moyen par défaut : Virement s'il existe, sinon le premier moyen actif.
  useEffect(() => {
    if (!moyensCharges || moyens.length === 0) return;
    setMethode((m) => (moyens.some((x) => x.code === m && x.actif) ? m : moyens.find((x) => x.actif)?.code ?? m));
  }, [moyensCharges, moyens]);

  // Facture lue : tout ce qu'elle dit est reporté (la saisie reste modifiable, sauf numéro, montant et date).
  useEffect(() => {
    if (!proforma || !lecture?.lisible || !lecture.lecture) return;
    const l = lecture.lecture;
    if (lecture.documentExistantId && proforma.factures.some((x) => x.id === lecture.documentExistantId)) {
      setModeFacture('EXISTANTE');
      setFactureDocumentId(lecture.documentExistantId);
    } else {
      setModeFacture('NOUVELLE');
    }
    setNumeroFacture(l.reference ?? '');
    setMontantFacture(l.total === null ? '' : String(l.total));
    if (l.dateEmission) setDateEmission(l.dateEmission);
    if (proforma.devise === 'XOF' && l.total !== null && l.total > 0) {
      const dejaRecu = proforma.nbEncaissements > 0;
      if (l.total >= proforma.resteAPayer - TOLERANCE_ENCAISSEMENT) {
        setNature(dejaRecu ? 'SOLDE' : 'PAIEMENT_TOTAL');
        setMontant(String(proforma.resteAPayer));
      } else {
        setNature(dejaRecu ? '' : 'ACOMPTE');
        setMontant(String(l.total));
      }
    }
    const moyen = l.paiements[0]?.moyen;
    if (moyen && moyens.some((x) => x.code === moyen && x.actif)) setMethode(moyen);
  }, [proforma, lecture, moyens]);

  const lireFacture = async (fichier: File | null, cible: string | null) => {
    setLecture(null);
    setInfoLecture(null);
    if (!fichier) return;
    setLectureEnCours(true);
    try {
      const r = await lireFactureNormalisee(fichier, cible);
      setLecture(r);
      setLectureCible(cible ?? r.proformaTrouvee?.id ?? null);
      // Journal de caisse : la proforma indiquée sur la facture est choisie d'office.
      if (!invoiceIdImpose && !cible && r.proformaTrouvee) {
        if (proformas.some((p) => p.id === r.proformaTrouvee!.id)) setInvoiceId(r.proformaTrouvee.id);
        else setInfoLecture(`La facture indique la proforma ${r.proformaTrouvee.numero}, qui n'a plus rien à encaisser.`);
      } else if (!invoiceIdImpose && !cible && r.lisible && r.lecture?.proforma) {
        setInfoLecture(`Proforma ${r.lecture.proforma} (indiquée sur la facture) introuvable : choisissez-la dans la liste.`);
      }
    } catch (e) {
      setInfoLecture(e instanceof Error ? e.message : 'Lecture impossible.');
    } finally {
      setLectureEnCours(false);
    }
  };
  const choisirFichierFacture = (fichier: File | null) => {
    setFactureFile(fichier);
    void lireFacture(fichier, invoiceId || null);
  };
  // Autre proforma choisie à la main après la lecture : contrôles refaits pour elle.
  useEffect(() => {
    if (factureFile && lecture && invoiceId && lectureCible !== invoiceId && !lectureEnCours) void lireFacture(factureFile, invoiceId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);
  const bloquant = modeFacture === 'NOUVELLE' ? lectureBloquante(lecture) : null;
  const factureLue = modeFacture === 'NOUVELLE' && !!lecture?.lisible;

  const caisses = useMemo(() => caissesDuMoyen(methode), [caissesDuMoyen, methode]);
  useEffect(() => {
    setCashRegisterId((actuelle) => (caisses.some((c) => String(c.id) === actuelle) ? actuelle : caisses.length > 0 ? String(caisses[0].id) : ''));
  }, [caisses]);

  const choisirNature = (n: NatureEncaissementValue) => {
    setNature(n);
    if (proforma && natureRegleLeReste(n)) setMontant(String(proforma.resteAPayer));
  };

  const montantNum = Number(montant) || 0;
  const reste = proforma?.resteAPayer ?? 0;
  // Cet encaissement solde la proforma : la nouvelle facture n'a plus de date d'envoi ni de relance.
  const enDevise = !!proforma && proforma.devise !== 'XOF';
  const soldeApres = !!proforma && montantNum >= reste - TOLERANCE_ENCAISSEMENT;

  const valider = async () => {
    setErreur(null);
    if (!proforma) return setErreur('Choisissez la proforma encaissée.');
    const e = erreurNatureEncaissement(nature, montantNum, reste, proforma.nbEncaissements > 0);
    if (e) return setErreur(e);
    if (enDevise && !(Number(montantFcfa) > 0)) return setErreur('Indiquez le montant reçu en FCFA : c\'est lui qui entre en caisse.');
    if (!cashRegisterId) return setErreur('Choisissez la caisse : seules les caisses liées au moyen de paiement sont proposées (Finance → Moyens de paiement).');
    if (modeFacture === 'EXISTANTE' && !factureDocumentId) return setErreur('Choisissez la facture normalisée de cet encaissement.');
    if (modeFacture === 'NOUVELLE') {
      if (!factureFile) return setErreur('Joignez la facture normalisée de cet encaissement.');
      if (lectureEnCours) return setErreur('Lecture de la facture en cours…');
      if (bloquant) return setErreur(bloquant);
      if (!factureLue && (!numeroFacture.trim() || !montantFacture)) return setErreur('Indiquez le numéro et le montant de la facture.');
      if (!dateEmission) return setErreur("Indiquez la date d'émission de la facture.");
    }

    const data = new FormData();
    data.append(
      'paymentData',
      JSON.stringify({
        type: 'PAIEMENT',
        montant: montantNum,
        montantFcfa: enDevise ? Number(montantFcfa) : undefined,
        methode,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        datePaiement,
        cashRegisterId: Number(cashRegisterId),
        natureEncaissement: nature,
        depuisCaisse: !!depuisCaisse,
        ...(modeFacture === 'EXISTANTE'
          ? { factureDocumentId }
          : {
              facture: {
                numeroFacture: numeroFacture.trim() || undefined,
                montant: montantFacture || undefined,
                dateEmission,
                dateEnvoiClient: soldeApres ? undefined : dateEnvoiClient || undefined,
                delaiRelanceJours: soldeApres ? undefined : delaiRelance || undefined,
              },
            }),
      })
    );
    if (modeFacture === 'NOUVELLE' && factureFile) {
      data.append('factureFile', factureFile);
      data.append('majFiche', champsFicheAEnvoyer(lecture?.ficheClient, choixFiche));
    }
    preuves.forEach((f) => data.append('files', f));

    setEnvoi(true);
    try {
      const res = await fetch(`/api/factures/${proforma.id}/paiements`, { method: 'POST', body: data });
      const corps = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof corps?.error === 'string' ? corps.error : "Erreur lors de l'enregistrement de l'encaissement.");
      toast.success(`Encaissement de ${montantFr(montantNum, proforma.devise)} enregistré (caisse et proforma ${proforma.numero}).`);
      onSuccess();
      onClose();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Erreur réseau.');
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-green-600" /> Encaissement d&apos;un client
          </DialogTitle>
          <DialogDescription>
            L&apos;argent entre dans la caisse choisie et le reste à payer de la proforma est mis à jour. La facture normalisée est obligatoire.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {/* Journal de caisse : la facture d'abord, elle désigne la proforma. */}
          {!invoiceIdImpose && !proforma && (
            <div className="space-y-2 rounded-md border border-dashed border-indigo-300 bg-indigo-50/40 p-3">
              <Label htmlFor="enc-fact-depot" className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-indigo-600" /> Déposez la facture normalisée (PDF)
              </Label>
              <Input id="enc-fact-depot" type="file" accept=".pdf,image/*" onChange={(e) => choisirFichierFacture(e.target.files?.[0] ?? null)} />
              <p className="text-xs text-muted-foreground">La proforma, le montant, la date d&apos;émission et le moyen de paiement se remplissent seuls. Sinon, choisissez la proforma ci-dessous.</p>
              <LectureFactureApercu resultat={lecture} enCours={lectureEnCours} fiche={lecture?.ficheClient} choixFiche={choixFiche} onChoixFiche={setChoixFiche} />
            </div>
          )}
          {infoLecture && <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">{infoLecture}</p>}

          {/* Proforma */}
          {!invoiceIdImpose && (
            <div className="space-y-2">
              <Label>Proforma encaissée *</Label>
              <InvoiceCombobox
                invoices={proformas}
                value={invoiceId}
                onChange={setInvoiceId}
                placeholder={chargement ? 'Chargement…' : proformas.length === 0 ? 'Aucune proforma à encaisser' : 'Choisir la proforma (numéro, objet, client)'}
                disabled={chargement || proformas.length === 0}
              />
            </div>
          )}
          {proforma && (
            <div className="rounded-md bg-muted/50 p-3 text-sm">
              <p className="font-medium">
                {proforma.numero} — {proforma.objet}
              </p>
              <p className="text-muted-foreground">
                {proforma.client?.nom} · Total {montantFr(proforma.totalTTC, proforma.devise)} · Reste à payer{' '}
                <strong className="text-foreground">{montantFr(proforma.resteAPayer, proforma.devise)}</strong>
                {proforma.nbEncaissements > 0 ? ` · ${proforma.nbEncaissements} encaissement(s) déjà reçu(s)` : ''}
              </p>
            </div>
          )}

          {proforma && (
            <>
              {/* Facture normalisée */}
              <div className="space-y-3 rounded-md border p-3">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <FileText className="h-4 w-4" /> Facture normalisée de cet encaissement *
                </p>
                {proforma.factures.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant={modeFacture === 'EXISTANTE' ? 'default' : 'outline'} onClick={() => setModeFacture('EXISTANTE')}>
                      Facture déjà jointe
                    </Button>
                    <Button type="button" size="sm" variant={modeFacture === 'NOUVELLE' ? 'default' : 'outline'} onClick={() => setModeFacture('NOUVELLE')}>
                      Joindre une nouvelle facture
                    </Button>
                  </div>
                )}
                {modeFacture === 'EXISTANTE' ? (
                  <Select value={factureDocumentId} onValueChange={setFactureDocumentId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choisir la facture" />
                    </SelectTrigger>
                    <SelectContent>
                      {proforma.factures.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {[
                            f.numeroFacture ? `N° ${f.numeroFacture}` : f.fileName ?? 'Facture',
                            f.montant !== null ? montantFr(f.montant, proforma.devise) : null,
                            f.dateEmission ? `émise le ${jourFr(f.dateEmission)}` : null,
                            f.precision,
                            f.dejaEncaisse > 0 ? `déjà encaissé ${montantFr(f.dejaEncaisse, proforma.devise)}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="space-y-1 sm:col-span-2 md:col-span-3">
                      <Label htmlFor="enc-fact-file">Fichier de la facture * {factureFile ? <span className="font-normal text-muted-foreground">— {factureFile.name}</span> : null}</Label>
                      <Input id="enc-fact-file" type="file" accept=".pdf,image/*" onChange={(e) => choisirFichierFacture(e.target.files?.[0] ?? null)} />
                    </div>
                    <div className="sm:col-span-2 md:col-span-3">
                      <LectureFactureApercu resultat={lecture} enCours={lectureEnCours} fiche={lecture?.ficheClient} choixFiche={choixFiche} onChoixFiche={setChoixFiche} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="enc-fact-num">N° de facture *</Label>
                      <Input id="enc-fact-num" value={numeroFacture} disabled={factureLue} onChange={(e) => setNumeroFacture(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="enc-fact-mt">Montant facturé *</Label>
                      <Input id="enc-fact-mt" type="number" min={0} value={montantFacture} disabled={factureLue} onChange={(e) => setMontantFacture(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="enc-fact-em">Date d&apos;émission *</Label>
                      <Input id="enc-fact-em" type="date" value={dateEmission} max={aujourdhui()} disabled={factureLue} onChange={(e) => setDateEmission(e.target.value)} />
                    </div>
                    {!soldeApres && (
                      <>
                        <div className="space-y-1">
                          <Label htmlFor="enc-fact-env">Envoyée au client le</Label>
                          <Input id="enc-fact-env" type="date" value={dateEnvoiClient} max={aujourdhui()} onChange={(e) => setDateEnvoiClient(e.target.value)} />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="enc-fact-delai">Délai de relance (jours)</Label>
                          <Input id="enc-fact-delai" type="number" min={1} max={365} value={delaiRelance} onChange={(e) => setDelaiRelance(e.target.value)} placeholder="Délai habituel" />
                        </div>
                      </>
                    )}
                    {soldeApres && (
                      <p className="text-xs text-muted-foreground sm:col-span-2 md:col-span-3">Cet encaissement solde la proforma : pas de relance à prévoir pour cette facture.</p>
                    )}
                  </div>
                )}
              </div>

              {/* Nature et montant */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label>Nature du paiement *</Label>
                  <Select value={nature} onValueChange={(v) => choisirNature(v as NatureEncaissementValue)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choisir…" />
                    </SelectTrigger>
                    <SelectContent>
                      {NATURE_ENCAISSEMENT_VALUES.map((n) => (
                        <SelectItem key={n} value={n} disabled={n === 'PAIEMENT_TOTAL' && proforma.nbEncaissements > 0}>
                          {NATURE_ENCAISSEMENT_LABELS[n]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="enc-montant">Montant ({proforma.devise}) *</Label>
                  <Input
                    id="enc-montant"
                    type="number"
                    min={0}
                    max={proforma.resteAPayer}
                    value={montant}
                    onChange={(e) => setMontant(e.target.value)}
                    disabled={natureRegleLeReste(nature)}
                  />
                </div>
                {enDevise && (
                  <div className="space-y-2">
                    <Label htmlFor="enc-montant-fcfa">Montant reçu en FCFA *</Label>
                    <Input
                      id="enc-montant-fcfa"
                      type="number"
                      min={0}
                      value={montantFcfa}
                      onChange={(e) => setMontantFcfa(e.target.value)}
                      placeholder={montantNum > 0 ? `environ ${Math.round(versFcfa(montantNum, proforma.devise)).toLocaleString('fr-FR')}` : undefined}
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="enc-date">Date *</Label>
                  <Input id="enc-date" type="date" value={datePaiement} max={aujourdhui()} onChange={(e) => setDatePaiement(e.target.value)} />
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
                  <Label htmlFor="enc-ref">Référence (facultatif)</Label>
                  <Input id="enc-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="N° de chèque, de virement…" />
                </div>
              </div>

              {/* Preuve et notes côte à côte. */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="enc-preuves">Preuve du paiement (facultatif)</Label>
                  <Input id="enc-preuves" type="file" multiple onChange={(e) => setPreuves(Array.from(e.target.files ?? []))} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="enc-notes">Notes (facultatif)</Label>
                  <Textarea id="enc-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
              </div>
            </>
          )}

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
          <Button onClick={valider} loading={envoi} disabled={envoi || !proforma || lectureEnCours || !!bloquant} className="bg-green-600 hover:bg-green-700">
            {envoi ? 'Enregistrement…' : "Enregistrer l'encaissement"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
