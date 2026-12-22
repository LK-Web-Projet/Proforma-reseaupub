"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarCheck, CalendarDays, CheckCircle2, FileClock, ListTodo, RefreshCw, Repeat, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDroits } from "@/components/DroitsProvider";
import { cn } from "@/lib/utils";
import { BadgeEtape } from "@/components/client/SuiviCommercial";
import {
  ActiviteDialog,
  CarteActivite,
  dateActivite,
  LiensContact,
  proposerDiscussion,
  useEquipe,
  type Activite,
  type EnregistrementActivite,
  type ModeActivite,
  type ProformaChoix,
} from "@/components/crm/Activites";
import { LIBELLES_TYPE_ACTIVITE, type TypeActivite } from "@/lib/crmActivites";
import type { EtapeClient } from "@/lib/crmEtapes";
import { useApresEchangeNote } from "@/lib/crmEchangeEnCours";

type Devis = {
  id: string;
  numero: string;
  objet: string;
  totalTTC: number;
  devise: string;
  client: { id: string; nom: string };
  envoyeLe: string;
  joursSansReponse: number;
  actionPrevue: { id: string; dateDebut: string } | null;
  /** Relance automatique déjà atteinte (« Relance 2/3 »). */
  relance: { etape: number; total: number } | null;
};

type ClientSansAction = {
  id: string;
  nom: string;
  statut: EtapeClient;
  statutDepuis: string;
  telephone: string | null;
  responsable: { nom: string; prenom: string } | null;
  derniereActivite: { type: TypeActivite; dateDebut: string; objet: string } | null;
};

type Journee = {
  pour: string;
  activites: Activite[];
  devis: Devis[];
  clientsSansAction: ClientSansAction[];
  chiffres: { enRetard: number; aujourdhui: number; faitesAujourdhui: number; devisSansReponse: number; sansProchaineAction: number };
  delaiRelanceDevis: number;
  delaiDerniereRelance?: number;
};

type Fenetre = { clientId: string; clientNom: string; mode: ModeActivite; proformas?: ProformaChoix[] };

const montant = (n: number, devise: string) => n.toLocaleString("fr-FR", { style: "currency", currency: devise, maximumFractionDigits: 0 });

