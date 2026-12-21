import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { peut, requirePermission } from "@/lib/authz";
import { refusClientHorsPortee } from "@/lib/clientPortee";
import { ETAPES_CLIENT, LIBELLES_ETAPE, rangEtape, refusChangementEtape } from "@/lib/crmEtapes";
import { MOTIFS_PERTE, refusMotifPerte, resumeMotifPerte } from "@/lib/motifPerte";
import { changerEtapeClient, faitsClient, reglagesCrm } from "@/lib/crmEtapesServeur";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

const schema = z.object({
  etape: z.enum(ETAPES_CLIENT, { message: "Étape inconnue." }),
  motif: z.string().max(1000, "Motif : 1000 caractères au plus.").nullish(),
  motifPerte: z.enum(MOTIFS_PERTE).nullish(),
  motifPerteDetail: z.string().max(300, "Précision : 300 caractères au plus.").nullish(),
});

/**
 * POST /api/clients/[id]/etape — changer l'étape d'un client à la main (règle : lib/crmEtapes.ts).
 * « Perdu » demande un motif de perte ; reculer demande le droit à part et un motif.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.changerEtape");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });
  const { etape, motifPerte, motifPerteDetail } = lu.data;
  const motif = lu.data.motif?.trim() || null;

  try {
    const horsPortee = await refusClientHorsPortee(droits, id);
    if (horsPortee) return horsPortee;
    const auteur = (await auteurDepuisUtilisateur(prisma, droits.userId)) ?? { email: droits.email };

    const resultat = await prisma.$transaction(async (tx) => {
      // Verrou : deux changements simultanés ne se croisent pas.
      await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${id} FOR UPDATE`;
      const client = await tx.client.findUnique({ where: { id }, select: { statut: true } });
      if (!client) return { erreur: "Client non trouvé", status: 404 };

      const [faits, reglages] = await Promise.all([faitsClient(tx, id), reglagesCrm(tx)]);
      const refus = refusChangementEtape(client.statut, etape, {
        faits,
        seuilFidelisation: reglages.seuilFidelisation,
        peutReculer: peut(droits, "client.reculerEtape"),
      });
      if (refus) return { erreur: refus, status: 409 };

      if (etape === "PERDU") {
        const refusMotif = refusMotifPerte(motifPerte, motifPerteDetail);
        if (refusMotif) return { erreur: refusMotif, status: 400 };
      }
      const recul = client.statut !== "PERDU" && etape !== "PERDU" && rangEtape(etape) < rangEtape(client.statut);
      if (recul && (motif ?? "").length < 3) return { erreur: "Indiquez pourquoi l'étape recule (3 caractères au moins).", status: 400 };

      await changerEtapeClient(tx, id, etape, {
        automatique: false,
        motif:
          etape === "PERDU"
            ? `Perdu : ${resumeMotifPerte(motifPerte, motifPerteDetail)}${motif ? ` — ${motif}` : ""}`
            : client.statut === "PERDU"
              ? `Repris${motif ? ` — ${motif}` : ""}`
              : motif,
        motifPerte: etape === "PERDU" ? motifPerte ?? null : null,
        motifPerteDetail: etape === "PERDU" ? motifPerteDetail ?? null : null,
        auteur,
      });
      return { ok: true as const, message: `Étape : ${LIBELLES_ETAPE[client.statut]} → ${LIBELLES_ETAPE[etape]}` };
    });

    if ("erreur" in resultat) return NextResponse.json({ error: resultat.erreur }, { status: resultat.status });
    return NextResponse.json(resultat);
  } catch (error) {
    console.error("Erreur lors du changement d'étape du client :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
