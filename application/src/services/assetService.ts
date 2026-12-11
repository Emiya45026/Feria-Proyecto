import type { QueryClient } from "@tanstack/react-query";
import { pb, getCurrentEndpoint } from "@/lib/pocketbase";
import { Server } from "@/types/server.types";
import { Service } from "@/types/service.types";

export type AssetCategory =
  | "server"
  | "network"
  | "workstation"
  | "pos"
  | "printer"
  | "ups_iot"
  | "storage";

export type AssetCriticality = "critical" | "high" | "medium" | "low";

export type EffectiveHealth = "up" | "low" | "down" | "paused";

export interface BusinessAsset {
  id: string;
  asset_tag: string;
  name: string;
  category: AssetCategory;
  branch: string;
  owner: string;
  ip_address: string;
  mac_address?: string;
  os_firmware?: string;
  hardware_model?: string;
  warranty_expiry?: string;
  criticality: AssetCriticality;
  linked_server_id?: string;
  linked_service_id?: string;
  parent_asset_id?: string;
  cpu_warn_threshold?: number;
  ram_warn_threshold?: number;
  disk_warn_threshold?: number;
  latency_warn_ms?: number;
  notes?: string;
  created?: string;
  updated?: string;
}

export type BusinessAssetInput = Omit<BusinessAsset, "id" | "created" | "updated">;

export interface EvaluatedAssetHealth {
  status: EffectiveHealth;
  reasons: string[];
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  responseMs: number;
  lastChecked?: string;
}

export interface ProbeRequest {
  type: "ping" | "dns" | "tcp" | "http" | "ssl";
  host?: string;
  port?: number;
  count?: number;
  timeout?: number;
  query?: string;
  url?: string;
  method?: string;
}

export interface ProbeResult {
  type: string;
  host: string;
  port?: number;
  success: boolean;
  response_time: number;
  error?: string;
  details?: string;
  packets_sent?: number;
  packets_recv?: number;
  packet_loss?: number;
  min_rtt?: number;
  max_rtt?: number;
  avg_rtt?: number;
  dns_records?: string[];
  dns_type?: string;
  tcp_connected?: boolean;
  http_status_code?: number;
  ssl_valid_from?: string;
  ssl_valid_till?: string;
  ssl_days_left?: number;
  ssl_issuer?: string;
  ssl_subject?: string;
  ssl_sans?: string;
  engine_online?: boolean;
}

export interface EngineHealthResponse {
  status: string;
  product: string;
  engine_url: string;
  engine_online: boolean;
  version: string;
}

export interface ClientInfoResponse {
  ip_address: string;
  hostname?: string;
  user_agent?: string;
  is_local_or_docker?: boolean;
}

export const ASSET_CATEGORY_META: Record<
  AssetCategory,
  { label: string; labelEn: string; defaultPort: number; badgeClass: string }
> = {
  server: {
    label: "Servidor / VM",
    labelEn: "Server / VM",
    defaultPort: 22,
    badgeClass: "bg-secondary text-foreground border-border font-mono",
  },
  network: {
    label: "Router / Switch / FW",
    labelEn: "Router / Switch / FW",
    defaultPort: 443,
    badgeClass: "bg-secondary text-foreground border-border font-mono",
  },
  workstation: {
    label: "Estación / PC",
    labelEn: "Workstation / PC",
    defaultPort: 3389,
    badgeClass: "bg-secondary text-foreground border-border font-mono",
  },
  pos: {
    label: "POS / Terminal",
    labelEn: "POS / Terminal",
    defaultPort: 9100,
    badgeClass: "bg-secondary text-foreground border-border font-mono",
  },
  printer: {
    label: "Impresora / Escáner",
    labelEn: "Printer / Scanner",
    defaultPort: 9100,
    badgeClass: "bg-secondary text-foreground border-border font-mono",
  },
  ups_iot: {
    label: "UPS / CCTV / IoT",
    labelEn: "UPS / CCTV / IoT",
    defaultPort: 80,
    badgeClass: "bg-secondary text-foreground border-border font-mono",
  },
  storage: {
    label: "NAS / Respaldo",
    labelEn: "NAS / Backup",
    defaultPort: 445,
    badgeClass: "bg-secondary text-foreground border-border font-mono",
  },
};

