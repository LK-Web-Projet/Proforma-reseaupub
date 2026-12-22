import { SuiviEchange } from "@/components/crm/SuiviEchange";

/**
 * Écrans clients et suivi commercial. Au retour de WhatsApp ou d'un appel lancé depuis l'application,
 * SuiviEchange propose de noter l'échange. (La couche tactile, ZoneTactile, couvre toute l'application :
 * app/(main)/layout.tsx.)
 */
export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SuiviEchange />
      {children}
    </>
  );
}
