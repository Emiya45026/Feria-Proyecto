import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { pb } from "@/lib/pocketbase";
import { Service, serviceService } from "@/services/serviceService";
import { Server } from "@/types/server.types";
import { serverService } from "@/services/serverService";
import { SSLCertificate } from "@/types/ssl.types";
import { IncidentItem } from "@/services/incident/types";
import { MaintenanceItem } from "@/services/types/maintenance.types";
import { AIDiagnoseResponse, aiService } from "@/services/aiService";
import {
  BusinessAsset,
  EffectiveHealth,
  assetService,
  computeServerMetricsPercents,
  evaluateAssetHealth,
  getCategoryLabel,
} from "@/services/assetService";

export type ReportRange = "24h" | "7d" | "30d" | "all";
export type ReportStatusFilter = "all" | "healthy" | "degraded" | "critical";

export interface TelemetrySample {
  id: string;
  service_id: string;
  status: string;
  response_time: number;
  timestamp: string;
  collection: string;
}

export interface ServiceReportRow {
  service: Service;
  samplesInRange: number;
  availabilityPct: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
  statusBucket: "healthy" | "degraded" | "critical";
}

export interface AssetReportRow {
  asset: BusinessAsset;
  status: EffectiveHealth;
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  responseMs: number;
  reasons: string[];
  statusBucket: "healthy" | "degraded" | "critical";
}

export interface ServerReportRow {
  server: Server;
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  metricsSamples: number;
  statusBucket: "healthy" | "degraded" | "critical";
}

export interface ReportKPIs {
  totalServices: number;
  servicesUp: number;
  servicesWarning: number;
  servicesDown: number;
  servicesPaused: number;
  globalAvailabilityPct: number;
  avgLatencyMs: number;
  totalChecksInRange: number;
  totalAssets: number;
  assetsUp: number;
  assetsLow: number;
  assetsDown: number;
  totalServers: number;
  serversUp: number;
  sslTotal: number;
  sslValid: number;
  sslAtRisk: number;
  incidentsTotal: number;
  incidentsOpen: number;
  maintenanceTotal: number;
  maintenanceActive: number;
}

export interface ExecutiveReportSnapshot {
  generatedAt: string;
  range: ReportRange;
  kpis: ReportKPIs;
  serviceRows: ServiceReportRow[];
  assetRows: AssetReportRow[];
  serverRows: ServerReportRow[];
  sslCertificates: SSLCertificate[];
  incidents: IncidentItem[];
  maintenances: MaintenanceItem[];
  aiDiagnoses: AIDiagnoseResponse[];
  latencySeries: Array<{ label: string; avgMs: number; maxMs: number; availability: number }>;
}

const getCutoffDate = (range: ReportRange): Date | null => {
  if (range === "all") return null;
  const now = Date.now();
  const hours = range === "24h" ? 24 : range === "7d" ? 24 * 7 : 24 * 30;
  return new Date(now - hours * 3600 * 1000);
};

const safeTimestampFilter = (field: string, cutoff: Date | null): string | undefined => {
  if (!cutoff) return undefined;
  // PocketBase stores datetime fields with a space separator ("YYYY-MM-DD HH:MM:SS.sssZ")
  return `${field} >= "${cutoff.toISOString().replace("T", " ")}"`;
};

const toServiceBucket = (status: string): "healthy" | "degraded" | "critical" => {
  if (status === "down") return "critical";
  if (status === "warning") return "degraded";
  return "healthy";
};

const toAssetBucket = (status: EffectiveHealth): "healthy" | "degraded" | "critical" => {
  if (status === "down") return "critical";
  if (status === "low") return "degraded";
  return "healthy";
};

export const toSSLBucket = (status: string): "healthy" | "degraded" | "critical" => {
  const s = (status || "").toLowerCase();
  if (s === "expired" || s === "error") return "critical";
  if (s === "expiring_soon" || s === "warning" || s === "pending") return "degraded";
  return "healthy";
};

export const toIncidentBucket = (status: string): "healthy" | "degraded" | "critical" => {
  const s = (status || "").toLowerCase();
  if (s === "resolved" || s === "closed") return "healthy";
  if (s === "investigating" || s === "in_progress" || s === "identified") return "degraded";
  return "critical";
};

