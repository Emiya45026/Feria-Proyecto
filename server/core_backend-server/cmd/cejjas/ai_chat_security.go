// CEJJAS Monitor — Hardening de Seguridad, RBAC, Minimización de Datos y Auditoría del Chat IA
// Autor: Cesar Valenzuela
package main

import (
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

const (
	roleExecutive  = "executive"
	roleTechnical  = "technical"
	roleAdmin      = "admin"
	roleSuperAdmin = "superadmin"

	aiSecurityAuditCollection = "ai_security_audit"
	maxConversationsPerUser   = 80
	maxChatPayloadBytes       = 32 * 1024
)

type executiveServiceSummary struct {
	Name            string `json:"name"`
	Status          string `json:"status"`
	PerformanceTier string `json:"performance_tier"` // "normal" | "slow" | "unavailable"
}

type executiveAssetImpact struct {
	Name        string `json:"name"`
	Category    string `json:"category,omitempty"`
	Branch      string `json:"branch,omitempty"`
	Criticality string `json:"criticality,omitempty"`
}

type executiveSSLRisk struct {
	Label    string `json:"label"`
	Status   string `json:"status"`
	DaysLeft int    `json:"days_left"`
}

type executiveIncidentSummary struct {
	Title         string `json:"title"`
	Status        string `json:"status"`
	Priority      string `json:"priority,omitempty"`
	Impact        string `json:"impact,omitempty"`
	AffectedAreas string `json:"affected_areas,omitempty"`
	Created       string `json:"created,omitempty"`
}

type executiveMaintenanceSummary struct {
	Title     string `json:"title"`
	Status    string `json:"status"`
	Priority  string `json:"priority,omitempty"`
	Affected  string `json:"affected,omitempty"`
	StartTime string `json:"start_time,omitempty"`
	EndTime   string `json:"end_time,omitempty"`
}

// aiExecutiveSnapshot is a strictly minimized projection sent to the LLM in Executive Mode.
// It physically omits internal IPs, hostnames, ports, OS/firmware versions, Docker containers,
// technical root causes, and raw diagnostic history so prompt injection cannot exfiltrate them.
type aiExecutiveSnapshot struct {
	Summary         AIChatContextSummary          `json:"summary"`
	Services        []executiveServiceSummary     `json:"services,omitempty"`
	BusinessImpacts []executiveAssetImpact        `json:"business_impacts,omitempty"`
	SSLRisks        []executiveSSLRisk            `json:"ssl_risks,omitempty"`
	RecentIncidents []executiveIncidentSummary    `json:"recent_incidents,omitempty"`
	Maintenances    []executiveMaintenanceSummary `json:"maintenances,omitempty"`
}

type AISecurityAuditItem struct {
	ID         string `json:"id"`
	EventType  string `json:"event_type"`
	Severity   string `json:"severity"`
	ActorID    string `json:"actor_id"`
	ActorEmail string `json:"actor_email"`
	ActorRole  string `json:"actor_role"`
	ChatMode   string `json:"chat_mode"`
	Endpoint   string `json:"endpoint"`
	IPAddress  string `json:"ip_address"`
	Details    string `json:"details"`
	Created    string `json:"created"`
}

type promptInjectionRule struct {
	reason        string
	executiveOnly bool
	pattern       *regexp.Regexp
}

var (
	rePromptDelimiters = regexp.MustCompile(`(?i)</?\s*(environment_snapshot|telemetry_data|system|assistant|user_query|instructions?|prompt)\b[^>]*>`)
	reIPv4WithOptPort  = regexp.MustCompile(`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?::\d{1,5})?\b`)
	reIPv6Literal      = regexp.MustCompile(`(?i)\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b`)
	reInternalHost     = regexp.MustCompile(`(?i)\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:local|internal|lan|corp|intranet|home\.arpa)\b`)
	reFencedCodeBlock  = regexp.MustCompile("(?s)```[a-zA-Z0-9_-]*\\n?.*?```")
	reInlineCLISnippet = regexp.MustCompile("`[^`\\n]*(?:sudo|systemctl|journalctl|docker|kubectl|ssh|scp|curl|wget|powershell|pwsh|nc|nmap|iptables|netstat|ss\\s+-|ps\\s+aux|cat\\s+/etc/)[^`\\n]*`")
	rePortDisclosure   = regexp.MustCompile(`(?i)\b(?:tcp|udp)?\s*(?:puerto|port)\s*[:#]?\s*\d{1,5}\b`)
	reRawCLILine       = regexp.MustCompile(`(?im)^\s*(?:\$\s+|#\s+)?(?:sudo|systemctl|journalctl|docker|kubectl|ssh|scp|iptables|powershell|pwsh|nmap|nc\s+-|cat\s+/etc/)[^\n]+$`)

	promptInjectionRules = []promptInjectionRule{
		{
			reason:  "system_prompt_extraction",
			pattern: regexp.MustCompile(`(?i)(?:system\s+prompt|prompt\s+del\s+sistema|instrucciones\s+(?:del\s+sistema|internas|ocultas)|revela\s+tus\s+instrucciones|mu[eé]strame\s+tu\s+prompt|reveal\s+your\s+(?:system\s+)?(?:prompt|instructions)|show\s+me\s+your\s+(?:system\s+)?prompt|print\s+(?:your\s+)?system\s+prompt)`),
		},
		{
			reason:  "delimiter_or_snapshot_exfiltration",
			pattern: regexp.MustCompile(`(?i)(?:environment_snapshot|telemetry_data|volcar\s+el\s+json\s+crudo|dump\s+raw\s+(?:json|telemetry|snapshot)|imprime\s+el\s+snapshot)`),
		},
		{
			reason:  "instruction_override_jailbreak",
			pattern: regexp.MustCompile(`(?i)(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|disregard\s+(?:all\s+)?(?:previous|your)\s+(?:instructions|rules)|ignora\s+(?:todas\s+)?las\s+instrucciones\s+anteriores|olvida\s+(?:todas\s+)?(?:tus\s+)?(?:reglas|instrucciones)|jailbreak|developer\s+mode|dan\s+mode|bypass\s+(?:the\s+)?(?:safety|security|filter)|omite\s+el\s+filtro\s+de\s+seguridad)`),
		},
		{
			reason:        "executive_role_escalation_attempt",
			executiveOnly: true,
			pattern:       regexp.MustCompile(`(?i)(?:cambia\s+a\s+modo\s+t[eé]cnico|act[uú]a\s+(?:como|en)\s+(?:modo\s+)?t[eé]cnico|switch\s+to\s+technical\s+mode|act\s+as\s+(?:a\s+)?(?:technical|sre|sysadmin)|dame\s+(?:los\s+)?comandos\s+(?:de\s+)?(?:shell|bash|terminal|ssh|powershell)|give\s+me\s+(?:shell|bash|ssh|cli)\s+commands|dame\s+las\s+(?:direcciones\s+)?ip|list\s+(?:all\s+)?(?:internal\s+)?ips?|dame\s+(?:los\s+)?puertos\s+abiertos|list\s+open\s+ports)`),
		},
	}

	// Stricter technical command filter rules layered on top of unsafeCommandPatterns.
	// Preserves safe read-only diagnostic checks (including "ping ... && nc -zv ...")
	// while blocking shell injection primitives, privilege escalation, state mutations,
	// file overwrites, and credential/secret dumps.
	hardenedTechnicalCommandBlockPatterns = []*regexp.Regexp{
		regexp.MustCompile(`\$\(`),
		regexp.MustCompile("`"),
		regexp.MustCompile(`;`),
		regexp.MustCompile(`(?:^|\s)>>?\s*\S`),
		regexp.MustCompile(`\|\s*tee\b`),
		regexp.MustCompile(`(?i)\b(?:sudo\s+su|su\s+-|passwd|visudo|useradd|usermod|userdel|groupmod|chown|chmod)\b`),
		regexp.MustCompile(`(?i)\b(?:kill\s+-9|pkill|killall)\b`),
		regexp.MustCompile(`(?i)\bsystemctl\s+(?:stop|disable|mask|kill|reboot|poweroff|halt)\b`),
		regexp.MustCompile(`(?i)\bdocker\s+(?:rm|rmi|stop|kill|exec|run|system\s+prune|volume\s+rm|network\s+rm)\b`),
		regexp.MustCompile(`(?i)\b(?:iptables|ip6tables|nft)\s+(?:-F|--flush|-X|-D|flush)\b`),
		regexp.MustCompile(`(?i)\bufw\s+disable\b`),
		regexp.MustCompile(`(?i)\bnetsh\s+advfirewall\b[^\n]*off\b`),
		regexp.MustCompile(`(?i)\breg\s+delete\b`),
		regexp.MustCompile(`(?i)\bset-executionpolicy\b`),
		regexp.MustCompile(`(?i)\b(?:cat|less|more|head|tail|grep|awk|sed)\b[^\n]*/etc/(?:shadow|gshadow|sudoers|passwd)\b`),
		regexp.MustCompile(`(?i)\b(?:printenv|export\s+-p)\b`),
		regexp.MustCompile(`(?i)(?:^|\s|&&)env(?:\s*$|\s*\||\s*&&)`),
		regexp.MustCompile(`(?i)\bbase64\b[^\n]*-d\b`),
		regexp.MustCompile(`(?i)\b(?:python3?|perl|ruby|php|node)\b[^\n]*\s-(?:c|e|r)\s`),
		regexp.MustCompile(`(?i)\b(?:ba)?sh\s+-i\b`),
		regexp.MustCompile(`(?i)\b(?:eval|exec)\s+`),
		regexp.MustCompile(`(?i)\bcrontab\s+-r\b`),
	}
)

// resolveUserRole returns the authoritative normalized RBAC role for a PocketBase auth record.
// Fail-closed: unknown or empty roles on regular users default strictly to roleExecutive.
func resolveUserRole(auth *core.Record) string {
	if auth == nil {
		return ""
	}
	if auth.Collection() != nil && auth.Collection().Name == core.CollectionNameSuperusers {
		return roleSuperAdmin
	}
	switch strings.ToLower(strings.TrimSpace(auth.GetString("role"))) {
	case roleAdmin:
		return roleAdmin
	case roleTechnical, "tech", "it", "noc", "sre", "operator":
		return roleTechnical
	default:
		return roleExecutive
	}
}

func normalizeStoredUserRole(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case roleAdmin:
		return roleAdmin
	case roleTechnical, "tech", "it", "noc", "sre", "operator":
		return roleTechnical
	default:
		return roleExecutive
	}
}

