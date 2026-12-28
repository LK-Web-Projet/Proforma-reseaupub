"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";

/** Retour après connexion : seulement un chemin interne (pas d'adresse d'un autre site). */
function retourSur(retour: string | null): string {
  return retour && retour.startsWith("/") && !retour.startsWith("//") ? retour : "/";
}

/** Connexion par e-mail et mot de passe (POST /api/auth/connexion). */
export default function FormulaireConnexion() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [voir, setVoir] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const soumettre = async (e: React.FormEvent) => {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      const res = await fetch("/api/auth/connexion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, motDePasse }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErreur(typeof data.error === "string" ? data.error : "Connexion impossible. Réessayez.");
        return;
      }
      // Rechargement complet : toutes les données repartent avec la nouvelle session.
      window.location.assign(data.doitChangerMotDePasse ? "/changer-mot-de-passe" : retourSur(params.get("retour")));
    } catch {
      setErreur("Connexion impossible : vérifiez votre accès à internet.");
    } finally {
      setEnvoi(false);
    }
  };

  const champ =
    "w-full h-11 px-3 bg-white border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-[#ef0b53] focus:ring-2 focus:ring-[#ef0b53]/20";

  return (
    <form onSubmit={soumettre} className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="email" className="text-sm font-medium text-gray-700">E-mail</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={champ} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="mot-de-passe" className="text-sm font-medium text-gray-700">Mot de passe</label>
        <div className="relative">
          <input
            id="mot-de-passe"
            type={voir ? "text" : "password"}
            autoComplete="current-password"
            required
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
            className={`${champ} pr-11`}
          />
          <button
            type="button"
            onClick={() => setVoir((v) => !v)}
            className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-gray-400 hover:text-gray-600"
            aria-label={voir ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          >
            {voir ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>
      {erreur && <p role="alert" className="text-sm text-red-600">{erreur}</p>}
      <button
        type="submit"
        disabled={envoi}
        className="w-full h-11 bg-[#ef0b53] hover:bg-[#b01044] disabled:opacity-60 text-white font-semibold rounded-lg shadow-md shadow-[#ef0b53]/20 transition-all duration-200 text-sm flex items-center justify-center gap-2"
      >
        {envoi && <Loader2 className="w-4 h-4 animate-spin" />}
        Se connecter
      </button>
      <p className="text-center text-xs text-gray-400">Mot de passe oublié ? Demandez-en un provisoire à l&apos;administrateur.</p>
    </form>
  );
}
