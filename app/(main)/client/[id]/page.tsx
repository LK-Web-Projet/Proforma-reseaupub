"use client";

import { useEffect, useState, FormEvent, useMemo, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useDroits } from "@/components/DroitsProvider";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { ReleveCompteButton } from "@/components/ReleveCompteButton";
import { 
    Search, FileText, CheckCircle2, Wallet, 
    CheckSquare, AlertCircle, Archive, 
    Mail, Phone, MapPin, Edit3, X, Save,
    TrendingUp, Clock, Ban, LucideIcon, CalendarClock, Building2, StickyNote
} from "lucide-react";
import { FicheClientFormulaire, ficheDepuisClient } from "@/components/client/FicheClientFormulaire";
import { libelleTypeClient, lireEcheancierHabituel, resumeEcheancier, type FicheClient } from "@/lib/ficheClient";
import { libelleOrigine, type EtapeClient } from "@/lib/crmEtapes";
import { ActionsEtape, FilAriane, HistoriqueClient, type EtapeHistorique, type FicheHistorique } from "@/components/client/SuiviCommercial";
import { ProchainesActions, useActivitesClient } from "@/components/crm/FicheActivites";
import { ContactsClient, type ContactFiche } from "@/components/crm/ContactsClient";
import { EtiquettesClient, IndicateursClient, SupprimerClient, TypeAPreciser, type Etiquette } from "@/components/crm/FicheExtras";
import { FusionDepuisFiche } from "@/components/crm/FusionClients";
import { useApresEchangeNote } from "@/lib/crmEchangeEnCours";

type Client = {
  id: string;
  nom: string;
  email: string | null;
  telephone: string | null;
  adresse: string | null;
  type: string | null;
  ifu: string | null;
  rccm: string | null;
  secteur: string | null;
  ville: string | null;
  remarques: string | null;
  echeancierHabituel: unknown;
  createdAt: string;
  contacts: ContactFiche[];
  anciensContacts: ContactFiche[];
  etiquettes: Etiquette[];
  // Suivi commercial (GET /api/clients/[id]).
  statut: EtapeClient;
  statutDepuis: string;
  responsableId: string | null;
  responsable: { id: string; nom: string; prenom: string; actif: boolean } | null;
  origine: string | null;
  potentiel: string | number | null;
  besoin: string | null;
  motifPerte: string | null;
  motifPerteDetail: string | null;
  createdBy: { nom: string } | null;
  etapesHistorique: EtapeHistorique[];
  ficheHistorique: FicheHistorique[];
  crm: {
    faits: { nbVentes: number; devisEnCours: boolean };
    seuilFidelisation: number;
    etapesPermises: EtapeClient[];
    peutReattribuer: boolean;
    nbProformas: number;
    nbActivites: number;
    peutSupprimer: boolean;
    peutSupprimerContact: boolean;
    peutGererEtiquettes: boolean;
    peutFusionner: boolean;
  };
};

function Info({ label, valeur }: { label: string; valeur: string | null | undefined }) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("text-sm", valeur ? "text-slate-800" : "italic text-muted-foreground")}>{valeur || "Non renseigné"}</p>
    </div>
  );
}

type InvoiceProduct = {
    designation: string;
};

type Facture = {
  id: string;
  numero: string;
  dateCreation: string;
  statut: string;
  totalTTC: number;
  resteAPayer: number;
  devise: string;
  objet: string;
  dateValidation?: string | null;
  produits: InvoiceProduct[];
};

type StatCardProps = {
    title: string;
    count: number;
    amount: number;
    paidAmount?: number;
    remainingAmount?: number;
    icon: LucideIcon;
    isActive: boolean;
    onClick: () => void;
};

