import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Eye,
  GitBranch,
  Network,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Header } from "@/components/dashboard/Header";
import { useSidebar } from "@/contexts/SidebarContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { authService } from "@/services/authService";
import { serverService } from "@/services/serverService";
import { serviceService, Service } from "@/services/serviceService";
import { uptimeService } from "@/services/uptimeService";
import { incidentService } from "@/services/incidentService";
import { Server } from "@/types/server.types";
import { UptimeData } from "@/types/service.types";
import {
  BusinessAsset,
  assetService,
  computeServerMetricsPercents,
  evaluateAssetHealth,
  formatDurationMs,
  getHealthBadge,
  inferProbeTarget,
} from "@/services/assetService";
import { CloserLookDrawer, CloserLookTarget } from "@/components/assets/CloserLookDrawer";
import { AIDiagnosisCard } from "@/components/ai/AIDiagnosisCard";
import { aiService } from "@/services/aiService";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pb } from "@/lib/pocketbase";
import { useToast } from "@/hooks/use-toast";

interface AnomalyItem {
  key: string;
  title: string;
  subtitle: string;
  status: "down" | "low";
  reasons: string[];
  asset?: BusinessAsset | null;
  server?: Server | null;
  service?: Service | null;
  downstreamCount: number;
  downstreamNames: string[];
  upstreamName?: string;
}

interface ServerMetricSample {
  timestamp?: string;
  created?: string;
  cpu_usage?: number | string;
}

