import React, { useMemo, useRef, useState, useEffect } from "react";
import {
  Briefcase,
  Check,
  History,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AIChatConversationSummary, AIChatMode } from "@/services/aiService";

type ModeFilter = "all" | AIChatMode;

interface AIChatConversationsPanelProps {
  conversations: AIChatConversationSummary[];
  activeConversationId: string | null;
  activeChatMode: AIChatMode;
  allowedModes: AIChatMode[];
  maxConversations?: number;
  loading: boolean;
  disabled: boolean;
  isEs: boolean;
  onSelect: (id: string) => void;
  onNewConversation: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onCloseMobile?: () => void;
}

type DateGroupKey = "today" | "yesterday" | "week" | "older";

interface ConversationGroup {
  key: DateGroupKey;
  label: string;
  items: AIChatConversationSummary[];
}

function getConversationDate(conv: AIChatConversationSummary): Date | null {
  const raw = conv.last_message_at || conv.updated || conv.created;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getDateGroupKey(date: Date | null, now: Date): DateGroupKey {
  if (!date) return "older";
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - startOfDate) / (24 * 60 * 60 * 1000));

  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays <= 7) return "week";
  return "older";
}

function formatConversationTimestamp(conv: AIChatConversationSummary, isEs: boolean): string {
  const date = getConversationDate(conv);
  if (!date) return "";
  const now = new Date();
  const group = getDateGroupKey(date, now);
  const timeStr = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  if (group === "today") return timeStr;
  if (group === "yesterday") return isEs ? `Ayer ${timeStr}` : `Yesterday ${timeStr}`;

  const locale = isEs ? "es-ES" : "en-US";
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString(locale, { day: "numeric", month: "short" });
  }
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit" });
}

