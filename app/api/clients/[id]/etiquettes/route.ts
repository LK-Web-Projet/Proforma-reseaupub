import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { refusClientHorsPortee } from "@/lib/clientPortee";
import { MAX_ETIQUETTES_CLIENT } from "@/lib/crmEtiquettes";
import { journaliserFicheClient } from "@/lib/ficheClientHistorique";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

const schema = z.object({ ids: z.array(z.string().min(1)).max(MAX_ETIQUETTES_CLIENT, `${MAX_ETIQUETTES_CLIENT} étiquettes au plus.`) });

/** PUT /api/clients/[id]/etiquettes — les étiquettes du client (liste complète), gardées dans l'historique. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.modifier");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  const lu = schema.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });
  try {
    const horsPortee = await refusClientHorsPortee(droits, id);
    if (horsPortee) return horsPortee;
    const ids = [...new Set(lu.data.ids)];
    const auteur = await auteurDepuisUtilisateur(prisma, droits.userId);
    const client = await prisma.$transaction(async (tx) => {
      const avant = await tx.client.findUnique({ where: { id }, select: { etiquettes: { select: { nom: true }, orderBy: { nom: "asc" } } } });
      if (!avant) return null;
      const existantes = await tx.etiquetteClient.findMany({ where: { id: { in: ids } }, select: { id: true } });
      if (existantes.length !== ids.length) throw new Error("ETIQUETTE_INCONNUE");
      const apres = await tx.client.update({
        where: { id },
        data: { etiquettes: { set: ids.map((x) => ({ id: x })) } },
        select: { etiquettes: { select: { id: true, nom: true, couleur: true }, orderBy: { nom: "asc" } } },
      });
      const a = avant.etiquettes.map((e) => e.nom).join(", ") || null;
      const b = apres.etiquettes.map((e) => e.nom).join(", ") || null;
      if (a !== b) {
        await journaliserFicheClient(tx, id, [{ champ: "etiquettes", ancienneValeur: a, nouvelleValeur: b }], {
          source: "SAISIE",
          auteurEmail: auteur?.email ?? droits.email,
          auteurNom: auteur?.nom ?? null,
        });
      }
      return apres;
    });
    if (!client) return NextResponse.json({ error: "Client non trouvé" }, { status: 404 });
    return NextResponse.json(client.etiquettes);
  } catch (error) {
    if (error instanceof Error && error.message === "ETIQUETTE_INCONNUE") return NextResponse.json({ error: "Une étiquette choisie n'existe plus." }, { status: 409 });
    console.error("Erreur lors de l'enregistrement des étiquettes :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
