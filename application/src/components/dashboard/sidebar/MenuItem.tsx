import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface MenuItemProps {
  id: string;
  path: string | null;
  icon: LucideIcon;
  translationKey: string;
  color: string;
  hasNavigation: boolean;
  collapsed: boolean;
}

export const MenuItem: React.FC<MenuItemProps> = ({
  path,
  icon: Icon,
  translationKey,
  hasNavigation,
  collapsed,
}) => {
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const isActive = path && location.pathname === path;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (hasNavigation && path) {
      navigate(path);
    }
  };

  return (
    <button
      type="button"
      className={cn(
        "group relative w-full flex items-center mb-0.5 rounded-sm cursor-pointer transition-[background-color,color,border-color] duration-150 border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        collapsed ? "p-2.5 justify-center" : "py-2 px-3",
        isActive
          ? "bg-card text-foreground border-border font-medium"
          : "border-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
      )}
      onClick={handleClick}
      title={collapsed ? t(translationKey) : ""}
    >
      {isActive && !collapsed && (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-[hsl(var(--clay))]" />
      )}

      <Icon
        className={cn(
          "h-4 w-4 shrink-0 transition-colors duration-150",
          isActive
            ? "text-[hsl(var(--clay))]"
            : "text-muted-foreground group-hover:text-foreground"
        )}
      />

      {!collapsed && (
        <span className="ml-2.5 text-[13px] truncate">
          {t(translationKey)}
        </span>
      )}
    </button>
  );
};
