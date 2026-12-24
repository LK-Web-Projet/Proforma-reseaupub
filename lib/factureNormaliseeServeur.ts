import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { getEntrepriseConfig } from "@/lib/entreprise";
import { TAUX_TVA } from "@/lib/taxes";
import {
  champsTrouves,
  cleReference,
  estFactureNormaliseeLue,
  lireTexteFactureNormalisee,
  nomsCorrespondent,
  SEUIL_RESSEMBLANCE,
  similariteNoms,
  type LectureFactureNormalisee,
} from "@/lib/factureNormalisee";
import type { PropositionFiche } from "@/lib/miseAJourFiche";
import { propositionFicheClient, propositionFicheFournisseur } from "@/lib/miseAJourFicheServeur";

/** Texte d'un PDF (vide si ce n'est pas un PDF ou s'il ne contient qu'une image : scan, photo). */
export async function textePdf(octets: Uint8Array): Promise<string> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(octets);
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  } catch (error) {
    // Un scan ou une photo donne un texte vide sans erreur : une erreur ici vient du lecteur PDF
    // lui-même (ex. unpdf 2+ sous Node 20, d’où unpdf figé en 1.8.1). On la garde dans les journaux.
    console.error("[lecture PDF] échec du lecteur :", error);
    return "";
  }
}

export interface ControleFacture {
  /** BLOQUANT : enregistrement refusé ; AVERTISSEMENT : à vérifier ; OK : concordance confirmée. */
  niveau: "BLOQUANT" | "AVERTISSEMENT" | "OK";
  message: string;
}

export interface ResultatLecture {
  lisible: boolean;
  lecture: LectureFactureNormalisee | null;
  detection: { trouves: string[]; manquants: string[]; taux: number } | null;
  controles: ControleFacture[];
  /** Proforma désignée par la facture (numéro imprimé), si elle existe dans l'application. */
  proformaTrouvee: { id: string; numero: string } | null;
  /** La même facture est déjà jointe à la proforma contrôlée (à reprendre telle quelle). */
  documentExistantId: string | null;
  /** Fiche du client de la proforma à compléter d'après la facture (IFU, téléphone, adresse, e-mail). */
  ficheClient: PropositionFiche | null;
}

