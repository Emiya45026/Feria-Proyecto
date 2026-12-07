import React from "react";
import { SidebarHeader } from "./sidebar/SidebarHeader";
import { MainNavigation } from "./sidebar/MainNavigation";
import { SettingsPanel } from "./sidebar/SettingsPanel";
import { useSidebar } from "@/contexts/SidebarContext";
import { cn } from "@/lib/utils";

export const Sidebar = () => {
  const { sidebarCollapsed, isMobileOpen, toggleMobileMenu } = useSidebar();

  return (
    <>
      <div
        aria-hidden={!isMobileOpen}
        className={cn(
          "fixed inset-0 bg-black/45 backdrop-blur-[1.5px] z-40 lg:hidden transition-opacity duration-200 ease-out-expo",
          isMobileOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        )}
        onClick={toggleMobileMenu}
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 lg:static lg:block transition-[width,transform] duration-200 ease-drawer border-r flex flex-col h-full bg-sidebar border-sidebar-border",
          isMobileOpen ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0",
          !isMobileOpen && sidebarCollapsed ? "lg:w-16" : "lg:w-64"
        )}
      >
        <SidebarHeader collapsed={!isMobileOpen && sidebarCollapsed} />

        <div className="flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar">
          <MainNavigation collapsed={!isMobileOpen && sidebarCollapsed} />
        </div>

        <SettingsPanel collapsed={!isMobileOpen && sidebarCollapsed} />
      </aside>
    </>
  );
};
