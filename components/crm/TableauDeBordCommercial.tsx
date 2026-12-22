"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  FileClock,
  Hourglass,
  ListTodo,
  RefreshCw,
  RotateCcw,
  Table2,
  Trophy,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { LIBELLES_ETAPE, type EtapeClient } from "@/lib/crmEtapes";
import { LIBELLES_TYPE_ACTIVITE, type TypeActivite } from "@/lib/crmActivites";
import { libelleMois } from "@/lib/crmRapports";
import type { TableauDeBordCrm } from "@/lib/crmTableauDeBordServeur";

/** Les dates arrivent en texte (JSON). */
type EnTexte<T> = T extends Date ? string : T extends (infer U)[] ? EnTexte<U>[] : T extends object ? { [K in keyof T]: EnTexte<T[K]> } : T;
type Reponse = EnTexte<TableauDeBordCrm> & {
  /** Rôle sans « Voir les montants des statistiques » : nombres seulement. */
  montantsMasques?: boolean;
  vue: { equipe: boolean; choix: string; moi: string | null; peutAgir: boolean };
  commerciaux: { id: string; nom: string; prenom: string }[];
};

const COULEUR = "#2563eb"; // une seule teinte pour la série
const fcfa = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`;
const court = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Md` : n >= 1e6 ? `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n);
const montant = (n: number, devise: string) => n.toLocaleString("fr-FR", { style: "currency", currency: devise, maximumFractionDigits: 0 });
const dateCourte = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Porto-Novo" });
const heure = (s: string) => new Date(s).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Porto-Novo" });

function Avancement({ valeur }: { valeur: number | null }) {
  if (valeur === null) return null;
  const ton = valeur >= 100 ? "bg-emerald-500" : valeur >= 60 ? "bg-blue-500" : "bg-amber-500";
  return (
    <div className="mt-1.5 flex items-center gap-1.5" title={`${valeur} % de l'objectif`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={cn("h-full rounded-full", ton)} style={{ width: `${Math.min(100, valeur)}%` }} />
      </div>
      <span className="text-[10px] tabular-nums text-muted-foreground">{valeur} % de l&apos;objectif</span>
    </div>
  );
}

function Tuile({
  titre,
  valeur,
  detail,
  icone: Icone,
  alerte,
  avancement,
  lien,
}: {
  titre: string;
  valeur: string;
  detail?: string;
  icone: typeof TrendingUp;
  alerte?: boolean;
  avancement?: number | null;
  lien?: string;
}) {
  const contenu = (
    <Card className={cn("h-full gap-0 py-0 shadow-none", lien && "transition-colors hover:border-primary/40")}>
      <CardContent className="p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          <Icone className={cn("h-3.5 w-3.5", alerte && "text-red-600")} /> {titre}
        </p>
        <p className={cn("mt-1 text-xl font-semibold tabular-nums", alerte ? "text-red-700" : "text-slate-900")}>{valeur}</p>
        {detail && <p className="text-[11px] text-muted-foreground">{detail}</p>}
        {avancement !== undefined && <Avancement valeur={avancement} />}
      </CardContent>
    </Card>
  );
  return lien ? <Link href={lien}>{contenu}</Link> : contenu;
}

/**
 * Tableau de bord commercial : l'accueil d'un commercial (et l'onglet « Commercial » du tableau de bord
 * général). Chiffres du mois face aux objectifs, à faire aujourd'hui, devis à relancer, pipeline,
 * clients à réactiver, dernières ventes, classement de l'équipe et ventes sur douze mois.
 */