const fcfa = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`;

/**
 * Lit une facture normalisée déposée et la compare à l'entreprise (Paramètres), à la proforma
 * (numéro, client, montant, TVA) et aux factures déjà enregistrées (doublon).
 * `invoiceId` absent : la proforma est cherchée d'après le numéro imprimé sur la facture.
 */
export async function lireFactureNormalisee(
  fichier: { octets: Uint8Array; nom: string | null; type: string | null },
  invoiceId?: string | null,
  options: { chercherProforma?: boolean; peutModifierClient?: boolean } = {}
): Promise<ResultatLecture> {
  const vide: ResultatLecture = { lisible: false, lecture: null, detection: null, controles: [], proformaTrouvee: null, documentExistantId: null, ficheClient: null };
  const estPdf = (fichier.type ?? "").includes("pdf") || /\.pdf$/i.test(fichier.nom ?? "");
  if (!estPdf) return vide;
  const texte = await textePdf(fichier.octets);
  if (!texte.trim()) return vide;
  const lecture = lireTexteFactureNormalisee(texte, fichier.nom);
  if (!estFactureNormaliseeLue(lecture)) return { ...vide, lecture, detection: champsTrouves(lecture) };

  const controles: ControleFacture[] = [];
  const config = await getEntrepriseConfig();

  // 1. Émise par l'entreprise ? (IFU obligatoirement identique ; nom comparé pour information)
  const ifuEntreprise = (config.ifu ?? "").replace(/\s/g, "");
  if (!lecture.emetteur.ifu) {
    controles.push({ niveau: "AVERTISSEMENT", message: "IFU de l'émetteur non lu : vérifiez que la facture vient bien de l'entreprise." });
  } else if (ifuEntreprise && lecture.emetteur.ifu !== ifuEntreprise) {
    controles.push({
      niveau: "BLOQUANT",
      message: `Cette facture n'a pas été émise par ${config.nom} : IFU de l'émetteur ${lecture.emetteur.ifu} (${lecture.emetteur.nom ?? "nom non lu"}) au lieu de ${ifuEntreprise} (Paramètres).`,
    });
  } else {
    controles.push({ niveau: "OK", message: `Émise par ${config.nom} (IFU ${ifuEntreprise}).` });
    if (lecture.emetteur.nom && !nomsCorrespondent(lecture.emetteur.nom, config.nom)) {
      controles.push({ niveau: "AVERTISSEMENT", message: `Nom de l'émetteur « ${lecture.emetteur.nom} » différent de « ${config.nom} » (Paramètres), même IFU.` });
    }
  }
  if (lecture.nature && lecture.nature !== "FV") {
    controles.push({ niveau: "BLOQUANT", message: `Ce n'est pas une facture de vente (type « ${lecture.nature} ») : les factures d'avoir ne sont pas encore prises en charge.` });
  }

  // 2. Proforma : celle où l'on joint la facture, sinon celle désignée par la facture.
  const trouvee = lecture.proforma && options.chercherProforma !== false ? await prisma.invoice.findUnique({ where: { numero: lecture.proforma }, select: { id: true, numero: true } }) : null;
  const cibleId = invoiceId ?? trouvee?.id ?? null;
  const proforma = cibleId
    ? await prisma.invoice.findUnique({
        where: { id: cibleId },
        select: { id: true, numero: true, totalTTC: true, resteAPayer: true, devise: true, isTaxExempt: true, clientId: true, client: { select: { nom: true, ifu: true } } },
      })
    : null;
  let ficheClient: PropositionFiche | null = null;
  if (proforma) {
    if (!lecture.proforma) {
      controles.push({ niveau: "AVERTISSEMENT", message: "Aucun numéro de proforma sur la facture : vérifiez qu'elle correspond bien à cette proforma." });
    } else if (lecture.proforma !== proforma.numero) {
      controles.push({ niveau: "AVERTISSEMENT", message: `La facture indique la proforma ${lecture.proforma}, pas ${proforma.numero}.` });
    } else {
      controles.push({ niveau: "OK", message: `Proforma ${proforma.numero} indiquée sur la facture.` });
    }
    // Client : nom et IFU comparés à la fiche client (différence = avertissement seulement).
    if (lecture.client.nom) {
      if (nomsCorrespondent(lecture.client.nom, proforma.client.nom)) controles.push({ niveau: "OK", message: `Client : ${proforma.client.nom}.` });
      else controles.push({ niveau: "AVERTISSEMENT", message: `Client de la facture « ${lecture.client.nom} » différent du client de la proforma « ${proforma.client.nom} ».` });
    }
    // Même client (nom ou IFU) : sa fiche peut être complétée d'après la facture.
    const memeClient = (!!lecture.client.ifu && lecture.client.ifu === proforma.client.ifu) || nomsCorrespondent(lecture.client.nom, proforma.client.nom);
    if (memeClient) ficheClient = await propositionFicheClient(proforma.clientId, lecture.client, !!options.peutModifierClient);
    if (lecture.client.ifu && proforma.client.ifu && lecture.client.ifu !== proforma.client.ifu) {
      controles.push({ niveau: "AVERTISSEMENT", message: `IFU du client sur la facture (${lecture.client.ifu}) différent de celui de sa fiche (${proforma.client.ifu}).` });
    } else if (lecture.client.ifu && !proforma.client.ifu && !ficheClient?.champs.some((c) => c.champ === "ifu")) {
      controles.push({ niveau: "AVERTISSEMENT", message: `La fiche du client n'a pas d'IFU : celui de la facture est ${lecture.client.ifu}.` });
    }
    // Montant : comparé au total et au reste à payer (proforma en FCFA seulement).
    if (lecture.total !== null && proforma.devise === "XOF") {
      const ttc = Number(proforma.totalTTC);
      const reste = Number(proforma.resteAPayer);
      if (Math.abs(lecture.total - ttc) <= 1) controles.push({ niveau: "OK", message: `Montant ${fcfa(lecture.total)} = total de la proforma.` });
      else if (lecture.total > ttc + 1) controles.push({ niveau: "AVERTISSEMENT", message: `Montant de la facture (${fcfa(lecture.total)}) supérieur au total de la proforma (${fcfa(ttc)}).` });
      else if (lecture.total > reste + 1) controles.push({ niveau: "AVERTISSEMENT", message: `Montant de la facture (${fcfa(lecture.total)}) supérieur au reste à payer (${fcfa(reste)}).` });
      else controles.push({ niveau: "AVERTISSEMENT", message: `Facture partielle : ${fcfa(lecture.total)} sur un total de ${fcfa(ttc)} (acompte ou tranche ?).` });
    }
    // TVA : facture exonérée (groupe A) ou taxée, comme la proforma ?
    if (lecture.taxes.length > 0) {
      const taxee = lecture.taxes.some((t) => (t.impot ?? 0) > 0);
      if (taxee === proforma.isTaxExempt) {
        controles.push({
          niveau: "AVERTISSEMENT",
          message: proforma.isTaxExempt ? "La facture compte de la TVA alors que la proforma est exonérée." : `La facture est exonérée de TVA alors que la proforma compte ${Math.round(TAUX_TVA * 100)} % de TVA.`,
        });
      }
    }
  }

  // 3. Doublon : la même facture ne se joint qu'une fois.
  let documentExistantId: string | null = null;
  if (lecture.reference) {
    const deja = await factureDejaJointe(lecture.reference);
    if (deja && proforma && deja.invoiceId === proforma.id) {
      documentExistantId = deja.id;
      controles.push({ niveau: "AVERTISSEMENT", message: `Cette facture (${lecture.reference}) est déjà jointe à cette proforma.` });
    } else if (deja) {
      controles.push({ niveau: "BLOQUANT", message: `Cette facture (${lecture.reference}) est déjà jointe à la proforma ${deja.numero}.` });
    }
  }

  return {
    lisible: true,
    lecture,
    detection: champsTrouves(lecture),
    controles,
    proformaTrouvee: trouvee,
    documentExistantId,
    ficheClient,
  };
}

