import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  AIChatContextSummary,
  AIChatHistoryItem,
  AIChatMode,
  AIChatResponse,
  aiService,
} from "@/services/aiService";
import { useLanguage } from "@/contexts/LanguageContext";

export interface AIChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  chatMode: AIChatMode;
  response?: AIChatResponse;
  error?: string;
}

interface AIChatEngineInfo {
  ai_configured: boolean;
  ai_provider: string;
  ai_model: string;
  ai_reasoning_effort?: string;
  ai_mode: "live" | "fallback";
}

interface AIChatContextValue {
  isOpen: boolean;
  chatMode: AIChatMode;
  threads: Record<AIChatMode, AIChatTurn[]>;
  sending: boolean;
  loadingContext: boolean;
  contextSummary: AIChatContextSummary | null;
  engineInfo: AIChatEngineInfo | null;
  openChat: (mode?: AIChatMode) => void;
  closeChat: () => void;
  toggleChat: () => void;
  setChatMode: (mode: AIChatMode) => void;
  refreshContext: () => Promise<void>;
  sendMessage: (message: string, overrideMode?: AIChatMode) => Promise<void>;
  translateTurnToOtherMode: (turn: AIChatTurn) => Promise<void>;
  clearCurrentThread: () => void;
}

const STORAGE_KEY = "cejjas_ai_chat_threads_v1";
const MODE_STORAGE_KEY = "cejjas_ai_chat_mode_v1";

const EMPTY_THREADS: Record<AIChatMode, AIChatTurn[]> = {
  executive: [],
  technical: [],
};

function loadStoredThreads(): Record<AIChatMode, AIChatTurn[]> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_THREADS;
    const parsed = JSON.parse(raw);
    return {
      executive: Array.isArray(parsed?.executive) ? parsed.executive.slice(-24) : [],
      technical: Array.isArray(parsed?.technical) ? parsed.technical.slice(-24) : [],
    };
  } catch {
    return EMPTY_THREADS;
  }
}

function loadStoredMode(): AIChatMode {
  try {
    const raw = sessionStorage.getItem(MODE_STORAGE_KEY);
    return raw === "executive" ? "executive" : "technical";
  } catch {
    return "technical";
  }
}

const AIChatContext = createContext<AIChatContextValue | undefined>(undefined);