export const HEALTH_BADGE_STYLES: Record<
  EffectiveHealth,
  { label: string; labelEn: string; pill: string; dot: string }
> = {
  up: {
    label: "OPERATIVO",
    labelEn: "UP",
    pill: "bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30 font-mono",
    dot: "bg-emerald-600 dark:bg-emerald-400",
  },
  low: {
    label: "LENTO / DEGRADADO",
    labelEn: "LOW / DEGRADED",
    pill: "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/35 font-mono",
    dot: "bg-amber-600 dark:bg-amber-400",
  },
  down: {
    label: "CAÍDO",
    labelEn: "DOWN",
    pill: "bg-red-700/10 text-red-800 dark:text-red-300 border-red-700/35 font-mono",
    dot: "bg-red-600 dark:bg-red-400",
  },
  paused: {
    label: "PAUSADO",
    labelEn: "PAUSED",
    pill: "bg-secondary text-muted-foreground border-border font-mono",
    dot: "bg-muted-foreground",
  },
};

export function getCategoryLabel(category: AssetCategory, lang = "es"): string {
  const meta = ASSET_CATEGORY_META[category];
  if (!meta) return category;
  return lang === "en" ? meta.labelEn : meta.label;
}

export function getHealthBadge(status: EffectiveHealth, lang = "es") {
  const style = HEALTH_BADGE_STYLES[status] || HEALTH_BADGE_STYLES.up;
  return {
    ...style,
    text: lang === "en" ? style.labelEn : style.label,
  };
}

export function computeServerMetricsPercents(server?: Server | null): {
  cpuPct: number;
  ramPct: number;
  diskPct: number;
} {
  if (!server) {
    return { cpuPct: 0, ramPct: 0, diskPct: 0 };
  }
  const cpuPct = Math.round(Number(server.cpu_usage || 0) * 10) / 10;
  const ramTotal = Number(server.ram_total || 0);
  const ramUsed = Number(server.ram_used || 0);
  const ramPct = ramTotal > 0 ? Math.round((ramUsed / ramTotal) * 1000) / 10 : 0;

  const diskTotal = Number(server.disk_total || 0);
  const diskUsed = Number(server.disk_used || 0);
  const diskPct = diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 1000) / 10 : 0;

  return { cpuPct, ramPct, diskPct };
}