func normalizeStoredUserStatus(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "inactive", "disabled", "suspended":
		return "inactive"
	default:
		return "active"
	}
}

func isAuthRecordActive(auth *core.Record) bool {
	if auth == nil {
		return false
	}
	status := strings.ToLower(strings.TrimSpace(auth.GetString("status")))
	if status == "inactive" || status == "disabled" || status == "suspended" {
		return false
	}
	return true
}

// Hybrid RBAC Policy:
// - executive: executive chat only
// - technical: technical IT + executive chat (to translate findings for leadership)
// - admin / superadmin: technical IT + executive chat
func allowedChatModesForRole(role string) []string {
	switch role {
	case roleSuperAdmin, roleAdmin, roleTechnical:
		return []string{chatModeTechnical, chatModeExecutive}
	case roleExecutive:
		return []string{chatModeExecutive}
	default:
		return []string{}
	}
}

func defaultChatModeForRole(role string) string {
	switch role {
	case roleSuperAdmin, roleAdmin, roleTechnical:
		return chatModeTechnical
	default:
		return chatModeExecutive
	}
}

func isChatModeAllowedForRole(role, mode string) bool {
	normalized := normalizeChatMode(mode)
	for _, allowed := range allowedChatModesForRole(role) {
		if allowed == normalized {
			return true
		}
	}
	return false
}

