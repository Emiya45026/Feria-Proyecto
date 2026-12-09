// CEJJAS Monitor — Inicialización embebida de esquema y administrador
// Autor: Cesar Valenzuela
package main

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

//go:embed pb_schema.json
var embeddedSchemaJSON []byte

func ensureSchemaAndAdmin(app core.App) error {
	if err := ensureBaseSchema(app); err != nil {
		return fmt.Errorf("base schema init: %w", err)
	}
	if err := ensureSuperuserCustomFields(app); err != nil {
		return fmt.Errorf("superuser fields init: %w", err)
	}
	if err := ensureUsersSecuritySchema(app); err != nil {
		return fmt.Errorf("users security schema init: %w", err)
	}
	if err := ensureAlertMatrixFields(app); err != nil {
		return fmt.Errorf("alert config upgrade: %w", err)
	}
	if err := ensureBusinessAssetsCollection(app); err != nil {
		return fmt.Errorf("business_assets init: %w", err)
	}
	if err := ensureAIDiagnosesCollection(app); err != nil {
		return fmt.Errorf("ai_diagnoses init: %w", err)
	}
	if err := ensureAIChatConversationsCollection(app); err != nil {
		return fmt.Errorf("ai_chat_conversations init: %w", err)
	}
	if err := ensureAISecurityAuditCollection(app); err != nil {
		return fmt.Errorf("ai_security_audit init: %w", err)
	}
	if err := ensureDirectToolRunsCollection(app); err != nil {
		return fmt.Errorf("direct_tool_runs init: %w", err)
	}
	if err := ensureLegacyCollectionsSecurityRules(app); err != nil {
		return fmt.Errorf("collections security rules init: %w", err)
	}
	if err := ensureDefaultSettings(app); err != nil {
		return fmt.Errorf("default settings init: %w", err)
	}
	if err := ensureDefaultSuperuser(app); err != nil {
		return fmt.Errorf("default admin init: %w", err)
	}
	return nil
}

func ensureBaseSchema(app core.App) error {
	_, err := app.FindCollectionByNameOrId("services")
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	var collections []map[string]any
	if err := json.Unmarshal(embeddedSchemaJSON, &collections); err != nil {
		return err
	}

	// Internal "_" system collections (e.g. _mfas, _otps, _superusers) are already
	// bootstrapped by init migrations with standard IDs and indexes.
	filtered := make([]map[string]any, 0, len(collections))
	for _, entry := range collections {
		name, _ := entry["name"].(string)
		if name == "" || strings.HasPrefix(name, "_") {
			continue
		}
		if existing, findErr := app.FindCollectionByNameOrId(name); findErr == nil && existing != nil {
			entry["id"] = existing.Id
		}
		filtered = append(filtered, entry)
	}

	payload, err := json.Marshal(filtered)
	if err != nil {
		return err
	}

	if err := app.ImportCollectionsByMarshaledJSON(payload, false); err != nil {
		return err
	}
	return app.ReloadCachedCollections()
}

func ensureSuperuserCustomFields(app core.App) error {
	col, err := app.FindCollectionByNameOrId(core.CollectionNameSuperusers)
	if err != nil {
		return err
	}

	changed := false
	for _, name := range []string{"full_name", "username"} {
		if col.Fields.GetByName(name) == nil {
			col.Fields.Add(&core.TextField{Name: name})
			changed = true
		}
	}
	if col.Fields.GetByName("status") == nil {
		col.Fields.Add(&core.SelectField{
			Name:      "status",
			Values:    []string{"active", "inactive"},
			MaxSelect: 1,
		})
		changed = true
	}
	if col.Fields.GetByName("avatar") == nil {
		col.Fields.Add(&core.FileField{
			Name:      "avatar",
			MaxSelect: 1,
		})
		changed = true
	}
	if pf, ok := col.Fields.GetByName("password").(*core.PasswordField); ok && pf.Min > 4 {
		pf.Min = 4
		changed = true
	}

	if !changed {
		return nil
	}
	return app.Save(col)
}

func rulePtrEqual(a, b *string) bool {
	if a == nil && b == nil {
		return true
	}
	if a == nil || b == nil {
		return false
	}
	return *a == *b
}

