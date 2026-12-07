// CEJJAS Monitor — Persistencia de Conversaciones del Chat IA
// Autor: Cesar Valenzuela
package main

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

const (
	aiChatConversationsCollection   = "ai_chat_conversations"
	maxStoredTurnsPerConversation   = 100
	maxAutoConversationTitleRunes   = 68
	maxCustomConversationTitleRunes = 160
	maxConversationPreviewRunes     = 160
	defaultConversationsListLimit   = 60
	maxConversationsListLimit       = 100
)

type AIChatStoredTurn struct {
	ID        string          `json:"id"`
	Role      string          `json:"role"` // "user" | "assistant"
	Content   string          `json:"content"`
	Timestamp string          `json:"timestamp"`
	ChatMode  string          `json:"chat_mode"`
	Response  *AIChatResponse `json:"response,omitempty"`
	Error     string          `json:"error,omitempty"`
}

type AIChatConversationSummary struct {
	ID            string `json:"id"`
	Title         string `json:"title"`
	ChatMode      string `json:"chat_mode"`
	Language      string `json:"language"`
	Preview       string `json:"preview"`
	MessageCount  int    `json:"message_count"`
	LastMessageAt string `json:"last_message_at"`
	Created       string `json:"created"`
	Updated       string `json:"updated"`
}

type AIChatConversationDetail struct {
	AIChatConversationSummary
	Messages []AIChatStoredTurn `json:"messages"`
}

type createConversationRequest struct {
	Title    string `json:"title"`
	ChatMode string `json:"chat_mode"`
	Language string `json:"language"`
}

type updateConversationRequest struct {
	Title string `json:"title"`
}

func resolveChatOwner(re *core.RequestEvent) (string, string) {
	if re == nil || re.Auth == nil || strings.TrimSpace(re.Auth.Id) == "" {
		return "", ""
	}
	colName := "users"
	if re.Auth.Collection() != nil && strings.TrimSpace(re.Auth.Collection().Name) != "" {
		colName = re.Auth.Collection().Name
	}
	return colName + ":" + re.Auth.Id, strings.TrimSpace(re.Auth.Email())
}

func collapseWhitespace(s string) string {
	return strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
}

func truncateRunes(s string, maxRunes int) string {
	if maxRunes <= 0 || utf8.RuneCountInString(s) <= maxRunes {
		return s
	}
	runes := []rune(s)
	cut := maxRunes
	if cut > 1 {
		cut-- // reserve room for ellipsis
	}
	candidate := strings.TrimSpace(string(runes[:cut]))
	// Try to trim cleanly at a word boundary when near the end
	if lastSpace := strings.LastIndex(candidate, " "); lastSpace > len(candidate)/2 {
		candidate = strings.TrimSpace(candidate[:lastSpace])
	}
	candidate = strings.TrimRight(candidate, ".,;:-")
	return candidate + "…"
}

func defaultConversationTitle(chatMode, lang string) string {
	if chatMode == chatModeExecutive {
		if lang == "en" {
			return "Executive consultation"
		}
		return "Consulta ejecutiva"
	}
	if lang == "en" {
		return "Technical IT session"
	}
	return "Sesión técnica TI"
}

func isPlaceholderConversationTitle(title string) bool {
	lower := strings.ToLower(strings.TrimSpace(title))
	switch lower {
	case "", "nueva conversación", "new conversation",
		"consulta ejecutiva", "executive consultation",
		"sesión técnica ti", "technical it session":
		return true
	default:
		return false
	}
}

func sanitizeConversationTitle(raw string, maxRunes int) string {
	cleaned := collapseWhitespace(sanitizeText(raw))
	cleaned = strings.Trim(cleaned, "\"'“”`")
	cleaned = strings.TrimSpace(cleaned)
	if cleaned == "" {
		return ""
	}
	return truncateRunes(cleaned, maxRunes)
}

