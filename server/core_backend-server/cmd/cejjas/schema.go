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
	if err := ensureUsersPasswordPolicy(app); err != nil {
		return fmt.Errorf("users password policy init: %w", err)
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

func ensureUsersPasswordPolicy(app core.App) error {
	col, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		}
		return err
	}
	if pf, ok := col.Fields.GetByName("password").(*core.PasswordField); ok && pf.Min > 4 {
		pf.Min = 4
		return app.Save(col)
	}
	return nil
}

func ensureDefaultSettings(app core.App) error {
	settings := app.Settings()
	if settings.Meta.AppName == "" || settings.Meta.AppName == "Acme" {
		settings.Meta.AppName = "CEJJAS Monitor"
		if settings.Meta.AppURL == "" || settings.Meta.AppURL == "http://localhost:8198" {
			settings.Meta.AppURL = "http://127.0.0.1:8090"
		}
		if settings.Meta.SenderName == "" || settings.Meta.SenderName == "Support" {
			settings.Meta.SenderName = "CEJJAS Monitor"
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
	_, err := app.FindCollectionByNameOrId("business_assets")
	if err == nil {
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

func ensureDefaultSuperuser(app core.App) error {
	email := envOrDefault("CEJJAS_ADMIN_EMAIL", "admin@admin.com")
	password := envOrDefault("CEJJAS_ADMIN_PASSWORD", "admin")

	if legacy, err := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, "admin@example.com"); err == nil && legacy != nil {
		if _, newErr := app.FindAuthRecordByEmail(core.CollectionNameSuperusers, email); newErr != nil {
			legacy.SetEmail(email)
			legacy.SetPassword(password)
			legacy.Set("full_name", "Administrador CEJJAS Monitor")
			legacy.Set("username", "admin")
			legacy.Set("status", "active")
			return app.Save(legacy)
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
	record.Set("full_name", "Administrador CEJJAS Monitor")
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