const StatCard = ({ title, count, amount, paidAmount, remainingAmount, icon: Icon, isActive, onClick }: StatCardProps) => (
  <Card
    className={cn(
      "cursor-pointer transition-all py-0 gap-0 shadow-none",
      isActive
        ? "border-primary/50 ring-1 ring-primary/30 bg-primary/[0.03]"
        : "border-border/60 hover:border-border hover:shadow-sm"
    )}
    onClick={onClick}
  >
    <CardContent className="p-3">
      <div className="flex items-center gap-2 mb-2">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Icon className="h-3.5 w-3.5" />
        </div>
        <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide truncate">{title}</span>
      </div>
      <div className="flex items-center justify-between gap-1">
        <span className="text-sm font-semibold tabular-nums truncate" title={formatMoney(amount, "XOF")}>
          {formatMoney(amount, "XOF")}
        </span>
        <span className="text-[10px] text-muted-foreground shrink-0">{count}</span>
      </div>
      {(paidAmount !== undefined || remainingAmount !== undefined) && (
        <div className="mt-2 pt-2 border-t border-border/60 flex justify-between text-[10px] font-medium tabular-nums">
          <span className="text-emerald-600">{formatMoney(paidAmount ?? 0, "XOF")}</span>
          <span className="text-rose-500">{formatMoney(remainingAmount ?? 0, "XOF")}</span>
        </div>
      )}
    </CardContent>
  </Card>
);

function formatMoney(amount: number, currency: string) {
  return Number(amount).toLocaleString("fr-FR", {
    style: "currency",
    currency: currency,
    maximumFractionDigits: 0
  });
}

const statusConfig: Record<string, { label: string; color: string; icon: LucideIcon }> = {
    "Brouillon": { label: "Brouillon", color: "bg-slate-100 text-slate-700", icon: Clock },
    "Envoyer": { label: "Envoyée", color: "bg-blue-100 text-blue-700", icon: Mail },
    "Valider": { label: "Validée", color: "bg-indigo-100 text-indigo-700", icon: CheckCircle2 },
    "Payer": { label: "Paiement Partiel", color: "bg-orange-100 text-orange-700", icon: Wallet },
    "Solde": { label: "Soldée", color: "bg-green-100 text-green-700", icon: CheckSquare },
    "Annuler": { label: "Annulée", color: "bg-red-100 text-red-700", icon: Ban },
    "Archiver": { label: "Archivée", color: "bg-gray-100 text-gray-700", icon: Archive },
};

