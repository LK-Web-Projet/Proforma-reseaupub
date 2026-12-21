import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { clientDansPortee } from "@/lib/clientPortee";
import { reactiverContact, RefusContact } from "@/lib/crmContactsServeur";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

/** POST /api/contacts/[id]/reactiver — un ancien contact redevient une personne à contacter du client. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.modifier");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  try {
    const c = await prisma.contactClient.findUnique({ where: { id }, select: { clientId: true } });
    if (!c) return NextResponse.json({ error: "Contact introuvable." }, { status: 404 });
    if (!(await clientDansPortee(prisma, droits, c.clientId))) return NextResponse.json({ error: "Ce client n'est pas dans votre portée." }, { status: 403 });
    const auteur = await auteurDepuisUtilisateur(prisma, droits.userId);
    const contact = await prisma.$transaction((tx) => reactiverContact(tx, id, auteur ?? { email: droits.email }));
    return NextResponse.json(contact);
  } catch (error) {
    if (error instanceof RefusContact) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors de la réactivation du contact :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
