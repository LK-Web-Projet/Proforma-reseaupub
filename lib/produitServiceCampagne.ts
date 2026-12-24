import { Prisma } from "@prisma/client";
import { z } from "zod";

type Db = Prisma.TransactionClient | typeof import("@/lib/prisma").default;

/**
 * Service CampTrack d'un produit (docs/plan-campagnes-camptrack.md, étape 1). Envoyé par la page
 * Produits : identifiant du service, null pour retirer le lien, absent pour ne rien changer.
 */
export const serviceCampagneIdSchema = z.string().trim().min(1).nullable().optional();

/** Ce que les routes des produits renvoient du service relié. */
export const SELECT_SERVICE_PRODUIT = { select: { id: true, nom: true, actif: true } } as const;

/**
 * Vérifie le service choisi pour un produit. Un service retiré de CampTrack (inactif) n'est plus
 * proposé, sauf s'il est déjà celui du produit. Renvoie un message de refus, ou null si tout va bien.
 */
export async function refusServiceProduit(
  db: Db,
  serviceCampagneId: string | null | undefined,
  produitId?: string
): Promise<string | null> {
  if (!serviceCampagneId) return null;
  const service = await db.serviceCampagne.findUnique({ where: { id: serviceCampagneId }, select: { nom: true, actif: true } });
  if (!service) return "Ce service n'existe plus : rechargez la page.";
  if (service.actif) return null;
  if (produitId) {
    const actuel = await db.produit.findUnique({ where: { id: produitId }, select: { serviceCampagneId: true } });
    if (actuel?.serviceCampagneId === serviceCampagneId) return null;
  }
  return `Le service « ${service.nom} » n'existe plus dans CampTrack : choisissez-en un autre.`;
}
