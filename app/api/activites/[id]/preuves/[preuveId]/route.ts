import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getDroits } from "@/lib/authz";
import { clientDansPortee } from "@/lib/clientPortee";
import { lireFichierPrive } from "@/lib/stockagePrive";

/**
 * GET /api/activites/[id]/preuves/[preuveId] — affiche une capture jointe à une activité, pour qui a la
 * page Clients et voit ce client. Jamais mise en cache partagé.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; preuveId: string }> }) {
  const droits = await getDroits();
  if (droits instanceof NextResponse) return droits;
  if (!droits.pages.includes("client")) return NextResponse.json({ error: "Accès refusé pour cette section." }, { status: 403 });
  const { id, preuveId } = await params;
  try {
    const p = await prisma.preuveActivite.findFirst({
      where: { id: preuveId, activiteId: id },
      select: { chemin: true, nomFichier: true, typeFichier: true, activite: { select: { clientId: true } } },
    });
    if (!p) return NextResponse.json({ error: "Capture introuvable." }, { status: 404 });
    if (!(await clientDansPortee(prisma, droits, p.activite.clientId))) {
      return NextResponse.json({ error: "Ce client n'est pas dans votre portefeuille." }, { status: 403 });
    }
    const contenu = await lireFichierPrive(p.chemin).catch(() => null);
    if (!contenu) return NextResponse.json({ error: "Le fichier de cette capture est introuvable sur le serveur." }, { status: 410 });
    return new NextResponse(new Uint8Array(contenu), {
      headers: {
        "Content-Type": p.typeFichier,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(p.nomFichier)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Erreur lors de la lecture d'une capture :", error);
    return NextResponse.json({ error: "Erreur Interne du Serveur" }, { status: 500 });
  }
}
