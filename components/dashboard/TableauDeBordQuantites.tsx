'use client';

/**
 * Tableau de bord sans montants : pour un rôle sans « Voir les montants des statistiques »
 * (lib/permissions.ts). Les mêmes repères que la vue complète, en nombres seulement ; chaque
 * carte de statut ouvre la liste des proformas correspondante.
 */

import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, Archive, Banknote, CheckCircle, Check, Clock, FileText, Send, Target, Users, Wallet, XCircle, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/StatCard';

export interface DonneesQuantites {
  montantsMasques: true;
  parStatut: Record<string, number>;
  ventesParMois: { month: string; ventes: number }[];
  ventesDuMois: number;
  encaissementsMois: number;
  clientsDebiteurs: number;
  tauxConversion: number;
  delaiMoyenReglement: number | null;
  impayesAnciens: { count: number; liste: { id: string; numero: string; client: string; anciennete: number }[] };
}

const STATUTS: { statut: string; libelle: string; icone: LucideIcon }[] = [
  { statut: 'Brouillon', libelle: 'Brouillons', icone: FileText },
  { statut: 'Envoyer', libelle: 'Envoyées', icone: Send },
  { statut: 'Valider', libelle: 'Validées', icone: CheckCircle },
  { statut: 'Payer', libelle: 'En paiement', icone: Banknote },
  { statut: 'Solde', libelle: 'Soldées', icone: Check },
  { statut: 'Annuler', libelle: 'Annulées', icone: XCircle },
  { statut: 'Archiver', libelle: 'Archivées', icone: Archive },
];

export function TableauDeBordQuantites({ donnees }: { donnees: DonneesQuantites }) {
  const { parStatut } = donnees;
  const validerEtPayer = (parStatut.Valider ?? 0) + (parStatut.Payer ?? 0);

  return (
    <div className="space-y-8">
      <p className="rounded-lg border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground">
        Votre rôle affiche les statistiques en nombres, sans montants.
      </p>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Proformas de l&apos;année</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          <Link href="/facture" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <Card className="h-full gap-0 border-primary/40 py-0 shadow-none transition-shadow hover:shadow-sm">
              <CardContent className="p-3.5">
                <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <Wallet className="h-3.5 w-3.5" /> Valider &amp; payer
                </div>
                <div className="text-2xl font-semibold tabular-nums">{validerEtPayer}</div>
              </CardContent>
            </Card>
          </Link>
          {STATUTS.map(({ statut, libelle, icone: Icone }) => (
            <Link key={statut} href={`/facture?statut=${statut}`} className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Card className="h-full gap-0 py-0 shadow-none transition-shadow hover:shadow-sm">
                <CardContent className="p-3.5">
                  <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    <Icone className="h-3.5 w-3.5" /> <span className="truncate">{libelle}</span>
                  </div>
                  <div className="text-2xl font-semibold tabular-nums">{parStatut[statut] ?? 0}</div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Ventes du mois"
          value={donnees.ventesDuMois}
          subValue="Proformas validées ce mois-ci"
          icon={CheckCircle}
          accent={{ bg: 'bg-green-100', text: 'text-green-700', border: 'border-t-green-500' }}
        />
        <StatCard
          title="Encaissements du mois"
          value={donnees.encaissementsMois}
          subValue="Paiements de clients reçus"
          icon={Banknote}
          accent={{ bg: 'bg-blue-100', text: 'text-blue-700', border: 'border-t-blue-500' }}
        />
        <StatCard
          title="Taux de conversion"
          value={`${donnees.tauxConversion}%`}
          subValue="Proformas payées ou soldées"
          icon={Target}
          accent={{ bg: 'bg-indigo-100', text: 'text-indigo-700', border: 'border-t-indigo-500' }}
        />
        <StatCard
          title="Délai moyen de règlement"
          value={donnees.delaiMoyenReglement !== null ? `${donnees.delaiMoyenReglement} jours` : '—'}
          subValue="Proformas soldées (12 derniers mois)"
          icon={Clock}
          accent={{ bg: 'bg-purple-100', text: 'text-purple-700', border: 'border-t-purple-500' }}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ventes par mois (nombre de proformas validées)</CardTitle>
        </CardHeader>
        <CardContent className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={donnees.ventesParMois} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="month" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} fontSize={12} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} formatter={(v) => [`${v} vente(s)`, 'Validées']} />
              <Bar dataKey="ventes" name="Validées" fill="#E3175A" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <StatCard
          title="Clients avec un reste à payer"
          value={donnees.clientsDebiteurs}
          subValue="Proformas validées ou en paiement"
          icon={Users}
          accent={{ bg: 'bg-red-100', text: 'text-red-700', border: 'border-t-red-500' }}
        />
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-orange-600" /> Impayés de plus de 30 jours : {donnees.impayesAnciens.count}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {donnees.impayesAnciens.liste.length === 0 && <p className="text-sm text-muted-foreground">Aucun.</p>}
            {donnees.impayesAnciens.liste.map((i) => (
              <Link key={i.id} href={`/facture/${i.id}`} className="flex items-center justify-between rounded px-1 py-1.5 text-sm hover:bg-muted">
                <span className="min-w-0 truncate">
                  <span className="font-mono">{i.numero}</span> · {i.client}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{i.anciennete} j</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