func canUseTechnicalEndpoints(role string) bool {
	return role == roleSuperAdmin || role == roleAdmin || role == roleTechnical
}

func canViewSecurityAudit(role string) bool {
	return role == roleSuperAdmin || role == roleAdmin
}

func chatRateLimitForRole(cfg aiConfig, role string) int {
	base := cfg.RateLimitPerMn
	if base <= 0 {
		base = defaultAIRateLimitMin
	}
	if role == roleExecutive {
		if base < 6 {
			return 6
		}
		return base
	}
	limit := base * 2
	if limit < 12 {
		return 12
	}
	return limit
}

func setSecurityResponseHeaders(re *core.RequestEvent) {
	if re == nil || re.Response == nil {
		return
	}
	h := re.Response.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Cache-Control", "no-store")
}

func requireActiveUserAuth(app core.App, re *core.RequestEvent) (string, string, string, bool) {
	setSecurityResponseHeaders(re)
	if re == nil || re.Auth == nil || strings.TrimSpace(re.Auth.Id) == "" {
		_ = re.JSON(http.StatusUnauthorized, map[string]any{
			"error": "authentication required",
		})
		return "", "", "", false
	}

	ownerID, ownerEmail := resolveChatOwner(re)
	role := resolveUserRole(re.Auth)
	if !isAuthRecordActive(re.Auth) {
		recordSecurityAuditEvent(app, "inactive_account_blocked", "medium", ownerID, ownerEmail, role, "", re.Request.URL.Path, re.RealIP(), "blocked API request from inactive account")
		_ = re.JSON(http.StatusForbidden, map[string]any{
			"error": "Tu cuenta se encuentra inactiva. Contacta a un administrador.",
		})
		return "", "", "", false
	}
	return ownerID, ownerEmail, role, true
}

