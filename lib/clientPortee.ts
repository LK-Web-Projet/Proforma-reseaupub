import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { peut, type DroitsServeur } from "@/lib/authz";
import { filtrePorteeProformas } from "@/lib/proformaPortee";
import { filtreCommercialDuCompte } from "@/lib/commercialDuCompte";

/**
 * Portée des clients et prospects : sans le droit « Voir tous les clients et prospects », un commercial
 * voit ceux dont il est le commercial attitré (relié à son compte), ceux qu'il a créés, ceux qui
 * n'ont pas encore de commercial, et ceux d'une proforma qu'il voit. Renvoie le filtre Prisma à ajouter,
 * ou null si l'utilisateur voit tout.
 * La liste des noms reste proposée dans le formulaire de proforma (choisir un client existant plutôt que
 * créer un doublon) : la portée protège la fiche, son suivi et la liste de la page Clients.
 */
export function filtrePorteeClients(droits: DroitsServeur): Prisma.ClientWhereInput | null {
  if (peut(droits, "client.voirTout")) return null;
  const proformas = filtrePorteeProformas(droits);
  return {
    OR: [
      { responsable: filtreCommercialDuCompte(droits) },
      { createdById: droits.userId },
      { responsableId: null },
      ...(proformas ? [{ factures: { some: proformas } }] : []),
    ],
  };
}

/** Vrai si le client `clientId` est dans la portée de l'utilisateur. */
export async function clientDansPortee(db: Prisma.TransactionClient, droits: DroitsServeur, clientId: string): Promise<boolean> {
  const filtre = filtrePorteeClients(droits);
  if (!filtre) return true;
  return (await db.client.count({ where: { AND: [{ id: clientId }, filtre] } })) > 0;
}

/** Réponse 403 si le client est hors de la portée de l'utilisateur, sinon null. */
export async function refusClientHorsPortee(droits: DroitsServeur, clientId: string): Promise<NextResponse | null> {
  if (await clientDansPortee(prisma, droits, clientId)) return null;
  return NextResponse.json(
    { error: "Ce client n'est pas dans votre portée (vous voyez ceux dont vous êtes le commercial attitré)." },
    { status: 403 }
  );
}
