"use client";

import { useState } from "react";

/** Se déconnecter (POST /api/auth/deconnexion), puis retour à la page de connexion. */
export async function seDeconnecter() {
  await fetch("/api/auth/deconnexion", { method: "POST" }).catch(() => null);
  window.location.assign("/sign-in");
}

export default function BoutonDeconnexion({ children, className }: { children?: React.ReactNode; className?: string }) {
  const [envoi, setEnvoi] = useState(false);
  return (
    <button
      type="button"
      disabled={envoi}
      className={className}
      onClick={() => {
        setEnvoi(true);
        void seDeconnecter();
      }}
    >
      {children ?? "Se déconnecter"}
    </button>
  );
}