export function evaluateAssetHealth(
  asset: Partial<BusinessAsset>,
  linkedServer?: Server | null,
  linkedService?: Service | null,
  lang = "es"
): EvaluatedAssetHealth {
  const isEs = lang !== "en";
  const cpuThresh = asset.cpu_warn_threshold && asset.cpu_warn_threshold > 0 ? asset.cpu_warn_threshold : 80;
  const ramThresh = asset.ram_warn_threshold && asset.ram_warn_threshold > 0 ? asset.ram_warn_threshold : 80;
  const diskThresh = asset.disk_warn_threshold && asset.disk_warn_threshold > 0 ? asset.disk_warn_threshold : 85;
  const latencyThresh = asset.latency_warn_ms && asset.latency_warn_ms > 0 ? asset.latency_warn_ms : 500;

  const { cpuPct, ramPct, diskPct } = computeServerMetricsPercents(linkedServer);
  const responseMs = Number(linkedService?.responseTime || 0);
  const lastChecked = linkedService?.lastChecked || linkedServer?.last_checked || asset.updated;

  const downReasons: string[] = [];
  const lowReasons: string[] = [];

  if (linkedService) {
    if (linkedService.status === "down") {
      downReasons.push(
        isEs
          ? `Servicio "${linkedService.name}" reportado CAÍDO`
          : `Service "${linkedService.name}" reported DOWN`
      );
    } else if (linkedService.status === "warning") {
      lowReasons.push(
        isEs
          ? `Servicio "${linkedService.name}" en estado de ALERTA`
          : `Service "${linkedService.name}" in WARNING state`
      );
    }
    if (responseMs > latencyThresh && linkedService.status !== "paused") {
      lowReasons.push(
        isEs
          ? `Latencia alta ${responseMs}ms (> ${latencyThresh}ms)`
          : `High latency ${responseMs}ms (> ${latencyThresh}ms)`
      );
    }
  }

  if (linkedServer) {
    const conn = (linkedServer.connection || "").toLowerCase();
    if (linkedServer.status === "down" || conn === "disconnected" || conn === "offline") {
      downReasons.push(
        isEs
          ? `Agente de servidor "${linkedServer.name}" inaccesible (${linkedServer.connection || "caído"})`
          : `Server agent "${linkedServer.name}" unreachable (${linkedServer.connection || "down"})`
      );
    } else if (linkedServer.status === "warning") {
      lowReasons.push(
        isEs
          ? `Servidor "${linkedServer.name}" con alerta de RENDIMIENTO`
          : `Server "${linkedServer.name}" flagged WARNING`
      );
    }
    if (cpuPct >= cpuThresh) {
      lowReasons.push(
        isEs
          ? `Carga de CPU al ${cpuPct}% (umbral ${cpuThresh}%)`
          : `CPU load at ${cpuPct}% (threshold ${cpuThresh}%)`
      );
    }
    if (ramPct >= ramThresh) {
      lowReasons.push(
        isEs
          ? `Uso de memoria RAM al ${ramPct}% (umbral ${ramThresh}%)`
          : `Memory usage at ${ramPct}% (threshold ${ramThresh}%)`
      );
    }
    if (diskPct >= diskThresh) {
      lowReasons.push(
        isEs
          ? `Capacidad de disco al ${diskPct}% (umbral ${diskThresh}%)`
          : `Disk capacity at ${diskPct}% (threshold ${diskThresh}%)`
      );
    }
  }

  if (downReasons.length > 0) {
    return {
      status: "down",
      reasons: [...downReasons, ...lowReasons],
      cpuPct,
      ramPct,
      diskPct,
      responseMs,
      lastChecked,
    };
  }

  if (lowReasons.length > 0) {
    return {
      status: "low",
      reasons: lowReasons,
      cpuPct,
      ramPct,
      diskPct,
      responseMs,
      lastChecked,
    };
  }

  if (linkedService?.status === "paused" && (!linkedServer || linkedServer.status === "paused")) {
    return {
      status: "paused",
      reasons: [
        isEs
          ? "Sondas de monitoreo pausadas actualmente"
          : "Monitoring checks currently paused",
      ],
      cpuPct,
      ramPct,
      diskPct,
      responseMs,
      lastChecked,
    };
  }

  if (!linkedService && !linkedServer) {
    return {
      status: "up",
      reasons: [
        isEs
          ? "Registrado en inventario (vincula un servidor o servicio para sondeo continuo o usa Inspección Profunda)"
          : "Registered in inventory (link a server or service for live auto-polling, or use Closer Look probes)",
      ],
      cpuPct,
      ramPct,
      diskPct,
      responseMs,
      lastChecked,
    };
  }

  return {
    status: "up",
    reasons: [
      isEs
        ? "Toda la telemetría y conectividad dentro de umbrales óptimos"
        : "All telemetry and reachability checks within healthy thresholds",
    ],
    cpuPct,
    ramPct,
    diskPct,
    responseMs,
    lastChecked,
  };
}