/** Premier refus bloquant, ou null. */
export const refusLecture = (r: ResultatLecture) => r.controles.find((c) => c.niveau === "BLOQUANT")?.message ?? null;

export interface FactureDeposee {
  /** Champs à valider (validerChampsDocument) : numéro, montant et date d'émission lus remplacent la saisie. */
  brut: Record<string, unknown>;
  /** À enregistrer sur la pièce. */
  extra: { lueAutomatiquement: boolean; codeMecef: string | null; controlesLecture: Prisma.InputJsonValue | undefined };
  /** La même facture est déjà jointe à cette proforma. */
  documentExistantId: string | null;
  /** Fiche client à compléter (champs cochés à l'écran, appliqués après l'enregistrement : appliquerFiche). */
  ficheClient: PropositionFiche | null;
}

/**
 * Facture normalisée déposée sur une proforma (pièces ou encaissement) : lue si c'est un PDF e-MECeF.
 *  - lisible : refus si elle n'est pas émise par l'entreprise ou déjà jointe ailleurs ; numéro, montant
 *    et date d'émission pris dans le document (pas dans la saisie) ;
 *  - illisible (scan, photo) : numéro et montant saisis obligatoires, et pas de doublon.
 */
export async function preparerFactureDeposee(
  file: File,
  invoiceId: string,
  brut: Record<string, unknown>,
  options: { peutModifierClient?: boolean } = {}
): Promise<{ erreur: string } | FactureDeposee> {
  const r = await lireFactureNormalisee({ octets: new Uint8Array(await file.arrayBuffer()), nom: file.name, type: file.type }, invoiceId, { peutModifierClient: options.peutModifierClient });
  if (r.lisible && r.lecture) {
    const refus = refusLecture(r);
    if (refus) return { erreur: refus };
    return {
      brut: { ...brut, numeroFacture: r.lecture.reference ?? brut.numeroFacture, montant: r.lecture.total ?? brut.montant, dateEmission: r.lecture.dateEmission ?? brut.dateEmission },
      extra: { lueAutomatiquement: true, codeMecef: r.lecture.codeMecef, controlesLecture: r.controles.filter((c) => c.niveau !== "OK") as unknown as Prisma.InputJsonValue },
      documentExistantId: r.documentExistantId,
      ficheClient: r.ficheClient,
    };
  }
  const numero = typeof brut.numeroFacture === "string" ? brut.numeroFacture.trim() : "";
  const montant = brut.montant === undefined || brut.montant === null ? "" : String(brut.montant).trim();
  if (!numero || !montant) {
    return { erreur: "Cette facture n'a pas pu être lue automatiquement (scan ou photo) : indiquez son numéro et son montant." };
  }
  const deja = await factureDejaJointe(numero);
  if (deja && deja.invoiceId !== invoiceId) return { erreur: `Cette facture (${numero}) est déjà jointe à la proforma ${deja.numero}.` };
  return { brut, extra: { lueAutomatiquement: false, codeMecef: null, controlesLecture: undefined }, documentExistantId: deja?.id ?? null, ficheClient: null };
}