func deriveConversationTitle(firstMessage, chatMode, lang string) string {
	title := sanitizeConversationTitle(firstMessage, maxAutoConversationTitleRunes)
	if title == "" {
		return defaultConversationTitle(chatMode, lang)
	}
	return title
}

func deriveConversationPreview(text string) string {
	cleaned := collapseWhitespace(sanitizeText(text))
	if cleaned == "" {
		return ""
	}
	return truncateRunes(cleaned, maxConversationPreviewRunes)
}

func generateChatTurnID(prefix string) string {
	var b [4]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("%s-%d", prefix, time.Now().UnixNano())
	}
	return fmt.Sprintf("%s-%d-%s", prefix, time.Now().UnixMilli(), hex.EncodeToString(b[:]))
}

func stripResponseForStorage(res AIChatResponse) *AIChatResponse {
	stored := res
	stored.Conversation = nil
	stored.ConversationID = ""
	stored.UserTurnID = ""
	stored.AssistantTurnID = ""
	if stored.Highlights == nil {
		stored.Highlights = []string{}
	}
	if stored.SuggestedActions == nil {
		stored.SuggestedActions = []string{}
	}
	if stored.SuggestedCommands == nil {
		stored.SuggestedCommands = []string{}
	}
	if stored.FollowUpQuestions == nil {
		stored.FollowUpQuestions = []string{}
	}
	return &stored
}

func extractHistoryFromStoredTurns(turns []AIChatStoredTurn) []AIChatMessage {
	if len(turns) == 0 {
		return nil
	}
	raw := make([]AIChatMessage, 0, len(turns))
	for _, t := range turns {
		if strings.TrimSpace(t.Error) != "" {
			continue
		}
		if t.Role != "user" && t.Role != "assistant" {
			continue
		}
		if strings.TrimSpace(t.Content) == "" {
			continue
		}
		raw = append(raw, AIChatMessage{
			Role:    t.Role,
			Content: t.Content,
		})
	}
	return sanitizeChatHistory(raw)
}

func unmarshalConversationTurns(rec *core.Record) []AIChatStoredTurn {
	var turns []AIChatStoredTurn
	if rec != nil {
		_ = rec.UnmarshalJSONField("messages", &turns)
	}
	if turns == nil {
		turns = []AIChatStoredTurn{}
	}
	return turns
}

func recordToConversationSummary(rec *core.Record) AIChatConversationSummary {
	lastAt := strings.TrimSpace(rec.GetString("last_message_at"))
	if lastAt == "" {
		lastAt = rec.GetString("updated")
	}
	if lastAt == "" {
		lastAt = rec.GetString("created")
	}
	return AIChatConversationSummary{
		ID:            rec.Id,
		Title:         rec.GetString("title"),
		ChatMode:      normalizeChatMode(rec.GetString("chat_mode")),
		Language:      rec.GetString("language"),
		Preview:       rec.GetString("preview"),
		MessageCount:  rec.GetInt("message_count"),
		LastMessageAt: lastAt,
		Created:       rec.GetString("created"),
		Updated:       rec.GetString("updated"),
	}
}

func recordToConversationDetail(rec *core.Record) AIChatConversationDetail {
	turns := unmarshalConversationTurns(rec)
	summary := recordToConversationSummary(rec)
	if summary.MessageCount == 0 && len(turns) > 0 {
		summary.MessageCount = len(turns)
	}
	return AIChatConversationDetail{
		AIChatConversationSummary: summary,
		Messages:                  turns,
	}
}

func getOwnedChatConversationRecord(app core.App, ownerID, convID string) (*core.Record, error) {
	if app == nil || strings.TrimSpace(ownerID) == "" || strings.TrimSpace(convID) == "" {
		return nil, sql.ErrNoRows
	}
	rec, err := app.FindRecordById(aiChatConversationsCollection, strings.TrimSpace(convID))
	if err != nil || rec == nil {
		return nil, sql.ErrNoRows
	}
	if rec.GetString("owner_id") != ownerID {
		return nil, sql.ErrNoRows
	}
	return rec, nil
}

