// Page: app/(main)/client/page.tsx
"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClientTableSkeleton } from "@/components/ClientTableSkeleton";
import { Search, UserPlus, FileText, CheckCircle2, Wallet, CheckSquare, Columns3, Zap, BarChart3, CalendarDays, FileSpreadsheet, Building2, Landmark, UserRound, Tag, Gauge, Combine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ClientModal } from "@/components/ClientModal";
import { ProspectRapideDialog } from "@/components/crm/ProspectRapide";
import { useDroits } from "@/components/DroitsProvider";
import { BadgeEtape, COULEURS_ETAPE } from "@/components/client/SuiviCommercial";
import { ETAPES_CLIENT, LIBELLES_ETAPE, type EtapeClient } from "@/lib/crmEtapes";
import { cn } from "@/lib/utils";
import { PastilleEtiquette, type Etiquette } from "@/components/crm/FicheExtras";
import { GererEtiquettes } from "@/components/crm/GererEtiquettes";

type ClientStats = {
  total: number;
  validees: number;
  payees: number;
  soldees: number;
};

type Client = {
  id: string;
  nom: string;
  email: string | null;
  telephone: string | null;
  adresse: string | null;
  ifu: string | null;
  ville: string | null;
  secteur: string | null;
  contactPrincipal: { nom: string; fonction: string | null; telephone: string | null } | null;
  type: string | null;
  etiquettes: Etiquette[];
  statut: EtapeClient;
  responsable: { id: string; nom: string; prenom: string } | null;
  dansPortee: boolean;
  stats: ClientStats;
};

const TOUS = "__tous__";
const SANS = "__sans__";
const TYPES = [
  { v: "ENTREPRISE", l: "Entreprises", i: Building2 },
  { v: "INSTITUTION", l: "Institutions", i: Landmark },
  { v: "PARTICULIER", l: "Particuliers", i: UserRound },
  { v: SANS, l: "Type à préciser", i: null },
] as const;
const ICONE_TYPE: Record<string, typeof Building2> = { ENTREPRISE: Building2, INSTITUTION: Landmark, PARTICULIER: UserRound };

