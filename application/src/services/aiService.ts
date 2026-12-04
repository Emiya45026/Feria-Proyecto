import { pb, getCurrentEndpoint } from "@/lib/pocketbase";

export interface AIMetricsSnapshot {
  cpu_pct: number;
  ram_pct: number;
  disk_pct: number;
  response_ms: number;
}

export interface AISamplePoint {
  time: string;
  cpu?: number;
  ram?: number;
  latency?: number;
}

export interface AIProbeSummary {
  type: string;
  host: string;
  port?: number;
  success: boolean;
  response_ms?: number;
  error?: string;
  details?: string;
  packet_loss?: number;
  http_status_code?: number;
  ssl_days_left?: number;
}

export interface AIDiagnoseRequest {
  language: "es" | "en";
  force_refresh?: boolean;
  target_key?: string;
  asset_id?: string;
  server_id?: string;
  service_id?: string;
  target_name: string;
  target_type: "asset" | "server" | "service";
  asset_tag?: string;
  category?: string;
  branch?: string;
  ip_address?: string;
  os_firmware?: string;
  status: string;
  criticality?: string;
  reasons: string[];
  metrics?: AIMetricsSnapshot;
  recent_samples?: AISamplePoint[];
  probe_result?: AIProbeSummary;
  probe_errors?: string[];
  upstream_name?: string;
  downstream_names?: string[];
}

export interface AIRemediationStep {
  title: string;
  detail: string;
  command?: string;
}

export interface AIDiagnoseResponse {
  record_id?: string;
  target_key?: string;
  target_name?: string;
  target_type?: string;
  ip_address?: string;
  os_family?: string;
  mode: "live" | "fallback";
  provider: string;
  model: string;
  cached: boolean;
  generated_at: string;
  severity: "critical" | "high" | "medium" | "low";
  confidence: number;
  tokens_used?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  recurrence_count?: number;
  filtered_commands_count?: number;
  summary: string;
  probable_root_cause: string;
  blast_radius_assessment: string;
  security_observations: string[];
  remediation_steps: AIRemediationStep[];
  suggested_incident_title: string;
  suggested_incident_impact: "critical" | "major" | "minor";
  fallback_notice?: string;
}

export interface AIStatusResponse {
  ai_configured: boolean;
  ai_provider: string;
  ai_model: string;
  ai_reasoning_effort?: string;
  ai_mode: "live" | "fallback";
  rate_limit_per_min?: number;
}

export type AIChatMode = "executive" | "technical";

export interface AIChatHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export interface AIChatRequest {
  language: "es" | "en";
  chat_mode: AIChatMode;
  message: string;
  history?: AIChatHistoryItem[];
}

export interface AIChatContextSummary {
  services_total: number;
  services_up: number;
  services_warning: number;
  services_down: number;
  services_paused: number;
  servers_total: number;
  servers_up: number;
  servers_down: number;
  servers_high_load: number;
  assets_total: number;
  critical_assets: number;
  ssl_total: number;
  ssl_at_risk: number;
  ssl_expired: number;
  dockers_total: number;
  dockers_down: number;
  open_incidents: number;
  active_maintenance: number;
  collected_at: string;
}

export interface AIChatContextResponse {
  ai_configured: boolean;
  ai_provider: string;
  ai_model: string;
  ai_reasoning_effort?: string;
  ai_mode: "live" | "fallback";
  context_summary: AIChatContextSummary;
}

export interface AIChatResponse {
  mode: "live" | "fallback";
  chat_mode: AIChatMode;
  provider: string;
  model: string;
  generated_at: string;
  tokens_used?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
  reply: string;
  highlights: string[];
  suggested_actions: string[];
  suggested_commands?: string[];
  follow_up_questions: string[];
  context_summary: AIChatContextSummary;
  filtered_commands_count?: number;
  fallback_notice?: string;
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (pb.authStore.token) {
    headers.Authorization = pb.authStore.token;
  }
  return headers;
}

export const aiService = {
  async getStatus(): Promise<AIStatusResponse> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(`${endpoint}/api/cejjas/ai-status`, {
      headers: buildAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`AI status failed with HTTP ${res.status}`);
    }
    return res.json();
  },

  async getHistory(targetKey?: string, limit = 10): Promise<AIDiagnoseResponse[]> {
    const endpoint = getCurrentEndpoint();
    const params = new URLSearchParams();
    if (targetKey) params.set("target_key", targetKey);
    params.set("limit", String(limit));

    const res = await fetch(`${endpoint}/api/cejjas/ai-history?${params.toString()}`, {
      headers: buildAuthHeaders(),
    });
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    return Array.isArray(data?.items) ? (data.items as AIDiagnoseResponse[]) : [];
  },

  async diagnose(req: AIDiagnoseRequest): Promise<AIDiagnoseResponse> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(`${endpoint}/api/cejjas/ai-diagnose`, {
      method: "POST",
      headers: buildAuthHeaders(),
      body: JSON.stringify(req),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `AI diagnosis failed with HTTP ${res.status}`);
    }
    return data as AIDiagnoseResponse;
  },

  async getChatContext(): Promise<AIChatContextResponse> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(`${endpoint}/api/cejjas/ai-chat-context`, {
      headers: buildAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`AI chat context failed with HTTP ${res.status}`);
    }
    return res.json();
  },

  async chat(req: AIChatRequest): Promise<AIChatResponse> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(`${endpoint}/api/cejjas/ai-chat`, {
      method: "POST",
      headers: buildAuthHeaders(),
      body: JSON.stringify(req),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `AI chat failed with HTTP ${res.status}`);
    }
    return data as AIChatResponse;
  },
};
