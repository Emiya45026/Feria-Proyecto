import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Activity,
  AlertTriangle,
  Cpu,
  Globe,
  HardDrive,
  Lock,
  Network,
  Play,
  Radar,
  Radio,
  Server as ServerIcon,
  ShieldAlert,
  ShieldCheck,
  Wrench,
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
import {
  ASSET_CATEGORY_META,
  BusinessAsset,
  ProbeRequest,
  ProbeResult,
  assetService,
  evaluateAssetHealth,
  formatDurationMs,
  getCategoryLabel,
  getHealthBadge,
  inferProbeTarget,
} from "@/services/assetService";
import { Server } from "@/types/server.types";
import { Service, UptimeData } from "@/types/service.types";
import { serverService } from "@/services/serverService";
import { uptimeService } from "@/services/uptimeService";
import { incidentService } from "@/services/incidentService";
import { pb } from "@/lib/pocketbase";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { authService, canUseTechnicalFeatures } from "@/services/authService";
import { directToolsService } from "@/services/directToolsService";
import { useQuery } from "@tanstack/react-query";
import { AIDiagnosisCard } from "@/components/ai/AIDiagnosisCard";

export interface CloserLookTarget {
  asset?: BusinessAsset | null;
  server?: Server | null;
  service?: Service | null;
}

interface CloserLookDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: CloserLookTarget | null;
  allAssets?: BusinessAsset[];
  onIncidentCreated?: () => void;
}

