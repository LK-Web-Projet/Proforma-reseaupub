import { ZoneTactile } from "@/components/crm/ZoneTactile";
import { SuiviEchange } from "@/components/crm/SuiviEchange";

/**
 * Écrans clients et suivi commercial : utilisés sur le terrain, à la tablette (voir ZoneTactile). Au retour
 * de WhatsApp ou d'un appel lancé depuis l'application, SuiviEchange propose de noter l'échange.
 */
export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ZoneTactile />
      <SuiviEchange />
      {children}
    </>
  );
}
