import { Prisma, PrismaClient } from "@prisma/client";
import * as XLSX from "xlsx";
import { detecterColonnes, lireLigne, MAX_LIGNES_IMPORT, normaliserEntete, CHAMPS_IMPORT, type ChampImport, type LigneImport } from "@/lib/crmImport";
import { doublonsProbables, type CandidatDoublon } from "@/lib/doublonsClient";
import { enregistrerFicheClient, messageRefusFiche, type TraceFicheClient } from "@/lib/ficheClientServeur";
import { journaliserFicheClient } from "@/lib/ficheClientHistorique";

/**
 * Import de prospects côté serveur (CRM, étape 2) : lecture du fichier, aperçu (colonnes reconnues,
 * erreurs, doublons avec la base et dans le fichier), puis création ligne par ligne — chaque fiche passe
 * par enregistrerFicheClient (mêmes contrôles et même historique qu'une saisie à la main).
 */

/** Lignes d'un fichier Excel (.xlsx, .xls) ou CSV : première feuille, titres en première ligne. */
export function lireTableau(contenu: Buffer): unknown[][] {
  const classeur = XLSX.read(contenu, { type: "buffer", cellDates: false, raw: false });
  const feuille = classeur.Sheets[classeur.SheetNames[0]];
  if (!feuille) return [];
  const lignes = XLSX.utils.sheet_to_json<unknown[]>(feuille, { header: 1, defval: "", blankrows: false, raw: true });
  return lignes.filter((l) => Array.isArray(l) && l.some((c) => String(c ?? "").trim() !== ""));
}

export interface LigneApercu extends LigneImport {
  statut: "PRET" | "DOUBLON" | "ERREUR";
  doublons: { id: string | null; nom: string; raisons: string[] }[];
  commercialTrouve: { id: string; nom: string } | null;
}

export interface Apercu {
  colonnes: { titre: string; champ: ChampImport | null; libelle: string | null }[];
  lignes: LigneApercu[];
  tropDeLignes: boolean;
}

type Gestionnaire = { id: string; nom: string; prenom: string; email: string };

/** Commercial désigné par son e-mail, « Nom Prénom » ou « Prénom Nom » (sans accents ni majuscules). */
export function trouverCommercial(saisie: string | null, gestionnaires: Gestionnaire[]): Gestionnaire | null {
  if (!saisie) return null;
  const s = normaliserEntete(saisie);
  return (
    gestionnaires.find((g) => g.email.toLowerCase() === saisie.trim().toLowerCase()) ??
    gestionnaires.find((g) => s === normaliserEntete(`${g.nom} ${g.prenom}`) || s === normaliserEntete(`${g.prenom} ${g.nom}`)) ??
    gestionnaires.find((g) => s === normaliserEntete(g.nom)) ??
    null
  );
}

/** Aperçu de l'import : rien n'est enregistré. */
export async function analyserImport(db: Prisma.TransactionClient | PrismaClient, tableau: unknown[][]): Promise<Apercu> {
  const [entetes = [], ...corps] = tableau;
  const colonnes = detecterColonnes(entetes);
  const lignesBrutes = corps.slice(0, MAX_LIGNES_IMPORT);
  const [candidats, gestionnaires] = await Promise.all([
    db.client.findMany({ select: { id: true, nom: true, ifu: true, telephone: true, email: true, contacts: { select: { telephone: true, email: true } } } }),
    db.gestionnaire.findMany({ where: { actif: true }, select: { id: true, nom: true, prenom: true, email: true } }),
  ]);

  // Les lignes déjà lues du fichier comptent aussi comme candidats (doublon dans le fichier).
  const dejaDansFichier: (CandidatDoublon & { numero: number })[] = [];
  const lignes: LigneApercu[] = lignesBrutes.map((valeurs, i) => {
    const l = lireLigne(valeurs, colonnes, i + 2);
    const commercial = trouverCommercial(l.commercial, gestionnaires);
    if (l.commercial && !commercial) l.avertissements.push(`Commercial « ${l.commercial} » inconnu : la fiche sera à vous.`);
    if (!l.fiche) return { ...l, statut: "ERREUR", doublons: [], commercialTrouve: null };
    const saisie = { nom: l.fiche.nom, ifu: l.fiche.ifu, telephone: l.fiche.telephone ?? l.fiche.contacts[0]?.telephone, email: l.fiche.email ?? l.fiche.contacts[0]?.email };
    const enBase = doublonsProbables(saisie, candidats).map((d) => ({ id: d.id, nom: d.nom, raisons: d.raisons }));
    const dansFichier = doublonsProbables(saisie, dejaDansFichier).map((d) => ({
      id: null,
      nom: `${d.nom} (ligne ${dejaDansFichier.find((x) => x.id === d.id)?.numero})`,
      raisons: d.raisons,
    }));
    dejaDansFichier.push({ id: `ligne-${l.numero}`, numero: l.numero, nom: l.fiche.nom, ifu: l.fiche.ifu, telephone: l.fiche.telephone, email: l.fiche.email, contacts: l.fiche.contacts });
    const doublons = [...enBase, ...dansFichier];
    return { ...l, statut: doublons.length ? "DOUBLON" : "PRET", doublons, commercialTrouve: commercial ? { id: commercial.id, nom: `${commercial.nom} ${commercial.prenom}` } : null };
  });

  return {
    colonnes: entetes.map((t, i) => ({ titre: String(t ?? ""), champ: colonnes[i], libelle: colonnes[i] ? CHAMPS_IMPORT[colonnes[i]!].libelle : null })),
    lignes,
    tropDeLignes: corps.length > MAX_LIGNES_IMPORT,
  };
}

