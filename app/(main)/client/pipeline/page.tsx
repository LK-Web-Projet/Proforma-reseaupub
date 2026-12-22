"use client";

import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, BarChart3, Building2, CalendarDays, CalendarPlus, Clock, Landmark, List, ListTodo, MoreHorizontal, Plus, RefreshCw, Search, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useDroits } from "@/components/DroitsProvider";
import { cn } from "@/lib/utils";
import { ChangementEtapeDialog, COULEURS_ETAPE, libelleAction } from "@/components/client/SuiviCommercial";
import { ActiviteDialog, dateActivite, ICONES_ACTIVITE, proposerDiscussion, type EnregistrementActivite, type ModeActivite } from "@/components/crm/Activites";
import { ProspectRapideDialog } from "@/components/crm/ProspectRapide";
import { ETAPES_CLIENT, LIBELLES_ETAPE, LIBELLES_ORIGINE, rangEtape, type EtapeClient, type OrigineClient } from "@/lib/crmEtapes";
import { ETAPES_A_SUIVRE, type MomentActivite, type TypeActivite } from "@/lib/crmActivites";
import { PROBABILITES_DEFAUT, type Probabilites } from "@/lib/crmRapports";
import { PastilleEtiquette, type Etiquette } from "@/components/crm/FicheExtras";

type CarteClient = {
  id: string;
  nom: string;
  type: string | null;
  statut: EtapeClient;
  statutDepuis: string;
  secteur: string | null;
  ville: string | null;
  origine: OrigineClient | null;
  potentiel: number | null;
  telephone: string | null;
  responsableId: string | null;
  responsable: { id: string; nom: string; prenom: string } | null;
  etiquettes: Etiquette[];
  devisEnCours: { nb: number; montant: number };
  nbVentes: number;
  prochaineAction: { id: string; type: TypeActivite; objet: string; dateDebut: string; moment: MomentActivite; assigne: { nom: string } | null } | null;
  etapesPermises: EtapeClient[];
};

