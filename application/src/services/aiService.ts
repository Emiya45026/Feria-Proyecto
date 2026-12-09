import { pb, getCurrentEndpoint } from "@/lib/pocketbase";
import type { UserRole } from "@/services/authService";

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
  user_role?: UserRole;
  allowed_chat_modes?: AIChatMode[];
  default_chat_mode?: AIChatMode;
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
  conversation_id?: string;
  conversation_title?: string;
}

export interface AIChatStoredTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  chat_mode: AIChatMode;
  response?: AIChatResponse;
  error?: string;
}

export interface AIChatConversationSummary {
  id: string;
  title: string;
  chat_mode: AIChatMode;
  language: string;
  preview: string;
  message_count: number;
  last_message_at: string;
  created: string;
  updated: string;
}

export interface AIChatConversationDetail extends AIChatConversationSummary {
  messages: AIChatStoredTurn[];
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
  user_role?: UserRole;
  allowed_chat_modes?: AIChatMode[];
  default_chat_mode?: AIChatMode;
  max_conversations?: number;
  context_summary: AIChatContextSummary;
}

export interface AISecurityAuditItem {
  id: string;
  event_type: string;
  severity: "info" | "low" | "medium" | "high";
  actor_id: string;
  actor_email: string;
  actor_role: string;
  chat_mode: string;
  endpoint: string;
  ip_address: string;
  details: string;
  created: string;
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
  conversation_id?: string;
  conversation?: AIChatConversationSummary;
  user_turn_id?: string;
  assistant_turn_id?: string;
}

export interface AITopologyNodeSummary {
  id: string;
  parent_id?: string;
  label: string;
  kind: string;
  hardware_label?: string;
  branch: string;
  depth: number;
  status: string;
  criticality?: string;
  ip_or_host?: string;
  cpu_pct?: number;
  ram_pct?: number;
  disk_pct?: number;
  response_ms?: number;
  cascade_impacted: boolean;
  descendants_count: number;
  direct_children_count: number;
  reasons?: string[];
}

export interface AITopologyReviewRequest {
  language: "es" | "en";
  is_demo: boolean;
  branch_filter?: string;
  max_depth: number;
  branches: string[];
  stats: {
    total_infra: number;
    up_count: number;
    low_count: number;
    down_count: number;
    paused_count: number;
    impacted_count: number;
  };
  nodes: AITopologyNodeSummary[];
}

export interface AITopologyCompositionItem {
  category: string;
  label: string;
  count: number;
  vendors?: string[];
}

export interface AITopologySPOF {
  node_id: string;
  name: string;
  branch: string;
  status: string;
  dependent_count: number;
  risk_level: "critical" | "high" | "medium";
  reason: string;
}

export interface AITopologyRecommendation {
  priority: "critical" | "high" | "medium" | "low";
  area: "composition" | "structure" | "health" | "security";
  title: string;
  detail: string;
  focus_node_id?: string;
}

export interface AITopologyReviewResponse {
  mode: "live" | "fallback";
  provider: string;
  model: string;
  generated_at: string;
  health_score: number;
  grade: "optimal" | "watch" | "degraded" | "critical";
  executive_summary: string;
  composition_summary: string;
  composition_breakdown: AITopologyCompositionItem[];
  structure_summary: string;
  structure_findings: string[];
  health_summary: string;
  health_findings: string[];
  single_points_of_failure: AITopologySPOF[];
  recommendations: AITopologyRecommendation[];
  tokens_used?: number;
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

  async listConversations(params?: {
    mode?: AIChatMode;
    q?: string;
    limit?: number;
  }): Promise<AIChatConversationSummary[]> {
    const endpoint = getCurrentEndpoint();
    const qs = new URLSearchParams();
    if (params?.mode) qs.set("mode", params.mode);
    if (params?.q?.trim()) qs.set("q", params.q.trim());
    if (params?.limit) qs.set("limit", String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";

    const res = await fetch(`${endpoint}/api/cejjas/ai-chat/conversations${suffix}`, {
      headers: buildAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Failed to load conversations (HTTP ${res.status})`);
    }
    const data = await res.json();
    return Array.isArray(data?.items) ? (data.items as AIChatConversationSummary[]) : [];
  },

  async getConversation(id: string): Promise<AIChatConversationDetail> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(
      `${endpoint}/api/cejjas/ai-chat/conversations/${encodeURIComponent(id)}`,
      {
        headers: buildAuthHeaders(),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Failed to load conversation (HTTP ${res.status})`);
    }
    return data as AIChatConversationDetail;
  },

  async createConversation(payload?: {
    title?: string;
    chat_mode?: AIChatMode;
    language?: "es" | "en";
  }): Promise<AIChatConversationDetail> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(`${endpoint}/api/cejjas/ai-chat/conversations`, {
      method: "POST",
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Failed to create conversation (HTTP ${res.status})`);
    }
    return data as AIChatConversationDetail;
  },

  async renameConversation(id: string, title: string): Promise<AIChatConversationSummary> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(
      `${endpoint}/api/cejjas/ai-chat/conversations/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: buildAuthHeaders(),
        body: JSON.stringify({ title }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Failed to rename conversation (HTTP ${res.status})`);
    }
    return data as AIChatConversationSummary;
  },

  async deleteConversation(id: string): Promise<void> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(
      `${endpoint}/api/cejjas/ai-chat/conversations/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: buildAuthHeaders(),
      }
    );
    if (!res.ok) {
      let msg = `Failed to delete conversation (HTTP ${res.status})`;
      try {
        const data = await res.json();
        if (data?.error) msg = data.error;
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(msg);
    }
  },

  async reviewTopology(req: AITopologyReviewRequest): Promise<AITopologyReviewResponse> {
    const endpoint = getCurrentEndpoint();
    const res = await fetch(`${endpoint}/api/cejjas/ai-topology-review`, {
      method: "POST",
      headers: buildAuthHeaders(),
      cache: "no-store",
      body: JSON.stringify(req),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Topology AI review failed with HTTP ${res.status}`);
    }
    return data as AITopologyReviewResponse;
  },

  async getSecurityAudit(limit = 50, eventType?: string): Promise<AISecurityAuditItem[]> {
    const endpoint = getCurrentEndpoint();
    const qs = new URLSearchParams();
    qs.set("limit", String(limit));
    if (eventType?.trim()) qs.set("event_type", eventType.trim());

    const res = await fetch(`${endpoint}/api/cejjas/ai-security-audit?${qs.toString()}`, {
      headers: buildAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Failed to load security audit (HTTP ${res.status})`);
    }
    const data = await res.json();
    return Array.isArray(data?.items) ? (data.items as AISecurityAuditItem[]) : [];
  },
};
