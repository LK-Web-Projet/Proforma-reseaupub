import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requirePermission } from "@/lib/authz";
import { clientDansPortee } from "@/lib/clientPortee";
import { RefusContact, supprimerContact } from "@/lib/crmContactsServeur";
import { auteurDepuisUtilisateur } from "@/lib/proformaHistoriqueServeur";

/**
 * DELETE /api/contacts/[id] — efface un contact pour de bon (erreur de saisie). Droit « Supprimer un
 * contact ». Pour une personne qui a simplement quitté le client : POST /api/contacts/[id]/depart.
 */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const droits = await requirePermission("client.supprimerContact");
  if (droits instanceof NextResponse) return droits;
  const { id } = await params;
  try {
    const c = await prisma.contactClient.findUnique({ where: { id }, select: { clientId: true } });
    if (!c) return NextResponse.json({ error: "Contact introuvable." }, { status: 404 });
    if (!(await clientDansPortee(prisma, droits, c.clientId))) return NextResponse.json({ error: "Ce client n'est pas dans votre portée." }, { status: 403 });
    const auteur = await auteurDepuisUtilisateur(prisma, droits.userId);
    await prisma.$transaction((tx) => supprimerContact(tx, id, auteur ?? { email: droits.email }));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof RefusContact) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Erreur lors de la suppression du contact :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