export function formatDurationMs(nsOrMs: number | undefined): number {
  if (!nsOrMs || nsOrMs <= 0) return 0;
  // Go time.Duration serializes to JSON as nanoseconds; convert cleanly to ms when > 10_000
  if (nsOrMs > 10_000) {
    return Math.round((nsOrMs / 1_000_000) * 10) / 10;
  }
  return Math.round(nsOrMs * 10) / 10;
}

export function inferProbeTarget(
  asset?: Partial<BusinessAsset> | null,
  server?: Server | null,
  service?: Service | null
): { host: string; url: string; port: number } {
  const host =
    asset?.ip_address?.trim() ||
    server?.ip_address?.trim() ||
    service?.host?.trim() ||
    service?.domain?.trim() ||
    extractHostFromUrl(service?.url) ||
    server?.hostname?.trim() ||
    "127.0.0.1";

  const url =
    service?.url?.trim() ||
    (host.startsWith("http://") || host.startsWith("https://") ? host : `https://${host}`);

  const categoryPort =
    asset?.category && ASSET_CATEGORY_META[asset.category]
      ? ASSET_CATEGORY_META[asset.category].defaultPort
      : 80;
  const port = service?.port && service.port > 0 ? service.port : categoryPort;

  return { host, url, port };
}

function extractHostFromUrl(raw?: string): string {
  if (!raw) return "";
  try {
    return new URL(raw).hostname;
  } catch {
    return "";
  }
}

const INVENTORY_QUERY_KEYS = [
  ["business-assets"],
  ["topology-assets"],
  ["servers-for-assets"],
  ["topology-servers"],
  ["servers"],
  ["services-for-assets"],
  ["topology-services"],
  ["services"],
  ["ssl-certificates"],
  ["topology-ssl"],
  ["dockers"],
  ["topology-dockers"],
] as const;

export async function invalidateInventoryQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all(
    INVENTORY_QUERY_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey: [...queryKey] }))
  );
}

export const assetService = {
  async getAssetsStrict(): Promise<BusinessAsset[]> {
    return pb.collection("business_assets").getFullList<BusinessAsset>({
      sort: "name",
      requestKey: null,
    });
  },

  async getAssets(): Promise<BusinessAsset[]> {
    try {
      return await this.getAssetsStrict();
    } catch (error) {
      console.error("Failed to fetch business_assets:", error);
      return [];
    }
  },

  async createAsset(input: BusinessAssetInput): Promise<BusinessAsset> {
    return pb.collection("business_assets").create<BusinessAsset>(input);
  },

  async updateAsset(id: string, input: Partial<BusinessAssetInput>): Promise<BusinessAsset> {
    return pb.collection("business_assets").update<BusinessAsset>(id, input);
  },

  async deleteAsset(id: string): Promise<boolean> {
    await pb.collection("business_assets").delete(id);
    return true;
  },

  async getEngineHealth(): Promise<EngineHealthResponse> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(`${endpoint}/api/cejjas/health`);
    if (!res.ok) {
      throw new Error(`Health check failed with status ${res.status}`);
    }
    return res.json();
  },

  async getClientInfo(): Promise<ClientInfoResponse> {
    const endpoint = getCurrentEndpoint();
    const headers: Record<string, string> = {};
    if (pb.authStore.token) {
      headers.Authorization = pb.authStore.token;
    }
    const res = await fetch(`${endpoint}/api/cejjas/client-info`, { headers });
    if (!res.ok) {
      throw new Error(`Client info failed with status ${res.status}`);
    }
    return res.json();
  },

  async runProbe(req: ProbeRequest): Promise<ProbeResult> {
    const endpoint = getCurrentEndpoint();
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (pb.authStore.token) {
      headers.Authorization = pb.authStore.token;
    }

    const res = await fetch(`${endpoint}/api/cejjas/probe`, {
      method: "POST",
      headers,
      body: JSON.stringify(req),
    });

    const data = await res.json();
    if (!res.ok && !data?.error) {
      throw new Error(`Probe failed with HTTP ${res.status}`);
    }
    return data as ProbeResult;
  },
};
