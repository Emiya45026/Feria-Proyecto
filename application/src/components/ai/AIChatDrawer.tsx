import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRightLeft,
  BookmarkCheck,
  Bot,
  Briefcase,
  Check,
  Copy,
  History,
  Loader2,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAIChat, AIChatTurn } from "@/contexts/AIChatContext";
import { AIChatMode } from "@/services/aiService";
import { authService } from "@/services/authService";
import { AIChatConversationsPanel } from "./AIChatConversationsPanel";

interface PromptSuggestion {
  label: string;
  prompt: string;
}

function getPromptSuggestions(mode: AIChatMode, isEs: boolean): PromptSuggestion[] {
  if (mode === "executive") {
    return isEs
      ? [
          {
            label: "Estado general para dirección",
            prompt: "¿Cómo está operando la empresa hoy? Dame un resumen ejecutivo claro sin tecnicismos.",
          },
          {
            label: "Impacto en áreas y usuarios",
            prompt: "¿Hay alguna interrupción o lentitud activa que afecte a colaboradores, clientes o sucursales?",
          },
          {
            label: "Riesgos y certificados",
            prompt: "¿Existe algún certificado de seguridad o mantenimiento próximo que debamos coordinar con TI?",
          },
          {
            label: "Prioridades del turno",
            prompt: "Resume los incidentes abiertos y dime qué decisiones o seguimientos requiere gerencia hoy.",
          },
        ]
      : [
          {
            label: "Executive status brief",
            prompt: "How is our infrastructure operating today? Give me a clear non-technical summary for leadership.",
          },
          {
            label: "Impact on staff & branches",
            prompt: "Are there any active disruptions or slowdowns affecting employees, customers, or branches?",
          },
          {
            label: "Security & renewal risks",
            prompt: "Are any security certificates or scheduled maintenances coming up that management should know about?",
          },
          {
            label: "Top management priorities",
            prompt: "Summarize open incidents and tell me what follow-ups leadership should coordinate with IT.",
          },
        ];
  }

  return isEs
    ? [
        {
          label: "Servicios y servidores caídos",
          prompt: "¿Qué servicios, servidores o contenedores están caídos o degradados ahora mismo y cuál es la prioridad técnica?",
        },
        {
          label: "Presión de CPU, RAM y disco",
          prompt: "Analiza el consumo de CPU, RAM y disco en los servidores monitoreados y sugiere comandos de verificación.",
        },
        {
          label: "Certificados SSL e incidentes",
          prompt: "Revisa los certificados SSL próximos a vencer e incidentes abiertos en PocketBase y propón remediación.",
        },
        {
          label: "Diagnóstico integral del entorno",
          prompt: "Haz una revisión técnica rápida de todo el entorno (servicios, activos críticos, Docker y diagnósticos previos).",
        },
      ]
    : [
        {
          label: "Down & degraded targets",
          prompt: "Which services, servers, or containers are down or degraded right now, and what is the triage order?",
        },
        {
          label: "CPU, RAM & disk pressure",
          prompt: "Analyze CPU, RAM, and disk utilization across monitored servers and suggest safe verification commands.",
        },
        {
          label: "SSL expiry & open incidents",
          prompt: "Review expiring SSL certificates and open incidents in PocketBase and outline remediation steps.",
        },
        {
          label: "Full technical health check",
          prompt: "Run a quick technical review across services, critical assets, Docker containers, and recent AI diagnoses.",
        },
      ];
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatFullDateShort(iso: string, isEs: boolean): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString(isEs ? "es-ES" : "en-US", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

const SUGGESTIONS_POPUP_DELAY_MS = 10_000;

function smoothScrollContainer(
  container: HTMLElement,
  targetTop: number,
  durationMs: number,
  rafRef: React.MutableRefObject<number | null>
) {
  if (rafRef.current !== null) {
    window.cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }

  const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
  const clampedTarget = Math.min(Math.max(0, targetTop), maxScroll);
  const startTop = container.scrollTop;
  const distance = clampedTarget - startTop;

  if (
    durationMs <= 0 ||
    Math.abs(distance) < 2 ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    container.scrollTop = clampedTarget;
    return;
  }

  const startTime = performance.now();
  const step = (now: number) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / durationMs);
    // Cubic ease-out glide
    const eased = 1 - Math.pow(1 - progress, 3);
    container.scrollTop = startTop + distance * eased;

    if (progress < 1) {
      rafRef.current = window.requestAnimationFrame(step);
    } else {
      rafRef.current = null;
    }
  };

  rafRef.current = window.requestAnimationFrame(step);
}

