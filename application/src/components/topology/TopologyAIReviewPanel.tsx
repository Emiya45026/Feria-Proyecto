import React from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Crosshair,
  GitBranch,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { AITopologyReviewResponse } from "@/services/aiService";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface TopologyAIReviewPanelProps {
  review: AITopologyReviewResponse | null;
  loading: boolean;
  error: string | null;
  language: string;
  onRefresh: () => void;
  onClose: () => void;
  onFocusNode: (nodeId: string) => void;
  onAskInChat: () => void;
}

function getGradeBadge(grade: AITopologyReviewResponse["grade"], isEs: boolean) {
  switch (grade) {
    case "critical":
      return {
        label: isEs ? "CRÍTICO" : "CRITICAL",
        cls: "bg-red-700/12 text-red-800 dark:text-red-300 border-red-700/35",
      };
    case "degraded":
      return {
        label: isEs ? "DEGRADADO" : "DEGRADED",
        cls: "bg-amber-700/12 text-amber-800 dark:text-amber-300 border-amber-700/35",
      };
    case "watch":
      return {
        label: isEs ? "EN OBSERVACIÓN" : "WATCH",
        cls: "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/30",
      };
    default:
      return {
        label: isEs ? "ÓPTIMO" : "OPTIMAL",
        cls: "bg-emerald-700/12 text-emerald-800 dark:text-emerald-300 border-emerald-700/35",
      };
  }
}

function getPriorityStyle(priority: string, isEs: boolean) {
  switch (priority) {
    case "critical":
      return {
        label: isEs ? "CRÍTICA" : "CRITICAL",
        cls: "bg-red-700/12 text-red-800 dark:text-red-300 border-red-700/35",
      };
    case "high":
      return {
        label: isEs ? "ALTA" : "HIGH",
        cls: "bg-amber-700/12 text-amber-800 dark:text-amber-300 border-amber-700/35",
      };
    case "medium":
      return {
        label: isEs ? "MEDIA" : "MEDIUM",
        cls: "bg-secondary text-foreground border-border",
      };
    default:
      return {
        label: isEs ? "BAJA" : "LOW",
        cls: "bg-secondary text-muted-foreground border-border",
      };
  }
}

