import { Activity, AlertTriangle, CheckCircle, Pause, X } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusFilter } from "./types";
import { useLanguage } from "@/contexts/LanguageContext";

interface StatusFilterTabsProps {
  statusFilter: StatusFilter;
  onStatusFilterChange: (value: StatusFilter) => void;
}

export function StatusFilterTabs({
  statusFilter,
  onStatusFilterChange,
}: StatusFilterTabsProps) {
  const { language } = useLanguage();
  const isEs = language === "es";

  const triggerClass =
    "rounded-full flex items-center gap-1.5 text-muted-foreground transition-all data-[state=active]:bg-primary/20 data-[state=active]:text-primary data-[state=active]:border data-[state=active]:border-primary/40 data-[state=active]:shadow-[0_0_12px_rgba(0,229,255,0.2)]";

  return (
    <Tabs
      value={statusFilter}
      onValueChange={(value) => onStatusFilterChange(value as StatusFilter)}
      className="w-full"
    >
      <TabsList className="grid grid-cols-5 w-full max-w-lg rounded-full bg-card/90 border border-border/80 p-1">
        <TabsTrigger value="all" className={triggerClass}>
          <Activity className="h-3.5 w-3.5" />
          <span>{isEs ? "Todos" : "All"}</span>
        </TabsTrigger>
        <TabsTrigger value="up" className={triggerClass}>
          <CheckCircle className="h-3.5 w-3.5" />
          <span>{isEs ? "En línea" : "Up"}</span>
        </TabsTrigger>
        <TabsTrigger value="down" className={triggerClass}>
          <X className="h-3.5 w-3.5" />
          <span>{isEs ? "Caídos" : "Down"}</span>
        </TabsTrigger>
        <TabsTrigger value="warning" className={triggerClass}>
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>{isEs ? "Alerta" : "Warning"}</span>
        </TabsTrigger>
        <TabsTrigger value="paused" className={triggerClass}>
          <Pause className="h-3.5 w-3.5" />
          <span>{isEs ? "Pausa" : "Paused"}</span>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