export const AIChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [chatMode, setChatModeState] = useState<AIChatMode>(loadStoredMode);
  const [threads, setThreads] = useState<Record<AIChatMode, AIChatTurn[]>>(loadStoredThreads);
  const [sending, setSending] = useState(false);
  const [loadingContext, setLoadingContext] = useState(false);
  const [contextSummary, setContextSummary] = useState<AIChatContextSummary | null>(null);
  const [engineInfo, setEngineInfo] = useState<AIChatEngineInfo | null>(null);

  const threadsRef = useRef(threads);
  threadsRef.current = threads;

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(threads));
    } catch {
      // Ignore storage quota errors
    }
  }, [threads]);

  const setChatMode = useCallback((mode: AIChatMode) => {
    setChatModeState(mode);
    try {
      sessionStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const refreshContext = useCallback(async () => {
    setLoadingContext(true);
    try {
      const data = await aiService.getChatContext();
      setContextSummary(data.context_summary);
      setEngineInfo({
        ai_configured: data.ai_configured,
        ai_provider: data.ai_provider,
        ai_model: data.ai_model,
        ai_reasoning_effort: data.ai_reasoning_effort,
        ai_mode: data.ai_mode,
      });
    } catch {
      // Non-blocking telemetry refresh
    } finally {
      setLoadingContext(false);
    }
  }, []);

  const openChat = useCallback(
    (mode?: AIChatMode) => {
      if (mode) {
        setChatMode(mode);
      }
      setIsOpen(true);
    },
    [setChatMode]
  );

  const closeChat = useCallback(() => setIsOpen(false), []);
  const toggleChat = useCallback(() => setIsOpen((v) => !v), []);

  useEffect(() => {
    if (isOpen) {
      refreshContext();
    }
  }, [isOpen, refreshContext]);

  const sendMessage = useCallback(
    async (rawMessage: string, overrideMode?: AIChatMode) => {
      const trimmed = rawMessage.trim();
      if (!trimmed || sending) return;

      const targetMode = overrideMode || chatMode;
      if (overrideMode && overrideMode !== chatMode) {
        setChatMode(overrideMode);
      }

      const lang: "es" | "en" = language === "en" ? "en" : "es";
      const existingThread = threadsRef.current[targetMode] || [];
      const historyPayload: AIChatHistoryItem[] = existingThread
        .filter((turn) => !turn.error && turn.content.trim().length > 0)
        .slice(-8)
        .map((turn) => ({
          role: turn.role,
          content: turn.content,
        }));

      const userTurn: AIChatTurn = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: "user",
        content: trimmed,
        timestamp: new Date().toISOString(),
        chatMode: targetMode,
      };

      setThreads((prev) => ({
        ...prev,
        [targetMode]: [...prev[targetMode], userTurn].slice(-24),
      }));
      setSending(true);

      try {
        const res = await aiService.chat({
          language: lang,
          chat_mode: targetMode,
          message: trimmed,
          history: historyPayload,
        });

        setContextSummary(res.context_summary);
        setEngineInfo((prev) => ({
          ai_configured: res.mode === "live",
          ai_provider: res.provider,
          ai_model: res.model,
          ai_reasoning_effort: prev?.ai_reasoning_effort,
          ai_mode: res.mode,
        }));

        const assistantTurn: AIChatTurn = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          content: res.reply,
          timestamp: res.generated_at || new Date().toISOString(),
          chatMode: targetMode,
          response: res,
        };

        setThreads((prev) => ({
          ...prev,
          [targetMode]: [...prev[targetMode], assistantTurn].slice(-24),
        }));
      } catch (err) {
        const errText =
          err instanceof Error
            ? err.message
            : lang === "en"
            ? "Could not reach the CEJJAS AI chat endpoint."
            : "No se pudo consultar el chat IA de CEJJAS.";

        const errorTurn: AIChatTurn = {
          id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          content: errText,
          timestamp: new Date().toISOString(),
          chatMode: targetMode,
          error: errText,
        };

        setThreads((prev) => ({
          ...prev,
          [targetMode]: [...prev[targetMode], errorTurn].slice(-24),
        }));
      } finally {
        setSending(false);
      }
    },
    [chatMode, language, sending, setChatMode]
  );

  const translateTurnToOtherMode = useCallback(
    async (turn: AIChatTurn) => {
      if (sending) return;
      const isEn = language === "en";
      const excerpt = turn.content.slice(0, 500);
      if (turn.chatMode === "technical") {
        const prompt = isEn
          ? `Translate this technical finding into clear, non-technical executive language (business impact, urgency, and next steps): "${excerpt}"`
          : `Traduce este hallazgo técnico a lenguaje ejecutivo claro para personal fuera de TI (impacto al negocio, urgencia y próximos pasos): "${excerpt}"`;
        await sendMessage(prompt, "executive");
      } else {
        const prompt = isEn
          ? `Provide the deep IT technical breakdown, root-cause clues, and safe verification commands for this executive summary: "${excerpt}"`
          : `Dame el desglose técnico de TI, posibles causas raíz y comandos seguros de verificación para este resumen ejecutivo: "${excerpt}"`;
        await sendMessage(prompt, "technical");
      }
    },
    [language, sendMessage, sending]
  );

  const clearCurrentThread = useCallback(() => {
    setThreads((prev) => ({
      ...prev,
      [chatMode]: [],
    }));
  }, [chatMode]);

  return (
    <AIChatContext.Provider
      value={{
        isOpen,
        chatMode,
        threads,
        sending,
        loadingContext,
        contextSummary,
        engineInfo,
        openChat,
        closeChat,
        toggleChat,
        setChatMode,
        refreshContext,
        sendMessage,
        translateTurnToOtherMode,
        clearCurrentThread,
      }}
    >
      {children}
    </AIChatContext.Provider>
  );
};

export function useAIChat(): AIChatContextValue {
  const ctx = useContext(AIChatContext);
  if (!ctx) {
    throw new Error("useAIChat must be used within an AIChatProvider");
  }
  return ctx;
}
