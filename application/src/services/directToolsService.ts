import { pb, getCurrentEndpoint } from "@/lib/pocketbase";

export type DirectToolName = "nmap" | "nuclei" | "prometheus";

export interface DirectToolBinaryStatus {
  available: boolean;
  binary_path?: string;
  version?: string;
  install_hint_linux: string;
  install_hint_windows: string;
}

export interface DirectPrometheusStatus {
  available: boolean;
  reachable: boolean;
  url: string;
  binary_path?: string;
  version?: string;
  blackbox_url: string;
  blackbox_reachable: boolean;
  active_targets: number;
  up_targets: number;
  down_targets: number;
  error?: string;
  install_hint_linux: string;
  install_hint_windows: string;
}

export interface DirectToolsStatusResponse {
  os: string;
  arch: string;
  checked_at: string;
  nmap: DirectToolBinaryStatus;
  nuclei: DirectToolBinaryStatus;
  prometheus: DirectPrometheusStatus;
}

export type NmapProfile = "quick" | "services" | "web" | "custom-ports";

export interface NmapPortResult {
  port: number;
  protocol: string;
  state: string;
  reason?: string;
  service?: string;
  product?: string;
  version?: string;
  extra_info?: string;
}

export interface NmapHostResult {
  address: string;
  addr_type?: string;
  hostname?: string;
  status: string;
  ports: NmapPortResult[];
}

export interface NmapScanResponse {
  run_id?: string;
  tool: "nmap";
  target: string;
  target_label?: string;
  profile: string;
  status: "ok" | "warning" | "error";
  nmap_version?: string;
  command_preview: string;
  duration_ms: number;
  elapsed_sec?: string;
  open_ports_count: number;
  hosts: NmapHostResult[];
  summary: string;
  error?: string;
  executed_at: string;
}

export type NucleiProfile = "headers-tls" | "tech-detect" | "misconfig";

export interface NucleiFinding {
  template_id: string;
  name: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  type?: string;
  matched_at: string;
  host?: string;
  description?: string;
  tags?: string[];
  reference?: string[];
  cve_ids?: string[];
  matcher_name?: string;
  extracted_results?: string[];
}

export interface NucleiSeverityCounts {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export interface NucleiScanResponse {
  run_id?: string;
  tool: "nuclei";
  target: string;
  target_label?: string;
  profile: string;
  status: "ok" | "warning" | "error";
  nuclei_version?: string;
  command_preview: string;
  duration_ms: number;
  findings_count: number;
  high_risk_count: number;
  severity_counts: NucleiSeverityCounts;
  findings: NucleiFinding[];
  summary: string;
  warning?: string;
  error?: string;
  executed_at: string;
}

export interface PrometheusTargetItem {
  job: string;
  instance: string;
  health: "up" | "down" | "unknown" | string;
  last_error?: string;
  last_scrape?: string;
  last_scrape_duration_ms: number;
  scrape_url?: string;
  labels?: Record<string, string>;
}

export interface PrometheusOverviewResponse {
  tool: "prometheus";
  prometheus_url: string;
  reachable: boolean;
  blackbox_url: string;
  blackbox_reachable: boolean;
  active_targets: number;
  up_targets: number;
  down_targets: number;
  targets: PrometheusTargetItem[];
  duration_ms: number;
  error?: string;
  checked_at: string;
}

export interface PrometheusSeriesItem {
  metric: Record<string, string>;
  instance?: string;
  job?: string;
  value: number;
  formatted_value: string;
  timestamp: number;
}

export interface PrometheusQueryResponse {
  run_id?: string;
  tool: "prometheus";
  prometheus_url: string;
  preset: string;
  query: string;
  result_type?: string;
  status: "ok" | "warning" | "error";
  series_count: number;
  series: PrometheusSeriesItem[];
  duration_ms: number;
  summary: string;
  error?: string;
  executed_at: string;
}

export interface BlackboxProbeResponse {
  run_id?: string;
  tool: "prometheus";
  blackbox_url: string;
  target: string;
  target_label?: string;
  module: string;
  status: "ok" | "warning" | "error";
  success: boolean;
  duration_ms: number;
  http_status_code?: number;
  ssl_days_left?: number | null;
  ip_protocol?: number;
  metrics?: Record<string, number>;
  summary: string;
  error?: string;
  executed_at: string;
}

export interface DirectToolRunItem {
  id: string;
  tool: DirectToolName;
  target: string;
  target_label?: string;
  profile: string;
  status: "ok" | "warning" | "error";
  duration_ms: number;
  summary: string;
  findings_count: number;
  high_risk_count: number;
  result?: unknown;
  requested_by?: string;
  created: string;
}

function getBaseUrl(): string {
  const endpoint = getCurrentEndpoint();
  return endpoint === "/" ? "" : endpoint.replace(/\/$/, "");
}

function buildAuthHeaders(json = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers["Content-Type"] = "application/json";
  if (pb.authStore.token) {
    headers["Authorization"] = `Bearer ${pb.authStore.token}`;
  }
  return headers;
}

async function parseApiResponse<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  const contentType = (resp.headers.get("content-type") || "").toLowerCase();
  let data: Record<string, unknown> | null = null;
  let parsedOk = false;
  if (text) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object") {
        data = parsed as Record<string, unknown>;
        parsedOk = true;
      }
    } catch {
      parsedOk = false;
    }
  }
  if (!resp.ok) {
    const msg =
      (typeof data?.error === "string" && data.error) ||
      (typeof data?.message === "string" && data.message) ||
      `HTTP ${resp.status}`;
    const err = new Error(msg) as Error & { toolUnavailable?: boolean; status?: number };
    err.toolUnavailable = Boolean(data?.tool_unavailable);
    err.status = resp.status;
    throw err;
  }
  if (!parsedOk || contentType.includes("text/html")) {
    throw new Error("El backend devolvió una respuesta no JSON (endpoint no disponible en la versión en ejecución).");
  }
  return data as unknown as T;
}