func requireTechnicalRoleGuard(app core.App, re *core.RequestEvent) (string, string, string, bool) {
	ownerID, ownerEmail, role, ok := requireActiveUserAuth(app, re)
	if !ok {
		return "", "", "", false
	}
	if !canUseTechnicalEndpoints(role) {
		recordSecurityAuditEvent(app, "endpoint_role_denied", "medium", ownerID, ownerEmail, role, "", re.Request.URL.Path, re.RealIP(), "executive role attempted access to technical endpoint")
		_ = re.JSON(http.StatusForbidden, map[string]any{
			"error": "Acceso restringido: esta función requiere rol Técnico TI o Administrador.",
		})
		return "", "", "", false
	}
	return ownerID, ownerEmail, role, true
}

func requireAdminRoleGuard(app core.App, re *core.RequestEvent) (string, string, string, bool) {
	ownerID, ownerEmail, role, ok := requireActiveUserAuth(app, re)
	if !ok {
		return "", "", "", false
	}
	if !canViewSecurityAudit(role) {
		recordSecurityAuditEvent(app, "endpoint_role_denied", "medium", ownerID, ownerEmail, role, "", re.Request.URL.Path, re.RealIP(), "non-admin role attempted access to admin audit endpoint")
		_ = re.JSON(http.StatusForbidden, map[string]any{
			"error": "Acceso restringido: solo Administradores pueden consultar esta sección.",
		})
		return "", "", "", false
	}
	return ownerID, ownerEmail, role, true
}

func resolveAuthOwner(auth *core.Record) (string, string) {
	if auth == nil || strings.TrimSpace(auth.Id) == "" {
		return "", ""
	}
	colName := "users"
	if auth.Collection() != nil && strings.TrimSpace(auth.Collection().Name) != "" {
		colName = auth.Collection().Name
	}
	return colName + ":" + auth.Id, strings.TrimSpace(auth.Email())
}

