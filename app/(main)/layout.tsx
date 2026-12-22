// Page: app/(main)/layout.tsx
import type { Metadata } from "next";


export const metadata: Metadata = {
  title: "Facturation Proforma",
  description:
    "Système de facturation proforma avec Next.js, Prisma, Shadcn UI",
};


import { SidebarProvider } from "../../components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { Toaster } from "@/components/ui/sonner";
import { PositionedSidebarTrigger } from "@/components/positioned-sidebar-trigger";
import { DroitsProvider } from "@/components/DroitsProvider";
import { ServiceArrierePlan } from "@/components/pwa/ServiceArrierePlan";
import { AjustementTablette, BarreBasMobile, BarreHautMobile } from "@/components/pwa/CoqueMobile";
import { ZoneTactile } from "@/components/crm/ZoneTactile";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <DroitsProvider>
    <SidebarProvider>
      <AppSidebar />
      <PositionedSidebarTrigger />
      {/* min-w-0 : la zone de contenu peut rétrécir à côté du menu (sinon un tableau large fait défiler
          toute la page) ; pas de w-full, qui s'ajoutait à la marge gauche et faisait déborder la page. */}
      {/* Téléphone : barre du haut dans le contenu, barre de raccourcis en bas (place réservée en bas du
          contenu), marges réduites. Tablette et PC : menu latéral. Zones sûres : encoche, barre de geste. */}
      <main className="min-w-0 h-full flex-1 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[calc(5rem+env(safe-area-inset-bottom))] md:p-4 lg:ml-6">
        <BarreHautMobile />
        {children}
      </main>
      <BarreBasMobile />
      <AjustementTablette />
      {/* Tablette et téléphone : boutons, champs et fenêtres agrandis au doigt dans toute l'application. */}
      <ZoneTactile />
      {/* Téléphone : les messages s'affichent au-dessus de la barre de raccourcis. */}
      <Toaster mobileOffset={{ bottom: "calc(5rem + env(safe-area-inset-bottom))" }} />
      <ServiceArrierePlan />
    </SidebarProvider>
    </DroitsProvider>
  );
}