export default function ClientDetailPage() {
  const { peut } = useDroits();
  const { id } = useParams();
  const router = useRouter();
  const [client, setClient] = useState<Client | null>(null);
  const [factures, setFactures] = useState<Facture[]>([]);
  const [loadingClient, setLoadingClient] = useState(true);
  const [loadingFactures, setLoadingFactures] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [fiche, setFiche] = useState<FicheClient | null>(null);
  const [erreurFiche, setErreurFiche] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [activeStatusFilter, setActiveStatusFilter] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [interdit, setInterdit] = useState<string | null>(null);
  const { activites, recharger: rechargerActivites } = useActivitesClient(typeof id === "string" ? id : null);

  // `silencieux` : relecture après un changement (pas d'écran de chargement).
  const fetchData = useCallback(async (silencieux = false) => {
    if (!id) return;
    if (!silencieux) {
      setLoadingClient(true);
      setLoadingFactures(true);
    }
    try {
      const [clientRes, facturesRes] = await Promise.all([
        fetch(`/api/clients/${id}`),
        fetch(`/api/factures?clientId=${id}`)
      ]);
      
      if (clientRes.status === 403) {
        // Hors de la portée du commercial : message clair plutôt qu'« introuvable ».
        const d = await clientRes.json().catch(() => ({}));
        setInterdit(typeof d.error === "string" ? d.error : "Ce client n'est pas dans votre portée.");
        setClient(null);
        return;
      }
      if (clientRes.status === 404) {
        // Fiche fusionnée dans une autre : on y va directement.
        const d = await clientRes.json().catch(() => ({}));
        if (typeof d.fusionneeDans === "string") {
          toast.info(typeof d.error === "string" ? d.error : "Cette fiche a été fusionnée.");
          router.replace(`/client/${d.fusionneeDans}`);
          return;
        }
      }
      if (!clientRes.ok) throw new Error("Client non trouvé");
      const clientData = await clientRes.json();
      setClient(clientData);
      setInterdit(null);

      if (!facturesRes.ok) throw new Error("Factures non trouvées");
      const facturesData = await facturesRes.json();
      setFactures(facturesData);
    } catch (error) {
      console.error(error);
      toast.error("Erreur lors de la récupération des données");
    } finally {
      setLoadingClient(false);
      setLoadingFactures(false);
    }
  }, [id, router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Échange noté au retour de WhatsApp ou d'un appel : historique et actions à jour.
  useApresEchangeNote(
    useCallback(() => {
      void fetchData(true);
      void rechargerActivites();
    }, [fetchData, rechargerActivites])
  );

  const handleUpdate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!client || !fiche) return;

    setIsSaving(true);
    setErreurFiche(null);
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fiche),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErreurFiche(data.error ?? "La mise à jour a échoué.");
        return;
      }
      toast.success("Client mis à jour avec succès!");
      setIsEditing(false);
      // Relire la fiche complète (commercial, historique du suivi).
      await fetchData(true);
    } catch (error) {
      console.error(error);
      toast.error("Impossible de mettre à jour le client.");
    } finally {
      setIsSaving(false);
    }
  };

  const stats = useMemo(() => {
      const initialStats: Record<string, { count: number; total: number; paid: number; remaining: number }> = {
          "Brouillon": { count: 0, total: 0, paid: 0, remaining: 0 },
          "Envoyer": { count: 0, total: 0, paid: 0, remaining: 0 },
          "Valider": { count: 0, total: 0, paid: 0, remaining: 0 },
          "Payer": { count: 0, total: 0, paid: 0, remaining: 0 },
          "Solde": { count: 0, total: 0, paid: 0, remaining: 0 },
          "Annuler": { count: 0, total: 0, paid: 0, remaining: 0 },
          "Archiver": { count: 0, total: 0, paid: 0, remaining: 0 },
      };

      factures.forEach(f => {
          if (initialStats[f.statut]) {
              initialStats[f.statut].count++;
              initialStats[f.statut].total += Number(f.totalTTC);
              initialStats[f.statut].remaining += Number(f.resteAPayer);
              initialStats[f.statut].paid += (Number(f.totalTTC) - Number(f.resteAPayer));
          }
      });

      return initialStats;
  }, [factures]);

  const filteredFactures = useMemo(() => {
    return factures.filter(f => {
        const matchesStatus = activeStatusFilter ? f.statut === activeStatusFilter : true;
        const matchesSearch = searchTerm ? (
            f.numero.toLowerCase().includes(searchTerm.toLowerCase()) ||
            f.objet.toLowerCase().includes(searchTerm.toLowerCase()) ||
            f.produits.some(p => p.designation.toLowerCase().includes(searchTerm.toLowerCase()))
        ) : true;
        return matchesStatus && matchesSearch;
    });
  }, [factures, activeStatusFilter, searchTerm]);

  if (loadingClient) {
    return (
        <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
            <TrendingUp className="w-12 h-12 text-primary animate-pulse" />
            <p className="text-muted-foreground animate-pulse">Chargement de la fiche client...</p>
        </div>
    );
  }

  if (!client) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4 text-center p-10">
          <AlertCircle className="w-12 h-12 text-red-500" />
          <h2 className="text-xl font-bold italic">{interdit ? "Client hors de votre portée" : "Oups ! Client introuvable"}</h2>
          {interdit && <p className="max-w-md text-sm text-muted-foreground">{interdit}</p>}
          <Button asChild variant="outline">
              <Link href="/client">Retour à la liste</Link>
          </Button>
      </div>
    );
  }

  const delaiHabituel = lireEcheancierHabituel(client.echeancierHabituel);

  return (
    <div className="container mx-auto py-8 space-y-10">
      {/* Header Section */}
      <div className="bg-white rounded-2xl border shadow-sm p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full -mr-16 -mt-16" />
        <div className="flex flex-col space-y-2 relative">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Badge variant="outline" className="w-fit uppercase tracking-widest text-[10px] font-bold">Fiche Client</Badge>
              {libelleTypeClient(client.type) && <Badge variant="secondary" className="text-[10px]">{libelleTypeClient(client.type)}</Badge>}
              {client.secteur && <Badge variant="secondary" className="text-[10px]">{client.secteur}</Badge>}
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900">{client.nom}</h1>
            <EtiquettesClient
              clientId={client.id}
              etiquettes={client.etiquettes}
              peutModifier={peut("client.modifier")}
              peutCreer={client.crm.peutGererEtiquettes}
              onChange={(etiquettes) => setClient((c) => (c ? { ...c, etiquettes } : c))}
            />
            <div className="flex flex-wrap gap-4 pt-2">
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Mail className="w-4 h-4 text-primary" /> {client.email || "Non renseigné"}
                </div>
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Phone className="w-4 h-4 text-primary" /> {client.telephone || "Non renseigné"}
                </div>
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <MapPin className="w-4 h-4 text-primary" /> {[client.adresse, client.ville].filter(Boolean).join(", ") || "Non renseigné"}
                </div>
            </div>
        </div>
        <div className="flex flex-wrap gap-2 relative">
            <ReleveCompteButton url={`/api/clients/${client.id}/releve`} />
            {peut("client.modifier") && (
            <Button
              onClick={() => {
                if (!isEditing) setFiche(ficheDepuisClient({ ...client, echeancierHabituel: delaiHabituel }));
                setErreurFiche(null);
                setIsEditing(!isEditing);
              }}
              variant={isEditing ? "destructive" : "outline"}
              size="sm"
            >
                {isEditing ? <><X className="w-4 h-4 mr-2" /> Annuler</> : <><Edit3 className="w-4 h-4 mr-2" /> Modifier</>}
            </Button>
            )}
            {peut("proforma.creer") && (
            <Button asChild size="sm">
                <Link href={`/facture/new?clientId=${client.id}`}><FileText className="w-4 h-4 mr-2" /> Créer une facture</Link>
            </Button>
            )}
            {client.crm.peutFusionner && <FusionDepuisFiche mode="bouton" client={client} onFusionne={(r) => (r.clientId === client.id ? void fetchData(true) : router.push(`/client/${r.clientId}`))} />}
            {client.crm.peutSupprimer && <SupprimerClient clientId={client.id} nom={client.nom} nbActivites={client.crm.nbActivites} />}
        </div>
      </div>

      {client.crm.peutFusionner && <FusionDepuisFiche mode="alerte" client={client} onFusionne={(r) => (r.clientId === client.id ? void fetchData(true) : router.push(`/client/${r.clientId}`))} />}
      {!client.type && peut("client.modifier") && <TypeAPreciser clientId={client.id} onFait={() => fetchData(true)} />}

      {/* Suivi commercial : fil d'Ariane, actions d'étape, commercial attitré */}
      <Card className="shadow-sm">
        <CardContent className="space-y-4 pt-6">
          <FilAriane
            etape={client.statut}
            depuis={client.statutDepuis}
            historique={client.etapesHistorique}
            motifPerte={client.motifPerte}
            motifPerteDetail={client.motifPerteDetail}
          />
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="grid flex-1 grid-cols-2 gap-4 md:grid-cols-4">
              <Info
                label="Commercial attitré"
                valeur={client.responsable ? `${client.responsable.nom} ${client.responsable.prenom}${client.responsable.actif ? "" : " (inactif)"}` : null}
              />
              <Info label="Origine" valeur={libelleOrigine(client.origine)} />
              <Info label="Potentiel estimé" valeur={client.potentiel !== null && client.potentiel !== "" ? `${formatMoney(Number(client.potentiel), "XOF")} / an` : null} />
              <Info
                label="Proformas validées"
                valeur={`${client.crm.faits.nbVentes}${client.statut === "CLIENT" ? ` (fidélisé à ${client.crm.seuilFidelisation})` : ""}`}
              />
              {client.besoin && (
                <div className="col-span-2 md:col-span-4">
                  <Info label="Besoin exprimé" valeur={client.besoin} />
                </div>
              )}
            </div>
            <ActionsEtape clientId={client.id} etape={client.statut} permises={client.crm.etapesPermises} onChange={() => fetchData(true)} />
          </div>
        </CardContent>
      </Card>

      {isEditing && fiche ? (
        <Card className="border-2 border-primary/20 animate-in slide-in-from-top-4 duration-300">
            <CardHeader>
                <CardTitle className="text-lg">Édition de la fiche client</CardTitle>
                <CardDescription>Les changements s&apos;appliquent aux prochaines proformas de ce client.</CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={handleUpdate} className="space-y-6">
                    <FicheClientFormulaire value={fiche} onChange={setFiche} peutChoisirCommercial={client.crm.peutReattribuer || !client.responsableId} />
                    {erreurFiche && <p className="rounded-md bg-red-50 p-2 text-sm font-medium text-red-700">{erreurFiche}</p>}
                    <div className="flex justify-end pt-4">
                        <Button type="submit" loading={isSaving}><Save className="w-4 h-4 mr-2" /> {isSaving ? "Enregistrement..." : "Enregistrer les modifications"}</Button>
                    </div>
                </form>
            </CardContent>
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4 text-primary" /> Informations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                <Info label="IFU" valeur={client.ifu} />
                <Info label="RCCM" valeur={client.rccm} />
                <Info label="Ville" valeur={client.ville} />
                <Info label="Type" valeur={libelleTypeClient(client.type)} />
                <Info label="Secteur" valeur={client.secteur} />
                <Info
                  label="Fiche créée"
                  valeur={
                    client.createdAt
                      ? `${new Date(client.createdAt).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}${client.createdBy ? ` par ${client.createdBy.nom}` : ""}`
                      : null
                  }
                />
              </div>
              <div className="rounded-lg border bg-slate-50/60 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><CalendarClock className="h-3.5 w-3.5" /> Délai de paiement habituel</p>
                <p className={cn("text-sm", delaiHabituel ? "text-slate-800" : "italic text-muted-foreground")}>
                  {delaiHabituel ? resumeEcheancier(delaiHabituel) : "Aucun : les proformas partent du modèle standard."}
                </p>
              </div>
              {client.remarques && (
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"><StickyNote className="h-3.5 w-3.5" /> Remarques</p>
                  <p className="whitespace-pre-line text-sm text-slate-800">{client.remarques}</p>
                </div>
              )}
            </CardContent>
          </Card>
          <IndicateursClient factures={factures} activites={activites} />
          <HistoriqueClient etapes={client.etapesHistorique} fiche={client.ficheHistorique} activites={activites} proformas={factures} />
          </div>
          <div className="space-y-4 lg:order-none order-first">
          <ProchainesActions
            clientId={client.id}
            clientNom={client.nom}
            etape={client.statut}
            activites={activites}
            contacts={client.contacts}
            proformas={factures.filter((f) => f.statut === "Brouillon" || f.statut === "Envoyer" || f.statut === "Valider")}
            peutAgir={peut("client.activites")}
            peutChangerEtape={client.crm.etapesPermises.includes("DISCUSSION")}
            onChange={(etapeChangee) => {
              void rechargerActivites();
              if (etapeChangee) void fetchData(true);
            }}
          />
          <ContactsClient
            clientId={client.id}
            clientNom={client.nom}
            contacts={client.contacts}
            anciens={client.anciensContacts}
            peutModifier={peut("client.modifier")}
            peutSupprimer={client.crm.peutSupprimerContact}
            onChange={() => fetchData(true)}
          />
          </div>
        </div>
      )}

      {/* Stats Dashboard */}
      <div className="grid gap-2.5 grid-cols-[repeat(auto-fit,minmax(130px,1fr))]">
        {Object.entries(statusConfig).map(([status, config]) => (
            <StatCard
                key={status}
                title={config.label}
                count={stats[status].count}
                amount={stats[status].total}
                paidAmount={status === "Payer" ? stats[status].paid : undefined}
                remainingAmount={status === "Payer" ? stats[status].remaining : undefined}
                icon={config.icon}
                isActive={activeStatusFilter === status}
                onClick={() => setActiveStatusFilter(activeStatusFilter === status ? null : status)}
            />
        ))}
      </div>

      {/* Factures List */}
      <Card className="border-none shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/50 pb-6 border-b">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
                <CardTitle className="text-xl">Journal des Facturations</CardTitle>
                <CardDescription>
                    {activeStatusFilter ? `Affichage des factures avec le statut : ${activeStatusFilter}` : "Historique complet des transactions"}
                </CardDescription>
            </div>
            <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-80">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input 
                        placeholder="Rechercher par N°, objet ou produit..." 
                        className="pl-9 bg-white" 
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                {activeStatusFilter && (
                    <Button variant="ghost" size="sm" onClick={() => setActiveStatusFilter(null)} className="text-xs text-red-500 hover:text-red-600">
                        Réinitialiser
                    </Button>
                )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/30">
                <TableHead className="pl-6 w-32">N° Facture</TableHead>
                <TableHead>Date & Objet</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Total TTC</TableHead>
                <TableHead className="text-right">Payé</TableHead>
                <TableHead className="text-right">Reste</TableHead>
                <TableHead className="text-center pr-6">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingFactures ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center h-32">
                    <div className="flex items-center justify-center gap-2">
                        <Clock className="w-5 h-5 animate-spin text-primary" />
                        Chargement des factures...
                    </div>
                  </TableCell>
                </TableRow>
              ) : filteredFactures.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center h-48 text-muted-foreground italic">
                    Aucune facture ne correspond aux critères sélectionnés.
                  </TableCell>
                </TableRow>
              ) : (
                filteredFactures.map((facture) => {
                    const paid = Number(facture.totalTTC) - Number(facture.resteAPayer);
                    const config = statusConfig[facture.statut] || { label: facture.statut, color: "bg-gray-100" };
                    return (
                        <TableRow key={facture.id} className="hover:bg-slate-50/50 transition-colors group">
                            <TableCell className="pl-6 font-mono text-xs font-bold text-slate-600">
                                {facture.numero}
                            </TableCell>
                            <TableCell>
                                <div className="flex flex-col">
                                    <span className="font-semibold text-slate-800 line-clamp-1">{facture.objet}</span>
                                    <span className="text-[10px] text-muted-foreground">{new Date(facture.dateCreation).toLocaleDateString("fr-FR", { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                                </div>
                            </TableCell>
                            <TableCell>
                                <Badge variant="outline" className={`${config.color} border-transparent font-bold text-[10px]`}>
                                    {config.label}
                                </Badge>
                            </TableCell>
                            <TableCell className="text-right font-bold text-slate-900">
                                {formatMoney(facture.totalTTC, facture.devise)}
                            </TableCell>
                            <TableCell className="text-right font-medium text-green-600">
                                {formatMoney(paid, facture.devise)}
                            </TableCell>
                            <TableCell className="text-right font-medium text-orange-600">
                                {formatMoney(facture.resteAPayer, facture.devise)}
                            </TableCell>
                            <TableCell className="text-center pr-6">
                                <Button asChild variant="ghost" size="sm" className="opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100 transition-opacity">
                                    <Link href={`/facture/${facture.id}`}>
                                        Voir plus
                                    </Link>
                                </Button>
                            </TableCell>
                        </TableRow>
                    );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
