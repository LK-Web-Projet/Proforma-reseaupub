"use client";

import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock, MapPin, Plus, RefreshCw, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDroits } from "@/components/DroitsProvider";
import { cn } from "@/lib/utils";
import {
  ActiviteDialog,
  COULEURS_ACTIVITE,
  ICONES_ACTIVITE,
  LiensContact,
  PreuveEchange,
  proposerDiscussion,
  useEquipe,
  type Activite,
  type ContactChoix,
  type EnregistrementActivite,
  type ModeActivite,
} from "@/components/crm/Activites";
import { ChoixClient, type ClientTrouve } from "@/components/crm/ChoixClient";
import { ProspectRapideDialog } from "@/components/crm/ProspectRapide";
import { useApresEchangeNote } from "@/lib/crmEchangeEnCours";
import { LIBELLES_RESULTAT, LIBELLES_STATUT_ACTIVITE, LIBELLES_TYPE_ACTIVITE, TYPES_ACTIVITE, type TypeActivite } from "@/lib/crmActivites";

type Vue = "jour" | "semaine" | "mois";
type Fenetre = { clientId: string; clientNom: string; mode: ModeActivite; contacts?: ContactChoix[] };

const HEURE_DEBUT = 7;
const HEURE_FIN = 20;
const HAUTEUR_HEURE = 48; // px (vue semaine)
const HAUTEUR_HEURE_JOUR = 64; // px (vue jour, plus confortable au doigt)
const JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
/** En dessous de cette largeur (tablette en hauteur, téléphone), l'agenda s'ouvre sur la journée. */
const LARGEUR_VUE_JOUR = 1024;

const lundi = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
const plusJours = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const memeJour = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const heure = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Fenêtre affichée : la journée, la semaine (lundi → dimanche) ou le mois complet en semaines entières. */
function bornes(vue: Vue, ref: Date) {
  if (vue === "jour") {
    const debut = new Date(ref);
    debut.setHours(0, 0, 0, 0);
    return { debut, fin: plusJours(debut, 1), jours: [debut] };
  }
  if (vue === "semaine") {
    const debut = lundi(ref);
    return { debut, fin: plusJours(debut, 7), jours: Array.from({ length: 7 }, (_, i) => plusJours(debut, i)) };
  }
  const premier = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const debut = lundi(premier);
  const dernier = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
  const fin = plusJours(lundi(dernier), 7);
  const n = Math.round((fin.getTime() - debut.getTime()) / 86_400_000);
  return { debut, fin, jours: Array.from({ length: n }, (_, i) => plusJours(debut, i)) };
}

function styleStatut(a: Activite) {
  if (a.statut === "FAITE") return "opacity-60";
  if (a.statut === "ANNULEE") return "opacity-40 line-through";
  if (a.moment === "EN_RETARD") return "ring-1 ring-red-400";
  return "";
}

/**
 * Agenda des activités commerciales : journée, semaine (grille horaire) ou mois. Glisser une activité
 * prévue vers un autre créneau la décale (à la souris) ; toucher un créneau vide en prévoit une nouvelle
 * (choix du client, ou nouveau prospect) ; toucher une activité l'ouvre (fait, décaler, fiche).
 * Sur tablette en hauteur, l'agenda s'ouvre sur la journée, plus lisible.
 */