async function fetchTelemetryCollection(
  collection: string,
  cutoff: Date | null
): Promise<TelemetrySample[]> {
  try {
    const filter = safeTimestampFilter("timestamp", cutoff);
    const res = await pb.collection(collection).getList(1, 500, {
      ...(filter ? { filter } : {}),
      sort: "-timestamp",
      requestKey: null,
    });
    return (res.items || []).map((item) => ({
      id: item.id,
      service_id: item.service_id || "",
      status: String(item.status || "up").toLowerCase(),
      response_time: Number(item.response_time ?? item.responseTime ?? 0),
      timestamp: item.timestamp || item.created || "",
      collection,
    }));
  } catch {
    return [];
  }
}

export async function generateExecutiveReport(
  range: ReportRange,
  lang: string = "es"
): Promise<ExecutiveReportSnapshot> {
  const cutoff = getCutoffDate(range);

  const [
    servicesRes,
    assetsRes,
    serversRes,
    sslRes,
    incidentsRes,
    maintenanceRes,
    serverMetricsRes,
    aiDiagnosesRes,
    ...telemetryBatches
  ] = await Promise.allSettled([
    serviceService.getServices(),
    assetService.getAssets(),
    serverService.getServers(),
    pb.collection("ssl_certificates").getList(1, 200, { sort: "days_left", requestKey: null }),
    pb.collection("incidents").getList(1, 200, { sort: "-created", requestKey: null }),
    pb.collection("maintenance").getList(1, 200, { sort: "-created", requestKey: null }),
    pb.collection("server_metrics").getList(1, 500, {
      ...(cutoff ? { filter: safeTimestampFilter("created", cutoff) } : {}),
      sort: "-created",
      requestKey: null,
    }),
    aiService.getHistory(undefined, 50),
    fetchTelemetryCollection("uptime_data", cutoff),
    fetchTelemetryCollection("ping_data", cutoff),
    fetchTelemetryCollection("tcp_data", cutoff),
    fetchTelemetryCollection("dns_data", cutoff),
  ]);

  const services = servicesRes.status === "fulfilled" ? servicesRes.value : [];
  const assets = assetsRes.status === "fulfilled" ? assetsRes.value : [];
  const servers = serversRes.status === "fulfilled" ? serversRes.value : [];
  const sslCertificates =
    sslRes.status === "fulfilled"
      ? (sslRes.value.items as unknown as SSLCertificate[])
      : [];
  const rawIncidents =
    incidentsRes.status === "fulfilled"
      ? (incidentsRes.value.items as unknown as IncidentItem[])
      : [];
  const rawMaintenances =
    maintenanceRes.status === "fulfilled"
      ? (maintenanceRes.value.items as unknown as MaintenanceItem[])
      : [];
  const serverMetrics =
    serverMetricsRes.status === "fulfilled" ? serverMetricsRes.value.items || [] : [];
  const rawAIDiagnoses =
    aiDiagnosesRes.status === "fulfilled" ? aiDiagnosesRes.value : [];
  const aiDiagnoses = cutoff
    ? rawAIDiagnoses.filter((d) => {
        const ts = Date.parse(d.generated_at || "");
        return Number.isNaN(ts) || ts >= cutoff.getTime();
      })
    : rawAIDiagnoses;

  const allTelemetry: TelemetrySample[] = telemetryBatches.flatMap((res) =>
    res.status === "fulfilled" ? res.value : []
  );

  // Filter incidents & maintenance by time cutoff when range != 'all'
  const filterByCutoff = <T extends { created?: string; timestamp?: string }>(items: T[]): T[] => {
    if (!cutoff) return items;
    const cutoffMs = cutoff.getTime();
    return items.filter((item) => {
      const ts = Date.parse(item.timestamp || item.created || "");
      return Number.isNaN(ts) || ts >= cutoffMs;
    });
  };

  const incidents = filterByCutoff(rawIncidents);
  const maintenances = filterByCutoff(rawMaintenances);

  const serverMap = new Map<string, Server>(servers.map((s) => [s.id, s]));
  const serviceMap = new Map<string, Service>(services.map((s) => [s.id, s]));

  // Aggregate telemetry per service
  const samplesByService = new Map<string, TelemetrySample[]>();
  for (const sample of allTelemetry) {
    if (!sample.service_id) continue;
    const bucket = samplesByService.get(sample.service_id);
    if (bucket) {
      bucket.push(sample);
    } else {
      samplesByService.set(sample.service_id, [sample]);
    }
  }

  const serviceRows: ServiceReportRow[] = services.map((service) => {
    const samples = samplesByService.get(service.id) || [];
    const upCount = samples.filter((s) => s.status === "up" || s.status === "warning").length;
    const latencies = samples
      .map((s) => s.response_time)
      .filter((v) => Number.isFinite(v) && v >= 0);

    const fallbackAvail =
      typeof service.uptime === "number" && service.uptime > 0
        ? service.uptime
        : service.status === "down"
          ? 0
          : 100;

    const availabilityPct =
      samples.length > 0
        ? Math.round((upCount / samples.length) * 1000) / 10
        : Math.round(fallbackAvail * 10) / 10;

    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((acc, v) => acc + v, 0) / latencies.length)
        : Math.round(Number(service.responseTime || 0));

    const maxLatencyMs =
      latencies.length > 0 ? Math.round(Math.max(...latencies)) : avgLatencyMs;

    return {
      service,
      samplesInRange: samples.length,
      availabilityPct,
      avgLatencyMs,
      maxLatencyMs,
      statusBucket: toServiceBucket(service.status),
    };
  });

  // Evaluate assets against linked servers/services
  const assetRows: AssetReportRow[] = assets.map((asset) => {
    const linkedServer = asset.linked_server_id ? serverMap.get(asset.linked_server_id) : undefined;
    const linkedService = asset.linked_service_id ? serviceMap.get(asset.linked_service_id) : undefined;
    const evaluated = evaluateAssetHealth(asset, linkedServer, linkedService, lang);
    return {
      asset,
      status: evaluated.status,
      cpuPct: evaluated.cpuPct,
      ramPct: evaluated.ramPct,
      diskPct: evaluated.diskPct,
      responseMs: evaluated.responseMs,
      reasons: evaluated.reasons,
      statusBucket: toAssetBucket(evaluated.status),
    };
  });

  // Server metrics count per server
  const serverMetricCount = new Map<string, number>();
  for (const m of serverMetrics) {
    const sid = m.server_id || "";
    if (!sid) continue;
    serverMetricCount.set(sid, (serverMetricCount.get(sid) || 0) + 1);
  }

  const serverRows: ServerReportRow[] = servers.map((server) => {
    const pct = computeServerMetricsPercents(server);
    const conn = (server.connection || "").toLowerCase();
    const isDown = server.status === "down" || conn === "disconnected" || conn === "offline";
    const isWarn =
      server.status === "warning" || pct.cpuPct >= 80 || pct.ramPct >= 80 || pct.diskPct >= 85;
    return {
      server,
      ...pct,
      metricsSamples:
        (serverMetricCount.get(server.id) || 0) +
        (server.server_id ? serverMetricCount.get(server.server_id) || 0 : 0),
      statusBucket: isDown ? "critical" : isWarn ? "degraded" : "healthy",
    };
  });

  // KPI calculations
  const servicesUp = services.filter((s) => s.status === "up").length;
  const servicesWarning = services.filter((s) => s.status === "warning").length;
  const servicesDown = services.filter((s) => s.status === "down").length;
  const servicesPaused = services.filter((s) => s.status === "paused").length;

  const activeServiceRows = serviceRows.filter((r) => r.service.status !== "paused");
  const globalAvailabilityPct =
    allTelemetry.length > 0
      ? Math.round(
          (allTelemetry.filter((t) => t.status !== "down").length / allTelemetry.length) * 1000
        ) / 10
      : activeServiceRows.length > 0
        ? Math.round(
            (activeServiceRows.reduce((acc, r) => acc + r.availabilityPct, 0) /
              activeServiceRows.length) *
              10
          ) / 10
        : 100;

  const latencyValues = serviceRows.filter((r) => r.avgLatencyMs > 0).map((r) => r.avgLatencyMs);
  const avgLatencyMs =
    latencyValues.length > 0
      ? Math.round(latencyValues.reduce((acc, v) => acc + v, 0) / latencyValues.length)
      : 0;

  const assetsUp = assetRows.filter((a) => a.status === "up").length;
  const assetsLow = assetRows.filter((a) => a.status === "low").length;
  const assetsDown = assetRows.filter((a) => a.status === "down").length;

  const serversUp = serverRows.filter((s) => s.statusBucket === "healthy").length;
  const sslValid = sslCertificates.filter((c) => toSSLBucket(c.status) === "healthy").length;
  const sslAtRisk = sslCertificates.length - sslValid;

  const incidentsOpen = incidents.filter((i) => toIncidentBucket(i.status) !== "healthy").length;
  const maintenanceActive = maintenances.filter((m) => {
    const st = (m.status || "").toLowerCase();
    return st === "in progress" || st === "in_progress" || st === "scheduled" || st === "active";
  }).length;

  const latencySeries = serviceRows
    .slice()
    .sort((a, b) => b.avgLatencyMs - a.avgLatencyMs)
    .slice(0, 12)
    .map((r) => ({
      label: r.service.name.length > 18 ? `${r.service.name.slice(0, 16)}…` : r.service.name,
      avgMs: r.avgLatencyMs,
      maxMs: r.maxLatencyMs,
      availability: r.availabilityPct,
    }));

  return {
    generatedAt: new Date().toISOString(),
    range,
    kpis: {
      totalServices: services.length,
      servicesUp,
      servicesWarning,
      servicesDown,
      servicesPaused,
      globalAvailabilityPct,
      avgLatencyMs,
      totalChecksInRange: allTelemetry.length,
      totalAssets: assetRows.length,
      assetsUp,
      assetsLow,
      assetsDown,
      totalServers: serverRows.length,
      serversUp,
      sslTotal: sslCertificates.length,
      sslValid,
      sslAtRisk,
      incidentsTotal: incidents.length,
      incidentsOpen,
      maintenanceTotal: maintenances.length,
      maintenanceActive,
    },
    serviceRows,
    assetRows,
    serverRows,
    sslCertificates,
    incidents,
    maintenances,
    aiDiagnoses,
    latencySeries,
  };
}

