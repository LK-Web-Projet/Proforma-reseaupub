import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { clientDansPortee } from "@/lib/clientPortee";
import { departContact, RefusContact, schemaDepartContact } from "@/lib/crmContactsServeur";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

/**
 * POST /api/contacts/[id]/depart — la personne ne fait plus partie de ce client (date, motif) ; si elle
 * travaille désormais chez un autre client, elle y est ajoutée comme contact, reliée à son ancienne fiche.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.modifier");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  const lu = schemaDepartContact.safeParse(await request.json().catch(() => null));
  if (!lu.success) return NextResponse.json({ error: lu.error.issues[0]?.message ?? "Demande invalide." }, { status: 400 });
  try {
    const c = await prisma.contactClient.findUnique({ where: { id }, select: { clientId: true } });
    if (!c) return NextResponse.json({ error: "Contact introuvable." }, { status: 404 });
    if (!(await clientDansPortee(prisma, droits, c.clientId))) return NextResponse.json({ error: "Ce client n'est pas dans votre portée." }, { status: 403 });
    const auteur = await auteurDepuisUtilisateur(prisma, droits.userId);
    const r = await prisma.$transaction((tx) => departContact(tx, id, lu.data, auteur ?? { email: droits.email }));
    return NextResponse.json(r);
  } catch (error) {
    if (error instanceof RefusContact) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors du départ du contact :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