/** Facture normalisée déjà jointe (même référence, tirets et espaces ignorés), avec sa proforma. */
export async function factureDejaJointe(reference: string, sauf?: string): Promise<{ id: string; invoiceId: string; numero: string } | null> {
  const cle = cleReference(reference);
  if (!cle) return null;
  const docs = await prisma.documentProforma.findMany({
    where: { type: "FACTURE_NORMALISEE", numeroFacture: { not: null }, ...(sauf ? { id: { not: sauf } } : {}) },
    select: { id: true, invoiceId: true, numeroFacture: true, invoice: { select: { numero: true } } },
  });
  const d = docs.find((x) => cleReference(x.numeroFacture) === cle);
  return d ? { id: d.id, invoiceId: d.invoiceId, numero: d.invoice.numero } : null;
}

// ---------------------------------------------------------------------------------------------
// Factures des prestataires (FactureFournisseur)
// ---------------------------------------------------------------------------------------------

export interface PrestataireReconnu {
  id: string;
  nom: string;
  ifu: string | null;
  typeFournisseur: string | null;
  /** IFU : même IFU sur la fiche ; NOM : nom ressemblant (score de 0 à 1). */
  par: "IFU" | "NOM";
  score: number;
}

export interface BonPropose {
  id: string;
  numero: string;
  totalTTC: number;
  montantNet: number;
  montantAib: number;
  /** Le total de la facture est celui du bon (TTC ou net). */
  correspond: boolean;
}

export interface ResultatLecturePrestataire {
  lisible: boolean;
  lecture: LectureFactureNormalisee | null;
  detection: { trouves: string[]; manquants: string[]; taux: number } | null;
  controles: ControleFacture[];
  /** Prestataire reconnu par son IFU (sûr). */
  prestataire: PrestataireReconnu | null;
  /** Sinon : prestataires au nom ressemblant, du plus proche au moins proche. */
  candidats: PrestataireReconnu[];
  /** Fiche du prestataire (choisi ou reconnu) à compléter d'après la facture. */
  ficheFournisseur: PropositionFiche | null;
  /** Bons validés du prestataire sans facture, ceux dont le montant correspond en premier. */
  bons: BonPropose[];
}

const nomFournisseur = (f: { entreprise: string; nom: string | null; prenom: string | null }) =>
  f.entreprise || [f.prenom, f.nom].filter(Boolean).join(" ");

/** Bons validés (ou livrés) du prestataire qui n'ont pas encore de facture active. */
async function bonsSansFacture(fournisseurId: string, total: number | null): Promise<BonPropose[]> {
  const bons = await prisma.commandeFournisseur.findMany({
    where: { fournisseurId, statut: { notIn: ["ANNULEE", "BROUILLON"] }, factures: { none: { status: { not: "ANNULEE" } } } },
    select: { id: true, numero: true, totalTTC: true, montantNet: true, montantAib: true },
    orderBy: { dateCommande: "desc" },
  });
  return bons
    .map((b) => {
      const totalTTC = Number(b.totalTTC);
      const montantNet = Number(b.montantNet);
      const correspond = total !== null && (Math.abs(total - totalTTC) <= 1 || Math.abs(total - montantNet) <= 1);
      return { id: b.id, numero: b.numero, totalTTC, montantNet, montantAib: Number(b.montantAib), correspond };
    })
    .sort((a, b) => Number(b.correspond) - Number(a.correspond));
}

/** Facture de prestataire déjà enregistrée avec la même référence (tous prestataires). */
async function facturePrestataireExistante(lecture: LectureFactureNormalisee) {
  if (!lecture.reference) return null;
  const cle = cleReference(lecture.reference);
  const indice = lecture.nim ? lecture.nim.slice(2) : cle.slice(0, 8);
  const proches = await prisma.factureFournisseur.findMany({
    where: { reference: { contains: indice }, status: { not: "ANNULEE" } },
    select: { id: true, reference: true, date: true, fournisseur: { select: { entreprise: true } } },
  });
  return proches.find((f) => cleReference(f.reference) === cle) ?? null;
}

/**
 * Lit la facture d'un prestataire : elle doit être au nom de l'entreprise (sinon refus : en demander
 * une au nom de l'entreprise), pas déjà enregistrée ; le prestataire est reconnu par son IFU, sinon
 * proposé d'après un nom ressemblant ; ses bons de commande sans facture sont proposés (montant).
 * `fournisseurId` / `commandeId` : choix déjà faits à l'écran, contrôlés.
 */
