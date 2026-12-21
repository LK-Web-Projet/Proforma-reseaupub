import { Prisma } from "@prisma/client";
import { z } from "zod";
import { journaliserFicheClient } from "@/lib/ficheClientHistorique";

/**
 * Parcours des personnes à contacter (CRM, étape 2). Une personne qui quitte un client n'est pas effacée :
 * elle devient « ancien contact » avec ses échanges. Si elle part chez un autre client (un directeur qui
 * change d'entreprise), une nouvelle fiche contact y est créée et reliée à l'ancienne : on retrouve son
 * parcours des deux côtés. Supprimer pour de bon (erreur de saisie) demande un droit à part.
 * Chaque mouvement s'inscrit dans l'historique de la fiche du ou des clients concernés.
 */

type Db = Prisma.TransactionClient;

export class RefusContact extends Error {}

export interface AuteurContact {
  email?: string | null;
  nom?: string | null;
}

const jour = (d: Date) => d.toLocaleDateString("fr-FR", { timeZone: "Africa/Porto-Novo" });
const libelle = (c: { nom: string; fonction: string | null }) => (c.fonction ? `${c.nom} (${c.fonction})` : c.nom);

export const schemaDepartContact = z.object({
  quitteLe: z
    .string()
    .nullish()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Date de départ invalide.")
    .transform((v) => (v ? new Date(v) : new Date())),
  motif: z
    .string()
    .max(300, "Motif : 300 caractères au plus.")
    .nullish()
    .transform((v) => v?.trim() || null),
  /** Client où la personne travaille désormais (facultatif). */
  versClientId: z
    .string()
    .nullish()
    .transform((v) => v?.trim() || null),
  nouvelleFonction: z
    .string()
    .max(120)
    .nullish()
    .transform((v) => v?.trim() || null),
  /** Reprendre son téléphone (souvent son portable) et son e-mail (souvent celui de l'ancienne entreprise). */
  garderTelephone: z.boolean().default(true),
  garderEmail: z.boolean().default(false),
});

export type DepartContact = z.infer<typeof schemaDepartContact>;

/** Si le contact principal part, le premier contact actif restant le devient. */
async function assurerPrincipal(db: Db, clientId: string) {
  const actifs = await db.contactClient.findMany({ where: { clientId, actif: true }, orderBy: { ordre: "asc" }, select: { id: true, principal: true } });
  if (actifs.length > 0 && !actifs.some((c) => c.principal)) await db.contactClient.update({ where: { id: actifs[0].id }, data: { principal: true } });
}

/**
 * La personne ne fait plus partie de ce client (date, motif). Avec `versClientId`, elle est ajoutée aux
 * contacts de ce client-là (nouvelle fonction, téléphone et e-mail repris au choix), reliée à l'ancienne fiche.
 */
export async function departContact(db: Db, contactId: string, d: DepartContact, auteur: AuteurContact = {}) {
  const c = await db.contactClient.findUnique({
    where: { id: contactId },
    select: { id: true, clientId: true, nom: true, fonction: true, telephone: true, email: true, actif: true, client: { select: { nom: true } } },
  });
  if (!c) throw new RefusContact("Contact introuvable.");
  if (!c.actif) throw new RefusContact("Ce contact a déjà quitté ce client.");
  if (d.quitteLe.getTime() > Date.now() + 86_400_000) throw new RefusContact("La date de départ ne peut pas être dans le futur.");

  let cible: { id: string; nom: string } | null = null;
  if (d.versClientId) {
    if (d.versClientId === c.clientId) throw new RefusContact("Choisissez un autre client que celui qu'il quitte.");
    cible = await db.client.findUnique({ where: { id: d.versClientId }, select: { id: true, nom: true } });
    if (!cible) throw new RefusContact("Le client d'arrivée n'existe pas.");
  }

  const ancien = await db.contactClient.update({
    where: { id: c.id },
    data: { actif: false, principal: false, quitteLe: d.quitteLe, motifDepart: d.motif ?? (cible ? `Parti chez ${cible.nom}` : null) },
  });
  await assurerPrincipal(db, c.clientId);

  let nouveau = null;
  if (cible) {
    const [dernier, nbActifs] = await Promise.all([
      db.contactClient.findFirst({ where: { clientId: cible.id }, orderBy: { ordre: "desc" }, select: { ordre: true } }),
      db.contactClient.count({ where: { clientId: cible.id, actif: true } }),
    ]);
    nouveau = await db.contactClient.create({
      data: {
        clientId: cible.id,
        nom: c.nom,
        fonction: d.nouvelleFonction,
        telephone: d.garderTelephone ? c.telephone : null,
        email: d.garderEmail ? c.email : null,
        principal: nbActifs === 0,
        ordre: (dernier?.ordre ?? 0) + 1,
        precedentId: c.id,
      },
    });
  }

  const trace = { source: "SAISIE" as const, auteurEmail: auteur.email, auteurNom: auteur.nom };
  await journaliserFicheClient(
    db,
    c.clientId,
    [{ champ: "contact", ancienneValeur: libelle(c), nouvelleValeur: `A quitté le ${jour(d.quitteLe)}${cible ? ` — désormais chez ${cible.nom}` : ""}${d.motif ? ` (${d.motif})` : ""}` }],
    trace
  );
  if (cible && nouveau) {
    await journaliserFicheClient(
      db,
      cible.id,
      [{ champ: "contact", ancienneValeur: null, nouvelleValeur: `${libelle(nouveau)} — arrivé(e) de ${c.client.nom}` }],
      trace
    );
  }
  return { ancien, nouveau };
}

/** Un ancien contact revient (ou a été marqué parti par erreur). */
export async function reactiverContact(db: Db, contactId: string, auteur: AuteurContact = {}) {
  const c = await db.contactClient.findUnique({ where: { id: contactId }, select: { id: true, clientId: true, nom: true, fonction: true, actif: true } });
  if (!c) throw new RefusContact("Contact introuvable.");
  if (c.actif) throw new RefusContact("Ce contact fait déjà partie de ce client.");
  const contact = await db.contactClient.update({ where: { id: c.id }, data: { actif: true, quitteLe: null, motifDepart: null } });
  await assurerPrincipal(db, c.clientId);
  await journaliserFicheClient(db, c.clientId, [{ champ: "contact", ancienneValeur: null, nouvelleValeur: `${libelle(c)} — de nouveau contact` }], {
    source: "SAISIE",
    auteurEmail: auteur.email,
    auteurNom: auteur.nom,
  });
  return contact;
}

/**
 * Efface un contact (droit vérifié par la route). Ses échanges restent sur la fiche, sans nom de contact ;
 * sa suite chez un autre client, s'il en a une, perd simplement le lien vers lui.
 */
export async function supprimerContact(db: Db, contactId: string, auteur: AuteurContact = {}) {
  const c = await db.contactClient.findUnique({ where: { id: contactId }, select: { id: true, clientId: true, nom: true, fonction: true, actif: true } });
  if (!c) throw new RefusContact("Contact introuvable.");
  await db.contactClient.delete({ where: { id: c.id } });
  if (c.actif) await assurerPrincipal(db, c.clientId);
  await journaliserFicheClient(db, c.clientId, [{ champ: "contact", ancienneValeur: libelle(c), nouvelleValeur: "Supprimé" }], {
    source: "SAISIE",
    auteurEmail: auteur.email,
    auteurNom: auteur.nom,
  });
}
