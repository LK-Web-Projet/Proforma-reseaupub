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
import { ClientTableSkeleton } from "@/components/ClientTableSkeleton";
import { Search, UserPlus, FileText, CheckCircle2, Wallet, CheckSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ClientModal } from "@/components/ClientModal";
import { useDroits } from "@/components/DroitsProvider";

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
  stats: ClientStats;
};

export default function ClientsPage() {
  const { peut } = useDroits();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const fetchClients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/clients");
      if (!res.ok) {
        throw new Error("Failed to fetch clients");
      }
      const data = await res.json();
      setClients(data);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const filteredClients = useMemo(() => {
    return clients.filter((client) => {
      const searchStr = searchTerm.toLowerCase();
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
  }, [clients, searchTerm]);

  return (
    <div className="container mx-auto py-8 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Portefeuille Clients</h1>
          <p className="text-muted-foreground">Gérez vos relations clients et suivez leur activité de facturation.</p>
        </div>
        {peut("client.creer") && (
        <Button onClick={() => setIsAddModalOpen(true)} className="shrink-0">
          <UserPlus className="w-4 h-4 mr-2" />
          Nouveau Client
        </Button>
        )}
      </div>

      <ClientModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSuccess={() => fetchClients()}
      />

      <div className="flex items-center gap-2 max-w-md bg-white rounded-lg border shadow-sm px-3 py-1">
        <Search className="w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Rechercher par nom, e-mail, téléphone, IFU, ville, contact..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="border-0 shadow-none focus-visible:ring-0 bg-transparent"
        />
      </div>

      <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-slate-50/50">
            <TableRow>
              <TableHead className="w-[250px]">Client</TableHead>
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
                <TableCell colSpan={7} className="text-center h-32 text-muted-foreground">
                  {searchTerm ? "Aucun client ne correspond à votre recherche." : "Aucun client enregistré."}
                </TableCell>
              </TableRow>
            ) : (
              filteredClients.map((client) => (
                <TableRow key={client.id} className="hover:bg-slate-50/50 transition-colors">
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-semibold text-slate-900">{client.nom}</span>
                      <span className="text-xs text-muted-foreground truncate max-w-[220px]">
                        {[client.ville, client.secteur, client.ifu ? `IFU ${client.ifu}` : null].filter(Boolean).join(" · ") || client.adresse || "Fiche à compléter"}
                      </span>
                    </div>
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