export const directToolsService = {
  async getStatus(prometheusUrl?: string, blackboxUrl?: string): Promise<DirectToolsStatusResponse> {
    const params = new URLSearchParams();
    if (prometheusUrl?.trim()) params.set("prometheus_url", prometheusUrl.trim());
    if (blackboxUrl?.trim()) params.set("blackbox_url", blackboxUrl.trim());
    const qs = params.toString() ? `?${params.toString()}` : "";
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/status${qs}`, {
      method: "GET",
      cache: "no-store",
      headers: buildAuthHeaders(false),
    });
    return parseApiResponse<DirectToolsStatusResponse>(resp);
  },

  async runNmap(payload: {
    target: string;
    target_label?: string;
    profile: NmapProfile;
    custom_ports?: string;
  }): Promise<NmapScanResponse> {
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/nmap`, {
      method: "POST",
      cache: "no-store",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    return parseApiResponse<NmapScanResponse>(resp);
  },

  async runNuclei(payload: {
    target: string;
    target_label?: string;
    profile: NucleiProfile;
  }): Promise<NucleiScanResponse> {
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/nuclei`, {
      method: "POST",
      cache: "no-store",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    return parseApiResponse<NucleiScanResponse>(resp);
  },

  async getPrometheusOverview(payload?: {
    prometheus_url?: string;
    blackbox_url?: string;
  }): Promise<PrometheusOverviewResponse> {
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/prometheus/overview`, {
      method: "POST",
      cache: "no-store",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload || {}),
    });
    return parseApiResponse<PrometheusOverviewResponse>(resp);
  },

  async runPrometheusQuery(payload: {
    prometheus_url?: string;
    preset?: string;
    query?: string;
    save_history?: boolean;
  }): Promise<PrometheusQueryResponse> {
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/prometheus/query`, {
      method: "POST",
      cache: "no-store",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    return parseApiResponse<PrometheusQueryResponse>(resp);
  },

  async runBlackboxProbe(payload: {
    blackbox_url?: string;
    target: string;
    target_label?: string;
    module: "http_2xx" | "tcp_connect" | "icmp";
  }): Promise<BlackboxProbeResponse> {
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/prometheus/blackbox-probe`, {
      method: "POST",
      cache: "no-store",
      headers: buildAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    return parseApiResponse<BlackboxProbeResponse>(resp);
  },

  async getHistory(tool?: DirectToolName | "", limit = 30): Promise<DirectToolRunItem[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (tool) params.set("tool", tool);
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/history?${params.toString()}`, {
      method: "GET",
      cache: "no-store",
      headers: buildAuthHeaders(false),
    });
    const data = await parseApiResponse<{ items: DirectToolRunItem[] }>(resp);
    return data.items || [];
  },

  async deleteHistoryItem(id: string): Promise<void> {
    const resp = await fetch(`${getBaseUrl()}/api/cejjas/tools/history/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: buildAuthHeaders(false),
    });
    await parseApiResponse<{ deleted: boolean }>(resp);
  },
};
