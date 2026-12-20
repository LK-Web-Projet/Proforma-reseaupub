/* eslint-disable @typescript-eslint/no-unused-vars */
"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import { useRouter } from "next-nprogress-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { 
    FileText, Receipt, Upload, Trash2, PlusCircle, 
    Send, Download, Mail, Phone, MapPin, 
    User, Briefcase, Calendar, ShieldCheck,
    Clock, Ban,
    History, Landmark, CheckCircle2, ChevronLeft,
    AlertCircle, ExternalLink, Calculator,
    Edit3, Save, X, Info, Package, Wallet, CheckSquare, Archive, LucideIcon,
    Megaphone, Undo2, CalendarClock
} from "lucide-react";
import { MotifRevisionDialog, type RevisionDemandee } from "@/components/proforma/MotifRevisionDialog";
import { MotifPerteBanniere, MotifPerteDialog, type SaisiePerte } from "@/components/proforma/MotifPerteDialog";
import { perteDemandee } from "@/lib/motifPerte";
import { numeroAvecVersion } from "@/lib/proformaVersion";
import { EcheancierCard } from "@/components/proforma/EcheancierCard";
import { echeancierParDefaut, lireEcheancier, type Echeance } from "@/lib/echeancier";
import { dateValiditeParDefaut, enAttenteClient, estExpiree, jourValidite, libelleJour, validiteEffective } from "@/lib/validiteProforma";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { LignesProduitsEditeur, type ChampLigneProduit } from "@/components/proforma/LignesProduitsEditeur";
import { RemiseControle } from "@/components/proforma/RemiseControle";
import { RemiseAccordBanniere, type EtatRemiseProforma } from "@/components/proforma/RemiseAccordBanniere";
import { cn } from "@/lib/utils";
import { ProduitModal } from "@/components/ProduitModal";
import { useDroits } from "@/components/DroitsProvider";
import { droitChangementStatutProforma } from "@/lib/permissions";
import { verrouProforma } from "@/lib/proformaVerrou";
import { paiementEnFcfa } from "@/lib/devises";
import { AnnulerEcritureDialog, type EcritureAAnnuler } from "@/components/caisse/AnnulerEcritureDialog";
import { DEVISE_OPTIONS, STATUT_FACTURE_OPTIONS, DISCOUNT_TYPE_OPTIONS, StatutFacture, UniteDuree, Devise } from "@/lib/constants";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { BudgetDepenseDialog, type BudgetDepenseDialogLigne, type CommandeDeLigne, type FacturePrestataire } from "@/components/budget/BudgetDepenseDialog";
import { ChoixLigneBudgetDialog, type BudgetDepenseOption } from "@/components/depenses/ChoixLigneBudgetDialog";
import { RentabiliteCampagneCard } from "@/components/proforma/RentabiliteCampagneCard";
import { LotPaiementDetail, type LotPaiementResume } from "@/components/depenses/LotPaiementDetail";
import { useMoyensPaiement } from "@/lib/useMoyensPaiement";
import { PiecesProformaCard, type DocumentProforma } from "@/components/proforma/PiecesProformaCard";
import { HistoriqueProformaCard } from "@/components/proforma/HistoriqueProformaCard";
import { EncaissementClientDialog } from "@/components/caisse/EncaissementClientDialog";
import { DepenseCampagneDialog } from "@/components/caisse/DepenseCampagneDialog";
import { natureEncaissementLabel } from "@/lib/encaissement";
import { ProformaFicheSkeleton } from "@/components/proforma/ProformaFicheSkeleton";
import type { TypeDocumentProformaValue } from "@/lib/proformaPieces";
import { CampagneProformaDialog, type SaisieCampagne } from "@/components/proforma/CampagneProformaDialog";
import { enregistrerCampagneProforma } from "@/components/proforma/NomCampagne";
import { libelleCampagneProforma, type CampagneDeProforma } from "@/lib/campagneProforma";
import { TAUX_TVA } from "@/lib/taxes";

type Campagne = {
  id: string;
  nom: string;
  numero: string;
  statut: string;
  dateDebut: string;
  dateFin: string;
};

type Paiement = {
  id: string;
  montant: number;
  datePaiement: string;
  methode?: string | null;
  reference?: string | null;
  notes?: string | null;
  type: 'PAIEMENT' | 'DEPENSE';
  cashJournalEntryId?: number | null;
  /** Montant FCFA entré en caisse, quand la proforma est dans une autre devise. */
  montantFcfa?: number | null;
  /** Ligne qui annule une autre (montant négatif), ou ligne annulée par celle indiquée. */
  paiementAnnuleId?: string | null;
  annulation?: { id: string; notes: string | null } | null;
  /** Dépense reçue de CampTrack sans ligne de budget, sur une campagne qui a un budget. */
  aRattacherBudget?: boolean;
  /** Encaissement : nature (total, acompte, tranche, solde) et facture normalisée réglée. */
  natureEncaissement?: string | null;
  factureDocument?: { id: string; numeroFacture: string | null; fileName: string | null; url: string } | null;
  cashJournalEntry?: {
    attachments: {
      id: string;
      url: string;
      fileName: string;
    }[];
    // Origine de la dépense : la même écriture de caisse porte la dépense de budget et le lot.
    budgetDepense?: {
      id: string;
      nature: string;
      source: string;
      annuleeAt: string | null;
      demandeBudget: { id: string; numero: string };
      ligne: { designation: string };
      commande: { id: string; numero: string; fournisseurId: string } | null;
      factureFournisseur: { reference: string } | null;
      _count: { attachments: number };
    } | null;
    lotPaiement?: LotPaiementResume | null;
  } | null;
};

const estAnnule = (p: Paiement) => !!p.annulation || !!p.paiementAnnuleId || !!p.cashJournalEntry?.budgetDepense?.annuleeAt;

/** D'où vient une dépense de la proforma : budget (ligne, bon, facture), CampTrack, ou hors budget. */
function OrigineDepense({ p }: { p: Paiement }) {
  if (p.type !== 'DEPENSE') return null;
  const bd = p.cashJournalEntry?.budgetDepense;
  const lot = p.cashJournalEntry?.lotPaiement;
  const pastille = 'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium';
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {bd ? (
        <a href={`/budget/demandes/${bd.demandeBudget.id}`} className={`${pastille} bg-indigo-50 text-indigo-700 hover:underline`}>
          Budget {bd.demandeBudget.numero} · {bd.ligne.designation}
        </a>
      ) : p.aRattacherBudget ? (
        <span className={`${pastille} bg-orange-100 text-orange-800`}>À rattacher au budget</span>
      ) : (
        <span className={`${pastille} bg-slate-100 text-slate-600`}>Hors budget</span>
      )}
      {bd?.commande && (
        <a href={`/fournisseur/${bd.commande.fournisseurId}/commandes/${bd.commande.id}`} className={`${pastille} bg-blue-50 text-blue-700 hover:underline`}>
          {bd.nature === 'AVANCE' ? 'Avance' : bd.nature === 'SOLDE' ? 'Solde' : 'BC'} {bd.commande.numero}
        </a>
      )}
      {bd?.factureFournisseur && <span className={`${pastille} bg-blue-50 text-blue-700`}>Facture {bd.factureFournisseur.reference}</span>}
      {lot && <span className={`${pastille} bg-emerald-50 text-emerald-700`}>CampTrack · lot {lot.reference} ({lot.nbBeneficiaires} bénéf.)</span>}
      {bd?.annuleeAt && <span className={`${pastille} bg-red-100 text-red-700`}>Annulée</span>}
      {lot && <LotPaiementDetail lot={lot} className="w-full" />}
    </div>
  );
}

