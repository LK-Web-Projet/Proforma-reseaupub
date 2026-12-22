import { clerkSetup } from "@clerk/testing/playwright";

/** Jeton de test Clerk (connexion automatique du navigateur de test). Ne crée rien. */
export default async function preparation() {
  if (!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD) {
    throw new Error("Indiquez E2E_ADMIN_EMAIL et E2E_ADMIN_PASSWORD (voir e2e-captures/README.md).");
  }
  await clerkSetup({ publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY });
}
