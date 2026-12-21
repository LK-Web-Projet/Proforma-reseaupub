import { requireAnyPage, requirePermission } from "@/lib/authz";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { refusLienCompte } from "@/lib/commercialCompteServeur";

// GET /api/gestionnaires - Récupérer tous les gestionnaires
// (aussi pour la page Clients : choix du commercial attitré d'un client ou d'un prospect)
export async function GET() {
  const refusAcces = await requireAnyPage(["commercial", "proforma", "client"]);
  if (refusAcces) return refusAcces;
  try {
    const gestionnaires = await prisma.gestionnaire.findMany({ include: { user: { select: { id: true, nom: true, email: true } } } });
    return NextResponse.json(gestionnaires);
  } catch (error) {
    console.error("Erreur lors de la récupération des gestionnaires :", error);
    return NextResponse.json(
      { error: "Erreur Interne du Serveur" },
      { status: 500 }
    );
  }
}

// POST /api/gestionnaires - Créer un nouveau gestionnaire
export async function POST(request: Request) {
  const droitsAcces = await requirePermission("commercial.creer");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  try {
    const { nom, prenom, email, telephone, userId } = await request.json();

    if (!nom || !prenom || !email) {
      return NextResponse.json(
        { error: "Nom, prénom et email sont requis." },
        { status: 400 }
      );
    }
    // Compte utilisateur du commercial (facultatif) : existant, actif, pas déjà relié à un autre.
    const compte = typeof userId === "string" && userId ? userId : null;
    const refusCompte = await refusLienCompte(prisma, compte, null);
    if (refusCompte) return NextResponse.json({ error: refusCompte }, { status: 409 });

    const newGestionnaire = await prisma.gestionnaire.create({
      data: {
        nom,
        prenom,
        email: String(email).trim().toLowerCase(),
        telephone,
        userId: compte,
      },
    });

    return NextResponse.json(newGestionnaire, { status: 201 });
  } catch (error) {
    console.error("Erreur lors de la création du gestionnaire :", error);
    // Gérer le cas où l'email est déjà pris (P2002)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (error instanceof Error && 'code' in error && (error as any).code === 'P2002') {
        return NextResponse.json(
            { error: "Un gestionnaire avec cet email existe déjà." },
            { status: 409 } // 409 Conflict
        );
    }
    return NextResponse.json(
      { error: "Erreur Interne du Serveur" },
      { status: 500 }
    );
  }
}