import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AIChatContextSummary,
  AIChatConversationSummary,
  AIChatHistoryItem,
  AIChatMode,
  AIChatResponse,
  AIChatStoredTurn,
  aiService,
} from "@/services/aiService";
import { pb } from "@/lib/pocketbase";
import {
  authService,
  getAllowedChatModesForRole,
  normalizeUserRole,
  UserRole,
} from "@/services/authService";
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

export interface SendMessageOptions {
  overrideMode?: AIChatMode;
  forceNewConversation?: boolean;
  customTitle?: string;
}

interface AIChatContextValue {
  isOpen: boolean;
  userRole: UserRole;
  allowedModes: AIChatMode[];
  canSwitchModes: boolean;
  maxConversations: number;
  chatMode: AIChatMode;
  conversations: AIChatConversationSummary[];
  activeConversationId: string | null;
  activeConversation: AIChatConversationSummary | null;
  currentMessages: AIChatTurn[];
  loadingConversations: boolean;
  loadingMessages: boolean;
  sending: boolean;
  loadingContext: boolean;
  contextSummary: AIChatContextSummary | null;
  engineInfo: AIChatEngineInfo | null;
  scrollIntent: "load" | "message";
  openChat: (mode?: AIChatMode) => void;
  closeChat: () => void;
  toggleChat: () => void;
  setChatMode: (mode: AIChatMode) => void;
  refreshContext: () => Promise<void>;
  refreshConversations: () => Promise<void>;
  selectConversation: (id: string) => Promise<void>;
  startNewConversation: (mode?: AIChatMode) => void;
  renameConversation: (id: string, title: string) => Promise<AIChatConversationSummary>;
  deleteConversation: (id: string) => Promise<void>;
  sendMessage: (
    message: string,
    modeOrOptions?: AIChatMode | SendMessageOptions
  ) => Promise<void>;
  translateTurnToOtherMode: (turn: AIChatTurn) => Promise<void>;
  clearDraftOrActive: () => Promise<void>;
}

const MODE_STORAGE_KEY = "cejjas_ai_chat_mode_v1";

function resolveInitialRole(): UserRole {
  return normalizeUserRole(authService.getCurrentUser()?.role);
}

function clampModeToAllowed(mode: AIChatMode, allowed: AIChatMode[]): AIChatMode {
  if (allowed.includes(mode)) return mode;
  return allowed[0] || "executive";
}

function loadStoredMode(allowed: AIChatMode[]): AIChatMode {
  try {
    const raw = sessionStorage.getItem(MODE_STORAGE_KEY);
    if (raw === "executive" || raw === "technical") {
      return clampModeToAllowed(raw, allowed);
    }
  } catch {
    // Ignore storage errors
  }
  return allowed[0] || "executive";
}

function storedTurnToTurn(turn: AIChatStoredTurn): AIChatTurn {
  return {
    id: turn.id,
    role: turn.role,
    content: turn.content,
    timestamp: turn.timestamp,
    chatMode: turn.chat_mode === "executive" ? "executive" : "technical",
    response: turn.response,
    error: turn.error,
  };
}

function sortConversations(items: AIChatConversationSummary[]): AIChatConversationSummary[] {
  return [...items].sort((a, b) => {
    const aTime = Date.parse(a.last_message_at || a.updated || a.created || "") || 0;
    const bTime = Date.parse(b.last_message_at || b.updated || b.created || "") || 0;
    return bTime - aTime;
  });
}

function upsertConversation(
  list: AIChatConversationSummary[],
  summary: AIChatConversationSummary
): AIChatConversationSummary[] {
  const next = list.filter((item) => item.id !== summary.id);
  next.unshift(summary);
  return sortConversations(next);
}

const AIChatContext = createContext<AIChatContextValue | undefined>(undefined);

