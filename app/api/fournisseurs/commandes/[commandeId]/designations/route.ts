import { NextResponse } from "next/server";
import { z } from "zod";
import { StatutCommandeFournisseur } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";

const designationsSchema = z.object({
    lignes: z
        .array(
            z.object({
                id: z.string().min(1),
                designation: z.string().trim().min(1, "La désignation ne peut pas être vide.").max(200, "Désignation trop longue (200 caractères au plus)."),
            })
        )
        .min(1),
});

// PATCH /api/fournisseurs/commandes/[commandeId]/designations — renommer les produits d'un bon de
// commande, même validé, livré ou payé (pas annulé). Seul le nom écrit sur le bon change : quantités,
// prix, montants et le produit du catalogue du fournisseur restent tels quels.
export async function PATCH(
    request: Request,
    { params }: { params: Promise<{ commandeId: string }> }
) {
    const { commandeId } = await params;
    const droits = await requirePermission("fournisseurs.commandeModifier");
    if (droits instanceof NextResponse) return droits;

    const validation = designationsSchema.safeParse(await request.json().catch(() => null));
    if (!validation.success) {
        return NextResponse.json(
            { error: validation.error.issues[0]?.message ?? "Désignations invalides." },
            { status: 400 }
        );
    }

    try {
        const commande = await prisma.commandeFournisseur.findUnique({
            where: { id: commandeId },
            select: { statut: true, lignes: { select: { id: true, designation: true } } },
        });
        if (!commande) {
            return NextResponse.json({ error: "Bon de commande introuvable." }, { status: 404 });
        }
        if (commande.statut === StatutCommandeFournisseur.ANNULEE) {
            return NextResponse.json(
                { error: "Un bon de commande annulé ne peut plus être modifié." },
                { status: 400 }
            );
        }

        const actuelles = new Map(commande.lignes.map((l) => [l.id, l.designation]));
        if (validation.data.lignes.some((l) => !actuelles.has(l.id))) {
            return NextResponse.json(
                { error: "Un des produits n'appartient pas à ce bon de commande." },
                { status: 400 }
            );
        }

        const aChanger = validation.data.lignes.filter((l) => actuelles.get(l.id) !== l.designation);
        if (aChanger.length > 0) {
            await prisma.$transaction(
                aChanger.map((l) =>
                    prisma.ligneCommandeFournisseur.update({
                        where: { id: l.id },
                        data: { designation: l.designation },
                    })
                )
            );
        }

        return NextResponse.json({ modifiees: aChanger.length });
    } catch (error) {
        console.error("Erreur lors du renommage des produits du bon de commande :", error);
        return NextResponse.json(
            { error: "Erreur lors de l'enregistrement des désignations." },
            { status: 500 }
        );
    }
}