const escapeCsvCell = (value: unknown): string => {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const triggerDownload = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
};

export function exportExecutiveCSV(snapshot: ExecutiveReportSnapshot, lang: string = "es"): string {
  const isEs = lang !== "en";
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `cejjas-monitor-reporte-${snapshot.range}-${dateTag}.csv`;

  const lines: string[] = [];
  const pushRow = (cols: unknown[]) => lines.push(cols.map(escapeCsvCell).join(","));

  pushRow([
    isEs ? "Sección" : "Section",
    isEs ? "Identificador / Tag" : "ID / Tag",
    isEs ? "Nombre" : "Name",
    isEs ? "Tipo / Categoría" : "Type / Category",
    isEs ? "Destino / IP" : "Target / IP",
    isEs ? "Estado" : "Status",
    isEs ? "Disponibilidad / Días" : "Availability / Days",
    isEs ? "Latencia / Métricas" : "Latency / Metrics",
    isEs ? "Detalle" : "Details",
  ]);

  for (const row of snapshot.serviceRows) {
    pushRow([
      isEs ? "Servicio" : "Service",
      row.service.id,
      row.service.name,
      (row.service.type || "http").toUpperCase(),
      row.service.url || row.service.host || row.service.domain || "",
      row.service.status.toUpperCase(),
      `${row.availabilityPct}%`,
      `${row.avgLatencyMs} ms (max ${row.maxLatencyMs} ms)`,
      `${row.samplesInRange} checks`,
    ]);
  }

  for (const row of snapshot.assetRows) {
    pushRow([
      isEs ? "Activo TI" : "IT Asset",
      row.asset.asset_tag || row.asset.id,
      row.asset.name,
      getCategoryLabel(row.asset.category, lang),
      row.asset.ip_address,
      row.status.toUpperCase(),
      row.asset.branch || "-",
      row.responseMs > 0 ? `${row.responseMs} ms | CPU ${row.cpuPct}% RAM ${row.ramPct}%` : `CPU ${row.cpuPct}% RAM ${row.ramPct}%`,
      row.reasons.join(" | ") || "-",
    ]);
  }

  for (const row of snapshot.serverRows) {
    pushRow([
      isEs ? "Servidor" : "Server",
      row.server.server_id || row.server.id,
      row.server.name,
      row.server.os_type || "Linux",
      row.server.ip_address,
      (row.server.status || "up").toUpperCase(),
      row.server.connection || "-",
      `CPU ${row.cpuPct}% | RAM ${row.ramPct}% | Disk ${row.diskPct}%`,
      `${row.metricsSamples} metric samples`,
    ]);
  }

  for (const cert of snapshot.sslCertificates) {
    pushRow([
      "SSL",
      cert.id,
      cert.domain,
      cert.issuer_cn || cert.issuer_o || "TLS",
      cert.resolved_ip || cert.domain,
      (cert.status || "pending").toUpperCase(),
      `${cert.days_left ?? 0} d`,
      cert.valid_till ? String(cert.valid_till).slice(0, 10) : "-",
      cert.cert_alg || "-",
    ]);
  }

  for (const inc of snapshot.incidents) {
    pushRow([
      isEs ? "Incidente" : "Incident",
      inc.id,
      inc.title,
      inc.priority || "medium",
      inc.affected_systems || "-",
      inc.status || "open",
      (inc.timestamp || inc.created || "").slice(0, 16),
      inc.impact || "-",
      inc.root_cause || inc.description || "-",
    ]);
  }

  for (const diag of snapshot.aiDiagnoses || []) {
    pushRow([
      isEs ? "Diagnóstico IA" : "AI Diagnosis",
      diag.record_id || diag.target_key || "-",
      diag.target_name || "-",
      `${diag.provider}/${diag.model} (${diag.mode})`,
      diag.ip_address || "-",
      (diag.severity || "medium").toUpperCase(),
      `${diag.confidence}% | SO:${(diag.os_family || "generic").toUpperCase()}`,
      `${diag.tokens_used || 0} tokens | rec:${diag.recurrence_count || 0}`,
      diag.probable_root_cause || diag.summary || "-",
    ]);
  }

  const csvContent = "\uFEFF" + lines.join("\r\n");
  triggerDownload(new Blob([csvContent], { type: "text/csv;charset=utf-8;" }), filename);
  return filename;
}

