import React from "react";

interface SidebarHeaderProps {
  collapsed: boolean;
}

export const SidebarHeader: React.FC<SidebarHeaderProps> = ({ collapsed }) => {
  return (
    <div
      className={`px-4 h-16 border-sidebar-border border-b flex items-center ${
        collapsed ? "justify-center" : "justify-between"
      }`}
    >
      <div className="flex items-center min-w-0 gap-2.5">
        <div className="h-8 w-8 rounded-sm bg-primary text-primary-foreground flex items-center justify-center shrink-0 font-display font-semibold text-base tracking-tight">
          C
        </div>
        {!collapsed && (
          <div className="min-w-0 leading-tight">
            <h1 className="text-lg font-display font-semibold tracking-tight text-foreground truncate">
              CEJJAS Monitor
            </h1>
            <span className="block text-[10px] font-mono uppercase tracking-[0.14em] text-muted-foreground">
              INFRAESTRUCTURA • TI
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