export default function ClientsPage() {
  const { peut } = useDroits();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [prospectRapide, setProspectRapide] = useState(false);
  const [etape, setEtape] = useState<EtapeClient | null>(null);
  const [commercial, setCommercial] = useState(TOUS);
  const [typeClient, setTypeClient] = useState(TOUS);
  const [etiquette, setEtiquette] = useState(TOUS);
  const [gererEtiquettes, setGererEtiquettes] = useState(false);

  const fetchClients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/clients");
      if (!res.ok) {
        throw new Error("Failed to fetch clients");
      }
      const data: Client[] = await res.json();
      // La liste sert aussi au formulaire de proforma : ici, seulement les clients de sa portée.
      setClients(data.filter((c) => c.dansPortee !== false));
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const commerciaux = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clients) if (c.responsable) m.set(c.responsable.id, `${c.responsable.nom} ${c.responsable.prenom}`);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  }, [clients]);

  const etiquettesUtilisees = useMemo(() => {
    const m = new Map<string, Etiquette>();
    for (const c of clients) for (const e of c.etiquettes ?? []) m.set(e.id, e);
    return [...m.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }, [clients]);

  // Recherche et commercial d'abord, pour compter les clients de chaque étape.
  const parRecherche = useMemo(() => {
    const searchStr = searchTerm.toLowerCase();
    return clients.filter((client) => {
      if (commercial === SANS && client.responsable) return false;
      if (commercial !== TOUS && commercial !== SANS && client.responsable?.id !== commercial) return false;
      if (typeClient === SANS ? client.type : typeClient !== TOUS && client.type !== typeClient) return false;
      if (etiquette !== TOUS && !(client.etiquettes ?? []).some((e) => e.id === etiquette)) return false;
      return (
        client.nom.toLowerCase().includes(searchStr) ||
        (client.email && client.email.toLowerCase().includes(searchStr)) ||
        (client.telephone && client.telephone.includes(searchTerm)) ||
        (client.ifu && client.ifu.toLowerCase().includes(searchStr)) ||
        (client.ville && client.ville.toLowerCase().includes(searchStr)) ||
        (client.secteur && client.secteur.toLowerCase().includes(searchStr)) ||
        (client.contactPrincipal && client.contactPrincipal.nom.toLowerCase().includes(searchStr))
      );
    });
  }, [clients, searchTerm, commercial, typeClient, etiquette]);

  const nbParEtape = useMemo(() => {
    const n = Object.fromEntries(ETAPES_CLIENT.map((e) => [e, 0])) as Record<EtapeClient, number>;
    for (const c of parRecherche) n[c.statut] = (n[c.statut] ?? 0) + 1;
    return n;
  }, [parRecherche]);

  const filteredClients = useMemo(() => (etape ? parRecherche.filter((c) => c.statut === etape) : parRecherche), [parRecherche, etape]);

  return (
    <div className="container mx-auto py-8 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Clients et prospects</h1>
          <p className="text-muted-foreground">Suivez chaque client, du premier contact à la fidélisation, et son activité de facturation.</p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Button asChild variant="outline">
            <Link href="/client/tableau-de-bord"><Gauge className="w-4 h-4 mr-2" /> Tableau de bord</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/client/pipeline"><Columns3 className="w-4 h-4 mr-2" /> Pipeline</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/client/agenda"><CalendarDays className="w-4 h-4 mr-2" /> Agenda</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/client/rapports"><BarChart3 className="w-4 h-4 mr-2" /> Rapports</Link>
          </Button>
          {peut("client.importer") && (
          <Button asChild variant="outline">
            <Link href="/client/import"><FileSpreadsheet className="w-4 h-4 mr-2" /> Importer</Link>
          </Button>
          )}
          {peut("client.fusionner") && (
          <Button asChild variant="outline">
            <Link href="/client/doublons"><Combine className="w-4 h-4 mr-2" /> Doublons</Link>
          </Button>
          )}
          {peut("client.creer") && (
          <>
          <Button variant="outline" onClick={() => setProspectRapide(true)}>
            <Zap className="w-4 h-4 mr-2" />
            Prospect rapide
          </Button>
          <Button onClick={() => setIsAddModalOpen(true)}>
            <UserPlus className="w-4 h-4 mr-2" />
            Fiche complète
          </Button>
          </>
          )}
        </div>
      </div>

      <ClientModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={() => fetchClients()}
      />
      <ProspectRapideDialog ouvert={prospectRapide} onFermer={() => setProspectRapide(false)} onCree={() => fetchClients()} />
      {peut("client.etiquettes") && <GererEtiquettes ouvert={gererEtiquettes} onFermer={() => setGererEtiquettes(false)} onChange={() => fetchClients()} />}

      {/* Filtre par étape (avec le nombre de clients de chacune) */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer par étape">
        <button
          type="button"
          onClick={() => setEtape(null)}
          aria-pressed={etape === null}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            etape === null ? "border-slate-800 bg-slate-800 text-white" : "bg-white hover:bg-muted"
          )}
        >
          Tous <span className="opacity-70">({parRecherche.length})</span>
        </button>
        {ETAPES_CLIENT.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => setEtape(etape === e ? null : e)}
            aria-pressed={etape === e}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              etape === e ? cn(COULEURS_ETAPE[e].actif, "border-transparent") : "bg-white hover:bg-muted"
            )}
          >
            {LIBELLES_ETAPE[e]} <span className="opacity-70">({nbParEtape[e]})</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-2 max-w-md bg-white rounded-lg border shadow-sm px-3 py-1">
          <Search className="w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Rechercher par nom, e-mail, téléphone, IFU, ville, contact..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="border-0 shadow-none focus-visible:ring-0 bg-transparent"
          />
        </div>
        {commerciaux.length > 0 && (
          <Select value={commercial} onValueChange={setCommercial}>
            <SelectTrigger className="w-full bg-white sm:w-64" aria-label="Filtrer par commercial">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TOUS}>Tous les commerciaux</SelectItem>
              <SelectItem value={SANS}>Sans commercial attitré</SelectItem>
              {commerciaux.map(([idCom, nom]) => (
                <SelectItem key={idCom} value={idCom}>
                  {nom}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select value={typeClient} onValueChange={setTypeClient}>
          <SelectTrigger className="w-full bg-white sm:w-48" aria-label="Filtrer par type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TOUS}>Tous les types</SelectItem>
            {TYPES.map((t) => (
              <SelectItem key={t.v} value={t.v}>
                {t.l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(etiquettesUtilisees.length > 0 || peut("client.etiquettes")) && (
          <Select value={etiquette} onValueChange={(v) => (v === "__gerer__" ? setGererEtiquettes(true) : setEtiquette(v))}>
            <SelectTrigger className="w-full bg-white sm:w-48" aria-label="Filtrer par étiquette">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TOUS}>Toutes les étiquettes</SelectItem>
              {etiquettesUtilisees.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.nom}
                </SelectItem>
              ))}
              {peut("client.etiquettes") && (
                <SelectItem value="__gerer__">
                  <Tag className="mr-1 inline h-3.5 w-3.5" /> Gérer les étiquettes…
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-slate-50/50">
            <TableRow>
              <TableHead className="w-[250px]">Client</TableHead>
              <TableHead>Étape</TableHead>
              <TableHead>Commercial</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead className="text-center">Total Factures</TableHead>
              <TableHead className="text-center">Validées</TableHead>
              <TableHead className="text-center">Payées</TableHead>
              <TableHead className="text-center">Soldées</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <ClientTableSkeleton />
            ) : filteredClients.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center h-32 text-muted-foreground">
                  {searchTerm || etape || commercial !== TOUS || typeClient !== TOUS || etiquette !== TOUS ? "Aucun client ne correspond à votre recherche." : "Aucun client enregistré."}
                </TableCell>
              </TableRow>
            ) : (
              filteredClients.map((client) => (
                <TableRow key={client.id} className="hover:bg-slate-50/50 transition-colors">
                  <TableCell>
                    <div className="flex flex-col">
                      <Link href={`/client/${client.id}`} className="flex items-center gap-1.5 font-semibold text-slate-900 hover:text-primary hover:underline">
                        {(() => {
                          const I = client.type ? ICONE_TYPE[client.type] : null;
                          return I ? <I className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label={client.type ?? undefined} /> : null;
                        })()}
                        {client.nom}
                      </Link>
                      <span className="text-xs text-muted-foreground truncate max-w-[220px]">
                        {[client.ville, client.secteur, client.ifu ? `IFU ${client.ifu}` : null].filter(Boolean).join(" · ") || client.adresse || "Fiche à compléter"}
                      </span>
                      {(client.etiquettes ?? []).length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {client.etiquettes.slice(0, 3).map((e) => (
                            <PastilleEtiquette key={e.id} e={e} className="px-1.5 py-0 text-[10px]" />
                          ))}
                          {client.etiquettes.length > 3 && <span className="text-[10px] text-muted-foreground">+{client.etiquettes.length - 3}</span>}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <BadgeEtape etape={client.statut} />
                  </TableCell>
                  <TableCell className="text-sm">
                    {client.responsable ? (
                      `${client.responsable.nom} ${client.responsable.prenom}`
                    ) : (
                      <span className="text-xs italic text-muted-foreground">Aucun</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col text-sm">
                      {client.contactPrincipal && (
                        <span className="font-medium">
                          {client.contactPrincipal.nom}
                          {client.contactPrincipal.fonction && <span className="font-normal text-muted-foreground"> — {client.contactPrincipal.fonction}</span>}
                        </span>
                      )}
                      <span>{client.contactPrincipal?.telephone || client.telephone || "-"}</span>
                      <span className="text-xs text-muted-foreground">{client.email || "-"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="secondary" className="font-medium">
                      <FileText className="w-3 h-3 mr-1" />
                      {client.stats.total}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="outline" className="text-blue-600 border-blue-200 bg-blue-50">
                      <CheckCircle2 className="w-3 h-3 mr-1" />
                      {client.stats.validees}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="outline" className="text-amber-600 border-amber-200 bg-amber-50">
                      <Wallet className="w-3 h-3 mr-1" />
                      {client.stats.payees}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge variant="outline" className="text-green-600 border-green-200 bg-green-50">
                      <CheckSquare className="w-3 h-3 mr-1" />
                      {client.stats.soldees}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild variant="ghost" size="sm" className="hover:text-primary">
                      <Link href={`/client/${client.id}`}>Détails</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
