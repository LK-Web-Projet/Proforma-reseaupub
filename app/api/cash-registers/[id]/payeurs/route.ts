import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { getBudgetCapabilities } from "@/lib/budgetAuth";
import { requirePermission } from "@/lib/authz";
import { PAYEUR_POSSIBLE } from "@/lib/decaissements/payeurs";

// Personnes autorisées à payer les décaissements envoyés à une caisse (docs/plan-decaissements-budget.md).
// Réglées par le comptable (droit « Dépenser / payer ») ou un rôle qui gère les caisses. Seuls les
// comptes dont le rôle a le droit « Saisir au journal de caisse » peuvent y figurer.

async function refusAcces(): Promise<NextResponse | null> {
  const caps = await getBudgetCapabilities();
  if (caps?.canPay) return null;
  const droits = await requirePermission("finance.caisses");
  return droits instanceof NextResponse ? droits : null;
}

const idCaisse = async (params: Promise<{ id: string }>) => {
  const id = parseInt((await params).id, 10);
  return Number.isNaN(id) ? null : id;
};

/** GET — comptes qui peuvent payer (actifs, droit d'écrire au journal) et ceux autorisés sur la caisse. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refus = await refusAcces();
  if (refus) return refus;
  const id = await idCaisse(params);
  if (id === null) return NextResponse.json({ error: "Caisse invalide." }, { status: 400 });
  try {
    const [caisse, comptes, liens] = await Promise.all([
      prisma.cashRegister.findUnique({ where: { id }, select: { id: true, name: true } }),
      prisma.user.findMany({ where: PAYEUR_POSSIBLE, select: { id: true, nom: true, email: true, role: { select: { nom: true } } }, orderBy: { nom: "asc" } }),
      prisma.caissePayeur.findMany({ where: { cashRegisterId: id, user: PAYEUR_POSSIBLE }, select: { userId: true } }),
    ]);
    if (!caisse) return NextResponse.json({ error: "Caisse introuvable." }, { status: 404 });
    return NextResponse.json({ caisse, comptes, payeurIds: liens.map((l) => l.userId) });
  } catch (error) {
    console.error(`Erreur lors de la lecture des payeurs de la caisse ${id} :`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}

const schema = z.object({ userIds: z.array(z.string().min(1)).max(200) });

/** PUT — { userIds } : la liste complète remplace l'ancienne. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const refus = await refusAcces();
  if (refus) return refus;
  const id = await idCaisse(params);
  if (id === null) return NextResponse.json({ error: "Caisse invalide." }, { status: 400 });
  const validation = schema.safeParse(await request.json().catch(() => null));
  if (!validation.success) return NextResponse.json({ error: "Liste de comptes invalide." }, { status: 400 });
  const userIds = [...new Set(validation.data.userIds)];
  try {
    const [caisse, trouves] = await Promise.all([
      prisma.cashRegister.findUnique({ where: { id }, select: { id: true } }),
      prisma.user.count({ where: { id: { in: userIds }, ...PAYEUR_POSSIBLE } }),
    ]);
    if (!caisse) return NextResponse.json({ error: "Caisse introuvable." }, { status: 404 });
    if (trouves !== userIds.length) {
      return NextResponse.json(
        { error: "Un compte choisi n'existe plus, est désactivé ou n'a pas le droit « Saisir au journal de caisse » : rechargez la page." },
        { status: 400 }
      );
    }
    await prisma.$transaction([
      prisma.caissePayeur.deleteMany({ where: { cashRegisterId: id } }),
      prisma.caissePayeur.createMany({ data: userIds.map((userId) => ({ userId, cashRegisterId: id })) }),
    ]);
    return NextResponse.json({ payeurIds: userIds });
  } catch (error) {
    console.error(`Erreur lors de l'enregistrement des payeurs de la caisse ${id} :`, error);
    return NextResponse.json({ error: "Erreur interne du serveur" }, { status: 500 });
  }
}