type Facture = CampagneDeProforma & {
  id: string;
  numero: string;
  dateCreation: string;
  dateValidite?: string | null;
  dateValidation?: string | null;
  version?: number;
  versionPartagee?: boolean;
  dateFinPrestation?: string | null;
  remiseAccordTaux?: number | string | null;
  echeances?: { libelle: string; pourcentage: number | string; type: string; jours: number; dateFixe: string | null; ordre: number }[];
  objet: string;
  statut: StatutFacture;
  totalHT: number;
  tva: number;
  totalTTC: number;
  resteAPayer: number;
  paiements: Paiement[];
  societeNom: string;
  societeIFU: string;
  societeAdresse?: string;
  devise: Devise;
  info?: string | null;
  isTaxExempt?: boolean | null;
  isDiscountEnabled?: boolean | null;
  discountType?: "POURCENTAGE" | "MONTANT" | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  remiseTaux?: EtatRemiseProforma["remiseTaux"];
  remiseMotif?: EtatRemiseProforma["remiseMotif"];
  remiseAccord?: EtatRemiseProforma["remiseAccord"];
  remiseDemandeePar?: EtatRemiseProforma["remiseDemandeePar"];
  remiseDecidePar?: EtatRemiseProforma["remiseDecidePar"];
  remiseDecideLe?: EtatRemiseProforma["remiseDecideLe"];
  remiseDecisionCommentaire?: EtatRemiseProforma["remiseDecisionCommentaire"];
  motifPerte?: string | null;
  motifPerteDetail?: string | null;
  perteLe?: string | null;
  perteParNom?: string | null;
  client: {
    id: string;
    nom: string;
    email?: string;
    telephone?: string;
    adresse?: string;
    ifu?: string;
  };
  produits: Array<{
    id: string;
    produitId: string;
    designation: string;
    quantite: number;
    prixUnitaire: number;
    duree?: number;
    uniteDuree?: UniteDuree;
    montantTotal: number;
    includeduree?: boolean;
  }>;
  gestionnaires: Array<{
    gestionnaireId: string;
    gestionnaire: { prenom: string; nom: string };
  }>;
  documents: DocumentProforma[];
  paymentConditionPercentage?: number | null;
};

const computeLineTotal = (p: Partial<Facture["produits"][number]>) => {
  const quantite = Number(p.quantite) || 0;
  const prixUnitaire = Number(p.prixUnitaire) || 0;
  const duree = Number(p.duree) || 1;
  const inclureDuree = p.includeduree ?? false;
  return inclureDuree ? quantite * prixUnitaire * duree : quantite * prixUnitaire;
};

const statusConfig: Record<string, { label: string; color: string; icon: LucideIcon }> = {
    "Brouillon": { label: "Brouillon", color: "bg-slate-100 text-slate-700", icon: Clock },
    "Envoyer": { label: "Envoyée", color: "bg-blue-100 text-blue-700", icon: Mail },
    "Valider": { label: "Validée", color: "bg-indigo-100 text-indigo-700", icon: CheckCircle2 },
    "Payer": { label: "En Paiement", color: "bg-orange-100 text-orange-700", icon: Wallet },
    "Solde": { label: "Soldée", color: "bg-green-100 text-green-700", icon: CheckSquare },
    "Annuler": { label: "Annulée", color: "bg-red-100 text-red-700", icon: Ban },
    "Archiver": { label: "Archivée", color: "bg-gray-100 text-gray-700", icon: Archive },
};