export interface ResultatImport {
  crees: { numero: number; id: string; nom: string }[];
  refuses: { numero: number; nom: string; raison: string }[];
  ignores: number;
}

/**
 * Crée les prospects de l'aperçu : les lignes prêtes, plus les doublons explicitement gardés ; jamais les
 * lignes en erreur. Une transaction par ligne : une ligne refusée (nom déjà pris entre-temps…) n'empêche
 * pas les autres. Les étiquettes inconnues sont créées si `creerEtiquettes`, sinon ignorées.
 */
export async function importerProspects(
  db: PrismaClient,
  apercu: Apercu,
  choix: { ignorer: number[]; garderDoublons: number[]; commercialParDefaut?: string | null },
  trace: TraceFicheClient,
  opts: { creerEtiquettes: boolean; peutChoisirCommercial: boolean }
): Promise<ResultatImport> {
  const ignorer = new Set(choix.ignorer);
  const garder = new Set(choix.garderDoublons);
  const r: ResultatImport = { crees: [], refuses: [], ignores: 0 };
  const etiquettes = new Map((await db.etiquetteClient.findMany({ select: { id: true, nom: true } })).map((e) => [e.nom.toLowerCase(), e.id]));

  for (const l of apercu.lignes) {
    if (!l.fiche || l.statut === "ERREUR" || ignorer.has(l.numero) || (l.statut === "DOUBLON" && !garder.has(l.numero))) {
      r.ignores++;
      continue;
    }
    const fiche = l.fiche;
    const responsableId = opts.peutChoisirCommercial ? l.commercialTrouve?.id ?? choix.commercialParDefaut ?? null : null;
    try {
      const client = await db.$transaction(async (tx) => {
        const c = await enregistrerFicheClient(tx, null, { ...fiche, ...(responsableId ? { responsableId } : {}) }, trace);
        const ids: string[] = [];
        for (const nom of l.etiquettes) {
          let id = etiquettes.get(nom.toLowerCase());
          if (!id && opts.creerEtiquettes) {
            id = (await tx.etiquetteClient.upsert({ where: { nom }, create: { nom }, update: {}, select: { id: true } })).id;
            etiquettes.set(nom.toLowerCase(), id);
          }
          if (id) ids.push(id);
        }
        if (ids.length) await tx.client.update({ where: { id: c.id }, data: { etiquettes: { connect: ids.map((id) => ({ id })) } } });
        await journaliserFicheClient(tx, c.id, [{ champ: "nom", ancienneValeur: null, nouvelleValeur: `${c.nom} (ligne ${l.numero} du fichier)` }], {
          source: "IMPORT",
          auteurEmail: trace.email,
          auteurNom: trace.nom,
        });
        return c;
      });
      r.crees.push({ numero: l.numero, id: client.id, nom: client.nom });
    } catch (e) {
      // Une étiquette créée dans une ligne refusée a été annulée avec elle : on l'oublie.
      for (const nom of l.etiquettes) if (!(await db.etiquetteClient.findUnique({ where: { nom }, select: { id: true } }))) etiquettes.delete(nom.toLowerCase());
      r.refuses.push({ numero: l.numero, nom: fiche.nom, raison: messageRefusFiche(e) ?? "Erreur à l'enregistrement." });
    }
  }
  return r;
}
