import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Blocks,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  ExternalLink,
  FileSearch,
  History,
  KeyRound,
  Lock,
  Play,
  Radar,
  RefreshCw,
  Server as ServerIcon,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Header } from "@/components/dashboard/Header";
import { useLanguage } from "@/contexts/LanguageContext";
import { authService, canUseTechnicalFeatures } from "@/services/authService";
import { assetService, inferProbeTarget } from "@/services/assetService";
import { serverService } from "@/services/serverService";
import { serviceService } from "@/services/serviceService";
import { incidentService } from "@/services/incidentService";
import {
  BlackboxProbeResponse,
  DirectToolName,
  DirectToolRunItem,
  NmapProfile,
  NmapScanResponse,
  NucleiFinding,
  NucleiProfile,
  NucleiScanResponse,
  PrometheusOverviewResponse,
  PrometheusQueryResponse,
  directToolsService,
} from "@/services/directToolsService";
import { pb } from "@/lib/pocketbase";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface InventoryQuickTarget {
  id: string;
  label: string;
  kind: "service" | "server" | "asset";
  host: string;
  url: string;
}

const PROM_PRESETS = [
  { id: "up", es: "Targets Up (up)", en: "Targets Up (up)", expr: "up" },
  { id: "probe_success", es: "Blackbox OK", en: "Blackbox OK", expr: "probe_success" },
  { id: "probe_latency_ms", es: "Latencia Blackbox (ms)", en: "Blackbox Latency (ms)", expr: "probe_duration_seconds * 1000" },
  { id: "ssl_days_left", es: "SSL Días Restantes", en: "SSL Days Remaining", expr: "(probe_ssl_earliest_cert_expiry - time()) / 86400" },
  { id: "node_cpu_pct", es: "CPU Nodos (%)", en: "Node CPU (%)", expr: '100 - (avg by (instance) (irate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)' },
  { id: "node_ram_pct", es: "RAM Nodos (%)", en: "Node RAM (%)", expr: "(1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100" },
];

const DEFAULT_INSTALL_HINTS = {
  nmap: {
    linux: "sudo apt update && sudo apt install -y nmap",
    windows: "winget install -e --id Insecure.Nmap",
  },
  nuclei: {
    linux: "sudo apt install -y nuclei && nuclei -ut",
    windows: "winget install -e --id ProjectDiscovery.Nuclei",
  },
  prometheus: {
    linux: "sudo apt install -y prometheus prometheus-blackbox-exporter",
    windows: "docker run -d -p 9090:9090 --name prometheus prom/prometheus",
  },
};

const UPCOMING_TOKEN_MODULES = [
  {
    id: "snort3",
    name: "Snort 3",
    icon: ShieldAlert,
    authTypeEs: "Sensor Key",
    authTypeEn: "Sensor Key",
    descEs: "IDS de red por firmas con ingesta en tiempo real de alertas alert_json.",
    descEn: "Signature-based network IDS with real-time alert_json ingestion.",
  },
  {
    id: "suricata",
    name: "Suricata",
    icon: Shield,
    authTypeEs: "Sensor Key",
    authTypeEn: "Sensor Key",
    descEs: "Motor IDS/NSM moderno con telemetría eve.json (DNS, TLS y flujos de red).",
    descEn: "Modern IDS/NSM engine with eve.json telemetry (DNS, TLS, and network flows).",
  },
  {
    id: "loki",
    name: "Grafana Loki",
    icon: FileSearch,
    authTypeEs: "API Token",
    authTypeEn: "API Token",
    descEs: "Correlación centralizada de logs de aplicaciones, contenedores y servidores.",
    descEn: "Centralized log correlation across applications, containers, and servers.",
  },
  {
    id: "crowdsec-wazuh",
    name: "CrowdSec / Wazuh",
    icon: KeyRound,
    authTypeEs: "API Key",
    authTypeEn: "API Key",
    descEs: "Protección contra fuerza bruta, bloqueo automático y eventos SIEM por clave.",
    descEn: "Brute-force protection, automated bouncers, and SIEM events via API key.",
  },
];

function severityBadgeClass(sev: string): string {
  switch (sev.toLowerCase()) {
    case "critical":
      return "bg-red-600/15 text-red-700 dark:text-red-300 border-red-600/35";
    case "high":
      return "bg-orange-600/15 text-orange-700 dark:text-orange-300 border-orange-600/35";
    case "medium":
      return "bg-amber-600/15 text-amber-800 dark:text-amber-300 border-amber-600/35";
    case "low":
      return "bg-sky-600/15 text-sky-800 dark:text-sky-300 border-sky-600/35";
    default:
      return "bg-secondary text-muted-foreground border-border";
  }
}

