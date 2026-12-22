"use client";

import { TableauDeBordCommercial } from "@/components/crm/TableauDeBordCommercial";

/** Tableau de bord commercial : page d'accueil des commerciaux qui n'ont pas le tableau de bord général. */
export default function TableauDeBordCommercialPage() {
  return (
    <div className="container mx-auto py-8">
      <TableauDeBordCommercial />
    </div>
  );
}