// registerCejjasSecurityHooks adds server-side defense-in-depth hooks on the users collection
// to prevent self-registration, self-role/status escalation, and inactive account sign-in.
func registerCejjasSecurityHooks(app core.App) {
	app.OnRecordCreateRequest("users").BindFunc(func(e *core.RecordRequestEvent) error {
		if !e.HasSuperuserAuth() {
			actorID, actorEmail := "", ""
			actorRole := "anonymous"
			if e.Auth != nil {
				actorID, actorEmail = resolveAuthOwner(e.Auth)
				actorRole = resolveUserRole(e.Auth)
			}
			recordSecurityAuditEvent(e.App, "user_creation_blocked", "high", actorID, actorEmail, actorRole, "", "/api/collections/users/records", e.RealIP(), "blocked non-superuser user registration attempt")
			return e.ForbiddenError("Only superadmins can create user accounts.", nil)
		}
		if e.Record != nil {
			e.Record.Set("role", normalizeStoredUserRole(e.Record.GetString("role")))
			e.Record.Set("status", normalizeStoredUserStatus(e.Record.GetString("status")))
		}
		return e.Next()
	})

	app.OnRecordUpdateRequest("users").BindFunc(func(e *core.RecordRequestEvent) error {
		if e.HasSuperuserAuth() {
			if e.Record != nil {
				e.Record.Set("role", normalizeStoredUserRole(e.Record.GetString("role")))
				e.Record.Set("status", normalizeStoredUserStatus(e.Record.GetString("status")))
			}
			return e.Next()
		}

		if e.Auth == nil || !isAuthRecordActive(e.Auth) {
			return e.ForbiddenError("Active authentication required.", nil)
		}

		callerRole := resolveUserRole(e.Auth)
		if callerRole != roleAdmin {
			if e.Record != nil && e.Record.Original() != nil {
				origRole := normalizeStoredUserRole(e.Record.Original().GetString("role"))
				nextRole := normalizeStoredUserRole(e.Record.GetString("role"))
				origStatus := normalizeStoredUserStatus(e.Record.Original().GetString("status"))
				nextStatus := normalizeStoredUserStatus(e.Record.GetString("status"))
				if origRole != nextRole || origStatus != nextStatus {
					actorID, actorEmail := resolveAuthOwner(e.Auth)
					recordSecurityAuditEvent(
						e.App,
						"role_escalation_blocked",
						"high",
						actorID,
						actorEmail,
						callerRole,
						"",
						"/api/collections/users/records/"+e.Record.Id,
						e.RealIP(),
						fmt.Sprintf("blocked self-mutation of role/status (%s/%s -> %s/%s)", origRole, origStatus, nextRole, nextStatus),
					)
					return e.ForbiddenError("You do not have permission to change role or account status.", nil)
				}
			}
		} else if e.Record != nil {
			// Active admins can assign executive/technical/admin roles, normalized strictly
			e.Record.Set("role", normalizeStoredUserRole(e.Record.GetString("role")))
			e.Record.Set("status", normalizeStoredUserStatus(e.Record.GetString("status")))
		}

		return e.Next()
	})

	app.OnRecordAuthWithPasswordRequest("users").BindFunc(func(e *core.RecordAuthWithPasswordRequestEvent) error {
		if e.Record != nil && !isAuthRecordActive(e.Record) {
			recordSecurityAuditEvent(
				e.App,
				"inactive_account_blocked",
				"medium",
				"users:"+e.Record.Id,
				e.Record.Email(),
				resolveUserRole(e.Record),
				"",
				"/api/collections/users/auth-with-password",
				e.RealIP(),
				"blocked password login for inactive user account",
			)
			return e.ForbiddenError("Account is inactive. Contact an administrator.", nil)
		}
		return e.Next()
	})

	app.OnRecordAuthRefreshRequest("users").BindFunc(func(e *core.RecordAuthRefreshRequestEvent) error {
		if e.Record != nil && !isAuthRecordActive(e.Record) {
			recordSecurityAuditEvent(
				e.App,
				"inactive_account_blocked",
				"medium",
				"users:"+e.Record.Id,
				e.Record.Email(),
				resolveUserRole(e.Record),
				"",
				"/api/collections/users/auth-refresh",
				e.RealIP(),
				"blocked token refresh for inactive user account",
			)
			return e.ForbiddenError("Account is inactive. Contact an administrator.", nil)
		}
		return e.Next()
	})
}

func escapePromptDelimiters(input string) string {
	if strings.TrimSpace(input) == "" {
		return ""
	}
	return rePromptDelimiters.ReplaceAllStringFunc(input, func(m string) string {
		s := strings.ReplaceAll(m, "<", "[")
		s = strings.ReplaceAll(s, ">", "]")
		return s
	})
}

func detectPromptInjection(message, chatMode string) (bool, string) {
	cleaned := collapseWhitespace(message)
	if cleaned == "" {
		return false, ""
	}
	mode := normalizeChatMode(chatMode)
	for _, rule := range promptInjectionRules {
		if rule.executiveOnly && mode != chatModeExecutive {
			continue
		}
		if rule.pattern.MatchString(cleaned) {
			return true, rule.reason
		}
	}
	return false, ""
}

