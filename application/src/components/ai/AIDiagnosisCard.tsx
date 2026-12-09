import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  GitBranch,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  AIDiagnoseRequest,
  AIDiagnoseResponse,
  aiService,
} from "@/services/aiService";
import { incidentService } from "@/services/incidentService";
import { pb } from "@/lib/pocketbase";

interface AIDiagnosisCardProps {
  resetKey: string;
  targetKey: string;
  buildRequest: (forceRefresh: boolean) => AIDiagnoseRequest;
  serviceId?: string;
  affectedSystems: string;
  onIncidentCreated?: () => void;
}

const SEVERITY_META: Record<
  AIDiagnoseResponse["severity"],
  { labelEs: string; labelEn: string; className: string }
> = {
  critical: {
    labelEs: "CRÍTICA",
    labelEn: "CRITICAL",
    className: "bg-red-700/10 text-red-800 dark:text-red-300 border-red-700/35",
  },
  high: {
    labelEs: "ALTA",
    labelEn: "HIGH",
    className: "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/35",
  },
  medium: {
    labelEs: "MEDIA",
    labelEn: "MEDIUM",
    className: "bg-secondary text-foreground border-border",
  },
  low: {
    labelEs: "BAJA",
    labelEn: "LOW",
    className: "bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30",
  },
};

