// Exécuté une seule fois à chaque démarrage du serveur Next.js (voir la doc Next.js sur
// `instrumentation.ts`). Les comptes se gèrent dans Proforma (docs/plan-auth-interne.md) : plus de
// synchronisation avec Clerk au démarrage. Premier admin d'une base neuve : scripts/creer-admin.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Tâches planifiées internes (clôture des budgets mensuels, état du soir) — seulement sur le
    // serveur de production : SCHEDULER_ENABLED=true dans son .env, jamais en local (base partagée).
    if (process.env.SCHEDULER_ENABLED === "true" && process.env.NEXT_PHASE !== "phase-production-build") {
      try {
        const { demarrerPlanificateur } = await import("@/lib/taches/planificateur");
        demarrerPlanificateur();
      } catch (error) {
        console.error("[planificateur] Démarrage impossible :", error);
      }
    }
  }
}