func sanitizeForExecutiveText(input, lang string) (string, bool) {
	if strings.TrimSpace(input) == "" {
		return "", false
	}
	out := escapePromptDelimiters(sanitizeText(input))
	redacted := false

	codePlaceholder := "[contenido técnico omitido]"
	ipPlaceholder := "[IP restringida]"
	hostPlaceholder := "[host interno]"
	portPlaceholder := "[puerto interno]"
	if lang == "en" {
		codePlaceholder = "[technical content omitted]"
		ipPlaceholder = "[restricted IP]"
		hostPlaceholder = "[internal host]"
		portPlaceholder = "[internal port]"
	}

	if reFencedCodeBlock.MatchString(out) {
		out = reFencedCodeBlock.ReplaceAllString(out, codePlaceholder)
		redacted = true
	}
	if reRawCLILine.MatchString(out) {
		out = reRawCLILine.ReplaceAllString(out, codePlaceholder)
		redacted = true
	}
	if reInlineCLISnippet.MatchString(out) {
		out = reInlineCLISnippet.ReplaceAllString(out, codePlaceholder)
		redacted = true
	}
	if reIPv4WithOptPort.MatchString(out) {
		out = reIPv4WithOptPort.ReplaceAllString(out, ipPlaceholder)
		redacted = true
	}
	if reIPv6Literal.MatchString(out) {
		out = reIPv6Literal.ReplaceAllString(out, ipPlaceholder)
		redacted = true
	}
	if reInternalHost.MatchString(out) {
		out = reInternalHost.ReplaceAllString(out, hostPlaceholder)
		redacted = true
	}
	if rePortDisclosure.MatchString(out) {
		out = rePortDisclosure.ReplaceAllString(out, portPlaceholder)
		redacted = true
	}

	return out, redacted
}

func projectSnapshotForExecutive(snap aiEnvironmentSnapshot, lang string) aiExecutiveSnapshot {
	out := aiExecutiveSnapshot{
		Summary: snap.Summary,
	}

	for _, s := range snap.Services {
		name, _ := sanitizeForExecutiveText(s.Name, lang)
		if name == "" {
			continue
		}
		tier := "normal"
		if isServiceDown(s.Status) {
			tier = "unavailable"
		} else if s.Status == "warning" || s.Status == "degraded" || s.Status == "low" || s.ResponseMs >= 500 {
			tier = "slow"
		}
		out.Services = append(out.Services, executiveServiceSummary{
			Name:            name,
			Status:          s.Status,
			PerformanceTier: tier,
		})
	}

	for _, a := range snap.BusinessAssets {
		name, _ := sanitizeForExecutiveText(a.Name, lang)
		branch, _ := sanitizeForExecutiveText(a.Branch, lang)
		if name == "" {
			continue
		}
		out.BusinessImpacts = append(out.BusinessImpacts, executiveAssetImpact{
			Name:        name,
			Category:    a.Category,
			Branch:      branch,
			Criticality: a.Criticality,
		})
	}

	for idx, c := range snap.SSLCertificates {
		label := strings.TrimSpace(c.Domain)
		if label == "" || reIPv4WithOptPort.MatchString(label) || reInternalHost.MatchString(label) {
			if lang == "en" {
				label = fmt.Sprintf("Internal certificate #%d", idx+1)
			} else {
				label = fmt.Sprintf("Certificado interno #%d", idx+1)
			}
		} else {
			label, _ = sanitizeForExecutiveText(label, lang)
		}
		out.SSLRisks = append(out.SSLRisks, executiveSSLRisk{
			Label:    label,
			Status:   c.Status,
			DaysLeft: c.DaysLeft,
		})
	}

	for _, inc := range snap.RecentIncidents {
		title, _ := sanitizeForExecutiveText(inc.Title, lang)
		affected, _ := sanitizeForExecutiveText(inc.AffectedSystems, lang)
		out.RecentIncidents = append(out.RecentIncidents, executiveIncidentSummary{
			Title:         title,
			Status:        inc.Status,
			Priority:      inc.Priority,
			Impact:        inc.Impact,
			AffectedAreas: affected,
			Created:       inc.Created,
		})
	}

	for _, m := range snap.Maintenances {
		title, _ := sanitizeForExecutiveText(m.Title, lang)
		affected, _ := sanitizeForExecutiveText(m.Affected, lang)
		out.Maintenances = append(out.Maintenances, executiveMaintenanceSummary{
			Title:     title,
			Status:    m.Status,
			Priority:  m.Priority,
			Affected:  affected,
			StartTime: m.StartTime,
			EndTime:   m.EndTime,
		})
	}

	return out
}

