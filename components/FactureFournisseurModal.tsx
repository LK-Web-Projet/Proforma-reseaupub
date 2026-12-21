'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FournisseurCombobox, Fournisseur } from '@/components/FournisseurCombobox';
import { FournisseurModal } from '@/components/FournisseurModal';
import { AttachmentPreviewButton } from '@/components/AttachmentPreviewButton';
import { CalendarIcon, FileText, Landmark, Lock, Receipt, ScanText, UserPlus, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { toast } from 'sonner';
import { exigeBonDeCommande } from '@/lib/typeFournisseur';
import { LigneBudgetFactureField } from '@/components/fournisseurs/LigneBudgetFactureField';
import { LectureFactureApercu } from '@/components/proforma/LectureFactureNormalisee';
import { champsFicheAEnvoyer, useChoixFiche } from '@/components/MiseAJourFicheChoix';
import type { ResultatLecturePrestataire } from '@/lib/factureNormaliseeServeur';

export interface FactureFournisseurData {
  id: string;
  reference: string;
  montant: number | string;
  date: string | Date;
  fournisseurId: string;
  status: string;
  pieceJointe: string | null;
  commandeId?: string | null;
  /** Lue dans la facture normalisée : référence, montant, date et prestataire ne se modifient plus. */
  lueAutomatiquement?: boolean;
}

/** Lit la facture déposée (rien n'est enregistré) ; les choix faits à l'écran sont contrôlés. */
async function lireFacturePrestataire(fichier: File, fournisseurId: string, commandeId: string): Promise<ResultatLecturePrestataire> {
  const data = new FormData();
  data.append('file', fichier);
  if (fournisseurId) data.append('fournisseurId', fournisseurId);
  if (commandeId) data.append('commandeId', commandeId);
  const res = await fetch('/api/factures-fournisseurs/lire', { method: 'POST', body: data });
  const corps = await res.json().catch(() => null);
  if (!res.ok) throw new Error(corps?.message ?? 'Lecture de la facture impossible.');
  return corps as ResultatLecturePrestataire;
}

const fcfa = (n: number | string) => `${new Intl.NumberFormat('fr-FR').format(Number(n))} F`;

const emptyForm = {
  reference: '',
  montant: '',
  date: new Date(),
  fournisseurId: '',
  status: 'EN_ATTENTE',
  commandeId: '',
  ligneBudgetId: '',
};

interface CommandeOption {
  id: string;
  numero: string;
  statut: string;
  montantNet: number | string;
  // Ce qui finance le bon : sa ligne de budget, sinon la proforma d'une campagne sans budget.
  ligneBudget?: { designation: string; demandeBudget: { numero: string } } | null;
  proformas?: { invoice: { numero: string } }[];
}

/** À quoi la nouvelle facture est rattachée : c'est ce qui la paiera. */
type Rattachement = 'BON' | 'BUDGET' | 'AUCUN';

const RATTACHEMENTS: { valeur: Rattachement; icone: LucideIcon; titre: string; texte: string }[] = [
  { valeur: 'BON', icone: FileText, titre: 'À un bon de commande', texte: 'Elle répond à un bon validé : payée sur ce qui finance le bon (budget ou campagne).' },
  { valeur: 'BUDGET', icone: Landmark, titre: 'À un budget', texte: 'Sans bon : payée sur une ligne accordée d’un budget (mensuel, ponctuel, campagne…).' },
  { valeur: 'AUCUN', icone: Receipt, titre: 'À rien', texte: 'Ancienne facture ou facture isolée : enregistrée seule, payée par la caisse (catégorie au paiement).' },
];

function financementCommande(c: CommandeOption): string {
  if (c.ligneBudget) return `budget ${c.ligneBudget.demandeBudget.numero} · ${c.ligneBudget.designation}`;
  if (c.proformas?.[0]) return `campagne ${c.proformas[0].invoice.numero} (sans budget)`;
  return 'sans budget';
}

interface FactureFournisseurModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  fournisseurs: Fournisseur[];
  onFournisseurCreated: (fournisseur: Fournisseur) => void;
  initialData?: FactureFournisseurData | null;
}

