import { ZoneTactile } from "@/components/crm/ZoneTactile";

/** Écrans clients et suivi commercial : utilisés sur le terrain, à la tablette (voir ZoneTactile). */
export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ZoneTactile />
      {children}
    </>
  );
}
