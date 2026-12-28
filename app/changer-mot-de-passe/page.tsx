"use client";

import { KeyRound } from "lucide-react";
import FormulaireMotDePasse from "@/components/auth/FormulaireMotDePasse";
import BoutonDeconnexion from "@/components/auth/BoutonDeconnexion";

/**
 * Mot de passe provisoire (donné par l'administrateur) : à changer avant d'aller plus loin. Le
 * middleware renvoie ici tant que ce n'est pas fait.
 */
export default function ChangerMotDePassePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
      <div className="w-full max-w-[400px] space-y-6 rounded-2xl bg-white p-6 shadow-sm border border-gray-100">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="p-3 rounded-full bg-[#ef0b53]/10 text-[#ef0b53]">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">Choisissez votre mot de passe</h1>
          <p className="text-sm text-gray-500">Votre mot de passe actuel est provisoire. Remplacez-le par un mot de passe que vous seul connaissez.</p>
        </div>
        <FormulaireMotDePasse apres={() => window.location.assign("/")} />
        <BoutonDeconnexion className="w-full text-center text-sm text-gray-500 hover:text-gray-700" />
      </div>
    </div>
  );
}