export default function AgendaPage() {
  const { peut } = useDroits();
  const equipe = useEquipe();
  const [vue, setVue] = useState<Vue>("semaine");
  const [ref, setRef] = useState(() => new Date());
  const [pour, setPour] = useState("moi");
  const [types, setTypes] = useState<TypeActivite[]>([]);
  const [activites, setActivites] = useState<Activite[]>([]);
  const [chargement, setChargement] = useState(true);
  const [ouverte, setOuverte] = useState<Activite | null>(null);
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);
  const [nouveau, setNouveau] = useState<Date | null>(null);
  const [survol, setSurvol] = useState<string | null>(null);

  // Écran étroit (tablette en hauteur) : la journée d'abord.
  useEffect(() => {
    if (window.innerWidth < LARGEUR_VUE_JOUR) setVue("jour");
  }, []);
  const hh = vue === "jour" ? HAUTEUR_HEURE_JOUR : HAUTEUR_HEURE;

  const { debut, fin, jours } = useMemo(() => bornes(vue, ref), [vue, ref]);
  const peutAgir = peut("client.activites");
  const voitTout = peut("client.voirTout");

  const charger = useCallback(async () => {
    setChargement(true);
    try {
      const q = new URLSearchParams({ debut: debut.toISOString(), fin: fin.toISOString(), pour });
      const res = await fetch(`/api/crm/agenda?${q}`);
      const d = await res.json().catch(() => []);
      if (!res.ok) throw new Error(typeof d.error === "string" ? d.error : "Lecture impossible.");
      setActivites(d);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setChargement(false);
    }
  }, [debut, fin, pour]);

  useEffect(() => {
    void charger();
  }, [charger]);
  useApresEchangeNote(charger);

  const visibles = useMemo(() => activites.filter((a) => types.length === 0 || types.includes(a.type)), [activites, types]);
  const duJour = (j: Date) => visibles.filter((a) => memeJour(new Date(a.dateDebut), j));

  const naviguer = (sens: -1 | 0 | 1) => {
    if (sens === 0) return setRef(new Date());
    setRef((r) => (vue === "jour" ? plusJours(r, sens) : vue === "semaine" ? plusJours(r, 7 * sens) : new Date(r.getFullYear(), r.getMonth() + sens, 1)));
  };
  const titre =
    vue === "jour"
      ? ref.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : vue === "semaine"
      ? `${jours[0].toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${jours[6].toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}`
      : ref.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

  // ─── Glisser-déposer : décaler une activité prévue ────────────────────────────────────────
  const deplacer = async (id: string, cible: Date) => {
    const a = activites.find((x) => x.id === id);
    if (!a || a.statut !== "PLANIFIEE") return;
    const ancienne = new Date(a.dateDebut);
    if (ancienne.getTime() === cible.getTime()) return;
    setActivites((l) => l.map((x) => (x.id === id ? { ...x, dateDebut: cible.toISOString() } : x)));
    const res = await fetch(`/api/activites/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dateDebut: cible.toISOString() }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(typeof d.error === "string" ? d.error : "Impossible de décaler cette activité.");
    } else {
      toast.success(`« ${a.objet} » décalée au ${cible.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${heure(cible)}.`);
    }
    void charger();
  };
  const surDepot = (e: DragEvent, cible: Date, cle: string) => {
    e.preventDefault();
    setSurvol(null);
    const id = e.dataTransfer.getData("text/activite");
    if (id && cle) void deplacer(id, cible);
  };
  const permetDepot = (cle: string) => ({
    onDragOver: (e: DragEvent) => {
      if (e.dataTransfer.types.includes("text/activite")) {
        e.preventDefault();
        setSurvol(cle);
      }
    },
    onDragLeave: () => setSurvol((s) => (s === cle ? null : s)),
  });
  const glissable = (a: Activite) =>
    a.statut === "PLANIFIEE" && peutAgir
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.setData("text/activite", a.id);
            e.dataTransfer.effectAllowed = "move";
          },
        }
      : {};

  const apres = (r: EnregistrementActivite) => {
    const f = fenetre;
    setFenetre(null);
    setOuverte(null);
    void charger();
    if (r.proposerDiscussion && f && peut("client.changerEtape")) proposerDiscussion(f.clientId, () => void charger());
  };

  const Pastille = ({ a, compacte, large }: { a: Activite; compacte?: boolean; large?: boolean }) => {
    const Icone = ICONES_ACTIVITE[a.type];
    return (
      <button
        type="button"
        {...glissable(a)}
        onClick={(e) => {
          e.stopPropagation();
          setOuverte(a);
        }}
        title={`${heure(new Date(a.dateDebut))} · ${a.objet} — ${a.client.nom}${a.assigne ? ` (${a.assigne.nom})` : ""}`}
        className={cn(
          "flex h-full w-full items-start gap-1 overflow-hidden rounded text-left leading-tight",
          large ? "gap-2 px-2.5 py-1.5 text-sm" : "px-1.5 py-0.5 text-[11px]",
          COULEURS_ACTIVITE[a.type],
          a.statut === "PLANIFIEE" && peutAgir && "cursor-grab active:cursor-grabbing",
          styleStatut(a)
        )}
      >
        {a.statut === "FAITE" ? <Check className={cn("mt-px shrink-0", large ? "h-4 w-4" : "h-3 w-3")} /> : <Icone className={cn("mt-px shrink-0", large ? "h-4 w-4" : "h-3 w-3")} />}
        <span className="min-w-0">
          <span className="font-semibold tabular-nums">{heure(new Date(a.dateDebut))}</span> <span className="font-medium">{a.client.nom}</span>
          {!compacte && (
            <span className="block truncate opacity-80">
              {a.objet}
              {large && a.contact ? ` · ${a.contact.nom}` : ""}
              {large && a.lieu ? ` · ${a.lieu}` : ""}
              {large && a.assigne && pour !== "moi" ? ` · ${a.assigne.nom}` : ""}
            </span>
          )}
        </span>
      </button>
    );
  };

  const heures = Array.from({ length: HEURE_FIN - HEURE_DEBUT }, (_, i) => HEURE_DEBUT + i);
  const aujourdhui = new Date();

  return (
    <div className="container mx-auto space-y-4 py-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <CalendarDays className="h-6 w-6 text-primary" /> Agenda
          </h1>
          <p className="text-sm text-muted-foreground">Touchez une activité pour l&apos;ouvrir ou la décaler ; touchez un créneau libre pour en prévoir une.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {voitTout && (
            <div className="space-y-1">
              <Label className="text-xs">Agenda de</Label>
              <Select value={pour} onValueChange={setPour}>
                <SelectTrigger className="h-10 w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="moi">Moi</SelectItem>
                  <SelectItem value="tous">Toute l&apos;équipe</SelectItem>
                  {equipe
                    .filter((m) => !m.moi)
                    .map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.nom}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="inline-flex rounded-md border p-0.5 text-sm" role="radiogroup" aria-label="Vue">
            {(["jour", "semaine", "mois"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={vue === v}
                onClick={() => setVue(v)}
                className={cn("min-h-9 rounded px-3.5 py-1.5 font-medium capitalize", vue === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="h-10 w-10" onClick={() => naviguer(-1)} aria-label="Précédent">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" className="h-10" onClick={() => naviguer(0)}>
              Aujourd&apos;hui
            </Button>
            <Button variant="outline" size="sm" className="h-10 w-10" onClick={() => naviguer(1)} aria-label="Suivant">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <Button variant="outline" size="sm" className="h-10 w-10" onClick={() => void charger()} aria-label="Actualiser">
            <RefreshCw className={cn("h-4 w-4", chargement && "animate-spin")} />
          </Button>
          {peutAgir && (
            <Button size="sm" className="h-10 px-4" onClick={() => setNouveau(new Date())}>
              <Plus className="mr-1 h-4 w-4" /> Prévoir
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="text-lg font-semibold capitalize text-slate-900">{titre}</p>
        <span className="text-xs text-muted-foreground">
          {visibles.filter((a) => a.statut === "PLANIFIEE").length} prévue(s) · {visibles.filter((a) => a.statut === "FAITE").length} faite(s)
        </span>
        <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Filtrer par type">
          {TYPES_ACTIVITE.map((t) => {
            const actif = types.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={actif}
                onClick={() => setTypes((l) => (actif ? l.filter((x) => x !== t) : [...l, t]))}
                className={cn("min-h-8 rounded-full border px-3 py-1 text-xs", actif ? cn(COULEURS_ACTIVITE[t], "border-transparent font-semibold") : "text-muted-foreground hover:bg-muted")}
              >
                {LIBELLES_TYPE_ACTIVITE[t]}
              </button>
            );
          })}
        </div>
      </div>

      {vue !== "mois" ? (
        <Card className="overflow-hidden py-0 shadow-sm">
          <CardContent className="overflow-x-auto p-0">
            <div
              className={cn("grid", vue === "semaine" && "min-w-[760px]")}
              style={{ gridTemplateColumns: vue === "jour" ? "56px minmax(0, 1fr)" : "48px repeat(7, minmax(0, 1fr))" }}
            >
              <div className="border-b bg-slate-50" />
              {jours.map((j, i) => (
                <div key={i} className={cn("border-b border-l bg-slate-50 px-2 py-1.5 text-center", memeJour(j, aujourdhui) && "bg-primary/5")}>
                  <p className="text-[11px] uppercase text-muted-foreground">{vue === "jour" ? j.toLocaleDateString("fr-FR", { weekday: "long" }) : JOURS[i]}</p>
                  <p className={cn("text-sm font-semibold", memeJour(j, aujourdhui) && "text-primary")}>{j.getDate()}</p>
                </div>
              ))}
              {/* Hors des heures affichées (avant 7 h, après 20 h) */}
              <div className="border-b px-1 py-1 text-right text-[10px] text-muted-foreground">autres</div>
              {jours.map((j, i) => {
                const hors = duJour(j).filter((a) => {
                  const h = new Date(a.dateDebut).getHours();
                  return h < HEURE_DEBUT || h >= HEURE_FIN;
                });
                return (
                  <div key={i} className="min-h-[24px] space-y-0.5 border-b border-l p-0.5">
                    {hors.map((a) => (
                      <Pastille key={a.id} a={a} compacte={vue !== "jour"} large={vue === "jour"} />
                    ))}
                  </div>
                );
              })}
              <div className="relative">
                {heures.map((h) => (
                  <div key={h} className="pr-1 text-right text-[10px] text-muted-foreground" style={{ height: hh }}>
                    {h} h
                  </div>
                ))}
              </div>
              {jours.map((j, i) => (
                <div key={i} className={cn("relative border-l", memeJour(j, aujourdhui) && "bg-primary/[0.02]")}>
                  {heures.map((h) => {
                    const cle = `${i}-${h}`;
                    const creneau = new Date(j);
                    creneau.setHours(h, 0, 0, 0);
                    return (
                      <div
                        key={h}
                        {...permetDepot(cle)}
                        onDrop={(e) => {
                          const id = e.dataTransfer.getData("text/activite");
                          const a = activites.find((x) => x.id === id);
                          const cible = new Date(creneau);
                          if (a) cible.setMinutes(new Date(a.dateDebut).getMinutes());
                          surDepot(e, cible, cle);
                        }}
                        onClick={() => peutAgir && setNouveau(creneau)}
                        className={cn("border-b border-dashed border-slate-100", peutAgir && "cursor-pointer hover:bg-muted/40", survol === cle && "bg-primary/10")}
                        style={{ height: hh }}
                      />
                    );
                  })}
                  {/* Activités de la journée, posées sur la grille selon leur heure et leur durée */}
                  {duJour(j)
                    .filter((a) => {
                      const h = new Date(a.dateDebut).getHours();
                      return h >= HEURE_DEBUT && h < HEURE_FIN;
                    })
                    .map((a, k, liste) => {
                      const d = new Date(a.dateDebut);
                      const haut = (d.getHours() - HEURE_DEBUT + d.getMinutes() / 60) * hh;
                      const hauteur = Math.max(vue === "jour" ? 40 : 22, ((a.dureeMinutes ?? 30) / 60) * hh - 2);
                      // Chevauchements : on décale en colonnes simples.
                      const memes = liste.filter((b) => Math.abs(new Date(b.dateDebut).getTime() - d.getTime()) < 30 * 60_000);
                      const rang = memes.indexOf(a);
                      const largeur = 100 / Math.max(1, memes.length);
                      return (
                        <div key={a.id} className="absolute px-0.5" style={{ top: haut, height: hauteur, left: `${rang * largeur}%`, width: `${largeur}%`, zIndex: 1 + k }}>
                          <Pastille a={a} compacte={hauteur < 36} large={vue === "jour"} />
                        </div>
                      );
                    })}
                  {memeJour(j, aujourdhui) && aujourdhui.getHours() >= HEURE_DEBUT && aujourdhui.getHours() < HEURE_FIN && (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-20 border-t-2 border-red-500"
                      style={{ top: (aujourdhui.getHours() - HEURE_DEBUT + aujourdhui.getMinutes() / 60) * hh }}
                      aria-hidden
                    />
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden py-0 shadow-sm">
          <CardContent className="p-0">
            <div className="grid grid-cols-7">
              {JOURS.map((j) => (
                <div key={j} className="border-b bg-slate-50 py-1.5 text-center text-[11px] uppercase text-muted-foreground">
                  {j}
                </div>
              ))}
              {jours.map((j, i) => {
                const cle = `m-${i}`;
                const liste = duJour(j);
                const horsMois = j.getMonth() !== ref.getMonth();
                return (
                  <div
                    key={i}
                    {...permetDepot(cle)}
                    onDrop={(e) => {
                      const id = e.dataTransfer.getData("text/activite");
                      const a = activites.find((x) => x.id === id);
                      const cible = new Date(j);
                      if (a) {
                        const d = new Date(a.dateDebut);
                        cible.setHours(d.getHours(), d.getMinutes(), 0, 0);
                      }
                      surDepot(e, cible, cle);
                    }}
                    onClick={() => {
                      if (!peutAgir) return;
                      const c = new Date(j);
                      c.setHours(9, 0, 0, 0);
                      setNouveau(c);
                    }}
                    className={cn(
                      "min-h-[104px] space-y-0.5 border-b border-l p-1",
                      horsMois && "bg-slate-50/60",
                      peutAgir && "cursor-pointer hover:bg-muted/30",
                      survol === cle && "bg-primary/10"
                    )}
                  >
                    <p className={cn("text-right text-xs", horsMois ? "text-muted-foreground/60" : "text-slate-700", memeJour(j, aujourdhui) && "font-bold text-primary")}>{j.getDate()}</p>
                    {liste.slice(0, 3).map((a) => (
                      <Pastille key={a.id} a={a} compacte />
                    ))}
                    {liste.length > 3 && (
                      <button
                        type="button"
                        className="w-full text-left text-[11px] font-medium text-primary hover:underline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setVue("jour");
                          setRef(j);
                        }}
                      >
                        + {liste.length - 3} autre(s)
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Détail d'une activité */}
      <Dialog open={!!ouverte} onOpenChange={(o) => !o && setOuverte(null)}>
        <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-lg">
          {ouverte && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold", COULEURS_ACTIVITE[ouverte.type])}>{LIBELLES_TYPE_ACTIVITE[ouverte.type]}</span>
                  {ouverte.objet}
                </DialogTitle>
                <DialogDescription>
                  <Link href={`/client/${ouverte.client.id}`} className="font-medium text-primary hover:underline">
                    {ouverte.client.nom}
                  </Link>{" "}
                  · {LIBELLES_STATUT_ACTIVITE[ouverte.statut]}
                  {ouverte.moment === "EN_RETARD" && <span className="font-semibold text-red-600"> · en retard</span>}
                </DialogDescription>
              </DialogHeader>
              <DialogBody className="space-y-2 text-sm">
                <p className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  {new Date(ouverte.dateDebut).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à {heure(new Date(ouverte.dateDebut))}
                  {ouverte.dureeMinutes ? ` · ${ouverte.dureeMinutes} min` : ""}
                </p>
                {ouverte.lieu && (
                  <p className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" /> {ouverte.lieu}
                  </p>
                )}
                {ouverte.contact && (
                  <div className="flex flex-wrap items-center gap-2">
                    <UserRound className="h-4 w-4 text-muted-foreground" /> {ouverte.contact.nom}
                    {ouverte.contact.fonction && <span className="text-muted-foreground">— {ouverte.contact.fonction}</span>}
                    <LiensContact
                      telephone={ouverte.contact.telephone}
                      email={ouverte.contact.email}
                      compact
                      suivi={{ clientId: ouverte.client.id, clientNom: ouverte.client.nom, contactId: ouverte.contact.id, contactNom: ouverte.contact.nom, activiteId: ouverte.statut === "PLANIFIEE" ? ouverte.id : null }}
                    />
                  </div>
                )}
                {!ouverte.contact && ouverte.client.telephone && (
                  <LiensContact
                    telephone={ouverte.client.telephone}
                    suivi={{ clientId: ouverte.client.id, clientNom: ouverte.client.nom, activiteId: ouverte.statut === "PLANIFIEE" ? ouverte.id : null }}
                  />
                )}
                {ouverte.assigne && <p className="text-muted-foreground">Confiée à {ouverte.assigne.nom}</p>}
                {ouverte.invoice && (
                  <p>
                    Proforma{" "}
                    <Link href={`/facture/${ouverte.invoice.id}`} className="font-mono text-primary hover:underline">
                      {ouverte.invoice.numero}
                    </Link>
                  </p>
                )}
                {ouverte.resultat && <p>Résultat : {LIBELLES_RESULTAT[ouverte.resultat]}</p>}
                {ouverte.compteRendu && <p className="whitespace-pre-line rounded bg-slate-50 p-2 text-slate-700">{ouverte.compteRendu}</p>}
                <PreuveEchange activite={ouverte} />
              </DialogBody>
              <DialogFooter className="flex-wrap gap-2">
                <Button asChild variant="ghost">
                  <Link href={`/client/${ouverte.client.id}`}>Ouvrir la fiche</Link>
                </Button>
                {ouverte.statut === "PLANIFIEE" && peutAgir && (
                  <>
                    <Button variant="outline" onClick={() => setFenetre({ clientId: ouverte.client.id, clientNom: ouverte.client.nom, mode: { mode: "decaler", activite: ouverte } })}>
                      Décaler / confier
                    </Button>
                    <Button onClick={() => setFenetre({ clientId: ouverte.client.id, clientNom: ouverte.client.nom, mode: { mode: "terminer", activite: ouverte } })}>
                      <Check className="mr-1 h-4 w-4" /> Fait
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <NouvelleActivite
        quand={nouveau}
        onFermer={() => setNouveau(null)}
        onChoisi={(c, contacts, quand) => {
          setNouveau(null);
          setFenetre({ clientId: c.id, clientNom: c.nom, contacts, mode: { mode: "creer", type: "RENDEZ_VOUS", statut: "PLANIFIEE", dateDebut: quand.toISOString() } });
        }}
      />

      <ActiviteDialog
        ouvert={!!fenetre}
        onFermer={() => setFenetre(null)}
        clientId={fenetre?.clientId ?? ""}
        clientNom={fenetre?.clientNom}
        mode={fenetre?.mode ?? null}
        contacts={fenetre?.contacts}
        onEnregistre={apres}
      />
    </div>
  );
}

/**
 * Première étape d'une activité prévue depuis l'agenda : pour quel client ? Grande liste à toucher ;
 * toucher un client passe directement à la suite. Client absent : « Nouveau prospect » le crée sur place
 * (avec le nom tapé), puis on continue avec lui.
 */
function NouvelleActivite({
  quand,
  onFermer,
  onChoisi,
}: {
  quand: Date | null;
  onFermer: () => void;
  onChoisi: (c: ClientTrouve, contacts: ContactChoix[], quand: Date) => void;
}) {
  const [client, setClient] = useState<ClientTrouve | null>(null);
  const [lecture, setLecture] = useState(false);
  const [creation, setCreation] = useState<string | null>(null);
  useEffect(() => {
    if (quand) setClient(null);
  }, [quand]);

  const continuer = async (c: ClientTrouve) => {
    if (!quand) return;
    setLecture(true);
    try {
      const res = await fetch(`/api/clients/${c.id}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof d.error === "string" ? d.error : "Client illisible.");
      onChoisi(c, Array.isArray(d.contacts) ? d.contacts : [], quand);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setLecture(false);
    }
  };
  const choisir = (c: ClientTrouve | null) => {
    setClient(c);
    if (c) void continuer(c);
  };

  return (
    <>
      <Dialog open={!!quand && creation === null} onOpenChange={(o) => !o && onFermer()}>
        <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl">Prévoir une activité</DialogTitle>
            <DialogDescription className="text-sm">
              {quand && `Le ${quand.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${heure(quand)}. `}Avec quel client ou prospect ?
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="py-1">
            <ChoixClient id="agenda-client" value={client} onChange={choisir} onCreer={(nom) => setCreation(nom)} />
          </DialogBody>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="lg" onClick={onFermer}>
              Annuler
            </Button>
            {client && (
              <Button size="lg" onClick={() => void continuer(client)} disabled={lecture} loading={lecture}>
                Continuer
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ProspectRapideDialog
        ouvert={!!quand && creation !== null}
        nomInitial={creation ?? ""}
        sansAction
        onFermer={() => setCreation(null)}
        onCree={(id, nom) => {
          setCreation(null);
          choisir({ id, nom, type: null, ville: null, statut: "PROSPECT" });
        }}
      />
    </>
  );
}