export const AIChatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language } = useLanguage();
  const initialRole = resolveInitialRole();
  const initialAllowed = getAllowedChatModesForRole(initialRole);

  const [isOpen, setIsOpen] = useState(false);
  const [userRole, setUserRole] = useState<UserRole>(initialRole);
  const [allowedModes, setAllowedModes] = useState<AIChatMode[]>(initialAllowed);
  const [maxConversations, setMaxConversations] = useState<number>(80);
  const [chatMode, setChatModeState] = useState<AIChatMode>(() =>
    loadStoredMode(initialAllowed)
  );
  const [conversations, setConversations] = useState<AIChatConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messagesByConversation, setMessagesByConversation] = useState<
    Record<string, AIChatTurn[]>
  >({});
  const [draftMessages, setDraftMessages] = useState<AIChatTurn[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadingContext, setLoadingContext] = useState(false);
  const [contextSummary, setContextSummary] = useState<AIChatContextSummary | null>(null);
  const [engineInfo, setEngineInfo] = useState<AIChatEngineInfo | null>(null);
  const [scrollIntent, setScrollIntent] = useState<"load" | "message">("load");

  const allowedModesRef = useRef(allowedModes);
  allowedModesRef.current = allowedModes;

  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  const activeConversationIdRef = useRef(activeConversationId);
  activeConversationIdRef.current = activeConversationId;

  const messagesByConvRef = useRef(messagesByConversation);
  messagesByConvRef.current = messagesByConversation;

  const draftMessagesRef = useRef(draftMessages);
  draftMessagesRef.current = draftMessages;

  const selectSeqRef = useRef(0);

  const persistMode = useCallback((mode: AIChatMode, allowedOverride?: AIChatMode[]) => {
    const allowed = allowedOverride || allowedModesRef.current;
    const safeMode = clampModeToAllowed(mode, allowed);
    setChatModeState(safeMode);
    try {
      sessionStorage.setItem(MODE_STORAGE_KEY, safeMode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const refreshContext = useCallback(async () => {
    if (!pb.authStore.isValid) return;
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

      // Authoritative server-side RBAC policy sync
      if (data.user_role) {
        const nextRole = normalizeUserRole(data.user_role);
        setUserRole(nextRole);
      }
      if (Array.isArray(data.allowed_chat_modes) && data.allowed_chat_modes.length > 0) {
        const nextAllowed = data.allowed_chat_modes;
        setAllowedModes(nextAllowed);
        allowedModesRef.current = nextAllowed;

        // If current mode is no longer allowed (e.g. role downgraded), clamp immediately
        setChatModeState((prev) => {
          const safe = clampModeToAllowed(prev, nextAllowed);
          if (safe !== prev) {
            setActiveConversationId(null);
            setDraftMessages([]);
          }
          return safe;
        });
      }
      if (typeof data.max_conversations === "number" && data.max_conversations > 0) {
        setMaxConversations(data.max_conversations);
      }
    } catch {
      // Non-blocking telemetry refresh
    } finally {
      setLoadingContext(false);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    if (!pb.authStore.isValid) {
      setConversations([]);
      return;
    }
    setLoadingConversations(true);
    try {
      const items = await aiService.listConversations({ limit: 80 });
      const allowed = allowedModesRef.current;
      const filtered = items.filter((item) => allowed.includes(item.chat_mode));
      setConversations(sortConversations(filtered));
    } catch {
      // Non-blocking list refresh
    } finally {
      setLoadingConversations(false);
    }
  }, []);

  // Reset in-memory conversation state & re-sync RBAC whenever auth session changes
  useEffect(() => {
    const unsubscribe = pb.authStore.onChange(() => {
      if (!pb.authStore.isValid) {
        setIsOpen(false);
        setUserRole("executive");
        setAllowedModes(["executive"]);
        allowedModesRef.current = ["executive"];
        setChatModeState("executive");
        setConversations([]);
        setActiveConversationId(null);
        setMessagesByConversation({});
        setDraftMessages([]);
        setContextSummary(null);
      } else {
        const nextRole = resolveInitialRole();
        const nextAllowed = getAllowedChatModesForRole(nextRole);
        setUserRole(nextRole);
        setAllowedModes(nextAllowed);
        allowedModesRef.current = nextAllowed;
        setActiveConversationId(null);
        setMessagesByConversation({});
        setDraftMessages([]);
        persistMode(nextAllowed[0] || "executive", nextAllowed);
        void refreshContext();
        void refreshConversations();
      }
    });
    return () => {
      unsubscribe();
    };
  }, [persistMode, refreshContext, refreshConversations]);

  useEffect(() => {
    if (isOpen && pb.authStore.isValid) {
      void refreshContext();
      void refreshConversations();
    }
  }, [isOpen, refreshContext, refreshConversations]);

  const startNewConversation = useCallback(
    (mode?: AIChatMode) => {
      selectSeqRef.current += 1;
      setLoadingMessages(false);
      setActiveConversationId(null);
      setDraftMessages([]);
      setScrollIntent("load");
      if (mode) {
        persistMode(mode);
      }
    },
    [persistMode]
  );

  const setChatMode = useCallback(
    (mode: AIChatMode) => {
      const safeMode = clampModeToAllowed(mode, allowedModesRef.current);
      const currentActiveId = activeConversationIdRef.current;
      if (currentActiveId) {
        const activeConv = conversationsRef.current.find((c) => c.id === currentActiveId);
        // Switching to the other audience mode opens a fresh conversation draft in that mode,
        // keeping the previously viewed conversation intact in the saved history list.
        if (activeConv && activeConv.chat_mode !== safeMode) {
          selectSeqRef.current += 1;
          setLoadingMessages(false);
          setActiveConversationId(null);
          setDraftMessages([]);
          setScrollIntent("load");
        }
      }
      persistMode(safeMode);
    },
    [persistMode]
  );

  const selectConversation = useCallback(
    async (id: string) => {
      if (!id) return;
      const cachedSummary = conversationsRef.current.find((c) => c.id === id);
      if (cachedSummary && !allowedModesRef.current.includes(cachedSummary.chat_mode)) {
        return;
      }

      const reqSeq = ++selectSeqRef.current;
      setActiveConversationId(id);
      setDraftMessages([]);
      setScrollIntent("load");

      if (cachedSummary) {
        persistMode(cachedSummary.chat_mode);
      }

      const hasCachedTurns = Array.isArray(messagesByConvRef.current[id]);
      if (!hasCachedTurns) {
        setLoadingMessages(true);
      }

      try {
        const detail = await aiService.getConversation(id);
        if (selectSeqRef.current !== reqSeq) return;

        if (!allowedModesRef.current.includes(detail.chat_mode)) {
          setActiveConversationId(null);
          return;
        }

        const turns = Array.isArray(detail.messages)
          ? detail.messages.map(storedTurnToTurn)
          : [];
        setMessagesByConversation((prev) => ({
          ...prev,
          [id]: turns,
        }));
        persistMode(detail.chat_mode);
        setConversations((prev) =>
          upsertConversation(prev, {
            id: detail.id,
            title: detail.title,
            chat_mode: detail.chat_mode,
            language: detail.language,
            preview: detail.preview,
            message_count: detail.message_count,
            last_message_at: detail.last_message_at,
            created: detail.created,
            updated: detail.updated,
          })
        );
      } catch {
        // Keep whatever cached state exists if fetch fails
      } finally {
        if (selectSeqRef.current === reqSeq) {
          setLoadingMessages(false);
        }
      }
    },
    [persistMode]
  );

  const renameConversation = useCallback(async (id: string, title: string) => {
    const updated = await aiService.renameConversation(id, title);
    setConversations((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, title: updated.title, updated: updated.updated } : item
      )
    );
    return updated;
  }, []);

  const deleteConversation = useCallback(async (id: string) => {
    await aiService.deleteConversation(id);
    setConversations((prev) => prev.filter((item) => item.id !== id));
    setMessagesByConversation((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (activeConversationIdRef.current === id) {
      setActiveConversationId(null);
      setDraftMessages([]);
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

  const sendMessage = useCallback(
    async (rawMessage: string, modeOrOptions?: AIChatMode | SendMessageOptions) => {
      const trimmed = rawMessage.trim();
      if (!trimmed || sending) return;

      const options: SendMessageOptions =
        typeof modeOrOptions === "string"
          ? { overrideMode: modeOrOptions }
          : modeOrOptions || {};

      const requestedMode = options.overrideMode || chatMode;
      const targetMode = clampModeToAllowed(requestedMode, allowedModesRef.current);
      const forceNew = Boolean(options.forceNewConversation);
      let targetConvId = forceNew ? null : activeConversationIdRef.current;

      // Conversations are mode-immutable: if switching mode, open a dedicated new conversation
      if (targetConvId) {
        const activeConv = conversationsRef.current.find((c) => c.id === targetConvId);
        if (activeConv && activeConv.chat_mode !== targetMode) {
          targetConvId = null;
        }
      }

      if (targetMode !== chatMode) {
        persistMode(targetMode);
      }
      if (!targetConvId && activeConversationIdRef.current !== null) {
        setActiveConversationId(null);
      }

      const lang: "es" | "en" = language === "en" ? "en" : "es";
      const existingTurns = targetConvId
        ? messagesByConvRef.current[targetConvId] || []
        : draftMessagesRef.current;

      const historyPayload: AIChatHistoryItem[] = existingTurns
        .filter((turn) => !turn.error && turn.content.trim().length > 0)
        .slice(-8)
        .map((turn) => ({
          role: turn.role,
          content: turn.content,
        }));

      const tempUserId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const userTurn: AIChatTurn = {
        id: tempUserId,
        role: "user",
        content: trimmed,
        timestamp: new Date().toISOString(),
        chatMode: targetMode,
      };

      setScrollIntent("message");
      if (targetConvId) {
        setMessagesByConversation((prev) => ({
          ...prev,
          [targetConvId!]: [...(prev[targetConvId!] || []), userTurn],
        }));
      } else {
        setDraftMessages((prev) => [...prev, userTurn]);
      }

      setSending(true);

      try {
        const res = await aiService.chat({
          language: lang,
          chat_mode: targetMode,
          message: trimmed,
          history: historyPayload,
          conversation_id: targetConvId || undefined,
          conversation_title: options.customTitle,
        });

        setContextSummary(res.context_summary);
        setEngineInfo((prev) => ({
          ai_configured: res.mode === "live",
          ai_provider: res.provider,
          ai_model: res.model,
          ai_reasoning_effort: prev?.ai_reasoning_effort,
          ai_mode: res.mode,
        }));

        const finalUserTurn: AIChatTurn = res.user_turn_id
          ? { ...userTurn, id: res.user_turn_id }
          : userTurn;

        const assistantTurn: AIChatTurn = {
          id:
            res.assistant_turn_id ||
            `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          content: res.reply,
          timestamp: res.generated_at || new Date().toISOString(),
          chatMode: targetMode,
          response: res,
        };

        const persistedId = res.conversation_id || targetConvId;
        if (persistedId) {
          if (targetConvId) {
            setMessagesByConversation((prev) => {
              const current = prev[persistedId] || [];
              const updated = current.map((t) =>
                t.id === tempUserId ? finalUserTurn : t
              );
              return {
                ...prev,
                [persistedId]: [...updated, assistantTurn],
              };
            });
          } else {
            const priorDraft = draftMessagesRef.current
              .filter((t) => t.id !== tempUserId)
              .filter((t) => !t.error);
            setMessagesByConversation((prev) => ({
              ...prev,
              [persistedId]: [...priorDraft, finalUserTurn, assistantTurn],
            }));
            setDraftMessages([]);
            setActiveConversationId(persistedId);
          }

          if (res.conversation) {
            setConversations((prev) => upsertConversation(prev, res.conversation!));
          } else {
            void refreshConversations();
          }
        } else {
          setDraftMessages((prev) => [
            ...prev.map((t) => (t.id === tempUserId ? finalUserTurn : t)),
            assistantTurn,
          ]);
        }
      } catch (err) {
        const errText =
          err instanceof Error
            ? err.message
            : lang === "en"
            ? "Could not reach the ViperIDS AI chat endpoint."
            : "No se pudo consultar el chat IA de ViperIDS.";

        const errorTurn: AIChatTurn = {
          id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "assistant",
          content: errText,
          timestamp: new Date().toISOString(),
          chatMode: targetMode,
          error: errText,
        };

        if (targetConvId) {
          setMessagesByConversation((prev) => ({
            ...prev,
            [targetConvId!]: [...(prev[targetConvId!] || []), errorTurn],
          }));
        } else {
          setDraftMessages((prev) => [...prev, errorTurn]);
        }
      } finally {
        setSending(false);
      }
    },
    [chatMode, language, persistMode, refreshConversations, sending]
  );

  const translateTurnToOtherMode = useCallback(
    async (turn: AIChatTurn) => {
      if (sending) return;
      const targetMode: AIChatMode = turn.chatMode === "technical" ? "executive" : "technical";
      if (!allowedModesRef.current.includes(targetMode)) {
        return;
      }

      const isEn = language === "en";
      const excerpt = turn.content.slice(0, 500);
      const sourceConv = activeConversationIdRef.current
        ? conversationsRef.current.find((c) => c.id === activeConversationIdRef.current)
        : null;
      const baseTitle = sourceConv?.title || excerpt.slice(0, 48);

      if (targetMode === "executive") {
        const prompt = isEn
          ? `Translate this technical finding into clear, non-technical executive language (business impact, urgency, and next steps): "${excerpt}"`
          : `Traduce este hallazgo técnico a lenguaje ejecutivo claro para personal fuera de TI (impacto al negocio, urgencia y próximos pasos): "${excerpt}"`;
        await sendMessage(prompt, {
          overrideMode: "executive",
          forceNewConversation: true,
          customTitle: `${isEn ? "Executive" : "Ejecutivo"}: ${baseTitle}`,
        });
      } else {
        const prompt = isEn
          ? `Provide the deep IT technical breakdown, root-cause clues, and safe verification commands for this executive summary: "${excerpt}"`
          : `Dame el desglose técnico de TI, posibles causas raíz y comandos seguros de verificación para este resumen ejecutivo: "${excerpt}"`;
        await sendMessage(prompt, {
          overrideMode: "technical",
          forceNewConversation: true,
          customTitle: `${isEn ? "IT Detail" : "Técnico TI"}: ${baseTitle}`,
        });
      }
    },
    [language, sendMessage, sending]
  );

  const clearDraftOrActive = useCallback(async () => {
    const activeId = activeConversationIdRef.current;
    if (activeId) {
      await deleteConversation(activeId);
    } else {
      setDraftMessages([]);
    }
  }, [deleteConversation]);

  const activeConversation = useMemo(
    () =>
      activeConversationId
        ? conversations.find((c) => c.id === activeConversationId) || null
        : null,
    [activeConversationId, conversations]
  );

  const currentMessages = useMemo(() => {
    if (activeConversationId) {
      return messagesByConversation[activeConversationId] || [];
    }
    return draftMessages;
  }, [activeConversationId, draftMessages, messagesByConversation]);

  const canSwitchModes = allowedModes.length > 1;

  return (
    <AIChatContext.Provider
      value={{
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
        toggleChat,
        setChatMode,
        refreshContext,
        refreshConversations,
        selectConversation,
        startNewConversation,
        renameConversation,
        deleteConversation,
        sendMessage,
        translateTurnToOtherMode,
        clearDraftOrActive,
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
