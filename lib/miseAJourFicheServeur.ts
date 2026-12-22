import prisma from "@/lib/prisma";
import { journaliserProforma, type AuteurHistorique } from "@/lib/proformaHistoriqueServeur";
import { journaliserFicheFournisseur } from "@/lib/ficheFournisseurHistorique";
import { journaliserFicheClient } from "@/lib/ficheClientHistorique";
import {
  comparerFiche,
  LIBELLES_CHAMP_FICHE,
  type ChampFiche,
  type ChampPropose,
  type CoordonneesLues,
  type PropositionFiche,
} from "@/lib/miseAJourFiche";

/**
 * Fiches client / prestataire complétées d'après une facture normalisée lue (lib/miseAJourFiche.ts).
 * La proposition est recalculée à l'enregistrement : seuls les champs cochés ET encore proposés sont
 * écrits (rien de ce qu'envoie l'écran n'est repris tel quel).
 */

const ifuNormalise = (v: string | null | undefined) => (v ?? "").replace(/\s/g, "").toUpperCase() || null;

export async function propositionFicheClient(clientId: string, lu: CoordonneesLues, peutRemplacer: boolean): Promise<PropositionFiche | null> {
  const c = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true, nom: true, ifu: true, telephone: true, adresse: true, email: true } });
  if (!c) return null;
  const ifu = ifuNormalise(lu.ifu);
  const ifuPris = ifu && !c.ifu ? (await prisma.client.findFirst({ where: { ifu, id: { not: c.id } }, select: { nom: true } }))?.nom ?? null : null;
  const { champs, remarques } = comparerFiche(c, lu, { ifuPris });
  if (champs.length === 0 && remarques.length === 0) return null;
  return { cible: "CLIENT", id: c.id, nom: c.nom, champs, peutRemplacer, remarques };
}

export async function propositionFicheFournisseur(fournisseurId: string, lu: CoordonneesLues, peutRemplacer: boolean): Promise<PropositionFiche | null> {
  const f = await prisma.fournisseur.findUnique({
    where: { id: fournisseurId },
    select: { id: true, entreprise: true, nom: true, prenom: true, ifu: true, contact: true, adresse: true, email: true },
  });
  if (!f) return null;
  const ifu = ifuNormalise(lu.ifu);
  const email = (lu.email ?? "").trim().toLowerCase() || null;
  const [ifuPris, emailPris] = await Promise.all([
    ifu && !f.ifu ? prisma.fournisseur.findFirst({ where: { ifu, id: { not: f.id } }, select: { entreprise: true } }) : null,
    email ? prisma.fournisseur.findFirst({ where: { email: { equals: email, mode: "insensitive" }, id: { not: f.id } }, select: { entreprise: true } }) : null,
  ]);
  const { champs, remarques } = comparerFiche({ ifu: f.ifu, telephone: f.contact, adresse: f.adresse, email: f.email }, lu, {
    ifuPris: ifuPris?.entreprise ?? null,
    emailPris: emailPris?.entreprise ?? null,
  });
  if (champs.length === 0 && remarques.length === 0) return null;
  const nom = f.entreprise || [f.prenom, f.nom].filter(Boolean).join(" ");
  return { cible: "FOURNISSEUR", id: f.id, nom, champs, peutRemplacer, remarques };
}

/**
 * Écrit les champs demandés de la proposition : un champ vide est complété ; une valeur différente
 * n'est remplacée qu'avec le droit de modifier la fiche. Renvoie les champs écrits.
 */
export async function appliquerFiche(
  proposition: PropositionFiche | null,
  demandes: ChampFiche[],
  /** Trace dans l'historique de la fiche (référence de la facture, auteur). */
  trace: { reference?: string | null; auteurEmail?: string | null; auteurNom?: string | null } = {}
): Promise<ChampPropose[]> {
  if (!proposition || demandes.length === 0) return [];
  const retenus = proposition.champs.filter((c) => demandes.includes(c.champ) && (!c.remplace || proposition.peutRemplacer));
  if (retenus.length === 0) return [];
  const data: Record<string, string> = {};
  for (const c of retenus) {
    const colonne = c.champ === "telephone" ? (proposition.cible === "CLIENT" ? "telephone" : "contact") : c.champ;
    data[colonne] = c.lu;
  }
  try {
    if (proposition.cible === "CLIENT") {
      await prisma.$transaction(async (tx) => {
        await tx.client.update({ where: { id: proposition.id }, data });
        await journaliserFicheClient(
          tx,
          proposition.id,
          retenus.map((c) => ({ champ: c.champ, ancienneValeur: c.actuel, nouvelleValeur: c.lu })),
          { source: "FACTURE", ...trace }
        );
      });
    } else {
      await prisma.$transaction(async (tx) => {
        await tx.fournisseur.update({ where: { id: proposition.id }, data });
        await journaliserFicheFournisseur(
          tx,
          proposition.id,
          retenus.map((c) => ({ champ: c.champ === "telephone" ? "contact" : c.champ, ancienneValeur: c.actuel, nouvelleValeur: c.lu })),
          { source: "FACTURE", ...trace }
        );
      });
    }
    return retenus;
  } catch (e) {
    // IFU ou e-mail pris entre-temps par une autre fiche : la facture reste enregistrée, la fiche non modifiée.
    console.error("[fiche] mise à jour d'après la facture impossible :", e);
    return [];
  }
}

/** « IFU 0202…, téléphone 0160… (remplacé) » */
export const resumeChampsFiche = (champs: ChampPropose[]) =>
  champs.map((c) => `${LIBELLES_CHAMP_FICHE[c.champ]} ${c.lu}${c.remplace ? ` (au lieu de ${c.actuel})` : ""}`).join(", ");

/** Fiche du client complétée d'après la facture jointe à sa proforma, avec une ligne d'historique de la proforma. */
export async function completerFicheClient(invoiceId: string, proposition: PropositionFiche | null, demandes: ChampFiche[], auteur: AuteurHistorique) {
  const numero = (await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { numero: true } }))?.numero ?? null;
  const ecrits = await appliquerFiche(proposition, demandes, { reference: numero, auteurEmail: auteur.email, auteurNom: auteur.nom });
  if (proposition && ecrits.length > 0) {
    await journaliserProforma(prisma, invoiceId, "FICHE_CLIENT", `Fiche du client ${proposition.nom} complétée d'après la facture normalisée : ${resumeChampsFiche(ecrits)}.`, auteur, {
      clientId: proposition.id,
      champs: ecrits.map((c) => c.champ),
    }).catch((e) => console.error("[fiche client] historique :", e));
  }
  return ecrits;
}