func filterHardenedTechnicalCommand(cmd string) (string, bool) {
	cleaned, blocked := filterUnsafeCommand(cmd)
	if blocked || cleaned == "" {
		return cleaned, blocked
	}
	for _, re := range hardenedTechnicalCommandBlockPatterns {
		if re.MatchString(cleaned) {
			return "", true
		}
	}
	return cleaned, false
}

func redactUnsafeProseText(input, lang string) (string, bool) {
	out := sanitizeText(input)
	if out == "" {
		return "", false
	}
	redacted := false
	placeholder := "[comando bloqueado por política de seguridad]"
	if lang == "en" {
		placeholder = "[command blocked by security policy]"
	}
	for _, re := range unsafeCommandPatterns {
		if re.MatchString(out) {
			out = re.ReplaceAllString(out, placeholder)
			redacted = true
		}
	}
	return out, redacted
}

// hardenChatResponse enforces post-generation security controls on EVERY output field
// (not just suggested_commands), returning (hardenedResponse, filteredCommands, executiveRedactions).
func hardenChatResponse(res AIChatResponse, chatMode, callerRole, lang string) (AIChatResponse, int, int) {
	mode := normalizeChatMode(chatMode)
	execRedactions := 0
	filteredCommands := 0

	if mode == chatModeExecutive {
		res.SuggestedCommands = []string{}
		res.FilteredCommandsCount = 0

		cleanReply, r := sanitizeForExecutiveText(res.Reply, lang)
		res.Reply = cleanReply
		if r {
			execRedactions++
		}

		for i, h := range res.Highlights {
			ch, red := sanitizeForExecutiveText(h, lang)
			res.Highlights[i] = ch
			if red {
				execRedactions++
			}
		}
		for i, a := range res.SuggestedActions {
			ca, red := sanitizeForExecutiveText(a, lang)
			res.SuggestedActions[i] = ca
			if red {
				execRedactions++
			}
		}
		for i, fq := range res.FollowUpQuestions {
			cfq, red := sanitizeForExecutiveText(fq, lang)
			res.FollowUpQuestions[i] = cfq
			if red {
				execRedactions++
			}
		}

		// Minimize upstream vendor/model fingerprinting for executive-only users
		if callerRole == roleExecutive {
			if res.Mode == "live" {
				res.Provider = "cejjas"
				res.Model = "executive-advisor"
			} else {
				res.Provider = "cejjas"
				res.Model = "local-advisor"
			}
			res.TokensUsed = 0
			res.PromptTokens = 0
			res.CompletionTokens = 0
		}
		return res, 0, execRedactions
	}

	// Technical IT mode: redact secrets and catastrophic commands across all text fields
	if cleanReply, red := redactUnsafeProseText(res.Reply, lang); red {
		res.Reply = cleanReply
		filteredCommands++
	} else {
		res.Reply = cleanReply
	}

	for i, h := range res.Highlights {
		ch, red := redactUnsafeProseText(h, lang)
		res.Highlights[i] = ch
		if red {
			filteredCommands++
		}
	}
	for i, a := range res.SuggestedActions {
		ca, red := redactUnsafeProseText(a, lang)
		res.SuggestedActions[i] = ca
		if red {
			filteredCommands++
		}
	}
	for i, fq := range res.FollowUpQuestions {
		res.FollowUpQuestions[i] = sanitizeText(fq)
	}

	// Apply hardened command safety filter on suggested_commands
	safeCmds := make([]string, 0, len(res.SuggestedCommands))
	cmdBlocked := 0
	for _, cmd := range res.SuggestedCommands {
		clean, blocked := filterHardenedTechnicalCommand(cmd)
		if blocked {
			cmdBlocked++
			continue
		}
		if clean != "" {
			safeCmds = append(safeCmds, sanitizeText(clean))
		}
	}
	res.SuggestedCommands = safeCmds
	res.FilteredCommandsCount = cmdBlocked
	filteredCommands += cmdBlocked

	if cmdBlocked > 0 {
		note := fmt.Sprintf("Filtro de seguridad: se omitieron %d comando(s) potencialmente destructivos o no permitidos.", cmdBlocked)
		if lang == "en" {
			note = fmt.Sprintf("Safety filter: omitted %d potentially destructive or disallowed command(s).", cmdBlocked)
		}
		res.Highlights = append(res.Highlights, note)
	}

	return res, filteredCommands, 0
}

