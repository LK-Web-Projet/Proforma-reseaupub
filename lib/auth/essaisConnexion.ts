/**
 * Limite des essais de connexion ratés (docs/plan-auth-interne.md), par e-mail et par adresse IP.
 * En mémoire : suffisant pour un serveur unique ; les compteurs repartent à zéro au redémarrage.
 */

export const ESSAIS_MAX = 5;
export const FENETRE_MS = 15 * 60 * 1000;
export const BLOCAGE_MS = 15 * 60 * 1000;

interface Compteur {
  echecs: number;
  debut: number;
  bloqueJusqua: number;
}

const compteurs = new Map<string, Compteur>();

const cles = (email: string, ip: string | null) => [`email:${email.trim().toLowerCase()}`, ...(ip ? [`ip:${ip}`] : [])];

/** Secondes d'attente avant un nouvel essai (0 : essai permis). */
export function attenteAvantEssai(email: string, ip: string | null, maintenant = Date.now()): number {
  let attente = 0;
  for (const cle of cles(email, ip)) {
    const c = compteurs.get(cle);
    if (c && c.bloqueJusqua > maintenant) attente = Math.max(attente, Math.ceil((c.bloqueJusqua - maintenant) / 1000));
  }
  return attente;
}

/** Note un essai raté ; au 5e dans les 15 minutes, bloque 15 minutes. */
export function noterEchec(email: string, ip: string | null, maintenant = Date.now()): void {
  for (const cle of cles(email, ip)) {
    let c = compteurs.get(cle);
    if (!c || maintenant - c.debut >= FENETRE_MS) {
      c = { echecs: 0, debut: maintenant, bloqueJusqua: 0 };
      compteurs.set(cle, c);
    }
    c.echecs += 1;
    // Une IP partagée (bureau) a plus de marge qu'un e-mail.
    const max = cle.startsWith("ip:") ? ESSAIS_MAX * 4 : ESSAIS_MAX;
    if (c.echecs >= max) c.bloqueJusqua = maintenant + BLOCAGE_MS;
  }
  if (compteurs.size > 10_000) {
    for (const [cle, c] of compteurs) if (maintenant - c.debut >= FENETRE_MS && c.bloqueJusqua <= maintenant) compteurs.delete(cle);
  }
}

/** Connexion réussie : le compteur de l'e-mail repart à zéro. */
export function noterReussite(email: string): void {
  compteurs.delete(`email:${email.trim().toLowerCase()}`);
}

/** Pour les tests. */
export function viderEssais(): void {
  compteurs.clear();
}