const SecurityTools: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { language } = useLanguage();
  const isEs = language !== "en";

  const currentUser = authService.getCurrentUser();
  const canAccess = canUseTechnicalFeatures(currentUser?.role);
  const isAdmin = currentUser?.role === "admin" || currentUser?.role === "superadmin";

  const initialTab = (() => {
    const t = (searchParams.get("tool") || "").toLowerCase();
    if (t === "nmap" || t === "nuclei" || t === "prometheus" || t === "history") return t;
    return "nmap";
  })();

  const initialSection = (() => {
    const s = (searchParams.get("section") || "").toLowerCase();
    return s === "token" || s === "key" ? "token" : "direct";
  })();

  const [activeSection, setActiveSection] = useState<"direct" | "token">(initialSection);
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [selectedInventoryId, setSelectedInventoryId] = useState<string>("");
  const [targetLabel, setTargetLabel] = useState<string>(searchParams.get("label") || "");

  // Nmap state
  const [nmapTarget, setNmapTarget] = useState<string>(searchParams.get("target") || "127.0.0.1");
  const [nmapProfile, setNmapProfile] = useState<NmapProfile>("quick");
  const [nmapCustomPorts, setNmapCustomPorts] = useState<string>("22,80,443,8090,9090");
  const [runningNmap, setRunningNmap] = useState(false);
  const [nmapResult, setNmapResult] = useState<NmapScanResponse | null>(null);

  // Nuclei state
  const [nucleiTarget, setNucleiTarget] = useState<string>(
    searchParams.get("url") || (searchParams.get("target") ? `http://${searchParams.get("target")}` : "http://127.0.0.1:8090")
  );
  const [nucleiProfile, setNucleiProfile] = useState<NucleiProfile>("headers-tls");
  const [runningNuclei, setRunningNuclei] = useState(false);
  const [nucleiResult, setNucleiResult] = useState<NucleiScanResponse | null>(null);

  // Prometheus + Blackbox state
  const [promUrl, setPromUrl] = useState<string>("http://127.0.0.1:9090");
  const [blackboxUrl, setBlackboxUrl] = useState<string>("http://127.0.0.1:9115");
  const [promOverview, setPromOverview] = useState<PrometheusOverviewResponse | null>(null);
  const [loadingPromOverview, setLoadingPromOverview] = useState(false);
  const [promQueryExpr, setPromQueryExpr] = useState<string>("up");
  const [promPreset, setPromPreset] = useState<string>("up");
  const [runningPromQuery, setRunningPromQuery] = useState(false);
  const [promQueryResult, setPromQueryResult] = useState<PrometheusQueryResponse | null>(null);

  const [bbTarget, setBbTarget] = useState<string>(searchParams.get("url") || "http://127.0.0.1:8090");
  const [bbModule, setBbModule] = useState<"http_2xx" | "tcp_connect" | "icmp">("http_2xx");
  const [runningBlackbox, setRunningBlackbox] = useState(false);
  const [blackboxResult, setBlackboxResult] = useState<BlackboxProbeResponse | null>(null);

  // History state
  const [historyFilter, setHistoryFilter] = useState<DirectToolName | "">("");
  const [selectedHistoryItem, setSelectedHistoryItem] = useState<DirectToolRunItem | null>(null);

  const handleLogout = () => {
    authService.logout();
    navigate("/login");
  };

  const {
    data: toolStatus,
    isLoading: loadingStatus,
    isError: statusFetchFailed,
    refetch: refetchStatus,
  } = useQuery({
    queryKey: ["direct-tools-status", promUrl, blackboxUrl],
    queryFn: () => directToolsService.getStatus(promUrl, blackboxUrl),
    enabled: canAccess,
    refetchInterval: 30000,
    retry: false,
  });

  const { data: historyItems = [], refetch: refetchHistory } = useQuery({
    queryKey: ["direct-tools-history", historyFilter],
    queryFn: () => directToolsService.getHistory(historyFilter, 35),
    enabled: canAccess,
    retry: false,
  });

  const { data: services = [] } = useQuery({
    queryKey: ["tools-inventory-services"],
    queryFn: () => serviceService.getServices(),
    enabled: canAccess,
  });

  const { data: servers = [] } = useQuery({
    queryKey: ["tools-inventory-servers"],
    queryFn: () => serverService.getServers(),
    enabled: canAccess,
  });

  const { data: assets = [] } = useQuery({
    queryKey: ["tools-inventory-assets"],
    queryFn: () => assetService.getAssets(),
    enabled: canAccess,
  });

  const nmapAvailable = Boolean(toolStatus?.nmap.available);
  const nucleiAvailable = Boolean(toolStatus?.nuclei.available);
  const promReachable = Boolean(promOverview?.reachable ?? toolStatus?.prometheus.reachable);
  const blackboxReachable = Boolean(promOverview?.blackbox_reachable ?? toolStatus?.prometheus.blackbox_reachable);
  const promCardReady = promReachable || blackboxReachable;
  const directReadyCount = [nmapAvailable, nucleiAvailable, promCardReady].filter(Boolean).length;

  const isWindowsHost = useMemo(() => {
    if (toolStatus?.os) return toolStatus.os === "windows";
    if (typeof navigator !== "undefined") {
      return /win/i.test(navigator.platform || navigator.userAgent);
    }
    return false;
  }, [toolStatus?.os]);

  const installHintFor = (tool: "nmap" | "nuclei" | "prometheus"): string => {
    const fallback = isWindowsHost
      ? DEFAULT_INSTALL_HINTS[tool].windows
      : DEFAULT_INSTALL_HINTS[tool].linux;
    if (!toolStatus) return fallback;
    const entry = toolStatus[tool];
    const hint = toolStatus.os === "windows" ? entry.install_hint_windows : entry.install_hint_linux;
    return hint || fallback;
  };

  const inventoryTargets = useMemo<InventoryQuickTarget[]>(() => {
    const list: InventoryQuickTarget[] = [];
    for (const s of services) {
      const inferred = inferProbeTarget(null, null, s);
      if (inferred.host || inferred.url) {
        list.push({
          id: `svc:${s.id}`,
          label: `${s.name} (${(s.type || "svc").toUpperCase()})`,
          kind: "service",
          host: inferred.host,
          url: inferred.url,
        });
      }
    }
    for (const srv of servers) {
      const host = (srv.ip_address || srv.hostname || "").trim();
      if (host) {
        list.push({
          id: `srv:${srv.id}`,
          label: `${srv.name || srv.hostname} (${host})`,
          kind: "server",
          host,
          url: `http://${host}`,
        });
      }
    }
    for (const a of assets) {
      const host = (a.ip_address || "").trim();
      if (host) {
        list.push({
          id: `asset:${a.id}`,
          label: `${a.name} (${host})`,
          kind: "asset",
          host,
          url: `http://${host}`,
        });
      }
    }
    return list;
  }, [services, servers, assets]);

  useEffect(() => {
    if (canAccess && activeTab === "prometheus" && !promOverview && !loadingPromOverview) {
      handleRefreshPrometheus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, canAccess]);

  const handleSelectInventory = (value: string) => {
    setSelectedInventoryId(value);
    const match = inventoryTargets.find((item) => item.id === value);
    if (!match) return;
    setTargetLabel(match.label);
    if (match.host) setNmapTarget(match.host);
    if (match.url) {
      setNucleiTarget(match.url);
      setBbTarget(match.url);
    } else if (match.host) {
      setNucleiTarget(`http://${match.host}`);
      setBbTarget(`http://${match.host}`);
    }
  };

  const copyText = (text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    toast({
      title: isEs ? "Copiado" : "Copied",
      description: text,
    });
  };

  const handleRunNmap = async () => {
    if (!nmapAvailable) return;
    if (!nmapTarget.trim()) {
      toast({
        title: isEs ? "Objetivo requerido" : "Target required",
        description: isEs ? "Ingresa una IP o hostname válido." : "Enter a valid IP or hostname.",
        variant: "destructive",
      });
      return;
    }
    setRunningNmap(true);
    try {
      const res = await directToolsService.runNmap({
        target: nmapTarget.trim(),
        target_label: targetLabel.trim(),
        profile: nmapProfile,
        custom_ports: nmapProfile === "custom-ports" ? nmapCustomPorts.trim() : undefined,
      });
      setNmapResult(res);
      refetchHistory();
      toast({
        title: isEs ? "Escaneo Nmap completado" : "Nmap scan complete",
        description: res.summary,
        variant: res.status === "error" ? "destructive" : "default",
      });
    } catch (err) {
      toast({
        title: isEs ? "Error en Nmap" : "Nmap error",
        description: err instanceof Error ? err.message : "Failed to run Nmap",
        variant: "destructive",
      });
    } finally {
      setRunningNmap(false);
    }
  };

  const handleRunNuclei = async () => {
    if (!nucleiAvailable) return;
    if (!nucleiTarget.trim()) {
      toast({
        title: isEs ? "URL requerida" : "URL required",
        description: isEs ? "Ingresa una URL http:// o https://." : "Enter an http:// or https:// URL.",
        variant: "destructive",
      });
      return;
    }
    setRunningNuclei(true);
    try {
      const res = await directToolsService.runNuclei({
        target: nucleiTarget.trim(),
        target_label: targetLabel.trim(),
        profile: nucleiProfile,
      });
      setNucleiResult(res);
      refetchHistory();
      toast({
        title: isEs ? "Auditoría Nuclei finalizada" : "Nuclei audit finished",
        description: res.summary,
        variant: res.status === "error" ? "destructive" : "default",
      });
    } catch (err) {
      toast({
        title: isEs ? "Error en Nuclei" : "Nuclei error",
        description: err instanceof Error ? err.message : "Failed to run Nuclei",
        variant: "destructive",
      });
    } finally {
      setRunningNuclei(false);
    }
  };

  const handleRefreshPrometheus = async () => {
    setLoadingPromOverview(true);
    try {
      const res = await directToolsService.getPrometheusOverview({
        prometheus_url: promUrl.trim(),
        blackbox_url: blackboxUrl.trim(),
      });
      setPromOverview(res);
      refetchStatus();
    } catch (err) {
      toast({
        title: isEs ? "Error de conexión Prometheus" : "Prometheus connection error",
        description: err instanceof Error ? err.message : "Failed to query Prometheus",
        variant: "destructive",
      });
    } finally {
      setLoadingPromOverview(false);
    }
  };

  const handleRunPromQuery = async (presetId?: string, exprOverride?: string, save = false) => {
    if (!promReachable) return;
    const activePreset = presetId || promPreset;
    const activeExpr = exprOverride !== undefined ? exprOverride : promQueryExpr;
    setRunningPromQuery(true);
    try {
      const res = await directToolsService.runPrometheusQuery({
        prometheus_url: promUrl.trim(),
        preset: activePreset,
        query: activeExpr,
        save_history: save,
      });
      setPromQueryResult(res);
      if (save) refetchHistory();
      if (res.status === "error") {
        toast({
          title: isEs ? "Error en consulta PromQL" : "PromQL query error",
          description: res.error || res.summary,
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: isEs ? "Error en PromQL" : "PromQL error",
        description: err instanceof Error ? err.message : "Query failed",
        variant: "destructive",
      });
    } finally {
      setRunningPromQuery(false);
    }
  };

  const handleRunBlackboxProbe = async () => {
    if (!blackboxReachable || !bbTarget.trim()) return;
    setRunningBlackbox(true);
    try {
      const res = await directToolsService.runBlackboxProbe({
        blackbox_url: blackboxUrl.trim(),
        target: bbTarget.trim(),
        target_label: targetLabel.trim(),
        module: bbModule,
      });
      setBlackboxResult(res);
      refetchHistory();
      toast({
        title: isEs ? "Sonda Blackbox completada" : "Blackbox probe complete",
        description: res.summary,
        variant: res.status === "error" ? "destructive" : "default",
      });
    } catch (err) {
      toast({
        title: isEs ? "Error en Blackbox Exporter" : "Blackbox Exporter error",
        description: err instanceof Error ? err.message : "Probe failed",
        variant: "destructive",
      });
    } finally {
      setRunningBlackbox(false);
    }
  };

  const handleCreateIncidentFromFinding = async (finding: NucleiFinding, target: string) => {
    try {
      const isCrit = finding.severity === "critical" || finding.severity === "high";
      await incidentService.createIncident({
        title: `[Nuclei ${finding.severity.toUpperCase()}] ${finding.name}`,
        description: [
          `Target: ${finding.matched_at || target}`,
          `Template: ${finding.template_id}`,
          finding.cve_ids?.length ? `CVEs: ${finding.cve_ids.join(", ")}` : "",
          finding.description || "",
        ]
          .filter(Boolean)
          .join("\n"),
        status: "investigating",
        impact: isCrit ? "major" : "minor",
        priority: finding.severity === "critical" ? "critical" : isCrit ? "high" : "medium",
        affected_systems: targetLabel || target,
        root_cause: finding.template_id,
        created_by: pb.authStore.record?.id || "system",
      });
      queryClient.invalidateQueries({ queryKey: ["incidents"] });
      toast({
        title: isEs ? "Incidente creado" : "Incident created",
        description: isEs
          ? `Hallazgo "${finding.name}" escalado a Agenda e Incidentes.`
          : `Finding "${finding.name}" escalated to Incidents.`,
      });
    } catch (err) {
      toast({
        title: isEs ? "No se pudo escalar" : "Escalation failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "destructive",
      });
    }
  };

  const handleDeleteHistory = async (id: string) => {
    try {
      await directToolsService.deleteHistoryItem(id);
      if (selectedHistoryItem?.id === id) setSelectedHistoryItem(null);
      refetchHistory();
      toast({
        title: isEs ? "Registro eliminado" : "Record deleted",
      });
    } catch (err) {
      toast({
        title: isEs ? "No se pudo eliminar" : "Delete failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar />
      <div className="flex flex-col flex-1 min-w-0">
        <Header currentUser={currentUser} onLogout={handleLogout} />

        <main className="flex-1 overflow-auto cyber-grid-bg p-5 lg:p-7 space-y-8">
          {/* Unified Hub Page Header */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-display font-medium tracking-tight">
                  {isEs ? "Módulos y Herramientas Externas" : "External Modules & Tools"}
                </h1>
                <Badge variant="outline" className="bg-secondary text-foreground border-border font-mono">
                  <Blocks className="h-3 w-3 mr-1 text-[hsl(var(--clay))]" />
                  {directReadyCount}/3 {isEs ? "directas activas" : "direct ready"}
                </Badge>
                {toolStatus && (
                  <Badge variant="outline" className="font-mono text-xs text-muted-foreground">
                    {toolStatus.os}/{toolStatus.arch}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                {isEs
                  ? "Centro unificado de integraciones externas: herramientas directas locales y módulos autenticados por clave o token de sensor."
                  : "Unified hub for external integrations: direct local tools and sensor-key / API-token modules."}
              </p>
            </div>

            {canAccess && (
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    refetchStatus();
                    refetchHistory();
                  }}
                  disabled={loadingStatus}
                >
                  <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loadingStatus ? "animate-spin" : ""}`} />
                  {isEs ? "Comprobar estado" : "Check status"}
                </Button>
              </div>
            )}
          </div>

          {!canAccess ? (
            <Card className="max-w-xl border-border">
              <CardHeader>
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                  <Lock className="h-5 w-5" />
                  <CardTitle className="text-lg">
                    {isEs ? "Acceso restringido a personal técnico" : "Restricted to technical roles"}
                  </CardTitle>
                </div>
                <CardDescription>
                  {isEs
                    ? "Los módulos y herramientas externas están disponibles únicamente para cuentas con rol Técnico TI o Administrador."
                    : "External modules and tools are available exclusively to Technical IT and Administrator accounts."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" onClick={() => navigate("/dashboard")}>
                  {isEs ? "Volver al panel principal" : "Back to dashboard"}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {statusFetchFailed && (
                <div className="rounded-md border border-amber-600/30 bg-amber-600/10 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3 flex-wrap">
                  <span>
                    {isEs
                      ? "El backend en ejecución aún no expone /api/cejjas/tools/status. Recompila o reinicia ViperIDS (install.sh / install.ps1 o Docker) para activar la detección en vivo."
                      : "The running backend does not expose /api/cejjas/tools/status yet. Rebuild or restart ViperIDS (install.sh / install.ps1 or Docker) to enable live detection."}
                  </span>
                </div>
              )}

              {/* 2-Option Section Switcher Banner: Direct vs Key/Token */}
              <div
                role="tablist"
                aria-label={isEs ? "Tipo de herramientas externas" : "External tools category"}
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1.5 rounded-lg border border-border bg-card/70"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSection === "direct"}
                  onClick={() => setActiveSection("direct")}
                  className={`relative flex items-start justify-between gap-3 rounded-md px-4 py-3 text-left transition-[background-color,border-color,color,box-shadow] duration-150 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    activeSection === "direct"
                      ? "bg-background border-[hsl(var(--clay))]/55 shadow-sm text-foreground"
                      : "bg-transparent border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 rounded-md p-2 border shrink-0 transition-colors ${
                        activeSection === "direct"
                          ? "bg-[hsl(var(--clay))]/10 border-[hsl(var(--clay))]/35 text-[hsl(var(--clay))]"
                          : "bg-muted/50 border-border text-muted-foreground"
                      }`}
                    >
                      <Radar className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm flex items-center gap-2 flex-wrap">
                        <span>{isEs ? "Herramientas Directas" : "Direct Tools"}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">
                        {isEs
                          ? "Sin token de sensor · Nmap, Nuclei y Prometheus + Blackbox"
                          : "No sensor token · Nmap, Nuclei & Prometheus + Blackbox"}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`font-mono text-[11px] shrink-0 ${
                      directReadyCount > 0
                        ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30"
                        : "bg-secondary text-muted-foreground border-border"
                    }`}
                  >
                    {directReadyCount}/3 {isEs ? "activas" : "ready"}
                  </Badge>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSection === "token"}
                  onClick={() => setActiveSection("token")}
                  className={`relative flex items-start justify-between gap-3 rounded-md px-4 py-3 text-left transition-[background-color,border-color,color,box-shadow] duration-150 border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    activeSection === "token"
                      ? "bg-background border-[hsl(var(--clay))]/55 shadow-sm text-foreground"
                      : "bg-transparent border-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 rounded-md p-2 border shrink-0 transition-colors ${
                        activeSection === "token"
                          ? "bg-[hsl(var(--clay))]/10 border-[hsl(var(--clay))]/35 text-[hsl(var(--clay))]"
                          : "bg-muted/50 border-border text-muted-foreground"
                      }`}
                    >
                      <KeyRound className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm flex items-center gap-2 flex-wrap">
                        <span>{isEs ? "Herramientas por Key o Token" : "Key & Token Tools"}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">
                        {isEs
                          ? "Sensores, IDS y logs · Snort 3, Suricata, Loki, CrowdSec/Wazuh"
                          : "Sensors, IDS & logs · Snort 3, Suricata, Loki, CrowdSec/Wazuh"}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className="font-mono text-[11px] shrink-0 bg-[hsl(var(--clay))]/10 text-[hsl(var(--clay))] border-[hsl(var(--clay))]/35"
                  >
                    {isEs ? "Próximamente" : "Soon"}
                  </Badge>
                </button>
              </div>

              {/* ================================================================= */}
              {/* SECTION 1: DIRECT TOOLS (NO SENSOR TOKEN)                         */}
              {/* ================================================================= */}
              {activeSection === "direct" && (
              <section id="direct-tools-section" className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Radar className="h-4 w-4 text-[hsl(var(--clay))]" />
                      <h2 className="text-lg font-display font-medium tracking-tight">
                        {isEs ? "Herramientas Directas" : "Direct Tools"}
                      </h2>
                      <Badge variant="outline" className="font-mono text-[11px] bg-secondary border-border">
                        Nmap · Nuclei · Prometheus
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {isEs
                        ? "Auditoría de puertos, postura defensiva TLS/cabeceras y telemetría Prometheus sin tokens ni sensores externos. Las herramientas no instaladas aparecen desvanecidas."
                        : "Port inventory, defensive TLS/header posture checks, and Prometheus telemetry with zero sensor tokens. Uninstalled tools are faded out."}
                    </p>
                  </div>
                </div>

                {/* Live Availability Strip */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Nmap Status Card */}
                  <Card
                    onClick={() => setActiveTab("nmap")}
                    className={`cursor-pointer transition-[opacity,border-color,background-color] duration-150 ${
                      nmapAvailable
                        ? activeTab === "nmap"
                          ? "border-[hsl(var(--clay))] bg-card"
                          : "border-border bg-card hover:border-[hsl(var(--clay))]/60"
                        : activeTab === "nmap"
                        ? "opacity-75 saturate-50 border-dashed border-[hsl(var(--clay))]/70 bg-muted/25"
                        : "opacity-50 saturate-50 border-dashed border-border bg-muted/25 hover:opacity-75"
                    }`}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Radar className="h-4 w-4 text-[hsl(var(--clay))]" />
                          Nmap
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className={
                            nmapAvailable
                              ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30 font-mono text-[11px]"
                              : "bg-amber-700/10 text-amber-700 dark:text-amber-300 border-amber-700/30 font-mono text-[11px]"
                          }
                        >
                          {nmapAvailable
                            ? isEs ? "Disponible" : "Available"
                            : isEs ? "No instalado" : "Not installed"}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        {isEs ? "Inventario de puertos y servicios TCP" : "TCP port & service discovery"}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="text-xs space-y-1.5">
                      {nmapAvailable ? (
                        <p className="font-mono text-muted-foreground truncate" title={toolStatus?.nmap.version}>
                          {toolStatus?.nmap.version || toolStatus?.nmap.binary_path}
                        </p>
                      ) : (
                        <div className="flex items-center justify-between gap-2 rounded bg-muted/70 px-2 py-1 font-mono text-[11px]">
                          <span className="truncate" title={installHintFor("nmap")}>
                            {installHintFor("nmap")}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyText(installHintFor("nmap"));
                            }}
                            className="shrink-0 text-muted-foreground hover:text-foreground"
                            title={isEs ? "Copiar comando" : "Copy command"}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Nuclei Status Card */}
                  <Card
                    onClick={() => setActiveTab("nuclei")}
                    className={`cursor-pointer transition-[opacity,border-color,background-color] duration-150 ${
                      nucleiAvailable
                        ? activeTab === "nuclei"
                          ? "border-[hsl(var(--clay))] bg-card"
                          : "border-border bg-card hover:border-[hsl(var(--clay))]/60"
                        : activeTab === "nuclei"
                        ? "opacity-75 saturate-50 border-dashed border-[hsl(var(--clay))]/70 bg-muted/25"
                        : "opacity-50 saturate-50 border-dashed border-border bg-muted/25 hover:opacity-75"
                    }`}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <ShieldCheck className="h-4 w-4 text-[hsl(var(--clay))]" />
                          Nuclei
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className={
                            nucleiAvailable
                              ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30 font-mono text-[11px]"
                              : "bg-amber-700/10 text-amber-700 dark:text-amber-300 border-amber-700/30 font-mono text-[11px]"
                          }
                        >
                          {nucleiAvailable
                            ? isEs ? "Disponible" : "Available"
                            : isEs ? "No instalado" : "Not installed"}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        {isEs ? "Postura defensiva: TLS, cabeceras y exposición" : "Defensive posture: TLS, headers & exposure"}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="text-xs space-y-1.5">
                      {nucleiAvailable ? (
                        <p className="font-mono text-muted-foreground truncate" title={toolStatus?.nuclei.version}>
                          {toolStatus?.nuclei.version || toolStatus?.nuclei.binary_path}
                        </p>
                      ) : (
                        <div className="flex items-center justify-between gap-2 rounded bg-muted/70 px-2 py-1 font-mono text-[11px]">
                          <span className="truncate" title={installHintFor("nuclei")}>
                            {installHintFor("nuclei")}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyText(installHintFor("nuclei"));
                            }}
                            className="shrink-0 text-muted-foreground hover:text-foreground"
                            title={isEs ? "Copiar comando" : "Copy command"}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Prometheus + Blackbox Status Card */}
                  <Card
                    onClick={() => setActiveTab("prometheus")}
                    className={`cursor-pointer transition-[opacity,border-color,background-color] duration-150 ${
                      promCardReady
                        ? activeTab === "prometheus"
                          ? "border-[hsl(var(--clay))] bg-card"
                          : "border-border bg-card hover:border-[hsl(var(--clay))]/60"
                        : activeTab === "prometheus"
                        ? "opacity-75 saturate-50 border-dashed border-[hsl(var(--clay))]/70 bg-muted/25"
                        : "opacity-50 saturate-50 border-dashed border-border bg-muted/25 hover:opacity-75"
                    }`}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Activity className="h-4 w-4 text-[hsl(var(--clay))]" />
                          Prometheus + Blackbox
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className={
                            promReachable
                              ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30 font-mono text-[11px]"
                              : "bg-amber-700/10 text-amber-700 dark:text-amber-300 border-amber-700/30 font-mono text-[11px]"
                          }
                        >
                          {promReachable
                            ? `${toolStatus?.prometheus.up_targets ?? promOverview?.up_targets ?? 0}/${
                                toolStatus?.prometheus.active_targets ?? promOverview?.active_targets ?? 0
                              } UP`
                            : isEs ? "Sin conexión" : "Offline"}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        {isEs ? "Métricas históricas y sondas externas (PromQL)" : "Time-series metrics & external prober (PromQL)"}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="text-xs flex items-center justify-between gap-2">
                      <span className="font-mono text-muted-foreground truncate">
                        {toolStatus?.prometheus.url || promUrl}
                      </span>
                      <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                        Blackbox: {blackboxReachable ? "OK" : "Off"}
                      </Badge>
                    </CardContent>
                  </Card>
                </div>

                {/* Inventory Quick-Pick Bar */}
                {inventoryTargets.length > 0 && (
                  <Card className="border-border bg-card/80">
                    <CardContent className="py-3 px-4 flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground shrink-0">
                        <ServerIcon className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                        {isEs ? "Cargar objetivo desde inventario ViperIDS:" : "Load target from ViperIDS inventory:"}
                      </div>
                      <Select value={selectedInventoryId} onValueChange={handleSelectInventory}>
                        <SelectTrigger className="sm:max-w-md h-8 text-xs">
                          <SelectValue
                            placeholder={
                              isEs
                                ? "Selecciona un servicio, servidor o activo registrado..."
                                : "Select a registered service, server, or asset..."
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {inventoryTargets.map((item) => (
                            <SelectItem key={item.id} value={item.id} className="text-xs">
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {targetLabel && (
                        <Badge variant="secondary" className="text-xs font-mono truncate max-w-xs">
                          {targetLabel}
                        </Badge>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Direct Tool Tabs */}
                <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
                  <TabsList className="grid w-full sm:w-auto sm:inline-grid grid-cols-4">
                    <TabsTrigger
                      value="nmap"
                      className={`gap-1.5 transition-opacity ${
                        nmapAvailable ? "" : "opacity-50 data-[state=active]:opacity-80"
                      }`}
                    >
                      <Radar className="h-3.5 w-3.5" />
                      Nmap
                    </TabsTrigger>
                    <TabsTrigger
                      value="nuclei"
                      className={`gap-1.5 transition-opacity ${
                        nucleiAvailable ? "" : "opacity-50 data-[state=active]:opacity-80"
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Nuclei
                    </TabsTrigger>
                    <TabsTrigger
                      value="prometheus"
                      className={`gap-1.5 transition-opacity ${
                        promCardReady ? "" : "opacity-50 data-[state=active]:opacity-80"
                      }`}
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Prometheus
                    </TabsTrigger>
                    <TabsTrigger value="history" className="gap-1.5">
                      <History className="h-3.5 w-3.5" />
                      {isEs ? "Historial" : "History"} ({historyItems.length})
                    </TabsTrigger>
                  </TabsList>

                  {/* ==================== NMAP TAB ==================== */}
                  <TabsContent value="nmap" className="space-y-4">
                    <Card className={!nmapAvailable ? "border-dashed bg-muted/15" : ""}>
                      <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <CardTitle className="text-base flex items-center gap-2">
                              <Radar className="h-4 w-4 text-[hsl(var(--clay))]" />
                              {isEs ? "Escáner Seguro de Puertos y Servicios (Nmap)" : "Safe Port & Service Scanner (Nmap)"}
                            </CardTitle>
                            <CardDescription>
                              {isEs
                                ? "Usa conexión TCP estándar (-sT, sin requerir root) con perfiles defensivos predefinidos y salida XML estructurada."
                                : "Uses standard TCP connect (-sT, no root required) with fixed defensive profiles and structured XML parsing."}
                            </CardDescription>
                          </div>
                          {!nmapAvailable && (
                            <Badge variant="outline" className="font-mono text-[11px] bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/30">
                              {isEs ? "No instalado" : "Not installed"}
                            </Badge>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        {!nmapAvailable && (
                          <div className="rounded-md border border-dashed border-border bg-muted/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                            <div className="space-y-0.5 min-w-0">
                              <p className="font-medium text-foreground">
                                {isEs
                                  ? "Instala Nmap en este equipo para habilitar las opciones de escaneo:"
                                  : "Install Nmap on this host to enable scanning options:"}
                              </p>
                              <p className="font-mono text-muted-foreground truncate">
                                {installHintFor("nmap")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => copyText(installHintFor("nmap"))}
                              >
                                <Copy className="h-3 w-3 mr-1" />
                                {isEs ? "Copiar" : "Copy"}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() => refetchStatus()}
                              >
                                <RefreshCw className="h-3 w-3 mr-1" />
                                {isEs ? "Revalidar" : "Recheck"}
                              </Button>
                            </div>
                          </div>
                        )}

                        <div
                          aria-disabled={!nmapAvailable}
                          className={`space-y-4 transition-opacity duration-150 ${
                            !nmapAvailable ? "opacity-40 pointer-events-none select-none" : ""
                          }`}
                        >
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                            <div className="md:col-span-5 space-y-1.5">
                              <Label htmlFor="nmap-target">{isEs ? "Host o IP objetivo" : "Target Host or IP"}</Label>
                              <Input
                                id="nmap-target"
                                value={nmapTarget}
                                onChange={(e) => setNmapTarget(e.target.value)}
                                placeholder="192.168.1.10 / app.local / 127.0.0.1"
                                className="font-mono text-sm"
                                disabled={!nmapAvailable || runningNmap}
                              />
                            </div>

                            <div className="md:col-span-4 space-y-1.5">
                              <Label>{isEs ? "Perfil de escaneo" : "Scan profile"}</Label>
                              <Select
                                value={nmapProfile}
                                onValueChange={(v) => setNmapProfile(v as NmapProfile)}
                                disabled={!nmapAvailable || runningNmap}
                              >
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="quick">
                                    {isEs ? "Rápido (Top 100 puertos)" : "Quick (Top 100 ports)"}
                                  </SelectItem>
                                  <SelectItem value="services">
                                    {isEs ? "Servicios y versiones (-sV ligero)" : "Services & versions (light -sV)"}
                                  </SelectItem>
                                  <SelectItem value="web">
                                    {isEs ? "Web y observabilidad (80,443,8090,9090...)" : "Web & observability (80,443,8090,9090...)"}
                                  </SelectItem>
                                  <SelectItem value="custom-ports">
                                    {isEs ? "Puertos personalizados (máx. 20)" : "Custom ports (max 20)"}
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>

                            <div className="md:col-span-3">
                              <Button
                                onClick={handleRunNmap}
                                disabled={!nmapAvailable || runningNmap}
                                className="w-full"
                              >
                                {runningNmap ? (
                                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                                ) : (
                                  <Play className="h-4 w-4 mr-2" />
                                )}
                                {runningNmap
                                  ? isEs ? "Escaneando..." : "Scanning..."
                                  : isEs ? "Ejecutar Nmap" : "Run Nmap"}
                              </Button>
                            </div>
                          </div>

                          {nmapProfile === "custom-ports" && (
                            <div className="space-y-1.5 max-w-md">
                              <Label htmlFor="nmap-ports">
                                {isEs ? "Puertos TCP separados por coma" : "Comma-separated TCP ports"}
                              </Label>
                              <Input
                                id="nmap-ports"
                                value={nmapCustomPorts}
                                onChange={(e) => setNmapCustomPorts(e.target.value)}
                                placeholder="22,80,443,3306,5432,8090"
                                className="font-mono text-sm"
                                disabled={!nmapAvailable || runningNmap}
                              />
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>

                    {nmapResult && (
                      <Card>
                        <CardHeader className="pb-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-1">
                              <CardTitle className="text-base flex items-center gap-2">
                                {nmapResult.status === "error" ? (
                                  <XCircle className="h-4 w-4 text-red-500" />
                                ) : (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                )}
                                {nmapResult.summary}
                              </CardTitle>
                              <p className="text-xs font-mono text-muted-foreground">
                                {nmapResult.command_preview}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="font-mono">
                                <Clock className="h-3 w-3 mr-1" />
                                {(nmapResult.duration_ms / 1000).toFixed(2)}s
                              </Badge>
                              <Badge variant="secondary" className="font-mono">
                                {nmapResult.open_ports_count} {isEs ? "abiertos" : "open"}
                              </Badge>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent>
                          {nmapResult.error ? (
                            <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
                              {nmapResult.error}
                            </div>
                          ) : nmapResult.hosts.length === 0 || nmapResult.open_ports_count === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              {isEs
                                ? "No se detectaron puertos TCP abiertos en el rango consultado."
                                : "No open TCP ports detected in the scanned range."}
                            </p>
                          ) : (
                            <div className="overflow-x-auto rounded-md border border-border">
                              <table className="w-full text-sm">
                                <thead className="bg-muted/50 text-xs text-muted-foreground">
                                  <tr>
                                    <th className="text-left px-3 py-2 font-medium">Host</th>
                                    <th className="text-left px-3 py-2 font-medium">{isEs ? "Puerto" : "Port"}</th>
                                    <th className="text-left px-3 py-2 font-medium">{isEs ? "Estado" : "State"}</th>
                                    <th className="text-left px-3 py-2 font-medium">{isEs ? "Servicio" : "Service"}</th>
                                    <th className="text-left px-3 py-2 font-medium">{isEs ? "Producto / Versión" : "Product / Version"}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                  {nmapResult.hosts.flatMap((h) =>
                                    h.ports.map((p) => (
                                      <tr key={`${h.address}-${p.protocol}-${p.port}`} className="hover:bg-muted/30">
                                        <td className="px-3 py-2 font-mono text-xs">
                                          {h.address}
                                          {h.hostname ? ` (${h.hostname})` : ""}
                                        </td>
                                        <td className="px-3 py-2 font-mono font-medium">
                                          {p.port}/{p.protocol}
                                        </td>
                                        <td className="px-3 py-2">
                                          <Badge
                                            variant="outline"
                                            className={
                                              p.state === "open"
                                                ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30 font-mono text-xs"
                                                : "font-mono text-xs"
                                            }
                                          >
                                            {p.state}
                                          </Badge>
                                        </td>
                                        <td className="px-3 py-2 font-mono text-xs">{p.service || "—"}</td>
                                        <td className="px-3 py-2 text-xs text-muted-foreground">
                                          {[p.product, p.version, p.extra_info].filter(Boolean).join(" ") || "—"}
                                        </td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>

                  {/* ==================== NUCLEI TAB ==================== */}
                  <TabsContent value="nuclei" className="space-y-4">
                    <Card className={!nucleiAvailable ? "border-dashed bg-muted/15" : ""}>
                      <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <CardTitle className="text-base flex items-center gap-2">
                              <ShieldCheck className="h-4 w-4 text-[hsl(var(--clay))]" />
                              {isEs ? "Auditoría Defensiva de Seguridad (Nuclei)" : "Defensive Security Posture Audit (Nuclei)"}
                            </CardTitle>
                            <CardDescription>
                              {isEs
                                ? "Evalúa cabeceras HTTP, configuración TLS/SSL, tecnologías y malas configuraciones excluyendo pruebas intrusivas, DoS y fuzzing."
                                : "Checks HTTP security headers, TLS/SSL posture, technology stack, and misconfigurations while excluding intrusive, DoS, and fuzzing templates."}
                            </CardDescription>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {!nucleiAvailable && (
                              <Badge variant="outline" className="font-mono text-[11px] bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/30">
                                {isEs ? "No instalado" : "Not installed"}
                              </Badge>
                            )}
                            <Badge variant="outline" className="font-mono text-[11px] bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30">
                              {isEs ? "Modo seguro (sin DoS/fuzz)" : "Safe mode (no DoS/fuzz)"}
                            </Badge>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        {!nucleiAvailable && (
                          <div className="rounded-md border border-dashed border-border bg-muted/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                            <div className="space-y-0.5 min-w-0">
                              <p className="font-medium text-foreground">
                                {isEs
                                  ? "Instala Nuclei en este equipo para habilitar la auditoría defensiva:"
                                  : "Install Nuclei on this host to enable defensive audits:"}
                              </p>
                              <p className="font-mono text-muted-foreground truncate">
                                {installHintFor("nuclei")}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs"
                                onClick={() => copyText(installHintFor("nuclei"))}
                              >
                                <Copy className="h-3 w-3 mr-1" />
                                {isEs ? "Copiar" : "Copy"}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() => refetchStatus()}
                              >
                                <RefreshCw className="h-3 w-3 mr-1" />
                                {isEs ? "Revalidar" : "Recheck"}
                              </Button>
                            </div>
                          </div>
                        )}

                        <div
                          aria-disabled={!nucleiAvailable}
                          className={`grid grid-cols-1 md:grid-cols-12 gap-3 items-end transition-opacity duration-150 ${
                            !nucleiAvailable ? "opacity-40 pointer-events-none select-none" : ""
                          }`}
                        >
                          <div className="md:col-span-5 space-y-1.5">
                            <Label htmlFor="nuclei-target">{isEs ? "URL objetivo (HTTP/HTTPS)" : "Target URL (HTTP/HTTPS)"}</Label>
                            <Input
                              id="nuclei-target"
                              value={nucleiTarget}
                              onChange={(e) => setNucleiTarget(e.target.value)}
                              placeholder="https://mi-servicio.local"
                              className="font-mono text-sm"
                              disabled={!nucleiAvailable || runningNuclei}
                            />
                          </div>

                          <div className="md:col-span-4 space-y-1.5">
                            <Label>{isEs ? "Perfil de plantillas" : "Template profile"}</Label>
                            <Select
                              value={nucleiProfile}
                              onValueChange={(v) => setNucleiProfile(v as NucleiProfile)}
                              disabled={!nucleiAvailable || runningNuclei}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="headers-tls">
                                  {isEs ? "Cabeceras HTTP y TLS/SSL" : "HTTP Headers & TLS/SSL"}
                                </SelectItem>
                                <SelectItem value="tech-detect">
                                  {isEs ? "Detección de tecnologías" : "Technology detection"}
                                </SelectItem>
                                <SelectItem value="misconfig">
                                  {isEs ? "Malas configuraciones y exposición" : "Misconfigurations & exposure"}
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="md:col-span-3">
                            <Button
                              onClick={handleRunNuclei}
                              disabled={!nucleiAvailable || runningNuclei}
                              className="w-full"
                            >
                              {runningNuclei ? (
                                <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                              ) : (
                                <Play className="h-4 w-4 mr-2" />
                              )}
                              {runningNuclei
                                ? isEs ? "Auditando..." : "Auditing..."
                                : isEs ? "Ejecutar Nuclei" : "Run Nuclei"}
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {nucleiResult && (
                      <Card>
                        <CardHeader className="pb-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <CardTitle className="text-base">{nucleiResult.summary}</CardTitle>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className={severityBadgeClass("critical")}>
                                C: {nucleiResult.severity_counts.critical}
                              </Badge>
                              <Badge variant="outline" className={severityBadgeClass("high")}>
                                H: {nucleiResult.severity_counts.high}
                              </Badge>
                              <Badge variant="outline" className={severityBadgeClass("medium")}>
                                M: {nucleiResult.severity_counts.medium}
                              </Badge>
                              <Badge variant="outline" className={severityBadgeClass("low")}>
                                L: {nucleiResult.severity_counts.low}
                              </Badge>
                              <Badge variant="outline" className={severityBadgeClass("info")}>
                                I: {nucleiResult.severity_counts.info}
                              </Badge>
                              <Badge variant="outline" className="font-mono">
                                {(nucleiResult.duration_ms / 1000).toFixed(1)}s
                              </Badge>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          {nucleiResult.error && (
                            <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
                              {nucleiResult.error}
                            </div>
                          )}
                          {nucleiResult.warning && (
                            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                              {nucleiResult.warning}
                            </div>
                          )}

                          {nucleiResult.findings.length === 0 && !nucleiResult.error ? (
                            <p className="text-sm text-muted-foreground">
                              {isEs
                                ? "No se reportaron hallazgos para este perfil defensivo."
                                : "No findings reported for this defensive profile."}
                            </p>
                          ) : (
                            <div className="space-y-2.5">
                              {nucleiResult.findings.map((f, idx) => (
                                <div
                                  key={`${f.template_id}-${idx}`}
                                  className="rounded-md border border-border p-3 bg-card/60 space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <Badge variant="outline" className={`uppercase font-mono text-[11px] ${severityBadgeClass(f.severity)}`}>
                                        {f.severity}
                                      </Badge>
                                      <span className="font-medium text-sm">{f.name}</span>
                                      <span className="font-mono text-xs text-muted-foreground">
                                        ({f.template_id})
                                      </span>
                                    </div>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs"
                                      onClick={() => handleCreateIncidentFromFinding(f, nucleiResult.target)}
                                    >
                                      <ShieldAlert className="h-3.5 w-3.5 mr-1" />
                                      {isEs ? "Escalar incidente" : "Create incident"}
                                    </Button>
                                  </div>

                                  <p className="font-mono text-xs text-muted-foreground break-all">
                                    {f.matched_at}
                                  </p>
                                  {f.description && (
                                    <p className="text-xs text-muted-foreground">{f.description}</p>
                                  )}
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                    {f.cve_ids?.map((cve) => (
                                      <Badge key={cve} variant="destructive" className="font-mono text-[10px]">
                                        {cve}
                                      </Badge>
                                    ))}
                                    {f.tags?.slice(0, 6).map((tag) => (
                                      <Badge key={tag} variant="secondary" className="font-mono text-[10px]">
                                        {tag}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>

                  {/* ==================== PROMETHEUS + BLACKBOX TAB ==================== */}
                  <TabsContent value="prometheus" className="space-y-4">
                    {/* Connection Config — always active so user can point to any endpoint */}
                    <Card>
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base flex items-center gap-2">
                          <Database className="h-4 w-4 text-[hsl(var(--clay))]" />
                          {isEs ? "Conexión Prometheus y Blackbox Exporter" : "Prometheus & Blackbox Exporter Connection"}
                        </CardTitle>
                        <CardDescription>
                          {isEs
                            ? "Consulta targets, métricas PromQL y sondas Blackbox en modo solo lectura (sin tokens de sensor)."
                            : "Query active targets, PromQL metrics, and Blackbox probes in read-only mode (zero sensor tokens)."}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                          <div className="md:col-span-5 space-y-1.5">
                            <Label htmlFor="prom-url">Prometheus URL</Label>
                            <Input
                              id="prom-url"
                              value={promUrl}
                              onChange={(e) => setPromUrl(e.target.value)}
                              placeholder="http://127.0.0.1:9090"
                              className="font-mono text-sm"
                            />
                          </div>
                          <div className="md:col-span-4 space-y-1.5">
                            <Label htmlFor="bb-url">Blackbox Exporter URL</Label>
                            <Input
                              id="bb-url"
                              value={blackboxUrl}
                              onChange={(e) => setBlackboxUrl(e.target.value)}
                              placeholder="http://127.0.0.1:9115"
                              className="font-mono text-sm"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <Button onClick={handleRefreshPrometheus} disabled={loadingPromOverview} className="w-full">
                              <RefreshCw className={`h-4 w-4 mr-2 ${loadingPromOverview ? "animate-spin" : ""}`} />
                              {isEs ? "Conectar / Targets" : "Connect / Targets"}
                            </Button>
                          </div>
                        </div>

                        {!promCardReady && (
                          <div className="rounded-md border border-dashed border-border bg-muted/40 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-muted-foreground truncate">
                              {installHintFor("prometheus")}
                            </span>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 text-[11px] shrink-0"
                              onClick={() => copyText(installHintFor("prometheus"))}
                            >
                              <Copy className="h-3 w-3 mr-1" />
                              {isEs ? "Copiar" : "Copy"}
                            </Button>
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Targets Overview */}
                    {promOverview && (
                      <Card className={!promOverview.reachable ? "opacity-60 border-dashed" : ""}>
                        <CardHeader className="pb-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <CardTitle className="text-base">
                              {isEs ? "Targets Activos en Prometheus" : "Active Prometheus Targets"}
                            </CardTitle>
                            <Badge
                              variant="outline"
                              className={
                                promOverview.reachable
                                  ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30 font-mono"
                                  : "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/30 font-mono"
                              }
                            >
                              {promOverview.reachable
                                ? `${promOverview.up_targets} UP / ${promOverview.down_targets} DOWN`
                                : isEs ? "Sin conexión" : "Unreachable"}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent>
                          {promOverview.error ? (
                            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                              {promOverview.error}
                            </div>
                          ) : promOverview.targets.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              {isEs ? "Prometheus está en línea pero sin targets activos." : "Prometheus is online with no active targets."}
                            </p>
                          ) : (
                            <div className="overflow-x-auto rounded-md border border-border">
                              <table className="w-full text-sm">
                                <thead className="bg-muted/50 text-xs text-muted-foreground">
                                  <tr>
                                    <th className="text-left px-3 py-2 font-medium">Job</th>
                                    <th className="text-left px-3 py-2 font-medium">{isEs ? "Instancia" : "Instance"}</th>
                                    <th className="text-left px-3 py-2 font-medium">{isEs ? "Salud" : "Health"}</th>
                                    <th className="text-left px-3 py-2 font-medium">Scrape (ms)</th>
                                    <th className="text-left px-3 py-2 font-medium">{isEs ? "Último error" : "Last error"}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                  {promOverview.targets.map((t, idx) => (
                                    <tr key={`${t.job}-${t.instance}-${idx}`} className="hover:bg-muted/30">
                                      <td className="px-3 py-2 font-mono text-xs font-medium">{t.job || "—"}</td>
                                      <td className="px-3 py-2 font-mono text-xs">{t.instance || t.scrape_url}</td>
                                      <td className="px-3 py-2">
                                        <Badge
                                          variant="outline"
                                          className={
                                            t.health === "up"
                                              ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30 font-mono text-xs uppercase"
                                              : "bg-red-600/15 text-red-700 dark:text-red-300 border-red-600/35 font-mono text-xs uppercase"
                                          }
                                        >
                                          {t.health}
                                        </Badge>
                                      </td>
                                      <td className="px-3 py-2 font-mono text-xs">{t.last_scrape_duration_ms} ms</td>
                                      <td className="px-3 py-2 text-xs text-muted-foreground max-w-xs truncate" title={t.last_error}>
                                        {t.last_error || "—"}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    )}

                    {/* PromQL Explorer — faded while Prometheus is unreachable */}
                    <Card className={!promReachable ? "border-dashed bg-muted/15" : ""}>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <CardTitle className="text-base flex items-center gap-2">
                            <Terminal className="h-4 w-4 text-[hsl(var(--clay))]" />
                            {isEs ? "Consultas PromQL (Solo Lectura)" : "PromQL Explorer (Read-Only)"}
                          </CardTitle>
                          {!promReachable && (
                            <Badge variant="outline" className="font-mono text-[11px] bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/30">
                              {isEs ? "Prometheus sin conexión" : "Prometheus offline"}
                            </Badge>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent
                        aria-disabled={!promReachable}
                        className={`space-y-4 transition-opacity duration-150 ${
                          !promReachable ? "opacity-40 pointer-events-none select-none" : ""
                        }`}
                      >
                        <div className="flex flex-wrap gap-1.5">
                          {PROM_PRESETS.map((p) => (
                            <Button
                              key={p.id}
                              size="sm"
                              variant={promPreset === p.id ? "default" : "outline"}
                              className="h-7 text-xs"
                              disabled={!promReachable || runningPromQuery}
                              onClick={() => {
                                setPromPreset(p.id);
                                setPromQueryExpr(p.expr);
                                handleRunPromQuery(p.id, p.expr, false);
                              }}
                            >
                              {isEs ? p.es : p.en}
                            </Button>
                          ))}
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <Input
                            value={promQueryExpr}
                            onChange={(e) => {
                              setPromPreset("custom");
                              setPromQueryExpr(e.target.value);
                            }}
                            placeholder="up"
                            className="font-mono text-sm flex-1"
                            disabled={!promReachable || runningPromQuery}
                          />
                          <Button
                            onClick={() => handleRunPromQuery("custom", promQueryExpr, true)}
                            disabled={!promReachable || runningPromQuery}
                          >
                            {runningPromQuery ? (
                              <RefreshCw className="h-4 w-4 mr-1.5 animate-spin" />
                            ) : (
                              <Play className="h-4 w-4 mr-1.5" />
                            )}
                            {isEs ? "Consultar" : "Query"}
                          </Button>
                        </div>

                        {promQueryResult && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span>{promQueryResult.summary}</span>
                              <span className="font-mono">{promQueryResult.duration_ms} ms</span>
                            </div>
                            {promQueryResult.error ? (
                              <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                                {promQueryResult.error}
                              </div>
                            ) : promQueryResult.series.length > 0 ? (
                              <div className="overflow-x-auto rounded-md border border-border max-h-72">
                                <table className="w-full text-xs">
                                  <thead className="bg-muted/50 text-muted-foreground sticky top-0">
                                    <tr>
                                      <th className="text-left px-3 py-2 font-medium">Job</th>
                                      <th className="text-left px-3 py-2 font-medium">{isEs ? "Instancia" : "Instance"}</th>
                                      <th className="text-left px-3 py-2 font-medium">{isEs ? "Etiquetas" : "Labels"}</th>
                                      <th className="text-right px-3 py-2 font-medium">{isEs ? "Valor" : "Value"}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-border font-mono">
                                    {promQueryResult.series.map((s, idx) => (
                                      <tr key={idx} className="hover:bg-muted/30">
                                        <td className="px-3 py-1.5">{s.job || "—"}</td>
                                        <td className="px-3 py-1.5">{s.instance || "—"}</td>
                                        <td className="px-3 py-1.5 text-muted-foreground truncate max-w-md">
                                          {Object.entries(s.metric || {})
                                            .filter(([k]) => k !== "__name__" && k !== "job" && k !== "instance")
                                            .map(([k, v]) => `${k}="${v}"`)
                                            .join(", ") || "—"}
                                        </td>
                                        <td className="px-3 py-1.5 text-right font-semibold">{s.formatted_value}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground">
                                {isEs ? "Sin series devueltas para esta expresión." : "No series returned for this expression."}
                              </p>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Direct Blackbox Exporter Probe — faded while Blackbox is unreachable */}
                    <Card className={!blackboxReachable ? "border-dashed bg-muted/15" : ""}>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            <CardTitle className="text-base flex items-center gap-2">
                              <ExternalLink className="h-4 w-4 text-[hsl(var(--clay))]" />
                              {isEs ? "Sonda Directa Blackbox Exporter (:9115/probe)" : "Direct Blackbox Exporter Probe (:9115/probe)"}
                            </CardTitle>
                            <CardDescription>
                              {isEs
                                ? "Contrasta cualquier endpoint de tu red inmediatamente con Blackbox Exporter sin editar prometheus.yml."
                                : "Cross-check any network endpoint immediately via Blackbox Exporter without editing prometheus.yml."}
                            </CardDescription>
                          </div>
                          {!blackboxReachable && (
                            <Badge variant="outline" className="font-mono text-[11px] bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/30">
                              {isEs ? "Blackbox sin conexión" : "Blackbox offline"}
                            </Badge>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent
                        aria-disabled={!blackboxReachable}
                        className={`space-y-4 transition-opacity duration-150 ${
                          !blackboxReachable ? "opacity-40 pointer-events-none select-none" : ""
                        }`}
                      >
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                          <div className="md:col-span-6 space-y-1.5">
                            <Label htmlFor="bb-target">{isEs ? "Endpoint objetivo" : "Target endpoint"}</Label>
                            <Input
                              id="bb-target"
                              value={bbTarget}
                              onChange={(e) => setBbTarget(e.target.value)}
                              placeholder="http://127.0.0.1:8090"
                              className="font-mono text-sm"
                              disabled={!blackboxReachable || runningBlackbox}
                            />
                          </div>
                          <div className="md:col-span-3 space-y-1.5">
                            <Label>{isEs ? "Módulo Blackbox" : "Blackbox module"}</Label>
                            <Select
                              value={bbModule}
                              onValueChange={(v) => setBbModule(v as "http_2xx" | "tcp_connect" | "icmp")}
                              disabled={!blackboxReachable || runningBlackbox}
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="http_2xx">http_2xx (HTTP/HTTPS)</SelectItem>
                                <SelectItem value="tcp_connect">tcp_connect (TCP)</SelectItem>
                                <SelectItem value="icmp">icmp (Ping)</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="md:col-span-3">
                            <Button
                              onClick={handleRunBlackboxProbe}
                              disabled={!blackboxReachable || runningBlackbox}
                              className="w-full"
                            >
                              {runningBlackbox ? (
                                <RefreshCw className="h-4 w-4 mr-1.5 animate-spin" />
                              ) : (
                                <Play className="h-4 w-4 mr-1.5" />
                              )}
                              {isEs ? "Sondear" : "Probe"}
                            </Button>
                          </div>
                        </div>

                        {blackboxResult && (
                          <div className="space-y-3">
                            {blackboxResult.error ? (
                              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                                {blackboxResult.error}
                              </div>
                            ) : (
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div className="rounded-md border border-border p-3">
                                  <p className="text-xs text-muted-foreground">probe_success</p>
                                  <p className={`text-lg font-mono font-semibold ${blackboxResult.success ? "text-emerald-600" : "text-red-600"}`}>
                                    {blackboxResult.success ? "UP (1)" : "FAIL (0)"}
                                  </p>
                                </div>
                                <div className="rounded-md border border-border p-3">
                                  <p className="text-xs text-muted-foreground">{isEs ? "Duración" : "Duration"}</p>
                                  <p className="text-lg font-mono font-semibold">{blackboxResult.duration_ms} ms</p>
                                </div>
                                <div className="rounded-md border border-border p-3">
                                  <p className="text-xs text-muted-foreground">HTTP Status</p>
                                  <p className="text-lg font-mono font-semibold">
                                    {blackboxResult.http_status_code || "—"}
                                  </p>
                                </div>
                                <div className="rounded-md border border-border p-3">
                                  <p className="text-xs text-muted-foreground">{isEs ? "SSL Restante" : "SSL Remaining"}</p>
                                  <p className="text-lg font-mono font-semibold">
                                    {blackboxResult.ssl_days_left != null
                                      ? `${blackboxResult.ssl_days_left}d`
                                      : "—"}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  {/* ==================== HISTORY TAB ==================== */}
                  <TabsContent value="history" className="space-y-4">
                    <Card>
                      <CardHeader className="pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <CardTitle className="text-base">
                            {isEs ? "Historial de Ejecuciones" : "Execution History"}
                          </CardTitle>
                          <div className="flex items-center gap-1.5">
                            {(["", "nmap", "nuclei", "prometheus"] as const).map((f) => (
                              <Button
                                key={f || "all"}
                                size="sm"
                                variant={historyFilter === f ? "default" : "outline"}
                                className="h-7 text-xs capitalize"
                                onClick={() => setHistoryFilter(f)}
                              >
                                {f || (isEs ? "Todos" : "All")}
                              </Button>
                            ))}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {historyItems.length === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            {isEs
                              ? "Aún no hay ejecuciones registradas en el historial."
                              : "No executions recorded in history yet."}
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {historyItems.map((item) => (
                              <div
                                key={item.id}
                                onClick={() =>
                                  setSelectedHistoryItem(selectedHistoryItem?.id === item.id ? null : item)
                                }
                                className="rounded-md border border-border p-3 hover:bg-muted/30 cursor-pointer transition-colors"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Badge variant="outline" className="uppercase font-mono text-[11px]">
                                      {item.tool}
                                    </Badge>
                                    <Badge
                                      variant="outline"
                                      className={
                                        item.status === "ok"
                                          ? "bg-emerald-700/10 text-emerald-700 dark:text-emerald-300 border-emerald-700/30 font-mono text-[11px]"
                                          : item.status === "warning"
                                          ? "bg-amber-700/10 text-amber-700 dark:text-amber-300 border-amber-700/30 font-mono text-[11px]"
                                          : "bg-red-600/15 text-red-700 dark:text-red-300 border-red-600/35 font-mono text-[11px]"
                                      }
                                    >
                                      {item.status}
                                    </Badge>
                                    <span className="font-mono text-xs font-medium">{item.target}</span>
                                    <span className="text-xs text-muted-foreground">({item.profile})</span>
                                  </div>
                                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                    <span className="font-mono">{item.duration_ms} ms</span>
                                    <span>{item.created?.slice(0, 16)}</span>
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleDeleteHistory(item.id);
                                        }}
                                        className="text-muted-foreground hover:text-destructive"
                                        title={isEs ? "Eliminar registro" : "Delete record"}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="text-xs text-muted-foreground mt-1">{item.summary}</p>
                                {selectedHistoryItem?.id === item.id && item.result && (
                                  <pre className="mt-2 p-2.5 rounded bg-muted/60 text-[11px] font-mono overflow-x-auto max-h-64">
                                    {JSON.stringify(item.result, null, 2)}
                                  </pre>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TabsContent>
                </Tabs>
              </section>
              )}

              {/* ================================================================= */}
              {/* SECTION 2: KEY / TOKEN TOOLS (IN PROGRESS — COMING SOON)          */}
              {/* ================================================================= */}
              {activeSection === "token" && (
              <section id="token-modules-section" className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 border-b border-border pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <KeyRound className="h-4 w-4 text-[hsl(var(--clay))]" />
                      <h2 className="text-lg font-display font-medium tracking-tight">
                        {isEs ? "Herramientas por Key o Token" : "Key & Token Integrations"}
                      </h2>
                      <Badge
                        variant="outline"
                        className="font-mono text-[11px] bg-[hsl(var(--clay))]/10 text-[hsl(var(--clay))] border-[hsl(var(--clay))]/35"
                      >
                        {isEs ? "En progreso" : "In progress"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {isEs
                        ? "Sensores remotos, motores IDS y agregadores de logs autenticados mediante Sensor Key o API Token."
                        : "Remote sensors, IDS engines, and log aggregators authenticated via Sensor Key or API Token."}
                    </p>
                  </div>
                </div>

                {/* Coming Soon Banner */}
                <div className="rounded-lg border border-dashed border-[hsl(var(--clay))]/45 bg-[hsl(var(--clay))]/[0.06] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 rounded-md border border-[hsl(var(--clay))]/30 bg-background/80 p-2 shrink-0">
                      <Sparkles className="h-4 w-4 text-[hsl(var(--clay))]" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold tracking-tight">
                          {isEs ? "Próximamente — Módulos por Clave de Sensor y API Token" : "Coming Soon — Sensor Key & API Token Modules"}
                        </span>
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px] uppercase tracking-wider border-[hsl(var(--clay))]/40 text-[hsl(var(--clay))]"
                        >
                          {isEs ? "En desarrollo" : "Under development"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground max-w-3xl">
                        {isEs
                          ? "Esta sección está actualmente en progreso. Permitirá generar y vincular claves de sensor (Sensor Keys / API Tokens) para recibir alertas IDS de Snort 3 y Suricata, correlacionar logs desde Grafana Loki y conectar agentes de CrowdSec o Wazuh."
                          : "This section is currently in progress. It will let you generate and bind Sensor Keys / API Tokens to ingest Snort 3 and Suricata IDS alerts, correlate Grafana Loki logs, and connect CrowdSec or Wazuh agents."}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Dimmed Preview Cards for Upcoming Key/Token Tools */}
                <div
                  aria-disabled="true"
                  className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 opacity-55 saturate-50 select-none"
                >
                  {UPCOMING_TOKEN_MODULES.map((mod) => {
                    const Icon = mod.icon;
                    return (
                      <Card key={mod.id} className="border-dashed bg-muted/20">
                        <CardHeader className="pb-2">
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle className="text-sm flex items-center gap-2">
                              <Icon className="h-4 w-4 text-muted-foreground" />
                              {mod.name}
                            </CardTitle>
                            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
                              {isEs ? "Próximamente" : "Soon"}
                            </Badge>
                          </div>
                          <CardDescription className="text-xs">
                            {isEs ? mod.descEs : mod.descEn}
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-1">
                          <div className="flex items-center justify-between gap-2 rounded border border-dashed border-border bg-background/50 px-2.5 py-1.5 text-[11px] font-mono text-muted-foreground">
                            <span className="flex items-center gap-1.5 truncate">
                              <KeyRound className="h-3 w-3 shrink-0" />
                              {isEs ? mod.authTypeEs : mod.authTypeEn}
                            </span>
                            <Lock className="h-3 w-3 shrink-0 opacity-70" />
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

export default SecurityTools;