export const AIChatDrawer: React.FC = () => {
  const location = useLocation();
  const { language } = useLanguage();
  const { toast } = useToast();
  const isEs = language !== "en";

  const {
    isOpen,
    userRole,
    allowedModes,
    canSwitchModes,
    maxConversations,
    chatMode,
    conversations,
    activeConversationId,
    activeConversation,
    currentMessages,
    loadingConversations,
    loadingMessages,
    sending,
    loadingContext,
    contextSummary,
    engineInfo,
    scrollIntent,
    openChat,
    closeChat,
    setChatMode,
    refreshContext,
    selectConversation,
    startNewConversation,
    renameConversation,
    deleteConversation,
    sendMessage,
    translateTurnToOtherMode,
    clearDraftOrActive,
  } = useAIChat();

  const [draft, setDraft] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showSuggestionsPopup, setShowSuggestionsPopup] = useState(false);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [showHistory, setShowHistory] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );
  const [renamingActive, setRenamingActive] = useState(false);
  const [activeTitleDraft, setActiveTitleDraft] = useState("");
  const [confirmDeleteActive, setConfirmDeleteActive] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const latestAssistantRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const activeTitleInputRef = useRef<HTMLInputElement | null>(null);

  const isPublicOrAuthRoute =
    location.pathname === "/login" || location.pathname.startsWith("/public/");
  const isAuthenticated = authService.isAuthenticated();

  const lastMessage =
    currentMessages.length > 0 ? currentMessages[currentMessages.length - 1] : null;
  const lastMessageId = lastMessage?.id || "";

  const { execConvCount, techConvCount } = useMemo(() => {
    let exec = 0;
    let tech = 0;
    for (const c of conversations) {
      if (c.chat_mode === "executive") exec++;
      else tech++;
    }
    return { execConvCount: exec, techConvCount: tech };
  }, [conversations]);

  // Cancel any programmatic glide if the user scrolls manually
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const cancelGlide = () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
    container.addEventListener("wheel", cancelGlide, { passive: true });
    container.addEventListener("touchstart", cancelGlide, { passive: true });
    return () => {
      container.removeEventListener("wheel", cancelGlide);
      container.removeEventListener("touchstart", cancelGlide);
      cancelGlide();
    };
  }, [isOpen]);

  // Reset inline active-title editing / delete confirmation when active conversation changes
  useEffect(() => {
    setRenamingActive(false);
    setConfirmDeleteActive(false);
  }, [activeConversationId, isOpen]);

  useEffect(() => {
    if (renamingActive) {
      activeTitleInputRef.current?.focus();
      activeTitleInputRef.current?.select();
    }
  }, [renamingActive]);

  // Scroll to the latest turn: instant jump when opening a saved conversation,
  // smooth ease-out glide when a new message or AI reply arrives.
  useEffect(() => {
    if (!isOpen || loadingMessages) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const frameId = window.requestAnimationFrame(() => {
      if (scrollIntent === "load") {
        smoothScrollContainer(
          container,
          container.scrollHeight - container.clientHeight,
          0,
          scrollRafRef
        );
        return;
      }

      if (sending || lastMessage?.role === "user") {
        smoothScrollContainer(
          container,
          container.scrollHeight - container.clientHeight,
          280,
          scrollRafRef
        );
        return;
      }

      if (lastMessage?.role === "assistant" && latestAssistantRef.current) {
        const containerRect = container.getBoundingClientRect();
        const replyRect = latestAssistantRef.current.getBoundingClientRect();
        const targetTop = container.scrollTop + (replyRect.top - containerRect.top) - 14;
        smoothScrollContainer(container, targetTop, 360, scrollRafRef);
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [
    lastMessageId,
    lastMessage?.role,
    sending,
    isOpen,
    chatMode,
    activeConversationId,
    loadingMessages,
    scrollIntent,
  ]);

  useEffect(() => {
    if (isOpen && !renamingActive) {
      const timer = setTimeout(() => inputRef.current?.focus(), 140);
      return () => clearTimeout(timer);
    }
  }, [isOpen, chatMode, activeConversationId, renamingActive]);

  // Reset suggested-prompts pop-up when reopening drawer, changing mode/conversation, or adding messages
  useEffect(() => {
    setShowSuggestionsPopup(false);
    setSuggestionsDismissed(false);
  }, [isOpen, chatMode, activeConversationId, currentMessages.length]);

  // Trigger suggested-prompts pop-up after 10 seconds of idle empty state on a new conversation
  useEffect(() => {
    if (
      !isOpen ||
      activeConversationId !== null ||
      currentMessages.length > 0 ||
      sending ||
      loadingMessages ||
      showSuggestionsPopup ||
      suggestionsDismissed ||
      draft.trim().length > 0
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      setShowSuggestionsPopup(true);
    }, SUGGESTIONS_POPUP_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    chatMode,
    activeConversationId,
    currentMessages.length,
    sending,
    loadingMessages,
    showSuggestionsPopup,
    suggestionsDismissed,
    draft,
  ]);

  if (!isAuthenticated || isPublicOrAuthRoute) {
    return null;
  }

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setShowSuggestionsPopup(false);
    setDraft("");
    await sendMessage(text);
  };

  const handleSelectSuggestion = async (prompt: string) => {
    setShowSuggestionsPopup(false);
    await sendMessage(prompt);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      toast({
        title: isEs ? "No se pudo copiar" : "Copy failed",
        variant: "destructive",
      });
    }
  };

  const handleRenameConversation = async (id: string, title: string) => {
    try {
      await renameConversation(id, title);
      toast({
        title: isEs ? "Conversación renombrada" : "Conversation renamed",
      });
    } catch (err) {
      toast({
        title: isEs ? "Error al renombrar" : "Rename failed",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    }
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await deleteConversation(id);
      setConfirmDeleteActive(false);
      toast({
        title: isEs ? "Conversación eliminada" : "Conversation deleted",
      });
    } catch (err) {
      toast({
        title: isEs ? "Error al eliminar" : "Delete failed",
        description: err instanceof Error ? err.message : undefined,
        variant: "destructive",
      });
    }
  };

  const handleCommitActiveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversation) return;
    const trimmed = activeTitleDraft.trim();
    if (!trimmed) return;
    await handleRenameConversation(activeConversation.id, trimmed);
    setRenamingActive(false);
  };

  const buildCopyableReply = (turn: AIChatTurn): string => {
    const parts = [turn.content];
    if (turn.response?.highlights?.length) {
      parts.push(
        `\n${isEs ? "Puntos clave:" : "Key takeaways:"}\n` +
          turn.response.highlights.map((h) => `- ${h}`).join("\n")
      );
    }
    if (turn.response?.suggested_actions?.length) {
      parts.push(
        `\n${isEs ? "Acciones sugeridas:" : "Suggested actions:"}\n` +
          turn.response.suggested_actions.map((a, i) => `${i + 1}. ${a}`).join("\n")
      );
    }
    if (turn.chatMode === "technical" && turn.response?.suggested_commands?.length) {
      parts.push(
        `\n${isEs ? "Comandos de verificación:" : "Verification commands:"}\n` +
          turn.response.suggested_commands.join("\n")
      );
    }
    return parts.join("\n");
  };

  const hasAlerts = Boolean(
    contextSummary &&
      (contextSummary.services_down > 0 ||
        contextSummary.servers_down > 0 ||
        contextSummary.ssl_expired > 0 ||
        contextSummary.open_incidents > 0)
  );

  const suggestions = getPromptSuggestions(chatMode, isEs);

  return (
    <>
      {/* Floating launcher accessible on every authenticated screen */}
      <button
        type="button"
        onClick={() => openChat()}
        aria-hidden={isOpen}
        tabIndex={isOpen ? -1 : 0}
        aria-label={isEs ? "Abrir Asistente IA del entorno" : "Open Environment AI Assistant"}
        className={`fixed bottom-5 right-5 z-40 group flex items-center gap-2.5 rounded-sm border border-border bg-primary text-primary-foreground px-3.5 py-2.5 shadow-lg transition-[transform,opacity] duration-200 ease-out-expo motion-hover-lift active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          isOpen
            ? "opacity-0 translate-y-2 scale-[0.96] pointer-events-none"
            : "opacity-100 translate-y-0 scale-100"
        }`}
      >
        <span className="relative flex h-2.5 w-2.5">
          <span
            className={`inline-flex h-2.5 w-2.5 rounded-full ${
              hasAlerts ? "bg-amber-400" : "bg-[#C6CAD3] dark:bg-[hsl(var(--clay))]"
            }`}
          />
        </span>
        <Bot className="h-4 w-4 text-[#DCCEC1] dark:text-[#39392F]" />
        <span className="text-xs font-medium tracking-tight hidden sm:inline">
          {isEs ? "Asistente IA" : "AI Assistant"}
        </span>
        <span className="hidden md:inline-flex items-center rounded-sm bg-primary-foreground/15 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary-foreground/90">
          {chatMode === "executive"
            ? isEs
              ? "Ejecutivo"
              : "Exec"
            : isEs
            ? "TI"
            : "IT"}
        </span>
      </button>

      <Sheet open={isOpen} onOpenChange={(open) => (open ? openChat() : closeChat())}>
        <SheetContent
          side="right"
          hideCloseButton
          className={`w-full p-0 flex flex-row bg-background border-l border-border gap-0 overflow-hidden ${
            showHistory ? "sm:max-w-[580px] md:max-w-[850px]" : "sm:max-w-[560px]"
          }`}
        >
          {/* Desktop Side-by-Side Conversations Rail with smooth slide + fade entrance */}
          {showHistory && (
            <div className="hidden md:block w-[272px] shrink-0 h-full animate-cejjas-rail-in">
              <AIChatConversationsPanel
                conversations={conversations}
                activeConversationId={activeConversationId}
                activeChatMode={chatMode}
                allowedModes={allowedModes}
                maxConversations={maxConversations}
                loading={loadingConversations}
                disabled={sending}
                isEs={isEs}
                onSelect={(id) => void selectConversation(id)}
                onNewConversation={() => startNewConversation()}
                onRename={handleRenameConversation}
                onDelete={handleDeleteConversation}
              />
            </div>
          )}

          {/* Mobile In-Drawer Overlay Conversations Panel (interruptible CSS slide/fade transition) */}
          <div
            aria-hidden={!showHistory}
            className={`md:hidden absolute inset-0 z-30 bg-background transition-[transform,opacity] duration-200 ease-drawer ${
              showHistory
                ? "translate-x-0 opacity-100 pointer-events-auto"
                : "-translate-x-full opacity-0 pointer-events-none"
            }`}
          >
            <AIChatConversationsPanel
              conversations={conversations}
              activeConversationId={activeConversationId}
              activeChatMode={chatMode}
              allowedModes={allowedModes}
              maxConversations={maxConversations}
              loading={loadingConversations}
              disabled={sending}
              isEs={isEs}
              onSelect={(id) => void selectConversation(id)}
              onNewConversation={() => startNewConversation()}
              onRename={handleRenameConversation}
              onDelete={handleDeleteConversation}
              onCloseMobile={() => setShowHistory(false)}
            />
          </div>

          {/* Main Chat Column */}
          <div className="flex-1 min-w-0 flex flex-col h-full bg-background">
            {/* Header */}
            <div className="shrink-0 bg-card border-b border-border">
              <SheetHeader className="px-4 sm:px-5 pt-4 pb-3 text-left space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 gap-1.5 text-[11px] font-mono shrink-0 transition-[background-color,transform] duration-150 active:scale-[0.97]"
                      onClick={() => setShowHistory((v) => !v)}
                      title={
                        showHistory
                          ? isEs
                            ? "Ocultar historial de conversaciones"
                            : "Hide conversation history"
                          : isEs
                          ? "Ver conversaciones guardadas"
                          : "Show saved conversations"
                      }
                    >
                      {showHistory ? (
                        <PanelLeftClose className="h-3.5 w-3.5 text-muted-foreground" />
                      ) : (
                        <PanelLeftOpen className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                      )}
                      <span className="hidden sm:inline">
                        {isEs ? "Historial" : "History"}
                      </span>
                      {conversations.length > 0 && (
                        <span className="rounded-sm bg-secondary px-1 text-[10px] tabular-nums text-foreground">
                          {conversations.length}
                        </span>
                      )}
                    </Button>

                    <Bot className="h-4 w-4 text-[hsl(var(--clay))] shrink-0 hidden sm:block" />
                    <SheetTitle className="font-display text-base sm:text-lg font-medium tracking-tight text-foreground truncate">
                      {isEs ? "Asistente IA" : "AI Assistant"}
                    </SheetTitle>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(activeConversationId !== null || currentMessages.length > 0) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 gap-1 text-[11px] transition-[background-color,transform] duration-150 active:scale-[0.97]"
                        onClick={() => startNewConversation()}
                        disabled={sending}
                        title={isEs ? "Iniciar una conversación nueva" : "Start a new conversation"}
                      >
                        <Plus className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                        <span className="hidden sm:inline">
                          {isEs ? "Nueva" : "New"}
                        </span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      onClick={() => void refreshContext()}
                      disabled={loadingContext}
                      title={
                        isEs
                          ? "Actualizar telemetría del entorno"
                          : "Refresh live environment snapshot"
                      }
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${loadingContext ? "animate-spin" : ""}`}
                      />
                    </Button>
                    {!activeConversation && currentMessages.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => void clearDraftOrActive()}
                        disabled={sending}
                        title={isEs ? "Limpiar borrador actual" : "Clear current draft"}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <span className="h-4 w-px bg-border mx-0.5" aria-hidden="true" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      onClick={closeChat}
                      title={isEs ? "Cerrar asistente IA" : "Close AI assistant"}
                      aria-label={isEs ? "Cerrar asistente IA" : "Close AI assistant"}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <SheetDescription className="text-xs text-muted-foreground">
                    {chatMode === "executive"
                      ? isEs
                        ? "Traduce el estado técnico a lenguaje claro para personal fuera de TI."
                        : "Translates technical telemetry into plain business language for non-IT teams."
                      : isEs
                      ? "Especializado en diagnóstico, métricas y soluciones del entorno TI."
                      : "Specialized in IT infrastructure queries, root cause, and safe remediation."}
                  </SheetDescription>
                  {engineInfo && (
                    <Badge
                      variant="outline"
                      className={
                        engineInfo.ai_mode === "live"
                          ? "font-mono text-[10px] bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30 shrink-0"
                          : "font-mono text-[10px] bg-secondary text-muted-foreground border-border shrink-0"
                      }
                    >
                      {userRole === "executive"
                        ? engineInfo.ai_mode === "live"
                          ? isEs
                            ? "EJECUTIVO PROTEGIDO"
                            : "PROTECTED EXECUTIVE"
                          : isEs
                          ? "MODO LOCAL"
                          : "LOCAL MODE"
                        : engineInfo.ai_mode === "live"
                        ? `${engineInfo.ai_provider.toUpperCase()} • ${engineInfo.ai_model}${
                            engineInfo.ai_reasoning_effort
                              ? ` (${engineInfo.ai_reasoning_effort.toUpperCase()})`
                              : ""
                          }`
                        : isEs
                        ? "MODO LOCAL"
                        : "LOCAL MODE"}
                    </Badge>
                  )}
                </div>
              </SheetHeader>

              {/* Dual-Mode Switcher (Technical / Admin / Superadmin) OR Locked Role Scope Banner (Executive) */}
              <div className="px-4 sm:px-5 pb-3">
                {canSwitchModes ? (
                  <div
                    role="tablist"
                    aria-label={isEs ? "Modo del chat IA" : "AI chat mode"}
                    className="grid grid-cols-2 gap-1.5 rounded-sm bg-secondary p-1 border border-border"
                  >
                    <button
                      type="button"
                      role="tab"
                      disabled={sending}
                      aria-selected={chatMode === "executive"}
                      onClick={() => setChatMode("executive")}
                      className={`flex items-start gap-2 rounded-sm px-2.5 py-2 text-left transition-colors ${
                        chatMode === "executive"
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground/80 hover:bg-background/60"
                      }`}
                    >
                      <Briefcase
                        className={`h-4 w-4 mt-0.5 shrink-0 ${
                          chatMode === "executive"
                            ? "text-[#DCCEC1] dark:text-[#39392F]"
                            : "text-muted-foreground"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold leading-none">
                            {isEs ? "Modo Ejecutivo" : "Executive Mode"}
                          </span>
                          {execConvCount > 0 && (
                            <span
                              title={
                                isEs
                                  ? `${execConvCount} conversación(es) ejecutiva(s) guardada(s)`
                                  : `${execConvCount} saved executive conversation(s)`
                              }
                              className={`font-mono text-[10px] px-1 rounded-sm tabular-nums ${
                                chatMode === "executive"
                                  ? "bg-primary-foreground/15 text-primary-foreground"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {execConvCount}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[10px] mt-1 leading-tight truncate ${
                            chatMode === "executive"
                              ? "text-primary-foreground/75"
                              : "text-muted-foreground"
                          }`}
                        >
                          {isEs ? "Lenguaje claro (no TI)" : "Business language (non-IT)"}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      disabled={sending}
                      aria-selected={chatMode === "technical"}
                      onClick={() => setChatMode("technical")}
                      className={`flex items-start gap-2 rounded-sm px-2.5 py-2 text-left transition-colors ${
                        chatMode === "technical"
                          ? "bg-primary text-primary-foreground"
                          : "text-foreground/80 hover:bg-background/60"
                      }`}
                    >
                      <Terminal
                        className={`h-4 w-4 mt-0.5 shrink-0 ${
                          chatMode === "technical"
                            ? "text-[#C6CAD3] dark:text-[#39392F]"
                            : "text-muted-foreground"
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold leading-none">
                            {isEs ? "Modo Técnico TI" : "Technical IT Mode"}
                          </span>
                          {techConvCount > 0 && (
                            <span
                              title={
                                isEs
                                  ? `${techConvCount} conversación(es) técnica(s) guardada(s)`
                                  : `${techConvCount} saved technical conversation(s)`
                              }
                              className={`font-mono text-[10px] px-1 rounded-sm tabular-nums ${
                                chatMode === "technical"
                                  ? "bg-primary-foreground/15 text-primary-foreground"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {techConvCount}
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-[10px] mt-1 leading-tight truncate ${
                            chatMode === "technical"
                              ? "text-primary-foreground/75"
                              : "text-muted-foreground"
                          }`}
                        >
                          {isEs ? "Consultas y soluciones TI" : "IT triage & commands"}
                        </p>
                      </div>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-sm bg-secondary/80 border border-border px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Briefcase className="h-4 w-4 text-[hsl(var(--clay))] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground leading-none">
                          {isEs ? "Modo Ejecutivo · Acceso por Rol" : "Executive Mode · Role-Scoped"}
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1 truncate">
                          {isEs
                            ? "Resumen operativo sin exposición de IPs, puertos ni comandos internos."
                            : "Business-level summaries with internal IPs, ports, and commands redacted."}
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="font-mono text-[10px] gap-1 shrink-0 bg-card border-border text-foreground"
                    >
                      <ShieldCheck className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                      {isEs ? "Rol Ejecutivo" : "Executive"}
                    </Badge>
                  </div>
                )}
              </div>

              {/* Active Saved Conversation Bar */}
              {activeConversation && (
                <div className="px-4 sm:px-5 py-2 border-t border-border bg-background/80 flex items-center justify-between gap-2">
                  {renamingActive ? (
                    <form
                      onSubmit={(e) => void handleCommitActiveRename(e)}
                      className="flex items-center gap-1.5 flex-1 min-w-0"
                    >
                      <Input
                        ref={activeTitleInputRef}
                        value={activeTitleDraft}
                        onChange={(e) => setActiveTitleDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setRenamingActive(false);
                        }}
                        maxLength={160}
                        className="h-7 text-xs bg-card rounded-sm flex-1"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        disabled={!activeTitleDraft.trim()}
                      >
                        <Check className="h-3 w-3" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => setRenamingActive(false)}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </form>
                  ) : confirmDeleteActive ? (
                    <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
                      <span className="text-xs text-destructive font-medium truncate">
                        {isEs
                          ? "¿Eliminar esta conversación permanentemente?"
                          : "Delete this conversation permanently?"}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => setConfirmDeleteActive(false)}
                        >
                          {isEs ? "Cancelar" : "Cancel"}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => void handleDeleteConversation(activeConversation.id)}
                        >
                          {isEs ? "Eliminar" : "Delete"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <BookmarkCheck className="h-3.5 w-3.5 text-[hsl(var(--clay))] shrink-0" />
                        <span
                          className="text-xs font-medium text-foreground truncate"
                          title={activeConversation.title}
                        >
                          {activeConversation.title}
                        </span>
                        <span className="hidden sm:inline font-mono text-[10px] text-muted-foreground shrink-0 tabular-nums">
                          · {formatFullDateShort(activeConversation.last_message_at, isEs)}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-foreground"
                          disabled={sending}
                          onClick={() => {
                            setActiveTitleDraft(activeConversation.title);
                            setRenamingActive(true);
                          }}
                          title={isEs ? "Renombrar conversación" : "Rename conversation"}
                        >
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive"
                          disabled={sending}
                          onClick={() => setConfirmDeleteActive(true)}
                          title={isEs ? "Eliminar conversación" : "Delete conversation"}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Live Environment Telemetry Strip */}
              {contextSummary && (
                <div className="px-4 sm:px-5 py-2 border-t border-border bg-secondary/50 flex items-center gap-3 flex-wrap font-mono text-[11px] tabular-nums text-muted-foreground">
                  <span>
                    {isEs ? "Servicios" : "Services"}:{" "}
                    <strong className="text-foreground">
                      {contextSummary.services_up}/{contextSummary.services_total}
                    </strong>
                    {contextSummary.services_down > 0 && (
                      <span className="ml-1 text-red-700 dark:text-red-400 font-semibold">
                        ({contextSummary.services_down} {isEs ? "caídos" : "down"})
                      </span>
                    )}
                  </span>
                  <span className="text-border">•</span>
                  <span>
                    {isEs ? "Servidores" : "Servers"}:{" "}
                    <strong className="text-foreground">
                      {contextSummary.servers_up}/{contextSummary.servers_total}
                    </strong>
                    {contextSummary.servers_high_load > 0 && (
                      <span className="ml-1 text-amber-700 dark:text-amber-400 font-semibold">
                        ({contextSummary.servers_high_load} {isEs ? "carga alta" : "high load"})
                      </span>
                    )}
                  </span>
                  <span className="text-border">•</span>
                  <span>
                    SSL:{" "}
                    <strong
                      className={
                        contextSummary.ssl_at_risk > 0
                          ? "text-amber-700 dark:text-amber-400"
                          : "text-foreground"
                      }
                    >
                      {contextSummary.ssl_at_risk} {isEs ? "en riesgo" : "at risk"}
                    </strong>
                  </span>
                  <span className="text-border">•</span>
                  <span>
                    {isEs ? "Incidentes" : "Incidents"}:{" "}
                    <strong
                      className={
                        contextSummary.open_incidents > 0
                          ? "text-red-700 dark:text-red-400"
                          : "text-foreground"
                      }
                    >
                      {contextSummary.open_incidents}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            {/* Messages Area + Timed Suggestions Pop-up */}
            <div className="relative flex-1 min-h-0 flex flex-col">
              <div
                ref={scrollContainerRef}
                className="flex-1 overflow-y-auto custom-scrollbar px-4 sm:px-5 py-4 pb-20 space-y-4"
              >
                {loadingMessages && currentMessages.length === 0 ? (
                  <div className="flex items-center justify-center gap-2.5 py-16 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-[hsl(var(--clay))]" />
                    <span>
                      {isEs ? "Cargando conversación guardada..." : "Loading saved conversation..."}
                    </span>
                  </div>
                ) : currentMessages.length === 0 ? (
                  <div
                    key={`empty-${chatMode}`}
                    className="space-y-4 py-2 animate-cejjas-fade-slide"
                  >
                    <div className="rounded-sm border border-border border-t-2 border-t-[hsl(var(--clay))] bg-card p-4 space-y-2.5">
                      <div className="flex items-center gap-2">
                        {chatMode === "executive" ? (
                          <Briefcase className="h-4 w-4 text-[hsl(var(--clay))]" />
                        ) : (
                          <Terminal className="h-4 w-4 text-[hsl(var(--clay))]" />
                        )}
                        <h4 className="font-display text-base font-medium text-foreground">
                          {chatMode === "executive"
                            ? isEs
                              ? "Nueva conversación ejecutiva"
                              : "New Executive Conversation"
                            : isEs
                            ? "Nueva conversación técnica TI"
                            : "New Technical IT Conversation"}
                        </h4>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {chatMode === "executive"
                          ? isEs
                            ? "Pregunta por el estado general de la operación, afectaciones a sucursales, prioridades de gerencia o vencimientos importantes. Esta conversación se guardará automáticamente para consultarla o continuarla después."
                            : "Ask about overall company operations, branch impacts, leadership priorities, or upcoming renewals. This conversation will be saved automatically so you can review or continue it later."
                          : isEs
                          ? "Consulta servidores, servicios, activos, contenedores Docker, certificados SSL e incidentes en PocketBase. Cada conversación queda guardada en tu historial para consultarla o retomarla cuando necesites."
                          : "Query servers, services, assets, Docker containers, SSL certificates, and incidents in PocketBase. Every conversation is saved to your history so you can consult or resume it anytime."}
                      </p>

                      {!showSuggestionsPopup && (
                        <div className="pt-2 flex items-center justify-between gap-2 flex-wrap border-t border-border/60">
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {suggestionsDismissed
                              ? isEs
                                ? "Sugerencias ocultas"
                                : "Suggestions hidden"
                              : isEs
                              ? "¿No sabes por dónde empezar? Las sugerencias aparecerán en unos segundos."
                              : "Not sure where to start? Suggestions will pop up shortly."}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {!showHistory && conversations.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setShowHistory(true)}
                                className="inline-flex items-center gap-1 rounded-sm border border-border bg-secondary/60 hover:bg-secondary px-2 py-1 text-[11px] font-medium text-foreground transition-[background-color,transform] duration-150 active:scale-[0.97]"
                              >
                                <History className="h-3 w-3 text-[hsl(var(--clay))]" />
                                {isEs
                                  ? `Ver guardadas (${conversations.length})`
                                  : `Saved (${conversations.length})`}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSuggestionsDismissed(false);
                                setShowSuggestionsPopup(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-sm border border-border bg-background hover:bg-accent px-2 py-1 text-[11px] font-medium text-foreground transition-[background-color,transform] duration-150 active:scale-[0.97]"
                            >
                              <Sparkles className="h-3 w-3 text-[hsl(var(--clay))]" />
                              {isEs ? "Ver sugerencias" : "Show prompts"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  currentMessages.map((turn, idx) => {
                    const isLast = idx === currentMessages.length - 1;
                    if (turn.role === "user") {
                      return (
                        <div key={turn.id} className="flex justify-end">
                          <div className="max-w-[85%] rounded-sm bg-primary text-primary-foreground px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap">
                            <div>{turn.content}</div>
                            <div className="mt-1 text-right font-mono text-[10px] text-primary-foreground/65">
                              {formatShortTime(turn.timestamp)}
                            </div>
                          </div>
                        </div>
                      );
                    }

                    const res = turn.response;
                    const isExec = turn.chatMode === "executive";

                    return (
                      <div
                        key={turn.id}
                        ref={isLast ? latestAssistantRef : undefined}
                        className="flex justify-start scroll-mt-3.5"
                      >
                        <div
                          className={`animate-cejjas-reply w-full rounded-sm border border-border bg-card p-3.5 space-y-3 ${
                            turn.error
                              ? "border-t-2 border-t-destructive"
                              : isExec
                              ? "border-t-2 border-t-foreground"
                              : "border-t-2 border-t-[hsl(var(--clay))]"
                          }`}
                        >
                          {/* Turn header */}
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              {isExec ? (
                                <Briefcase className="h-3.5 w-3.5 text-foreground" />
                              ) : (
                                <Terminal className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                              )}
                              <span className="font-mono text-[10px] uppercase tracking-wider font-semibold text-foreground">
                                {isExec
                                  ? isEs
                                    ? "Ejecutivo"
                                    : "Executive"
                                  : isEs
                                  ? "Técnico TI"
                                  : "Technical IT"}
                              </span>
                              {res && userRole !== "executive" && (
                                <Badge
                                  variant="outline"
                                  className="font-mono text-[9px] h-4 px-1.5 text-muted-foreground"
                                >
                                  {res.mode === "live"
                                    ? `${res.provider}/${res.model}`
                                    : "local"}
                                </Badge>
                              )}
                            </div>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {formatShortTime(turn.timestamp)}
                            </span>
                          </div>

                          {/* Error or Main reply */}
                          {turn.error ? (
                            <div className="flex items-start gap-2 text-xs text-destructive">
                              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                              <span>{turn.error}</span>
                            </div>
                          ) : (
                            <>
                              <div className="text-sm leading-relaxed text-foreground whitespace-pre-line">
                                {turn.content}
                              </div>

                              {/* Highlights */}
                              {res?.highlights && res.highlights.length > 0 && (
                                <div className="rounded-sm bg-secondary/60 border border-border/80 p-2.5 space-y-1">
                                  <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                                    {isExec
                                      ? isEs
                                        ? "Puntos clave del negocio"
                                        : "Key business takeaways"
                                      : isEs
                                      ? "Hallazgos técnicos"
                                      : "Technical highlights"}
                                  </div>
                                  <ul className="space-y-1 text-xs text-foreground/90">
                                    {res.highlights.map((item, hIdx) => (
                                      <li key={hIdx} className="flex items-start gap-2">
                                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[hsl(var(--clay))] shrink-0" />
                                        <span>{item}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {/* Suggested actions */}
                              {res?.suggested_actions && res.suggested_actions.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                                    {isExec
                                      ? isEs
                                        ? "Próximos pasos recomendados"
                                        : "Recommended next steps"
                                      : isEs
                                      ? "Plan de verificación y solución"
                                      : "Troubleshooting & remediation"}
                                  </div>
                                  <ol className="space-y-1 text-xs text-foreground/90 list-decimal list-inside">
                                    {res.suggested_actions.map((act, aIdx) => (
                                      <li key={aIdx} className="leading-relaxed">
                                        {act}
                                      </li>
                                    ))}
                                  </ol>
                                </div>
                              )}

                              {/* Safe Diagnostic Commands (Technical IT mode ONLY) */}
                              {!isExec &&
                                res?.suggested_commands &&
                                res.suggested_commands.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between">
                                      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                        <ShieldCheck className="h-3 w-3 text-emerald-700 dark:text-emerald-400" />
                                        {isEs
                                          ? "Comandos seguros de verificación"
                                          : "Safe diagnostic commands"}
                                      </span>
                                    </div>
                                    <div className="space-y-1.5">
                                      {res.suggested_commands.map((cmd, cIdx) => {
                                        const cmdKey = `${turn.id}-cmd-${cIdx}`;
                                        return (
                                          <div
                                            key={cmdKey}
                                            className="flex items-center justify-between gap-2 rounded-sm bg-[#39392F] text-[#FAF9F5] border border-[#4D4D40] px-2.5 py-2"
                                          >
                                            <code className="font-mono text-[11px] break-all">
                                              {cmd}
                                            </code>
                                            <button
                                              type="button"
                                              onClick={() => void handleCopy(cmd, cmdKey)}
                                              className="shrink-0 p-1 rounded-sm text-[#DCCEC1]/80 hover:text-[#FAF9F5] hover:bg-white/10 transition-colors"
                                              title={isEs ? "Copiar comando" : "Copy command"}
                                            >
                                              {copiedId === cmdKey ? (
                                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                              ) : (
                                                <Copy className="h-3.5 w-3.5" />
                                              )}
                                            </button>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                              {/* Fallback notice */}
                              {res?.fallback_notice && (
                                <p className="text-[11px] text-muted-foreground border-t border-border/70 pt-2">
                                  {res.fallback_notice}
                                </p>
                              )}

                              {/* Message Footer Actions: Copy & Cross-mode Translate */}
                              <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-border/70">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                                  onClick={() =>
                                    void handleCopy(buildCopyableReply(turn), turn.id)
                                  }
                                >
                                  {copiedId === turn.id ? (
                                    <Check className="h-3 w-3 mr-1 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3 w-3 mr-1" />
                                  )}
                                  {copiedId === turn.id
                                    ? isEs
                                      ? "Copiado"
                                      : "Copied"
                                    : isEs
                                    ? "Copiar"
                                    : "Copy"}
                                </Button>

                                {canSwitchModes && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={sending}
                                    className="h-7 px-2.5 text-[11px]"
                                    onClick={() => void translateTurnToOtherMode(turn)}
                                  >
                                    <ArrowRightLeft className="h-3 w-3 mr-1.5 text-[hsl(var(--clay))]" />
                                    {isExec
                                      ? isEs
                                        ? "Ver solución Técnica TI"
                                        : "View Technical IT detail"
                                      : isEs
                                      ? "Traducir a modo Ejecutivo"
                                      : "Translate for Executives"}
                                  </Button>
                                )}
                              </div>

                              {/* Follow-up suggestions on latest message */}
                              {isLast &&
                                res?.follow_up_questions &&
                                res.follow_up_questions.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {res.follow_up_questions.map((fq, fIdx) => (
                                      <button
                                        key={fIdx}
                                        type="button"
                                        disabled={sending}
                                        onClick={() => void sendMessage(fq)}
                                        className="rounded-sm border border-border bg-background hover:bg-accent px-2.5 py-1 text-[11px] text-left text-foreground/85 transition-[background-color,transform] duration-150 active:scale-[0.98]"
                                      >
                                        {fq}
                                      </button>
                                    ))}
                                  </div>
                                )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {sending && (
                  <div className="flex items-center gap-2.5 rounded-sm border border-border bg-card px-3.5 py-3 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[hsl(var(--clay))]" />
                    <span>
                      {chatMode === "executive"
                        ? isEs
                          ? "Consultando el entorno y traduciendo a lenguaje ejecutivo..."
                          : "Reading environment status and drafting executive summary..."
                        : isEs
                        ? "Analizando telemetría de ViperIDS y preparando solución técnica..."
                        : "Inspecting live ViperIDS telemetry and drafting technical guidance..."}
                    </span>
                  </div>
                )}
              </div>

              {/* 10-second Delayed Suggested Prompts Pop-up (interruptible fade + slide + scale transition) */}
              {activeConversationId === null && currentMessages.length === 0 && (
                <div
                  role="dialog"
                  aria-hidden={!(showSuggestionsPopup && !sending)}
                  aria-label={isEs ? "Consultas sugeridas" : "Suggested prompts"}
                  className={`origin-bottom absolute inset-x-4 bottom-3 z-20 max-h-[calc(100%-1.5rem)] overflow-y-auto custom-scrollbar rounded-sm border border-border border-t-2 border-t-[hsl(var(--clay))] bg-card/95 backdrop-blur-sm shadow-xl p-3.5 space-y-2.5 transition-[transform,opacity] ease-out-expo ${
                    showSuggestionsPopup && !sending
                      ? "duration-200 opacity-100 translate-y-0 scale-100 pointer-events-auto"
                      : "duration-150 opacity-0 translate-y-3 scale-[0.97] pointer-events-none"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Sparkles className="h-3 w-3 text-[hsl(var(--clay))]" />
                      {isEs ? "Consultas sugeridas" : "Suggested prompts"}
                    </div>
                    <button
                      type="button"
                      tabIndex={showSuggestionsPopup && !sending ? 0 : -1}
                      onClick={() => {
                        setShowSuggestionsPopup(false);
                        setSuggestionsDismissed(true);
                      }}
                      aria-label={isEs ? "Cerrar sugerencias" : "Dismiss suggestions"}
                      className="rounded-sm p-1 text-muted-foreground hover:text-foreground hover:bg-accent transition-[background-color,color,transform] duration-150 active:scale-95"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    {suggestions.map((item, idx) => (
                      <button
                        key={item.label}
                        type="button"
                        tabIndex={showSuggestionsPopup && !sending ? 0 : -1}
                        disabled={sending}
                        style={
                          showSuggestionsPopup && !sending
                            ? { transitionDelay: `${idx * 35}ms` }
                            : undefined
                        }
                        onClick={() => void handleSelectSuggestion(item.prompt)}
                        className={`group rounded-sm border border-border bg-background hover:bg-accent/70 hover:border-foreground/30 p-3 text-left transition-[opacity,transform,background-color,border-color] duration-200 ease-out-expo active:scale-[0.98] ${
                          showSuggestionsPopup && !sending
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 translate-y-1.5"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            {item.label}
                          </span>
                          <MessageSquare className="h-3.5 w-3.5 text-muted-foreground group-hover:text-[hsl(var(--clay))] shrink-0" />
                        </div>
                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                          {item.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="shrink-0 border-t border-border bg-card px-4 py-3 space-y-2"
            >
              <div className="flex items-end gap-2">
                <Textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  rows={2}
                  disabled={sending || loadingMessages}
                  placeholder={
                    activeConversation
                      ? isEs
                        ? "Continúa esta conversación..."
                        : "Continue this conversation..."
                      : chatMode === "executive"
                      ? isEs
                        ? "Ej: ¿Hay algo afectando a las sucursales o clientes en este momento?"
                        : "e.g., Is anything impacting branches or customers right now?"
                      : isEs
                      ? "Ej: ¿Qué servidor tiene mayor carga o qué servicio está fallando?"
                      : "e.g., Which server has the highest load or which service is failing?"
                  }
                  className="min-h-[48px] max-h-[120px] resize-none text-sm bg-background border-input focus-visible:ring-1"
                />
                <Button
                  type="submit"
                  size="icon"
                  disabled={sending || loadingMessages || !draft.trim()}
                  className="h-10 w-10 shrink-0 editorial-cta bg-primary text-primary-foreground hover:bg-primary/90"
                  aria-label={isEs ? "Enviar consulta" : "Send message"}
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <div className="flex items-center justify-between gap-3 text-[10px] text-muted-foreground font-mono">
                <span className="truncate">
                  {activeConversation
                    ? isEs
                      ? "Guardado automáticamente · Puedes retomarlo luego"
                      : "Auto-saved · Resume anytime"
                    : isEs
                    ? "Telemetría en vivo ViperIDS · Se guardará en tu historial"
                    : "Live ViperIDS telemetry · Saved to your history"}
                </span>
                <span className="hidden sm:inline shrink-0">
                  {isEs ? "Enter enviar · Shift+Enter salto" : "Enter send · Shift+Enter newline"}
                </span>
              </div>
            </form>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};