export function FactureFournisseurModal({
  isOpen,
  onClose,
  onSuccess,
  fournisseurs,
  onFournisseurCreated,
  initialData = null,
}: FactureFournisseurModalProps) {
  const [formData, setFormData] = useState(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFournisseurModalOpen, setIsFournisseurModalOpen] = useState(false);
  // Bons de commande du prestataire choisi : toute nouvelle facture répond à l'un d'eux.
  const [commandes, setCommandes] = useState<CommandeOption[]>([]);
  // Nouvelle facture : rattachement choisi explicitement (un « Fournisseur » passe toujours par un bon).
  const [rattachement, setRattachement] = useState<Rattachement | ''>('');
  // Lecture automatique de la facture déposée (nouvelle facture) : scan / photo → saisie à la main.
  const [lecture, setLecture] = useState<ResultatLecturePrestataire | null>(null);
  const [lectureEnCours, setLectureEnCours] = useState(false);
  const [prefillPrestataire, setPrefillPrestataire] = useState<React.ComponentProps<typeof FournisseurModal>['prefill']>(null);
  const numeroLecture = useRef(0);
  // Fiche du prestataire à compléter d'après la facture (cases cochées).
  const [choixFiche, setChoixFiche] = useChoixFiche(lecture?.ficheFournisseur);
  // Rattachement choisi, lu par la lecture en cours (sans la relancer).
  const rattachementRef = useRef(rattachement);
  rattachementRef.current = rattachement;

  useEffect(() => {
    if (!isOpen || !formData.fournisseurId) {
      setCommandes([]);
      return;
    }
    fetch(`/api/fournisseurs/commandes?fournisseurId=${formData.fournisseurId}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((liste: CommandeOption[]) => setCommandes(liste.filter((c) => c.statut !== 'ANNULEE' && c.statut !== 'BROUILLON')))
      .catch(() => setCommandes([]));
  }, [isOpen, formData.fournisseurId]);

  const isEditing = !!initialData;
  const isLocked = isEditing && (initialData?.status === 'PAYEE' || initialData?.status === 'ANNULEE');
  const hasPieceJointe = isEditing && !!initialData?.pieceJointe;
  const lockedStatusLabel = initialData?.status === 'ANNULEE' ? 'annulée' : 'payée';

  useEffect(() => {
    if (!isOpen) return;
    if (initialData) {
      setFormData({
        reference: initialData.reference,
        montant: String(initialData.montant),
        date: new Date(initialData.date),
        fournisseurId: initialData.fournisseurId,
        status: initialData.status,
        commandeId: initialData.commandeId ?? '',
        ligneBudgetId: '',
      });
    } else {
      setFormData(emptyForm);
    }
    setFile(null);
    setRattachement('');
    setLecture(null);
    setLectureEnCours(false);
  }, [isOpen, initialData]);

  // Nouvelle facture : le document est lu dès qu'il est choisi, puis relu à chaque changement de
  // prestataire ou de bon (les contrôles en dépendent). Seule la dernière lecture compte.
  useEffect(() => {
    if (!isOpen || isEditing || !file) {
      setLecture(null);
      return;
    }
    const numero = ++numeroLecture.current;
    setLectureEnCours(true);
    lireFacturePrestataire(file, formData.fournisseurId, formData.commandeId)
      .then((r) => {
        if (numero !== numeroLecture.current) return;
        setLecture(r);
        if (!r.lisible || !r.lecture) return;
        const l = r.lecture;
        const bonsOk = r.bons.filter((b) => b.correspond);
        const bonAuto = bonsOk.length === 1 ? bonsOk[0] : null;
        setFormData((prev) => {
          const fournisseurId = prev.fournisseurId || r.prestataire?.id || '';
          const commandeId = prev.commandeId || (fournisseurId && bonAuto && rattachementRef.current !== 'BUDGET' && rattachementRef.current !== 'AUCUN' ? bonAuto.id : '');
          const bon = r.bons.find((b) => b.id === commandeId) ?? commandes.find((c) => c.id === commandeId);
          return {
            ...prev,
            fournisseurId,
            commandeId,
            reference: l.reference ?? prev.reference,
            date: l.dateEmission ? new Date(`${l.dateEmission}T12:00:00`) : prev.date,
            // Facture d'un bon : le montant enregistré est celui du bon (contrôlé : même montant).
            montant: bon ? String(bon.montantNet) : l.total !== null ? String(l.total) : prev.montant,
          };
        });
        if (!formData.fournisseurId && r.prestataire) {
          const type = fournisseurs.find((f) => f.id === r.prestataire!.id)?.typeFournisseur ?? r.prestataire.typeFournisseur;
          setRattachement(bonAuto || exigeBonDeCommande(type) ? 'BON' : '');
        } else if (formData.fournisseurId && !formData.commandeId && bonAuto && (rattachementRef.current === '' || rattachementRef.current === 'BON')) {
          setRattachement('BON');
        }
      })
      .catch((e: unknown) => {
        if (numero !== numeroLecture.current) return;
        setLecture(null);
        toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (numero === numeroLecture.current) setLectureEnCours(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relue seulement quand le fichier ou les choix changent
  }, [isOpen, isEditing, file, formData.fournisseurId, formData.commandeId]);

  const documentLu = !isEditing && !!lecture?.lisible && !!lecture.lecture;
  const refusLecture = documentLu ? lecture!.controles.find((c) => c.niveau === 'BLOQUANT')?.message ?? null : null;
  // Facture déjà lue (modification) : référence, montant, date et prestataire ne se modifient plus.
  const verrouLecture = documentLu || (isEditing && !!initialData?.lueAutomatiquement);

  const creerPrestataireDepuisFacture = () => {
    const e = lecture?.lecture?.emetteur;
    setPrefillPrestataire(e ? { entreprise: e.nom ?? '', ifu: e.ifu ?? '', contact: e.contact ?? '', adresse: e.adresse ?? '', email: e.email ?? '' } : null);
    setIsFournisseurModalOpen(true);
  };

  // Changer de prestataire efface le rattachement (ses bons ne sont plus les mêmes).
  const choisirPrestataire = (id: string, typeFournisseur?: string | null) => {
    setFormData((prev) => ({ ...prev, fournisseurId: id, commandeId: '', ligneBudgetId: '' }));
    setRattachement(id && exigeBonDeCommande(typeFournisseur) ? 'BON' : '');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFile(e.target.files[0] ?? null);
    }
  };

  const handleFournisseurCreated = (newFournisseur: Fournisseur) => {
    onFournisseurCreated(newFournisseur);
    choisirPrestataire(newFournisseur.id, newFournisseur.typeFournisseur);
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      onClose();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (refusLecture) {
      toast.error(refusLecture);
      return;
    }
    if (isLocked) {
      if (!file) {
        toast.error('Veuillez sélectionner un fichier à ajouter.');
        return;
      }
    } else if (!formData.fournisseurId) {
      toast.error('Veuillez sélectionner un prestataire.');
      return;
    } else if (!isEditing && !rattachement) {
      toast.error('Choisissez à quoi rattacher la facture : un bon de commande, un budget, ou rien.');
      return;
    } else if (!isEditing && rattachement === 'BON' && !formData.commandeId) {
      toast.error('Choisissez le bon de commande auquel répond cette facture.');
      return;
    } else if (!isEditing && rattachement === 'BUDGET' && !formData.ligneBudgetId) {
      toast.error('Choisissez le budget puis la ligne qui paie cette facture.');
      return;
    }

    setIsSubmitting(true);

    const data = new FormData();
    if (!isLocked) {
      data.append('reference', formData.reference);
      data.append('montant', formData.montant);
      data.append('date', formData.date.toISOString());
      data.append('fournisseurId', formData.fournisseurId);
      data.append('status', formData.status);
      if (rattachement === 'BON' && formData.commandeId) data.append('commandeId', formData.commandeId);
      else if (rattachement === 'BUDGET' && formData.ligneBudgetId) data.append('ligneBudgetId', formData.ligneBudgetId);
    }
    if (file) {
      data.append('pieceJointe', file);
      if (!isEditing) data.append('majFiche', champsFicheAEnvoyer(lecture?.ficheFournisseur, choixFiche));
    }

    try {
      const url = isEditing
        ? `/api/factures-fournisseurs/${initialData!.id}`
        : '/api/factures-fournisseurs';
      const response = await fetch(url, { method: isEditing ? 'PATCH' : 'POST', body: data });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Une erreur est survenue.');
      }

      toast.success(
        isEditing ? 'Facture prestataire mise à jour avec succès !' : 'Facture prestataire créée avec succès !',
      );
      onSuccess();
      onClose();
    } catch (error: unknown) {
      console.error(error);
      const message = error instanceof Error ? error.message : String(error);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedFournisseur = fournisseurs.find((f) => f.id === formData.fournisseurId);

  return (
    <>
      <FournisseurModal
        isOpen={isFournisseurModalOpen}
        onClose={() => {
          setIsFournisseurModalOpen(false);
          setPrefillPrestataire(null);
        }}
        onSuccess={handleFournisseurCreated}
        prefill={prefillPrestataire}
      />
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {isEditing ? 'Modifier la facture prestataire' : 'Ajouter une facture prestataire'}
            </DialogTitle>
          </DialogHeader>

          {isLocked && (
            <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
              <Lock className="h-4 w-4 mt-0.5 shrink-0" />
              <p>
                Cette facture est <strong>{lockedStatusLabel}</strong> et ne peut plus être modifiée.{' '}
                {hasPieceJointe
                  ? 'La pièce jointe est déjà présente.'
                  : "Vous pouvez uniquement ajouter la pièce jointe manquante."}
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {!isEditing && (
              <div className="space-y-2 rounded-md border border-dashed p-3">
                <label htmlFor="pieceJointe" className="flex items-center gap-2 font-medium">
                  <ScanText className="h-4 w-4 text-indigo-600" /> Facture du prestataire (PDF de la facture normalisée, scan ou photo)
                </label>
                <Input id="pieceJointe" type="file" accept="application/pdf,image/*" onChange={handleFileChange} />
                {!file && (
                  <p className="text-xs text-muted-foreground">
                    Déposez d&apos;abord la facture : une facture normalisée est lue et le formulaire se remplit tout seul. Un scan ou une photo se remplit à la main.
                  </p>
                )}
                <LectureFactureApercu
                  resultat={lecture}
                  enCours={lectureEnCours}
                  messageIllisible="Lecture automatique impossible (scan, photo ou autre document) : remplissez le formulaire à la main."
                  piedDePage="La référence, la date et le montant viennent de la facture : ils ne se modifient pas. Facture d'un bon de commande : le montant enregistré est celui du bon."
                  fiche={refusLecture ? null : lecture?.ficheFournisseur}
                  choixFiche={choixFiche}
                  onChoixFiche={setChoixFiche}
                />
                {documentLu && !formData.fournisseurId && !refusLecture && (
                  <div className="space-y-2 rounded-md border bg-amber-50/60 p-2 text-sm">
                    <p className="text-xs">
                      Prestataire de la facture : <strong>{lecture!.lecture!.emetteur.nom ?? '—'}</strong>
                      {lecture!.lecture!.emetteur.ifu ? ` (IFU ${lecture!.lecture!.emetteur.ifu})` : ''}.{' '}
                      {lecture!.candidats.length > 0 ? 'Est-ce l\u2019un de ces prestataires ?' : 'Aucune fiche ne lui ressemble.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {lecture!.candidats.map((c) => (
                        <Button key={c.id} type="button" size="sm" variant="outline" onClick={() => choisirPrestataire(c.id, fournisseurs.find((f) => f.id === c.id)?.typeFournisseur ?? c.typeFournisseur)}>
                          {c.nom}
                          <span className="ml-1 text-xs text-muted-foreground">{Math.round(c.score * 100)} %{c.ifu ? '' : ' · sans IFU'}</span>
                        </Button>
                      ))}
                      <Button type="button" size="sm" onClick={creerPrestataireDepuisFacture}>
                        <UserPlus className="mr-1 h-4 w-4" /> Créer sa fiche (préremplie)
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">Ou choisissez un autre prestataire existant dans la liste ci-dessous.</p>
                  </div>
                )}
              </div>
            )}
            {refusLecture && (
              <p className="rounded-md border border-red-300 bg-red-50 p-2 text-sm font-medium text-red-700">{refusLecture}</p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label>Prestataire *</label>
                {isLocked || (isEditing && verrouLecture) ? (
                  <div className="rounded-md border bg-muted px-3 py-2 text-sm">
                    {selectedFournisseur?.entreprise ?? '—'}
                  </div>
                ) : (
                  <FournisseurCombobox
                    fournisseurs={fournisseurs}
                    value={formData.fournisseurId}
                    onChange={(id) => choisirPrestataire(id, fournisseurs.find((f) => f.id === id)?.typeFournisseur)}
                    onAddNew={() => setIsFournisseurModalOpen(true)}
                  />
                )}
              </div>
              {!isEditing && (
                <div className="space-y-3 md:col-span-2">
                  <label>Cette facture est rattachée… *</label>
                  {!formData.fournisseurId ? (
                    <p className="text-xs text-muted-foreground">Choisissez d&apos;abord le prestataire.</p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {RATTACHEMENTS.map((r) => {
                        const Icone = r.icone;
                        const reserveAuBon = r.valeur !== 'BON' && exigeBonDeCommande(selectedFournisseur?.typeFournisseur);
                        return (
                          <button
                            key={r.valeur}
                            type="button"
                            disabled={reserveAuBon}
                            onClick={() => {
                              setRattachement(r.valeur);
                              setFormData((prev) => ({ ...prev, commandeId: '', ligneBudgetId: '' }));
                            }}
                            title={reserveAuBon ? 'Un « Fournisseur » passe toujours par un bon de commande.' : undefined}
                            className={cn(
                              'flex flex-col gap-1 rounded-md border p-3 text-left text-sm transition-colors',
                              rattachement === r.valeur ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-muted/50',
                              reserveAuBon && 'cursor-not-allowed opacity-50 hover:bg-transparent'
                            )}
                          >
                            <span className="flex items-center gap-2 font-medium">
                              <Icone className="h-4 w-4" /> {r.titre}
                            </span>
                            <span className="text-xs text-muted-foreground">{r.texte}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {formData.fournisseurId && exigeBonDeCommande(selectedFournisseur?.typeFournisseur) && (
                    <p className="text-xs text-muted-foreground">Ce prestataire est un « Fournisseur » : sa facture répond toujours à un bon de commande.</p>
                  )}

                  {rattachement === 'BON' && (
                    <div className="space-y-1.5">
                      <Select value={formData.commandeId || undefined} onValueChange={(v) => setFormData((prev) => ({ ...prev, commandeId: v }))}>
                        <SelectTrigger>
                          <SelectValue placeholder={commandes.length ? 'Choisir le bon de commande validé' : 'Aucun bon de commande validé pour ce prestataire'} />
                        </SelectTrigger>
                        <SelectContent>
                          {commandes.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.numero} — {fcfa(c.montantNet)} · {financementCommande(c)}
                              {lecture?.bons.some((b) => b.id === c.id && b.correspond) ? ' · ✓ montant de la facture' : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {formData.commandeId ? (
                        <p className="text-xs text-muted-foreground">
                          Payée sur ce qui finance le bon ({financementCommande(commandes.find((c) => c.id === formData.commandeId) ?? { id: '', numero: '', statut: '', montantNet: 0 })}) ; son montant doit être celui du bon. Elle passera « payée » au paiement du solde.
                        </p>
                      ) : commandes.length === 0 ? (
                        <p className="text-xs text-amber-700">Ce prestataire n&apos;a aucun bon de commande validé : un bon en brouillon doit d&apos;abord être rattaché à une ligne accordée ou validé par la direction.</p>
                      ) : null}
                    </div>
                  )}

                  {rattachement === 'BUDGET' && (
                    <LigneBudgetFactureField
                      montant={Number(formData.montant) || 0}
                      value={formData.ligneBudgetId}
                      onChange={(id) => setFormData((prev) => ({ ...prev, ligneBudgetId: id }))}
                    />
                  )}

                  {rattachement === 'AUCUN' && (
                    <p className="rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">
                      La facture est enregistrée seule, en attente. Pour la régler : <strong>Appliquer le paiement</strong> (sortie de la caisse, catégorie
                      choisie à ce moment-là), ou, si elle a déjà été réglée autrefois, menu de statut → <strong>Payée (réglée hors plateforme)</strong>.
                    </p>
                  )}
                </div>
              )}
              <div className="space-y-2">
                <label htmlFor="reference">Référence de la facture *</label>
                <Input
                  id="reference"
                  name="reference"
                  value={formData.reference}
                  onChange={handleChange}
                  required
                  disabled={isLocked || verrouLecture}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="montant">Montant (XOF) *</label>
                <Input
                  id="montant"
                  name="montant"
                  type="number"
                  value={formData.montant}
                  onChange={handleChange}
                  required
                  disabled={isLocked || verrouLecture}
                />
              </div>
              <div className="space-y-2">
                <label>Date de la facture *</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant={'outline'}
                      className="w-full justify-start text-left font-normal"
                      disabled={isLocked || verrouLecture}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {formData.date ? format(formData.date, 'PPP', { locale: fr }) : <span>Choisir une date</span>}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0">
                    <Calendar
                      mode="single"
                      selected={formData.date}
                      onSelect={(date) => date && setFormData((prev) => ({ ...prev, date }))}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label>Statut</label>
                {/* En modification, le statut se change depuis le menu de statut de la liste (droits,
                    preuve du paiement, historique). */}
                <Select
                  value={formData.status}
                  onValueChange={(value) => setFormData((prev) => ({ ...prev, status: value }))}
                  disabled={isLocked || isEditing}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EN_ATTENTE">En attente</SelectItem>
                    {/* « Payée » : uniquement par le paiement du solde depuis le budget. */}
                    <SelectItem value="PAYEE" disabled>Payée</SelectItem>
                    <SelectItem value="ANNULEE">Annulée</SelectItem>
                  </SelectContent>
                </Select>
                {isEditing && !isLocked && (
                  <p className="text-xs text-muted-foreground">Pour changer le statut, utilisez le menu de statut dans la liste.</p>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="pieceJointe">Pièce jointe (PDF, Image)</label>
                {!isEditing ? (
                  <p className="flex h-9 items-center text-xs text-muted-foreground">{file ? file.name : 'Déposée en haut du formulaire.'}</p>
                ) : isLocked && hasPieceJointe ? (
                  <div className="flex items-center h-9">
                    <AttachmentPreviewButton url={initialData!.pieceJointe} title={`Facture ${initialData!.reference}`} />
                  </div>
                ) : (
                  <Input id="pieceJointe" type="file" onChange={handleFileChange} />
                )}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                {isLocked && hasPieceJointe ? 'Fermer' : 'Annuler'}
              </Button>
              {!(isLocked && hasPieceJointe) && (
                <Button type="submit" loading={isSubmitting} disabled={isSubmitting || lectureEnCours || !!refusLecture}>
                  {isSubmitting ? 'Enregistrement...' : isEditing ? 'Enregistrer les modifications' : 'Enregistrer la facture'}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
