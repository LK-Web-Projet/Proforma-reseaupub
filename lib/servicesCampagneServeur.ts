import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { normaliserNomCampagne, NOM_CAMPAGNE_MAX, NOM_CAMPAGNE_MIN, SERVICES_CAMPAGNE_MAX } from "@/lib/campagneProforma";

type Db = Prisma.TransactionClient;

const serviceSchema = z.object({
  nom: z.string().transform(normaliserNomCampagne).pipe(z.string().min(2, "Le nom du service est requis.").max(80, "80 caractères au plus.")),
  description: z.string().trim().max(300).optional().nullable().transform((v) => v || null),
  ordre: z.coerce.number().int().min(0).max(9999).optional(),
});

/** Lit et vérifie le corps d'un ajout ou d'une modification de service. */
export async function lireServiceCampagne(request: Request) {
  const validation = serviceSchema.safeParse(await request.json().catch(() => null));
  if (!validation.success) {
    return NextResponse.json({ error: validation.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
  }
  return validation.data;
}

export function reponseDoublonService(error: unknown): NextResponse | null {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return NextResponse.json({ error: "Un service porte déjà ce nom." }, { status: 409 });
  }
  return null;
}

/**
 * Nom et services de campagne envoyés avec une proforma (validation ou correction). `undefined` =
 * non envoyé (rien ne change). Renvoie un message de refus, ou les valeurs à enregistrer.
 */
export async function verifierCampagneProforma(
  db: Db,
  invoiceId: string,
  saisie: { nomCampagne?: string | null; servicesCampagneIds?: string[] },
  validationEnCours: boolean
): Promise<
  | { refus: string }
  | {
      nom: string | null;
      serviceIds: string[];
      nomChange: boolean;
      servicesChangent: boolean;
      avant: { nom: string | null; services: string[] };
      apres: { nom: string | null; services: string[] };
    }
> {
  const actuelle = await db.invoice.findUnique({
    where: { id: invoiceId },
    select: { nomCampagne: true, servicesCampagne: { select: { service: { select: { id: true, nom: true, ordre: true } } } } },
  });
  if (!actuelle) return { refus: "Proforma introuvable." };
  const servicesAvant = actuelle.servicesCampagne.map((s) => s.service).sort((a, b) => a.ordre - b.ordre);

  const nomEnvoye = saisie.nomCampagne === undefined || saisie.nomCampagne === null ? undefined : normaliserNomCampagne(saisie.nomCampagne);
  if (nomEnvoye !== undefined) {
    if (nomEnvoye.length < NOM_CAMPAGNE_MIN) return { refus: "Le nom de la campagne est obligatoire (3 caractères au moins)." };
    if (nomEnvoye.length > NOM_CAMPAGNE_MAX) return { refus: `Le nom de la campagne fait ${NOM_CAMPAGNE_MAX} caractères au plus.` };
  }
  const nom = nomEnvoye ?? actuelle.nomCampagne;

  let serviceIds = servicesAvant.map((s) => s.id);
  let servicesApres = servicesAvant;
  if (saisie.servicesCampagneIds !== undefined) {
    const ids = Array.from(new Set(saisie.servicesCampagneIds.filter(Boolean)));
    if (ids.length === 0) return { refus: "Choisissez au moins un service pour la campagne." };
    if (ids.length > SERVICES_CAMPAGNE_MAX) return { refus: `${SERVICES_CAMPAGNE_MAX} services au plus par campagne.` };
    const trouves = await db.serviceCampagne.findMany({ where: { id: { in: ids } }, select: { id: true, nom: true, ordre: true, actif: true } });
    if (trouves.length !== ids.length) return { refus: "Un des services choisis n'existe plus : rechargez la page." };
    // Un service désactivé n'est plus proposé, sauf s'il était déjà sur la proforma.
    const inactif = trouves.find((s) => !s.actif && !servicesAvant.some((a) => a.id === s.id));
    if (inactif) return { refus: `Le service « ${inactif.nom} » est désactivé : choisissez-en un autre.` };
    serviceIds = ids;
    servicesApres = trouves.sort((a, b) => a.ordre - b.ordre);
  }

  if (validationEnCours && (!nom || serviceIds.length === 0)) {
    return { refus: "Pour valider la proforma, indiquez le nom de la campagne et au moins un service." };
  }
  const nomsAvant = servicesAvant.map((s) => s.nom);
  const nomsApres = servicesApres.map((s) => s.nom);
  return {
    nom,
    serviceIds,
    nomChange: nom !== actuelle.nomCampagne,
    servicesChangent: [...nomsAvant].sort().join("|") !== [...nomsApres].sort().join("|"),
    avant: { nom: actuelle.nomCampagne, services: nomsAvant },
    apres: { nom, services: nomsApres },
  };
}
