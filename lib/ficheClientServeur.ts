import { Prisma } from "@prisma/client";
import { lireEcheancierHabituel, libelleTypeClient, resumeEcheancier, type FicheClient } from "@/lib/ficheClient";
import { libelleOrigine } from "@/lib/crmEtapes";
import { differencesFicheClient, journaliserFicheClient, type ChampFicheClient } from "@/lib/ficheClientHistorique";
import { gestionnaireDuCompte, journaliserCreationClient, nomGestionnaire } from "@/lib/crmEtapesServeur";

/** Refus métier lors de l'enregistrement d'une fiche client (doublon de nom ou d'IFU) → 409. */
export class RefusFicheClient extends Error {}

/** Personnes à contacter actuelles (les anciens contacts se lisent à part). */
export const INCLURE_CONTACTS = { contacts: { where: { actif: true }, orderBy: { ordre: "asc" } } } satisfies Prisma.ClientInclude;

/** Qui enregistre la fiche (historique, créateur, commercial attitré par défaut). */
export interface TraceFicheClient {
  userId?: string | null;
  email?: string | null;
  nom?: string | null;
  /** Droit « Supprimer un contact » : un contact retiré sans aucun échange est alors effacé. */
  peutSupprimerContact?: boolean;
}

const montant = (n: unknown) => (n === null || n === undefined ? null : Number(n).toLocaleString("fr-FR"));

/** État lisible de la fiche, pour l'historique (seuls les champs présents dans `f`). */
async function ficheLisible(
  db: Prisma.TransactionClient,
  f: Partial<Omit<FicheClient, "echeancierHabituel" | "contacts" | "potentiel">> & {
    echeancierHabituel?: unknown;
    contacts?: { nom: string; fonction: string | null }[];
    potentiel?: unknown;
  }
): Promise<Partial<Record<ChampFicheClient, unknown>>> {
  // Un champ non envoyé vaut `undefined` : il ne compte pas (une valeur effacée vaut `null`).
  const r: Partial<Record<ChampFicheClient, unknown>> = {};
  for (const champ of ["nom", "secteur", "ifu", "rccm", "email", "telephone", "adresse", "ville", "remarques", "besoin"] as const) {
    if (f[champ] !== undefined) r[champ] = f[champ];
  }
  if (f.type !== undefined) r.type = libelleTypeClient(f.type);
  if (f.origine !== undefined) r.origine = libelleOrigine(f.origine);
  if (f.potentiel !== undefined) r.potentiel = montant(f.potentiel);
  if (f.echeancierHabituel !== undefined) {
    const e = lireEcheancierHabituel(f.echeancierHabituel);
    r.echeancierHabituel = e ? resumeEcheancier(e) : null;
  }
  if (f.contacts !== undefined) r.contacts = f.contacts.map((c) => (c.fonction ? `${c.nom} (${c.fonction})` : c.nom)).join(", ");
  if (f.responsableId !== undefined) {
    const g = f.responsableId ? await db.gestionnaire.findUnique({ where: { id: f.responsableId }, select: { nom: true, prenom: true } }) : null;
    r.responsable = nomGestionnaire(g);
  }
  return r;
}

/**
 * Enregistre la liste des personnes à contacter actuelles : un contact déjà enregistré (même identifiant,
 * même client) est modifié — les appels et rendez-vous qui le citent le gardent ; un nouveau est créé.
 * Un contact retiré de la liste devient « ancien contact » (il garde ses échanges) ; il n'est effacé que
 * s'il n'a aucun échange ni suite chez un autre client, et seulement avec le droit de supprimer un contact.
 * Les anciens contacts ne sont pas touchés.
 */
export async function remplacerContacts(
  db: Prisma.TransactionClient,
  clientId: string,
  contacts: FicheClient["contacts"],
  opts: { peutSupprimer?: boolean } = {}
) {
  const actuels = await db.contactClient.findMany({
    where: { clientId, actif: true },
    select: { id: true, _count: { select: { activites: true } }, suivant: { select: { id: true } } },
  });
  const existants = new Set(actuels.map((c) => c.id));
  const gardes = new Set(contacts.map((c) => c.id).filter((id): id is string => !!id && existants.has(id)));
  const retires = actuels.filter((c) => !gardes.has(c.id));
  const aEffacer = opts.peutSupprimer ? retires.filter((c) => c._count.activites === 0 && !c.suivant).map((c) => c.id) : [];
  const aArchiver = retires.map((c) => c.id).filter((id) => !aEffacer.includes(id));
  if (aEffacer.length > 0) await db.contactClient.deleteMany({ where: { id: { in: aEffacer } } });
  if (aArchiver.length > 0) {
    await db.contactClient.updateMany({
      where: { id: { in: aArchiver } },
      data: { actif: false, principal: false, quitteLe: new Date(), motifDepart: "Retiré de la fiche" },
    });
  }
  for (const [i, { id, ...c }] of contacts.entries()) {
    const data = { nom: c.nom, fonction: c.fonction, telephone: c.telephone, email: c.email, principal: c.principal, ordre: i + 1 };
    if (id && gardes.has(id)) await db.contactClient.update({ where: { id }, data });
    else await db.contactClient.create({ data: { ...data, clientId } });
  }
}

