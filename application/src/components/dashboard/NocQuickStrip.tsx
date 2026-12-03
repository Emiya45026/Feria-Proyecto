import React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, ArrowRight, Cpu, Eye, Radio, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/contexts/LanguageContext";
import { assetService, evaluateAssetHealth } from "@/services/assetService";
import { serverService } from "@/services/serverService";
import { Service } from "@/types/service.types";

interface NocQuickStripProps {
  services: Service[];
}

export const NocQuickStrip: React.FC<NocQuickStripProps> = ({ services }) => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const isEs = language === "es";

  const { data: assets = [] } = useQuery({
    queryKey: ["noc-strip-assets"],
    queryFn: () => assetService.getAssets(),
    refetchInterval: 20000,
  });

  const { data: servers = [] } = useQuery({
    queryKey: ["noc-strip-servers"],
    queryFn: () => serverService.getServers(),
    refetchInterval: 20000,
  });

  const { data: engineHealth } = useQuery({
    queryKey: ["cejjas-engine-health"],
    queryFn: () => assetService.getEngineHealth(),
    refetchInterval: 25000,
    retry: false,
  });

  const stats = React.useMemo(() => {
    const serverMap = new Map(servers.map((s) => [s.id, s]));
    const serviceMap = new Map(services.map((s) => [s.id, s]));
    let assetDown = 0;
    let assetLow = 0;

    for (const asset of assets) {
      const h = evaluateAssetHealth(
        asset,
        asset.linked_server_id ? serverMap.get(asset.linked_server_id) : undefined,
        asset.linked_service_id ? serviceMap.get(asset.linked_service_id) : undefined,
        isEs ? "es" : "en"
      );
      if (h.status === "down") assetDown++;
      else if (h.status === "low") assetLow++;
    }

    const serverDown = servers.filter((s) => s.status === "down").length;
    const serverLow = servers.filter((s) => s.status === "warning" || Number(s.cpu_usage || 0) >= 80).length;
    const svcLow = services.filter((s) => s.status === "warning" || Number(s.responseTime || 0) > 500).length;

    return {
      totalAssets: assets.length,
      totalServers: servers.length,
      totalDown: assetDown + serverDown + services.filter((s) => s.status === "down").length,
      totalLow: assetLow + serverLow + svcLow,
    };
  }, [assets, servers, services, isEs]);

  return (
    <div className="mb-6 rounded-sm border border-border bg-card p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-sm bg-[#141413] text-[#FAF9F6] shrink-0">
            <Activity className="h-4 w-4 text-[#C96442]" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-display font-medium text-foreground">
                {isEs ? "Estado Operativo CEJJAS Monitor" : "CEJJAS Monitor Operations"}
              </span>
              <Badge
                variant="outline"
                className={
                  engineHealth?.engine_online
                    ? "text-[10px] font-mono border-emerald-700/30 bg-emerald-600/10 text-emerald-700 dark:text-emerald-400"
                    : "text-[10px] font-mono border-amber-700/30 bg-amber-600/10 text-amber-700 dark:text-amber-400"
                }
              >
                <Radio className="h-2.5 w-2.5 mr-1" />
                {engineHealth?.engine_online
                  ? isEs
                    ? "Motor En Línea"
                    : "Engine Online"
                  : isEs
                    ? "En Espera"
                    : "Standby"}
              </Badge>
            </div>
            <p className="text-xs font-mono text-muted-foreground mt-0.5">
              {isEs
                ? `${stats.totalAssets} activos • ${stats.totalServers} servidores • ${services.length} monitores`
                : `${stats.totalAssets} assets • ${stats.totalServers} server agents • ${services.length} uptime monitors`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-0 lg:ml-4">
          <Badge variant="outline" className="border-destructive/35 bg-destructive/10 text-destructive font-mono text-xs">
            <ShieldAlert className="h-3 w-3 mr-1" /> {stats.totalDown} {isEs ? "CAÍDOS" : "DOWN"}
          </Badge>
          <Badge variant="outline" className="border-amber-700/35 bg-amber-600/10 text-amber-700 dark:text-amber-400 font-mono text-xs">
            <AlertTriangle className="h-3 w-3 mr-1" /> {stats.totalLow} {isEs ? "BAJOS" : "LOW"}
          </Badge>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          className="border-cyan-500/30 hover:bg-cyan-500/10"
          onClick={() => navigate("/assets")}
        >
          <Cpu className="h-3.5 w-3.5 mr-1.5 text-cyan-400" />
          {isEs ? "Activos e Inspección" : "Assets & Closer Look"}
          <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
        </Button>
        <Button
          size="sm"
          className={
            stats.totalDown > 0 || stats.totalLow > 0
              ? "bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold shadow-[0_0_18px_-6px_rgba(255,176,32,0.7)]"
              : "bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-[0_0_18px_-6px_rgba(0,229,255,0.65)]"
          }
          onClick={() => navigate("/analyzer")}
        >
          <Eye className="h-3.5 w-3.5 mr-1.5" />
          {isEs ? "Analizador Caídas y Bajo" : "Down & Low Analyzer"}
        </Button>
      </div>
    </div>
  );
};