export async function lireFacturePrestataire(
  fichier: { octets: Uint8Array; nom: string | null; type: string | null },
  choix: { fournisseurId?: string | null; commandeId?: string | null; peutModifierFournisseur?: boolean } = {}
): Promise<ResultatLecturePrestataire> {
  const vide: ResultatLecturePrestataire = { lisible: false, lecture: null, detection: null, controles: [], prestataire: null, candidats: [], bons: [], ficheFournisseur: null };
  const estPdf = (fichier.type ?? "").includes("pdf") || /\.pdf$/i.test(fichier.nom ?? "");
  if (!estPdf) return vide;
  const texte = await textePdf(fichier.octets);
  if (!texte.trim()) return vide;
  const lecture = lireTexteFactureNormalisee(texte, fichier.nom);
  if (!estFactureNormaliseeLue(lecture)) return { ...vide, lecture, detection: champsTrouves(lecture) };

  const controles: ControleFacture[] = [];
  const config = await getEntrepriseConfig();
  const ifuEntreprise = (config.ifu ?? "").replace(/\s/g, "");

  // 1. Au nom de l'entreprise (client de la facture).
  const auNomEntreprise = lecture.client.ifu ? lecture.client.ifu === ifuEntreprise : nomsCorrespondent(lecture.client.nom, config.nom);
  if (!auNomEntreprise) {
    controles.push({
      niveau: "BLOQUANT",
      message: `Facture au nom de ${lecture.client.nom ?? "un autre client"}${lecture.client.ifu ? ` (IFU ${lecture.client.ifu})` : ""}, pas de ${config.nom} : demandez au prestataire une facture au nom de ${config.nom} (IFU ${ifuEntreprise}).`,
    });
  } else {
    controles.push({ niveau: "OK", message: `Facture au nom de ${config.nom}.` });
  }
  if (lecture.emetteur.ifu && lecture.emetteur.ifu === ifuEntreprise) {
    controles.push({ niveau: "BLOQUANT", message: `C'est une facture de vente de ${config.nom}, pas celle d'un prestataire : joignez-la sur la proforma.` });
  }
  if (lecture.nature && lecture.nature !== "FV") {
    controles.push({ niveau: "BLOQUANT", message: `Ce n'est pas une facture de vente (type « ${lecture.nature} ») : les factures d'avoir ne sont pas encore prises en charge.` });
  }

  // 2. Déjà enregistrée ? (la référence MECeF est unique, quel que soit le prestataire)
  const deja = await facturePrestataireExistante(lecture);
  if (deja) {
    controles.push({
      niveau: "BLOQUANT",
      message: `Cette facture (${lecture.reference}) est déjà enregistrée pour ${deja.fournisseur.entreprise} (facture du ${deja.date.toLocaleDateString("fr-FR", { timeZone: "UTC" })}).`,
    });
  }

  // 3. Prestataire : par son IFU, sinon par un nom ressemblant.
  const fournisseurs = await prisma.fournisseur.findMany({
    where: { actif: true },
    select: { id: true, entreprise: true, nom: true, prenom: true, ifu: true, typeFournisseur: true },
  });
  let prestataire: PrestataireReconnu | null = null;
  const parIfu = lecture.emetteur.ifu ? fournisseurs.find((f) => f.ifu === lecture.emetteur.ifu) : undefined;
  if (parIfu) prestataire = { id: parIfu.id, nom: nomFournisseur(parIfu), ifu: parIfu.ifu, typeFournisseur: parIfu.typeFournisseur, par: "IFU", score: 1 };
  const candidats: PrestataireReconnu[] = prestataire
    ? []
    : fournisseurs
        .map((f) => ({
          f,
          score: Math.max(similariteNoms(lecture.emetteur.nom, f.entreprise), similariteNoms(lecture.emetteur.nom, [f.prenom, f.nom].filter(Boolean).join(" "))),
        }))
        .filter((x) => x.score >= SEUIL_RESSEMBLANCE && (!x.f.ifu || x.f.ifu === lecture.emetteur.ifu))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map(({ f, score }) => ({ id: f.id, nom: nomFournisseur(f), ifu: f.ifu, typeFournisseur: f.typeFournisseur, par: "NOM" as const, score: Math.round(score * 100) / 100 }));
  if (prestataire) {
    controles.push({ niveau: "OK", message: `Prestataire reconnu par son IFU : ${prestataire.nom}.` });
  } else if (candidats.length > 0) {
    controles.push({ niveau: "AVERTISSEMENT", message: `Prestataire « ${lecture.emetteur.nom ?? "—"} » (IFU ${lecture.emetteur.ifu ?? "non lu"}) : confirmez s'il s'agit de ${candidats.map((c) => c.nom).join(", ")}, ou créez sa fiche.` });
  } else {
    controles.push({ niveau: "AVERTISSEMENT", message: `Prestataire « ${lecture.emetteur.nom ?? "—"} » (IFU ${lecture.emetteur.ifu ?? "non lu"}) inconnu : rattachez-le à un prestataire existant ou créez sa fiche.` });
  }

  // Prestataire choisi à l'écran : son IFU doit être celui de la facture.
  const choisi = choix.fournisseurId ? fournisseurs.find((f) => f.id === choix.fournisseurId) ?? (await prisma.fournisseur.findUnique({ where: { id: choix.fournisseurId }, select: { id: true, entreprise: true, nom: true, prenom: true, ifu: true, typeFournisseur: true } })) : null;
  if (choisi && choisi.ifu && lecture.emetteur.ifu && choisi.ifu !== lecture.emetteur.ifu) {
    controles.push({ niveau: "BLOQUANT", message: `Cette facture est émise par l'IFU ${lecture.emetteur.ifu}, pas par ${nomFournisseur(choisi)} (IFU ${choisi.ifu}).` });
  } else if (choisi && !choisi.ifu && lecture.emetteur.ifu) {
    const pris = fournisseurs.find((f) => f.ifu === lecture.emetteur.ifu && f.id !== choisi.id);
    if (pris) controles.push({ niveau: "BLOQUANT", message: `L'IFU ${lecture.emetteur.ifu} de cette facture est celui de ${nomFournisseur(pris)}, pas de ${nomFournisseur(choisi)}.` });
  }

  // 4. Bons de commande du prestataire sans facture ; montant de la facture = celui du bon.
  const pourBons = choisi?.id ?? prestataire?.id ?? null;
  const bons = pourBons ? await bonsSansFacture(pourBons, lecture.total) : [];
  if (choix.commandeId && lecture.total !== null) {
    const bon = bons.find((b) => b.id === choix.commandeId) ??
      (await prisma.commandeFournisseur.findUnique({ where: { id: choix.commandeId }, select: { id: true, numero: true, totalTTC: true, montantNet: true, montantAib: true } }).then((b) =>
        b ? { id: b.id, numero: b.numero, totalTTC: Number(b.totalTTC), montantNet: Number(b.montantNet), montantAib: Number(b.montantAib), correspond: Math.abs(lecture.total! - Number(b.totalTTC)) <= 1 || Math.abs(lecture.total! - Number(b.montantNet)) <= 1 } : null
      ));
    if (bon && !bon.correspond) {
      controles.push({ niveau: "BLOQUANT", message: `La facture (${fcfa(lecture.total)}) ne correspond pas au bon ${bon.numero} (${fcfa(bon.totalTTC)}) : la facture doit être du montant du bon.` });
    } else if (bon) {
      controles.push({ niveau: "OK", message: `Montant ${fcfa(lecture.total)} = bon ${bon.numero}.` });
      if (lecture.aibPaye && bon.montantAib > 0) {
        controles.push({ niveau: "AVERTISSEMENT", message: `Le prestataire a déjà payé l'AIB en ligne (${fcfa(lecture.aibPaye)}) et le bon ${bon.numero} en retient ${fcfa(bon.montantAib)} : ne pas le retenir une 2e fois.` });
      }
    }
  } else if (pourBons && bons.some((b) => b.correspond)) {
    const ok = bons.filter((b) => b.correspond);
    controles.push({ niveau: "OK", message: ok.length === 1 ? `Bon de commande correspondant : ${ok[0].numero}.` : `${ok.length} bons de commande ont ce montant : choisissez le bon.` });
  }
  // Fiche du prestataire à compléter (pas si la facture vient d'un autre IFU que le sien).
  const pourFiche = choisi ?? (prestataire ? { id: prestataire.id, ifu: prestataire.ifu } : null);
  const ficheFournisseur =
    pourFiche && !(pourFiche.ifu && lecture.emetteur.ifu && pourFiche.ifu !== lecture.emetteur.ifu)
      ? await propositionFicheFournisseur(pourFiche.id, lecture.emetteur, !!choix.peutModifierFournisseur)
      : null;

  return { lisible: true, lecture, detection: champsTrouves(lecture), controles, prestataire, candidats, bons, ficheFournisseur };
}