/**
 * Crée (id null) ou modifie une fiche client. Seuls les champs présents dans `fiche` changent ; la liste
 * des contacts, si elle est envoyée, remplace l'ancienne. Refuse un nom ou un IFU déjà pris par un autre
 * client (le nom sans tenir compte des majuscules), ou un commercial inconnu.
 * Création : étape Prospect (première ligne de l'historique des étapes), créateur, et commercial attitré
 * par défaut = celui qui crée la fiche s'il est dans la liste des commerciaux.
 * Modification : chaque champ changé est gardé dans l'historique de la fiche.
 * Le droit de changer le commercial attitré se vérifie dans la route.
 */
export async function enregistrerFicheClient(
  db: Prisma.TransactionClient,
  id: string | null,
  fiche: Partial<FicheClient>,
  trace: TraceFicheClient = {}
) {
  const autre = id ? { NOT: { id } } : {};

  if (fiche.nom !== undefined) {
    const actuel = id ? await db.client.findUnique({ where: { id }, select: { nom: true } }) : null;
    if (!actuel || actuel.nom.toLowerCase() !== fiche.nom.toLowerCase()) {
      const homonyme = await db.client.findFirst({ where: { nom: { equals: fiche.nom, mode: "insensitive" }, ...autre }, select: { nom: true } });
      if (homonyme) throw new RefusFicheClient(`Un client « ${homonyme.nom} » existe déjà.`);
    }
  }
  if (fiche.ifu) {
    const memeIfu = await db.client.findFirst({ where: { ifu: fiche.ifu, ...autre }, select: { nom: true } });
    if (memeIfu) throw new RefusFicheClient(`L'IFU ${fiche.ifu} est déjà celui du client « ${memeIfu.nom} ».`);
  }
  if (fiche.responsableId) {
    const g = await db.gestionnaire.findUnique({ where: { id: fiche.responsableId }, select: { id: true } });
    if (!g) throw new RefusFicheClient("Ce commercial n'existe pas (ou plus).");
  }

  const { contacts, echeancierHabituel, ...champs } = fiche;
  const data = {
    ...champs,
    ...(echeancierHabituel !== undefined ? { echeancierHabituel: echeancierHabituel ?? Prisma.DbNull } : {}),
  };

  const avant = id
    ? await db.client.findUniqueOrThrow({ where: { id }, include: INCLURE_CONTACTS })
    : null;

  let client;
  if (id) {
    client = await db.client.update({ where: { id }, data });
  } else {
    const responsableId = fiche.responsableId ?? (await gestionnaireDuCompte(db, trace));
    client = await db.client.create({
      data: { nom: fiche.nom ?? "", ...data, responsableId, createdById: trace.userId ?? null },
    });
    await journaliserCreationClient(db, client.id, trace);
  }

  if (contacts !== undefined) await remplacerContacts(db, client.id, contacts, { peutSupprimer: trace.peutSupprimerContact });

  if (avant) {
    const changements = differencesFicheClient(await ficheLisible(db, avant), await ficheLisible(db, fiche));
    await journaliserFicheClient(db, client.id, changements, { source: "SAISIE", auteurEmail: trace.email, auteurNom: trace.nom });
  }

  return db.client.findUniqueOrThrow({ where: { id: client.id }, include: INCLURE_CONTACTS });
}

/** Réponse d'erreur d'enregistrement : doublon → 409 avec le message, nom unique en base (course) → 409. */
export function messageRefusFiche(e: unknown): string | null {
  if (e instanceof RefusFicheClient) return e.message;
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    const cible = String((e.meta as { target?: unknown } | undefined)?.target ?? "");
    return cible.includes("ifu") ? "Cet IFU est déjà celui d'un autre client." : "Un client porte déjà ce nom.";
  }
  return null;
}