export function TableauDeBordCommercial({ titre = true }: { titre?: boolean }) {
  const [donnees, setDonnees] = useState<Reponse | null>(null);
  const [chargement, setChargement] = useState(true);
  const [commercial, setCommercial] = useState<string>("");
  const [vueTableau, setVueTableau] = useState(false);

  const charger = useCallback(async (choix: string) => {
    setChargement(true);
    try {
      const res = await fetch(`/api/crm/tableau-de-bord${choix ? `?commercial=${encodeURIComponent(choix)}` : ""}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erreur de chargement.");
      setDonnees(data);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur de chargement.");
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    charger(commercial);
  }, [charger, commercial]);

  const d = donnees;
  const sm = !!d?.montantsMasques;
  const evolution = useMemo(
    () => (donnees?.evolution ?? []).map((m) => ({ ...m, libelle: libelleMois(m.mois), montant: donnees?.montantsMasques ? m.ventes.nb : m.ventes.montant })),
    [donnees]
  );
  const vueEquipe = d?.vue.equipe && d.vue.choix === "tous";
  const nomMois = d ? new Date(d.periode.debut).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "Africa/Porto-Novo" }) : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        {titre ? (
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Tableau de bord commercial</h1>
            <p className="text-sm text-muted-foreground">
              {vueEquipe ? "Toute l'équipe" : d?.vue.choix && d.vue.choix !== "moi" ? "Un commercial" : "Vos chiffres"} — {nomMois}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {vueEquipe ? "Toute l'équipe" : "Chiffres du commercial"} — {nomMois}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {d?.vue.equipe && (
            <Select value={commercial || "tous"} onValueChange={(v) => setCommercial(v)}>
              <SelectTrigger className="h-9 w-56" aria-label="Commercial affiché">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tous">Toute l&apos;équipe</SelectItem>
                {d.vue.moi && <SelectItem value="moi">Mes chiffres</SelectItem>}
                {d.commerciaux
                  .filter((c) => c.id !== d.vue.moi)
                  .map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nom} {c.prenom}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href="/client/journee">Ma journée</Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/client/rapports">Rapports</Link>
          </Button>
          <Button variant="ghost" size="icon" aria-label="Actualiser" onClick={() => charger(commercial)} disabled={chargement}>
            <RefreshCw className={cn("h-4 w-4", chargement && "animate-spin")} />
          </Button>
        </div>
      </div>

      {!d ? (
        <p className="py-16 text-center text-sm text-muted-foreground">{chargement ? "Chargement…" : "Aucune donnée."}</p>
      ) : (
        <>
          {/* Chiffres du mois */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tuile
              titre="Ventes du mois"
              icone={TrendingUp}
              valeur={sm ? String(d.mois.ventes.nb) : fcfa(d.mois.ventes.montant)}
              detail={
                sm
                  ? d.mois.objectifs.nbVentes ? `objectif ${d.mois.objectifs.nbVentes} vente(s)` : "proformas validées"
                  : `${d.mois.ventes.nb} vente(s)${d.mois.objectifs.montantVentes ? ` · objectif ${court(d.mois.objectifs.montantVentes)}` : ""}`
              }
              avancement={sm ? d.mois.avancement.nbVentes : d.mois.avancement.montantVentes}
            />
            <Tuile
              titre="Devis en cours"
              icone={Hourglass}
              valeur={sm ? String(d.devisEnCours.nb) : fcfa(d.devisEnCours.montant)}
              detail={sm ? "proforma(s) envoyée(s)" : `${d.devisEnCours.nb} proforma(s) envoyée(s)`}
            />
            {sm ? (
              <Tuile titre="Devis à relancer" icone={FileClock} valeur={String(d.devisARelancer.nb)} detail={`sans réponse depuis ${d.devisARelancer.delaiJours} j ou plus`} alerte={d.devisARelancer.nb > 0} />
            ) : (
            <Tuile
              titre="Prévision pondérée"
              icone={Wallet}
              valeur={fcfa(d.prevision.montant)}
              detail={`Devis ${court(d.prevision.devis)} · potentiels ${court(d.prevision.potentiels)}`}
            />
            )}
            <Tuile
              titre="Nouveaux contacts"
              icone={UserPlus}
              valeur={String(d.mois.nouveauxClients)}
              detail={d.mois.objectifs.nbNouveauxClients ? `objectif ${d.mois.objectifs.nbNouveauxClients}` : "créés ce mois-ci"}
              avancement={d.mois.avancement.nbNouveauxClients}
            />
            <Tuile
              titre="Activités faites"
              icone={ListTodo}
              valeur={String(d.mois.activitesFaites)}
              detail={d.mois.objectifs.nbActivites ? `objectif ${d.mois.objectifs.nbActivites}` : "appels, visites, relances…"}
              avancement={d.mois.avancement.nbActivites}
            />
            <Tuile
              titre="En retard"
              icone={AlertTriangle}
              valeur={String(d.aujourdhui.enRetard)}
              detail={`${d.aujourdhui.aujourdhui} prévue(s) aujourd'hui`}
              alerte={d.aujourdhui.enRetard > 0}
              lien="/client/journee"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* À faire aujourd'hui */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarClock className="h-4 w-4 text-primary" /> À faire aujourd&apos;hui
                </CardTitle>
                <CardDescription>
                  {d.aujourdhui.aujourdhui} prévue(s) aujourd&apos;hui, {d.aujourdhui.enRetard} en retard.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {d.aujourdhui.activites.length === 0 ? (
                  <p className="text-sm italic text-muted-foreground">Rien de prévu : bonne journée pour prospecter.</p>
                ) : (
                  d.aujourdhui.activites.map((a) => {
                    const enRetard = new Date(a.dateDebut).getTime() < Date.now() && new Date(a.dateDebut).toDateString() !== new Date().toDateString();
                    return (
                      <div key={a.id} className="flex items-start justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm">
                        <div className="min-w-0">
                          <Link href={`/client/${a.client.id}`} className="font-medium hover:text-primary hover:underline">
                            {a.client.nom}
                          </Link>
                          <p className="truncate text-xs text-muted-foreground">
                            {LIBELLES_TYPE_ACTIVITE[a.type as TypeActivite]} — {a.objet}
                            {vueEquipe && a.assigne ? ` · ${a.assigne.nom}` : ""}
                          </p>
                        </div>
                        <span className={cn("shrink-0 text-xs tabular-nums", enRetard ? "font-semibold text-red-600" : "text-muted-foreground")}>
                          {enRetard ? dateCourte(a.dateDebut) : heure(a.dateDebut)}
                        </span>
                      </div>
                    );
                  })
                )}
                <Link href="/client/journee" className="block pt-1 text-xs text-primary hover:underline">
                  Tout voir dans « Ma journée »
                </Link>
              </CardContent>
            </Card>

            {/* Devis à relancer */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileClock className="h-4 w-4 text-amber-600" /> Devis à relancer
                </CardTitle>
                <CardDescription>
                  {d.devisARelancer.nb} devis envoyé(s) depuis {d.devisARelancer.delaiJours} jours ou plus, sans réponse.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {d.devisARelancer.liste.length === 0 ? (
                  <p className="text-sm italic text-muted-foreground">Aucun devis en attente.</p>
                ) : (
                  d.devisARelancer.liste.map((v) => (
                    <div key={v.id} className="flex items-start justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm">
                      <div className="min-w-0">
                        <Link href={`/client/${v.client.id}`} className="font-medium hover:text-primary hover:underline">
                          {v.client.nom}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          <Link href={`/facture/${v.id}`} className="font-mono hover:text-primary">
                            {v.numero}
                          </Link>
                          {!sm && <> · {montant(v.totalTTC, v.devise)}</>}
                        </p>
                      </div>
                      <span className="shrink-0 text-right text-xs">
                        <span className="block font-semibold tabular-nums text-amber-700">{v.joursSansReponse} j</span>
                        {v.actionPrevue && <span className="text-[10px] text-muted-foreground">relance prévue</span>}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Pipeline */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <BarChart3 className="h-4 w-4 text-primary" /> Pipeline
                </CardTitle>
                <CardDescription>
                  {sm ? (
                    "Nombre de clients par étape."
                  ) : (
                    <>
                      Clients par étape ; montants estimés, et pondérés par les chances de signer ({d.probabilites.PROSPECT} %, {d.probabilites.DISCUSSION} %,{" "}
                      {d.probabilites.DEVIS} %).
                    </>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 pb-2">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="h-8 text-xs">Étape</TableHead>
                      <TableHead className="h-8 text-right text-xs">Clients</TableHead>
                      {!sm && <TableHead className="h-8 text-right text-xs">Montant</TableHead>}
                      {!sm && <TableHead className="h-8 text-right text-xs">Pondéré</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.pipeline.map((p) => (
                      <TableRow key={p.etape}>
                        <TableCell className="py-1.5 text-xs">
                          <Link href={`/client/pipeline`} className="hover:text-primary hover:underline">
                            {LIBELLES_ETAPE[p.etape as EtapeClient]}
                          </Link>
                        </TableCell>
                        <TableCell className="py-1.5 text-right text-xs tabular-nums">{p.nbClients}</TableCell>
                        {!sm && <TableCell className="py-1.5 text-right text-xs tabular-nums">{p.montant === null ? "—" : court(p.montant)}</TableCell>}
                        {!sm && <TableCell className="py-1.5 text-right text-xs tabular-nums">{p.pondere === null ? "—" : court(p.pondere)}</TableCell>}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Clients à réactiver */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <RotateCcw className="h-4 w-4 text-amber-600" /> À réactiver
                </CardTitle>
                <CardDescription>{d.aReactiver.nb} client(s) sans commande depuis un an, sans rien de prévu.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {d.aReactiver.liste.length === 0 ? (
                  <p className="text-sm italic text-muted-foreground">Aucun client endormi.</p>
                ) : (
                  d.aReactiver.liste.map((c) => (
                    <div key={c.id} className="flex items-start justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm">
                      <div className="min-w-0">
                        <Link href={`/client/${c.id}`} className="font-medium hover:text-primary hover:underline">
                          {c.nom}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {LIBELLES_ETAPE[c.statut as EtapeClient]}
                          {c.telephone ? ` · ${c.telephone}` : ""}
                          {vueEquipe && c.responsable ? ` · ${c.responsable.nom}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-right text-[11px] text-muted-foreground">
                        {c.derniereVente ? (
                          <>
                            dernière vente
                            <br />
                            {dateCourte(c.derniereVente)}
                          </>
                        ) : (
                          "aucune vente"
                        )}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Dernières ventes */}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <TrendingUp className="h-4 w-4 text-emerald-600" /> Dernières ventes
                </CardTitle>
                <CardDescription>Proformas validées les plus récentes.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {d.dernieresVentes.length === 0 ? (
                  <p className="text-sm italic text-muted-foreground">Pas encore de vente.</p>
                ) : (
                  d.dernieresVentes.map((v) => (
                    <div key={v.id} className="flex items-start justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm">
                      <div className="min-w-0">
                        <Link href={`/client/${v.client.id}`} className="font-medium hover:text-primary hover:underline">
                          {v.client.nom}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          <Link href={`/facture/${v.id}`} className="font-mono hover:text-primary">
                            {v.numero}
                          </Link>{" "}
                          · {dateCourte(v.le)}
                        </p>
                      </div>
                      {!sm && <span className="shrink-0 text-xs font-semibold tabular-nums">{montant(v.totalTTC, v.devise)}</span>}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Classement de l'équipe, ou rappel des objectifs */}
            {vueEquipe ? (
              <Card className="shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Trophy className="h-4 w-4 text-amber-500" /> L&apos;équipe ce mois-ci
                  </CardTitle>
                  <CardDescription>{sm ? "Nombre de ventes du mois par commercial." : "Ventes du mois par commercial."}</CardDescription>
                </CardHeader>
                <CardContent className="p-0 pb-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="h-8 text-xs">Commercial</TableHead>
                        <TableHead className="h-8 text-right text-xs">Ventes</TableHead>
                        <TableHead className="h-8 text-right text-xs">Activités</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {d.classement.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={3} className="text-center text-xs italic text-muted-foreground">
                            Aucun commercial actif.
                          </TableCell>
                        </TableRow>
                      ) : (
                        d.classement.map((l, i) => (
                          <TableRow key={l.gestionnaire.id}>
                            <TableCell className="py-1.5 text-xs">
                              <span className="mr-1.5 tabular-nums text-muted-foreground">{i + 1}.</span>
                              {l.gestionnaire.nom} {l.gestionnaire.prenom}
                              <Avancement valeur={l.avancement} />
                            </TableCell>
                            <TableCell className="py-1.5 text-right text-xs tabular-nums">
                              {sm ? (
                                l.ventes.nb
                              ) : (
                                <>
                                  {court(l.ventes.montant)}
                                  <span className="block text-[10px] text-muted-foreground">{l.ventes.nb} vente(s)</span>
                                </>
                              )}
                            </TableCell>
                            <TableCell className="py-1.5 text-right text-xs tabular-nums">{l.activites}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : (
              <Card className="shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Trophy className="h-4 w-4 text-amber-500" /> Objectifs du mois
                  </CardTitle>
                  <CardDescription>Fixés par la direction commerciale.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {[
                    ...(sm ? [] : [["Montant des ventes", fcfa(d.mois.ventes.montant), d.mois.objectifs.montantVentes === null ? null : fcfa(d.mois.objectifs.montantVentes), d.mois.avancement.montantVentes]]),
                    ["Nombre de ventes", String(d.mois.ventes.nb), d.mois.objectifs.nbVentes === null ? null : String(d.mois.objectifs.nbVentes), d.mois.avancement.nbVentes],
                    ["Nouveaux contacts", String(d.mois.nouveauxClients), d.mois.objectifs.nbNouveauxClients === null ? null : String(d.mois.objectifs.nbNouveauxClients), d.mois.avancement.nbNouveauxClients],
                    ["Activités faites", String(d.mois.activitesFaites), d.mois.objectifs.nbActivites === null ? null : String(d.mois.objectifs.nbActivites), d.mois.avancement.nbActivites],
                  ].map(([libelle, realise, objectif, av]) => (
                    <div key={libelle as string}>
                      <div className="flex justify-between gap-2 text-xs">
                        <span>{libelle}</span>
                        <span className="tabular-nums">
                          {realise}
                          {objectif ? <span className="text-muted-foreground"> / {objectif}</span> : <span className="text-muted-foreground"> (pas d&apos;objectif)</span>}
                        </span>
                      </div>
                      <Avancement valeur={av as number | null} />
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Ventes sur douze mois */}
          <Card className="shadow-sm">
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
                      {d.evolution.map((m) => (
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
                <div className="h-60" role="img" aria-label={sm ? "Nombre de ventes par mois sur douze mois" : "Montant des ventes par mois sur douze mois"}>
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
        </>
      )}
    </div>
  );
}
