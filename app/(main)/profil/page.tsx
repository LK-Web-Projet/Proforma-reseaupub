"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { History, KeyRound, Laptop, Loader2, LogOut, Save, ShieldAlert, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import FormulaireMotDePasse from "@/components/auth/FormulaireMotDePasse";
import { useDroits } from "@/components/DroitsProvider";

interface SessionProfil {
  id: string;
  creeLe: string;
  derniereActivite: string;
  ip: string | null;
  appareil: string;
  courante: boolean;
}

interface Profil {
  id: string;
  nom: string;
  email: string;
  createdAt: string;
  derniereConnexion: string | null;
  connexionPrecedente: string | null;
  sessionSansExpiration: boolean;
  role: string;
  departements: string[];
  sessions: SessionProfil[];
}

const dateHeure = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) : "—";

/**
 * Page Profil (connexion interne, docs/plan-auth-interne.md) : chaque utilisateur voit son compte,
 * change son nom et son mot de passe, voit ses connexions et déconnecte ses autres appareils.
 * L'e-mail et le rôle se changent par l'administrateur (Paramètres → Utilisateurs).
 */
export default function ProfilPage() {
  const { recharger } = useDroits();
  const [profil, setProfil] = useState<Profil | null>(null);
  const [nom, setNom] = useState("");
  const [enregistrement, setEnregistrement] = useState(false);
  const [fermeture, setFermeture] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      const res = await fetch("/api/me/profil");
      if (!res.ok) throw new Error();
      const p: Profil = await res.json();
      setProfil(p);
      setNom(p.nom);
    } catch {
      toast.error("Impossible de charger votre profil.");
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const enregistrerNom = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnregistrement(true);
    try {
      const res = await fetch("/api/me/profil", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Enregistrement impossible.");
      toast.success("Nom enregistré.");
      setProfil((p) => (p ? { ...p, nom: data.nom } : p));
      recharger(); // nom à jour dans le menu
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Enregistrement impossible.");
    } finally {
      setEnregistrement(false);
    }
  };

  const fermer = async (corps: { action: "fermer"; id: string } | { action: "fermer-autres" }) => {
    setFermeture(corps.action === "fermer" ? corps.id : "autres");
    try {
      const res = await fetch("/api/me/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corps),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Déconnexion impossible.");
      toast.success(corps.action === "fermer" ? "Appareil déconnecté." : `${data.fermees ?? 0} autre(s) appareil(s) déconnecté(s).`);
      await charger();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Déconnexion impossible.");
    } finally {
      setFermeture(null);
    }
  };

  if (!profil) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 animate-pulse">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-40 bg-gray-200 rounded-lg" />
        ))}
      </div>
    );
  }

  const autres = profil.sessions.filter((s) => !s.courante);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-3">
          <UserRound className="h-7 w-7 text-blue-700" />
          Mon profil
        </h1>
        <p className="text-gray-500 mt-1 text-sm">Votre compte, vos connexions et vos appareils.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mon compte</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={enregistrerNom} className="space-y-2">
            <Label htmlFor="nom">Nom</Label>
            <div className="flex gap-2">
              <Input id="nom" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={100} required />
              <Button type="submit" disabled={enregistrement || nom.trim() === profil.nom || nom.trim().length < 2}>
                {enregistrement ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span className="ml-2 max-sm:hidden">Enregistrer</span>
              </Button>
            </div>
          </form>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <div>
              <dt className="text-muted-foreground">E-mail (identifiant de connexion)</dt>
              <dd className="font-medium break-all">{profil.email}</dd>
              <dd className="text-xs text-muted-foreground">À changer : voyez avec l&apos;administrateur.</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Rôle</dt>
              <dd className="font-medium">{profil.role}</dd>
            </div>
            {profil.departements.length > 0 && (
              <div>
                <dt className="text-muted-foreground">Départements</dt>
                <dd className="font-medium">{profil.departements.join(", ")}</dd>
              </div>
            )}
            <div>
              <dt className="text-muted-foreground">Compte créé le</dt>
              <dd className="font-medium">{dateHeure(profil.createdAt)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-4 w-4" /> Connexions
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-muted-foreground">Dernière connexion</p>
              <p className="font-medium">{dateHeure(profil.derniereConnexion)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Connexion précédente</p>
              <p className="font-medium">{dateHeure(profil.connexionPrecedente)}</p>
            </div>
          </div>
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
            Une connexion que vous ne reconnaissez pas ? Changez votre mot de passe : tous vos autres appareils seront déconnectés.
          </p>
          <p className="text-xs text-muted-foreground">
            {profil.sessionSansExpiration
              ? "Compte sans expiration : vous restez connecté un an, renouvelé à chaque utilisation."
              : "Vous restez connecté tant que vous utilisez l'application ; après 7 jours sans venir, il faudra vous reconnecter."}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Laptop className="h-4 w-4" /> Appareils connectés
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y rounded-md border">
            {profil.sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium flex items-center gap-2">
                    {s.appareil}
                    {s.courante && <Badge variant="secondary" className="text-[10px]">Cet appareil</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Connecté le {dateHeure(s.creeLe)} · dernière activité {dateHeure(s.derniereActivite)}
                    {s.ip ? ` · ${s.ip}` : ""}
                  </p>
                </div>
                {!s.courante && (
                  <Button variant="ghost" size="sm" disabled={fermeture !== null} onClick={() => void fermer({ action: "fermer", id: s.id })}>
                    {fermeture === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                    <span className="ml-1 max-sm:hidden">Déconnecter</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {autres.length > 0 && (
            <Button variant="outline" size="sm" disabled={fermeture !== null} onClick={() => void fermer({ action: "fermer-autres" })}>
              {fermeture === "autres" && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Déconnecter tous mes autres appareils
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <KeyRound className="h-4 w-4" /> Mot de passe
          </CardTitle>
        </CardHeader>
        <CardContent className="max-w-md">
          <FormulaireMotDePasse apres={() => void charger()} />
        </CardContent>
      </Card>
    </div>
  );
}
