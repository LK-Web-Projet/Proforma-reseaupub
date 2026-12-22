import { Prisma, type PrismaClient } from "@prisma/client";
import { etapeProuvee, LIBELLES_ETAPE, type EtapeClient } from "@/lib/crmEtapes";
import { changerEtapeClient, faitsClient, reglagesCrm } from "@/lib/crmEtapesServeur";
import {
  CHAMPS_FUSION,
  etapeApresFusion,
  LIBELLES_CHAMP_FUSION,
  remarquesFusionnees,
  valeursFusionnees,
  type ChampFusion,
  type ChoixFusion,
  type FicheFusion,
} from "@/lib/crmFusion";
import { libelleTypeClient, resumeEcheancier, lireEcheancierHabituel } from "@/lib/ficheClient";
import { libelleOrigine } from "@/lib/crmEtapes";
import { journaliserFicheClient } from "@/lib/ficheClientHistorique";

type Db = Prisma.TransactionClient | PrismaClient;

/** Refus compréhensible (affiché tel quel). */
export class RefusFusion extends Error {}

const SELECT_FICHE = {
  id: true,
  nom: true,
  type: true,
  telephone: true,
  email: true,
  adresse: true,
  ville: true,
  secteur: true,
  ifu: true,
  rccm: true,
  origine: true,
  potentiel: true,
  besoin: true,
  responsableId: true,
  echeancierHabituel: true,
  remarques: true,
  statut: true,
  createdAt: true,
  responsable: { select: { id: true, nom: true, prenom: true } },
  etiquettes: { select: { id: true, nom: true, couleur: true } },
  _count: { select: { factures: true, activites: true, contacts: true, etapesHistorique: true, ficheHistorique: true } },
} satisfies Prisma.ClientSelect;

type FicheLue = Prisma.ClientGetPayload<{ select: typeof SELECT_FICHE }>;

const versFiche = (c: FicheLue): FicheFusion => ({
  ...Object.fromEntries(CHAMPS_FUSION.map((k) => [k, k === "potentiel" ? (c.potentiel === null ? null : Number(c.potentiel)) : (c as Record<string, unknown>)[k]])),
  remarques: c.remarques,
});

/** Les deux fiches côte à côte, avec ce qui serait déplacé (pour l'écran de fusion). */
export async function apercuFusion(db: Db, aId: string, bId: string) {
  if (aId === bId) throw new RefusFusion("Choisissez deux fiches différentes.");
  const [a, b] = await Promise.all([
    db.client.findUnique({ where: { id: aId }, select: SELECT_FICHE }),
    db.client.findUnique({ where: { id: bId }, select: SELECT_FICHE }),
  ]);
  if (!a || !b) throw new RefusFusion("Une des deux fiches n'existe plus.");
  const ventes = async (id: string) => (await faitsClient(db, id)).nbVentes;
  const [ventesA, ventesB] = await Promise.all([ventes(a.id), ventes(b.id)]);
  const fiche = (c: FicheLue, nbVentes: number) => ({
    ...versFiche(c),
    id: c.id,
    statut: c.statut,
    createdAt: c.createdAt,
    responsable: c.responsable,
    etiquettes: c.etiquettes,
    compte: { proformas: c._count.factures, ventes: nbVentes, activites: c._count.activites, contacts: c._count.contacts },
  });
  return { a: fiche(a, ventesA), b: fiche(b, ventesB) };
}

const texteValeur = (champ: ChampFusion, v: unknown, commerciaux: Map<string, string>): string | null => {
  if (v === null || v === undefined || v === "") return null;
  switch (champ) {
    case "type":
      return libelleTypeClient(v as string) ?? String(v);
    case "origine":
      return libelleOrigine(v as string);
    case "responsableId":
      return commerciaux.get(v as string) ?? null;
    case "echeancierHabituel": {
      const e = lireEcheancierHabituel(v);
      return e ? resumeEcheancier(e) : null;
    }
    case "potentiel":
      return `${Number(v).toLocaleString("fr-FR")} FCFA`;
    default:
      return String(v);
  }
};