const TOUS = "__tous__";
const SANS = "__sans__";
const montantCourt = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M` : n >= 1000 ? `${Math.round(n / 1000).toLocaleString("fr-FR")} k` : n.toLocaleString("fr-FR");
const ICONE_TYPE: Record<string, typeof Building2> = { ENTREPRISE: Building2, INSTITUTION: Landmark, PARTICULIER: UserRound };
const TYPES_CLIENT = [
  { v: "ENTREPRISE", l: "Entreprises" },
  { v: "INSTITUTION", l: "Institutions" },
  { v: "PARTICULIER", l: "Particuliers" },
];

/** Montant pondéré d'une carte : devis en attente × probabilité « devis », sinon potentiel × probabilité de l'étape. */
function pondere(c: CarteClient, p: Probabilites) {
  if (c.devisEnCours.montant > 0) return (c.devisEnCours.montant * p.DEVIS) / 100;
  if ((c.statut === "PROSPECT" || c.statut === "DISCUSSION") && c.potentiel) return (c.potentiel * p[c.statut]) / 100;
  return 0;
}
const joursDepuis = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

/** Un changement d'étape simple (avancer) se fait d'un glisser ; perdre, reprendre ou reculer passent par la fenêtre. */
const changementSimple = (actuelle: EtapeClient, cible: EtapeClient) => cible !== "PERDU" && actuelle !== "PERDU" && rangEtape(cible) > rangEtape(actuelle);

function Filtre({ label, value, onChange, options, sans }: { label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string }[]; sans?: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-auto min-w-[150px]" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TOUS}>{label} : tous</SelectItem>
        {sans && <SelectItem value={SANS}>{sans}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.v} value={o.v}>
            {o.l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * Pipeline : clients et prospects en colonnes par étape. Glisser une carte vers une autre colonne change
 * son étape (seulement vers les étapes permises ; perdre, reprendre ou reculer demandent un motif).
 * Chaque carte montre la prochaine action — ou son absence.
 */
export default function PipelinePage() {
  const { peut } = useDroits();
  const [clients, setClients] = useState<CarteClient[]>([]);
  const [peutChanger, setPeutChanger] = useState(false);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState("");
  const [commercial, setCommercial] = useState(TOUS);
  const [origine, setOrigine] = useState(TOUS);
  const [secteur, setSecteur] = useState(TOUS);
  const [ville, setVille] = useState(TOUS);
  const [typeClient, setTypeClient] = useState(TOUS);
  const [etiquette, setEtiquette] = useState(TOUS);
  const [probabilites, setProbabilites] = useState<Probabilites>(PROBABILITES_DEFAUT);
  const [voirPerdus, setVoirPerdus] = useState(false);
  // Rôle sans « Voir les montants des statistiques » : nombres de devis, sans montants.
  const [sansMontants, setSansMontants] = useState(false);
  const [glisse, setGlisse] = useState<CarteClient | null>(null);
  const [survol, setSurvol] = useState<EtapeClient | null>(null);
  const [changement, setChangement] = useState<{ client: CarteClient; cible: EtapeClient } | null>(null);
  const [activite, setActivite] = useState<{ client: CarteClient; mode: ModeActivite } | null>(null);
  const [prospect, setProspect] = useState(false);

  const charger = useCallback(async () => {
    try {
      const res = await fetch("/api/crm/pipeline");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Lecture impossible.");
      setClients(data.clients);
      setPeutChanger(!!data.peutChangerEtape);
      setSansMontants(!!data.montantsMasques);
      if (data.probabilites) setProbabilites(data.probabilites);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setChargement(false);
    }
  }, []);
  useEffect(() => {
    void charger();
  }, [charger]);

  const options = useMemo(() => {
    const uniques = (vals: (string | null)[]) => [...new Set(vals.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "fr"));
    const commerciaux = new Map<string, string>();
    for (const c of clients) if (c.responsable) commerciaux.set(c.responsable.id, `${c.responsable.nom} ${c.responsable.prenom}`);
    return {
      commerciaux: [...commerciaux.entries()].map(([v, l]) => ({ v, l })).sort((a, b) => a.l.localeCompare(b.l, "fr")),
      origines: uniques(clients.map((c) => c.origine)).map((o) => ({ v: o, l: LIBELLES_ORIGINE[o as OrigineClient] ?? o })),
      secteurs: uniques(clients.map((c) => c.secteur)).map((s) => ({ v: s, l: s })),
      villes: uniques(clients.map((c) => c.ville)).map((s) => ({ v: s, l: s })),
      etiquettes: [...new Map(clients.flatMap((c) => c.etiquettes ?? []).map((e) => [e.id, e])).values()]
        .sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
        .map((e) => ({ v: e.id, l: e.nom })),
    };
  }, [clients]);

  const filtres = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return clients.filter(
      (c) =>
        (!q || c.nom.toLowerCase().includes(q)) &&
        (commercial === TOUS || (commercial === SANS ? !c.responsableId : c.responsableId === commercial)) &&
        (origine === TOUS || (origine === SANS ? !c.origine : c.origine === origine)) &&
        (secteur === TOUS || c.secteur === secteur) &&
        (ville === TOUS || c.ville === ville) &&
        (typeClient === TOUS || (typeClient === SANS ? !c.type : c.type === typeClient)) &&
        (etiquette === TOUS || (c.etiquettes ?? []).some((e) => e.id === etiquette))
    );
  }, [clients, recherche, commercial, origine, secteur, ville, typeClient, etiquette]);

  const colonnes = ETAPES_CLIENT.filter((e) => voirPerdus || e !== "PERDU");

  const deplacer = async (client: CarteClient, cible: EtapeClient) => {
    if (client.statut === cible) return;
    if (!client.etapesPermises.includes(cible)) {
      toast.error(`« ${client.nom} » ne peut pas aller en « ${LIBELLES_ETAPE[cible]} » : l'étape suit les proformas (voir la fiche).`);
      return;
    }
    if (!changementSimple(client.statut, cible)) {
      setChangement({ client, cible });
      return;
    }
    // Avancer : déplacement immédiat à l'écran, annulé si le serveur refuse.
    setClients((l) => l.map((c) => (c.id === client.id ? { ...c, statut: cible } : c)));
    const res = await fetch(`/api/clients/${client.id}/etape`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ etape: cible }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) toast.error(typeof data.error === "string" ? data.error : "Le changement a échoué.");
    else toast.success(`${client.nom} : ${LIBELLES_ETAPE[client.statut]} → ${LIBELLES_ETAPE[cible]}`);
    void charger();
  };

  const surDepot = (e: DragEvent, cible: EtapeClient) => {
    e.preventDefault();
    setSurvol(null);
    if (glisse) void deplacer(glisse, cible);
    setGlisse(null);
  };

  const apresActivite = (r: EnregistrementActivite) => {
    const a = activite;
    setActivite(null);
    void charger();
    if (r.proposerDiscussion && a?.client.etapesPermises.includes("DISCUSSION")) proposerDiscussion(a.client.id, () => void charger());
  };

  return (
    <div className="space-y-4 px-4 py-6 md:px-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Pipeline commercial</h1>
          <p className="text-sm text-muted-foreground">
            {peutChanger ? "Glissez une carte vers une autre colonne (ou touchez « … » sur la carte) pour changer son étape." : "Où en est chaque client et prospect."} L&apos;étape avance aussi toute seule avec les
            proformas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/client/journee">
              <ListTodo className="mr-1.5 h-4 w-4" /> Ma journée
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/client/agenda">
              <CalendarDays className="mr-1.5 h-4 w-4" /> Agenda
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/client/rapports">
              <BarChart3 className="mr-1.5 h-4 w-4" /> Rapports
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/client">
              <List className="mr-1.5 h-4 w-4" /> Liste
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={() => void charger()} aria-label="Actualiser">
            <RefreshCw className="h-4 w-4" />
          </Button>
          {peut("client.creer") && (
            <Button size="sm" onClick={() => setProspect(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Nouveau prospect
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-9 pl-9" placeholder="Rechercher un nom…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        </div>
        <Filtre label="Commercial" value={commercial} onChange={setCommercial} options={options.commerciaux} sans="Sans commercial" />
        <Filtre label="Origine" value={origine} onChange={setOrigine} options={options.origines} sans="Origine inconnue" />
        {options.secteurs.length > 0 && <Filtre label="Secteur" value={secteur} onChange={setSecteur} options={options.secteurs} />}
        {options.villes.length > 0 && <Filtre label="Ville" value={ville} onChange={setVille} options={options.villes} />}
        <Filtre label="Type" value={typeClient} onChange={setTypeClient} options={TYPES_CLIENT} sans="Type à préciser" />
        {options.etiquettes.length > 0 && <Filtre label="Étiquette" value={etiquette} onChange={setEtiquette} options={options.etiquettes} />}
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-muted-foreground">
          <input type="checkbox" className="h-4 w-4" checked={voirPerdus} onChange={(e) => setVoirPerdus(e.target.checked)} /> Voir les perdus
        </label>
      </div>

      {chargement ? (
        <p className="animate-pulse py-10 text-center text-muted-foreground">Chargement du pipeline…</p>
      ) : (
        <div className="flex snap-x gap-3 overflow-x-auto overscroll-x-contain pb-4 pointer-coarse:snap-mandatory">
          {colonnes.map((etape) => {
            const cartes = filtres.filter((c) => c.statut === etape);
            const total = cartes.reduce((s, c) => s + (c.devisEnCours.montant || (rangEtape(etape) <= 1 ? c.potentiel ?? 0 : 0)), 0);
            const totalPondere = cartes.reduce((s, c) => s + pondere(c, probabilites), 0);
            const possible = !!glisse && glisse.statut !== etape && glisse.etapesPermises.includes(etape);
            return (
              <section
                key={etape}
                aria-label={LIBELLES_ETAPE[etape]}
                onDragOver={(e) => {
                  if (!possible) return;
                  e.preventDefault();
                  setSurvol(etape);
                }}
                onDragLeave={() => setSurvol((s) => (s === etape ? null : s))}
                onDrop={(e) => surDepot(e, etape)}
                className={cn(
                  "flex w-72 shrink-0 snap-start flex-col rounded-xl border bg-slate-50/70 transition-colors pointer-coarse:w-80",
                  glisse && !possible && glisse.statut !== etape && "opacity-50",
                  possible && "border-dashed border-primary/50",
                  survol === etape && "bg-primary/5 ring-2 ring-primary/40"
                )}
              >
                <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <span className={cn("rounded px-2 py-0.5 text-xs font-semibold", COULEURS_ETAPE[etape].pastille)}>{LIBELLES_ETAPE[etape]}</span>
                  <span
                    className="text-right text-xs text-muted-foreground tabular-nums"
                    title={totalPondere > 0 ? "Montant pondéré : devis en attente et potentiels, multipliés par la probabilité de réussite de l'étape (réglable dans Paramètres)." : undefined}
                  >
                    {cartes.length}
                    {!sansMontants && total > 0 ? ` · ${montantCourt(total)}` : ""}
                    {!sansMontants && totalPondere > 0 && <span className="block text-[10px]">pondéré {montantCourt(Math.round(totalPondere))}</span>}
                  </span>
                </header>
                <div className="flex max-h-[calc(100vh-280px)] min-h-24 flex-col gap-2 overflow-y-auto p-2">
                  {cartes.length === 0 && <p className="py-4 text-center text-xs italic text-muted-foreground">Aucun</p>}
                  {cartes.map((c) => {
                    const p = c.prochaineAction;
                    const Icone = p ? ICONES_ACTIVITE[p.type] : null;
                    const aSuivre = (ETAPES_A_SUIVRE as readonly string[]).includes(c.statut);
                    const deplacable = peutChanger && c.etapesPermises.length > 0;
                    return (
                      <article
                        key={c.id}
                        draggable={deplacable}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", c.id);
                          setGlisse(c);
                        }}
                        onDragEnd={() => {
                          setGlisse(null);
                          setSurvol(null);
                        }}
                        className={cn("rounded-lg border bg-white p-2.5 text-sm shadow-sm", deplacable && "cursor-grab active:cursor-grabbing", glisse?.id === c.id && "opacity-40")}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <Link href={`/client/${c.id}`} className="flex items-start gap-1 font-semibold leading-tight hover:text-primary hover:underline">
                            {(() => {
                              const I = c.type ? ICONE_TYPE[c.type] : null;
                              return I ? <I className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : null;
                            })()}
                            {c.nom}
                          </Link>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="sm" variant="ghost" className="-mr-1 -mt-1 h-6 w-6 shrink-0 p-0 pointer-coarse:-mr-2 pointer-coarse:-mt-2" aria-label={`Actions pour ${c.nom}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {peut("client.activites") && (
                                <DropdownMenuItem onClick={() => setActivite({ client: c, mode: { mode: "creer", type: "APPEL", statut: "PLANIFIEE" } })}>
                                  <CalendarPlus className="mr-2 h-4 w-4" /> Prévoir une action
                                </DropdownMenuItem>
                              )}
                              {deplacable && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuLabel className="text-xs text-muted-foreground">Changer d&apos;étape</DropdownMenuLabel>
                                  {c.etapesPermises.map((e) => (
                                    <DropdownMenuItem key={e} onClick={() => void deplacer(c, e)}>
                                      {libelleAction(c.statut, e)}
                                    </DropdownMenuItem>
                                  ))}
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                          {c.responsable ? (
                            <span className="inline-flex items-center gap-0.5">
                              <UserRound className="h-3 w-3" /> {c.responsable.nom} {c.responsable.prenom.charAt(0)}.
                            </span>
                          ) : (
                            <span className="italic">Sans commercial</span>
                          )}
                          <span title={`Dans cette étape depuis le ${new Date(c.statutDepuis).toLocaleDateString("fr-FR")}`}>· {joursDepuis(c.statutDepuis)} j</span>
                        </p>
                        {(c.etiquettes ?? []).length > 0 && (
                          <p className="mt-1 flex flex-wrap gap-1">
                            {c.etiquettes.map((e) => (
                              <PastilleEtiquette key={e.id} e={e} className="px-1.5 py-0 text-[10px]" />
                            ))}
                          </p>
                        )}
                        {(c.devisEnCours.nb > 0 || (!sansMontants && c.potentiel)) && (
                          <p className="mt-1 text-xs">
                            {c.devisEnCours.nb > 0 ? (
                              <span className="font-medium text-indigo-700">
                                {c.devisEnCours.nb} devis{!sansMontants && <> · {montantCourt(c.devisEnCours.montant)} FCFA</>}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Potentiel {montantCourt(c.potentiel ?? 0)} FCFA / an</span>
                            )}
                          </p>
                        )}
                        {p && Icone ? (
                          <p
                            className={cn(
                              "mt-1.5 flex items-center gap-1 rounded bg-slate-50 px-1.5 py-1 text-[11px]",
                              p.moment === "EN_RETARD" ? "bg-red-50 font-medium text-red-700" : p.moment === "AUJOURDHUI" ? "text-primary" : "text-slate-600"
                            )}
                            title={p.objet}
                          >
                            <Icone className="h-3 w-3 shrink-0" />
                            <span className="truncate">
                              {p.moment === "EN_RETARD" ? "En retard · " : ""}
                              {dateActivite(p.dateDebut)}
                            </span>
                          </p>
                        ) : (
                          aSuivre && (
                            <p className="mt-1.5 flex items-center gap-1 rounded bg-amber-50 px-1.5 py-1 text-[11px] text-amber-800">
                              <AlertTriangle className="h-3 w-3 shrink-0" /> Rien de prévu
                            </p>
                          )
                        )}
                        {!p && !aSuivre && c.statut !== "PERDU" && (
                          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Clock className="h-3 w-3" /> {c.nbVentes} vente(s)
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {changement && (
        <ChangementEtapeDialog
          clientId={changement.client.id}
          actuelle={changement.client.statut}
          cible={changement.cible}
          onFermer={() => setChangement(null)}
          onFait={() => {
            setChangement(null);
            toast.success("Étape changée.");
            void charger();
          }}
        />
      )}
      <ActiviteDialog
        ouvert={!!activite}
        onFermer={() => setActivite(null)}
        clientId={activite?.client.id ?? ""}
        clientNom={activite?.client.nom}
        mode={activite?.mode ?? null}
        onEnregistre={apresActivite}
      />
      <ProspectRapideDialog ouvert={prospect} onFermer={() => setProspect(false)} onCree={() => void charger()} />
    </div>
  );
}
