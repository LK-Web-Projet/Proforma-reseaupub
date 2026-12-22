import webpush from "web-push";
import prisma from "@/lib/prisma";
import { abonnementPerime, construireCharge, DUREE_CONSERVATION_S, ECHECS_MAX } from "@/lib/pushContenu";

/**
 * Notifications sur l'appareil (PWA, « push ») : envoi aux téléphones, tablettes et PC où la personne les
 * a activées, même application fermée. Appelé par lib/notifications/notifier.ts à chaque notification de
 * la cloche : jamais bloquant, une erreur n'empêche ni la cloche ni l'e-mail.
 *
 * Clés (à générer une fois : `npx web-push generate-vapid-keys`) dans le .env : VAPID_PUBLIC_KEY,
 * VAPID_PRIVATE_KEY, VAPID_SUJET (« mailto:… » ou adresse du site). Sans clés, rien ne part (et l'écran
 * dit que les notifications sur l'appareil ne sont pas encore disponibles).
 */

let configure: boolean | null = null;

export function clePubliquePush(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

function preparer(): boolean {
  if (configure !== null) return configure;
  const publique = clePubliquePush();
  const privee = process.env.VAPID_PRIVATE_KEY?.trim();
  const sujet = process.env.VAPID_SUJET?.trim() || "mailto:informatique@reseaupub.com";
  if (!publique || !privee) {
    console.warn("[push] Clés VAPID absentes : notifications sur l'appareil désactivées.");
    configure = false;
    return false;
  }
  try {
    webpush.setVapidDetails(sujet, publique, privee);
    configure = true;
  } catch (error) {
    console.error("[push] Clés VAPID invalides :", error);
    configure = false;
  }
  return configure;
}

export const pushDisponible = () => preparer();

type Abonnement = { id: string; endpoint: string; p256dh: string; auth: string };

/** Envoie à un abonnement ; renvoie true si c'est parti. Gère les abonnements périmés et les échecs. */
async function envoyerA(a: Abonnement, charge: string): Promise<boolean> {
  try {
    await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, charge, {
      TTL: DUREE_CONSERVATION_S,
      urgency: "high",
    });
    await prisma.abonnementPush.update({ where: { id: a.id }, data: { utiliseAt: new Date(), echecs: 0 } }).catch(() => {});
    return true;
  } catch (error) {
    const statut = (error as { statusCode?: number }).statusCode;
    if (abonnementPerime(statut)) {
      await prisma.abonnementPush.delete({ where: { id: a.id } }).catch(() => {});
    } else {
      const maj = await prisma.abonnementPush.update({ where: { id: a.id }, data: { echecs: { increment: 1 } }, select: { echecs: true } }).catch(() => null);
      if (maj && maj.echecs >= ECHECS_MAX) await prisma.abonnementPush.delete({ where: { id: a.id } }).catch(() => {});
      console.error(`[push] Échec d'envoi (${statut ?? "réseau"}) :`, (error as Error).message);
    }
    return false;
  }
}

/**
 * Envoie une notification aux appareils des personnes (par e-mail, comme la cloche), avec le nombre de
 * non lues de chacune pour la pastille de l'icône. Renvoie le nombre d'appareils atteints.
 */
export async function envoyerPush(emails: string[], n: { titre: string; message: string; lien?: string | null; tag?: string }): Promise<number> {
  if (emails.length === 0 || !preparer()) return 0;
  const users = await prisma.user.findMany({
    where: { active: true, email: { in: emails, mode: "insensitive" }, abonnementsPush: { some: {} } },
    select: { email: true, abonnementsPush: { select: { id: true, endpoint: true, p256dh: true, auth: true } } },
  });
  let atteints = 0;
  for (const u of users) {
    const nonLues = await prisma.notification.count({ where: { destinataireEmail: u.email.toLowerCase(), luAt: null } }).catch(() => undefined);
    const charge = JSON.stringify(construireCharge({ ...n, nonLues }));
    const resultats = await Promise.all(u.abonnementsPush.map((a) => envoyerA(a, charge)));
    atteints += resultats.filter(Boolean).length;
  }
  return atteints;
}

/** Notification d'essai vers les appareils d'une personne (bouton « Envoyer un essai »). */
export async function envoyerEssai(userId: string): Promise<{ atteints: number; total: number }> {
  if (!preparer()) return { atteints: 0, total: 0 };
  const abonnements = await prisma.abonnementPush.findMany({ where: { userId }, select: { id: true, endpoint: true, p256dh: true, auth: true } });
  const charge = JSON.stringify(
    construireCharge({ titre: "Notifications activées", message: "Vous recevrez ici les notifications de Reseaupub, même application fermée.", lien: "/notifications", tag: "essai" })
  );
  const resultats = await Promise.all(abonnements.map((a) => envoyerA(a, charge)));
  return { atteints: resultats.filter(Boolean).length, total: abonnements.length };
}