export function exportExecutiveJSON(snapshot: ExecutiveReportSnapshot): string {
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `cejjas-monitor-reporte-${snapshot.range}-${dateTag}.json`;
  const payload = {
    product: "CEJJAS Monitor",
    ...snapshot,
  };
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" }),
    filename
  );
  return filename;
}

export function exportExecutivePDF(
  snapshot: ExecutiveReportSnapshot,
  lang: string = "es"
): string {
  const isEs = lang !== "en";
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `cejjas-monitor-reporte-${snapshot.range}-${dateTag}.pdf`;

  doc.setProperties({
    title: isEs ? "CEJJAS Monitor - Reporte Ejecutivo" : "CEJJAS Monitor - Executive Report",
    subject: isEs ? "Infraestructura, Servicios, Activos y SSL" : "Infrastructure, Services, Assets & SSL",
    author: "Cesar Valenzuela",
    creator: "CEJJAS Monitor — Cesar Valenzuela",
  });

  // Branded Header Banner
  doc.setFillColor(5, 9, 20);
  doc.rect(0, 0, 210, 34, "F");
  doc.setFillColor(0, 229, 255);
  doc.rect(0, 32.5, 210, 1.5, "F");

  doc.setTextColor(0, 229, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("CEJJAS Monitor", 14, 14);

  doc.setTextColor(226, 232, 240);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.text(
    isEs
      ? "Reporte Ejecutivo de Infraestructura, Servicios y Activos TI"
      : "Executive Infrastructure, Services & IT Assets Report",
    14,
    21
  );

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8.5);
  doc.text(
    `${isEs ? "Ventana" : "Window"}: ${snapshot.range.toUpperCase()}  |  ${
      isEs ? "Generado" : "Generated"
    }: ${new Date(snapshot.generatedAt).toLocaleString()}`,
    14,
    28
  );

  // Executive KPI Summary
  const k = snapshot.kpis;
  autoTable(doc, {
    startY: 40,
    head: [[isEs ? "Indicador Ejecutivo" : "Executive KPI", isEs ? "Valor" : "Value", isEs ? "Detalle" : "Breakdown"]],
    body: [
      [
        isEs ? "Disponibilidad Global" : "Global Availability",
        `${k.globalAvailabilityPct}%`,
        `${k.totalChecksInRange} ${isEs ? "muestras en rango" : "samples in window"}`,
      ],
      [
        isEs ? "Servicios Monitoreados" : "Monitored Services",
        String(k.totalServices),
        `${k.servicesUp} UP | ${k.servicesWarning} WARNING | ${k.servicesDown} DOWN | ${k.servicesPaused} PAUSED`,
      ],
      [
        isEs ? "Activos y Dispositivos TI" : "IT Assets & Devices",
        String(k.totalAssets),
        `${k.assetsUp} ${isEs ? "operativos" : "up"} | ${k.assetsLow} ${isEs ? "degradados" : "low"} | ${k.assetsDown} ${isEs ? "caídos" : "down"}`,
      ],
      [
        isEs ? "Servidores / Instancias" : "Servers / Instances",
        String(k.totalServers),
        `${k.serversUp}/${k.totalServers} ${isEs ? "saludables" : "healthy"} | ${isEs ? "Latencia prom." : "Avg latency"}: ${k.avgLatencyMs} ms`,
      ],
      [
        isEs ? "Certificados SSL y Seguridad" : "SSL Certificates",
        String(k.sslTotal),
        `${k.sslValid} ${isEs ? "válidos" : "valid"} | ${k.sslAtRisk} ${isEs ? "en alerta / error" : "at risk"}`,
      ],
      [
        isEs ? "Incidentes y Mantenimientos" : "Incidents & Maintenance",
        `${k.incidentsTotal} / ${k.maintenanceTotal}`,
        `${k.incidentsOpen} ${isEs ? "incidentes abiertos" : "open incidents"} | ${k.maintenanceActive} ${isEs ? "ventanas activas" : "active windows"}`,
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [14, 23, 48], textColor: [0, 229, 255], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    margin: { left: 14, right: 14 },
  });

  // Services Table
  if (snapshot.serviceRows.length > 0) {
    const startY = (doc.lastAutoTable?.finalY || 90) + 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(isEs ? "Servicios y Endpoints" : "Services & Endpoints", 14, startY);

    autoTable(doc, {
      startY: startY + 3,
      head: [[
        isEs ? "Servicio" : "Service",
        isEs ? "Tipo" : "Type",
        isEs ? "Destino" : "Target",
        isEs ? "Estado" : "Status",
        "Uptime",
        isEs ? "Latencia Prom." : "Avg Latency",
      ]],
      body: snapshot.serviceRows.map((r) => [
        r.service.name,
        (r.service.type || "http").toUpperCase(),
        r.service.url || r.service.host || r.service.domain || "-",
        r.service.status.toUpperCase(),
        `${r.availabilityPct}%`,
        `${r.avgLatencyMs} ms`,
      ]),
      theme: "striped",
      headStyles: { fillColor: [14, 23, 48], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 14, right: 14 },
    });
  }

  // Assets Table
  if (snapshot.assetRows.length > 0) {
    const startY = (doc.lastAutoTable?.finalY || 90) + 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(isEs ? "Activos y Dispositivos TI" : "IT Assets & Devices", 14, startY);

    autoTable(doc, {
      startY: startY + 3,
      head: [[
        "Tag",
        isEs ? "Activo" : "Asset",
        isEs ? "Categoría" : "Category",
        "IP",
        isEs ? "Estado" : "Status",
        isEs ? "Diagnóstico" : "Diagnostics",
      ]],
      body: snapshot.assetRows.map((a) => [
        a.asset.asset_tag || "-",
        a.asset.name,
        getCategoryLabel(a.asset.category, lang),
        a.asset.ip_address || "-",
        a.status.toUpperCase(),
        a.reasons[0] || (a.responseMs > 0 ? `${a.responseMs} ms` : "-"),
      ]),
      theme: "striped",
      headStyles: { fillColor: [14, 23, 48], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 14, right: 14 },
    });
  }

  // Servers Table
  if (snapshot.serverRows.length > 0) {
    const startY = (doc.lastAutoTable?.finalY || 90) + 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(isEs ? "Servidores e Instancias" : "Servers & Instances", 14, startY);

    autoTable(doc, {
      startY: startY + 3,
      head: [[
        isEs ? "Servidor" : "Server",
        "IP",
        "OS",
        "CPU",
        "RAM",
        isEs ? "Disco" : "Disk",
        isEs ? "Estado" : "Status",
      ]],
      body: snapshot.serverRows.map((s) => [
        s.server.name,
        s.server.ip_address,
        s.server.os_type || "-",
        `${s.cpuPct}%`,
        `${s.ramPct}%`,
        `${s.diskPct}%`,
        (s.server.status || "up").toUpperCase(),
      ]),
      theme: "striped",
      headStyles: { fillColor: [14, 23, 48], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 14, right: 14 },
    });
  }

  // SSL & Incidents Summary
  if (snapshot.sslCertificates.length > 0 || snapshot.incidents.length > 0) {
    const startY = (doc.lastAutoTable?.finalY || 90) + 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(isEs ? "Certificados SSL e Incidentes" : "SSL Certificates & Incidents", 14, startY);

    const combinedRows: string[][] = [
      ...snapshot.sslCertificates.map((c) => [
        "SSL",
        c.domain,
        c.issuer_cn || c.issuer_o || "-",
        (c.status || "pending").toUpperCase(),
        `${c.days_left ?? 0} ${isEs ? "días" : "days"}`,
      ]),
      ...snapshot.incidents.map((inc) => [
        isEs ? "Incidente" : "Incident",
        inc.title,
        inc.affected_systems || "-",
        (inc.status || "open").toUpperCase(),
        (inc.priority || "medium").toUpperCase(),
      ]),
    ];

    autoTable(doc, {
      startY: startY + 3,
      head: [[
        isEs ? "Módulo" : "Module",
        isEs ? "Dominio / Título" : "Domain / Title",
        isEs ? "Emisor / Sistema" : "Issuer / System",
        isEs ? "Estado" : "Status",
        isEs ? "Vigencia / Prioridad" : "TTL / Priority",
      ]],
      body: combinedRows,
      theme: "striped",
      headStyles: { fillColor: [14, 23, 48], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 14, right: 14 },
    });
  }

  // AI Diagnoses Audit Table
  if (snapshot.aiDiagnoses && snapshot.aiDiagnoses.length > 0) {
    const startY = (doc.lastAutoTable?.finalY || 90) + 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      isEs ? "Auditoría de Diagnósticos IA" : "AI Root-Cause Diagnosis Audit",
      14,
      startY
    );

    autoTable(doc, {
      startY: startY + 3,
      head: [[
        isEs ? "Objetivo" : "Target",
        "SO",
        isEs ? "Severidad" : "Severity",
        isEs ? "Motor / Tokens" : "Engine / Tokens",
        isEs ? "Causa Raíz Probable" : "Probable Root Cause",
      ]],
      body: snapshot.aiDiagnoses.slice(0, 20).map((d) => [
        `${d.target_name || "-"}${d.ip_address ? ` (${d.ip_address})` : ""}`,
        (d.os_family || "generic").toUpperCase(),
        (d.severity || "medium").toUpperCase(),
        `${d.mode === "live" ? d.provider : "local"} / ${d.tokens_used || 0} tok`,
        (d.probable_root_cause || d.summary || "-").slice(0, 140),
      ]),
      theme: "striped",
      headStyles: { fillColor: [14, 23, 48], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 14, right: 14 },
    });
  }

  // Footer on all pages
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      isEs
        ? `Página ${i} de ${pageCount} | Generado por CEJJAS Monitor — Cesar Valenzuela`
        : `Page ${i} of ${pageCount} | Generated by CEJJAS Monitor — Cesar Valenzuela`,
      105,
      289,
      { align: "center" }
    );
  }

  doc.save(filename);
  return filename;
}
