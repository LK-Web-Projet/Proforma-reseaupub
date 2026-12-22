"use client";

import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export function PositionedSidebarTrigger() {
  const { state, isMobile } = useSidebar();

  // Téléphone : le menu s'ouvre par « Plus » dans la barre du bas (components/pwa/CoqueMobile.tsx).
  if (isMobile) return null;

  return (
    <SidebarTrigger
      className={cn(
        "fixed top-4 z-20 transition-all duration-300 ease-in-out",
        "transform -translate-x-1/2", // Center the button on the edge
        state === "expanded"
          ? "left-[calc(var(--sidebar-width)-20px)]"
          : "left-[calc(var(--sidebar-width-icon)-20px)]"
      )}
    />
  );
}