func listChatConversations(
	app core.App,
	ownerID, modeFilter, query string,
	limit int,
) ([]AIChatConversationSummary, error) {
	if app == nil || strings.TrimSpace(ownerID) == "" {
		return []AIChatConversationSummary{}, nil
	}
	if limit <= 0 {
		limit = defaultConversationsListLimit
	}
	if limit > maxConversationsListLimit {
		limit = maxConversationsListLimit
	}

	clauses := []string{"owner_id = {:owner}"}
	params := dbx.Params{"owner": ownerID}

	trimmedMode := strings.ToLower(strings.TrimSpace(modeFilter))
	if trimmedMode == chatModeExecutive || trimmedMode == chatModeTechnical {
		clauses = append(clauses, "chat_mode = {:mode}")
		params["mode"] = trimmedMode
	}

	if trimmedQ := strings.TrimSpace(query); trimmedQ != "" {
		clauses = append(clauses, "(title ~ {:q} || preview ~ {:q})")
		params["q"] = trimmedQ
	}

	filter := strings.Join(clauses, " && ")
	records, err := app.FindRecordsByFilter(
		aiChatConversationsCollection,
		filter,
		"-last_message_at,-updated",
		limit,
		0,
		params,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return []AIChatConversationSummary{}, nil
		}
		return nil, err
	}

	items := make([]AIChatConversationSummary, 0, len(records))
	for _, rec := range records {
		items = append(items, recordToConversationSummary(rec))
	}
	return items, nil
}

func createChatConversation(
	app core.App,
	ownerID, ownerEmail, rawTitle, chatMode, lang string,
) (*core.Record, error) {
	if app == nil {
		return nil, fmt.Errorf("app not initialized")
	}
	col, err := app.FindCachedCollectionByNameOrId(aiChatConversationsCollection)
	if err != nil {
		return nil, err
	}

	mode := normalizeChatMode(chatMode)
	if lang != "en" {
		lang = "es"
	}
	title := sanitizeConversationTitle(rawTitle, maxCustomConversationTitleRunes)
	if title == "" {
		title = defaultConversationTitle(mode, lang)
	}
	now := time.Now().UTC().Format(time.RFC3339)

	rec := core.NewRecord(col)
	rec.Set("owner_id", ownerID)
	rec.Set("owner_email", ownerEmail)
	rec.Set("title", title)
	rec.Set("chat_mode", mode)
	rec.Set("language", lang)
	rec.Set("preview", "")
	rec.Set("message_count", 0)
	rec.Set("messages", []AIChatStoredTurn{})
	rec.Set("last_message_at", now)

	if err := app.Save(rec); err != nil {
		return nil, err
	}
	return rec, nil
}