function Chiffre({ titre, valeur, icone: Icone, ton }: { titre: string; valeur: number; icone: typeof ListTodo; ton?: "rouge" | "bleu" | "vert" | "ambre" }) {
  const couleurs = { rouge: "text-red-600 bg-red-50", bleu: "text-primary bg-primary/10", vert: "text-emerald-600 bg-emerald-50", ambre: "text-amber-700 bg-amber-50" };
  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardContent className="flex items-center gap-3 p-3">
        <span className={cn("flex h-9 w-9 items-center justify-center rounded-md", ton ? couleurs[ton] : "bg-muted text-muted-foreground")}>
          <Icone className="h-4 w-4" />
        </span>
        <div>
          <p className="text-xl font-semibold tabular-nums">{valeur}</p>
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{titre}</p>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * « Ma journée » : ce que chacun a à faire (activités en retard, du jour, de la semaine), les devis
 * envoyés restés sans réponse, et les prospects en cours qui n'ont aucune prochaine action.
 */
export default function MaJourneePage() {
  const { peut } = useDroits();
  const voitTout = peut("client.voirTout");
  const peutAgir = peut("client.activites");
  const equipe = useEquipe();
  const [pour, setPour] = useState("moi");
  const [donnees, setDonnees] = useState<Journee | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fenetre, setFenetre] = useState<Fenetre | null>(null);

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      const res = await fetch(`/api/crm/journee?pour=${encodeURIComponent(pour)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Lecture impossible.");
      setDonnees(data);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setChargement(false);
    }
  }, [pour]);

  useEffect(() => {
    setChargement(true);
    void charger();
  }, [charger]);
  useApresEchangeNote(charger);

  const groupes = useMemo(() => {
    const a = donnees?.activites ?? [];
    return {
      retard: a.filter((x) => x.moment === "EN_RETARD"),
      jour: a.filter((x) => x.moment === "AUJOURDHUI"),
      venir: a.filter((x) => x.moment === "A_VENIR"),
    };
  }, [donnees]);

  const apres = (r: EnregistrementActivite) => {
    const f = fenetre;
    setFenetre(null);
    void charger();
    if (r.proposerDiscussion && f && peut("client.changerEtape")) proposerDiscussion(f.clientId, () => void charger());
  };

  const ouvrirTerminer = (a: Activite) => setFenetre({ clientId: a.client.id, clientNom: a.client.nom, mode: { mode: "terminer", activite: a } });
  const ouvrirDecaler = (a: Activite) => setFenetre({ clientId: a.client.id, clientNom: a.client.nom, mode: { mode: "decaler", activite: a } });

  const listeActivites = (liste: Activite[], vide: string) =>
    liste.length === 0 ? (
      <p className="text-sm italic text-muted-foreground">{vide}</p>
    ) : (
      <div className="space-y-2">
        {liste.map((a) => (
          <CarteActivite key={a.id} activite={a} avecClient onTerminer={ouvrirTerminer} onDecaler={ouvrirDecaler} onChange={() => void charger()} />
        ))}
      </div>
    );

  const tous = pour === "tous";
  const c = donnees?.chiffres;

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tous ? "Journée de l'équipe" : pour === "moi" ? "Ma journée" : `Journée de ${equipe.find((m) => m.id === pour)?.nom ?? "…"}`}</h1>
          <p className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} — ce qui est à faire, les devis à relancer, les prospects à ne pas oublier.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {voitTout && (
            <Select value={pour} onValueChange={setPour}>
              <SelectTrigger className="w-56" aria-label="Journée de">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="moi">Ma journée</SelectItem>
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
          )}
          <Button variant="outline" size="sm" onClick={() => void charger()} aria-label="Actualiser">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {erreur && (
        <div className="flex items-center gap-2 rounded-md border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4" /> {erreur}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
        <Chiffre titre="En retard" valeur={c?.enRetard ?? 0} icone={AlertTriangle} ton={c?.enRetard ? "rouge" : undefined} />
        <Chiffre titre="Aujourd'hui" valeur={c?.aujourdhui ?? 0} icone={CalendarCheck} ton="bleu" />
        <Chiffre titre="Faites aujourd'hui" valeur={c?.faitesAujourdhui ?? 0} icone={CheckCircle2} ton="vert" />
        <Chiffre titre="Devis sans réponse" valeur={c?.devisSansReponse ?? 0} icone={FileClock} ton={c?.devisSansReponse ? "ambre" : undefined} />
        <Chiffre titre="Sans prochaine action" valeur={c?.sansProchaineAction ?? 0} icone={UserX} ton={c?.sansProchaineAction ? "ambre" : undefined} />
      </div>

      {chargement && !donnees ? (
        <p className="animate-pulse py-10 text-center text-muted-foreground">Chargement de la journée…</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {groupes.retard.length > 0 && (
              <Card className="border-red-200 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base text-red-700">
                    <AlertTriangle className="h-4 w-4" /> En retard ({groupes.retard.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>{listeActivites(groupes.retard, "")}</CardContent>
              </Card>
            )}
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarCheck className="h-4 w-4 text-primary" /> Aujourd&apos;hui ({groupes.jour.length})
                </CardTitle>
              </CardHeader>
              <CardContent>{listeActivites(groupes.jour, "Rien de prévu aujourd'hui.")}</CardContent>
            </Card>
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarDays className="h-4 w-4 text-primary" /> Les 7 prochains jours ({groupes.venir.length})
                </CardTitle>
              </CardHeader>
              <CardContent>{listeActivites(groupes.venir, "Rien de prévu cette semaine.")}</CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileClock className="h-4 w-4 text-amber-600" /> Devis à relancer
                </CardTitle>
                <CardDescription>Envoyés depuis {donnees?.delaiRelanceDevis ?? 7} jours ou plus, sans réponse.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {(donnees?.devis ?? []).length === 0 ? (
                  <p className="text-sm italic text-muted-foreground">Aucun devis en attente.</p>
                ) : (
                  donnees!.devis.map((d) => (
                    <div key={d.id} className="rounded-lg border p-2.5 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/client/${d.client.id}`} className="font-semibold hover:text-primary hover:underline">
                            {d.client.nom}
                          </Link>
                          <p className="truncate text-xs text-muted-foreground">
                            <Link href={`/facture/${d.id}`} className="font-mono hover:text-primary">
                              {d.numero}
                            </Link>{" "}
                            — {d.objet}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums">{montant(d.totalTTC, d.devise)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className={cn(d.joursSansReponse >= (donnees?.delaiDerniereRelance ?? 14) ? "font-semibold text-red-600" : "text-amber-700")}>
                          {d.joursSansReponse} jours sans réponse
                          {d.relance && (
                            <span className="ml-1.5 rounded bg-amber-50 px-1 py-px text-[10px] font-medium text-amber-800">
                              Relance {Math.min(d.relance.etape, d.relance.total)}/{d.relance.total}
                            </span>
                          )}
                        </span>
                        {d.actionPrevue ? (
                          <span className="text-muted-foreground">Relance prévue {dateActivite(d.actionPrevue.dateDebut).toLowerCase()}</span>
                        ) : (
                          peutAgir && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px]"
                              onClick={() =>
                                setFenetre({
                                  clientId: d.client.id,
                                  clientNom: d.client.nom,
                                  proformas: [{ id: d.id, numero: d.numero, objet: d.objet, statut: "Envoyer" }],
                                  mode: { mode: "creer", type: "RELANCE", statut: "PLANIFIEE", invoiceId: d.id, objet: `Relancer le devis ${d.numero}` },
                                })
                              }
                            >
                              <Repeat className="mr-1 h-3 w-3" /> Prévoir une relance
                            </Button>
                          )
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <UserX className="h-4 w-4 text-amber-600" /> Sans prochaine action
                </CardTitle>
                <CardDescription>Prospects et devis en cours sans rien de prévu{tous ? "" : " (vos clients)"}.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {(donnees?.clientsSansAction ?? []).length === 0 ? (
                  <p className="text-sm italic text-muted-foreground">Tout le monde a une prochaine action.</p>
                ) : (
                  <>
                    {donnees!.clientsSansAction.map((cl) => (
                      <div key={cl.id} className="rounded-lg border p-2.5 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Link href={`/client/${cl.id}`} className="font-semibold hover:text-primary hover:underline">
                              {cl.nom}
                            </Link>{" "}
                            <BadgeEtape etape={cl.statut} />
                            <p className="text-xs text-muted-foreground">
                              {cl.derniereActivite
                                ? `Dernier échange : ${LIBELLES_TYPE_ACTIVITE[cl.derniereActivite.type].toLowerCase()} — ${dateActivite(cl.derniereActivite.dateDebut).toLowerCase()}`
                                : "Aucun échange noté"}
                              {tous && cl.responsable ? ` · ${cl.responsable.nom} ${cl.responsable.prenom}` : ""}
                            </p>
                          </div>
                          {peutAgir && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 shrink-0 px-2 text-[11px]"
                              onClick={() => setFenetre({ clientId: cl.id, clientNom: cl.nom, mode: { mode: "creer", type: "APPEL", statut: "PLANIFIEE" } })}
                            >
                              Prévoir
                            </Button>
                          )}
                        </div>
                        <div className="mt-1">
                          <LiensContact telephone={cl.telephone} compact suivi={{ clientId: cl.id, clientNom: cl.nom }} />
                        </div>
                      </div>
                    ))}
                    {(c?.sansProchaineAction ?? 0) > donnees!.clientsSansAction.length && (
                      <p className="text-xs text-muted-foreground">
                        Et {(c?.sansProchaineAction ?? 0) - donnees!.clientsSansAction.length} autre(s) —{" "}
                        <Link href="/client/pipeline" className="text-primary hover:underline">
                          voir le pipeline
                        </Link>
                        .
                      </p>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <ActiviteDialog
        ouvert={!!fenetre}
        onFermer={() => setFenetre(null)}
        clientId={fenetre?.clientId ?? ""}
        clientNom={fenetre?.clientNom}
        mode={fenetre?.mode ?? null}
        proformas={fenetre?.proformas}
        onEnregistre={apres}
      />
    </div>
  );
}
