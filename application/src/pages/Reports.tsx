import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  LineChart as LineChartIcon,
  Lock,
  RefreshCw,
  Search,
  Server as ServerIcon,
  ShieldAlert,
} from "lucide-react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Header } from "@/components/dashboard/Header";
import { useLanguage } from "@/contexts/LanguageContext";
import { authService } from "@/services/authService";
import { getCategoryLabel, getHealthBadge } from "@/services/assetService";
import {
  ReportRange,
  ReportStatusFilter,
  exportExecutiveCSV,
  exportExecutiveJSON,
  exportExecutivePDF,
  generateExecutiveReport,
  toIncidentBucket,
  toSSLBucket,
} from "@/services/reportsService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

const Reports: React.FC = () => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { toast } = useToast();
  const isEs = language !== "en";
  const currentUser = authService.getCurrentUser();

  const [range, setRange] = useState<ReportRange>("24h");
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>("all");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  const handleLogout = () => {
    authService.logout();
    navigate("/login");
  };

  const {
    data: snapshot,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["executive-report", range, language],
    queryFn: () => generateExecutiveReport(range, language),
    refetchInterval: 60000,
  });

  const q = search.trim().toLowerCase();

  const filteredServices = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.serviceRows.filter((r) => {
      if (statusFilter !== "all" && r.statusBucket !== statusFilter) return false;
      if (!q) return true;
      return (
        r.service.name.toLowerCase().includes(q) ||
        (r.service.url || "").toLowerCase().includes(q) ||
        (r.service.host || "").toLowerCase().includes(q) ||
        (r.service.domain || "").toLowerCase().includes(q)
      );
    });
  }, [snapshot, statusFilter, q]);

  const filteredAssets = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.assetRows.filter((r) => {
      if (statusFilter !== "all" && r.statusBucket !== statusFilter) return false;
      if (!q) return true;
      return (
        r.asset.name.toLowerCase().includes(q) ||
        (r.asset.asset_tag || "").toLowerCase().includes(q) ||
        (r.asset.ip_address || "").toLowerCase().includes(q) ||
        (r.asset.branch || "").toLowerCase().includes(q)
      );
    });
  }, [snapshot, statusFilter, q]);

  const filteredServers = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.serverRows.filter((r) => {
      if (statusFilter !== "all" && r.statusBucket !== statusFilter) return false;
      if (!q) return true;
      return (
        r.server.name.toLowerCase().includes(q) ||
        (r.server.ip_address || "").toLowerCase().includes(q) ||
        (r.server.hostname || "").toLowerCase().includes(q)
      );
    });
  }, [snapshot, statusFilter, q]);

  const filteredSSL = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.sslCertificates.filter((c) => {
      if (statusFilter !== "all" && toSSLBucket(c.status) !== statusFilter) return false;
      if (!q) return true;
      return (
        c.domain.toLowerCase().includes(q) ||
        (c.issuer_cn || "").toLowerCase().includes(q) ||
        (c.resolved_ip || "").toLowerCase().includes(q)
      );
    });
  }, [snapshot, statusFilter, q]);

  const filteredIncidents = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.incidents.filter((i) => {
      if (statusFilter !== "all" && toIncidentBucket(i.status) !== statusFilter) return false;
      if (!q) return true;
      return (
        (i.title || "").toLowerCase().includes(q) ||
        (i.affected_systems || "").toLowerCase().includes(q)
      );
    });
  }, [snapshot, statusFilter, q]);

  const filteredAIDiagnoses = useMemo(() => {
    if (!snapshot?.aiDiagnoses) return [];
    return snapshot.aiDiagnoses.filter((d) => {
      const bucket =
        d.severity === "critical"
          ? "critical"
          : d.severity === "high" || d.severity === "medium"
          ? "degraded"
          : "healthy";
      if (statusFilter !== "all" && bucket !== statusFilter) return false;
      if (!q) return true;
      return (
        (d.target_name || "").toLowerCase().includes(q) ||
        (d.ip_address || "").toLowerCase().includes(q) ||
        (d.probable_root_cause || "").toLowerCase().includes(q) ||
        (d.summary || "").toLowerCase().includes(q)
      );
    });
  }, [snapshot, statusFilter, q]);

  const handleExport = (format: "pdf" | "csv" | "json") => {
    if (!snapshot) return;
    try {
      let filename = "";
      if (format === "pdf") {
        filename = exportExecutivePDF(snapshot, language);
      } else if (format === "csv") {
        filename = exportExecutiveCSV(snapshot, language);
      } else {
        filename = exportExecutiveJSON(snapshot);
      }
      toast({
        title: isEs ? "Reporte generado" : "Report generated",
        description: isEs
          ? `Archivo descargado: ${filename}`
          : `Downloaded file: ${filename}`,
      });
    } catch (err) {
      toast({
        title: isEs ? "Error al exportar" : "Export failed",
        description: err instanceof Error ? err.message : "Error",
        variant: "destructive",
      });
    }
  };

  const k = snapshot?.kpis;

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar />
      <div className="flex flex-col flex-1 min-w-0">
        <Header currentUser={currentUser} onLogout={handleLogout} />

        <main className="flex-1 overflow-auto cyber-grid-bg p-5 lg:p-7 space-y-6">
          {/* Header & Export Toolbar */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-display font-medium tracking-tight flex items-center gap-2.5">
                  <LineChartIcon className="h-5 w-5 text-[hsl(var(--clay))]" />
                  {isEs ? "Centro de Reportes y Auditoría" : "Reports & Telemetry Audit"}
                </h1>
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] border-border text-muted-foreground bg-secondary"
                >
                  CEJJAS Monitor
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                {isEs
                  ? "Consolidado real de disponibilidad, latencias, activos TI, servidores, certificados SSL e incidentes con exportación PDF, CSV y JSON."
                  : "Live aggregated availability, latency, IT assets, servers, SSL certificates and incidents with PDF, CSV and JSON exports."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isFetching}
                className="gap-1.5"
              >
                <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
                {isEs ? "Actualizar" : "Refresh"}
              </Button>
              <Button
                size="sm"
                onClick={() => handleExport("pdf")}
                disabled={!snapshot}
                className="gap-1.5 editorial-cta bg-primary text-primary-foreground font-medium hover:bg-primary/90"
              >
                <FileText className="h-4 w-4" />
                {isEs ? "Exportar PDF" : "Export PDF"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExport("csv")}
                disabled={!snapshot}
                className="gap-1.5"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleExport("json")}
                disabled={!snapshot}
                className="gap-1.5"
              >
                <FileJson className="h-4 w-4 text-[hsl(var(--clay))]" />
                JSON
              </Button>
            </div>
          </div>

          {/* Filter Strip */}
          <Card className="cyber-panel border-border/70">
            <CardContent className="p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
              <div className="relative flex-1">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isEs
                      ? "Filtrar por servicio, activo, IP, servidor o dominio SSL..."
                      : "Filter by service, asset, IP, server or SSL domain..."
                  }
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Select value={range} onValueChange={(v) => setRange(v as ReportRange)}>
                  <SelectTrigger className="w-[155px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="24h">{isEs ? "Últimas 24 horas" : "Last 24 hours"}</SelectItem>
                    <SelectItem value="7d">{isEs ? "Últimos 7 días" : "Last 7 days"}</SelectItem>
                    <SelectItem value="30d">{isEs ? "Últimos 30 días" : "Last 30 days"}</SelectItem>
                    <SelectItem value="all">{isEs ? "Todo el historial" : "All history"}</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as ReportStatusFilter)}
                >
                  <SelectTrigger className="w-[165px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{isEs ? "Todos los estados" : "All statuses"}</SelectItem>
                    <SelectItem value="healthy">{isEs ? "Operativos / Válidos" : "Healthy / Valid"}</SelectItem>
                    <SelectItem value="degraded">{isEs ? "Lentos / Alerta" : "Degraded / Warning"}</SelectItem>
                    <SelectItem value="critical">{isEs ? "Caídos / Críticos" : "Down / Critical"}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* KPI Cards */}
          {isLoading || !k ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <Card key={i} className="cyber-panel h-28 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Card className="cyber-panel border-cyan-500/25">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono uppercase text-muted-foreground">
                      {isEs ? "Disponibilidad Global" : "Global Availability"}
                    </span>
                    <Activity className="h-4 w-4 text-cyan-400" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-display font-bold text-cyan-400">
                      {k.globalAvailabilityPct}%
                    </span>
                    <span className="text-xs text-muted-foreground font-mono">
                      {k.avgLatencyMs} ms {isEs ? "prom." : "avg"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {k.servicesUp}/{k.totalServices} {isEs ? "servicios UP" : "services UP"} •{" "}
                    {k.totalChecksInRange} {isEs ? "sondeos" : "checks"}
                  </p>
                </CardContent>
              </Card>

              <Card className="cyber-panel border-emerald-500/25">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono uppercase text-muted-foreground">
                      {isEs ? "Activos y Servidores" : "Assets & Servers"}
                    </span>
                    <Cpu className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-display font-bold text-emerald-400">
                      {k.assetsUp + k.serversUp}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      / {k.totalAssets + k.totalServers} {isEs ? "operativos" : "healthy"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {k.assetsLow} {isEs ? "degradados" : "degraded"} • {k.assetsDown}{" "}
                    {isEs ? "caídos" : "down"}
                  </p>
                </CardContent>
              </Card>

              <Card className="cyber-panel border-amber-500/25">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono uppercase text-muted-foreground">
                      {isEs ? "Certificados SSL" : "SSL Certificates"}
                    </span>
                    <Lock className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-display font-bold text-amber-400">
                      {k.sslValid}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      / {k.sslTotal} {isEs ? "válidos" : "valid"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {k.sslAtRisk} {isEs ? "requieren atención" : "require attention"}
                  </p>
                </CardContent>
              </Card>

              <Card className="cyber-panel border-rose-500/25">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono uppercase text-muted-foreground">
                      {isEs ? "Incidentes y Ventanas" : "Incidents & Windows"}
                    </span>
                    <ShieldAlert className="h-4 w-4 text-rose-400" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-display font-bold text-rose-400">
                      {k.incidentsOpen}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {isEs ? "abiertos" : "open"} / {k.incidentsTotal} total
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {k.maintenanceActive} {isEs ? "mantenimientos activos" : "active maintenances"}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Main Report Tabs */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <TabsList className="flex flex-wrap h-auto gap-1 bg-card/70 border border-border p-1">
              <TabsTrigger value="overview">
                {isEs ? "Resumen Ejecutivo" : "Executive Overview"}
              </TabsTrigger>
              <TabsTrigger value="services">
                {isEs ? "Servicios" : "Services"} ({filteredServices.length})
              </TabsTrigger>
              <TabsTrigger value="assets">
                {isEs ? "Activos y Servidores" : "Assets & Servers"} (
                {filteredAssets.length + filteredServers.length})
              </TabsTrigger>
              <TabsTrigger value="ssl">
                SSL &amp; {isEs ? "Incidentes" : "Incidents"} (
                {filteredSSL.length + filteredIncidents.length})
              </TabsTrigger>
              <TabsTrigger value="ai">
                {isEs ? "Diagnósticos IA" : "AI Diagnoses"} ({filteredAIDiagnoses.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <Card className="cyber-panel">
                <CardHeader>
                  <CardTitle className="text-base font-display flex items-center gap-2">
                    <Download className="h-4 w-4 text-cyan-400" />
                    {isEs
                      ? "Comparativa de Latencia Promedio y Pico por Servicio (ms)"
                      : "Average & Peak Service Latency Comparison (ms)"}
                  </CardTitle>
                  <CardDescription>
                    {isEs
                      ? "Top 12 endpoints ordenados por latencia media dentro de la ventana seleccionada."
                      : "Top 12 endpoints ordered by mean latency in the selected window."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-[310px]">
                  {snapshot && snapshot.latencySeries.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={snapshot.latencySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: "currentColor" }}
                          interval={0}
                          angle={-15}
                          textAnchor="end"
                          height={55}
                        />
                        <YAxis tick={{ fontSize: 11, fill: "currentColor" }} unit="ms" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#0b1224",
                            borderColor: "rgba(0,229,255,0.3)",
                            borderRadius: 8,
                            color: "#e2e8f0",
                          }}
                        />
                        <Bar
                          dataKey="avgMs"
                          name={isEs ? "Latencia Promedio (ms)" : "Avg Latency (ms)"}
                          fill="#00E5FF"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="maxMs"
                          name={isEs ? "Pico Máximo (ms)" : "Peak Max (ms)"}
                          fill="#8B5CF6"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                      {isEs
                        ? "Sin registros de latencia en el rango seleccionado."
                        : "No latency telemetry recorded in the selected window."}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="services">
              <Card className="cyber-panel overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase font-mono text-muted-foreground border-b border-border">
                      <tr>
                        <th className="text-left p-3">{isEs ? "Servicio" : "Service"}</th>
                        <th className="text-left p-3">{isEs ? "Tipo" : "Type"}</th>
                        <th className="text-left p-3">{isEs ? "Destino" : "Target"}</th>
                        <th className="text-left p-3">{isEs ? "Estado" : "Status"}</th>
                        <th className="text-right p-3">{isEs ? "Disponibilidad" : "Uptime"}</th>
                        <th className="text-right p-3">{isEs ? "Latencia Prom." : "Avg Latency"}</th>
                        <th className="text-right p-3">{isEs ? "Muestras" : "Samples"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredServices.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-muted-foreground">
                            {isEs ? "Sin servicios que coincidan." : "No matching services."}
                          </td>
                        </tr>
                      ) : (
                        filteredServices.map(({ service, availabilityPct, avgLatencyMs, samplesInRange }) => (
                          <tr key={service.id} className="hover:bg-muted/20">
                            <td className="p-3 font-medium">{service.name}</td>
                            <td className="p-3 font-mono text-xs uppercase">{service.type}</td>
                            <td className="p-3 font-mono text-xs text-muted-foreground truncate max-w-[260px]">
                              {service.url || service.host || service.domain || "-"}
                            </td>
                            <td className="p-3">
                              <Badge
                                variant="outline"
                                className={
                                  service.status === "up"
                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/35"
                                    : service.status === "warning"
                                      ? "bg-amber-500/15 text-amber-400 border-amber-500/35"
                                      : service.status === "down"
                                        ? "bg-rose-500/15 text-rose-400 border-rose-500/35"
                                        : "bg-indigo-500/15 text-indigo-300 border-indigo-500/35"
                                }
                              >
                                {service.status.toUpperCase()}
                              </Badge>
                            </td>
                            <td className="p-3 text-right font-mono">{availabilityPct}%</td>
                            <td className="p-3 text-right font-mono">{avgLatencyMs} ms</td>
                            <td className="p-3 text-right font-mono text-muted-foreground">
                              {samplesInRange}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>

            <TabsContent value="assets" className="space-y-4">
              <Card className="cyber-panel overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-display">
                    {isEs ? "Inventario de Activos Evaluados" : "Evaluated IT Assets"}
                  </CardTitle>
                </CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase font-mono text-muted-foreground border-b border-border">
                      <tr>
                        <th className="text-left p-3">Tag</th>
                        <th className="text-left p-3">{isEs ? "Activo" : "Asset"}</th>
                        <th className="text-left p-3">{isEs ? "Categoría" : "Category"}</th>
                        <th className="text-left p-3">IP</th>
                        <th className="text-left p-3">{isEs ? "Estado" : "Health"}</th>
                        <th className="text-left p-3">{isEs ? "Diagnóstico" : "Diagnostics"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredAssets.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-muted-foreground">
                            {isEs ? "Sin activos que coincidan." : "No matching assets."}
                          </td>
                        </tr>
                      ) : (
                        filteredAssets.map((row) => {
                          const badge = getHealthBadge(row.status, language);
                          return (
                            <tr key={row.asset.id} className="hover:bg-muted/20">
                              <td className="p-3 font-mono text-xs text-cyan-400">
                                {row.asset.asset_tag}
                              </td>
                              <td className="p-3 font-medium">{row.asset.name}</td>
                              <td className="p-3 text-xs">
                                {getCategoryLabel(row.asset.category, language)}
                              </td>
                              <td className="p-3 font-mono text-xs">{row.asset.ip_address || "-"}</td>
                              <td className="p-3">
                                <Badge variant="outline" className={badge.pill}>
                                  {badge.text}
                                </Badge>
                              </td>
                              <td className="p-3 text-xs text-muted-foreground">
                                {row.reasons[0] ||
                                  (row.responseMs > 0 ? `${row.responseMs} ms` : "Nominal")}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="cyber-panel overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-display flex items-center gap-2">
                    <ServerIcon className="h-4 w-4 text-cyan-400" />
                    {isEs ? "Servidores e Instancias" : "Servers & Instances"}
                  </CardTitle>
                </CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase font-mono text-muted-foreground border-b border-border">
                      <tr>
                        <th className="text-left p-3">{isEs ? "Servidor" : "Server"}</th>
                        <th className="text-left p-3">IP</th>
                        <th className="text-left p-3">OS</th>
                        <th className="text-right p-3">CPU</th>
                        <th className="text-right p-3">RAM</th>
                        <th className="text-right p-3">{isEs ? "Disco" : "Disk"}</th>
                        <th className="text-left p-3">{isEs ? "Conexión" : "Connection"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredServers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-muted-foreground">
                            {isEs ? "Sin servidores que coincidan." : "No matching servers."}
                          </td>
                        </tr>
                      ) : (
                        filteredServers.map((s) => (
                          <tr key={s.server.id} className="hover:bg-muted/20">
                            <td className="p-3 font-medium">{s.server.name}</td>
                            <td className="p-3 font-mono text-xs">{s.server.ip_address}</td>
                            <td className="p-3 text-xs">{s.server.os_type}</td>
                            <td className="p-3 text-right font-mono">{s.cpuPct}%</td>
                            <td className="p-3 text-right font-mono">{s.ramPct}%</td>
                            <td className="p-3 text-right font-mono">{s.diskPct}%</td>
                            <td className="p-3">
                              <Badge
                                variant="outline"
                                className={
                                  s.statusBucket === "healthy"
                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/35"
                                    : s.statusBucket === "degraded"
                                      ? "bg-amber-500/15 text-amber-400 border-amber-500/35"
                                      : "bg-rose-500/15 text-rose-400 border-rose-500/35"
                                }
                              >
                                {s.server.connection || s.server.status}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>

            <TabsContent value="ssl" className="space-y-4">
              <Card className="cyber-panel overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-display flex items-center gap-2">
                    <Lock className="h-4 w-4 text-amber-400" />
                    {isEs ? "Certificados SSL Monitoreados" : "Monitored SSL Certificates"}
                  </CardTitle>
                </CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase font-mono text-muted-foreground border-b border-border">
                      <tr>
                        <th className="text-left p-3">{isEs ? "Dominio" : "Domain"}</th>
                        <th className="text-left p-3">{isEs ? "Emisor" : "Issuer"}</th>
                        <th className="text-left p-3">IP</th>
                        <th className="text-right p-3">{isEs ? "Días Rest." : "Days Left"}</th>
                        <th className="text-left p-3">{isEs ? "Estado" : "Status"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredSSL.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-muted-foreground">
                            {isEs ? "Sin certificados SSL." : "No SSL certificates."}
                          </td>
                        </tr>
                      ) : (
                        filteredSSL.map((cert) => (
                          <tr key={cert.id} className="hover:bg-muted/20">
                            <td className="p-3 font-medium">{cert.domain}</td>
                            <td className="p-3 text-xs">{cert.issuer_cn || cert.issuer_o || "-"}</td>
                            <td className="p-3 font-mono text-xs">{cert.resolved_ip || "-"}</td>
                            <td className="p-3 text-right font-mono">{cert.days_left ?? 0} d</td>
                            <td className="p-3">
                              <Badge
                                variant="outline"
                                className={
                                  toSSLBucket(cert.status) === "healthy"
                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/35"
                                    : toSSLBucket(cert.status) === "degraded"
                                      ? "bg-amber-500/15 text-amber-400 border-amber-500/35"
                                      : "bg-rose-500/15 text-rose-400 border-rose-500/35"
                                }
                              >
                                {(cert.status || "pending").toUpperCase()}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card className="cyber-panel overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-display flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-400" />
                    {isEs ? "Historial de Incidentes" : "Incident Log"}
                  </CardTitle>
                </CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase font-mono text-muted-foreground border-b border-border">
                      <tr>
                        <th className="text-left p-3">{isEs ? "Título" : "Title"}</th>
                        <th className="text-left p-3">{isEs ? "Sistemas Afectados" : "Affected Systems"}</th>
                        <th className="text-left p-3">{isEs ? "Prioridad" : "Priority"}</th>
                        <th className="text-left p-3">{isEs ? "Estado" : "Status"}</th>
                        <th className="text-left p-3">{isEs ? "Fecha" : "Timestamp"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredIncidents.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              {isEs ? "Sin incidentes en este filtro." : "No incidents matching filter."}
                            </span>
                          </td>
                        </tr>
                      ) : (
                        filteredIncidents.map((inc) => (
                          <tr key={inc.id} className="hover:bg-muted/20">
                            <td className="p-3 font-medium">{inc.title}</td>
                            <td className="p-3 text-xs text-muted-foreground">
                              {inc.affected_systems || "-"}
                            </td>
                            <td className="p-3 font-mono text-xs uppercase">{inc.priority}</td>
                            <td className="p-3">
                              <Badge variant="outline">{(inc.status || "open").toUpperCase()}</Badge>
                            </td>
                            <td className="p-3 font-mono text-xs text-muted-foreground">
                              {(inc.timestamp || inc.created || "").slice(0, 16).replace("T", " ")}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>

            <TabsContent value="ai" className="space-y-4">
              <Card className="cyber-panel overflow-hidden">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-display flex items-center gap-2">
                    <Bot className="h-4 w-4 text-[hsl(var(--clay))]" />
                    {isEs ? "Historial Auditado de Diagnósticos IA" : "Audited AI Diagnosis History"}
                  </CardTitle>
                  <CardDescription>
                    {isEs
                      ? "Diagnósticos persistidos en PocketBase (incluidos automáticamente al exportar PDF, CSV y JSON)."
                      : "Diagnoses persisted in PocketBase (automatically included in PDF, CSV and JSON exports)."}
                  </CardDescription>
                </CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs uppercase font-mono text-muted-foreground border-b border-border">
                      <tr>
                        <th className="text-left p-3">{isEs ? "Objetivo" : "Target"}</th>
                        <th className="text-left p-3">SO</th>
                        <th className="text-left p-3">{isEs ? "Severidad" : "Severity"}</th>
                        <th className="text-left p-3">{isEs ? "Motor / Tokens" : "Engine / Tokens"}</th>
                        <th className="text-left p-3">{isEs ? "Causa Raíz Probable" : "Probable Root Cause"}</th>
                        <th className="text-left p-3">{isEs ? "Fecha" : "Timestamp"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredAIDiagnoses.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-muted-foreground">
                            {isEs
                              ? "Aún no hay diagnósticos IA registrados en esta ventana."
                              : "No AI diagnoses recorded in this time range yet."}
                          </td>
                        </tr>
                      ) : (
                        filteredAIDiagnoses.map((diag, idx) => (
                          <tr key={diag.record_id || idx} className="hover:bg-muted/20">
                            <td className="p-3">
                              <div className="font-medium">{diag.target_name || "-"}</div>
                              <div className="font-mono text-[11px] text-muted-foreground">
                                {diag.ip_address || diag.target_key || "-"}
                              </div>
                            </td>
                            <td className="p-3 font-mono text-xs uppercase text-foreground">
                              {diag.os_family || "generic"}
                            </td>
                            <td className="p-3">
                              <Badge
                                variant="outline"
                                className={
                                  diag.severity === "critical"
                                    ? "bg-red-700/10 text-red-800 dark:text-red-300 border-red-700/35"
                                    : diag.severity === "high"
                                    ? "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/35"
                                    : diag.severity === "medium"
                                    ? "bg-secondary text-foreground border-border"
                                    : "bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30"
                                }
                              >
                                {(diag.severity || "medium").toUpperCase()} ({diag.confidence}%)
                              </Badge>
                            </td>
                            <td className="p-3 font-mono text-xs text-muted-foreground">
                              <div>{diag.mode === "live" ? `${diag.provider}/${diag.model}` : "local/fallback"}</div>
                              <div className="text-[11px]">
                                {diag.tokens_used || 0} tok
                                {diag.recurrence_count ? ` • rec:${diag.recurrence_count}` : ""}
                              </div>
                            </td>
                            <td className="p-3 text-xs text-muted-foreground max-w-md">
                              {diag.probable_root_cause || diag.summary}
                            </td>
                            <td className="p-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                              {(diag.generated_at || "").slice(0, 16).replace("T", " ")}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
};

export default Reports;
