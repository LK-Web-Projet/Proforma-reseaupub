"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, BarChart3, Download, Hourglass, RefreshCw, Table2, Target, TrendingUp, UserPlus, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { LIBELLES_ETAPE, ETAPES_FIL } from "@/lib/crmEtapes";
import { LIBELLES_TYPE_ACTIVITE, TYPES_ACTIVITE } from "@/lib/crmActivites";
import { libelleMois, PERIODES, type ClePeriode } from "@/lib/crmRapports";
import type { RapportCrm } from "@/lib/crmRapportsServeur";

type Commercial = { id: string; nom: string; prenom: string; actif: boolean };
type Reponse = RapportCrm & {
  /** Rôle sans « Voir les montants des statistiques » : nombres seulement. */
  montantsMasques?: boolean;
  vue: { equipe: boolean; choix: string; moi: string | null; peutFixerObjectifs: boolean };
  commerciaux: Commercial[];
};

const COULEUR = "#2563eb"; // une seule teinte pour toutes les séries simples
const fcfa = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`;
const court = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Md` : n >= 1e6 ? `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n);
const pct = (n: number | null) => (n === null ? "—" : `${n} %`);
const jours = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("fr-FR")} j`);
const isoJour = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);

function Tuile({ titre, valeur, detail, icone: Icone, alerte }: { titre: string; valeur: string; detail?: string; icone: typeof TrendingUp; alerte?: boolean }) {
  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardContent className="p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          <Icone className={cn("h-3.5 w-3.5", alerte && "text-red-600")} /> {titre}
        </p>
        <p className={cn("mt-1 text-xl font-semibold tabular-nums", alerte ? "text-red-700" : "text-slate-900")}>{valeur}</p>
        {detail && <p className="text-[11px] text-muted-foreground">{detail}</p>}
      </CardContent>
    </Card>
  );
}