func appendTurnsToConversation(
	app core.App,
	ownerID, ownerEmail, convID, customTitle, chatMode, lang, userMsg string,
	res AIChatResponse,
) (AIChatConversationSummary, string, string, error) {
	if app == nil || strings.TrimSpace(ownerID) == "" {
		return AIChatConversationSummary{}, "", "", nil
	}

	mode := normalizeChatMode(chatMode)
	if lang != "en" {
		lang = "es"
	}

	var rec *core.Record
	var turns []AIChatStoredTurn
	var err error

	if strings.TrimSpace(convID) != "" {
		rec, err = getOwnedChatConversationRecord(app, ownerID, convID)
		if err != nil {
			return AIChatConversationSummary{}, "", "", err
		}
		turns = unmarshalConversationTurns(rec)
		if len(turns) == 0 && isPlaceholderConversationTitle(rec.GetString("title")) {
			title := sanitizeConversationTitle(customTitle, maxCustomConversationTitleRunes)
			if title == "" {
				title = deriveConversationTitle(userMsg, mode, lang)
			}
			rec.Set("title", title)
		}
	} else {
		col, colErr := app.FindCachedCollectionByNameOrId(aiChatConversationsCollection)
		if colErr != nil {
			return AIChatConversationSummary{}, "", "", colErr
		}
		title := sanitizeConversationTitle(customTitle, maxCustomConversationTitleRunes)
		if title == "" {
			title = deriveConversationTitle(userMsg, mode, lang)
		}
		rec = core.NewRecord(col)
		rec.Set("owner_id", ownerID)
		rec.Set("owner_email", ownerEmail)
		rec.Set("title", title)
		turns = []AIChatStoredTurn{}
	}

	userNow := time.Now().UTC().Format(time.RFC3339)
	assistantNow := strings.TrimSpace(res.GeneratedAt)
	if assistantNow == "" {
		assistantNow = time.Now().UTC().Format(time.RFC3339)
	}

	userTurn := AIChatStoredTurn{
		ID:        generateChatTurnID("u"),
		Role:      "user",
		Content:   userMsg,
		Timestamp: userNow,
		ChatMode:  mode,
	}
	assistantTurn := AIChatStoredTurn{
		ID:        generateChatTurnID("a"),
		Role:      "assistant",
		Content:   res.Reply,
		Timestamp: assistantNow,
		ChatMode:  mode,
		Response:  stripResponseForStorage(res),
	}

	turns = append(turns, userTurn, assistantTurn)
	if len(turns) > maxStoredTurnsPerConversation {
		turns = turns[len(turns)-maxStoredTurnsPerConversation:]
	}

	preview := deriveConversationPreview(res.Reply)
	if preview == "" {
		preview = deriveConversationPreview(userMsg)
	}

	rec.Set("chat_mode", mode)
	rec.Set("language", lang)
	rec.Set("preview", preview)
	rec.Set("message_count", len(turns))
	rec.Set("messages", turns)
	rec.Set("last_message_at", assistantNow)

	if err := app.Save(rec); err != nil {
		return AIChatConversationSummary{}, "", "", err
	}

	return recordToConversationSummary(rec), userTurn.ID, assistantTurn.ID, nil
}

func renameChatConversation(
	app core.App,
	ownerID, convID, rawTitle string,
) (AIChatConversationSummary, error) {
	rec, err := getOwnedChatConversationRecord(app, ownerID, convID)
	if err != nil {
		return AIChatConversationSummary{}, err
	}
	title := sanitizeConversationTitle(rawTitle, maxCustomConversationTitleRunes)
	if title == "" {
		return AIChatConversationSummary{}, fmt.Errorf("empty title")
	}
	rec.Set("title", title)
	if err := app.Save(rec); err != nil {
		return AIChatConversationSummary{}, err
	}
	return recordToConversationSummary(rec), nil
}

func deleteChatConversation(app core.App, ownerID, convID string) error {
	rec, err := getOwnedChatConversationRecord(app, ownerID, convID)
	if err != nil {
		return err
	}
	return app.Delete(rec)
}

