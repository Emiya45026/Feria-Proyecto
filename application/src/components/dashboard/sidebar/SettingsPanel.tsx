import React, { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { Settings, ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { settingsMenuItems } from "./navigationData";
import { cn } from "@/lib/utils";

interface SettingsPanelProps {
  collapsed: boolean;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({ collapsed }) => {
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeSettingsItem, setActiveSettingsItem] = useState<string | null>("general");
  const [settingsPanelOpen, setSettingsPanelOpen] = useState(() => location.pathname === "/settings");

  useEffect(() => {
    if (location.pathname === "/settings") {
      setSettingsPanelOpen(true);
      const params = new URLSearchParams(location.search);
      const panel = params.get("panel");
      if (panel) {
        setActiveSettingsItem(panel);
      }
    }
  }, [location]);

  const handleSettingsItemClick = (item: string) => {
    setActiveSettingsItem(item);
  };

  const handleMenuItemClick = (path: string, event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    navigate(path, { replace: false });
  };

  const getMenuItemClasses = (isActive: boolean) =>
    cn(
      "px-2.5 py-1.5 rounded-sm flex items-center cursor-pointer transition-colors duration-150 border",
      isActive
        ? "bg-card text-foreground border-border font-medium"
        : "border-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
    );

  if (collapsed) {
    return (
      <div className="border-t border-sidebar-border bg-sidebar p-4 flex justify-center">
        <div
          onClick={(e) => handleMenuItemClick("/settings", e)}
          className="cursor-pointer"
          title={t("settingPanel")}
        >
          <Settings className="h-6 w-6 text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col border-t border-sidebar-border bg-sidebar p-4">
      <Collapsible open={settingsPanelOpen} onOpenChange={setSettingsPanelOpen} className="w-full flex flex-col flex-1">
        <CollapsibleTrigger className="flex items-center justify-between w-full mb-3 px-2 py-2 rounded-lg hover:bg-sidebar-accent transition-colors">
          <div className="flex items-center">
            <span className="font-medium tracking-wide text-sm">{t("settingPanel")}</span>
          </div>
          <div className="flex items-center text-primary">
            <Settings className="h-4 w-4 mr-1" />
            <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${settingsPanelOpen ? "rotate-180" : ""}`} />
          </div>
        </CollapsibleTrigger>

        <CollapsibleContent className="bg-sidebar flex-1 flex flex-col">
          <div className="max-h-[300px] overflow-y-auto custom-scrollbar relative pr-1">
            <ScrollArea className="h-full">
              <div className="space-y-1.5 pr-4">
                {settingsMenuItems.map((item) => (
                  <div
                    key={item.id}
                    className={getMenuItemClasses(activeSettingsItem === item.id)}
                    onClick={(e) => {
                      handleMenuItemClick(`/settings?panel=${item.id}`, e);
                      handleSettingsItemClick(item.id);
                    }}
                  >
                    <item.icon className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
                    <span className="text-[13px]">{t(item.translationKey)}</span>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};