func ensureUsersSecuritySchema(app core.App) error {
	col, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return err
	}

	changed := false

	// Role field for strict RBAC across chat modes & technical endpoints
	if existingRole, ok := col.Fields.GetByName("role").(*core.SelectField); ok && existingRole != nil {
		for _, v := range []string{roleExecutive, roleTechnical, roleAdmin} {
			if !slices.Contains(existingRole.Values, v) {
				existingRole.Values = append(existingRole.Values, v)
				changed = true
			}
		}
		if existingRole.MaxSelect != 1 {
			existingRole.MaxSelect = 1
			changed = true
		}
	} else if col.Fields.GetByName("role") == nil {
		col.Fields.Add(&core.SelectField{
			Name:      "role",
			Values:    []string{roleExecutive, roleTechnical, roleAdmin},
			MaxSelect: 1,
		})
		changed = true
	}

	// Account active/inactive status field enforced on auth & API middleware
	if existingStatus, ok := col.Fields.GetByName("status").(*core.SelectField); ok && existingStatus != nil {
		for _, v := range []string{"active", "inactive"} {
			if !slices.Contains(existingStatus.Values, v) {
				existingStatus.Values = append(existingStatus.Values, v)
				changed = true
			}
		}
		if existingStatus.MaxSelect != 1 {
			existingStatus.MaxSelect = 1
			changed = true
		}
	} else if col.Fields.GetByName("status") == nil {
		col.Fields.Add(&core.SelectField{
			Name:      "status",
			Values:    []string{"active", "inactive"},
			MaxSelect: 1,
		})
		changed = true
	}

	if pf, ok := col.Fields.GetByName("password").(*core.PasswordField); ok && pf.Min > 4 {
		pf.Min = 4
		changed = true
	}

	// Hardened API rules:
	// - Close unauthenticated self-registration (CreateRule = nil -> superusers only)
	// - Prevent self-escalation of role or status on UpdateRule
	// - Only active admins (or superusers) can list/update/delete other users
	adminExpr := `(@request.auth.id != "" && @request.auth.role = "admin" && @request.auth.status != "inactive")`
	wantList := types.Pointer(`id = @request.auth.id || ` + adminExpr)
	wantView := types.Pointer(`id = @request.auth.id || ` + adminExpr)
	var wantCreate *string = nil
	wantUpdate := types.Pointer(`(id = @request.auth.id && @request.auth.status != "inactive" && @request.body.role:isset = false && @request.body.status:isset = false) || ` + adminExpr)
	wantDelete := types.Pointer(adminExpr)

	if !rulePtrEqual(col.ListRule, wantList) {
		col.ListRule = wantList
		changed = true
	}
	if !rulePtrEqual(col.ViewRule, wantView) {
		col.ViewRule = wantView
		changed = true
	}
	if !rulePtrEqual(col.CreateRule, wantCreate) {
		col.CreateRule = wantCreate
		changed = true
	}
	if !rulePtrEqual(col.UpdateRule, wantUpdate) {
		col.UpdateRule = wantUpdate
		changed = true
	}
	if !rulePtrEqual(col.DeleteRule, wantDelete) {
		col.DeleteRule = wantDelete
		changed = true
	}

	if !changed {
		return nil
	}
	return app.Save(col)
}

func ensureDefaultSettings(app core.App) error {
	settings := app.Settings()
	if settings.Meta.AppName == "" || settings.Meta.AppName == "Acme" || settings.Meta.AppName == "CEJJAS Monitor" {
		settings.Meta.AppName = "ViperIDS"
		if settings.Meta.AppURL == "" || settings.Meta.AppURL == "http://localhost:8198" {
			settings.Meta.AppURL = "http://127.0.0.1:8090"
		}
		if settings.Meta.SenderName == "" || settings.Meta.SenderName == "Support" || settings.Meta.SenderName == "CEJJAS Monitor" {
			settings.Meta.SenderName = "ViperIDS"
		}
		if settings.Meta.SenderAddress == "" || settings.Meta.SenderAddress == "support@example.com" {
			settings.Meta.SenderAddress = "admin@admin.com"
		}
		return app.Save(settings)
	}
	return nil
}

