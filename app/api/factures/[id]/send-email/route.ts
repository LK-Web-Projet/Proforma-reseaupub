import { numeroAvecVersion } from "@/lib/proformaVersion";
import { refusHorsPortee } from "@/lib/proformaPortee";
import { requirePermission } from "@/lib/authz";
import { auteurDepuisUtilisateur, journaliserProforma } from "@/lib/proformaHistoriqueServeur";
import { libelleStatutProforma } from "@/lib/proformaHistorique";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import nodemailer from "nodemailer";
import { generateInvoicePdf } from "@/lib/pdf";
import { refusParRemise } from "@/lib/remiseProformaServeur";

    function getSalutation() {
  const currentHour = new Date().getHours();

  if (currentHour < 12) {
    return "Bonjour";
  } else if (currentHour < 18) {
    return "Bonsoir";
  } else {
    return "Bonsoir";
  }
} 
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> } // params est un Promise dans App Router
) {
  const droitsAcces = await requirePermission("proforma.envoyer");
  if (droitsAcces instanceof NextResponse) return droitsAcces;
  const { id } = await context.params; // ✅ On attend params pour éviter le warning Next.js
  const horsPortee = await refusHorsPortee(droitsAcces, id);
  if (horsPortee) return horsPortee;

  try {
    console.log(`📨 Envoi de l'email pour la facture ID: ${id}`);

    const facture = await prisma.invoice.findUnique({
      where: { id },
      include: {
        client: true,
        produits: true,
        echeances: { orderBy: { ordre: "asc" } },
        gestionnaires: {
          select: {
            gestionnaire: {
              select: { email: true },
            },
          },
        },
      },
    });

    if (!facture) {
      return new NextResponse("Facture non trouvée", { status: 404 });
    }

    // Remise au-dessus du seuil pas encore accordée (ou refusée) : rien ne part chez le client.
    const refusRemise = refusParRemise(facture.remiseAccord, facture.remiseTaux);
    if (refusRemise) return NextResponse.json({ error: refusRemise }, { status: 409 });

    if (!facture.client?.email?.trim()) {
      return new NextResponse("L'e-mail du client n'est pas renseigné", {
        status: 400,
      });
    }

    // Récupération de la configuration entreprise
    const { getEntrepriseConfig } = await import("@/lib/entreprise");
    const entreprise = await getEntrepriseConfig();

    // Génération du PDF
    const pdfBytes = await generateInvoicePdf(facture, entreprise);

    // Config du transporteur
    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: Number(process.env.EMAIL_PORT),
      secure: process.env.EMAIL_SECURE === "true",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

    // 📩 Destinataires BCC
    const bccList: string[] = [
      "informatique@reseaupub.com",
      "alimatou.akadiri@reseaupub.com"
    ];

    // ✅ Ajout uniquement des emails valides des gestionnaires (si présents)
    if (facture.gestionnaires?.length) {
      const gestionnaireEmails = facture.gestionnaires
        .map((g) => g.gestionnaire?.email?.trim())
        .filter((email): email is string => Boolean(email));

      if (gestionnaireEmails.length > 0) {
        bccList.push(...gestionnaireEmails);
      }
    }


    const salutation = getSalutation();
    // 📧 Options d'email
    const mailOptions = {
      from: process.env.EMAIL_FROM,
      to: facture.client.email,
      subject: `Facture Proforma N°${numeroAvecVersion(facture.numero, facture.version)} - ${facture.objet}`,
      cc: "karamatouagbetou@reseaupub.com",
      bcc: bccList.join(", "),
      html: `
        <p>${salutation} ${facture.client.nom},</p>
        <p>Nous vous prions de recevoir ci-joint la proforma n°<strong>${numeroAvecVersion(facture.numero, facture.version)}</strong>  liée à votre demande <strong>${facture.objet}</strong>.</p>
        <p>N'hésitez pas à nous contacter pour toute question.</p>
        <p>Cordialement,</p>
        <p>L'équipe de ${facture.societeNom}</p>
      `,
      attachments: [
        {
          filename: `facture-${numeroAvecVersion(facture.numero, facture.version)}-${facture.objet}-${facture.client.nom}.pdf`,
          content: Buffer.from(pdfBytes),
          contentType: "application/pdf",
        },
      ],
    };

    // 📤 Envoi de l'email
    await transporter.sendMail(mailOptions);

    // 📝 Mise à jour du statut
    // Seul un brouillon devient « Envoyée » : renvoyer une proforma validée ou payée ne doit
    // pas la faire reculer (elle sortirait des ventes et des encaissements).
    const statutAvant = facture.statut;
    const passeEnEnvoyee = statutAvant === "Brouillon";
    // Le client a maintenant vu cette version : la modifier ensuite créera une nouvelle version.
    await prisma.invoice.update({
      where: { id },
      data: { versionPartagee: true, ...(passeEnEnvoyee ? { statut: "Envoyer" as const } : {}) },
    });
    const auteurHisto = (await auteurDepuisUtilisateur(prisma, droitsAcces.userId)) ?? { email: droitsAcces.email };
    await journaliserProforma(prisma, id, "EMAIL_ENVOYE", `Proforma ${numeroAvecVersion(facture.numero, facture.version)} envoyée par e-mail à ${facture.client.email}`, auteurHisto, { destinataire: facture.client.email });
    if (passeEnEnvoyee) {
      await journaliserProforma(prisma, id, "STATUT", `Statut : ${libelleStatutProforma(statutAvant)} → Envoyée (envoi par e-mail)`, auteurHisto, { ancien: statutAvant, nouveau: "Envoyer" });
    }

    return new NextResponse("E-mail envoyé avec succès", { status: 200 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (error: any) {
    console.error("❌ Erreur lors de l'envoi de l'e-mail: ou Mail du client non renseigné", error);
    return new NextResponse(`Erreur interne du serveur: ${error.message}`, {
      status: 500,
    });
  }
}