export const CloserLookDrawer: React.FC<CloserLookDrawerProps> = ({
  open,
  onOpenChange,
  target,
  allAssets = [],
  onIncidentCreated,
}) => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { language } = useLanguage();
  const isEs = language !== "en";
  const canUseDirectTools = canUseTechnicalFeatures(authService.getCurrentUser()?.role);

  const { data: externalToolsStatus } = useQuery({
    queryKey: ["direct-tools-status-summary"],
    queryFn: () => directToolsService.getStatus(),
    enabled: open && canUseDirectTools,
    staleTime: 30000,
    retry: false,
  });

  const nmapReady = Boolean(externalToolsStatus?.nmap.available);
  const nucleiReady = Boolean(externalToolsStatus?.nuclei.available);
  const promReady = Boolean(
    externalToolsStatus?.prometheus.reachable || externalToolsStatus?.prometheus.blackbox_reachable
  );

  const asset = target?.asset || null;
  const server = target?.server || null;
  const service = target?.service || null;

  const health = evaluateAssetHealth(asset || {}, server, service, language);
  const badgeStyle = getHealthBadge(health.status, language);
  const inferred = inferProbeTarget(asset, server, service);

  const [probeHost, setProbeHost] = useState(inferred.host);
  const [probePort, setProbePort] = useState(String(inferred.port));
  const [probeUrl, setProbeUrl] = useState(inferred.url);
  const [probing, setProbing] = useState<string | null>(null);
  const [probeResult, setProbeResult] = useState<ProbeResult | null>(null);
  const [metricHistory, setMetricHistory] = useState<
    Array<{ time: string; cpu: number; ram: number; latency: number }>
  >([]);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);
  const [escalating, setEscalating] = useState(false);

  useEffect(() => {
    if (!open || !target) return;
    const next = inferProbeTarget(target.asset, target.server, target.service);
    setProbeHost(next.host);
    setProbePort(String(next.port));
    setProbeUrl(next.url);
    setProbeResult(null);

    const loadHistory = async () => {
      setLoadingTelemetry(true);
      try {
        const points: Array<{ time: string; cpu: number; ram: number; latency: number }> = [];
        if (target.server?.id || target.server?.server_id) {
          const metrics = await serverService.getServerMetrics(
            target.server.id || target.server.server_id,
            "60m"
          );
          const sliced = [...metrics].slice(0, 20).reverse();
          for (const m of sliced) {
            const ramT = Number(m.ram_total || 0);
            const ramU = Number(m.ram_used || 0);
            points.push({
              time: new Date(m.timestamp || m.created).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
              cpu: Math.round(Number(m.cpu_usage || 0) * 10) / 10,
              ram: ramT > 0 ? Math.round((ramU / ramT) * 1000) / 10 : 0,
              latency: 0,
            });
          }
        }
        if (target.service?.id) {
          const uptime: UptimeData[] = await uptimeService.getUptimeHistory(
            target.service.id,
            20,
            undefined,
            undefined,
            target.service.type
          );
          const sliced = [...uptime].slice(0, 20).reverse();
          if (points.length === 0) {
            for (const u of sliced) {
              points.push({
                time: new Date(u.timestamp).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
                cpu: 0,
                ram: 0,
                latency: Number(u.responseTime || 0),
              });
            }
          } else {
            sliced.forEach((u, idx) => {
              if (points[idx]) {
                points[idx].latency = Number(u.responseTime || 0);
              }
            });
          }
        }
        setMetricHistory(points);
      } catch (err) {
        console.error("Failed loading Closer Look telemetry:", err);
      } finally {
        setLoadingTelemetry(false);
      }
    };

    loadHistory();
  }, [open, target]);

  const executeProbe = async (type: ProbeRequest["type"]) => {
    setProbing(type);
    try {
      const payload: ProbeRequest = {
        type,
        host: probeHost.trim(),
        port: Number(probePort) || 80,
        count: type === "ping" ? 4 : undefined,
        timeout: 10,
        query: type === "dns" ? "A" : undefined,
        url: type === "http" ? probeUrl.trim() : undefined,
        method: type === "http" ? "GET" : undefined,
      };
      const result = await assetService.runProbe(payload);
      setProbeResult(result);
    } catch (err) {
      toast({
        title: isEs ? "Error en sonda" : "Probe error",
        description:
          err instanceof Error
            ? err.message
            : isEs
            ? "No se pudo conectar al motor de sondas"
            : "Could not reach backend probe engine",
        variant: "destructive",
      });
    } finally {
      setProbing(null);
    }
  };

  const handleLogIncident = async () => {
    const titleTarget = asset?.name || server?.name || service?.name || probeHost;
    setEscalating(true);
    try {
      await incidentService.createIncident({
        title: `[${badgeStyle.text}] ${titleTarget}`,
        description: isEs
          ? `Diagnosticado vía ViperIDS Inspección Profunda.\nMotivos:\n- ${health.reasons.join("\n- ")}`
          : `Diagnosed via ViperIDS Closer Look.\nReasons:\n- ${health.reasons.join("\n- ")}`,
        status: "investigating",
        impact: health.status === "down" ? "major" : "minor",
        affected_systems: titleTarget,
        priority: health.status === "down" ? "critical" : "high",
        service_id: service?.id || "",
        root_cause: health.reasons[0] || "",
        created_by: pb.authStore.record?.id || "system",
      });
      toast({
        title: isEs ? "Incidente registrado" : "Incident created",
        description: isEs
          ? `"${titleTarget}" escalado al registro de incidentes.`
          : `Escalated "${titleTarget}" to Schedule & Incident tracker.`,
      });
      onIncidentCreated?.();
    } catch (err) {
      toast({
        title: isEs ? "No se pudo crear el incidente" : "Could not create incident",
        description:
          err instanceof Error
            ? err.message
            : isEs
            ? "Error al guardar en PocketBase"
            : "PocketBase write error",
        variant: "destructive",
      });
    } finally {
      setEscalating(false);
    }
  };

  if (!target) return null;

  const displayName =
    asset?.name || server?.name || service?.name || (isEs ? "Inspector de Dispositivo" : "Device Inspector");
  const parentAsset = asset?.parent_asset_id
    ? allAssets.find((a) => a.id === asset.parent_asset_id)
    : undefined;
  const dependentAssets = asset
    ? allAssets.filter((a) => a.parent_asset_id === asset.id)
    : [];
  const warrantyDaysLeft = asset?.warranty_expiry
    ? Math.ceil((new Date(asset.warranty_expiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto bg-background border-l border-border">
        <SheetHeader className="pb-4 border-b border-border">
          <div className="flex items-start justify-between gap-3 pr-6">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                {asset?.asset_tag && (
                  <Badge variant="outline" className="font-mono text-xs border-border bg-secondary text-foreground">
                    {asset.asset_tag}
                  </Badge>
                )}
                {asset?.category && ASSET_CATEGORY_META[asset.category] && (
                  <Badge variant="outline" className={ASSET_CATEGORY_META[asset.category].badgeClass}>
                    {getCategoryLabel(asset.category, language)}
                  </Badge>
                )}
                <Badge variant="outline" className={badgeStyle.pill}>
                  <span className={`w-2 h-2 rounded-full mr-1.5 ${badgeStyle.dot}`} />
                  {badgeStyle.text}
                </Badge>
              </div>
              <SheetTitle className="text-xl font-display font-bold">{displayName}</SheetTitle>
              <SheetDescription className="text-xs sm:text-sm mt-1">
                {isEs
                  ? "Inspección profunda, sondas de red en vivo y contexto de causa raíz"
                  : "Closer Look Telemetry, Live Network Probes & Root-Cause Context"}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="space-y-6 py-5">
          {/* Diagnosis / Health Reasons */}
          <div className="rounded-sm border border-border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-2 text-foreground">
                <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                {isEs ? "Evaluación de Estado en Vivo" : "Live Status Assessment"}
              </h3>
              <Button
                size="sm"
                variant="outline"
                onClick={handleLogIncident}
                disabled={escalating}
                className="h-7 text-xs border-red-700/35 text-red-800 dark:text-red-300 hover:bg-red-700/10"
              >
                <ShieldAlert className="h-3.5 w-3.5 mr-1.5 text-red-700 dark:text-red-400" />
                {escalating
                  ? isEs
                    ? "Registrando..."
                    : "Logging..."
                  : isEs
                  ? "Escalar Incidente"
                  : "Escalate Incident"}
              </Button>
            </div>
            <ul className="space-y-1.5 text-xs sm:text-sm text-muted-foreground">
              {health.reasons.map((reason, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${badgeStyle.dot}`} />
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* AI Root-Cause Copilot */}
          <AIDiagnosisCard
            resetKey={`${asset?.id || ""}-${server?.id || ""}-${service?.id || ""}-${open}`}
            targetKey={
              asset?.id
                ? `asset-${asset.id}`
                : server?.id
                ? `server-${server.id}`
                : service?.id
                ? `service-${service.id}`
                : `host-${probeHost}`
            }
            serviceId={service?.id}
            affectedSystems={
              dependentAssets.length > 0
                ? `${displayName}, ${dependentAssets.map((d) => d.name).join(", ")}`
                : displayName
            }
            onIncidentCreated={onIncidentCreated}
            buildRequest={(forceRefresh) => ({
              language: isEs ? "es" : "en",
              force_refresh: forceRefresh,
              asset_id: asset?.id,
              server_id: server?.id,
              service_id: service?.id,
              target_name: displayName,
              target_type: asset ? "asset" : server ? "server" : "service",
              asset_tag: asset?.asset_tag,
              category: asset?.category,
              branch: asset?.branch,
              ip_address: asset?.ip_address || server?.ip_address || probeHost,
              os_firmware: asset?.os_firmware || server?.os_type,
              status: health.status,
              criticality: asset?.criticality,
              reasons: health.reasons,
              metrics: {
                cpu_pct: health.cpuPct,
                ram_pct: health.ramPct,
                disk_pct: health.diskPct,
                response_ms: health.responseMs,
              },
              recent_samples: metricHistory.slice(-12),
              probe_result: probeResult
                ? {
                    type: probeResult.type,
                    host: probeResult.host,
                    port: probeResult.port,
                    success: probeResult.success,
                    response_ms: formatDurationMs(probeResult.response_time),
                    error: probeResult.error,
                    details: probeResult.details,
                    packet_loss: probeResult.packet_loss,
                    http_status_code: probeResult.http_status_code,
                    ssl_days_left: probeResult.ssl_days_left,
                  }
                : undefined,
              upstream_name: parentAsset?.name,
              downstream_names: dependentAssets.map((d) => d.name),
            })}
          />

          {/* Asset Metadata & Lifecycle */}
          {asset && (
            <div className="rounded-xl border border-border/80 bg-card/90 p-4">
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <Wrench className="h-4 w-4 text-cyan-400" />
                {isEs ? "Identidad y Ciclo de Vida del Activo" : "Asset Identity & Lifecycle"}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground block">
                    {isEs ? "Sucursal / Sede" : "Branch / Site"}
                  </span>
                  <span className="font-medium">
                    {asset.branch || (isEs ? "Sin asignar" : "Unassigned")}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">
                    {isEs ? "Responsable" : "Responsible Owner"}
                  </span>
                  <span className="font-medium">
                    {asset.owner || (isEs ? "Sin asignar" : "Unassigned")}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">IP / Host</span>
                  <span className="font-mono font-medium">
                    {asset.ip_address || server?.ip_address || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">
                    {isEs ? "Sistema / Firmware" : "OS / Firmware"}
                  </span>
                  <span className="font-medium">{asset.os_firmware || server?.os_type || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">
                    {isEs ? "Dirección MAC" : "MAC Address"}
                  </span>
                  <span className="font-mono">{asset.mac_address || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">
                    {isEs ? "Estado de Garantía" : "Warranty Status"}
                  </span>
                  <span
                    className={
                      warrantyDaysLeft !== null && warrantyDaysLeft <= 30
                        ? "font-semibold text-amber-400"
                        : "font-medium"
                    }
                  >
                    {asset.warranty_expiry
                      ? `${asset.warranty_expiry} (${
                          warrantyDaysLeft !== null && warrantyDaysLeft < 0
                            ? isEs
                              ? "Vencida"
                              : "Expired"
                            : `${warrantyDaysLeft}d`
                        })`
                      : isEs
                      ? "Sin definir"
                      : "Not set"}
                  </span>
                </div>
              </div>
              {asset.notes && (
                <p className="mt-3 pt-3 border-t border-border/80 text-xs text-muted-foreground">
                  {asset.notes}
                </p>
              )}
            </div>
          )}

          {/* Resource Utilization Gauges */}
          {(server || service) && (
            <div className="rounded-xl border border-border/80 bg-card/90 p-4 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <ServerIcon className="h-4 w-4 text-emerald-400" />
                {isEs ? "Carga de Hardware y Servicio" : "Hardware & Service Load"}
              </h3>
              {server && (
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <Cpu className="h-3.5 w-3.5 text-cyan-400" />{" "}
                        {isEs ? "Uso de CPU" : "CPU Usage"} ({server.cpu_cores || "?"}{" "}
                        {isEs ? "núcleos" : "cores"})
                      </span>
                      <span className="font-mono font-semibold text-cyan-400">{health.cpuPct}%</span>
                    </div>
                    <Progress value={Math.min(health.cpuPct, 100)} className="h-2" />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <Activity className="h-3.5 w-3.5 text-violet-400" />{" "}
                        {isEs ? "Uso de RAM" : "RAM Usage"} (
                        {serverService.formatBytes(Number(server.ram_used || 0))} /{" "}
                        {serverService.formatBytes(Number(server.ram_total || 0))})
                      </span>
                      <span className="font-mono font-semibold text-violet-400">{health.ramPct}%</span>
                    </div>
                    <Progress value={Math.min(health.ramPct, 100)} className="h-2" />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="flex items-center gap-1.5 text-muted-foreground">
                        <HardDrive className="h-3.5 w-3.5 text-amber-400" />{" "}
                        {isEs ? "Uso de Disco" : "Disk Usage"}
                      </span>
                      <span className="font-mono font-semibold text-amber-400">{health.diskPct}%</span>
                    </div>
                    <Progress value={Math.min(health.diskPct, 100)} className="h-2" />
                  </div>
                </div>
              )}
              {service && (
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/80 text-xs">
                  <div>
                    <span className="text-muted-foreground block">
                      {isEs ? "Protocolo" : "Protocol"}
                    </span>
                    <span className="font-mono uppercase font-semibold">{service.type}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">
                      {isEs ? "Última Latencia" : "Last Latency"}
                    </span>
                    <span className="font-mono font-semibold text-cyan-400">
                      {service.responseTime || 0} ms
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">
                      {isEs ? "Disponibilidad" : "Uptime Score"}
                    </span>
                    <span className="font-mono font-semibold text-emerald-400">
                      {Number(service.uptime ?? 100).toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Historical Chart */}
          {(metricHistory.length > 0 || loadingTelemetry) && (
            <div className="rounded-xl border border-border/80 bg-card/90 p-4 space-y-2">
              <h3 className="text-sm font-semibold">
                {isEs
                  ? "Tendencia de Telemetría Reciente (Últimas 20 muestras)"
                  : "Recent Telemetry Trend (Last 20 Samples)"}
              </h3>
              {loadingTelemetry ? (
                <div className="h-44 flex items-center justify-center text-xs text-muted-foreground">
                  {isEs ? "Cargando métricas históricas..." : "Loading historical metrics..."}
                </div>
              ) : (
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={metricHistory}>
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
                      {server && (
                        <>
                          <Area
                            type="monotone"
                            dataKey="cpu"
                            name="CPU %"
                            stroke="#00E5FF"
                            fill="#00E5FF"
                            fillOpacity={0.2}
                          />
                          <Area
                            type="monotone"
                            dataKey="ram"
                            name="RAM %"
                            stroke="#8B5CF6"
                            fill="#8B5CF6"
                            fillOpacity={0.18}
                          />
                        </>
                      )}
                      {service && (
                        <Area
                          type="monotone"
                          dataKey="latency"
                          name={isEs ? "Latencia (ms)" : "Latency (ms)"}
                          stroke="#FFB020"
                          fill="#FFB020"
                          fillOpacity={0.18}
                        />
                      )}
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {/* Live Diagnostic Probes */}
          <div className="rounded-xl border border-cyan-500/25 bg-card/90 p-4 space-y-4">
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Radio className="h-4 w-4 text-cyan-400" />
                {isEs ? "Diagnóstico en Vivo Bajo Demanda" : "On-Demand Live Diagnostics"}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isEs
                  ? "Ejecuta sondas reales a nivel de sistema desde el motor ViperIDS (`service-operation`)."
                  : "Executes real OS-level probes from ViperIDS Engine (`service-operation`)."}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">{isEs ? "Host / IP Objetivo" : "Target Host / IP"}</Label>
                <Input
                  value={probeHost}
                  onChange={(e) => setProbeHost(e.target.value)}
                  className="h-8 font-mono text-xs"
                  placeholder="192.168.1.1 o dominio.com"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{isEs ? "Puerto TCP" : "TCP Port"}</Label>
                <Input
                  value={probePort}
                  onChange={(e) => setProbePort(e.target.value)}
                  className="h-8 font-mono text-xs"
                  placeholder="443"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">
                {isEs ? "URL Objetivo HTTP (para sonda HTTP)" : "HTTP Target URL (for HTTP probe)"}
              </Label>
              <Input
                value={probeUrl}
                onChange={(e) => setProbeUrl(e.target.value)}
                className="h-8 font-mono text-xs"
                placeholder="https://..."
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={!!probing} onClick={() => executeProbe("ping")}>
                <Play className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
                {probing === "ping" ? (isEs ? "Haciendo Ping..." : "Pinging...") : "Ping (4x)"}
              </Button>
              <Button size="sm" variant="secondary" disabled={!!probing} onClick={() => executeProbe("tcp")}>
                <Network className="h-3.5 w-3.5 mr-1.5 text-cyan-400" />
                {probing === "tcp"
                  ? isEs
                    ? "Conectando..."
                    : "Connecting..."
                  : `TCP :${probePort || 80}`}
              </Button>
              <Button size="sm" variant="secondary" disabled={!!probing} onClick={() => executeProbe("dns")}>
                <Globe className="h-3.5 w-3.5 mr-1.5 text-indigo-400" />
                {probing === "dns" ? (isEs ? "Resolviendo..." : "Resolving...") : isEs ? "Consulta DNS" : "DNS Lookup"}
              </Button>
              <Button size="sm" variant="secondary" disabled={!!probing} onClick={() => executeProbe("http")}>
                <Activity className="h-3.5 w-3.5 mr-1.5 text-amber-400" />
                {probing === "http" ? (isEs ? "Consultando..." : "Fetching...") : isEs ? "Sonda HTTP" : "HTTP Check"}
              </Button>
              <Button size="sm" variant="secondary" disabled={!!probing} onClick={() => executeProbe("ssl")}>
                <Lock className="h-3.5 w-3.5 mr-1.5 text-violet-400" />
                {probing === "ssl" ? (isEs ? "Inspeccionando..." : "Inspecting...") : isEs ? "Certificado SSL" : "SSL Cert"}
              </Button>
            </div>

            {canUseDirectTools && (
              <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-muted-foreground mr-1">
                  {isEs ? "Módulos externos:" : "External modules:"}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className={`h-7 text-xs transition-opacity ${
                    nmapReady ? "" : "opacity-45 hover:opacity-75 border-dashed"
                  }`}
                  title={
                    nmapReady
                      ? "Nmap"
                      : isEs
                      ? "Nmap no instalado en el servidor"
                      : "Nmap not installed on server"
                  }
                  onClick={() => {
                    const params = new URLSearchParams({
                      tool: "nmap",
                      target: probeHost.trim(),
                      url: probeUrl.trim(),
                      label: displayName,
                    });
                    onOpenChange(false);
                    navigate(`/tools?${params.toString()}`);
                  }}
                >
                  <Radar className="h-3.5 w-3.5 mr-1 text-[hsl(var(--clay))]" />
                  Nmap
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className={`h-7 text-xs transition-opacity ${
                    nucleiReady ? "" : "opacity-45 hover:opacity-75 border-dashed"
                  }`}
                  title={
                    nucleiReady
                      ? "Nuclei"
                      : isEs
                      ? "Nuclei no instalado en el servidor"
                      : "Nuclei not installed on server"
                  }
                  onClick={() => {
                    const params = new URLSearchParams({
                      tool: "nuclei",
                      target: probeHost.trim(),
                      url: probeUrl.trim(),
                      label: displayName,
                    });
                    onOpenChange(false);
                    navigate(`/tools?${params.toString()}`);
                  }}
                >
                  <ShieldCheck className="h-3.5 w-3.5 mr-1 text-[hsl(var(--clay))]" />
                  Nuclei
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className={`h-7 text-xs transition-opacity ${
                    promReady ? "" : "opacity-45 hover:opacity-75 border-dashed"
                  }`}
                  title={
                    promReady
                      ? "Prometheus / Blackbox"
                      : isEs
                      ? "Prometheus / Blackbox sin conexión"
                      : "Prometheus / Blackbox offline"
                  }
                  onClick={() => {
                    const params = new URLSearchParams({
                      tool: "prometheus",
                      target: probeHost.trim(),
                      url: probeUrl.trim(),
                      label: displayName,
                    });
                    onOpenChange(false);
                    navigate(`/tools?${params.toString()}`);
                  }}
                >
                  <Activity className="h-3.5 w-3.5 mr-1 text-[hsl(var(--clay))]" />
                  Prometheus / Blackbox
                </Button>
              </div>
            )}

            {probeResult && (
              <div
                className={`rounded-lg border p-3 text-xs font-mono space-y-1.5 ${
                  probeResult.success
                    ? "border-emerald-500/35 bg-emerald-500/5"
                    : "border-rose-500/35 bg-rose-500/5"
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>
                    [{probeResult.type?.toUpperCase()}] {probeResult.host}
                    {probeResult.port ? `:${probeResult.port}` : ""}
                  </span>
                  <span className={probeResult.success ? "text-emerald-400" : "text-rose-400"}>
                    {probeResult.success
                      ? isEs
                        ? "EXITOSO"
                        : "SUCCESS"
                      : isEs
                      ? "FALLIDO"
                      : "FAILED"}{" "}
                    ({formatDurationMs(probeResult.response_time)} ms)
                  </span>
                </div>
                {probeResult.error && <div className="text-rose-400">Error: {probeResult.error}</div>}
                {probeResult.details && (
                  <div className="text-muted-foreground whitespace-pre-wrap">{probeResult.details}</div>
                )}
                {typeof probeResult.packets_sent === "number" && probeResult.packets_sent > 0 && (
                  <div>
                    {isEs ? "Paquetes" : "Packets"}: {probeResult.packets_recv || 0}/{probeResult.packets_sent} •{" "}
                    {isEs ? "Pérdida" : "Loss"}: {probeResult.packet_loss ?? 0}% •{" "}
                    {isEs ? "RTT Prom" : "Avg RTT"}: {formatDurationMs(probeResult.avg_rtt)} ms
                  </div>
                )}
                {probeResult.dns_records && probeResult.dns_records.length > 0 && (
                  <div>
                    {isEs ? "Registros" : "Records"}: {probeResult.dns_records.join(", ")}
                  </div>
                )}
                {probeResult.http_status_code ? (
                  <div>
                    {isEs ? "Estado HTTP" : "HTTP Status"}: {probeResult.http_status_code}
                  </div>
                ) : null}
                {probeResult.ssl_issuer && (
                  <div>
                    {isEs ? "Emisor" : "Issuer"}: {probeResult.ssl_issuer} •{" "}
                    {isEs ? "Días restantes" : "Days Left"}: {probeResult.ssl_days_left}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Dependency Chain */}
          {(parentAsset || dependentAssets.length > 0) && (
            <div className="rounded-xl border border-border/80 bg-card/90 p-4 space-y-2 text-xs">
              <h3 className="text-sm font-semibold">
                {isEs ? "Topología de Dependencias" : "Dependency Topology"}
              </h3>
              {parentAsset && (
                <div>
                  <span className="text-muted-foreground">
                    {isEs ? "Depende de nodo superior: " : "Depends on upstream: "}
                  </span>
                  <span className="font-semibold">
                    {parentAsset.asset_tag} {parentAsset.name}
                  </span>
                </div>
              )}
              {dependentAssets.length > 0 && (
                <div>
                  <span className="text-muted-foreground block mb-1">
                    {isEs
                      ? `Dispositivos impactados si este nodo cae (${dependentAssets.length}):`
                      : `Downstream devices impacted if this node goes down (${dependentAssets.length}):`}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {dependentAssets.map((child) => (
                      <Badge key={child.id} variant="outline" className="text-xs">
                        {child.asset_tag || child.category}: {child.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