/** Barre d'avancement vers un objectif (couleur selon l'avance, chiffre toujours écrit). */
function Avancement({ valeur }: { valeur: number | null }) {
  if (valeur === null) return null;
  const ton = valeur >= 100 ? "bg-emerald-500" : valeur >= 60 ? "bg-blue-500" : "bg-amber-500";
  return (
    <div className="mt-1 flex items-center gap-1.5" title={`${valeur} % de l'objectif`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
        <div className={cn("h-full rounded-full", ton)} style={{ width: `${Math.min(100, valeur)}%` }} />
      </div>
      <span className="text-[10px] tabular-nums text-muted-foreground">{valeur} %</span>
    </div>
  );
}

/**
 * Rapports du suivi commercial : chiffres de la période, entonnoir des nouveaux contacts, évolution sur
 * douze mois, performance de chaque commercial face à ses objectifs, raisons de perte et origines.
 * Un commercial voit ses chiffres ; le droit « rapports de toute l'équipe » ouvre la vue d'ensemble.
 */
export default function RapportsCrmPage() {
  const [periode, setPeriode] = useState<ClePeriode | "libre">("mois");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [commercial, setCommercial] = useState<string>("");
  const [donnees, setDonnees] = useState<Reponse | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [vueTableau, setVueTableau] = useState(false);
  const [objectifsOuverts, setObjectifsOuverts] = useState(false);

  const charger = useCallback(async () => {
    if (periode === "libre" && (!du || !au)) return;
    setChargement(true);
    setErreur(null);
    const q = new URLSearchParams(periode === "libre" ? { du, au } : { periode });
    if (commercial) q.set("commercial", commercial);
    try {
      const res = await fetch(`/api/crm/rapports?${q}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof d.error === "string" ? d.error : "Lecture impossible.");
      setDonnees(d);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setChargement(false);
    }
  }, [periode, du, au, commercial]);

  useEffect(() => {
    void charger();
  }, [charger]);

  const s = donnees?.synthese;
  const maxEntonnoir = Math.max(1, ...(donnees?.entonnoir.map((m) => m.nb) ?? [1]));
  const sm = !!donnees?.montantsMasques;
  const evolution = useMemo(
    () => (donnees?.evolution ?? []).map((m) => ({ ...m, libelle: libelleMois(m.mois), montant: donnees?.montantsMasques ? m.ventes.nb : m.ventes.montant })),
    [donnees]
  );
  const libellePeriode = donnees
    ? `du ${new Date(donnees.periode.debut).toLocaleDateString("fr-FR")} au ${new Date(new Date(donnees.periode.fin).getTime() - 1).toLocaleDateString("fr-FR")}`
    : "";

  const exporter = () => {
    if (!donnees) return;
    const wb = XLSX.utils.book_new();
    const synth = donnees.synthese;
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["Période", libellePeriode],
        ["Ventes (nombre)", synth.ventes.nb],
        ...(sm ? [] : [["Ventes (FCFA)", synth.ventes.montant]]),
        ["Proformas émises", synth.devisEmis.nb],
        ["Taux de transformation (%)", synth.tauxTransformation ?? ""],
        ["Délai moyen de signature (jours)", synth.delaiSignature ?? ""],
        ["Durée moyenne prospect → client (jours)", synth.cycleProspectClient ?? ""],
        ["Nouveaux contacts", synth.nouveauxClients],
        ["Activités faites", synth.activitesFaites],
        ["Clients perdus", synth.clientsPerdus],
        ["Devis en attente (nombre)", synth.devisEnCours.nb],
        ...(sm ? [] : [["Devis en attente (FCFA)", synth.devisEnCours.montant], ["Prévision pondérée (FCFA)", synth.prevision.montant]]),
      ]),
      "Synthèse"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        donnees.parCommercial.map((l) => ({
          Commercial: `${l.gestionnaire.nom} ${l.gestionnaire.prenom}`,
          "Nouveaux contacts": l.nouveauxClients,
          "Activités faites": l.activites.total,
          "Activités en retard": l.enRetard,
          "Proformas émises": l.devisEmis.nb,
          Ventes: l.ventes.nb,
          ...(sm ? {} : { "Ventes (FCFA)": l.ventes.montant, "Objectif ventes (FCFA)": l.objectifs?.montantVentes ?? "" }),
          "Taux de transformation (%)": l.tauxTransformation ?? "",
          "Délai de signature (j)": l.delaiSignature ?? "",
          ...(sm ? {} : { "Prévision pondérée (FCFA)": l.prevision }),
        }))
      ),
      "Par commercial"
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(donnees.evolution.map((m) => ({ Mois: libelleMois(m.mois), "Proformas émises": m.devisEmis, Ventes: m.ventes.nb, ...(sm ? {} : { "Ventes (FCFA)": m.ventes.montant }) }))),
      "12 mois"
    );
    XLSX.writeFile(wb, `rapport-commercial-${isoJour(new Date())}.xlsx`);
  };

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <BarChart3 className="h-6 w-6 text-primary" /> Rapports commerciaux
          </h1>
          <p className="text-sm text-muted-foreground">
            {donnees?.vue.equipe ? "Toute l'équipe ou un commercial au choix" : "Vos propres chiffres"} {libellePeriode && `— ${libellePeriode}`}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label className="text-xs">Période</Label>
            <Select value={periode} onValueChange={(v) => setPeriode(v as ClePeriode | "libre")}>
              <SelectTrigger className="h-9 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(PERIODES).map(([k, l]) => (
                  <SelectItem key={k} value={k}>
                    {l}
                  </SelectItem>
                ))}
                <SelectItem value="libre">Dates au choix…</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {periode === "libre" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="du" className="text-xs">Du</Label>
                <Input id="du" type="date" value={du} onChange={(e) => setDu(e.target.value)} className="h-9 w-40" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="au" className="text-xs">Au</Label>
                <Input id="au" type="date" value={au} onChange={(e) => setAu(e.target.value)} className="h-9 w-40" />
              </div>
            </>
          )}
          {donnees?.vue.equipe && (
            <div className="space-y-1">
              <Label className="text-xs">Commercial</Label>
              <Select value={commercial || "tous"} onValueChange={(v) => setCommercial(v === "tous" ? "" : v)}>
                <SelectTrigger className="h-9 w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="tous">Toute l&apos;équipe</SelectItem>
                  {donnees.commerciaux.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nom} {c.prenom}
                      {c.actif ? "" : " (inactif)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button variant="outline" size="sm" className="h-9" onClick={() => void charger()} disabled={chargement} aria-label="Actualiser">
            <RefreshCw className={cn("h-4 w-4", chargement && "animate-spin")} />
          </Button>
          <Button variant="outline" size="sm" className="h-9" onClick={exporter} disabled={!donnees}>
            <Download className="mr-1.5 h-4 w-4" /> Excel
          </Button>
          {donnees?.vue.peutFixerObjectifs && (
            <Button size="sm" className="h-9" onClick={() => setObjectifsOuverts(true)}>
              <Target className="mr-1.5 h-4 w-4" /> Objectifs
            </Button>
          )}
        </div>
      </div>

      {erreur && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{erreur}</p>}
      {!donnees && chargement && <p className="py-16 text-center text-sm text-muted-foreground">Calcul des rapports…</p>}

      {donnees && s && (
        <div className={cn("space-y-6 transition-opacity", chargement && "opacity-60")}>
          {/* Chiffres clés */}
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
            <Tuile titre="Ventes" valeur={sm ? String(s.ventes.nb) : fcfa(s.ventes.montant)} detail={sm ? "proforma(s) validée(s)" : `${s.ventes.nb} proforma(s) validée(s)`} icone={TrendingUp} />
            <Tuile titre="Proformas émises" valeur={String(s.devisEmis.nb)} detail={sm ? undefined : fcfa(s.devisEmis.montant)} icone={BarChart3} />
            <Tuile titre="Transformation" valeur={pct(s.tauxTransformation)} detail="Proformas émises devenues ventes" icone={Target} />
            <Tuile titre="Délai de signature" valeur={jours(s.delaiSignature)} detail={`Prospect → client : ${jours(s.cycleProspectClient)}`} icone={Hourglass} />
            {!sm && (
            <Tuile
              titre="Prévision pondérée"
              valeur={fcfa(s.prevision.montant)}
              detail={`Devis ${court(s.prevision.devis)} + potentiels ${court(s.prevision.potentiels)}`}
              icone={TrendingUp}
            />
            )}
            <Tuile titre="Nouveaux contacts" valeur={String(s.nouveauxClients)} detail="Fiches créées dans la période" icone={UserPlus} />
            <Tuile titre="Activités faites" valeur={String(s.activitesFaites)} icone={Users} />
            <Tuile titre="Devis en attente" valeur={sm ? String(s.devisEnCours.nb) : fcfa(s.devisEnCours.montant)} detail={sm ? "proforma(s) envoyée(s)" : `${s.devisEnCours.nb} proforma(s) envoyée(s)`} icone={Hourglass} />
            <Tuile titre="Clients perdus" valeur={String(s.clientsPerdus)} icone={XCircle} alerte={s.clientsPerdus > 0} />
            <Tuile titre="Activités en retard" valeur={String(s.enRetard)} detail="À rattraper aujourd'hui" icone={AlertTriangle} alerte={s.enRetard > 0} />
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            {/* Entonnoir */}
            <Card className="shadow-sm lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Entonnoir des nouveaux contacts</CardTitle>
                <CardDescription>Jusqu&apos;où sont allées les {s.nouveauxClients} fiche(s) créée(s) dans la période.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {donnees.entonnoir.map((m) => (
                  <div key={m.etape}>
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-medium text-slate-700">{LIBELLES_ETAPE[m.etape]}</span>
                      <span className="tabular-nums text-muted-foreground">
                        <span className="font-semibold text-slate-900">{m.nb}</span>
                        {m.tauxEtape !== null && ` · ${m.tauxEtape} % de l'étape d'avant`}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded bg-slate-100">
                      <div className="h-full rounded" style={{ width: `${(m.nb / maxEntonnoir) * 100}%`, background: COULEUR }} />
                    </div>
                  </div>
                ))}
                {!sm && <p className="pt-1 text-[11px] text-muted-foreground">
                  Prévision : {donnees.probabilites.PROSPECT} % du potentiel d&apos;un prospect, {donnees.probabilites.DISCUSSION} % en discussion, {donnees.probabilites.DEVIS} % des devis en attente.
                </p>}
              </CardContent>
            </Card>

            {/* Évolution */}
            <Card className="shadow-sm lg:col-span-3">
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div>
                  <CardTitle className="text-base">Ventes des 12 derniers mois</CardTitle>
                  <CardDescription>{sm ? "Nombre de proformas validées, par mois de validation." : "Montant des proformas validées, par mois de validation (FCFA)."}</CardDescription>
                </div>
                <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setVueTableau((v) => !v)}>
                  {vueTableau ? <BarChart3 className="mr-1 h-3.5 w-3.5" /> : <Table2 className="mr-1 h-3.5 w-3.5" />}
                  {vueTableau ? "Graphique" : "Tableau"}
                </Button>
              </CardHeader>
              <CardContent>
                {vueTableau ? (
                  <div className="max-h-72 overflow-y-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Mois</TableHead>
                          <TableHead className="text-right">Proformas émises</TableHead>
                          <TableHead className="text-right">Ventes</TableHead>
                          {!sm && <TableHead className="text-right">Montant</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {donnees.evolution.map((m) => (
                          <TableRow key={m.mois}>
                            <TableCell className="text-xs">{libelleMois(m.mois)}</TableCell>
                            <TableCell className="text-right text-xs tabular-nums">{m.devisEmis}</TableCell>
                            <TableCell className="text-right text-xs tabular-nums">{m.ventes.nb}</TableCell>
                            {!sm && <TableCell className="text-right text-xs tabular-nums">{fcfa(m.ventes.montant)}</TableCell>}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="h-64" role="img" aria-label={sm ? "Nombre de ventes par mois sur douze mois" : "Montant des ventes par mois sur douze mois"}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={evolution} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                        <CartesianGrid vertical={false} stroke="#e2e8f0" />
                        <XAxis dataKey="libelle" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                        <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={court} width={44} allowDecimals={false} />
                        <Tooltip
                          cursor={{ fill: "#f1f5f9" }}
                          content={({ active, payload }) => {
                            const p = active && payload?.[0]?.payload;
                            if (!p) return null;
                            return (
                              <div className="rounded-md border bg-white px-3 py-2 text-xs shadow-md">
                                <p className="font-semibold text-slate-900">{p.libelle}</p>
                                {!sm && <p className="text-slate-700">{fcfa(p.montant)}</p>}
                                <p className="text-muted-foreground">
                                  {p.ventes.nb} vente(s) · {p.devisEmis} proforma(s) émise(s)
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="montant" fill={COULEUR} radius={[4, 4, 0, 0]} maxBarSize={28} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Par commercial */}
          <Card className="shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Par commercial</CardTitle>
              <CardDescription>{sm ? "Chiffres de la période ; portefeuille à ce jour. Les barres comparent aux objectifs fixés." : "Chiffres de la période ; portefeuille et prévision à ce jour. Les barres comparent aux objectifs fixés."}</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Commercial</TableHead>
                    <TableHead className="text-right">Ventes</TableHead>
                    <TableHead className="text-right">Proformas</TableHead>
                    <TableHead className="text-right">Transfo.</TableHead>
                    <TableHead className="text-right">Signature</TableHead>
                    <TableHead className="text-right">Nouveaux</TableHead>
                    <TableHead className="text-right">Activités</TableHead>
                    <TableHead>Portefeuille</TableHead>
                    {!sm && <TableHead className="pr-6 text-right">Prévision</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {donnees.parCommercial.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={sm ? 8 : 9} className="h-20 text-center text-sm italic text-muted-foreground">
                        Aucun commercial sur ce périmètre.
                      </TableCell>
                    </TableRow>
                  )}
                  {donnees.parCommercial.map((l) => (
                    <TableRow key={l.gestionnaire.id}>
                      <TableCell className="pl-6">
                        <p className="text-sm font-medium text-slate-800">
                          {l.gestionnaire.nom} {l.gestionnaire.prenom}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {!l.gestionnaire.actif && "Inactif · "}
                          {!l.gestionnaire.compteRelie && "Pas de compte relié (activités non comptées)"}
                        </p>
                      </TableCell>
                      <TableCell className="text-right">
                        {sm ? (
                          <>
                            <p className="text-sm font-semibold tabular-nums">
                              {l.ventes.nb}
                              {l.objectifs?.nbVentes ? <span className="text-[11px] font-normal text-muted-foreground"> / {l.objectifs.nbVentes}</span> : null}
                            </p>
                            <div className="flex justify-end">
                              <Avancement valeur={l.avancement?.nbVentes ?? null} />
                            </div>
                          </>
                        ) : (
                          <>
                        <p className="text-sm font-semibold tabular-nums">{fcfa(l.ventes.montant)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {l.ventes.nb} vente(s)
                          {l.objectifs?.montantVentes ? ` / obj. ${court(l.objectifs.montantVentes)}` : ""}
                        </p>
                        <div className="flex justify-end">
                          <Avancement valeur={l.avancement?.montantVentes ?? null} />
                        </div>
                          </>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums">
                        {l.devisEmis.nb}
                        {l.devisPerdus > 0 && <p className="text-[11px] text-muted-foreground">{l.devisPerdus} perdue(s)</p>}
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{pct(l.tauxTransformation)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{jours(l.delaiSignature)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums">
                        {l.nouveauxClients}
                        {l.objectifs?.nbNouveauxClients ? <span className="text-[11px] text-muted-foreground"> / {l.objectifs.nbNouveauxClients}</span> : null}
                        <div className="flex justify-end">
                          <Avancement valeur={l.avancement?.nbNouveauxClients ?? null} />
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums">
                        {l.activites.total}
                        {l.objectifs?.nbActivites ? <span className="text-[11px] text-muted-foreground"> / {l.objectifs.nbActivites}</span> : null}
                        {l.enRetard > 0 && <p className="text-[11px] font-medium text-red-600">{l.enRetard} en retard</p>}
                        <div className="flex justify-end">
                          <Avancement valeur={l.avancement?.nbActivites ?? null} />
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {ETAPES_FIL.map((e) =>
                            l.portefeuille[e] ? (
                              <span key={e} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700" title={LIBELLES_ETAPE[e]}>
                                {LIBELLES_ETAPE[e]} {l.portefeuille[e]}
                              </span>
                            ) : null
                          )}
                        </div>
                      </TableCell>
                      {!sm && <TableCell className="pr-6 text-right text-sm tabular-nums">{fcfa(l.prevision)}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Activités faites, par type</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {TYPES_ACTIVITE.filter((t) => donnees.activitesParType[t] > 0).length === 0 && (
                  <p className="text-sm italic text-muted-foreground">Aucune activité terminée sur la période.</p>
                )}
                {TYPES_ACTIVITE.filter((t) => donnees.activitesParType[t] > 0).map((t) => (
                  <div key={t} className="flex items-center gap-2 text-xs">
                    <span className="w-28 shrink-0 text-slate-700">{LIBELLES_TYPE_ACTIVITE[t]}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100">
                      <div className="h-full rounded" style={{ width: `${(donnees.activitesParType[t] / Math.max(1, s.activitesFaites)) * 100}%`, background: COULEUR }} />
                    </div>
                    <span className="w-8 text-right font-semibold tabular-nums text-slate-900">{donnees.activitesParType[t]}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Pourquoi on perd</CardTitle>
                <CardDescription>Clients marqués perdus et proformas perdues de la période.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {donnees.motifsPerte.length === 0 ? (
                  <p className="px-6 pb-4 text-sm italic text-muted-foreground">Aucune perte sur la période.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-6">Raison</TableHead>
                        <TableHead className="text-right">Clients</TableHead>
                        <TableHead className="pr-6 text-right">Proformas</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {donnees.motifsPerte.map((m) => (
                        <TableRow key={m.motif}>
                          <TableCell className="pl-6 text-xs">{m.libelle}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{m.nbClients}</TableCell>
                          <TableCell className="pr-6 text-right text-xs tabular-nums">
                            {m.nbProformas}
                            {m.montantProformas > 0 && <span className="block text-[10px] text-muted-foreground">{fcfa(m.montantProformas)}</span>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">D&apos;où viennent les clients</CardTitle>
                <CardDescription>Nouveaux contacts de la période et ventes, par origine.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {donnees.origines.length === 0 ? (
                  <p className="px-6 pb-4 text-sm italic text-muted-foreground">Rien sur la période.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-6">Origine</TableHead>
                        <TableHead className="text-right">Contacts</TableHead>
                        <TableHead className="text-right">Devenus clients</TableHead>
                        <TableHead className="pr-6 text-right">Ventes</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {donnees.origines.map((o) => (
                        <TableRow key={o.origine ?? "aucune"}>
                          <TableCell className="pl-6 text-xs">{o.libelle}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{o.nbClients}</TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{o.devenusClients}</TableCell>
                          <TableCell className="pr-6 text-right text-xs tabular-nums">{sm ? o.ventes.nb : court(o.ventes.montant)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>

          <p className="text-center text-xs text-muted-foreground">
            Voir aussi : <Link href="/client/pipeline" className="underline">le pipeline</Link> · <Link href="/client/agenda" className="underline">l&apos;agenda</Link> ·{" "}
            <Link href="/client/journee" className="underline">ma journée</Link>
          </p>
        </div>
      )}

      {donnees?.vue.peutFixerObjectifs && (
        <ObjectifsDialog
          ouvert={objectifsOuverts}
          onClose={() => setObjectifsOuverts(false)}
          commerciaux={donnees.commerciaux.filter((c) => c.actif)}
          onEnregistre={() => void charger()}
        />
      )}
    </div>
  );
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
type ObjectifLu = { gestionnaireId: string; mois: number; montantVentes: number | null; nbVentes: number | null; nbNouveauxClients: number | null; nbActivites: number | null };
type Valeurs = { montantVentes: string; nbVentes: string; nbNouveauxClients: string; nbActivites: string };
const VIDE: Valeurs = { montantVentes: "", nbVentes: "", nbNouveauxClients: "", nbActivites: "" };

/** Fixer les objectifs mensuels d'un commercial (un ou plusieurs mois d'un coup). */
function ObjectifsDialog({ ouvert, onClose, commerciaux, onEnregistre }: { ouvert: boolean; onClose: () => void; commerciaux: Commercial[]; onEnregistre: () => void }) {
  const [annee, setAnnee] = useState(new Date().getFullYear());
  const [gid, setGid] = useState("");
  const [mois, setMois] = useState<number[]>([new Date().getMonth() + 1]);
  const [valeurs, setValeurs] = useState<Valeurs>(VIDE);
  const [existants, setExistants] = useState<ObjectifLu[]>([]);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    if (!ouvert) return;
    fetch(`/api/crm/objectifs?annee=${annee}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((l) => setExistants(Array.isArray(l) ? l : []))
      .catch(() => setExistants([]));
  }, [ouvert, annee]);

  // Un seul mois choisi : on reprend ses objectifs actuels.
  useEffect(() => {
    if (mois.length !== 1 || !gid) return;
    const o = existants.find((x) => x.gestionnaireId === gid && x.mois === mois[0]);
    const v = (n: number | null) => (n === null || n === undefined ? "" : String(n));
    setValeurs(o ? { montantVentes: v(o.montantVentes), nbVentes: v(o.nbVentes), nbNouveauxClients: v(o.nbNouveauxClients), nbActivites: v(o.nbActivites) } : VIDE);
  }, [gid, mois, existants]);

  const enregistrer = async () => {
    const n = (s: string) => (s.trim() === "" ? null : Number(s.replace(/\s/g, "")));
    const corps = {
      gestionnaireId: gid,
      annee,
      mois,
      montantVentes: n(valeurs.montantVentes),
      nbVentes: n(valeurs.nbVentes),
      nbNouveauxClients: n(valeurs.nbNouveauxClients),
      nbActivites: n(valeurs.nbActivites),
    };
    if (Object.values(corps).some((v) => typeof v === "number" && Number.isNaN(v))) return toast.error("Saisissez des nombres.");
    setEnvoi(true);
    try {
      const res = await fetch("/api/crm/objectifs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof d.error === "string" ? d.error : "Enregistrement impossible.");
      toast.success("Objectifs enregistrés.");
      onEnregistre();
      setExistants((l) => [...l.filter((x) => !(x.gestionnaireId === gid && mois.includes(x.mois)))]);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setEnvoi(false);
    }
  };

  const aObjectif = (m: number) => existants.some((x) => x.gestionnaireId === gid && x.mois === m);
  const champ = (cle: keyof Valeurs, libelle: string, aide: string) => (
    <div className="space-y-1">
      <Label htmlFor={`obj-${cle}`}>{libelle}</Label>
      <Input id={`obj-${cle}`} inputMode="numeric" value={valeurs[cle]} onChange={(e) => setValeurs((v) => ({ ...v, [cle]: e.target.value }))} placeholder="Aucun" />
      <p className="text-[11px] text-muted-foreground">{aide}</p>
    </div>
  );

  return (
    <Dialog open={ouvert} onOpenChange={(o) => !o && !envoi && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Objectifs des commerciaux</DialogTitle>
          <DialogDescription>Par mois. Laissez une case vide pour ne pas suivre ce critère ; tout vide retire les objectifs des mois choisis.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2 space-y-1">
              <Label>Commercial</Label>
              <Select value={gid} onValueChange={setGid}>
                <SelectTrigger>
                  <SelectValue placeholder="Choisir…" />
                </SelectTrigger>
                <SelectContent>
                  {commerciaux.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nom} {c.prenom}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="obj-annee">Année</Label>
              <Input id="obj-annee" type="number" value={annee} onChange={(e) => setAnnee(Number(e.target.value) || annee)} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label>Mois</Label>
              <button type="button" className="text-xs text-primary underline" onClick={() => setMois(mois.length === 12 ? [new Date().getMonth() + 1] : MOIS.map((_, i) => i + 1))}>
                {mois.length === 12 ? "Un seul mois" : "Toute l'année"}
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {MOIS.map((l, i) => {
                const m = i + 1;
                const choisi = mois.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={choisi}
                    onClick={() => setMois((x) => (choisi ? (x.length > 1 ? x.filter((y) => y !== m) : x) : [...x, m].sort((a, b) => a - b)))}
                    className={cn(
                      "relative rounded border px-1 py-1 text-xs",
                      choisi ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                    )}
                  >
                    {l}
                    {gid && aObjectif(m) && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-500" aria-label="objectif déjà fixé" />}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {champ("montantVentes", "Ventes (FCFA)", "Montant des proformas validées")}
            {champ("nbVentes", "Nombre de ventes", "Proformas validées")}
            {champ("nbNouveauxClients", "Nouveaux contacts", "Fiches créées")}
            {champ("nbActivites", "Activités", "Appels, rendez-vous… faits")}
          </div>
        </DialogBody>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={envoi}>
            Annuler
          </Button>
          <Button onClick={enregistrer} loading={envoi} disabled={!gid || envoi}>
            Enregistrer {mois.length > 1 ? `(${mois.length} mois)` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
