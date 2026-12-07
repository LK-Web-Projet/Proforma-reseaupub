"use client";

import FactureForm from "@/components/FactureForm";
import { useDroits } from "@/components/DroitsProvider";

export default function NewFacturePage() {
  const { peut, charge } = useDroits();
  if (charge && !peut("proforma.creer")) {
    return (
      <div className="max-w-6xl mx-auto text-center py-20 text-muted-foreground">
        Votre rôle n&apos;a pas le droit de créer une proforma.
      </div>
    );
  }
  return (
    // Toute la largeur de l'écran : les lignes de produits ont la place de s'afficher en entier.
    <div className="w-full">
      {charge && <FactureForm />}
    </div>
  );
}
