import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAnyPage } from "@/lib/authz";
import { doublonsProbables } from "@/lib/doublonsClient";

/**
 * GET /api/clients/doublons?nom=&ifu=&telephone=&email=&exclure= — clients ressemblants à une saisie
 * (avertissement à la création d'un client ou d'un prospect, lib/doublonsClient.ts). Ouvert aux mêmes
 * écrans que la liste des clients (page Clients, formulaire de proforma) ; ne renvoie que des noms.
 */
export async function GET(request: Request) {
  const refus = await requireAnyPage(["client", "proforma"]);
  if (refus) return refus;
  const q = new URL(request.url).searchParams;
  const saisie = {
    nom: q.get("nom")?.slice(0, 150) ?? null,
    ifu: q.get("ifu")?.slice(0, 30) ?? null,
    telephone: q.get("telephone")?.slice(0, 40) ?? null,
    email: q.get("email")?.slice(0, 120) ?? null,
  };
  if (!saisie.nom && !saisie.ifu && !saisie.telephone && !saisie.email) return NextResponse.json({ doublons: [] });
  try {
    const candidats = await prisma.client.findMany({
      select: { id: true, nom: true, ifu: true, telephone: true, email: true, contacts: { select: { telephone: true, email: true } } },
    });
    const doublons = doublonsProbables(saisie, candidats, q.get("exclure")).map(({ id, nom, raisons }) => ({ id, nom, raisons }));
    return NextResponse.json({ doublons });
  } catch (error) {
    console.error("Erreur lors de la recherche de doublons :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
