"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, GitMerge, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useDroits } from "@/components/DroitsProvider";
import { BadgeEtape } from "@/components/client/SuiviCommercial";
import { FusionClientsDialog } from "@/components/crm/FusionClients";
import { libelleTypeClient } from "@/lib/ficheClient";
import type { EtapeClient } from "@/lib/crmEtapes";

type FichePaire = {
  id: string;
  nom: string;
  statut: EtapeClient;
  type: string | null;
  ville: string | null;
  telephone: string | null;
  email: string | null;
  createdAt: string;
  _count: { factures: number; activites: number };
};
type Paire = { a: FichePaire; b: FichePaire; raisons: string[]; score: number };

function Fiche({ f }: { f: FichePaire }) {
  return (
    <div className="min-w-0 flex-1">
      <Link href={`/client/${f.id}`} target="_blank" className="font-semibold text-slate-900 hover:text-primary hover:underline">
        {f.nom}
      </Link>
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <BadgeEtape etape={f.statut} />
        {[libelleTypeClient(f.type), f.ville, f.telephone, f.email].filter(Boolean).join(" · ")}
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground">
        {f._count.factures} proforma(s) · {f._count.activites} activité(s) · créée le {new Date(f.createdAt).toLocaleDateString("fr-FR")}
      </p>
    </div>
  );
}

/**
 * Doublons probables : les paires de fiches qui se ressemblent (même IFU, téléphone, e-mail, nom proche),
 * à fusionner ou à marquer « pas un doublon » pour qu'elles ne reviennent plus.
 */
export default function DoublonsPage() {
  const { peut } = useDroits();
  const [paires, setPaires] = useState<Paire[] | null>(null);
  const [chargement, setChargement] = useState(true);
  const [fusion, setFusion] = useState<Paire | null>(null);

  const charger = useCallback(async () => {
    setChargement(true);
    try {
      const res = await fetch("/api/clients/doublons/paires");
      const d = await res.json().catch(() => []);
      if (!res.ok) throw new Error(typeof d.error === "string" ? d.error : "Lecture impossible.");
      setPaires(d);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setChargement(false);
    }
  }, []);
  useEffect(() => {
    void charger();
  }, [charger]);

  const pasUnDoublon = async (p: Paire) => {
    const res = await fetch("/api/clients/doublons/paires", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aId: p.a.id, bId: p.b.id }) });
    if (!res.ok) return toast.error("Enregistrement impossible.");
    setPaires((l) => (l ?? []).filter((x) => x !== p));
    toast.success("Paire écartée : elle ne sera plus proposée.");
  };

  if (!peut("client.fusionner")) {
    return <p className="container mx-auto py-16 text-center text-sm text-muted-foreground">Le droit « Fusionner des doublons » est nécessaire pour cette page.</p>;
  }

  return (
    <div className="container mx-auto space-y-4 py-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Copy className="h-6 w-6 text-primary" /> Doublons probables
          </h1>
          <p className="text-sm text-muted-foreground">Fiches qui se ressemblent : même IFU, même téléphone, même e-mail ou nom très proche. Fusionnez-les, ou écartez la paire.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void charger()} disabled={chargement}>
          <RefreshCw className={chargement ? "mr-1.5 h-4 w-4 animate-spin" : "mr-1.5 h-4 w-4"} /> Actualiser
        </Button>
      </div>

      {paires === null && <p className="py-16 text-center text-sm text-muted-foreground">Recherche des doublons…</p>}
      {paires?.length === 0 && (
        <Card className="shadow-none">
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <ShieldCheck className="h-8 w-8 text-emerald-600" />
            <p className="font-medium">Aucun doublon probable.</p>
          </CardContent>
        </Card>
      )}
      <div className="space-y-2">
        {paires?.map((p) => (
          <Card key={`${p.a.id}|${p.b.id}`} className="gap-0 py-0 shadow-sm">
            <CardContent className="flex flex-col gap-3 p-3 md:flex-row md:items-center">
              <Fiche f={p.a} />
              <div className="flex shrink-0 flex-col items-center gap-1 text-center">
                {p.raisons.map((r) => (
                  <span key={r} className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                    {r}
                  </span>
                ))}
              </div>
              <Fiche f={p.b} />
              <div className="flex shrink-0 gap-2">
                <Button size="sm" onClick={() => setFusion(p)}>
                  <GitMerge className="mr-1.5 h-4 w-4" /> Fusionner
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void pasUnDoublon(p)}>
                  Pas un doublon
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <FusionClientsDialog
        ouvert={!!fusion}
        onFermer={() => setFusion(null)}
        aId={fusion?.a.id ?? null}
        bId={fusion?.b.id ?? null}
        onFusionne={() => {
          setFusion(null);
          void charger();
        }}
      />
    </div>
  );
}