const DownLowAnalyzer: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { sidebarCollapsed } = useSidebar();
  const { language } = useLanguage();
  const isEs = language !== "en";
  const currentUser = authService.getCurrentUser();

  const [severityFilter, setSeverityFilter] = useState<"all" | "down" | "low">("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [closerLookTarget, setCloserLookTarget] = useState<CloserLookTarget | null>(null);
  const [closerLookOpen, setCloserLookOpen] = useState(false);

  const [historyUptime, setHistoryUptime] = useState<UptimeData[]>([]);
  const [historyMetrics, setHistoryMetrics] = useState<ServerMetricSample[]>([]);
  const [loadingDeep, setLoadingDeep] = useState(false);
  const [probingAll, setProbingAll] = useState(false);
  const [quickProbeSummary, setQuickProbeSummary] = useState<
    Record<string, { ok: boolean; ms: number; note: string }>
  >({});

  const handleLogout = () => {
    authService.logout();
    navigate("/login");
  };

  const { data: assets = [], refetch: refetchAssets } = useQuery({
    queryKey: ["analyzer-assets"],
    queryFn: () => assetService.getAssets(),
    refetchInterval: 15000,
  });

  const { data: servers = [], refetch: refetchServers } = useQuery({
    queryKey: ["analyzer-servers"],
    queryFn: () => serverService.getServers(),
    refetchInterval: 15000,
  });

  const { data: services = [], refetch: refetchServices } = useQuery({
    queryKey: ["analyzer-services"],
    queryFn: () => serviceService.getServices(),
    refetchInterval: 15000,
  });

  const { data: incidents = [], refetch: refetchIncidents } = useQuery({
    queryKey: ["analyzer-incidents"],
    queryFn: () => incidentService.getAllIncidents(),
    refetchInterval: 30000,
  });

  const { data: engineHealth } = useQuery({
    queryKey: ["cejjas-engine-health"],
    queryFn: () => assetService.getEngineHealth(),
    refetchInterval: 20000,
    retry: false,
  });

  const { data: aiStatus } = useQuery({
    queryKey: ["cejjas-ai-status"],
    queryFn: () => aiService.getStatus(),
    refetchInterval: 60000,
    retry: false,
  });

  const anomalies = useMemo<AnomalyItem[]>(() => {
    const serverMap = new Map<string, Server>();
    servers.forEach((s) => {
      serverMap.set(s.id, s);
      if (s.server_id) serverMap.set(s.server_id, s);
    });
    const serviceMap = new Map<string, Service>();
    services.forEach((s) => serviceMap.set(s.id, s));
    const assetById = new Map<string, BusinessAsset>();
    assets.forEach((a) => assetById.set(a.id, a));

    const items: AnomalyItem[] = [];
    const coveredServers = new Set<string>();
    const coveredServices = new Set<string>();

    for (const asset of assets) {
      const srv = asset.linked_server_id ? serverMap.get(asset.linked_server_id) || null : null;
      const svc = asset.linked_service_id ? serviceMap.get(asset.linked_service_id) || null : null;
      if (srv) coveredServers.add(srv.id);
      if (svc) coveredServices.add(svc.id);

      const h = evaluateAssetHealth(asset, srv, svc, language);
      if (h.status === "down" || h.status === "low") {
        const children = assets.filter((c) => c.parent_asset_id === asset.id);
        const parent = asset.parent_asset_id ? assetById.get(asset.parent_asset_id) : undefined;
        items.push({
          key: `asset-${asset.id}`,
          title: asset.name,
          subtitle: `${asset.asset_tag || asset.category} • ${
            asset.branch || (isEs ? "Sin asignar" : "Unassigned")
          } • ${asset.ip_address || srv?.ip_address || svc?.host || "—"}`,
          status: h.status,
          reasons: h.reasons,
          asset,
          server: srv,
          service: svc,
          downstreamCount: children.length,
          downstreamNames: children.map((c) => c.name),
          upstreamName: parent?.name,
        });
      }
    }

    for (const srv of servers) {
      if (coveredServers.has(srv.id)) continue;
      const h = evaluateAssetHealth({}, srv, null, language);
      if (h.status === "down" || h.status === "low") {
        items.push({
          key: `server-${srv.id}`,
          title: srv.name || srv.hostname,
          subtitle: `${isEs ? "Servidor" : "Server"} • ${srv.ip_address || srv.hostname} (${
            srv.os_type || "Host"
          })`,
          status: h.status,
          reasons: h.reasons,
          server: srv,
          downstreamCount: 0,
          downstreamNames: [],
        });
      }
    }

    for (const svc of services) {
      if (coveredServices.has(svc.id)) continue;
      const h = evaluateAssetHealth({}, null, svc, language);
      if (h.status === "down" || h.status === "low") {
        items.push({
          key: `service-${svc.id}`,
          title: svc.name,
          subtitle: `${isEs ? "Servicio" : "Service"} (${svc.type.toUpperCase()}) • ${
            svc.url || svc.host || svc.domain || "—"
          }`,
          status: h.status,
          reasons: h.reasons,
          service: svc,
          downstreamCount: 0,
          downstreamNames: [],
        });
      }
    }

    return items.sort((a, b) => {
      if (a.status !== b.status) return a.status === "down" ? -1 : 1;
      return b.downstreamCount - a.downstreamCount;
    });
  }, [assets, servers, services, language, isEs]);

  const visibleAnomalies = useMemo(() => {
    if (severityFilter === "all") return anomalies;
    return anomalies.filter((a) => a.status === severityFilter);
  }, [anomalies, severityFilter]);

  const selectedItem = useMemo(() => {
    if (visibleAnomalies.length === 0) return null;
    return visibleAnomalies.find((a) => a.key === selectedKey) || visibleAnomalies[0];
  }, [visibleAnomalies, selectedKey]);

  useEffect(() => {
    if (!selectedItem) {
      setHistoryUptime([]);
      setHistoryMetrics([]);
      return;
    }

    const loadDeep = async () => {
      setLoadingDeep(true);
      try {
        if (selectedItem.service?.id) {
          const u = await uptimeService.getUptimeHistory(
            selectedItem.service.id,
            30,
            undefined,
            undefined,
            selectedItem.service.type
          );
          setHistoryUptime(u);
        } else {
          setHistoryUptime([]);
        }

        if (selectedItem.server?.id || selectedItem.server?.server_id) {
          const m = await serverService.getServerMetrics(
            selectedItem.server.id || selectedItem.server.server_id,
            "60m"
          );
          setHistoryMetrics(m);
        } else {
          setHistoryMetrics([]);
        }
      } catch (err) {
        console.error("Failed loading anomaly root-cause telemetry:", err);
      } finally {
        setLoadingDeep(false);
      }
    };

    loadDeep();
  }, [selectedItem]);

  const chartSeries = useMemo(() => {
    if (historyUptime.length > 0) {
      return [...historyUptime]
        .slice(0, 24)
        .reverse()
        .map((u) => ({
          time: new Date(u.timestamp).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          latency: Number(u.responseTime || 0),
          cpu: 0,
        }));
    }
    if (historyMetrics.length > 0) {
      return [...historyMetrics]
        .slice(0, 24)
        .reverse()
        .map((m) => ({
          time: new Date(m.timestamp || m.created).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
          latency: 0,
          cpu: Math.round(Number(m.cpu_usage || 0) * 10) / 10,
        }));
    }
    return [];
  }, [historyUptime, historyMetrics]);

  const handleBatchReprobe = async () => {
    if (visibleAnomalies.length === 0) return;
    setProbingAll(true);
    try {
      const next: Record<string, { ok: boolean; ms: number; note: string }> = {
        ...quickProbeSummary,
      };
      for (const item of visibleAnomalies.slice(0, 10)) {
        const t = inferProbeTarget(item.asset, item.server, item.service);
        const type =
          item.service?.type === "http" || item.service?.type === "https"
            ? "http"
            : item.service?.type === "tcp"
            ? "tcp"
            : item.service?.type === "dns"
            ? "dns"
            : "ping";
        try {
          const res = await assetService.runProbe({
            type,
            host: t.host,
            port: t.port,
            url: type === "http" ? t.url : undefined,
            count: type === "ping" ? 2 : undefined,
            timeout: 6,
          });
          next[item.key] = {
            ok: res.success,
            ms: formatDurationMs(res.response_time),
            note: res.error || res.details || (isEs ? "Accesible" : "Reachable"),
          };
        } catch (err) {
          next[item.key] = {
            ok: false,
            ms: 0,
            note: err instanceof Error ? err.message : isEs ? "Error en sonda" : "Probe error",
          };
        }
      }
      setQuickProbeSummary(next);
      toast({
        title: isEs ? "Barrido diagnóstico completo" : "Diagnostic sweep complete",
        description: isEs
          ? `Se sondearon ${Math.min(visibleAnomalies.length, 10)} objetivo(s) con anomalías.`
          : `Probed ${Math.min(visibleAnomalies.length, 10)} degraded/down target(s).`,
      });
    } finally {
      setProbingAll(false);
    }
  };

  const handleCreateIncident = async (item: AnomalyItem) => {
    try {
      const statusLabel = getHealthBadge(item.status, language).text;
      await incidentService.createIncident({
        title: `[${statusLabel}] ${item.title}`,
        description: isEs
          ? `Analizado en ViperIDS Analizador de Fallos.\nMotivos:\n- ${item.reasons.join("\n- ")}`
          : `Analyzed in ViperIDS Down & Low Analyzer.\nReasons:\n- ${item.reasons.join("\n- ")}`,
        status: "investigating",
        impact: item.status === "down" ? "major" : "minor",
        affected_systems:
          item.downstreamNames.length > 0
            ? `${item.title}, ${item.downstreamNames.join(", ")}`
            : item.title,
        priority: item.status === "down" ? "critical" : "high",
        service_id: item.service?.id || "",
        root_cause: item.reasons[0] || "",
        created_by: pb.authStore.record?.id || "system",
      });
      toast({
        title: isEs ? "Incidente registrado" : "Incident logged",
        description: isEs
          ? `${item.title} escalado a Incidentes.`
          : `${item.title} escalated to Incidents.`,
      });
      refetchIncidents();
      queryClient.invalidateQueries({ queryKey: ["incidents"] });
    } catch (err) {
      toast({
        title: isEs ? "Error al escalar" : "Escalation failed",
        description:
          err instanceof Error
            ? err.message
            : isEs
            ? "No se pudo guardar el incidente"
            : "Could not save incident",
        variant: "destructive",
      });
    }
  };

  const downCount = anomalies.filter((a) => a.status === "down").length;
  const lowCount = anomalies.filter((a) => a.status === "low").length;
  const openIncidents = incidents.filter(
    (i) => i.status !== "resolved" && i.impact_status !== "resolved"
  ).length;
  const impactedDownstream = anomalies.reduce((sum, a) => sum + a.downstreamCount, 0);

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar collapsed={sidebarCollapsed} />
      <div className="flex flex-col flex-1 min-w-0">
        <Header currentUser={currentUser} onLogout={handleLogout} />

        <main className="flex-1 overflow-auto cyber-grid-bg p-5 lg:p-7 space-y-6">
          {/* Header */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-display font-medium tracking-tight">
                  {isEs ? "Analizador de Fallos y Lentitud" : "Down & Low Analyzer"}
                </h1>
                <Badge
                  variant="outline"
                  className={
                    engineHealth?.engine_online
                      ? "bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30 font-mono"
                      : "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/35 font-mono"
                  }
                >
                  <Radio className="h-3 w-3 mr-1" />
                  {engineHealth?.engine_online
                    ? isEs
                      ? "Motor En Línea"
                      : "Engine Online"
                    : isEs
                    ? "Motor Desconectado"
                    : "Engine Offline"}
                </Badge>
                {aiStatus && (
                  <Badge
                    variant="outline"
                    className={
                      aiStatus.ai_configured
                        ? "bg-secondary text-foreground border-border font-mono"
                        : "bg-secondary text-muted-foreground border-border font-mono"
                    }
                  >
                    <Bot className="h-3 w-3 mr-1 text-[hsl(var(--clay))]" />
                    {aiStatus.ai_configured
                      ? `IA: ${(aiStatus.ai_provider || "deepseek").toUpperCase()} (${aiStatus.ai_model || "deepseek-chat"})`
                      : isEs
                      ? "IA: Modo Local"
                      : "AI: Local Mode"}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                {isEs
                  ? "Identifica exactamente por qué un servidor, servicio o activo cayó o se volvió lento, analiza tendencias previas e impacto en cadena."
                  : "Pinpoint why servers, services, or assets went DOWN or entered LOW (degraded) state, inspect pre-failure trends & downstream impact."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  refetchAssets();
                  refetchServers();
                  refetchServices();
                  refetchIncidents();
                }}
              >
                <RefreshCw className="h-4 w-4 mr-1.5" />
                {isEs ? "Actualizar" : "Refresh"}
              </Button>
              <Button
                size="sm"
                className="editorial-cta bg-primary text-primary-foreground hover:bg-primary/90 font-medium"
                disabled={probingAll || visibleAnomalies.length === 0}
                onClick={handleBatchReprobe}
              >
                <Zap className="h-4 w-4 mr-1.5 text-[hsl(var(--clay))]" />
                {probingAll
                  ? isEs
                    ? "Sondeando..."
                    : "Sweeping..."
                  : isEs
                  ? "Re-Sondear Anomalías"
                  : "Re-Probe Anomalies"}
              </Button>
            </div>
          </div>

          {/* Triage KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card
              className="kpi-cyber-down rounded-xl relative overflow-hidden cursor-pointer"
              onClick={() => setSeverityFilter(severityFilter === "down" ? "all" : "down")}
            >
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase text-rose-400">
                    {isEs ? "Crítico CAÍDO" : "Critical DOWN"}
                  </p>
                  <p className="text-2xl font-display font-bold text-rose-400 mt-1">{downCount}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30">
                  <ShieldAlert className="h-5 w-5 text-rose-400" />
                </div>
              </CardContent>
            </Card>
            <Card
              className="kpi-cyber-warn rounded-xl relative overflow-hidden cursor-pointer"
              onClick={() => setSeverityFilter(severityFilter === "low" ? "all" : "low")}
            >
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase text-amber-400">
                    {isEs ? "LENTO / Degradado" : "LOW / Degraded"}
                  </p>
                  <p className="text-2xl font-display font-bold text-amber-400 mt-1">{lowCount}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30">
                  <TrendingDown className="h-5 w-5 text-amber-400" />
                </div>
              </CardContent>
            </Card>
            <Card className="kpi-cyber-neutral rounded-xl relative overflow-hidden">
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase text-cyan-400">
                    {isEs ? "Impacto en Cadena" : "Downstream Blast"}
                  </p>
                  <p className="text-2xl font-display font-bold mt-1">{impactedDownstream}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30">
                  <GitBranch className="h-5 w-5 text-cyan-400" />
                </div>
              </CardContent>
            </Card>
            <Card className="kpi-cyber-violet rounded-xl relative overflow-hidden">
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase text-violet-400">
                    {isEs ? "Incidentes Abiertos" : "Open Incidents"}
                  </p>
                  <p className="text-2xl font-display font-bold mt-1">{openIncidents}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30">
                  <Activity className="h-5 w-5 text-violet-400" />
                </div>
              </CardContent>
            </Card>
          </div>

          {visibleAnomalies.length === 0 ? (
            <Card className="kpi-cyber-up rounded-xl">
              <CardContent className="p-10 text-center space-y-2">
                <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
                <h3 className="text-lg font-display font-semibold">
                  {isEs
                    ? "Todos los sistemas operan en parámetros óptimos"
                    : "All systems look clean right now"}
                </h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  {isEs
                    ? "Ningún servidor, servicio o activo se encuentra caído ni superando sus umbrales de rendimiento."
                    : "No servers, services, or assets are currently DOWN or exceeding your LOW performance thresholds."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Left Queue */}
              <div className="xl:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                    {isEs ? "Incidencias Detectadas" : "Detected Issues"} ({visibleAnomalies.length})
                  </h2>
                  <div className="flex gap-1">
                    {(["all", "down", "low"] as const).map((f) => (
                      <Button
                        key={f}
                        size="sm"
                        variant={severityFilter === f ? "secondary" : "ghost"}
                        className="h-7 px-2.5 text-xs uppercase"
                        onClick={() => setSeverityFilter(f)}
                      >
                        {f === "all"
                          ? isEs
                            ? "Todos"
                            : "All"
                          : f === "down"
                          ? isEs
                            ? "Caídos"
                            : "Down"
                          : isEs
                          ? "Lento"
                          : "Low"}
                      </Button>
                    ))}
                  </div>
                </div>

                {visibleAnomalies.map((item) => {
                  const style = getHealthBadge(item.status, language);
                  const active = selectedItem?.key === item.key;
                  const probe = quickProbeSummary[item.key];
                  return (
                    <Card
                      key={item.key}
                      onClick={() => setSelectedKey(item.key)}
                      className={`cursor-pointer transition-all bg-card/90 ${
                        active
                          ? "border-cyan-500 ring-1 ring-cyan-500/45 shadow-[0_0_24px_-12px_rgba(0,229,255,0.45)]"
                          : "border-border/80 hover:border-cyan-500/35"
                      }`}
                    >
                      <CardContent className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-display font-semibold text-sm truncate">
                              {item.title}
                            </h3>
                            <p className="text-xs text-muted-foreground truncate">
                              {item.subtitle}
                            </p>
                          </div>
                          <Badge variant="outline" className={style.pill}>
                            {style.text}
                          </Badge>
                        </div>

                        <p className="text-xs text-muted-foreground">
                          <AlertTriangle className="h-3 w-3 inline mr-1 text-amber-400" />
                          {item.reasons[0]}
                        </p>

                        {probe && (
                          <div
                            className={`text-[11px] font-mono ${
                              probe.ok ? "text-emerald-400" : "text-rose-400"
                            }`}
                          >
                            {isEs ? "Sonda en vivo:" : "Live Probe:"}{" "}
                            {probe.ok ? `OK (${probe.ms}ms)` : `FAIL (${probe.note})`}
                          </div>
                        )}

                        {item.downstreamCount > 0 && (
                          <div className="text-[11px] text-amber-400 flex items-center gap-1">
                            <GitBranch className="h-3 w-3" />
                            {isEs
                              ? `Impacta ${item.downstreamCount} dispositivo(s) dependiente(s)`
                              : `Impacts ${item.downstreamCount} downstream device(s)`}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {/* Right Deep-Dive Panel */}
              {selectedItem && (
                <div className="xl:col-span-7 space-y-4">
                  <Card className="border-border bg-card">
                    <CardHeader className="pb-3 border-b border-border/80 flex flex-row items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <Badge
                            variant="outline"
                            className={getHealthBadge(selectedItem.status, language).pill}
                          >
                            {getHealthBadge(selectedItem.status, language).text}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {selectedItem.subtitle}
                          </span>
                        </div>
                        <CardTitle className="text-lg font-display">
                          {isEs ? "Análisis de Causa Raíz:" : "Root-Cause Analysis:"}{" "}
                          {selectedItem.title}
                        </CardTitle>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            navigate(`/topology?focus=${encodeURIComponent(selectedItem.key)}`)
                          }
                        >
                          <Network className="h-3.5 w-3.5 mr-1.5" />
                          {isEs ? "Ver en 3D" : "View in 3D"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-primary/35 text-primary hover:bg-primary/10"
                          onClick={() => {
                            setCloserLookTarget({
                              asset: selectedItem.asset,
                              server: selectedItem.server,
                              service: selectedItem.service,
                            });
                            setCloserLookOpen(true);
                          }}
                        >
                          <Eye className="h-3.5 w-3.5 mr-1.5" />
                          {isEs ? "Inspección Profunda" : "Closer Look"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-rose-500/35 hover:bg-rose-500/10"
                          onClick={() => handleCreateIncident(selectedItem)}
                        >
                          <Play className="h-3.5 w-3.5 mr-1.5 text-rose-400" />
                          {isEs ? "Escalar Incidente" : "Escalate Incident"}
                        </Button>
                      </div>
                    </CardHeader>

                    <CardContent className="p-4 space-y-5">
                      {/* AI Root-Cause Copilot */}
                      <AIDiagnosisCard
                        resetKey={selectedItem.key}
                        targetKey={selectedItem.key}
                        serviceId={selectedItem.service?.id}
                        affectedSystems={
                          selectedItem.downstreamNames.length > 0
                            ? `${selectedItem.title}, ${selectedItem.downstreamNames.join(", ")}`
                            : selectedItem.title
                        }
                        onIncidentCreated={() => {
                          refetchIncidents();
                          queryClient.invalidateQueries({ queryKey: ["incidents"] });
                        }}
                        buildRequest={(forceRefresh) => {
                          const target = inferProbeTarget(
                            selectedItem.asset,
                            selectedItem.server,
                            selectedItem.service
                          );
                          const { cpuPct, ramPct, diskPct } = computeServerMetricsPercents(
                            selectedItem.server
                          );
                          const quickProbe = quickProbeSummary[selectedItem.key];
                          const recentErrors = historyUptime
                            .filter((u) => u.error_message || u.details)
                            .slice(0, 6)
                            .map((u) => u.error_message || u.details || "");

                          return {
                            language: isEs ? "es" : "en",
                            force_refresh: forceRefresh,
                            target_key: selectedItem.key,
                            asset_id: selectedItem.asset?.id,
                            server_id: selectedItem.server?.id,
                            service_id: selectedItem.service?.id,
                            target_name: selectedItem.title,
                            target_type: selectedItem.asset
                              ? "asset"
                              : selectedItem.server
                              ? "server"
                              : "service",
                            asset_tag: selectedItem.asset?.asset_tag,
                            category: selectedItem.asset?.category,
                            branch: selectedItem.asset?.branch,
                            ip_address: target.host,
                            os_firmware:
                              selectedItem.asset?.os_firmware || selectedItem.server?.os_type,
                            status: selectedItem.status,
                            criticality: selectedItem.asset?.criticality,
                            reasons: selectedItem.reasons,
                            metrics: {
                              cpu_pct: cpuPct,
                              ram_pct: ramPct,
                              disk_pct: diskPct,
                              response_ms: Number(selectedItem.service?.responseTime || 0),
                            },
                            recent_samples: chartSeries.slice(-12),
                            probe_result: quickProbe
                              ? {
                                  type: selectedItem.service?.type || "ping",
                                  host: target.host,
                                  port: target.port,
                                  success: quickProbe.ok,
                                  response_ms: quickProbe.ms,
                                  details: quickProbe.ok ? quickProbe.note : undefined,
                                  error: !quickProbe.ok ? quickProbe.note : undefined,
                                }
                              : undefined,
                            probe_errors: recentErrors,
                            upstream_name: selectedItem.upstreamName,
                            downstream_names: selectedItem.downstreamNames,
                          };
                        }}
                      />

                      {/* Triggers */}
                      <div>
                        <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">
                          {isEs ? "Condiciones Disparadas" : "Triggered Conditions"}
                        </h4>
                        <ul className="space-y-1.5">
                          {selectedItem.reasons.map((r, i) => (
                            <li
                              key={i}
                              className="text-sm flex items-start gap-2 rounded-lg bg-muted/40 border border-border/60 px-3 py-2"
                            >
                              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Dependency Graph */}
                      {(selectedItem.upstreamName || selectedItem.downstreamNames.length > 0) && (
                        <div>
                          <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">
                            {isEs ? "Topología de Impacto" : "Impact Topology"}
                          </h4>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {selectedItem.upstreamName && (
                              <>
                                <Badge variant="outline">
                                  {isEs ? "Origen:" : "Upstream:"} {selectedItem.upstreamName}
                                </Badge>
                                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                              </>
                            )}
                            <Badge className="bg-rose-600 text-white">{selectedItem.title}</Badge>
                            {selectedItem.downstreamNames.length > 0 && (
                              <>
                                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                                <div className="flex flex-wrap gap-1.5">
                                  {selectedItem.downstreamNames.map((name) => (
                                    <Badge
                                      key={name}
                                      variant="outline"
                                      className="border-amber-500/40 text-amber-400"
                                    >
                                      {isEs ? "Afectado:" : "Downstream:"} {name}
                                    </Badge>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Trend Chart */}
                      <div>
                        <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">
                          {isEs ? "Línea de Tiempo Previa a la Anomalía" : "Pre-Anomaly Metric Timeline"}
                        </h4>
                        {loadingDeep ? (
                          <div className="h-48 flex items-center justify-center text-xs text-muted-foreground border border-border rounded-lg">
                            {isEs ? "Cargando historial de telemetría..." : "Loading telemetry history..."}
                          </div>
                        ) : chartSeries.length === 0 ? (
                          <div className="h-36 flex items-center justify-center text-xs text-muted-foreground border border-dashed border-border rounded-lg px-4 text-center">
                            {isEs
                              ? "Aún no hay muestras históricas almacenadas para este nodo. Abre Inspección Profunda para ejecutar una sonda en vivo."
                              : "No historical time-series samples stored for this target yet. Open Closer Look to run a live probe."}
                          </div>
                        ) : (
                          <div className="h-48 w-full border border-border/80 rounded-lg p-2 bg-background/40">
                            <ResponsiveContainer width="100%" height="100%">
                              <AreaChart data={chartSeries}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0, 229, 255, 0.14)" />
                                <XAxis dataKey="time" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                                <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} />
                                <Tooltip
                                  contentStyle={{
                                    backgroundColor: "#0c1324",
                                    border: "1px solid rgba(0,229,255,0.35)",
                                    borderRadius: "10px",
                                  }}
                                />
                                {historyUptime.length > 0 ? (
                                  <Area
                                    type="monotone"
                                    dataKey="latency"
                                    name={isEs ? "Latencia (ms)" : "Latency (ms)"}
                                    stroke="#00E5FF"
                                    fill="#00E5FF"
                                    fillOpacity={0.22}
                                  />
                                ) : (
                                  <Area
                                    type="monotone"
                                    dataKey="cpu"
                                    name="CPU %"
                                    stroke="#FF3B6B"
                                    fill="#FF3B6B"
                                    fillOpacity={0.22}
                                  />
                                )}
                              </AreaChart>
                            </ResponsiveContainer>
                          </div>
                        )}
                      </div>

                      {/* Recent Probe Errors */}
                      {historyUptime.some((u) => u.error_message || u.details) && (
                        <div>
                          <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-2">
                            {isEs ? "Errores Recientes de Sonda" : "Recent Probe Errors"}
                          </h4>
                          <div className="space-y-1.5 max-h-40 overflow-y-auto">
                            {historyUptime
                              .filter((u) => u.error_message || u.details)
                              .slice(0, 6)
                              .map((u, idx) => (
                                <div
                                  key={idx}
                                  className="text-xs font-mono bg-rose-500/5 border border-rose-500/25 rounded p-2"
                                >
                                  <span className="text-muted-foreground mr-2">
                                    {new Date(u.timestamp).toLocaleTimeString()}
                                  </span>
                                  <span className="text-rose-400">
                                    {u.error_message || u.details}
                                  </span>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      <CloserLookDrawer
        open={closerLookOpen}
        onOpenChange={setCloserLookOpen}
        target={closerLookTarget}
        allAssets={assets}
        onIncidentCreated={() => refetchIncidents()}
      />
    </div>
  );
};

export default DownLowAnalyzer;