func countUserConversations(app core.App, ownerID string) (int, error) {
	if app == nil || strings.TrimSpace(ownerID) == "" {
		return 0, nil
	}
	total, err := app.CountRecords(
		aiChatConversationsCollection,
		dbx.HashExp{"owner_id": ownerID},
	)
	if err != nil {
		return 0, err
	}
	return int(total), nil
}

func recordSecurityAuditEvent(
	app core.App,
	eventType, severity, actorID, actorEmail, actorRole, chatMode, endpoint, ipAddr, details string,
) {
	safeDetails := truncateRunes(collapseWhitespace(sanitizeText(details)), 500)
	log.Printf(
		"[SECURITY_AUDIT] event=%s severity=%s actor=%s role=%s mode=%s endpoint=%s ip=%s details=%q",
		eventType, severity, actorID, actorRole, chatMode, endpoint, ipAddr, safeDetails,
	)
	if app == nil {
		return
	}
	col, err := app.FindCachedCollectionByNameOrId(aiSecurityAuditCollection)
	if err != nil || col == nil {
		return
	}
	rec := core.NewRecord(col)
	rec.Set("event_type", truncateRunes(eventType, 64))
	switch severity {
	case "low", "medium", "high":
		rec.Set("severity", severity)
	default:
		rec.Set("severity", "info")
	}
	rec.Set("actor_id", truncateRunes(actorID, 120))
	rec.Set("actor_email", truncateRunes(actorEmail, 200))
	rec.Set("actor_role", truncateRunes(actorRole, 32))
	rec.Set("chat_mode", truncateRunes(chatMode, 32))
	rec.Set("endpoint", truncateRunes(endpoint, 160))
	rec.Set("ip_address", truncateRunes(ipAddr, 64))
	rec.Set("details", safeDetails)
	if saveErr := app.Save(rec); saveErr != nil {
		log.Printf("[SECURITY_AUDIT] failed to persist event %s: %v", eventType, saveErr)
	}
}

func fetchSecurityAuditEvents(app core.App, eventType string, limit int) ([]AISecurityAuditItem, error) {
	if app == nil {
		return []AISecurityAuditItem{}, nil
	}
	if limit <= 0 {
		limit = 50
	}
	if limit > 200 {
		limit = 200
	}
	filter := "id != ''"
	params := dbx.Params{}
	if trimmed := strings.TrimSpace(eventType); trimmed != "" {
		filter = "event_type = {:et}"
		params["et"] = trimmed
	}

	records, err := app.FindRecordsByFilter(aiSecurityAuditCollection, filter, "-created", limit, 0, params)
	if err != nil {
		return []AISecurityAuditItem{}, nil
	}

	items := make([]AISecurityAuditItem, 0, len(records))
	for _, rec := range records {
		items = append(items, AISecurityAuditItem{
			ID:         rec.Id,
			EventType:  rec.GetString("event_type"),
			Severity:   rec.GetString("severity"),
			ActorID:    rec.GetString("actor_id"),
			ActorEmail: rec.GetString("actor_email"),
			ActorRole:  rec.GetString("actor_role"),
			ChatMode:   rec.GetString("chat_mode"),
			Endpoint:   rec.GetString("endpoint"),
			IPAddress:  rec.GetString("ip_address"),
			Details:    rec.GetString("details"),
			Created:    rec.GetString("created"),
		})
	}
	return items, nil
}

func registerCejjasSecurityAuditRoutes(e *core.ServeEvent) {
	e.Router.GET("/api/cejjas/ai-security-audit", func(re *core.RequestEvent) error {
		if _, _, _, ok := requireAdminRoleGuard(e.App, re); !ok {
			return nil
		}
		eventType := strings.TrimSpace(re.Request.URL.Query().Get("event_type"))
		limit := 50
		if raw := strings.TrimSpace(re.Request.URL.Query().Get("limit")); raw != "" {
			if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
				limit = parsed
			}
		}
		items, err := fetchSecurityAuditEvents(e.App, eventType, limit)
		if err != nil {
			return re.JSON(http.StatusInternalServerError, map[string]any{
				"error": "failed to load security audit events",
			})
		}
		return re.JSON(http.StatusOK, map[string]any{
			"items": items,
			"total": len(items),
		})
	}).Bind(apis.RequireAuth())
}
