import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Server } from "@/types/server.types";
import { Cpu, HardDrive, MemoryStick, Clock, Activity } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface ServerMetricsOverviewProps {
  server: Server;
}

export const ServerMetricsOverview = ({ server }: ServerMetricsOverviewProps) => {
  const { language } = useLanguage();
  const isEs = language === "es";

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  const cpuUsagePercent = server.cpu_usage || 0;
  const ramUsagePercent = server.ram_total > 0 ? (server.ram_used / server.ram_total) * 100 : 0;
  const diskUsagePercent = server.disk_total > 0 ? (server.disk_used / server.disk_total) * 100 : 0;

  const statusText = (s: string) => {
    if (!isEs) return s;
    switch (s) {
      case "up":
        return "En línea";
      case "down":
        return "Caído";
      case "warning":
        return "Degradado";
      case "paused":
        return "Pausado";
      default:
        return s;
    }
  };

  const MetricCard = ({
    title,
    used,
    total,
    free,
    percentage,
    icon: Icon,
    variantClass,
    barClass,
    iconTint,
    additionalInfo,
  }: {
    title: string;
    used: string;
    total: string;
    free: string;
    percentage: number;
    icon: React.ComponentType<{ className?: string }>;
    variantClass: string;
    barClass: string;
    iconTint: string;
    additionalInfo?: string;
  }) => (
    <Card className={`${variantClass} rounded-xl shadow-lg overflow-hidden transition-all duration-300 hover:shadow-xl relative`}>
      <div className="kpi-cyber-grid-overlay" />

      <CardHeader className="pb-3 relative z-10">
        <CardTitle className="flex items-center justify-between text-sm font-semibold">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-background/50 border border-border/70 backdrop-blur-sm">
              <Icon className={`h-4 w-4 ${iconTint}`} />
            </div>
            <span className="text-foreground tracking-wide">{title}</span>
          </div>
          <div className="text-xs font-mono font-bold px-2 py-1 rounded-md bg-background/60 text-foreground border border-border/80">
            {percentage.toFixed(1)}%
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4 relative z-10">
        <div className="grid grid-cols-2 gap-4 text-xs">
          <div className="space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{isEs ? "Usado:" : "Used:"}</span>
              <span className="font-mono font-semibold text-foreground">{used}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{isEs ? "Libre:" : "Free:"}</span>
              <span className="font-mono font-semibold text-foreground">{free}</span>
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total:</span>
              <span className="font-mono font-semibold text-foreground">{total}</span>
            </div>
            {additionalInfo && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">{isEs ? "Núcleos:" : "Cores:"}</span>
                <span className="font-mono font-semibold text-foreground">{additionalInfo}</span>
              </div>
            )}
          </div>
        </div>

        <div className="w-full bg-background/50 border border-border/60 rounded-full h-2.5 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ease-out ${barClass}`}
            style={{ width: `${Math.min(percentage, 100)}%` }}
          />
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-5">
      {/* Status Card */}
      <Card className="kpi-cyber-neutral rounded-xl shadow-lg overflow-hidden transition-all duration-300 hover:shadow-xl relative">
        <div className="kpi-cyber-grid-overlay" />

        <CardHeader className="pb-3 relative z-10">
          <CardTitle className="flex items-center gap-2.5 text-sm font-semibold">
            <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30">
              <Activity className="h-4 w-4 text-cyan-400" />
            </div>
            <span className="text-foreground">{isEs ? "Estado" : "Status"}</span>
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4 relative z-10">
          <div className="text-lg font-bold capitalize flex items-center gap-2.5 text-foreground">
            <div
              className={`w-2.5 h-2.5 rounded-full animate-pulse ${
                server.status === "up"
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(16,245,160,0.8)]"
                  : server.status === "down"
                  ? "bg-rose-400 shadow-[0_0_8px_rgba(255,59,107,0.8)]"
                  : "bg-amber-400 shadow-[0_0_8px_rgba(255,176,32,0.8)]"
              }`}
            />
            {statusText(server.status)}
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between py-0.5">
              <span className="text-muted-foreground">{isEs ? "Agente:" : "Agent:"}</span>
              <span className="font-mono font-semibold text-foreground">{server.agent_status}</span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="text-muted-foreground">{isEs ? "Conexión:" : "Connection:"}</span>
              <span className="font-mono font-semibold text-foreground">{server.connection}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Uptime Card */}
      <Card className="kpi-cyber-up rounded-xl shadow-lg overflow-hidden transition-all duration-300 hover:shadow-xl relative">
        <div className="kpi-cyber-grid-overlay" />

        <CardHeader className="pb-3 relative z-10">
          <CardTitle className="flex items-center gap-2.5 text-sm font-semibold">
            <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30">
              <Clock className="h-4 w-4 text-emerald-400" />
            </div>
            <span className="text-foreground">{isEs ? "Tiempo Activo" : "Uptime"}</span>
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4 relative z-10">
          <div className="text-lg font-mono font-bold text-emerald-400">{server.uptime}</div>
          <div className="text-xs text-muted-foreground space-y-1">
            <div>{isEs ? "Última verificación:" : "Last Check:"}</div>
            <div className="font-mono text-[11px] text-foreground bg-background/50 border border-border/60 px-2 py-1 rounded">
              {new Date(server.last_checked).toLocaleString()}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* CPU Metric */}
      <MetricCard
        title="CPU"
        used={`${cpuUsagePercent.toFixed(1)}%`}
        total={`${server.cpu_cores} ${isEs ? "núcleos" : "cores"}`}
        free={`${(100 - cpuUsagePercent).toFixed(1)}%`}
        percentage={cpuUsagePercent}
        icon={Cpu}
        variantClass="kpi-cyber-neutral"
        iconTint="text-cyan-400"
        barClass="bg-gradient-to-r from-cyan-400 to-blue-500"
        additionalInfo={server.cpu_cores?.toString()}
      />

      {/* Memory Metric */}
      <MetricCard
        title={isEs ? "Memoria RAM" : "Memory"}
        used={formatBytes(server.ram_used)}
        total={formatBytes(server.ram_total)}
        free={formatBytes(Math.max(0, server.ram_total - server.ram_used))}
        percentage={ramUsagePercent}
        icon={MemoryStick}
        variantClass="kpi-cyber-violet"
        iconTint="text-violet-400"
        barClass="bg-gradient-to-r from-violet-400 to-fuchsia-500"
      />

      {/* Disk Metric */}
      <MetricCard
        title={isEs ? "Disco" : "Disk"}
        used={formatBytes(server.disk_used)}
        total={formatBytes(server.disk_total)}
        free={formatBytes(Math.max(0, server.disk_total - server.disk_used))}
        percentage={diskUsagePercent}
        icon={HardDrive}
        variantClass="kpi-cyber-warn"
        iconTint="text-amber-400"
        barClass="bg-gradient-to-r from-amber-400 to-orange-500"
      />
    </div>
  );
};