func registerCejjasAIChatConversationRoutes(e *core.ServeEvent) {
	e.Router.GET("/api/cejjas/ai-chat/conversations", func(re *core.RequestEvent) error {
		ownerID, ownerEmail, role, ok := requireActiveUserAuth(e.App, re)
		if !ok {
			return nil
		}

		mode := strings.ToLower(strings.TrimSpace(re.Request.URL.Query().Get("mode")))
		if mode != "" {
			normMode := normalizeChatMode(mode)
			if !isChatModeAllowedForRole(role, normMode) {
				recordSecurityAuditEvent(
					e.App,
					"chat_mode_denied",
					"medium",
					ownerID,
					ownerEmail,
					role,
					normMode,
					"/api/cejjas/ai-chat/conversations",
					re.RealIP(),
					fmt.Sprintf("role %q attempted to list conversations for disallowed mode %q", role, normMode),
				)
				return re.JSON(http.StatusForbidden, map[string]any{
					"error": "No tienes permisos para consultar conversaciones de ese modo.",
				})
			}
			mode = normMode
		} else if role == roleExecutive {
			// Executive-only users can exclusively list executive conversations
			// (even if their role was previously downgraded from technical).
			mode = chatModeExecutive
		}

		q := re.Request.URL.Query().Get("q")
		limit := defaultConversationsListLimit
		if rawLimit := strings.TrimSpace(re.Request.URL.Query().Get("limit")); rawLimit != "" {
			if parsed, err := strconv.Atoi(rawLimit); err == nil && parsed > 0 {
				limit = parsed
			}
		}

		items, err := listChatConversations(e.App, ownerID, mode, q, limit)
		if err != nil {
			return re.JSON(http.StatusInternalServerError, map[string]any{
				"error": "failed to load conversations",
			})
		}
		return re.JSON(http.StatusOK, map[string]any{
			"items": items,
			"total": len(items),
		})
	}).Bind(apis.RequireAuth())

	e.Router.POST("/api/cejjas/ai-chat/conversations", func(re *core.RequestEvent) error {
		ownerID, ownerEmail, role, ok := requireActiveUserAuth(e.App, re)
		if !ok {
			return nil
		}

		body, err := io.ReadAll(io.LimitReader(re.Request.Body, 16*1024))
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{
				"error": "failed to read conversation payload",
			})
		}
		var req createConversationRequest
		if len(bytesTrimSpace(body)) > 0 {
			if err := json.Unmarshal(body, &req); err != nil {
				return re.JSON(http.StatusBadRequest, map[string]any{
					"error": "invalid JSON payload",
				})
			}
		}

		if strings.TrimSpace(req.ChatMode) == "" {
			req.ChatMode = defaultChatModeForRole(role)
		} else {
			req.ChatMode = normalizeChatMode(req.ChatMode)
		}

		if !isChatModeAllowedForRole(role, req.ChatMode) {
			recordSecurityAuditEvent(
				e.App,
				"chat_mode_denied",
				"high",
				ownerID,
				ownerEmail,
				role,
				req.ChatMode,
				"/api/cejjas/ai-chat/conversations",
				re.RealIP(),
				fmt.Sprintf("role %q attempted to create conversation in disallowed mode %q", role, req.ChatMode),
			)
			return re.JSON(http.StatusForbidden, map[string]any{
				"error": "No tienes permisos para crear conversaciones en ese modo.",
			})
		}

		if count, countErr := countUserConversations(e.App, ownerID); countErr == nil && count >= maxConversationsPerUser {
			recordSecurityAuditEvent(
				e.App,
				"conversation_quota_exceeded",
				"low",
				ownerID,
				ownerEmail,
				role,
				req.ChatMode,
				"/api/cejjas/ai-chat/conversations",
				re.RealIP(),
				fmt.Sprintf("user reached max conversations quota (%d/%d)", count, maxConversationsPerUser),
			)
			return re.JSON(http.StatusTooManyRequests, map[string]any{
				"error": fmt.Sprintf("Alcanzaste el límite de %d conversaciones guardadas.", maxConversationsPerUser),
			})
		}

		rec, err := createChatConversation(e.App, ownerID, ownerEmail, req.Title, req.ChatMode, req.Language)
		if err != nil {
			return re.JSON(http.StatusInternalServerError, map[string]any{
				"error": "failed to create conversation",
			})
		}
		return re.JSON(http.StatusCreated, recordToConversationDetail(rec))
	}).Bind(apis.RequireAuth())

	e.Router.GET("/api/cejjas/ai-chat/conversations/{id}", func(re *core.RequestEvent) error {
		ownerID, ownerEmail, role, ok := requireActiveUserAuth(e.App, re)
		if !ok {
			return nil
		}
		convID := strings.TrimSpace(re.Request.PathValue("id"))
		rec, err := getOwnedChatConversationRecord(e.App, ownerID, convID)
		if err != nil {
			return re.JSON(http.StatusNotFound, map[string]any{
				"error": "conversation not found",
			})
		}
		convMode := normalizeChatMode(rec.GetString("chat_mode"))
		if !isChatModeAllowedForRole(role, convMode) {
			recordSecurityAuditEvent(
				e.App,
				"chat_mode_denied",
				"high",
				ownerID,
				ownerEmail,
				role,
				convMode,
				"/api/cejjas/ai-chat/conversations/"+convID,
				re.RealIP(),
				"attempted to read conversation outside current role scope",
			)
			return re.JSON(http.StatusForbidden, map[string]any{
				"error": "No tienes permisos para acceder a esta conversación.",
			})
		}
		return re.JSON(http.StatusOK, recordToConversationDetail(rec))
	}).Bind(apis.RequireAuth())

	e.Router.PATCH("/api/cejjas/ai-chat/conversations/{id}", func(re *core.RequestEvent) error {
		ownerID, ownerEmail, role, ok := requireActiveUserAuth(e.App, re)
		if !ok {
			return nil
		}
		convID := strings.TrimSpace(re.Request.PathValue("id"))
		rec, findErr := getOwnedChatConversationRecord(e.App, ownerID, convID)
		if findErr != nil {
			return re.JSON(http.StatusNotFound, map[string]any{
				"error": "conversation not found",
			})
		}
		convMode := normalizeChatMode(rec.GetString("chat_mode"))
		if !isChatModeAllowedForRole(role, convMode) {
			recordSecurityAuditEvent(
				e.App,
				"chat_mode_denied",
				"high",
				ownerID,
				ownerEmail,
				role,
				convMode,
				"/api/cejjas/ai-chat/conversations/"+convID,
				re.RealIP(),
				"attempted to rename conversation outside current role scope",
			)
			return re.JSON(http.StatusForbidden, map[string]any{
				"error": "No tienes permisos para modificar esta conversación.",
			})
		}

		body, err := io.ReadAll(io.LimitReader(re.Request.Body, 16*1024))
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{
				"error": "failed to read update payload",
			})
		}
		var req updateConversationRequest
		if err := json.Unmarshal(body, &req); err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{
				"error": "invalid JSON payload",
			})
		}

		updated, err := renameChatConversation(e.App, ownerID, convID, req.Title)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return re.JSON(http.StatusNotFound, map[string]any{
					"error": "conversation not found",
				})
			}
			return re.JSON(http.StatusBadRequest, map[string]any{
				"error": "invalid conversation title",
			})
		}
		return re.JSON(http.StatusOK, updated)
	}).Bind(apis.RequireAuth())

	e.Router.DELETE("/api/cejjas/ai-chat/conversations/{id}", func(re *core.RequestEvent) error {
		ownerID, ownerEmail, role, ok := requireActiveUserAuth(e.App, re)
		if !ok {
			return nil
		}
		convID := strings.TrimSpace(re.Request.PathValue("id"))
		rec, findErr := getOwnedChatConversationRecord(e.App, ownerID, convID)
		if findErr != nil {
			return re.JSON(http.StatusNotFound, map[string]any{
				"error": "conversation not found",
			})
		}
		convMode := normalizeChatMode(rec.GetString("chat_mode"))
		if !isChatModeAllowedForRole(role, convMode) {
			recordSecurityAuditEvent(
				e.App,
				"chat_mode_denied",
				"high",
				ownerID,
				ownerEmail,
				role,
				convMode,
				"/api/cejjas/ai-chat/conversations/"+convID,
				re.RealIP(),
				"attempted to delete conversation outside current role scope",
			)
			return re.JSON(http.StatusForbidden, map[string]any{
				"error": "No tienes permisos para eliminar esta conversación.",
			})
		}
		if err := deleteChatConversation(e.App, ownerID, convID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return re.JSON(http.StatusNotFound, map[string]any{
					"error": "conversation not found",
				})
			}
			return re.JSON(http.StatusInternalServerError, map[string]any{
				"error": "failed to delete conversation",
			})
		}
		return re.JSON(http.StatusOK, map[string]any{
			"deleted": true,
			"id":      convID,
		})
	}).Bind(apis.RequireAuth())
}

func bytesTrimSpace(b []byte) []byte {
	return []byte(strings.TrimSpace(string(b)))
}
