"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next-nprogress-bar";
import { KeyRound, LogOut } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import FormulaireMotDePasse from "@/components/auth/FormulaireMotDePasse";
import { seDeconnecter } from "@/components/auth/BoutonDeconnexion";
import { cn } from "@/lib/utils";
import { APP_VERSION } from "@/lib/version";
import { usePathname } from "next/navigation";
import Link, { useLinkStatus } from "next/link";
import {
  Building2,
  Calendar,
  Home,
  Plus,
  UserRoundPlus,
  BarChart,
  ChevronRight,
  FileText,
  Users,
  Briefcase,
  Landmark,
  Wallet,
  FileDown,
  CreditCard,
  Settings,
  Loader2,
  ClipboardList,
  ShieldCheck,
  Package,
  PiggyBank,
  FilePlus,
  Eye,
  Search,
  BookOpen,
  ListTodo,
  Columns3,
  CalendarDays,
  TrendingUp,
  FileSpreadsheet,
  Gauge,
  Combine,
  type LucideIcon,
} from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
} from "@/components/ui/sidebar";
import type { PageKey } from "@/lib/permissions";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { useDroits } from "@/components/DroitsProvider";
import { InstallerApplication } from "@/components/pwa/InstallerApplication";

// Menu facture.
const dashboard = [
  {
    title: "Tableau de bors",
    url: "/dashboard",
    icon: BarChart,
  },
  {
    title: "Rapports",
    url: "/dashboard/rapports",
    icon: ClipboardList,
  },
];

const facture = [
  {
    title: "Facture proforma",
    url: "/facture",
    icon: Home,
  },
  {
    title: "Nouvelle Facture",
    url: "/facture/new",
    icon: Plus,
    droit: "proforma.creer",
  },
];

// Menu client.
const client = [
  {
    title: "Tableau de bord commercial",
    url: "/client/tableau-de-bord",
    icon: Gauge,
  },
  {
    title: "Clients et prospects",
    url: "/client",
    icon: Calendar,
  },
  {
    title: "Ma journée",
    url: "/client/journee",
    icon: ListTodo,
  },
  {
    title: "Pipeline",
    url: "/client/pipeline",
    icon: Columns3,
  },
  {
    title: "Agenda",
    url: "/client/agenda",
    icon: CalendarDays,
  },
  {
    title: "Rapports commerciaux",
    url: "/client/rapports",
    icon: TrendingUp,
  },
  {
    title: "Importer des prospects",
    url: "/client/import",
    icon: FileSpreadsheet,
    droit: "client.importer",
  },
  {
    title: "Doublons",
    url: "/client/doublons",
    icon: Combine,
    droit: "client.fusionner",
  },
];
const Commercial = [
  {
    title: "Commerciale",
    url: "/gestionnaire",
    icon: Calendar,
  },
  {
    title: "Nouveau Commercial",
    url: "/gestionnaire/new",
    icon: UserRoundPlus,
    droit: "commercial.creer",
  },
];

const fournisseur = [
  {
    title: "Liste Prestataires",
    url: "/fournisseur",
    icon: Users,
  },
  {
    title: "Liste Factures",
    url: "/fournisseur/factures",
    icon: FileText,
  },
  {
    title: "Bons de Commande",
    url: "/fournisseur/commandes",
    icon: ClipboardList,
  },
  {
    title: "Départements",
    url: "/fournisseur/departements",
    icon: Building2,
  },
];

const produitsNav = [
  {
    title: "Liste des produits",
    url: "/produits",
    icon: Package,
  },
  {
    title: "Statistiques",
    url: "/produits/statistiques",
    icon: BarChart,
  },
];

const finance = [
  {
    title: "Journal de Caisse",
    url: "/journal-caisse",
    icon: Wallet,
  },
  {
    title: "Export journal de Caisse",
    url: "/journal-caisse/export",
    icon: FileDown,
    droit: "finance.exporter",
  },
  {
    title: "Contrôle et clôture",
    url: "/journal-caisse/controle",
    icon: ShieldCheck,
  },
  {
    title: "Moyens de paiement",
    url: "/journal-caisse/moyens-paiement",
    icon: CreditCard,
  },
];

// Section Budget — page cochée par rôle depuis le 2026-11-25 (Paramètres > Rôles). Avec la page,
// on fait des demandes et on voit les siennes ; la visibilité de toutes les demandes dépend des
// droits budget du rôle (voir lib/budgetAuth.ts).
const budget = [
  {
    title: "Faire une demande",
    url: "/budget/nouvelle-demande",
    icon: FilePlus,
  },
  {
    title: "Voir les demandes",
    url: "/budget/demandes",
    icon: Eye,
  },
];

interface NavItem {
  title: string;
  url: string;
  icon: LucideIcon;
  /** Droit d'action exigé pour afficher le lien (ex. créer). */
  droit?: string;
}

