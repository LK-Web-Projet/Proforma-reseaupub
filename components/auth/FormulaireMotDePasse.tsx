"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Changement de son mot de passe (POST /api/auth/mot-de-passe). Les autres sessions sont coupées. */
export default function FormulaireMotDePasse({ apres }: { apres?: () => void }) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    setErreur(null);
    if (nouveau !== confirmation) {
      setErreur("Les deux nouveaux mots de passe ne sont pas identiques.");
      return;
    }
    setEnvoi(true);
    try {
      const res = await fetch("/api/auth/mot-de-passe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actuel, nouveau }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErreur(typeof data.error === "string" ? data.error : "Changement impossible. Réessayez.");
        return;
      }
      toast.success("Mot de passe changé. Vos autres appareils sont déconnectés.");
      setActuel("");
      setNouveau("");
      setConfirmation("");
      apres?.();
    } catch {
      setErreur("Changement impossible : vérifiez votre accès à internet.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form onSubmit={soumettre} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="mdp-actuel">Mot de passe actuel</Label>
        <Input id="mdp-actuel" type="password" autoComplete="current-password" required value={actuel} onChange={(e) => setActuel(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="mdp-nouveau">Nouveau mot de passe (8 caractères au moins)</Label>
        <Input id="mdp-nouveau" type="password" autoComplete="new-password" required minLength={8} value={nouveau} onChange={(e) => setNouveau(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="mdp-confirmation">Nouveau mot de passe, encore une fois</Label>
        <Input id="mdp-confirmation" type="password" autoComplete="new-password" required value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
      </div>
      {erreur && <p role="alert" className="text-sm text-red-600">{erreur}</p>}
      <Button type="submit" disabled={envoi} className="w-full">
        {envoi && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
        Changer le mot de passe
      </Button>
    </form>
  );
}