func ensureAlertMatrixFields(app core.App) error {
	col, err := app.FindCollectionByNameOrId("alert_configurations")
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return err
	}

	changed := false
	for _, name := range []string{"matrix_homeserver", "matrix_room_id", "matrix_access_token"} {
		if col.Fields.GetByName(name) == nil {
			col.Fields.Add(&core.TextField{Name: name})
			changed = true
		}
	}

	if f, ok := col.Fields.GetByName("notification_type").(*core.SelectField); ok {
		for _, v := range []string{"gotify", "matrix"} {
			if !slices.Contains(f.Values, v) {
				f.Values = append(f.Values, v)
				changed = true
			}
		}
	}

	if !changed {
		return nil
	}
	return app.Save(col)
}

func ensureBusinessAssetsCollection(app core.App) error {
	existing, err := app.FindCollectionByNameOrId("business_assets")
	if err == nil {
		if existing.Fields.GetByName("hardware_model") == nil {
			existing.Fields.Add(&core.TextField{Name: "hardware_model", Max: 64})
			return app.Save(existing)
		}
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	authRule := types.Pointer(`@request.auth.id != ""`)
	col := core.NewBaseCollection("business_assets")
	col.ListRule = authRule
	col.ViewRule = authRule
	col.CreateRule = authRule
	col.UpdateRule = authRule
	col.DeleteRule = authRule

	col.Fields.Add(
		&core.TextField{Name: "asset_tag", Max: 64},
		&core.TextField{Name: "name", Required: true, Max: 160},
		&core.SelectField{
			Name:      "category",
			Values:    []string{"server", "network", "workstation", "pos", "printer", "ups_iot", "storage"},
			MaxSelect: 1,
		},
		&core.TextField{Name: "branch", Max: 120},
		&core.TextField{Name: "owner", Max: 120},
		&core.TextField{Name: "ip_address", Max: 120},
		&core.TextField{Name: "mac_address", Max: 64},
		&core.TextField{Name: "os_firmware", Max: 160},
		&core.TextField{Name: "hardware_model", Max: 64},
		&core.TextField{Name: "warranty_expiry", Max: 32},
		&core.SelectField{
			Name:      "criticality",
			Values:    []string{"critical", "high", "medium", "low"},
			MaxSelect: 1,
		},
		&core.TextField{Name: "linked_server_id", Max: 64},
		&core.TextField{Name: "linked_service_id", Max: 64},
		&core.TextField{Name: "parent_asset_id", Max: 64},
		&core.NumberField{Name: "cpu_warn_threshold"},
		&core.NumberField{Name: "ram_warn_threshold"},
		&core.NumberField{Name: "disk_warn_threshold"},
		&core.NumberField{Name: "latency_warn_ms"},
		&core.TextField{Name: "notes", Max: 2000},
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
	)

	return app.Save(col)
}

func ensureAIDiagnosesCollection(app core.App) error {
	_, err := app.FindCollectionByNameOrId("ai_diagnoses")
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	authRule := types.Pointer(`@request.auth.id != ""`)
	col := core.NewBaseCollection("ai_diagnoses")
	col.ListRule = authRule
	col.ViewRule = authRule
	col.CreateRule = authRule
	col.UpdateRule = authRule
	col.DeleteRule = authRule

	col.Fields.Add(
		&core.TextField{Name: "target_key", Max: 160},
		&core.TextField{Name: "target_name", Required: true, Max: 200},
		&core.TextField{Name: "target_type", Max: 32},
		&core.TextField{Name: "ip_address", Max: 120},
		&core.TextField{Name: "os_family", Max: 32},
		&core.TextField{Name: "mode", Max: 24},
		&core.TextField{Name: "provider", Max: 64},
		&core.TextField{Name: "model", Max: 120},
		&core.TextField{Name: "severity", Max: 24},
		&core.NumberField{Name: "confidence"},
		&core.NumberField{Name: "tokens_used"},
		&core.NumberField{Name: "prompt_tokens"},
		&core.NumberField{Name: "completion_tokens"},
		&core.NumberField{Name: "recurrence_count"},
		&core.TextField{Name: "summary", Max: 2000},
		&core.TextField{Name: "probable_root_cause", Max: 2000},
		&core.TextField{Name: "blast_radius_assessment", Max: 2000},
		&core.JSONField{Name: "security_observations"},
		&core.JSONField{Name: "remediation_steps"},
		&core.TextField{Name: "suggested_incident_title", Max: 240},
		&core.TextField{Name: "suggested_incident_impact", Max: 32},
		&core.TextField{Name: "fallback_notice", Max: 600},
		&core.TextField{Name: "requested_by", Max: 120},
		&core.AutodateField{Name: "created", OnCreate: true},
	)

	return app.Save(col)
}

func ensureAIChatConversationsCollection(app core.App) error {
	_, err := app.FindCollectionByNameOrId("ai_chat_conversations")
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	col := core.NewBaseCollection("ai_chat_conversations")
	// Access is mediated exclusively by owner-scoped /api/cejjas/ai-chat/conversations routes
	// (and PocketBase superusers). Keeping native rules nil prevents cross-user IDOR.
	col.ListRule = nil
	col.ViewRule = nil
	col.CreateRule = nil
	col.UpdateRule = nil
	col.DeleteRule = nil

	col.Fields.Add(
		&core.TextField{Name: "owner_id", Required: true, Max: 120},
		&core.TextField{Name: "owner_email", Max: 200},
		&core.TextField{Name: "title", Required: true, Max: 180},
		&core.SelectField{
			Name:      "chat_mode",
			Values:    []string{chatModeExecutive, chatModeTechnical},
			MaxSelect: 1,
		},
		&core.TextField{Name: "language", Max: 8},
		&core.TextField{Name: "preview", Max: 320},
		&core.NumberField{Name: "message_count"},
		&core.JSONField{Name: "messages", MaxSize: 2 * 1024 * 1024},
		&core.TextField{Name: "last_message_at", Max: 40},
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
	)
	col.AddIndex("idx_ai_chat_conv_owner_last", false, "owner_id, last_message_at", "")

	return app.Save(col)
}

func ensureAISecurityAuditCollection(app core.App) error {
	_, err := app.FindCollectionByNameOrId(aiSecurityAuditCollection)
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	col := core.NewBaseCollection(aiSecurityAuditCollection)
	// Read exclusively via admin-protected /api/cejjas/ai-security-audit or superusers.
	col.ListRule = nil
	col.ViewRule = nil
	col.CreateRule = nil
	col.UpdateRule = nil
	col.DeleteRule = nil

	col.Fields.Add(
		&core.TextField{Name: "event_type", Required: true, Max: 64},
		&core.SelectField{
			Name:      "severity",
			Values:    []string{"info", "low", "medium", "high"},
			MaxSelect: 1,
		},
		&core.TextField{Name: "actor_id", Max: 120},
		&core.TextField{Name: "actor_email", Max: 200},
		&core.TextField{Name: "actor_role", Max: 32},
		&core.TextField{Name: "chat_mode", Max: 32},
		&core.TextField{Name: "endpoint", Max: 160},
		&core.TextField{Name: "ip_address", Max: 64},
		&core.TextField{Name: "details", Max: 600},
		&core.AutodateField{Name: "created", OnCreate: true},
	)
	col.AddIndex("idx_ai_sec_audit_created", false, "created", "")
	col.AddIndex("idx_ai_sec_audit_event", false, "event_type, created", "")

	return app.Save(col)
}

func ensureDirectToolRunsCollection(app core.App) error {
	_, err := app.FindCollectionByNameOrId(directToolRunsCollection)
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	col := core.NewBaseCollection(directToolRunsCollection)
	// Strictly mediated by RBAC-protected /api/cejjas/tools/* routes (technical/admin/superadmin only).
	col.ListRule = nil
	col.ViewRule = nil
	col.CreateRule = nil
	col.UpdateRule = nil
	col.DeleteRule = nil

	col.Fields.Add(
		&core.SelectField{
			Name:      "tool",
			Required:  true,
			Values:    []string{directToolNmap, directToolNuclei, directToolPrometheus},
			MaxSelect: 1,
		},
		&core.TextField{Name: "target", Required: true, Max: 240},
		&core.TextField{Name: "target_label", Max: 200},
		&core.TextField{Name: "profile", Max: 64},
		&core.SelectField{
			Name:      "status",
			Values:    []string{"ok", "warning", "error"},
			MaxSelect: 1,
		},
		&core.NumberField{Name: "duration_ms"},
		&core.TextField{Name: "summary", Max: 1000},
		&core.NumberField{Name: "findings_count"},
		&core.NumberField{Name: "high_risk_count"},
		&core.JSONField{Name: "result_json", MaxSize: 2 * 1024 * 1024},
		&core.TextField{Name: "requested_by", Max: 160},
		&core.AutodateField{Name: "created", OnCreate: true},
	)
	col.AddIndex("idx_direct_tool_runs_tool_created", false, "tool, created", "")

	return app.Save(col)
}

// ensureLegacyCollectionsSecurityRules closes unauthenticated public "" rules inherited from
// pb_schema.json across all operational and configuration collections.
// - Sensitive config/secrets (alert_configurations, templates, data_settings, webhook, service_group):
//   strictly technical/admin (and superusers).
// - Operational monitoring collections (services, servers, metrics, incidents, ssl, etc.):
//   active authenticated read; technical/admin write/delete.
func ensureLegacyCollectionsSecurityRules(app core.App) error {
	activeAuthRule := types.Pointer(`@request.auth.id != "" && @request.auth.status != "inactive"`)
	techWriteRule := types.Pointer(`@request.auth.id != "" && @request.auth.status != "inactive" && (@request.auth.role = "admin" || @request.auth.role = "technical")`)

	techOnlyCollections := []string{
		"alert_configurations",
		"data_settings",
		"server_notification_templates",
		"server_threshold_templates",
		"service_notification_templates",
		"ssl_notification_templates",
		"webhook",
		"service_group",
	}

	operationalCollections := []string{
		"services",
		"servers",
		"server_metrics",
		"dockers",
		"docker_metrics",
		"incidents",
		"maintenance",
		"operational_page",
		"status_page_components",
		"ssl_certificates",
		"ssl_history",
		"uptime_data",
		"ping_data",
		"tcp_data",
		"dns_data",
		"services_metrics",
		"regional_service",
		"business_assets",
		"ai_diagnoses",
	}

	applyRules := func(name string, readRule, writeRule *string) error {
		col, err := app.FindCollectionByNameOrId(name)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil
			}
			return err
		}
		changed := false
		if !rulePtrEqual(col.ListRule, readRule) {
			col.ListRule = readRule
			changed = true
		}
		if !rulePtrEqual(col.ViewRule, readRule) {
			col.ViewRule = readRule
			changed = true
		}
		if !rulePtrEqual(col.CreateRule, writeRule) {
			col.CreateRule = writeRule
			changed = true
		}
		if !rulePtrEqual(col.UpdateRule, writeRule) {
			col.UpdateRule = writeRule
			changed = true
		}
		if !rulePtrEqual(col.DeleteRule, writeRule) {
			col.DeleteRule = writeRule
			changed = true
		}
		if !changed {
			return nil
		}
		return app.Save(col)
	}

	for _, name := range techOnlyCollections {
		if err := applyRules(name, techWriteRule, techWriteRule); err != nil {
			return err
		}
	}
	for _, name := range operationalCollections {
		if err := applyRules(name, activeAuthRule, techWriteRule); err != nil {
			return err
		}
	}
	return nil
}