// Affiche l'icône du lien, remplacée par un loader pendant la navigation vers ce lien.
// useLinkStatus() ne fonctionne que dans un descendant du <Link> correspondant.
function NavLinkIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { pending } = useLinkStatus();
  if (pending) {
    return <Loader2 className="w-4 h-4 shrink-0 animate-spin" />;
  }
  return <Icon className="w-4 h-4 shrink-0" />;
}

function NavLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const { peut } = useDroits();
  if (item.droit && !peut(item.droit)) return null;
  const isActive = pathname === item.url;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild>
        <Link
          href={item.url}
          className={cn(
            "flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
            isActive
              ? "bg-primary/10 text-primary font-medium"
              : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          )}
        >
          <NavLinkIcon icon={item.icon} />
          <span className="truncate">{item.title}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  // Sections et compte lus en base (components/DroitsProvider.tsx, GET /api/me/droits).
  const { droits, utilisateur, nonConnecte, charge } = useDroits();
  const canSeePage = (key: PageKey) => !!droits?.pages.includes(key);
  const voitBudget = canSeePage("budget");
  const [motDePasseOuvert, setMotDePasseOuvert] = useState(false);

  const router = useRouter();
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isFactureOpen, setIsFactureOpen] = useState(true);
  const [isClientOpen, setIsClientOpen] = useState(false);
  const [isCommercialOpen, setIsCommercialOpen] = useState(false);
  const [isFournisseurOpen, setIsFournisseurOpen] = useState(false);
  const [isProduitsOpen, setIsProduitsOpen] = useState(false);
  const [isFinanceOpen, setIsFinanceOpen] = useState(false);
  const [isBudgetOpen, setIsBudgetOpen] = useState(false);

  useEffect(() => {
    if (nonConnecte) router.push("/sign-in"); // Session absente, expirée ou coupée
  }, [nonConnecte, router]);

  if (!charge || !utilisateur) {
    return null;
  }

  return (
    <Sidebar className="w-64 bg-white border-r border-gray-200 flex flex-col justify-between p-2">
      <SidebarHeader className="mb-2 gap-1">
        <div className="flex items-center gap-2 px-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-sm">
            RP
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-bold truncate">Finance reseaupub</h1>
            <p className="text-xs text-gray-500 truncate">
              Proforma &amp; Finance
            </p>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent className="gap-2">
        {/* Recherche (documents classés, résultats filtrés selon les droits), puis la cloche des
            notifications à droite, au bout de la ligne. */}
        <div className="flex items-center gap-1 pt-0.5">
          <SidebarMenu className="min-w-0 flex-1">
            <NavLink item={{ title: "Recherche", url: "/recherche", icon: Search }} />
          </SidebarMenu>
          <NotificationBell />
        </div>
        {canSeePage("dashboard") && (
        <Collapsible open={isDashboardOpen} onOpenChange={setIsDashboardOpen}>
          <CollapsibleTrigger asChild>
            <SidebarMenuButton>
              <BarChart className="w-5 h-5" />
              <span className="font-bold">Dashboard</span>
              <ChevronRight
                className={cn(
                  "ml-auto w-4 h-4 transition-transform",
                  isDashboardOpen && "rotate-90"
                )}
              />
            </SidebarMenuButton>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <SidebarMenu className="space-y-1 pl-2">
              {dashboard.map((item) => (
                <NavLink key={item.title} item={item} />
              ))}
            </SidebarMenu>
          </CollapsibleContent>
        </Collapsible>
        )}
        {canSeePage("proforma") && (
        <Collapsible
          open={isFactureOpen}
          onOpenChange={setIsFactureOpen}
          defaultOpen
        >
          <CollapsibleTrigger asChild>
            <SidebarMenuButton>
              <FileText className="w-5 h-5" />
              <span className="font-bold">Proforma</span>
              <ChevronRight
                className={cn(
                  "ml-auto w-4 h-4 font-bold transition-transform",
                  isFactureOpen && "rotate-90"
                )}
              />
            </SidebarMenuButton>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <SidebarMenu className="space-y-1 pl-2">
              {facture.map((item) => (
                <NavLink key={item.title} item={item} />
              ))}
            </SidebarMenu>
          </CollapsibleContent>
        </Collapsible>
        )}
        {canSeePage("client") && (
        <Collapsible open={isClientOpen} onOpenChange={setIsClientOpen}>
          <CollapsibleTrigger asChild>
            <SidebarMenuButton>
              <Users className="w-5 h-5" />
              <span className="font-bold">Client</span>
              <ChevronRight
                className={cn(
                  "ml-auto w-4 h-4 transition-transform",
                  isClientOpen && "rotate-90"
                )}
              />
            </SidebarMenuButton>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <SidebarMenu className="space-y-1 pl-2">
              {client.map((item) => (
                <NavLink key={item.title} item={item} />
              ))}
            </SidebarMenu>
          </CollapsibleContent>
        </Collapsible>
        )}
        {canSeePage("fournisseurs") && (
          <Collapsible
            open={isFournisseurOpen}
            onOpenChange={setIsFournisseurOpen}
          >
            <CollapsibleTrigger asChild>
              <SidebarMenuButton>
                <Building2 className="w-5 h-5" />
                <span className="font-bold">Prestataires</span>
                <ChevronRight
                  className={cn(
                    "ml-auto w-4 h-4 transition-transform",
                    isFournisseurOpen && "rotate-90"
                  )}
                />
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenu className="space-y-1 pl-2">
                {fournisseur.map((item) => (
                  <NavLink key={item.title} item={item} />
                ))}
              </SidebarMenu>
            </CollapsibleContent>
          </Collapsible>
        )}
        {canSeePage("produits") && (
          <Collapsible
            open={isProduitsOpen}
            onOpenChange={setIsProduitsOpen}
          >
            <CollapsibleTrigger asChild>
              <SidebarMenuButton>
                <Package className="w-5 h-5" />
                <span className="font-bold">Produits</span>
                <ChevronRight
                  className={cn(
                    "ml-auto w-4 h-4 transition-transform",
                    isProduitsOpen && "rotate-90"
                  )}
                />
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenu className="space-y-1 pl-2">
                {produitsNav.map((item) => (
                  <NavLink key={item.title} item={item} />
                ))}
              </SidebarMenu>
            </CollapsibleContent>
          </Collapsible>
        )}
        {canSeePage("commercial") && (
          <Collapsible
            open={isCommercialOpen}
            onOpenChange={setIsCommercialOpen}
          >
            <CollapsibleTrigger asChild>
              <SidebarMenuButton>
                <Briefcase className="w-5 h-5" />
                <span className="font-bold">Commercial</span>
                <ChevronRight
                  className={cn(
                    "ml-auto w-4 h-4 transition-transform",
                    isCommercialOpen && "rotate-90"
                  )}
                />
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenu className="space-y-1 pl-2">
                {Commercial.map((item) => (
                  <NavLink key={item.title} item={item} />
                ))}
              </SidebarMenu>
            </CollapsibleContent>
          </Collapsible>
        )}
        {canSeePage("finance") && (
          <Collapsible open={isFinanceOpen} onOpenChange={setIsFinanceOpen}>
            <CollapsibleTrigger asChild>
              <SidebarMenuButton>
                <Landmark className="w-5 h-5" />
                <span className="font-bold">Finance</span>
                <ChevronRight
                  className={cn(
                    "ml-auto w-4 h-4 transition-transform",
                    isFinanceOpen && "rotate-90"
                  )}
                />
              </SidebarMenuButton>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenu className="space-y-1 pl-2">
                {finance.map((item) => (
                  <NavLink key={item.title} item={item} />
                ))}
              </SidebarMenu>
            </CollapsibleContent>
          </Collapsible>
        )}
        {voitBudget && (
        <Collapsible open={isBudgetOpen} onOpenChange={setIsBudgetOpen}>
          <CollapsibleTrigger asChild>
            <SidebarMenuButton>
              <PiggyBank className="w-5 h-5" />
              <span className="font-bold">Budget</span>
              <ChevronRight
                className={cn(
                  "ml-auto w-4 h-4 transition-transform",
                  isBudgetOpen && "rotate-90"
                )}
              />
            </SidebarMenuButton>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <SidebarMenu className="space-y-1 pl-2">
              {budget.map((item) => (
                <NavLink key={item.title} item={item} />
              ))}
            </SidebarMenu>
          </CollapsibleContent>
        </Collapsible>
        )}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <NavLink item={{ title: "Aide", url: "/aide", icon: BookOpen }} />
        </SidebarMenu>
        {canSeePage("parametres") && (
          <SidebarMenu>
            <NavLink item={{ title: "Paramètres", url: "/parametres", icon: Settings }} />
          </SidebarMenu>
        )}
        <InstallerApplication className="mx-2 w-auto" />
        <div className="flex items-center gap-2 pl-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold uppercase">
            {(utilisateur.nom || utilisateur.email).slice(0, 2)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{utilisateur.nom}</div>
            <div className="truncate text-xs text-gray-400">{utilisateur.email}</div>
          </div>
          <button type="button" onClick={() => setMotDePasseOuvert(true)} title="Changer mon mot de passe" aria-label="Changer mon mot de passe" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900">
            <KeyRound className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => void seDeconnecter()} title="Se déconnecter" aria-label="Se déconnecter" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
        <Dialog open={motDePasseOuvert} onOpenChange={setMotDePasseOuvert}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Changer mon mot de passe</DialogTitle>
            </DialogHeader>
            <FormulaireMotDePasse apres={() => setMotDePasseOuvert(false)} />
          </DialogContent>
        </Dialog>
        <div className="border-t border-gray-200 pt-4 text-xs text-gray-500">
          <span>
            V-{APP_VERSION} © {new Date().getFullYear()} Proforma. All rights reserved. By Bryan Lk - lk.corp
          </span>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}