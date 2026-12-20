"use client";

import { TAUX_TVA } from "@/lib/taxes";
import React, { useState, useEffect } from "react";
import {
  useForm,
  useFieldArray,
  Controller,
  SubmitHandler,
  SubmitErrorHandler,
  type Path,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { useRouter } from "next-nprogress-bar";
import { ClientCombobox } from "./ClientCombobox";
import { ProduitModal } from "./ProduitModal";
import { LignesProduitsEditeur, montantLigneProduit, type ChampLigneProduit } from "./proforma/LignesProduitsEditeur";
import { DEVISE, DEVISE_OPTIONS, UNITE_DUREE, DISCOUNT_TYPE_OPTIONS } from "@/lib/constants";
import { Textarea } from "./ui/textarea";
import { 
    User, Info, Settings, Package, 
    Plus, Calculator, Receipt, 
    Coins, Tag, ShieldCheck, CalendarClock
} from "lucide-react";
import { EcheancierEditeur } from "./proforma/EcheancierEditeur";
import { RemiseControle } from "./proforma/RemiseControle";
import { echeancierParDefaut, refusEcheancier, type Echeance } from "@/lib/echeancier";
import { resumeEcheancier } from "@/lib/ficheClient";
import { DUREE_VALIDITE_JOURS, dateValiditeParDefaut, estExpiree, jourValidite, lireJour } from "@/lib/validiteProforma";
import { Badge } from "./ui/badge";

// --- Définition des types pour les données ---
interface Client {
  id: string;
  nom: string;
  /** Délai de paiement habituel du client : repris dans l'échéancier quand on le choisit. */
  echeancierHabituel?: Echeance[] | null;
}

interface Produit {
  id: string;
  nom: string;
  prixUnitaire: number;
  actif: boolean;
}

// --- Schéma de validation ---
const uniteDureeKeys = Object.keys(UNITE_DUREE) as [string, ...string[]];
const deviseKeys = Object.keys(DEVISE) as [string, ...string[]];

const productSchema = z.object({
  produitId: z.string().min(1, "Veuillez sélectionner un produit."),
  designation: z.string().min(1, "La désignation est requise.").default(""),
  quantite: z.coerce.number().min(1, "Qté. min. 1.").default(1),
  prixUnitaire: z.coerce
    .number()
    .min(0, "Le prix ne peut être négatif.")
    .default(0),
  duree: z.coerce.number().min(1, "Durée min. 1.").optional(),
  uniteDuree: z.enum(uniteDureeKeys).optional(),
  includeduree: z.boolean().default(false),
});

const schema = z.object({
  clientNom: z.string().min(1, "Le nom du client est requis."),
  objet: z.string().min(1, "L'objet de la facture est requis."),
  info: z.string().optional(),
  isTaxExempt: z.boolean().optional(),
  isDiscountEnabled: z.boolean().optional(),
  discountType: z.enum(["POURCENTAGE", "MONTANT"]).optional(),
  discountValue: z.coerce.number().min(0).optional(),
  produits: z.array(productSchema).min(1, "Au moins un produit est requis."),
  gestionnaireId: z.string().optional(),
  devise: z.enum(deviseKeys).default("XOF"),
  paymentConditionPercentage: z.number().optional(),
  echeancier: z
    .array(z.object({ libelle: z.string(), pourcentage: z.number(), type: z.enum(["COMMANDE", "JOURS_APRES_VALIDATION", "FIN_PRESTATION", "DATE_FIXE"]), jours: z.number(), dateFixe: z.string().nullable() }))
    .superRefine((e, ctx) => { const refus = refusEcheancier(e); if (refus) ctx.addIssue({ code: z.ZodIssueCode.custom, message: refus }); }),
  dateValidite: z
    .string()
    .refine((j) => lireJour(j) !== null, "Indiquez la date de validité de l'offre.")
    .refine((j) => { const d = lireJour(j); return !d || !estExpiree(d); }, "La date de validité ne peut pas être déjà passée."),
});

type FactureFormInput = z.input<typeof schema>;
type FactureFormOutput = z.output<typeof schema>;

const defaultProduct = {
  produitId: "",
  designation: "",
  quantite: 1,
  prixUnitaire: 0,
  duree: 1,
  uniteDuree: "jour" as const,
  includeduree: false,
};

export default function FactureForm() {
  const [clients, setClients] = useState<Client[]>([]);
  const [produits, setProduits] = useState<Produit[]>([]);
  const [gestionnaires, setGestionnaires] = useState<
    { id: string; nom: string; prenom: string }[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [isProduitModalOpen, setIsProduitModalOpen] = useState(false);
  const [activeProductRowIndex, setActiveProductRowIndex] = useState<number | null>(null);
  // Client dont le délai de paiement habituel a été repris dans l'échéancier (message sous l'échéancier).
  const [habituelDe, setHabituelDe] = useState<string | null>(null);
  // Motif d'une remise au-dessus du seuil des réglages (remise encadrée).
  const [motifRemise, setMotifRemise] = useState("");
  const router = useRouter();

  // --- Chargement des données initiales ---
  useEffect(() => {
    const fetchClients = async () => {
      try {
        const res = await fetch("/api/clients");
        const data = await res.json();
        setClients(data);
      } catch {
        toast.error("Impossible de charger les clients.");
      }
    };

    const fetchProduits = async () => {
      try {
        const res = await fetch("/api/produits?actif=true");
        const data = await res.json();
        setProduits(data);
      } catch {
        toast.error("Impossible de charger les produits.");
      }
    };

    const fetchGestionnaires = async () => {
      try {
        const res = await fetch("/api/gestionnaires");
        const data = await res.json();
        // Un commercial désactivé n'est plus proposé sur une nouvelle proforma.
        setGestionnaires(Array.isArray(data) ? data.filter((g: { actif?: boolean }) => g.actif !== false) : []);
      } catch {
        toast.error("Impossible de charger les gestionnaires.");
      }
    };

    fetchClients();
    fetchProduits();
    fetchGestionnaires();
  }, []);

  const {
    control,
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitted },
  } = useForm<FactureFormInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      clientNom: "",
      objet: "",
      produits: [defaultProduct],
      gestionnaireId: "",
      devise: "XOF",
      paymentConditionPercentage: 50,
      echeancier: echeancierParDefaut(50),
      dateValidite: jourValidite(dateValiditeParDefaut()),
      isTaxExempt: false,
      isDiscountEnabled: false,
      discountType: "POURCENTAGE",
      discountValue: 0,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "produits",
  });
  const watchedProduits = watch("produits");
  const watchedDevise = watch("devise");
  const watchedIsTaxExempt = watch("isTaxExempt");
  const watchedIsDiscountEnabled = watch("isDiscountEnabled");
  const watchedDiscountType = watch("discountType");
  const watchedDiscountValue = watch("discountValue");

  // Choix du client : son délai de paiement habituel, s'il en a un, remplit l'échéancier (modifiable).
  const choisirClient = (nom: string, liste: Client[] = clients) => {
    setValue("clientNom", nom, { shouldValidate: isSubmitted });
    const habituel = liste.find((c) => c.nom === nom)?.echeancierHabituel;
    if (habituel && habituel.length > 0) {
      setValue("echeancier", habituel.map((t) => ({ ...t })), { shouldValidate: isSubmitted });
      setHabituelDe(nom);
    } else {
      // L'échéancier venait du client précédent : on revient au modèle standard.
      if (habituelDe) setValue("echeancier", echeancierParDefaut(50), { shouldValidate: isSubmitted });
      setHabituelDe(null);
    }
  };

  const handleClientCreated = (newClient: Client) => {
    const liste = [...clients, newClient];
    setClients(liste);
    choisirClient(newClient.nom, liste);
  };

  // Lien « Créer une facture » depuis une fiche client (?clientId=…) : le client est déjà choisi.
  useEffect(() => {
    const clientId = new URLSearchParams(window.location.search).get("clientId");
    if (!clientId || clients.length === 0 || watch("clientNom")) return;
    const c = clients.find((x) => x.id === clientId);
    if (c) choisirClient(c.nom);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, quand la liste des clients arrive
  }, [clients]);

  // --- Calculs des totaux ---
  const totalHT = watchedProduits.reduce((acc, p) => acc + montantLigneProduit(p), 0);

  const discountAmount = watchedIsDiscountEnabled
    ? Math.min(
        watchedDiscountType === "MONTANT"
          ? Number(watchedDiscountValue) || 0
          : totalHT * ((Number(watchedDiscountValue) || 0) / 100),
        totalHT
      )
    : 0;
  const totalHTApresRemise = totalHT - discountAmount;
  const tva = watchedIsTaxExempt ? 0 : totalHTApresRemise * TAUX_TVA;
  const totalTTC = totalHTApresRemise + tva;

  const onSubmit: SubmitHandler<FactureFormInput> = async (data) => {
    const validatedData: FactureFormOutput = schema.parse(data);
    if (validatedData.gestionnaireId === "null") validatedData.gestionnaireId = undefined;

    setLoading(true);
    try {
      const res = await fetch("/api/factures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...validatedData, ...(motifRemise.trim() ? { motifRemise: motifRemise.trim() } : {}) }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Une erreur est survenue.");
      }

      const nouvelleFacture = await res.json();

      toast.success("Facture enregistrée avec succès !");
      router.push(`/facture/${nouvelleFacture.id}`);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const onError: SubmitErrorHandler<FactureFormInput> = (formErrors) => {
    const produitsMessage = (formErrors.produits as { message?: string } | undefined)?.message;
    toast.error(produitsMessage || "Veuillez corriger les erreurs indiquées dans le formulaire avant de continuer.");
  };

  // Après un premier essai d'enregistrement, les erreurs se corrigent au fil de la saisie.
  const optionsSaisie = { shouldDirty: true, shouldValidate: isSubmitted };

  const handleProduitSelected = (index: number, produitId: string) => {
    setValue(`produits.${index}.produitId`, produitId, optionsSaisie);
    const selected = produits.find((p) => p.id === produitId);
    if (selected) {
      setValue(`produits.${index}.designation`, selected.nom, optionsSaisie);
      setValue(`produits.${index}.prixUnitaire`, selected.prixUnitaire, optionsSaisie);
    }
  };

  const modifierLigne = (index: number, champ: ChampLigneProduit, valeur: string | boolean) => {
    setValue(`produits.${index}.${champ}` as Path<FactureFormInput>, valeur as never, optionsSaisie);
  };

  // Message d'erreur de chaque ligne (produit manquant, quantité…), affiché sous la ligne.
  const erreursLignes = fields.map((_, i) => {
    const e = errors.produits?.[i];
    if (!e) return undefined;
    return [e.produitId, e.designation, e.quantite, e.prixUnitaire, e.duree]
      .map((x) => x?.message)
      .filter(Boolean)
      .join(" ") || undefined;
  });

  const handleProduitCreated = (produit: Produit) => {
    setProduits((prev) => [...prev, produit]);
    if (activeProductRowIndex !== null) {
      handleProduitSelected(activeProductRowIndex, produit.id);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit, onError)} className="w-full py-6 space-y-8 pb-32">
      <ProduitModal
        isOpen={isProduitModalOpen}
        onClose={() => setIsProduitModalOpen(false)}
        onSuccess={handleProduitCreated}
      />
      <div className="flex justify-between items-center bg-white p-6 rounded-2xl border shadow-sm">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Nouvelle Facture</h1>
          <p className="text-muted-foreground">Créez une facture proforma professionnelle en quelques clics.</p>
        </div>
        <div className="flex gap-3">
          <Button type="button" variant="outline" onClick={() => router.back()}>Annuler</Button>
          <Button type="submit" loading={loading} disabled={loading}>
            {loading ? "Traitement..." : "Enregistrer la facture"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          {/* Section Client & Objet */}
          <Card className="border-none shadow-md overflow-hidden h-full">
            <CardHeader className="bg-slate-50 border-b">
              <CardTitle className="flex items-center gap-2 text-lg">
                <User className="w-5 h-5 text-primary" /> Détails du Client & Mission
              </CardTitle>
              <CardDescription>Identifiez votre client et l&apos;objet de cette facturation.</CardDescription>
            </CardHeader>
            <CardContent className="pt-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
                    <User className="w-3 h-3" /> Client
                  </label>
                  <Controller
                    name="clientNom"
                    control={control}
                    render={({ field }) => (
                      <ClientCombobox
                        clients={clients}
                        value={field.value}
                        onChange={(nom) => choisirClient(nom)}
                        onClientCreated={handleClientCreated}
                      />
                    )}
                  />
                  {errors.clientNom && <p className="text-red-500 text-xs">{errors.clientNom.message}</p>}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
                    <Tag className="w-3 h-3" /> Objet
                  </label>
                  <Input {...register("objet")} placeholder="Ex: Campagne d'affichage Mars 2024" />
                  {errors.objet && <p className="text-red-500 text-xs">{errors.objet.message}</p>}
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
                  <Info className="w-3 h-3" /> Note complémentaire
                </label>
                <Textarea 
                    {...register("info")} 
                    placeholder="Précisions sur la mission, conditions de livraison, etc..." 
                    className="min-h-[200px] resize-none"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div>
          {/* Section Paramètres */}
          <Card className="border-none shadow-md overflow-hidden h-full">
            <CardHeader className="bg-slate-50 border-b">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Settings className="w-5 h-5 text-primary" /> Configuration
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
               <div className="space-y-2">
                <label className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
                  <ShieldCheck className="w-3 h-3" /> Commercial
                </label>
                <Controller
                  name="gestionnaireId"
                  control={control}
                  render={({ field }) => (
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="null">Aucun</SelectItem>
                        {gestionnaires.map((g) => <SelectItem key={g.id} value={g.id}>{g.prenom} {g.nom}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )} />
              </div>

              <div className="grid grid-cols-1 gap-4">
                <div className="space-y-2">
                    <label className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
                    <Coins className="w-3 h-3" /> Devise
                    </label>
                    <Controller
                    name="devise"
                    control={control}
                    render={({ field }) => (
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{DEVISE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                        </Select>
                    )}
                    />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold uppercase text-muted-foreground flex items-center gap-2">
                  <CalendarClock className="w-3 h-3" /> Offre valable jusqu&apos;au
                </label>
                <Input type="date" {...register("dateValidite")} />
                {errors.dateValidite ? (
                  <p className="text-xs text-destructive">{errors.dateValidite.message}</p>
                ) : (
                  <p className="text-[10px] text-muted-foreground">
                    {DUREE_VALIDITE_JOURS} jours par défaut. Sans validation à cette date, la proforma est archivée automatiquement.
                  </p>
                )}
              </div>

              <div className="p-3 bg-slate-50 rounded-xl flex items-center justify-between border">
                <div className="space-y-0.5">
                    <label className="text-sm font-bold text-slate-700">TVA 18%</label>
                    <p className="text-[10px] text-muted-foreground">Appliquer ou exonérer</p>
                </div>
                <Controller
                    name="isTaxExempt"
                    control={control}
                    render={({ field }) => (
                        <div className="flex items-center gap-2">
                            <Badge variant={field.value ? "destructive" : "default"} className="text-[8px] uppercase">{field.value ? "Exonéré" : "Appliquée"}</Badge>
                            <Switch checked={!field.value} onCheckedChange={(c) => field.onChange(!c)} />
                        </div>
                    )}
                />
              </div>

              <div className="p-3 bg-slate-50 rounded-xl space-y-2 border">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <label className="text-sm font-bold text-slate-700">Remise</label>
                    <p className="text-[10px] text-muted-foreground">Déduire un montant du Total HT</p>
                  </div>
                  <Controller
                    name="isDiscountEnabled"
                    control={control}
                    render={({ field }) => (
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    )}
                  />
                </div>
                {watchedIsDiscountEnabled && (
                  <div className="flex gap-2">
                    <Controller
                      name="discountType"
                      control={control}
                      render={({ field }) => (
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {DISCOUNT_TYPE_OPTIONS.map((o) => (
                              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      {...register("discountValue")}
                      placeholder={watchedDiscountType === "MONTANT" ? watchedDevise : "%"}
                    />
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

          {/* Section Produits */}

          <Card className="border-none shadow-md overflow-hidden">
            <CardHeader className="bg-slate-50 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Package className="w-5 h-5 text-primary" /> Produits & Services
                </CardTitle>
                <CardDescription>Détaillez les prestations à facturer.</CardDescription>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => append(defaultProduct)} className="bg-white">
                <Plus className="w-4 h-4 mr-2" /> Ajouter
              </Button>
            </CardHeader>
            <CardContent className="p-4 md:p-6 bg-slate-50/40">
              <LignesProduitsEditeur
                lignes={fields.map((f, i) => ({ ...watchedProduits[i], cle: f.id }))}
                produits={produits}
                devise={watchedDevise ?? "XOF"}
                erreurs={erreursLignes}
                onProduitChoisi={handleProduitSelected}
                onModifier={modifierLigne}
                onSupprimer={remove}
                onAjouter={() => append(defaultProduct)}
                onNouveauProduit={(index) => {
                  setActiveProductRowIndex(index);
                  setIsProduitModalOpen(true);
                }}
              />
            </CardContent>
          </Card>

          {/* Échéancier de paiement */}
          <Card className="border-none shadow-md overflow-hidden">
            <CardHeader className="bg-slate-50 border-b">
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarClock className="w-5 h-5 text-primary" /> Échéancier de paiement
              </CardTitle>
              <CardDescription>Tranches attendues du client (acompte, tranches, solde) : imprimées sur la proforma et suivies après validation.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 md:p-6 bg-slate-50/40">
              <Controller
                name="echeancier"
                control={control}
                render={({ field }) => (
                  <EcheancierEditeur value={field.value ?? []} onChange={field.onChange} totalTTC={totalTTC} devise={watchedDevise ?? "XOF"} />
                )}
              />
              {habituelDe && (() => {
                const h = clients.find((c) => c.nom === habituelDe)?.echeancierHabituel;
                return h ? (
                  <p className="mt-2 text-xs text-blue-700">
                    Délai de paiement habituel de {habituelDe} repris : {resumeEcheancier(h)}.
                  </p>
                ) : null;
              })()}
            </CardContent>
          </Card>

      <RemiseControle
        lignes={watchedProduits.map((p) => ({ ...p, prixCatalogue: produits.find((x) => x.id === p.produitId)?.prixUnitaire }))}
        remise={{ active: watchedIsDiscountEnabled, type: watchedDiscountType, valeur: watchedDiscountValue }}
        devise={watchedDevise ?? "XOF"}
        motif={motifRemise}
        onMotif={setMotifRemise}
      />

      <div className="flex justify-end">
        <div className="w-full max-w-md">
          {/* Section Totaux */}
          <Card className="border-none shadow-lg bg-primary text-primary-foreground overflow-hidden">
            <CardHeader className="pb-2 border-b border-white/10">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Calculator className="w-5 h-5" /> Récapitulatif
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-4">
              {watchedIsDiscountEnabled && discountAmount > 0 && (
                <div className="flex justify-between items-center text-sm text-red-200">
                  <span>Remise {watchedDiscountType === "POURCENTAGE" ? `(${watchedDiscountValue || 0}%)` : ""}</span>
                  <span className="font-mono">− {discountAmount.toLocaleString()} {watchedDevise}</span>
                </div>
              )}
              <div className="flex justify-between items-center opacity-80 text-sm">
                <span>Total HT</span>
                <span className="font-mono">
                  {watchedIsDiscountEnabled && discountAmount > 0 && (
                    <span className="line-through opacity-50 mr-2">{totalHT.toLocaleString()}</span>
                  )}
                  {totalHTApresRemise.toLocaleString()} {watchedDevise}
                </span>
              </div>
              <div className="flex justify-between items-center opacity-80 text-sm">
                <span>TVA (18%)</span>
                <span className="font-mono">{tva.toLocaleString()} {watchedDevise}</span>
              </div>
              <div className="pt-4 border-t border-white/20 flex justify-between items-end">
                <div className="flex flex-col">
                    <span className="text-[10px] uppercase font-bold opacity-60">Total à payer</span>
                    <span className="text-3xl font-black tracking-tighter">{totalTTC.toLocaleString()} {watchedDevise}</span>
                </div>
                <Receipt className="w-8 h-8 opacity-20" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