func ensureDefaultSuperuser(app core.App) error {
	email := envOrDefault("CEJJAS_ADMIN_EMAIL", "admin@admin.com")
	password := envOrDefault("CEJJAS_ADMIN_PASSWORD", "admin")

	if legacy, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, "admin@example.com"); err == nil && legacy != nil {
		if _, newErr := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email); newErr != nil {
			legacy.SetEmail(email)
			legacy.SetPassword(password)
			legacy.Set("full_name", "Administrador ViperIDS")
			legacy.Set("username", "admin")
			legacy.Set("status", "active")
			return app.Save(legacy)
		}
	}

	if existing, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email); err == nil && existing != nil {
		if existing.GetString("full_name") == "Administrador CEJJAS Monitor" {
			existing.Set("full_name", "Administrador ViperIDS")
			_ = app.Save(existing)
		}
	}

	count, err := app.CountRecords(core.CollectionNameSuperusers)
	if err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	col, err := app.FindCachedCollectionByNameOrId(core.CollectionNameSuperusers)
	if err != nil {
		return err
	}

	record := core.NewRecord(col)
	record.SetEmail(email)
	record.SetPassword(password)
	record.Set("full_name", "Administrador ViperIDS")
	record.Set("username", "admin")
	record.Set("status", "active")
	return app.Save(record)
}

func envOrDefault(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