export default function FactureDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [facture, setFacture] = useState<Facture | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  // Droits d'action (Paramètres → Rôles) : boutons masqués à l'écran, vérifiés par le serveur.
  const { peut } = useDroits();
  const peutModifierContenu = peut("proforma.modifier");
  const peutChangerUnStatut = ["proforma.changerStatut", "proforma.valider", "proforma.annuler"].some((k) => peut(k));
  // Avec seulement un droit de statut, le mode « Modifier » ne propose que le statut.
  // Même chose quand le contenu est verrouillé (argent reçu, bon du client ou facture jointe…).
  const aRecette = (facture?.paiements ?? []).some((p) => p.type === 'PAIEMENT' && !estAnnule(p));
  const verrou = facture ? verrouProforma({ statut: facture.statut, documents: facture.documents, aRecette }) : null;
  const editionContenu = isEditing && peutModifierContenu && !verrou;
  // Date de validité de l'offre : affichée tant que la proforma n'a pas été validée.
  const validite = facture ? validiteEffective(facture) : null;
  const validiteExpiree = !!validite && estExpiree(validite);
  const [jourValiditeSaisi, setJourValiditeSaisi] = useState("");
  // Modification d'une proforma déjà vue par le client : le serveur demande le motif de la nouvelle version.
  const [revision, setRevision] = useState<RevisionDemandee | null>(null);
  // Archivage ou annulation (affaire perdue) : statut demandé, en attente du motif.
  const [perteCible, setPerteCible] = useState<string | null>(null);
  // Motif d'une remise au-dessus du seuil (remise encadrée), envoyé avec la modification.
  const [motifRemise, setMotifRemise] = useState("");
  // Échéancier en vigueur (celui qui découle de l'acompte pour une proforma sans tranches) et sa saisie.
  const echeancier: Echeance[] = facture
    ? facture.echeances?.length
      ? lireEcheancier(facture.echeances)
      : echeancierParDefaut(facture.paymentConditionPercentage)
    : [];
  const [echeancierSaisi, setEcheancierSaisi] = useState<Echeance[]>([]);
  // À l'ouverture du mode modification, le champ part de la date en vigueur.
  useEffect(() => {
    if (isEditing && facture) {
      setJourValiditeSaisi(jourValidite(validiteEffective(facture)));
      setEcheancierSaisi(facture.echeances?.length ? lireEcheancier(facture.echeances) : echeancierParDefaut(facture.paymentConditionPercentage));
    }
  }, [isEditing, facture]);
  const [aAnnuler, setAAnnuler] = useState<EcritureAAnnuler | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState<Partial<Facture> & { gestionnaireId?: string | null }>({});

  const [allGestionnaires, setAllGestionnaires] = useState<{id: string, nom: string, prenom: string, actif?: boolean}[]>([]);
  const [allProduits, setAllProduits] = useState<{id: string, nom: string, prixUnitaire: number, actif: boolean}[]>([]);
  const [isProduitModalOpen, setIsProduitModalOpen] = useState(false);
  const [activeProductRowIndex, setActiveProductRowIndex] = useState<number | null>(null);

  // Pièces : fenêtre d'ajout ouverte d'office (ex. facture normalisée juste après un encaissement) ;
  // historique rechargé après chaque action.
  const [ajoutPiece, setAjoutPiece] = useState<TypeDocumentProformaValue | null>(null);
  // Nom de campagne : fenêtre obligatoire au passage à « Validée », ou pour le donner / le corriger.
  const [fenetreCampagne, setFenetreCampagne] = useState<"VALIDATION" | "CORRECTION" | null>(null);
  const [versionHistorique, setVersionHistorique] = useState(0);

  // Encaissement (nature + facture normalisée) et dépense d'une campagne sans budget : fenêtres
  // communes avec le journal de caisse (components/caisse).
  const [encaissementOuvert, setEncaissementOuvert] = useState(false);
  const [depenseSansBudget, setDepenseSansBudget] = useState<CommandeDeLigne[] | null>(null);

  const [isProofDialogOpen, setIsProofDialogOpen] = useState(false);
  const [selectedPaiementId, setSelectedPaiementId] = useState<string | null>(null);
  const [proofFiles, setProofFiles] = useState<FileList | null>(null);
  const [isUploadingProof, setIsUploadingProof] = useState(false);

  const [campagnes, setCampagnes] = useState<Campagne[]>([]);
  const { libelle: libelleMoyenPaiement } = useMoyensPaiement();
  // Droits : « Saisir au journal de caisse » (dépense d'une campagne sans budget) et « Enregistrer
  // les dépenses de budget » (dépense d'une campagne avec budget, sur une de ses lignes).
  const [peutSaisirCaisse, setPeutSaisirCaisse] = useState(false);
  const [peutPayerBudget, setPeutPayerBudget] = useState(false);
  // Accueil : petites dépenses en espèces, plafonnées (sans le droit comptable).
  const [plafondPetiteDepense, setPlafondPetiteDepense] = useState<number | null>(null);
  const [droitsCharges, setDroitsCharges] = useState(false);
  // Dépense : avec budget → choix de la ligne puis même fenêtre que la fiche budget ; sans budget →
  // sortie directe, bon de commande facultatif.
  const [budgetsDepense, setBudgetsDepense] = useState<BudgetDepenseOption[]>([]);
  const [facturesPrestataires, setFacturesPrestataires] = useState<FacturePrestataire[]>([]);
  const [choixLigneOuvert, setChoixLigneOuvert] = useState(false);
  const [depenseBudget, setDepenseBudget] = useState<{ demandeId: string; typeBudget?: string; modePaiement: string; ligne: BudgetDepenseDialogLigne } | null>(null);

  useEffect(() => {
    fetch('/api/demandes-budget/me-role')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        setPeutSaisirCaisse(!!data?.canSaisirCaisse);
        setPeutPayerBudget(!!data?.canPay);
        setPlafondPetiteDepense(!data?.canPay && data?.canPetiteDepense ? Number(data.plafondPetiteDepense) : null);
      })
      .catch(() => { setPeutSaisirCaisse(false); setPeutPayerBudget(false); })
      .finally(() => setDroitsCharges(true));
  }, []);

  // Arrivée depuis la fiche budget (« Saisir sur la proforma ») : ?depense=<ligneId> ouvre
  // directement la saisie sur cette ligne. Une seule fois.
  const depenseDemandeeRef = useRef(false);
  useEffect(() => {
    if (!droitsCharges || depenseDemandeeRef.current || typeof window === 'undefined') return;
    const ligneId = new URLSearchParams(window.location.search).get('depense');
    if (!ligneId) return;
    depenseDemandeeRef.current = true;
    void ouvrirDepense(ligneId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [droitsCharges]);

  const ouvrirDepense = async (ligneIdVisee?: string) => {
    try {
      const res = await fetch(`/api/factures/${id}/lignes-depense`);
      const data = res.ok ? await res.json() : null;
      if (!data) throw new Error();
      if (data.aBudget) {
        if (!peutPayerBudget && plafondPetiteDepense == null) {
          toast.error("Cette campagne a un budget : ses dépenses sont enregistrées par le comptable (droit « Enregistrer les dépenses de budget »).");
          return;
        }
        setBudgetsDepense(data.budgets);
        setFacturesPrestataires(data.facturesPrestataires ?? []);
        const budgetsListe = data.budgets as BudgetDepenseOption[];
        const budgetVise = ligneIdVisee ? budgetsListe.find((b) => b.lignes.some((l) => l.id === ligneIdVisee)) : undefined;
        const ligneVisee = budgetVise?.lignes.find((l) => l.id === ligneIdVisee);
        if (budgetVise && ligneVisee) {
          setDepenseBudget({
            demandeId: budgetVise.id,
            typeBudget: budgetVise.type,
            modePaiement: budgetVise.modePaiement,
            ligne: {
              id: ligneVisee.id,
              designation: `${ligneVisee.designation} (budget ${budgetVise.numero})`,
              reste: ligneVisee.reste,
              modePaiement: ligneVisee.modePaiement,
              commandes: ligneVisee.commandes,
              facturesPrestataires: (data.facturesPrestataires ?? []).filter((f: FacturePrestataire) => !f.ligneBudgetId || f.ligneBudgetId === ligneVisee.id),
            },
          });
          return;
        }
        setChoixLigneOuvert(true);
        return;
      }
      if (!peutSaisirCaisse) {
        toast.error("Proforma sans budget : la dépense directe demande le droit « Saisir au journal de caisse » (Paramètres → Rôles).");
        return;
      }
      setDepenseSansBudget(data.commandesSansBudget ?? []);
    } catch {
      toast.error("Impossible de préparer la dépense.");
    }
  };

  const fetchFacture = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [factureRes, gestionnairesRes, produitsRes, campagnesRes] = await Promise.all([
        fetch(`/api/factures/${id}`),
        fetch('/api/gestionnaires'),
        fetch('/api/produits'),
        fetch(`/api/factures/${id}/campagnes`),
      ]);

      const data = await factureRes.json();
      if (!data.error) {
        setFacture(data);
        setFormData({ ...data, gestionnaireId: data.gestionnaires?.[0]?.gestionnaireId });
      } else {
        setFacture(null);
      }

      const gestionnairesData = await gestionnairesRes.json();
      setAllGestionnaires(gestionnairesData.error ? [] : gestionnairesData);

      const produitsData = await produitsRes.json();
      setAllProduits(produitsData.error ? [] : produitsData);

      const campagnesData = await campagnesRes.json();
      setCampagnes(Array.isArray(campagnesData) ? campagnesData : []);

    } catch (error) {
      console.error("Failed to fetch initial data", error);
      toast.error("Erreur lors du chargement des données.");
    } finally {
      setLoading(false);
      setVersionHistorique((v) => v + 1);
    }
  }, [id]);

  useEffect(() => {
    fetchFacture();
  }, [fetchFacture]);

  // Arrivée depuis le menu « … » de la liste (« Modifier ») : la fiche s'ouvre directement en mode
  // modification, si la proforma est modifiable (mêmes règles que le bouton « Modifier »).
  const modificationDemandee = useRef(false);
  useEffect(() => {
    if (!facture || modificationDemandee.current) return;
    if (new URLSearchParams(window.location.search).get("modifier") !== "1") return;
    modificationDemandee.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    if (verrou || !(peutModifierContenu || peutChangerUnStatut)) {
      toast.info(verrou ?? "Vous n'avez pas le droit de modifier cette proforma.");
      return;
    }
    setIsEditing(true);
  }, [facture, verrou, peutModifierContenu, peutChangerUnStatut]);

  const handleSendEmail = async () => {
    setIsSending(true);
    try {
      const response = await fetch(`/api/factures/${id}/send-email`, { method: "POST" });
      if (response.ok) { toast.success("E-mail envoyé avec succès !"); await fetchFacture(); }
      else {
        const data = await response.clone().json().catch(() => null);
        toast.error(data?.error ?? ((await response.text().catch(() => "")) || "Erreur lors de l'envoi de l'e-mail."));
      }
    } catch (error) {
      toast.error("Erreur réseau lors de l'envoi.");
    } finally {
      setIsSending(false);
    }
  };

  // Enregistre la modification ; avec le nom de campagne quand elle passe à « Validée ». Lève une
  // erreur portant le message du serveur.
  const envoyerMiseAJour = async (campagne?: SaisieCampagne, motifRevision?: string, perte?: SaisiePerte) => {
    const totalHT = formData.produits?.reduce((acc, p) => acc + computeLineTotal(p), 0) || 0;
    const tva = formData.isTaxExempt ? 0 : totalHT * TAUX_TVA;
    const totalTTC = totalHT + tva;
    const { dateValidite: _dateFiche, ...donneesFiche } = formData;
    const updatedData = {
      ...(editionContenu
        ? { ...donneesFiche, totalHT, tva, totalTTC, produits: formData.produits?.map(p => ({...p, montantTotal: computeLineTotal(p)})), echeancier: echeancierSaisi }
        : { statut: formData.statut }),
      ...(validite && jourValiditeSaisi && jourValiditeSaisi !== jourValidite(validite) ? { dateValidite: jourValiditeSaisi } : {}),
    };

    const res = await fetch(`/api/factures/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...updatedData,
        ...(campagne ?? {}),
        ...(motifRevision ? { motifRevision } : {}),
        ...(perte ?? {}),
        ...(editionContenu && motifRemise.trim() ? { motifRemise: motifRemise.trim() } : {}),
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      if (res.status === 409 && data?.motifRequis) {
        setRevision({ revalidation: !!data.revalidation, budgetLie: !!data.budgetLie, versionSuivante: Number(data.versionSuivante) || 2 });
        return;
      }
      if (res.status === 409 && data?.motifPerteRequis) {
        setPerteCible(String(data.cible || formData.statut));
        return;
      }
      throw new Error(data?.error || "Erreur lors de la mise à jour.");
    }
    await fetchFacture();
    setIsEditing(false);
    setRevision(null);
    setPerteCible(null);
    setMotifRemise("");
    toast.success(
      campagne ? "Proforma validée." : motifRevision ? "Nouvelle version enregistrée." : perte ? (formData.statut === "Annuler" ? "Proforma annulée." : "Proforma archivée.") : "Facture mise à jour avec succès !"
    );
  };

  const enregistrerFinPrestation = async (jour: string | null) => {
    const res = await fetch(`/api/factures/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dateFinPrestation: jour }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || "Erreur lors de l'enregistrement.");
    }
    await fetchFacture();
    toast.success(jour ? "Date de fin de prestation enregistrée." : "Date de fin de prestation effacée.");
  };

  const handleUpdateFacture = async () => {
    if (!formData) return;
    // Passage à « Validée » : le nom de campagne est demandé d'abord (fenêtre obligatoire).
    if (formData.statut === "Valider" && facture?.statut !== "Valider") {
      setFenetreCampagne("VALIDATION");
      return;
    }
    // Archivage (sauf proforma soldée) ou annulation : le motif de perte est demandé d'abord.
    if (facture && perteDemandee(facture.statut, formData.statut)) {
      setPerteCible(formData.statut ?? null);
      return;
    }
    setIsSaving(true);
    try {
      await envoyerMiseAJour();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erreur réseau.");
    } finally {
      setIsSaving(false);
    }
  };

  const confirmerCampagne = async (saisie: SaisieCampagne) => {
    if (fenetreCampagne === "VALIDATION") {
      await envoyerMiseAJour(saisie);
    } else {
      await enregistrerCampagneProforma(String(id), saisie);
      await fetchFacture();
      toast.success("Nom de campagne enregistré.");
    }
    setFenetreCampagne(null);
  };

  const handleDeleteFacture = async () => {
    if (!window.confirm("Supprimer définitivement cette proforma ? Seul un brouillon sans aucun historique peut l'être.")) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/factures/${id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success("Proforma supprimée.");
        router.push("/facture");
        return;
      }
      const data = await res.json().catch(() => null);
      toast.error(data?.error || "Suppression impossible.");
    } catch {
      toast.error("Erreur réseau.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAddProduct = () => {
    const newProduct = { id: `temp-${Date.now()}`, produitId: "", designation: "", quantite: 1, prixUnitaire: 0, duree: 1, uniteDuree: "jour" as UniteDuree, montantTotal: 0, includeduree: false };
    setFormData((prev) => ({ ...prev, produits: [...(prev?.produits || []), newProduct] }));
  };

  const handleRemoveProduct = (index: number) => {
    const newProduits = [...(formData.produits || [])];
    newProduits.splice(index, 1);
    setFormData((prev) => ({ ...prev, produits: newProduits }));
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleProductChange = (index: number, e: { target: { name: string; value: string; type?: string } }) => {
    const { name, value } = e.target;
    const produits = [...(formData.produits || [])] as Facture["produits"];
    const isNumeric = e.target.type === 'number';
    const updatedProduct = { ...produits[index] };
    // @ts-expect-error - Accès dynamique sécurisé par le type
    updatedProduct[name] = isNumeric ? parseFloat(value) : value;
    produits[index] = updatedProduct as Facture["produits"][number];
    setFormData((prev) => ({ ...prev, produits }));
  };

  // Modification d'un champ d'une ligne de produit (éditeur de lignes).
  const modifierLigne = (index: number, champ: ChampLigneProduit, valeur: string | boolean) => {
    if (champ === "includeduree") {
      const prods = [...(formData.produits || [])];
      prods[index] = { ...prods[index], includeduree: valeur === true };
      setFormData((prev) => ({ ...prev, produits: prods as Facture["produits"] }));
      return;
    }
    const numerique = champ === "quantite" || champ === "prixUnitaire" || champ === "duree";
    handleProductChange(index, { target: { name: champ, value: String(valeur), type: numerique ? "number" : "text" } });
  };

  const handleProduitSelected = (index: number, produitId: string) => {
    const selected = allProduits.find((p) => p.id === produitId);
    const produits = [...(formData.produits || [])] as Facture["produits"];
    produits[index] = {
      ...produits[index],
      produitId,
      designation: selected?.nom ?? produits[index].designation,
      prixUnitaire: selected?.prixUnitaire ?? produits[index].prixUnitaire,
    };
    setFormData((prev) => ({ ...prev, produits }));
  };

  const handleProduitCreated = (produit: { id: string; nom: string; prixUnitaire: number; actif: boolean }) => {
    setAllProduits((prev) => [...prev, produit]);
    if (activeProductRowIndex !== null) {
      handleProduitSelected(activeProductRowIndex, produit.id);
    }
  };

  const handleUploadProof = async () => {
    if (!selectedPaiementId || !proofFiles || proofFiles.length === 0) return;
    setIsUploadingProof(true);
    const data = new FormData();
    data.append('paiementId', selectedPaiementId);
    Array.from(proofFiles).forEach(f => data.append('files', f));

    try {
      const res = await fetch(`/api/factures/${id}/paiements/upload-proof`, { method: 'POST', body: data });
      if (res.ok) {
        setIsProofDialogOpen(false);
        setProofFiles(null);
        setSelectedPaiementId(null);
        toast.success("Preuve(s) uploadée(s) !");
        await fetchFacture();
      } else {
        toast.error("Échec de l'upload des preuves.");
      }
    } catch (e) { toast.error("Erreur réseau."); }
    finally { setIsUploadingProof(false); }
  };

  if (loading) return <ProformaFicheSkeleton />;
  if (!facture) return <div className="text-center p-20 font-bold text-red-500">Facture introuvable.</div>;

  const displayDevise = editionContenu ? formData.devise : facture.devise;
  const formatMoney = (val: number) => Number(val).toLocaleString("fr-FR", { style: "currency", currency: displayDevise || "XOF", maximumFractionDigits: 0 });
  const status = statusConfig[facture.statut] || { label: facture.statut, color: "bg-gray-100", icon: FileText };
  const libelleCampagne = libelleCampagneProforma(facture);
  // Nom de campagne : se donne ou se corrige une fois la proforma validée (droit « Valider » ou
  // « Modifier le contenu »), même quand elle n'est plus modifiable (paiement, pièces jointes).
  const campagneModifiable =
    (peut("proforma.valider") || peut("proforma.modifier")) && ["Valider", "Payer", "Solde"].includes(facture.statut);

  const currentTotalHT = editionContenu ? (formData.produits?.reduce((acc, p) => acc + computeLineTotal(p), 0) || 0) : Number(facture.totalHT);
  const currentIsDiscountEnabled = editionContenu ? !!formData.isDiscountEnabled : !!facture.isDiscountEnabled;
  const currentDiscountType = editionContenu ? formData.discountType : facture.discountType;
  const currentDiscountValue = editionContenu ? Number(formData.discountValue) || 0 : Number(facture.discountValue) || 0;
  const currentDiscountAmount = currentIsDiscountEnabled
    ? Math.min(
        currentDiscountType === "MONTANT" ? currentDiscountValue : currentTotalHT * (currentDiscountValue / 100),
        currentTotalHT
      )
    : 0;
  const currentTotalHTApresRemise = currentTotalHT - currentDiscountAmount;
  const currentTVA = editionContenu ? (formData.isTaxExempt ? 0 : currentTotalHTApresRemise * TAUX_TVA) : Number(facture.tva);
  const currentTotalTTC = currentTotalHTApresRemise + currentTVA;

  return (
    <div className={cn("mx-auto py-8 space-y-8", editionContenu ? "w-full" : "container max-w-7xl")}>
      <ProduitModal
        isOpen={isProduitModalOpen}
        onClose={() => setIsProduitModalOpen(false)}
        onSuccess={handleProduitCreated}
      />
      <MotifRevisionDialog revision={revision} onFermer={() => setRevision(null)} onConfirmer={(motif) => envoyerMiseAJour(undefined, motif)} />
      <MotifPerteDialog cible={perteCible} onFermer={() => setPerteCible(null)} onConfirmer={(saisie) => envoyerMiseAJour(undefined, undefined, saisie)} />
      <CampagneProformaDialog
        open={fenetreCampagne !== null}
        onOpenChange={(o) => !o && setFenetreCampagne(null)}
        proforma={{ ...facture, objet: (editionContenu ? formData.objet : null) || facture.objet }}
        mode={fenetreCampagne ?? "CORRECTION"}
        onConfirmer={confirmerCampagne}
      />
      {/* Top Bar Actions */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl border shadow-sm sticky top-0 z-10">
        <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => router.back()} className="rounded-full">
                <ChevronLeft className="w-5 h-5" />
            </Button>
            <div>
                <div className="flex items-center gap-2 mb-1">
                    <h1 className="text-2xl font-extrabold tracking-tight">Facture {numeroAvecVersion(facture.numero, facture.version)}</h1>
                    {isEditing ? (
                        <div className="flex items-center gap-2">
                             <Select value={formData.statut} onValueChange={(v: StatutFacture) => {
                                setFormData(p => ({...p, statut: v}));
                                if (validiteExpiree && (enAttenteClient(v) || (v === "Valider" && facture.statut !== "Valider"))) setJourValiditeSaisi(jourValidite(dateValiditeParDefaut()));
                             }}>
                                <SelectTrigger className="h-8 w-32 font-bold"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {STATUT_FACTURE_OPTIONS.filter(o => { const d = droitChangementStatutProforma(facture.statut, o.value); return !d || peut(d); }).map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            {formData.statut && (enAttenteClient(formData.statut) || (formData.statut === "Valider" && facture.statut !== "Valider")) && (
                              <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground" title="Offre valable jusqu'au (inclus)">
                                <CalendarClock className="h-3.5 w-3.5" /> Valable jusqu&apos;au
                                <Input type="date" className="h-8 w-36" value={jourValiditeSaisi} onChange={(e) => setJourValiditeSaisi(e.target.value)} />
                              </label>
                            )}
                            {editionContenu && (
                            <Select value={formData.devise} onValueChange={(v: Devise) => setFormData(p => ({...p, devise: v}))}>
                                <SelectTrigger className="h-8 w-24"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {DEVISE_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            )}
                        </div>
                    ) : (
                        <Badge className={`${status.color} border-transparent font-bold px-3 py-1`}>
                            <status.icon className="w-3 h-3 mr-2" /> {status.label}
                        </Badge>
                    )}
                </div>
                {libelleCampagne ? (
                    <div className="mb-1 flex min-w-0 items-center gap-1.5">
                        <Megaphone className="h-3.5 w-3.5 shrink-0 text-fuchsia-600" />
                        <span className="max-w-[min(32rem,70vw)] truncate text-sm font-semibold text-fuchsia-700" title={`Campagne : ${libelleCampagne}`}>
                            {libelleCampagne}
                        </span>
                        {campagneModifiable && (
                            <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={() => setFenetreCampagne("CORRECTION")} aria-label="Corriger le nom de campagne" title="Corriger le nom de campagne">
                                <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                        )}
                    </div>
                ) : campagneModifiable ? (
                    <Button variant="outline" size="sm" className="mb-1 h-7 border-dashed border-fuchsia-300 text-xs text-fuchsia-700 hover:bg-fuchsia-50" onClick={() => setFenetreCampagne("CORRECTION")}>
                        <Megaphone className="mr-1.5 h-3.5 w-3.5" /> Ajouter le nom de campagne
                    </Button>
                ) : null}
                <p className="text-xs text-muted-foreground font-medium flex items-center gap-2">
                    <Calendar className="w-3 h-3" /> Créée le {new Date(facture.dateCreation).toLocaleDateString("fr-FR", { day: 'numeric', month: 'long', year: 'numeric' })}
                    {validite && !facture.dateValidation && (enAttenteClient(facture.statut) || facture.statut === "Archiver") && (
                      <span className={cn("flex items-center gap-1", validiteExpiree ? "font-semibold text-red-600" : "")}>
                        · <CalendarClock className="w-3 h-3" /> {validiteExpiree ? `Offre expirée le ${libelleJour(validite)}` : `Valable jusqu'au ${libelleJour(validite)}`}
                      </span>
                    )}
                </p>
            </div>
        </div>
        <div className="flex flex-wrap gap-2 w-full md:w-auto">
            {(verrou ? peutChangerUnStatut && (!aRecette || facture.statut === "Solde") : peutModifierContenu || peutChangerUnStatut) && (
                <Button onClick={() => setIsEditing(!isEditing)} variant={isEditing ? "destructive" : "outline"} size="sm" title={verrou ?? undefined}>
                    {isEditing ? <><X className="w-4 h-4 mr-2" /> Annuler</> : <><Edit3 className="w-4 h-4 mr-2" /> {verrou ? "Changer le statut" : "Modifier"}</>}
                </Button>
            )}
            {peut("proforma.exporter") && (
            <Button asChild variant="outline" size="sm">
                <a href={`/api/factures/${id}/pdf`} target="_blank"><Download className="w-4 h-4 mr-2" /> PDF</a>
            </Button>
            )}
            {peut("proforma.envoyer") && (
            <Button onClick={handleSendEmail} loading={isSending} disabled={isSending} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white">
                {isSending ? "Envoi..." : <><Send className="w-4 h-4 mr-2" /> Envoyer Email</>}
            </Button>
            )}
            {peut("proforma.supprimer") && facture.statut === "Brouillon" && !(facture.paiements?.length > 0) && !isEditing && (
            <Button onClick={handleDeleteFacture} loading={isDeleting} disabled={isDeleting} variant="outline" size="sm" className="text-red-600 border-red-200 hover:bg-red-50">
                <Trash2 className="w-4 h-4 mr-2" /> {isDeleting ? "Suppression..." : "Supprimer"}
            </Button>
            )}
            {isEditing && (
                <Button onClick={handleUpdateFacture} loading={isSaving} disabled={isSaving} size="sm" className="bg-green-600 hover:bg-green-700">
                    <Save className="w-4 h-4 mr-2" /> {isSaving ? "Enregistrement..." : "Enregistrer"}
                </Button>
            )}
        </div>
      </div>

      {/* Remise encadrée : accord en cours ou donné (lecture), contrôle du seuil (modification). */}
      {!isEditing && <MotifPerteBanniere proforma={facture} soldee={aRecette && Number(facture.resteAPayer) <= 0} />}
      {!editionContenu && <RemiseAccordBanniere proformaId={facture.id} etat={facture} onDecision={fetchFacture} />}
      {editionContenu && (
        <RemiseControle
          lignes={(formData.produits ?? []).map((p) => ({ ...p, prixCatalogue: allProduits.find((x) => x.id === p.produitId)?.prixUnitaire }))}
          remise={{ active: formData.isDiscountEnabled, type: formData.discountType, valeur: formData.discountValue }}
          devise={displayDevise || "XOF"}
          motif={motifRemise || (facture.remiseMotif ?? "")}
          onMotif={setMotifRemise}
          accordActuel={{ accord: facture.remiseAccord, tauxAccorde: facture.remiseAccordTaux === null || facture.remiseAccordTaux === undefined ? null : Number(facture.remiseAccordTaux) }}
        />
      )}

      {/* En modification, tout sur la largeur de l'écran : les lignes de produits s'affichent en entier. */}
      <div className={cn("grid grid-cols-1 gap-8", !editionContenu && "lg:grid-cols-3")}>
        <div className={cn("space-y-8", !editionContenu && "lg:col-span-2")}>
            {/* Mission Details */}
            <Card className="border-none shadow-md">
                <CardHeader className="bg-slate-50/50 border-b">
                    <div className="flex justify-between items-center">
                        <CardTitle className="flex items-center gap-2 text-lg text-primary">
                            <Briefcase className="w-5 h-5" /> Objet de la Mission
                        </CardTitle>
                        {editionContenu && (
                             <div className="flex flex-col items-end gap-2">
                                <div className="flex items-center gap-6">
                                    <div className="flex items-center gap-2">
                                        <Switch checked={formData.isTaxExempt || false} onCheckedChange={(v) => setFormData(p => ({...p, isTaxExempt: v}))} />
                                        <span className="text-xs font-bold uppercase">Exonérer TVA</span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Switch checked={formData.isDiscountEnabled || false} onCheckedChange={(v) => setFormData(p => ({...p, isDiscountEnabled: v}))} />
                                    <span className="text-xs font-bold uppercase">Remise</span>
                                    {formData.isDiscountEnabled && (
                                        <>
                                            <Select
                                                value={formData.discountType || "POURCENTAGE"}
                                                onValueChange={(v) => setFormData(p => ({...p, discountType: v as "POURCENTAGE" | "MONTANT"}))}
                                            >
                                                <SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    {DISCOUNT_TYPE_OPTIONS.map((o) => (
                                                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <Input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                value={formData.discountValue ?? 0}
                                                onChange={(e) => setFormData(p => ({...p, discountValue: Number(e.target.value)}))}
                                                className="h-8 w-24 text-xs"
                                            />
                                        </>
                                    )}
                                </div>
                             </div>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="pt-6 space-y-4">
                    {editionContenu ? (
                        <div className="space-y-4">
                            <Input value={formData.objet} name="objet" onChange={handleInputChange} className="text-lg font-bold" placeholder="Objet de la facture" />
                            <Textarea value={formData.info || ""} onChange={(e) => setFormData(p => ({...p, info: e.target.value}))} placeholder="Notes additionnelles..." className="min-h-[100px]" />
                        </div>
                    ) : (
                        <div className="space-y-6">
                            <h2 className="text-xl font-bold text-slate-800 leading-tight">{facture.objet}</h2>
                            {facture.info && (
                                <div className="p-4 bg-blue-50/50 border border-blue-100 rounded-xl">
                                    <p className="text-sm text-blue-900 whitespace-pre-wrap italic">
                                        <Info className="w-4 h-4 inline mr-2 mb-1" />
                                        {facture.info}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Products Table */}
            <Card className="border-none shadow-md overflow-hidden">
                <CardHeader className="bg-slate-50/50 border-b flex flex-row items-center justify-between">
                    <CardTitle className="flex items-center gap-2 text-lg text-primary">
                        <Package className="w-5 h-5" /> Prestations & Tarification
                    </CardTitle>
                    {editionContenu && (
                        <Button onClick={handleAddProduct} variant="outline" size="sm" className="bg-white">
                            <PlusCircle className="w-4 h-4 mr-2" /> Ajouter
                        </Button>
                    )}
                </CardHeader>
                <CardContent className={editionContenu ? "p-4 md:p-6 bg-slate-50/40" : "p-0"}>
                    {editionContenu ? (
                        <LignesProduitsEditeur
                            lignes={(formData.produits ?? []).map((p) => ({ ...p, cle: p.id }))}
                            produits={allProduits}
                            devise={displayDevise || "XOF"}
                            onProduitChoisi={handleProduitSelected}
                            onModifier={modifierLigne}
                            onSupprimer={handleRemoveProduct}
                            onAjouter={handleAddProduct}
                            onNouveauProduit={(index) => {
                                setActiveProductRowIndex(index);
                                setIsProduitModalOpen(true);
                            }}
                        />
                    ) : (
                    <Table>
                        <TableHeader className="bg-slate-50/30">
                            <TableRow>
                                <TableHead className="pl-6 min-w-[260px]">Désignation</TableHead>
                                <TableHead className="text-center w-24">Qté</TableHead>
                                <TableHead className="text-right w-36">Prix Unit.</TableHead>
                                <TableHead className="text-center w-32">Durée</TableHead>
                                <TableHead className="text-right pr-6 w-40">Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {facture.produits?.map((p) => (
                                <TableRow key={p.id} className="group hover:bg-slate-50/50 transition-colors">
                                    <TableCell className="pl-6 align-top">
                                        <span className="font-semibold text-slate-700">{p.designation}</span>
                                    </TableCell>
                                    <TableCell className="text-center align-top">{p.quantite}</TableCell>
                                    <TableCell className="text-right align-top">
                                        <span className="font-medium whitespace-nowrap tabular-nums">{formatMoney(p.prixUnitaire)}</span>
                                    </TableCell>
                                    <TableCell className="text-center align-top whitespace-nowrap">
                                        {p.includeduree ? `${p.duree} ${p.uniteDuree}` : "-"}
                                    </TableCell>
                                    <TableCell className="text-right pr-6 align-top font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                        {formatMoney(p.montantTotal)}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    )}
                </CardContent>
            </Card>

            <EcheancierCard
              proforma={{ ...facture, devise: facture.devise, dateValidation: facture.dateValidation ?? null, dateFinPrestation: facture.dateFinPrestation ?? null }}
              echeancier={echeancier}
              edition={editionContenu}
              echeancierSaisi={echeancierSaisi}
              onEcheancierSaisi={setEcheancierSaisi}
              totalEdition={currentTotalTTC}
              peutSaisirFin={peutModifierContenu || peutChangerUnStatut}
              onFinPrestation={enregistrerFinPrestation}
            />

            {/* Financial History */}
            <Card className="border-none shadow-md">
                <CardHeader className="bg-slate-50/50 border-b flex flex-row items-center justify-between">
                    <CardTitle className="flex items-center gap-2 text-lg text-primary">
                        <History className="w-5 h-5" /> Historique des Flux
                    </CardTitle>
                    <div className="flex gap-2">
                        {facture.resteAPayer > 0 && peut("proforma.encaisser") && (
                            <Button size="sm" onClick={() => setEncaissementOuvert(true)}>
                                <PlusCircle className="w-4 h-4 mr-2" /> Paiement
                            </Button>
                        )}
                        {/* Toujours visible, comme avant : les droits sont contrôlés au clic (message clair) et par le serveur. */}
                        <Button size="sm" variant="outline" onClick={() => ouvrirDepense()} disabled={!droitsCharges}>
                            <PlusCircle className="w-4 h-4 mr-2" /> Dépense
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="max-h-[420px] overflow-y-auto">
                        <Table>
                            <TableHeader className="sticky top-0 bg-white z-10">
                                <TableRow className="bg-slate-50/20">
                                    <TableHead className="pl-6">Date</TableHead>
                                    <TableHead>Libellé / Référence</TableHead>
                                    <TableHead className="text-right text-green-600">Encaissement</TableHead>
                                    <TableHead className="text-right text-red-600">Décaissement</TableHead>
                                    <TableHead className="text-center pr-6">Preuves</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {facture.paiements?.length > 0 ? facture.paiements.map(p => (
                                    <TableRow key={p.id} className={cn(estAnnule(p) && "bg-slate-50 opacity-70")}>
                                        <TableCell className="pl-6 text-xs text-muted-foreground whitespace-nowrap">{new Date(p.datePaiement).toLocaleDateString("fr-FR")}</TableCell>
                                        <TableCell className="max-w-[220px]">
                                            <div className="flex flex-col">
                                                <TooltipProvider>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <span className="font-bold text-slate-700 text-sm truncate block cursor-default">
                                                                {p.reference || (p.type === 'PAIEMENT' ? 'Paiement Client' : 'Dépense liée')}
                                                            </span>
                                                        </TooltipTrigger>
                                                        <TooltipContent className="max-w-xs">
                                                            <p>{p.reference || (p.type === 'PAIEMENT' ? 'Paiement Client' : 'Dépense liée')}</p>
                                                        </TooltipContent>
                                                    </Tooltip>
                                                </TooltipProvider>
                                                <span className="text-[10px] text-muted-foreground uppercase">{p.methode ? libelleMoyenPaiement(p.methode) : "-"}</span>
                                                <OrigineDepense p={p} />
                                                {p.annulation && (
                                                    <span className="mt-1 w-fit rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-700" title={p.annulation.notes ?? undefined}>Annulé</span>
                                                )}
                                                {p.paiementAnnuleId && (
                                                    <span className="mt-1 w-fit max-w-full truncate rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700" title={p.notes ?? undefined}>{p.notes ?? "Annulation"}</span>
                                                )}
                                                {p.type === 'PAIEMENT' && (natureEncaissementLabel(p.natureEncaissement) || p.factureDocument) && (
                                                    <div className="mt-1 flex flex-wrap gap-1">
                                                        {natureEncaissementLabel(p.natureEncaissement) && (
                                                            <span className="inline-flex items-center rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-medium text-green-700">
                                                                {natureEncaissementLabel(p.natureEncaissement)}
                                                            </span>
                                                        )}
                                                        {p.factureDocument && (
                                                            <a href={p.factureDocument.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 hover:underline">
                                                                Facture {p.factureDocument.numeroFacture ?? p.factureDocument.fileName ?? ''}
                                                            </a>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-right font-bold text-green-600 whitespace-nowrap">
                                            <span className={cn(p.annulation && "line-through")}>{p.type === 'PAIEMENT' ? formatMoney(p.montant) : ""}</span>
                                            {p.type === 'PAIEMENT' && p.montantFcfa != null && <span className="block text-[10px] font-normal text-muted-foreground">{Number(p.montantFcfa).toLocaleString("fr-FR")} FCFA en caisse</span>}
                                        </TableCell>
                                        <TableCell className="text-right font-bold text-red-600 whitespace-nowrap"><span className={cn(p.annulation && "line-through")}>{p.type === 'DEPENSE' ? `${Math.round(Number(p.montant)).toLocaleString("fr-FR")} FCFA` : ""}</span></TableCell>
                                        <TableCell className="text-center pr-6">
                                            <div className="flex items-center justify-center gap-1">
                                                {p.cashJournalEntry?.attachments?.map(att => (
                                                    <Button key={att.id} asChild variant="ghost" size="icon" className="h-8 w-8 text-blue-500">
                                                        <a href={att.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="w-4 h-4" /></a>
                                                    </Button>
                                                ))}
                                                {(!p.cashJournalEntry?.attachments || p.cashJournalEntry.attachments.length === 0) && (p.type !== 'PAIEMENT' || peut("proforma.encaisser")) && (
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-orange-500 hover:text-orange-600 hover:bg-orange-50"
                                                        onClick={() => {
                                                            setSelectedPaiementId(p.id);
                                                            setIsProofDialogOpen(true);
                                                        }}
                                                    >
                                                        <Upload className="w-4 h-4" />
                                                    </Button>
                                                )}
                                                {p.cashJournalEntryId && !p.paiementAnnuleId && (
                                                    <Button asChild variant="ghost" size="icon" className="h-8 w-8" title={p.type === 'PAIEMENT' ? "Reçu à remettre au client (PDF)" : "Pièce de caisse (PDF)"}>
                                                        <a href={`/api/cash-journal/${p.cashJournalEntryId}/piece`} target="_blank" rel="noopener noreferrer"><Receipt className="w-4 h-4" /></a>
                                                    </Button>
                                                )}
                                                {p.cashJournalEntryId && !estAnnule(p) && peut("finance.annuler") && !p.cashJournalEntry?.budgetDepense && !p.cashJournalEntry?.lotPaiement && (
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-red-600"
                                                        title={p.type === 'PAIEMENT' ? "Annuler cet encaissement" : "Annuler cette dépense"}
                                                        onClick={() => setAAnnuler({
                                                            id: p.cashJournalEntryId!,
                                                            libelle: `${p.type === 'PAIEMENT' ? 'Encaissement' : 'Dépense'} — ${facture.numero}${p.reference ? ` — ${p.reference}` : ''}`,
                                                            montant: Number(p.montantFcfa ?? p.montant),
                                                            type: p.type === 'PAIEMENT' ? 'RECETTE' : 'DEPENSE',
                                                        })}
                                                    >
                                                        <Undo2 className="w-4 h-4" />
                                                    </Button>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )) : (
                                    <TableRow><TableCell colSpan={5} className="text-center py-10 text-muted-foreground italic">Aucune opération financière enregistrée.</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            {/* Pièces de la proforma (bon de commande du client, factures normalisées, attestation…) et historique */}
            <PiecesProformaCard
                invoiceId={facture.id}
                statut={facture.statut}
                resteAPayer={Number(facture.resteAPayer)}
                aRecette={aRecette}
                documents={facture.documents ?? []}
                peutJoindre={peut("proforma.pieces")}
                demandeAjout={ajoutPiece}
                onDemandeAjoutTraitee={() => setAjoutPiece(null)}
                onChange={fetchFacture}
            />
            <HistoriqueProformaCard invoiceId={facture.id} version={versionHistorique} />
        </div>

        {/* En modification, ces cartes passent sous le contenu, côte à côte. */}
        <div className={editionContenu ? "grid grid-cols-1 items-start gap-8 md:grid-cols-2 xl:grid-cols-3" : "space-y-8"}>
            {/* Client Info Card */}
            <Card className="border-none shadow-md overflow-hidden bg-slate-900 text-slate-100">
                <CardHeader className="pb-4 border-b border-white/10">
                    <CardTitle className="text-sm font-bold uppercase tracking-widest text-slate-400 flex items-center gap-2">
                        <User className="w-4 h-4" /> Client
                    </CardTitle>
                </CardHeader>
                <CardContent className="pt-6 space-y-6">
                    <div>
                        <h3 className="text-2xl font-black mb-1">{facture.client?.nom}</h3>
                        {/* <Badge variant="outline" className="border-slate-700 text-slate-400 text-[10px] font-bold">IFU: {facture.societeIFU}</Badge> */}
                    </div>
                    <div className="space-y-3">
                        <div className="flex items-center gap-3 text-sm text-slate-300">
                            <div className="p-2 rounded-lg bg-white/5"><Mail className="w-4 h-4 text-blue-400" /></div>
                            <span className="truncate">{facture.client?.email || "Non renseigné"}</span>
                        </div>
                        <div className="flex items-center gap-3 text-sm text-slate-300">
                            <div className="p-2 rounded-lg bg-white/5"><Phone className="w-4 h-4 text-green-400" /></div>
                            <span>{facture.client?.telephone || "Non renseigné"}</span>
                        </div>
                        <div className="flex items-center gap-3 text-sm text-slate-300">
                            <div className="p-2 rounded-lg bg-white/5"><MapPin className="w-4 h-4 text-red-400" /></div>
                            <span className="text-xs leading-snug">{facture.client?.adresse || "Non renseigné"}</span>
                        </div>
                    </div>
                    <div className="pt-4 border-t border-white/10">
                        <p className="text-[10px] font-bold text-slate-500 uppercase mb-2">Suivi par</p>
                        <div className="flex items-center gap-2">
                            <div className="p-2 rounded-full bg-primary/20 text-primary"><ShieldCheck className="w-4 h-4" /></div>
                            {editionContenu ? (
                                <Select value={formData.gestionnaireId || ""} onValueChange={(v) => setFormData(p => ({...p, gestionnaireId: v === "null" ? null : v}))}>
                                    <SelectTrigger className="bg-slate-800 border-slate-700 h-8"><SelectValue /></SelectTrigger>
                                    <SelectContent>{allGestionnaires.filter(g => g.actif !== false || g.id === formData.gestionnaireId).map(g => <SelectItem key={g.id} value={g.id}>{g.prenom} {g.nom}{g.actif === false ? " (inactif)" : ""}</SelectItem>)}</SelectContent>
                                </Select>
                            ) : <span className="font-bold text-sm">{facture.gestionnaires?.[0]?.gestionnaire.prenom} {facture.gestionnaires?.[0]?.gestionnaire.nom || "Non assigné"}</span>}
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Campagnes liées */}
            <Card className="border-none shadow-md">
                <CardHeader className="bg-slate-50/50 border-b">
                    <CardTitle className="flex items-center gap-2 text-lg text-primary">
                        <Megaphone className="w-5 h-5" /> Campagne{campagnes.length > 1 ? "s" : ""} liée{campagnes.length > 1 ? "s" : ""}
                    </CardTitle>
                </CardHeader>
                <CardContent className="pt-6">
                    {campagnes.length > 0 ? (
                        <div className="space-y-3">
                            {campagnes.map((c) => (
                                <div key={c.id} className="p-3 bg-slate-50 rounded-xl border">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-bold text-sm text-slate-800">{c.nom}</p>
                                        <Badge variant="outline" className="text-[10px] font-bold shrink-0">{c.numero}</Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                                        <Calendar className="w-3 h-3" />
                                        {new Date(c.dateDebut).toLocaleDateString("fr-FR")} → {new Date(c.dateFin).toLocaleDateString("fr-FR")}
                                    </p>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-sm text-muted-foreground italic">Aucune campagne liée pour le moment.</p>
                    )}
                </CardContent>
            </Card>

            {/* Rentabilité : toutes les dépenses de la campagne, quelle que soit leur origine. */}
            {!isEditing && <RentabiliteCampagneCard invoiceId={facture.id} version={facture.paiements?.length ?? 0} />}

            {/* Financial Summary */}
            <Card className="border-none shadow-lg bg-primary text-white overflow-hidden relative">
                <div className="absolute top-0 right-0 p-4 opacity-10"><Calculator className="w-20 h-20 rotate-12" /></div>
                <CardHeader className="pb-2 border-b border-white/10">
                    <CardTitle className="text-sm font-bold uppercase tracking-widest text-primary-foreground/70">Récapitulatif Financier</CardTitle>
                </CardHeader>
                <CardContent className="pt-6 space-y-4">
                    {currentIsDiscountEnabled && currentDiscountAmount > 0 && (
                        <div className="flex justify-between text-sm text-red-200">
                            <span>Remise {currentDiscountType === "POURCENTAGE" ? `(${currentDiscountValue}%)` : ""}</span>
                            <span className="font-mono">− {formatMoney(currentDiscountAmount)}</span>
                        </div>
                    )}
                    <div className="flex justify-between text-sm opacity-80">
                        <span>Total HT</span>
                        <span className="font-mono">
                            {currentIsDiscountEnabled && currentDiscountAmount > 0 && (
                                <span className="line-through opacity-50 mr-2">{formatMoney(currentTotalHT)}</span>
                            )}
                            {formatMoney(currentTotalHTApresRemise)}
                        </span>
                    </div>
                    <div className="flex justify-between text-sm opacity-80">
                        <span>TVA (18%)</span>
                        <span className="font-mono">{formatMoney(currentTVA)}</span>
                    </div>
                    <div className="py-4 border-y border-white/10">
                        <div className="flex justify-between items-end">
                            <span className="text-xs font-bold uppercase opacity-60">Total TTC</span>
                            <span className="text-3xl font-black tracking-tighter">{formatMoney(currentTotalTTC)}</span>
                        </div>
                    </div>
                    <div className={`p-4 rounded-xl flex justify-between items-center ${facture.resteAPayer > 0 ? "bg-orange-500/20 border border-orange-500/50" : "bg-green-500/20 border border-green-500/50"}`}>
                        <div>
                            <p className="text-[10px] font-bold uppercase opacity-80">Reste à payer</p>
                            <p className="text-xl font-black">{formatMoney(facture.resteAPayer)}</p>
                        </div>
                        {facture.resteAPayer > 0 ? <AlertCircle className="w-6 h-6 text-orange-200" /> : <CheckCircle2 className="w-6 h-6 text-green-200" />}
                    </div>
                    <div className="pt-2 flex justify-between items-center text-xs">
                        <span className="opacity-70 italic" title="Argent reçu moins argent dépensé à ce jour. La marge, elle, est dans « Rentabilité ».">Encaissé − dépensé</span>
                        <span className="font-bold">{Math.round(facture.paiements.reduce((s, p) => s + (p.type === 'PAIEMENT' ? 1 : -1) * paiementEnFcfa(p, facture.devise), 0)).toLocaleString("fr-FR")} FCFA</span>
                    </div>
                </CardContent>
            </Card>
        </div>
      </div>

      <Dialog open={isProofDialogOpen} onOpenChange={setIsProofDialogOpen}>
        <DialogContent className="max-w-md">
            <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                    <Upload className="w-5 h-5 text-primary" /> Ajouter des preuves
                </DialogTitle>
                <DialogDescription>Sélectionnez un ou plusieurs fichiers pour justifier cette transaction.</DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4">
                <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-muted-foreground">Fichiers (Images, PDF...)</label>
                    <Input type="file" multiple onChange={(e) => setProofFiles(e.target.files)} />
                </div>
            </div>
            <DialogFooter>
                <Button variant="outline" onClick={() => setIsProofDialogOpen(false)}>Annuler</Button>
                <Button onClick={handleUploadProof} loading={isUploadingProof} disabled={isUploadingProof || !proofFiles}>
                    {isUploadingProof ? "Upload..." : "Confirmer l'envoi"}
                </Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      <AnnulerEcritureDialog ecriture={aAnnuler} onClose={() => setAAnnuler(null)} onSuccess={fetchFacture} />

      {/* Encaissement et dépense d’une campagne sans budget : mêmes fenêtres que le journal de caisse. */}
      <EncaissementClientDialog
        open={encaissementOuvert}
        invoiceId={facture.id}
        onClose={() => setEncaissementOuvert(false)}
        onSuccess={fetchFacture}
      />

      <DepenseCampagneDialog
        invoice={depenseSansBudget ? { id: facture.id, numero: facture.numero, objet: facture.objet } : null}
        commandesSansBudget={depenseSansBudget ?? []}
        onClose={() => setDepenseSansBudget(null)}
        onSuccess={fetchFacture}
      />

      <ChoixLigneBudgetDialog
        open={choixLigneOuvert}
        budgets={budgetsDepense}
        onClose={() => setChoixLigneOuvert(false)}
        onChoisir={(b, l) => {
          setChoixLigneOuvert(false);
          setDepenseBudget({
            demandeId: b.id,
            typeBudget: b.type,
            modePaiement: b.modePaiement,
            ligne: {
              id: l.id,
              designation: `${l.designation} (budget ${b.numero})`,
              reste: l.reste,
              modePaiement: l.modePaiement,
              commandes: l.commandes,
              facturesPrestataires: facturesPrestataires.filter((f) => !f.ligneBudgetId || f.ligneBudgetId === l.id),
            },
          });
        }}
      />

      <BudgetDepenseDialog
        demandeId={depenseBudget?.demandeId ?? ''}
        ligne={depenseBudget?.ligne ?? null}
        proformas={[{ id: facture.id, numero: facture.numero, objet: facture.objet }]}
        defaultModePaiement={depenseBudget?.modePaiement ?? 'VIREMENT'}
        depuisProforma
        plafondPetiteDepense={plafondPetiteDepense}
        typeBudget={depenseBudget?.typeBudget}
        onClose={() => setDepenseBudget(null)}
        onSuccess={fetchFacture}
      />

      <div className="text-[10px] text-slate-400 text-center font-bold tracking-widest uppercase py-8 opacity-50">
        Propulsé par Proforma Générateur &mdash; Réseaupub © {new Date().getFullYear()}
      </div>
    </div>
  );
}