export const AIDiagnosisCard: React.FC<AIDiagnosisCardProps> = ({
  resetKey,
  targetKey,
  buildRequest,
  serviceId,
  affectedSystems,
  onIncidentCreated,
}) => {
  const { toast } = useToast();
  const { language } = useLanguage();
  const isEs = language !== "en";

  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [diagnosis, setDiagnosis] = useState<AIDiagnoseResponse | null>(null);
  const [history, setHistory] = useState<AIDiagnoseResponse[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setDiagnosis(null);
    setHistory([]);
    setShowHistory(false);
    setCopiedIdx(null);

    if (!targetKey) return;

    const loadPersisted = async () => {
      setLoadingHistory(true);
      try {
        const items = await aiService.getHistory(targetKey, 5);
        if (!active) return;
        setHistory(items);
        if (items.length > 0) {
          setDiagnosis(items[0]);
        }
      } catch {
        // Non-blocking history lookup
      } finally {
        if (active) setLoadingHistory(false);
      }
    };

    loadPersisted();
    return () => {
      active = false;
    };
  }, [resetKey, targetKey]);

  const handleAnalyze = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const payload = buildRequest(forceRefresh);
      const result = await aiService.diagnose({
        ...payload,
        target_key: payload.target_key || targetKey,
      });
      setDiagnosis(result);
      setHistory((prev) => {
        const deduped = prev.filter((h) => !result.record_id || h.record_id !== result.record_id);
        return [result, ...deduped].slice(0, 5);
      });
    } catch (err) {
      toast({
        title: isEs ? "Error en diagnóstico IA" : "AI Diagnosis Error",
        description:
          err instanceof Error
            ? err.message
            : isEs
            ? "No se pudo consultar el motor de diagnóstico IA"
            : "Could not reach AI diagnosis endpoint",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCommand = async (cmd: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      toast({
        title: isEs ? "No se pudo copiar" : "Copy failed",
        variant: "destructive",
      });
    }
  };

  const handleEscalateWithAI = async () => {
    if (!diagnosis) return;
    setEscalating(true);
    try {
      const stepsFormatted = diagnosis.remediation_steps
        .map(
          (s, i) =>
            `${i + 1}. ${s.title}: ${s.detail}${s.command ? ` [cmd: ${s.command}]` : ""}`
        )
        .join("\n");

      const secFormatted = diagnosis.security_observations
        .map((obs) => `- ${obs}`)
        .join("\n");

      const priorityMap: Record<AIDiagnoseResponse["severity"], string> = {
        critical: "critical",
        high: "high",
        medium: "medium",
        low: "low",
      };

      const description = isEs
        ? [
            `Diagnóstico generado por ViperIDS IA (${diagnosis.provider} / ${diagnosis.model} • modo ${diagnosis.mode}).`,
            ``,
            `Resumen: ${diagnosis.summary}`,
            `Impacto en cadena: ${diagnosis.blast_radius_assessment}`,
            secFormatted ? `\nObservaciones de seguridad:\n${secFormatted}` : "",
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `Diagnosis generated by ViperIDS AI (${diagnosis.provider} / ${diagnosis.model} • ${diagnosis.mode} mode).`,
            ``,
            `Summary: ${diagnosis.summary}`,
            `Blast radius: ${diagnosis.blast_radius_assessment}`,
            secFormatted ? `\nSecurity observations:\n${secFormatted}` : "",
          ]
            .filter(Boolean)
            .join("\n");

      await incidentService.createIncident({
        title: diagnosis.suggested_incident_title,
        description,
        status: "investigating",
        impact: diagnosis.suggested_incident_impact,
        affected_systems: affectedSystems,
        priority: priorityMap[diagnosis.severity] || "high",
        service_id: serviceId || "",
        root_cause: diagnosis.probable_root_cause,
        resolution_steps: stepsFormatted,
        created_by: pb.authStore.record?.id || "system",
      });

      toast({
        title: isEs ? "Incidente escalado con diagnóstico IA" : "Incident escalated with AI diagnosis",
        description: diagnosis.suggested_incident_title,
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

  const severityStyle = diagnosis ? SEVERITY_META[diagnosis.severity] || SEVERITY_META.medium : null;

  return (
    <div className="rounded-sm border border-border border-t-2 border-t-[hsl(var(--clay))] bg-card p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Bot className="h-4 w-4 text-[hsl(var(--clay))] shrink-0" />
          <h3 className="text-base font-display font-medium text-foreground">
            {isEs ? "Copiloto de Diagnóstico IA" : "AI Root-Cause Copilot"}
          </h3>
          {diagnosis && (
            <Badge
              variant="outline"
              className={
                diagnosis.mode === "live"
                  ? "font-mono text-[10px] bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30"
                  : "font-mono text-[10px] bg-secondary text-muted-foreground border-border"
              }
            >
              {diagnosis.mode === "live"
                ? `${diagnosis.provider.toUpperCase()} • ${diagnosis.model}`
                : isEs
                ? "MODO LOCAL / FALLBACK"
                : "LOCAL FALLBACK"}
            </Badge>
          )}
          {diagnosis?.cached && (
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              CACHE
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {history.length > 1 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowHistory((v) => !v)}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            >
              <History className="h-3.5 w-3.5 mr-1" />
              {history.length}
            </Button>
          )}
          {diagnosis ? (
            <Button
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => handleAnalyze(true)}
              className="h-7 text-xs"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              )}
              {isEs ? "Re-analizar" : "Re-analyze"}
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={loading}
              onClick={() => handleAnalyze(false)}
              className="h-7 text-xs editorial-cta bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 mr-1.5 text-[hsl(var(--clay))]" />
              )}
              {loading
                ? isEs
                  ? "Analizando..."
                  : "Analyzing..."
                : isEs
                ? "Diagnosticar con IA"
                : "Diagnose with AI"}
            </Button>
          )}
        </div>
      </div>

      {showHistory && history.length > 1 && (
        <div className="rounded-sm border border-border bg-background p-2 space-y-1">
          <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground px-1">
            {isEs ? "Historial Persistido (Últimos 5)" : "Persisted History (Last 5)"}
          </div>
          {history.map((item, idx) => (
            <button
              key={item.record_id || idx}
              type="button"
              onClick={() => {
                setDiagnosis(item);
                setShowHistory(false);
              }}
              className={`w-full text-left px-2 py-1.5 rounded-sm text-[11px] flex items-center justify-between gap-2 transition-colors duration-150 ${
                diagnosis?.record_id && diagnosis.record_id === item.record_id
                  ? "bg-secondary text-foreground border border-border font-medium"
                  : "hover:bg-accent text-muted-foreground"
              }`}
            >
              <span className="truncate">{item.suggested_incident_title}</span>
              <span className="font-mono text-[10px] shrink-0">
                {(item.generated_at || "").slice(0, 16).replace("T", " ")}
              </span>
            </button>
          ))}
        </div>
      )}

      {!diagnosis && !loading && !loadingHistory && (
        <p className="text-xs text-muted-foreground leading-relaxed">
          {isEs
            ? "Correlaciona métricas, sondas en vivo, historial de incidentes y dependencias de red para proponer causa raíz, observaciones de seguridad y comandos adaptados al SO."
            : "Correlates telemetry, live probes, incident history, and topology dependencies to propose root cause, security observations, and OS-tailored remediation commands."}
        </p>
      )}

      {(loading || loadingHistory) && !diagnosis && (
        <div className="py-5 flex items-center justify-center gap-2 text-xs text-muted-foreground font-mono">
          <Loader2 className="h-4 w-4 animate-spin text-[hsl(var(--clay))]" />
          {loading
            ? isEs
              ? "Sanitizando telemetría, consultando historial y generando diagnóstico..."
              : "Sanitizing telemetry, checking history, and generating diagnosis..."
            : isEs
            ? "Cargando historial persistido..."
            : "Loading persisted history..."}
        </div>
      )}

      {diagnosis && (
        <div className="space-y-3.5 text-xs">
          {diagnosis.fallback_notice && (
            <div className="rounded-sm border border-amber-700/30 bg-amber-700/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
              <span>{diagnosis.fallback_notice}</span>
            </div>
          )}

          {/* Severity + Confidence + OS + Recurrence + Tokens */}
          <div className="flex flex-wrap items-center gap-1.5">
            {severityStyle && (
              <Badge variant="outline" className={`font-mono text-[11px] ${severityStyle.className}`}>
                {isEs ? `SEVERIDAD: ${severityStyle.labelEs}` : `SEVERITY: ${severityStyle.labelEn}`}
              </Badge>
            )}
            <Badge variant="outline" className="font-mono text-[11px] border-border">
              {isEs ? "CONFIANZA" : "CONFIDENCE"}: {diagnosis.confidence}%
            </Badge>
            {diagnosis.os_family && (
              <Badge variant="outline" className="font-mono text-[10px] border-border bg-secondary text-foreground">
                SO: {diagnosis.os_family.toUpperCase()}
              </Badge>
            )}
            {typeof diagnosis.recurrence_count === "number" && diagnosis.recurrence_count > 0 && (
              <Badge variant="outline" className="font-mono text-[10px] border-red-700/35 bg-red-700/10 text-red-800 dark:text-red-300">
                {isEs
                  ? `RECURRENCIA: ${diagnosis.recurrence_count} INC.`
                  : `RECURRENCE: ${diagnosis.recurrence_count} INC.`}
              </Badge>
            )}
            {typeof diagnosis.tokens_used === "number" && diagnosis.tokens_used > 0 && (
              <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
                {diagnosis.tokens_used} TOKENS
              </Badge>
            )}
          </div>

          {/* Executive summary + Root cause */}
          <div className="rounded-sm border border-border bg-background p-3.5 space-y-2.5">
            <p className="text-foreground font-medium leading-relaxed">{diagnosis.summary}</p>
            <div className="pt-2.5 border-t border-border">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[hsl(var(--clay))] block mb-1">
                {isEs ? "Causa Raíz Probable" : "Probable Root Cause"}
              </span>
              <p className="text-muted-foreground leading-relaxed">{diagnosis.probable_root_cause}</p>
            </div>
            <div className="pt-2.5 border-t border-border flex items-start gap-2">
              <GitBranch className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
              <div>
                <span className="font-mono text-[10px] uppercase tracking-wider text-foreground block mb-1">
                  {isEs ? "Impacto en Cadena (Blast Radius)" : "Blast Radius Assessment"}
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  {diagnosis.blast_radius_assessment}
                </p>
              </div>
            </div>
          </div>

          {/* Security Observations */}
          {diagnosis.security_observations.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="font-mono text-[10px] uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                {isEs ? "Observaciones de Seguridad y Red" : "Network & Security Observations"}
              </h4>
              <ul className="space-y-1">
                {diagnosis.security_observations.map((obs, idx) => (
                  <li
                    key={idx}
                    className="rounded-sm border border-border bg-secondary/45 px-2.5 py-1.5 text-foreground/90 flex items-start gap-2"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[hsl(var(--clay))] shrink-0" />
                    <span>{obs}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Remediation Steps */}
          {diagnosis.remediation_steps.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-mono text-[10px] uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-muted-foreground" />
                {isEs ? "Checklist de Remediación Sugerida" : "Suggested Remediation Checklist"}
              </h4>
              <div className="space-y-2">
                {diagnosis.remediation_steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="rounded-sm border border-border bg-background p-2.5 space-y-1.5"
                  >
                    <div className="font-semibold text-foreground">
                      {idx + 1}. {step.title}
                    </div>
                    <p className="text-muted-foreground leading-relaxed">{step.detail}</p>
                    {step.command && (
                      <div className="flex items-center justify-between gap-2 rounded-sm bg-[#39392F] border border-[#4D4D40] px-2.5 py-1.5 font-mono text-[11px] text-[#FAF9F5]">
                        <code className="overflow-x-auto whitespace-nowrap">{step.command}</code>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 shrink-0 text-[#B6AEAB] hover:text-[#FAF9F5] hover:bg-white/10"
                          onClick={() => handleCopyCommand(step.command!, idx)}
                          title={isEs ? "Copiar comando" : "Copy command"}
                        >
                          {copiedIdx === idx ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Human-in-the-loop Escalation */}
          <div className="pt-2.5 border-t border-border flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground font-mono truncate max-w-[65%]">
              {diagnosis.suggested_incident_title}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={escalating}
              onClick={handleEscalateWithAI}
              className="h-7 text-xs border-red-700/40 text-red-800 dark:text-red-300 hover:bg-red-700/10"
            >
              {escalating ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 mr-1.5 text-red-700 dark:text-red-400" />
              )}
              {escalating
                ? isEs
                  ? "Registrando..."
                  : "Logging..."
                : isEs
                ? "Escalar Incidente con IA"
                : "Escalate AI Incident"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
