/** Vérifie le compte de connexion des captures (connexion par le formulaire de Proforma). Ne crée rien. */
export default async function preparation() {
  if (!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD) {
    throw new Error("Indiquez E2E_ADMIN_EMAIL et E2E_ADMIN_PASSWORD (voir e2e-captures/README.md).");
  }
}