export const TopologyAIReviewPanel: React.FC<TopologyAIReviewPanelProps> = ({
  review,
  loading,
  error,
  language,
  onRefresh,
  onClose,
  onFocusNode,
  onAskInChat,
}) => {
  const isEs = language !== "en";
  const maxCategoryCount = review
    ? Math.max(1, ...review.composition_breakdown.map((item) => item.count))
    : 1;
  const gradeMeta = review ? getGradeBadge(review.grade, isEs) : null;

  return (
    <section
      aria-label={isEs ? "Revisión IA de Topología" : "AI Topology Review"}
      className="cyber-panel overflow-hidden animate-cejjas-fade-slide"
    >
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-border bg-secondary/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-primary-foreground shrink-0">
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-display font-semibold text-foreground leading-none">
                {isEs ? "Revisión IA de Topología" : "AI Topology Review"}
              </h2>
              {review && gradeMeta && (
                <Badge variant="outline" className={`font-mono text-[10px] ${gradeMeta.cls}`}>
                  {gradeMeta.label} · {review.health_score}/100
                </Badge>
              )}
              {review && (
                <Badge
                  variant="outline"
                  className="font-mono text-[10px] bg-card text-muted-foreground border-border"
                >
                  <Sparkles className="h-2.5 w-2.5 mr-1 text-[hsl(var(--clay))]" />
                  {review.mode === "live"
                    ? `${review.provider} · ${review.model}`
                    : isEs
                      ? "Auditoría Local ViperIDS"
                      : "ViperIDS Local Audit"}
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {isEs
                ? "Evaluación integral de composición de hardware, estructura jerárquica, SPOFs y estado operativo."
                : "Comprehensive assessment of hardware composition, tree structure, SPOFs, and operational state."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1.5"
            onClick={onAskInChat}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {isEs ? "Abrir en Chat IA" : "Open in AI Chat"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1.5"
            disabled={loading}
            onClick={onRefresh}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {isEs ? "Re-analizar" : "Re-analyze"}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={onClose}
            aria-label={isEs ? "Cerrar revisión IA" : "Close AI review"}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Loading / Error / Report Body */}
      <div className="p-4 space-y-4">
        {loading && !review ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs font-mono text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-foreground" />
            <span>
              {isEs
                ? "Analizando composición, jerarquía de dependencias y estado operativo..."
                : "Analyzing hardware composition, dependency hierarchy, and live operational state..."}
            </span>
          </div>
        ) : error ? (
          <div className="rounded-sm border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </span>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onRefresh}>
              {isEs ? "Reintentar" : "Retry"}
            </Button>
          </div>
        ) : review ? (
          <>
            {review.fallback_notice && (
              <div className="rounded-sm border border-border bg-secondary/45 px-3 py-1.5 text-[11px] font-mono text-muted-foreground flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-[hsl(var(--clay))] shrink-0" />
                <span>{review.fallback_notice}</span>
              </div>
            )}

            {/* Executive Summary Strip */}
            <div className="rounded-sm border border-border bg-secondary/30 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <p className="text-xs sm:text-sm text-foreground leading-relaxed">
                {review.executive_summary}
              </p>
              <div className="shrink-0 flex items-center gap-3 border-t md:border-t-0 md:border-l border-border pt-2.5 md:pt-0 md:pl-4">
                <div className="text-right">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                    {isEs ? "Resiliencia" : "Resilience"}
                  </div>
                  <div className="text-2xl font-display font-semibold tabular-nums leading-none mt-0.5">
                    {review.health_score}
                    <span className="text-xs font-mono text-muted-foreground">/100</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3 Core Pillars: Composition · Structure · Operational State */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* 1. Composition */}
              <div className="rounded-sm border border-border bg-card p-3.5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-foreground">
                  <Layers className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                  <span>{isEs ? "1. Composición" : "1. Composition"}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {review.composition_summary}
                </p>
                <div className="space-y-2 pt-1">
                  {review.composition_breakdown.map((item) => (
                    <div key={item.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-foreground truncate">{item.label}</span>
                        <span className="font-mono text-[11px] tabular-nums text-muted-foreground shrink-0">
                          {item.count}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                        <div
                          className="h-full bg-primary/75 rounded-full"
                          style={{
                            width: `${Math.max(10, Math.round((item.count / maxCategoryCount) * 100))}%`,
                          }}
                        />
                      </div>
                      {item.vendors && item.vendors.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {item.vendors.slice(0, 3).map((v) => (
                            <span
                              key={v}
                              className="rounded-sm bg-secondary/70 border border-border/70 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground"
                            >
                              {v}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Structure & Single Points of Failure */}
              <div className="rounded-sm border border-border bg-card p-3.5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-foreground">
                  <GitBranch className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                  <span>{isEs ? "2. Estructura y SPOFs" : "2. Structure & SPOFs"}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {review.structure_summary}
                </p>

                {review.structure_findings.length > 0 && (
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {review.structure_findings.map((finding, idx) => (
                      <li key={idx} className="leading-relaxed">
                        • {finding}
                      </li>
                    ))}
                  </ul>
                )}

                {review.single_points_of_failure.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-border/70">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      {isEs ? "Puntos Únicos de Fallo (Clic para enfocar 3D)" : "Single Points of Failure (Click to focus 3D)"}
                    </div>
                    {review.single_points_of_failure.map((spof) => {
                      const pStyle = getPriorityStyle(spof.risk_level, isEs);
                      return (
                        <button
                          key={spof.node_id}
                          type="button"
                          onClick={() => onFocusNode(spof.node_id)}
                          className="w-full text-left rounded-sm border border-border/80 bg-secondary/35 hover:bg-secondary px-2.5 py-2 transition-colors space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground truncate flex items-center gap-1.5">
                              <Crosshair className="h-3 w-3 text-[hsl(var(--clay))] shrink-0" />
                              {spof.name}
                            </span>
                            <Badge variant="outline" className={`font-mono text-[9px] shrink-0 ${pStyle.cls}`}>
                              +{spof.dependent_count} dep.
                            </Badge>
                          </div>
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            {spof.reason}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Operational State & Recommendations */}
              <div className="rounded-sm border border-border bg-card p-3.5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-foreground">
                  <Activity className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                  <span>{isEs ? "3. Estado y Acciones" : "3. State & Actions"}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {review.health_summary}
                </p>

                {review.health_findings.length > 0 && (
                  <ul className="space-y-1.5 text-xs text-muted-foreground">
                    {review.health_findings.map((finding, idx) => (
                      <li key={idx} className="leading-relaxed flex items-start gap-1.5">
                        {review.grade === "optimal" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                        )}
                        <span>{finding}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {review.recommendations.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-border/70">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      {isEs ? "Recomendaciones Priorizadas" : "Prioritized Recommendations"}
                    </div>
                    {review.recommendations.map((rec, idx) => {
                      const pStyle = getPriorityStyle(rec.priority, isEs);
                      return (
                        <div
                          key={idx}
                          className="rounded-sm border border-border/80 bg-secondary/30 p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground">{rec.title}</span>
                            <Badge variant="outline" className={`font-mono text-[9px] shrink-0 ${pStyle.cls}`}>
                              {pStyle.label}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            {rec.detail}
                          </p>
                          {rec.focus_node_id && (
                            <button
                              type="button"
                              onClick={() => onFocusNode(rec.focus_node_id!)}
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-foreground underline underline-offset-2 hover:text-[hsl(var(--clay))]"
                            >
                              <Crosshair className="h-3 w-3" />
                              {isEs ? "Enfocar nodo en 3D" : "Focus node in 3D"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
};