export const AIChatConversationsPanel: React.FC<AIChatConversationsPanelProps> = ({
  conversations,
  activeConversationId,
  activeChatMode,
  allowedModes,
  maxConversations = 80,
  loading,
  disabled,
  isEs,
  onSelect,
  onNewConversation,
  onRename,
  onDelete,
  onCloseMobile,
}) => {
  const canFilterModes = allowedModes.length > 1;
  const [searchQuery, setSearchQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<ModeFilter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [savingRename, setSavingRename] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [editingId]);

  const counts = useMemo(() => {
    let executive = 0;
    let technical = 0;
    for (const c of conversations) {
      if (c.chat_mode === "executive") executive++;
      else technical++;
    }
    return { all: conversations.length, executive, technical };
  }, [conversations]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (modeFilter !== "all" && conv.chat_mode !== modeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        conv.title.toLowerCase().includes(q) ||
        (conv.preview || "").toLowerCase().includes(q)
      );
    });
  }, [conversations, modeFilter, searchQuery]);

  const groupedConversations = useMemo<ConversationGroup[]>(() => {
    const now = new Date();
    const buckets: Record<DateGroupKey, AIChatConversationSummary[]> = {
      today: [],
      yesterday: [],
      week: [],
      older: [],
    };
    for (const conv of filteredConversations) {
      const key = getDateGroupKey(getConversationDate(conv), now);
      buckets[key].push(conv);
    }

    const labels: Record<DateGroupKey, string> = isEs
      ? {
          today: "Hoy",
          yesterday: "Ayer",
          week: "Últimos 7 días",
          older: "Anteriores",
        }
      : {
          today: "Today",
          yesterday: "Yesterday",
          week: "Last 7 days",
          older: "Older",
        };

    const order: DateGroupKey[] = ["today", "yesterday", "week", "older"];
    return order
      .filter((key) => buckets[key].length > 0)
      .map((key) => ({
        key,
        label: labels[key],
        items: buckets[key],
      }));
  }, [filteredConversations, isEs]);

  const beginRename = (conv: AIChatConversationSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmDeleteId(null);
    setEditingId(conv.id);
    setEditingTitle(conv.title);
  };

  const cancelRename = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingId(null);
    setEditingTitle("");
  };

  const commitRename = async (id: string, e?: React.FormEvent | React.MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    const trimmed = editingTitle.trim();
    if (!trimmed || savingRename) return;
    setSavingRename(true);
    try {
      await onRename(id, trimmed);
      setEditingId(null);
      setEditingTitle("");
    } finally {
      setSavingRename(false);
    }
  };

  const handleConfirmDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <aside
      aria-label={isEs ? "Historial de conversaciones" : "Conversation history"}
      className="flex flex-col h-full bg-secondary/40 border-r border-border select-none"
    >
      {/* Sidebar Header */}
      <div className="shrink-0 px-3.5 pt-4 pb-3 border-b border-border/80 space-y-2.5 bg-card/60">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <History className="h-3.5 w-3.5 text-[hsl(var(--clay))] shrink-0" />
            <span className="font-mono text-[11px] uppercase tracking-wider font-semibold text-foreground truncate">
              {isEs ? "Conversaciones" : "Conversations"}
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-sm bg-secondary text-muted-foreground tabular-nums">
              {counts.all >= maxConversations - 10
                ? `${counts.all}/${maxConversations}`
                : counts.all}
            </span>
          </div>

          {onCloseMobile && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 gap-1 text-[11px] md:hidden text-foreground"
              onClick={onCloseMobile}
              aria-label={isEs ? "Volver al chat" : "Back to chat"}
            >
              <span>{isEs ? "Chat" : "Chat"}</span>
              <X className="h-3 w-3" />
            </Button>
          )}
        </div>

        {/* New Conversation CTA */}
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          onClick={() => {
            onNewConversation();
            onCloseMobile?.();
          }}
          className="w-full h-8 justify-center gap-1.5 text-xs font-medium rounded-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-[background-color,transform] duration-150 active:scale-[0.98]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>
            {isEs ? "Nueva conversación" : "New conversation"}
          </span>
          <span className="ml-auto font-mono text-[9px] uppercase px-1.5 py-0.5 rounded-sm bg-primary-foreground/15 text-primary-foreground/90">
            {activeChatMode === "executive"
              ? isEs
                ? "Ejec."
                : "Exec"
              : isEs
              ? "TI"
              : "IT"}
          </span>
        </Button>

        {/* Search input */}
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isEs ? "Buscar conversación..." : "Search conversations..."}
            className="h-8 pl-8 pr-7 text-xs bg-background border-border/90 rounded-sm focus-visible:ring-1"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label={isEs ? "Limpiar búsqueda" : "Clear search"}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Mode Filter Pills (shown only when user role can access multiple chat modes) */}
        {canFilterModes && (
          <div className="grid grid-cols-3 gap-1 rounded-sm bg-secondary/90 p-0.5 border border-border/70">
            {(
              [
                {
                  key: "all" as const,
                  label: isEs ? "Todas" : "All",
                  count: counts.all,
                },
                {
                  key: "technical" as const,
                  label: isEs ? "TI" : "IT",
                  count: counts.technical,
                },
                {
                  key: "executive" as const,
                  label: isEs ? "Ejec." : "Exec",
                  count: counts.executive,
                },
              ] as const
            ).map((tab) => {
              const active = modeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setModeFilter(tab.key)}
                  className={`rounded-sm px-1.5 py-1 text-[10px] font-mono transition-[background-color,color] duration-150 flex items-center justify-center gap-1 ${
                    active
                      ? "bg-card text-foreground font-semibold shadow-sm border border-border/70"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="opacity-70 tabular-nums">{tab.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Conversations List */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2.5 py-2.5 space-y-3.5">
        {loading && conversations.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[hsl(var(--clay))]" />
            <span>{isEs ? "Cargando historial..." : "Loading history..."}</span>
          </div>
        ) : groupedConversations.length === 0 ? (
          <div className="rounded-sm border border-dashed border-border bg-card/60 p-4 text-center space-y-2 mt-2">
            <MessageSquare className="h-5 w-5 mx-auto text-muted-foreground/70" />
            {conversations.length === 0 ? (
              <>
                <p className="text-xs font-medium text-foreground">
                  {isEs ? "Sin conversaciones guardadas" : "No saved conversations yet"}
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {isEs
                    ? "Cada consulta crea una conversación guardada que podrás consultar o continuar después."
                    : "Each chat is saved automatically so you can review or continue it later."}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-medium text-foreground">
                  {isEs ? "Sin resultados" : "No matching conversations"}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setModeFilter("all");
                  }}
                  className="text-[11px] font-medium text-[hsl(var(--clay))] hover:underline"
                >
                  {isEs ? "Limpiar filtros" : "Clear filters"}
                </button>
              </>
            )}
          </div>
        ) : (
          groupedConversations.map((group) => (
            <div key={group.key} className="space-y-1">
              <div className="px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground/90">
                {group.label}
              </div>

              <div className="space-y-1">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const isEditing = editingId === conv.id;
                  const isConfirmingDelete = confirmDeleteId === conv.id;
                  const isExec = conv.chat_mode === "executive";

                  return (
                    <div
                      key={conv.id}
                      role="button"
                      tabIndex={disabled || isEditing ? -1 : 0}
                      aria-current={isActive ? "true" : undefined}
                      onClick={() => {
                        if (disabled || isEditing || isConfirmingDelete) return;
                        onSelect(conv.id);
                        onCloseMobile?.();
                      }}
                      onKeyDown={(e) => {
                        if (disabled || isEditing || isConfirmingDelete) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelect(conv.id);
                          onCloseMobile?.();
                        }
                      }}
                      className={`group relative rounded-sm border px-2.5 py-2 text-left transition-[background-color,border-color,transform] duration-150 ${
                        disabled ? "opacity-65 cursor-not-allowed" : "cursor-pointer"
                      } ${
                        isActive
                          ? "bg-card border-border border-l-2 border-l-[hsl(var(--clay))] shadow-sm"
                          : "border-transparent hover:bg-card/80 hover:border-border/70 active:scale-[0.99]"
                      }`}
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => void commitRename(conv.id, e)}
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-1.5"
                        >
                          <Input
                            ref={renameInputRef}
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                cancelRename();
                              }
                            }}
                            maxLength={160}
                            disabled={savingRename}
                            className="h-7 text-xs px-2 bg-background rounded-sm"
                          />
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-[10px]"
                              onClick={cancelRename}
                              disabled={savingRename}
                            >
                              {isEs ? "Cancelar" : "Cancel"}
                            </Button>
                            <Button
                              type="submit"
                              size="sm"
                              className="h-6 px-2 text-[10px] gap-1"
                              disabled={savingRename || !editingTitle.trim()}
                            >
                              {savingRename ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <Check className="h-2.5 w-2.5" />
                              )}
                              {isEs ? "Guardar" : "Save"}
                            </Button>
                          </div>
                        </form>
                      ) : isConfirmingDelete ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="space-y-2 py-0.5"
                        >
                          <p className="text-[11px] font-medium text-foreground leading-snug">
                            {isEs
                              ? "¿Eliminar esta conversación guardada?"
                              : "Delete this saved conversation?"}
                          </p>
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-[10px]"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(null);
                              }}
                              disabled={deletingId === conv.id}
                            >
                              {isEs ? "Cancelar" : "Cancel"}
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-6 px-2 text-[10px] gap-1"
                              onClick={(e) => void handleConfirmDelete(conv.id, e)}
                              disabled={deletingId === conv.id}
                            >
                              {deletingId === conv.id ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-2.5 w-2.5" />
                              )}
                              {isEs ? "Eliminar" : "Delete"}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-start gap-2">
                            <span
                              className={`mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-sm shrink-0 ${
                                isExec
                                  ? "bg-foreground/10 text-foreground"
                                  : "bg-[hsl(var(--clay))]/15 text-[hsl(var(--clay))]"
                              }`}
                            >
                              {isExec ? (
                                <Briefcase className="h-3 w-3" />
                              ) : (
                                <Terminal className="h-3 w-3" />
                              )}
                            </span>

                            <div className="min-w-0 flex-1 pr-10">
                              <p
                                className={`text-xs leading-snug truncate ${
                                  isActive
                                    ? "font-semibold text-foreground"
                                    : "font-medium text-foreground/90"
                                }`}
                                title={conv.title}
                              >
                                {conv.title}
                              </p>
                              {conv.preview && (
                                <p className="text-[11px] text-muted-foreground truncate mt-0.5 leading-snug">
                                  {conv.preview}
                                </p>
                              )}
                            </div>

                            {/* Subtle row actions (rename / delete) */}
                            <div
                              className={`absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-sm bg-card/95 border border-border/60 p-0.5 transition-opacity duration-150 ${
                                isActive
                                  ? "opacity-100"
                                  : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                              }`}
                            >
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={(e) => beginRename(conv, e)}
                                title={isEs ? "Renombrar" : "Rename"}
                                aria-label={isEs ? "Renombrar conversación" : "Rename conversation"}
                                className="p-1 rounded-sm text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={disabled}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditingId(null);
                                  setConfirmDeleteId(conv.id);
                                }}
                                title={isEs ? "Eliminar" : "Delete"}
                                aria-label={isEs ? "Eliminar conversación" : "Delete conversation"}
                                className="p-1 rounded-sm text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-1.5 pl-7 flex items-center justify-between gap-2 font-mono text-[10px] text-muted-foreground tabular-nums">
                            <span className="truncate">
                              {isExec
                                ? isEs
                                  ? "Ejecutivo"
                                  : "Exec"
                                : isEs
                                ? "Técnico TI"
                                : "Tech IT"}{" "}
                              · {conv.message_count} {isEs ? "msgs" : "msgs"}
                            </span>
                            <span className="shrink-0">
                              {formatConversationTimestamp(conv, isEs)}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