/**
 * Fusionne `absorbeId` dans `gardeId` : ses proformas, activités, personnes à contacter (anciens compris),
 * historiques et étiquettes passent sur la fiche gardée ; les champs prennent la valeur choisie (par
 * défaut celle de la fiche gardée, ou l'autre si elle est vide) ; les remarques s'ajoutent ; l'étape est
 * la plus avancée (jamais en dessous de ce que prouvent les proformas). La fiche absorbée disparaît, mais
 * son identifiant et son nom sont gardés (ClientFusion) : les anciens liens et l'application des campagnes
 * retombent sur la fiche gardée. Tout se fait dans la transaction reçue.
 */
export async function fusionnerClients(
  db: Prisma.TransactionClient,
  gardeId: string,
  absorbeId: string,
  choix: ChoixFusion,
  auteur: { email?: string | null; nom?: string | null } = {}
) {
  if (gardeId === absorbeId) throw new RefusFusion("Choisissez deux fiches différentes.");
  const [garde, absorbe] = await Promise.all([
    db.client.findUnique({ where: { id: gardeId }, select: SELECT_FICHE }),
    db.client.findUnique({ where: { id: absorbeId }, select: SELECT_FICHE }),
  ]);
  if (!garde || !absorbe) throw new RefusFusion("Une des deux fiches n'existe plus (déjà fusionnée ou supprimée ?).");

  const ficheG = versFiche(garde);
  const ficheA = versFiche(absorbe);
  const valeurs = valeursFusionnees(ficheG, ficheA, choix);
  const remarques = remarquesFusionnees(garde.remarques, absorbe.remarques, absorbe.nom);

  // ─── Déplacer tout ce qui appartient à la fiche absorbée ──────────────────────────────────
  const aUnPrincipal = (await db.contactClient.count({ where: { clientId: garde.id, actif: true, principal: true } })) > 0;
  const dernierOrdre = (await db.contactClient.findFirst({ where: { clientId: garde.id }, orderBy: { ordre: "desc" }, select: { ordre: true } }))?.ordre ?? 0;
  const contacts = await db.contactClient.updateMany({
    where: { clientId: absorbe.id },
    data: { clientId: garde.id, ordre: { increment: dernierOrdre }, ...(aUnPrincipal ? { principal: false } : {}) },
  });
  const proformas = await db.invoice.updateMany({ where: { clientId: absorbe.id }, data: { clientId: garde.id } });
  const activites = await db.activiteCommerciale.updateMany({ where: { clientId: absorbe.id }, data: { clientId: garde.id } });
  await db.clientEtapeHistorique.updateMany({ where: { clientId: absorbe.id }, data: { clientId: garde.id } });
  await db.clientFicheHistorique.updateMany({ where: { clientId: absorbe.id }, data: { clientId: garde.id } });
  // Fusions plus anciennes : la fiche absorbée en avait peut-être déjà absorbé d'autres.
  await db.clientFusion.updateMany({ where: { clientId: absorbe.id }, data: { clientId: garde.id } });
  const nouvellesEtiquettes = absorbe.etiquettes.filter((e) => !garde.etiquettes.some((x) => x.id === e.id));

  await db.clientFusion.create({
    data: {
      clientId: garde.id,
      ancienId: absorbe.id,
      ancienNom: absorbe.nom,
      donnees: JSON.parse(
        JSON.stringify({
          ...ficheA,
          statut: absorbe.statut,
          createdAt: absorbe.createdAt,
          responsable: absorbe.responsable,
          etiquettes: absorbe.etiquettes.map((e) => e.nom),
          deplaces: { proformas: proformas.count, activites: activites.count, contacts: contacts.count },
        })
      ) as Prisma.InputJsonValue,
      auteurEmail: auteur.email?.toLowerCase() ?? null,
      auteurNom: auteur.nom ?? null,
    },
  });
  // Plus rien ne la référence : elle peut disparaître (son nom et son IFU deviennent libres).
  await db.client.delete({ where: { id: absorbe.id } });

  await db.client.update({
    where: { id: garde.id },
    data: {
      nom: valeurs.nom as string,
      type: (valeurs.type as Prisma.ClientUpdateInput["type"]) ?? null,
      telephone: (valeurs.telephone as string | null) ?? null,
      email: (valeurs.email as string | null) ?? null,
      adresse: (valeurs.adresse as string | null) ?? null,
      ville: (valeurs.ville as string | null) ?? null,
      secteur: (valeurs.secteur as string | null) ?? null,
      ifu: (valeurs.ifu as string | null) ?? null,
      rccm: (valeurs.rccm as string | null) ?? null,
      origine: (valeurs.origine as Prisma.ClientUpdateInput["origine"]) ?? null,
      potentiel: valeurs.potentiel === null ? null : new Prisma.Decimal(valeurs.potentiel as number),
      besoin: (valeurs.besoin as string | null) ?? null,
      responsable: valeurs.responsableId ? { connect: { id: valeurs.responsableId as string } } : { disconnect: true },
      echeancierHabituel: valeurs.echeancierHabituel === null ? Prisma.DbNull : (valeurs.echeancierHabituel as Prisma.InputJsonValue),
      remarques,
      ...(nouvellesEtiquettes.length ? { etiquettes: { connect: nouvellesEtiquettes.map((e) => ({ id: e.id })) } } : {}),
    },
  });

  // ─── Étape : la plus avancée, prouvée par les proformas réunies ───────────────────────────
  const [faits, reglages] = await Promise.all([faitsClient(db, garde.id), reglagesCrm(db)]);
  const etape = etapeApresFusion(garde.statut as EtapeClient, absorbe.statut as EtapeClient, etapeProuvee(faits, reglages.seuilFidelisation));
  if (etape !== garde.statut) {
    await changerEtapeClient(db, garde.id, etape, {
      automatique: true,
      motif: `Fusion avec la fiche « ${absorbe.nom} » (qui était « ${LIBELLES_ETAPE[absorbe.statut as EtapeClient]} »)`,
      auteur,
    });
  }

  // ─── Historique de la fiche gardée ────────────────────────────────────────────────────────
  const commerciaux = new Map<string, string>(
    [garde.responsable, absorbe.responsable].filter((g): g is NonNullable<typeof g> => !!g).map((g) => [g.id, `${g.nom} ${g.prenom}`.trim()])
  );
  const changements = CHAMPS_FUSION.filter((c) => JSON.stringify(ficheG[c] ?? null) !== JSON.stringify(valeurs[c] ?? null)).map((c) => ({
    champ: c === "responsableId" ? "responsable" : c,
    ancienneValeur: texteValeur(c, ficheG[c], commerciaux),
    nouvelleValeur: texteValeur(c, valeurs[c], commerciaux),
  }));
  if ((garde.remarques ?? null) !== remarques) changements.push({ champ: "remarques", ancienneValeur: garde.remarques, nouvelleValeur: remarques });
  await journaliserFicheClient(
    db,
    garde.id,
    [
      {
        champ: "fusion",
        ancienneValeur: absorbe.nom,
        nouvelleValeur: `Fiche « ${absorbe.nom} » fusionnée ici : ${proformas.count} proforma(s), ${activites.count} activité(s), ${contacts.count} contact(s)${nouvellesEtiquettes.length ? `, ${nouvellesEtiquettes.length} étiquette(s)` : ""}.`,
      },
      ...changements,
    ],
    { source: "FUSION", auteurEmail: auteur.email, auteurNom: auteur.nom }
  );

  return {
    clientId: garde.id,
    nom: valeurs.nom as string,
    etape,
    deplaces: { proformas: proformas.count, activites: activites.count, contacts: contacts.count, etiquettes: nouvellesEtiquettes.length },
    champsRepris: changements.map((c) => LIBELLES_CHAMP_FUSION[c.champ as ChampFusion] ?? c.champ),
  };
}
