"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDroits } from "@/components/DroitsProvider";
import { useEquipe } from "@/components/crm/Activites";
import { cn } from "@/lib/utils";
import { ENTETES_MODELE, MAX_LIGNES_IMPORT } from "@/lib/crmImport";
import { libelleTypeClient } from "@/lib/ficheClient";
import type { Apercu, ResultatImport } from "@/lib/crmImportServeur";

const BADGES = {
  PRET: { l: "Prêt", c: "bg-emerald-50 text-emerald-700", i: CheckCircle2 },
  DOUBLON: { l: "Doublon ?", c: "bg-amber-50 text-amber-800", i: AlertTriangle },
  ERREUR: { l: "Erreur", c: "bg-red-50 text-red-700", i: XCircle },
} as const;

/** Modèle à remplir : les titres reconnus et deux lignes d'exemple. */
function telechargerModele() {
  const exemple = [
    ENTETES_MODELE,
    ["Société Exemple SARL", "Entreprise", "+229 01 00 00 00 00", "contact@exemple.bj", "Haie Vive", "Cotonou", "Agroalimentaire", "0201700000000", "Salon", "Affichage 4x3 sur 3 mois", "5000000", "Jean Dossou", "Directeur marketing", "+229 01 11 11 11 11", "j.dossou@exemple.bj", "", "Salon 2027", ""],
    ["Awa Kpadé", "Particulier", "+229 01 22 22 22 22", "", "", "Porto-Novo", "Commerçante", "", "Recommandation", "Flyers boutique", "", "", "", "", "", "", "", "Rappeler en janvier"],
  ];
  const ws = XLSX.utils.aoa_to_sheet(exemple);
  ws["!cols"] = ENTETES_MODELE.map((t) => ({ wch: Math.max(14, t.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Prospects");
  XLSX.writeFile(wb, "modele-import-prospects.xlsx");
}

/**
 * Import de prospects depuis Excel : déposer le fichier, vérifier l'aperçu (colonnes reconnues, erreurs,
 * doublons probables avec la base ou dans le fichier), choisir les lignes, importer. Rien n'est enregistré
 * avant le bouton « Importer ».
 */
export default function ImportProspectsPage() {
  const { peut } = useDroits();
  const equipe = useEquipe();
  const entree = useRef<HTMLInputElement>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [ignorer, setIgnorer] = useState<Set<number>>(new Set());
  const [garder, setGarder] = useState<Set<number>>(new Set());
  const [commercial, setCommercial] = useState<string>("");
  const [filtre, setFiltre] = useState<"tout" | "PRET" | "DOUBLON" | "ERREUR">("tout");
  const [envoi, setEnvoi] = useState<"apercu" | "importer" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [resultat, setResultat] = useState<ResultatImport | null>(null);

  const commerciaux = useMemo(() => equipe.filter((m) => m.commercial).map((m) => m.commercial!), [equipe]);
  const peutAttribuer = peut("client.reattribuer");

  const envoyer = async (f: File, mode: "apercu" | "importer") => {
    setEnvoi(mode);
    setErreur(null);
    const corps = new FormData();
    corps.set("fichier", f);
    corps.set("mode", mode);
    corps.set("choix", JSON.stringify({ ignorer: [...ignorer], garderDoublons: [...garder], commercialParDefaut: commercial || null }));
    try {
      const res = await fetch("/api/crm/import", { method: "POST", body: corps });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (d.apercu) setApercu(d.apercu);
        throw new Error(typeof d.error === "string" ? d.error : "Lecture impossible.");
      }
      if (mode === "apercu") {
        setApercu(d.apercu);
        setIgnorer(new Set());
        setGarder(new Set());
        setResultat(null);
      } else {
        setResultat(d.resultat);
        toast.success(`${d.resultat.crees.length} prospect(s) importé(s).`);
      }
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur réseau.");
    } finally {
      setEnvoi(null);
    }
  };

  const choisirFichier = (f: File | null) => {
    setFichier(f);
    setApercu(null);
    setResultat(null);
    if (f) void envoyer(f, "apercu");
  };

  const compte = useMemo(() => {
    const l = apercu?.lignes ?? [];
    const pret = l.filter((x) => x.statut === "PRET").length;
    const doublons = l.filter((x) => x.statut === "DOUBLON").length;
    const erreurs = l.filter((x) => x.statut === "ERREUR").length;
    const aImporter = l.filter((x) => x.statut !== "ERREUR" && !ignorer.has(x.numero) && (x.statut === "PRET" || garder.has(x.numero))).length;
    return { pret, doublons, erreurs, aImporter };
  }, [apercu, ignorer, garder]);

  const lignes = (apercu?.lignes ?? []).filter((l) => filtre === "tout" || l.statut === filtre);
  const basculer = (set: Set<number>, maj: (s: Set<number>) => void, n: number) => {
    const s = new Set(set);
    if (s.has(n)) s.delete(n);
    else s.add(n);
    maj(s);
  };

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <FileSpreadsheet className="h-6 w-6 text-primary" /> Importer des prospects
          </h1>
          <p className="text-sm text-muted-foreground">Depuis Excel ou CSV, {MAX_LIGNES_IMPORT} lignes au plus. Rien n&apos;est enregistré avant « Importer ».</p>
        </div>
        <Button variant="outline" size="sm" onClick={telechargerModele}>
          <Download className="mr-1.5 h-4 w-4" /> Télécharger le modèle
        </Button>
      </div>

      <Card className="shadow-sm">
        <CardContent className="pt-6">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) choisirFichier(f);
            }}
            onClick={() => entree.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center hover:bg-muted/40"
          >
            <Upload className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium">{fichier ? fichier.name : "Déposez le fichier ici, ou cliquez pour le choisir"}</p>
            <p className="text-xs text-muted-foreground">
              Une ligne de titres, puis une ligne par prospect. Les titres sont reconnus même s&apos;ils diffèrent un peu (« Raison sociale », « Tél », « Source »…).
            </p>
            <input
              ref={entree}
              type="file"
              accept=".xlsx,.xls,.csv,.ods"
              className="hidden"
              onChange={(e) => {
                choisirFichier(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
          </div>
          {envoi === "apercu" && <p className="mt-3 text-center text-sm text-muted-foreground">Lecture du fichier…</p>}
          {erreur && <p className="mt-3 rounded-md bg-red-50 p-2 text-sm text-red-700">{erreur}</p>}
        </CardContent>
      </Card>

      {resultat && (
        <Card className="border-emerald-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-base text-emerald-800">Import terminé</CardTitle>
            <CardDescription>
              {resultat.crees.length} créé(s) · {resultat.refuses.length} refusé(s) · {resultat.ignores} ignoré(s)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {resultat.refuses.length > 0 && (
              <ul className="list-inside list-disc text-red-700">
                {resultat.refuses.map((r) => (
                  <li key={r.numero}>
                    Ligne {r.numero} — {r.nom} : {r.raison}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href="/client">Voir la liste des clients</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/client/pipeline">Ouvrir le pipeline</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {apercu && !resultat && (
        <>
          <Card className="shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Colonnes reconnues</CardTitle>
              <CardDescription>Les colonnes non reconnues sont ignorées.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {apercu.colonnes.map((c, i) => (
                <span key={i} className={cn("rounded border px-2 py-0.5 text-xs", c.champ ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "bg-slate-50 text-muted-foreground line-through")}>
                  {c.titre || `(colonne ${i + 1})`}
                  {c.champ && c.libelle !== c.titre && <span className="text-emerald-700/70"> → {c.libelle}</span>}
                </span>
              ))}
            </CardContent>
          </Card>

          {apercu.tropDeLignes && (
            <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">Le fichier dépasse {MAX_LIGNES_IMPORT} lignes : seules les {MAX_LIGNES_IMPORT} premières sont lues. Découpez-le en plusieurs fichiers.</p>
          )}

          <Card className="shadow-sm">
            <CardHeader className="flex flex-col gap-3 pb-2 md:flex-row md:items-end md:justify-between">
              <div>
                <CardTitle className="text-base">Aperçu</CardTitle>
                <CardDescription>
                  {compte.pret} prête(s) · {compte.doublons} doublon(s) probable(s) · {compte.erreurs} en erreur. Les doublons ne sont importés que si vous les cochez.
                </CardDescription>
              </div>
              <div className="inline-flex rounded-md border p-0.5 text-xs" role="radiogroup" aria-label="Filtrer">
                {(["tout", "PRET", "DOUBLON", "ERREUR"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={filtre === f}
                    onClick={() => setFiltre(f)}
                    className={cn("rounded px-2.5 py-1 font-medium", filtre === f ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                  >
                    {f === "tout" ? "Tout" : BADGES[f].l}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="max-h-[60vh] overflow-auto p-0">
              <Table>
                <TableHeader className="sticky top-0 bg-white">
                  <TableRow>
                    <TableHead className="w-12 pl-4">Ligne</TableHead>
                    <TableHead className="w-24">État</TableHead>
                    <TableHead>Prospect</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Commercial</TableHead>
                    <TableHead>Remarques</TableHead>
                    <TableHead className="pr-4 text-right">Importer</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lignes.map((l) => {
                    const b = BADGES[l.statut];
                    const coche = l.statut === "ERREUR" ? false : l.statut === "DOUBLON" ? garder.has(l.numero) && !ignorer.has(l.numero) : !ignorer.has(l.numero);
                    return (
                      <TableRow key={l.numero} className={cn(!coche && "bg-slate-50/60 text-muted-foreground")}>
                        <TableCell className="pl-4 text-xs tabular-nums">{l.numero}</TableCell>
                        <TableCell>
                          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium", b.c)}>
                            <b.i className="h-3 w-3" /> {b.l}
                          </span>
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{l.fiche?.nom ?? "—"}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {[libelleTypeClient(l.fiche?.type ?? null), l.fiche?.ville, l.fiche?.telephone, l.fiche?.email].filter(Boolean).join(" · ")}
                          </p>
                          {l.etiquettes.length > 0 && <p className="text-[11px] text-muted-foreground">Étiquettes : {l.etiquettes.join(", ")}</p>}
                        </TableCell>
                        <TableCell className="text-xs">
                          {l.fiche?.contacts[0] ? (
                            <>
                              {l.fiche.contacts[0].nom}
                              {l.fiche.contacts[0].fonction && <span className="text-muted-foreground"> — {l.fiche.contacts[0].fonction}</span>}
                            </>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          {l.commercialTrouve?.nom ?? (l.commercial ? <span className="text-amber-700">« {l.commercial} » inconnu</span> : "—")}
                        </TableCell>
                        <TableCell className="max-w-xs text-[11px]">
                          {l.erreurs.map((e, i) => (
                            <p key={`e${i}`} className="text-red-700">
                              {e}
                            </p>
                          ))}
                          {l.doublons.map((d, i) => (
                            <p key={`d${i}`} className="text-amber-800">
                              Ressemble à{" "}
                              {d.id ? (
                                <Link href={`/client/${d.id}`} target="_blank" className="font-medium underline">
                                  {d.nom}
                                </Link>
                              ) : (
                                <span className="font-medium">{d.nom}</span>
                              )}{" "}
                              ({d.raisons.join(", ")})
                            </p>
                          ))}
                          {l.avertissements.map((a, i) => (
                            <p key={`a${i}`} className="text-muted-foreground">
                              {a}
                            </p>
                          ))}
                        </TableCell>
                        <TableCell className="pr-4 text-right">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-primary"
                            disabled={l.statut === "ERREUR"}
                            checked={coche}
                            aria-label={`Importer la ligne ${l.numero}`}
                            onChange={() => {
                              if (l.statut === "DOUBLON") {
                                basculer(garder, setGarder, l.numero);
                                if (ignorer.has(l.numero)) basculer(ignorer, setIgnorer, l.numero);
                              } else basculer(ignorer, setIgnorer, l.numero);
                            }}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {lignes.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="h-16 text-center text-sm italic text-muted-foreground">
                        Aucune ligne.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-3 rounded-lg border bg-white p-4 shadow-sm md:flex-row md:items-end md:justify-between">
            {peutAttribuer ? (
              <div className="space-y-1">
                <Label className="text-xs">Commercial pour les lignes qui n&apos;en indiquent pas</Label>
                <Select value={commercial || "aucun"} onValueChange={(v) => setCommercial(v === "aucun" ? "" : v)}>
                  <SelectTrigger className="h-9 w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aucun">Personne (à attribuer plus tard)</SelectItem>
                    {commerciaux.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nom} {c.prenom}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Les prospects importés seront à attribuer par un responsable.</p>
            )}
            <Button onClick={() => fichier && envoyer(fichier, "importer")} disabled={!fichier || compte.aImporter === 0 || !!envoi} loading={envoi === "importer"}>
              Importer {compte.aImporter} prospect(s)
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
