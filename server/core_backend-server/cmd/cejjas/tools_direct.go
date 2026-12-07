// CEJJAS Monitor — Orquestador de Herramientas Directas (Nmap, Nuclei, Prometheus)
// Autor: Cesar Valenzuela
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

const (
	directToolRunsCollection = "direct_tool_runs"

	directToolNmap       = "nmap"
	directToolNuclei     = "nuclei"
	directToolPrometheus = "prometheus"

	maxToolOutputBytes = 2 * 1024 * 1024
)

var (
	reSafeHostLabel = regexp.MustCompile(`^[a-zA-Z0-9](?:[a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$`)
	reUnsafeShellCh = regexp.MustCompile("[\x00-\x1f\x7f;&|`$<>\"'\\\\\\s]")
	rePortCSV       = regexp.MustCompile(`^\d{1,5}(?:,\d{1,5}){0,19}$`)
)

type DirectToolBinaryStatus struct {
	Available          bool   `json:"available"`
	BinaryPath         string `json:"binary_path,omitempty"`
	Version            string `json:"version,omitempty"`
	InstallHintLinux   string `json:"install_hint_linux"`
	InstallHintWindows string `json:"install_hint_windows"`
}

type DirectPrometheusStatus struct {
	Available          bool   `json:"available"`
	Reachable          bool   `json:"reachable"`
	URL                string `json:"url"`
	BinaryPath         string `json:"binary_path,omitempty"`
	Version            string `json:"version,omitempty"`
	BlackboxURL        string `json:"blackbox_url"`
	BlackboxReachable  bool   `json:"blackbox_reachable"`
	ActiveTargets      int    `json:"active_targets"`
	UpTargets          int    `json:"up_targets"`
	DownTargets        int    `json:"down_targets"`
	Error              string `json:"error,omitempty"`
	InstallHintLinux   string `json:"install_hint_linux"`
	InstallHintWindows string `json:"install_hint_windows"`
}

type DirectToolsStatusResponse struct {
	OS         string                 `json:"os"`
	Arch       string                 `json:"arch"`
	CheckedAt  string                 `json:"checked_at"`
	Nmap       DirectToolBinaryStatus `json:"nmap"`
	Nuclei     DirectToolBinaryStatus `json:"nuclei"`
	Prometheus DirectPrometheusStatus `json:"prometheus"`
}

type DirectToolRunItem struct {
	ID            string          `json:"id"`
	Tool          string          `json:"tool"`
	Target        string          `json:"target"`
	TargetLabel   string          `json:"target_label,omitempty"`
	Profile       string          `json:"profile"`
	Status        string          `json:"status"`
	DurationMs    int64           `json:"duration_ms"`
	Summary       string          `json:"summary"`
	FindingsCount int             `json:"findings_count"`
	HighRiskCount int             `json:"high_risk_count"`
	Result        json.RawMessage `json:"result,omitempty"`
	RequestedBy   string          `json:"requested_by,omitempty"`
	Created       string          `json:"created"`
}

func registerCejjasDirectToolRoutes(e *core.ServeEvent) {
	// 1. Live availability & version status for Nmap, Nuclei, Prometheus + Blackbox Exporter
	e.Router.GET("/api/cejjas/tools/status", func(re *core.RequestEvent) error {
		if _, _, _, ok := requireTechnicalRoleGuard(e.App, re); !ok {
			return nil
		}

		promURLOverride := strings.TrimSpace(re.Request.URL.Query().Get("prometheus_url"))
		blackboxURLOverride := strings.TrimSpace(re.Request.URL.Query().Get("blackbox_url"))

		ctx, cancel := context.WithTimeout(re.Request.Context(), 5*time.Second)
		defer cancel()

		status := collectDirectToolsStatus(ctx, promURLOverride, blackboxURLOverride)
		return re.JSON(http.StatusOK, status)
	}).Bind(apis.RequireAuth())

	// 2. Execution history (filtered by tool optional)
	e.Router.GET("/api/cejjas/tools/history", func(re *core.RequestEvent) error {
		if _, _, _, ok := requireTechnicalRoleGuard(e.App, re); !ok {
			return nil
		}

		toolFilter := strings.ToLower(strings.TrimSpace(re.Request.URL.Query().Get("tool")))
		if toolFilter != "" && toolFilter != directToolNmap && toolFilter != directToolNuclei && toolFilter != directToolPrometheus {
			return re.JSON(http.StatusBadRequest, map[string]any{
				"error": "invalid tool filter (expected nmap, nuclei, or prometheus)",
			})
		}

		limit := 25
		if raw := strings.TrimSpace(re.Request.URL.Query().Get("limit")); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 100 {
				limit = n
			}
		}

		items, err := listDirectToolRuns(e.App, toolFilter, limit)
		if err != nil {
			return re.JSON(http.StatusInternalServerError, map[string]any{
				"error": "failed to load tool history",
			})
		}

		return re.JSON(http.StatusOK, map[string]any{
			"items": items,
			"total": len(items),
		})
	}).Bind(apis.RequireAuth())

	// 3. Delete a history record (admin/superadmin only)
	e.Router.DELETE("/api/cejjas/tools/history/{id}", func(re *core.RequestEvent) error {
		if _, _, _, ok := requireAdminRoleGuard(e.App, re); !ok {
			return nil
		}
		id := strings.TrimSpace(re.Request.PathValue("id"))
		if id == "" {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "id is required"})
		}
		rec, err := e.App.FindRecordById(directToolRunsCollection, id)
		if err != nil {
			return re.JSON(http.StatusNotFound, map[string]any{"error": "record not found"})
		}
		if err := e.App.Delete(rec); err != nil {
			return re.JSON(http.StatusInternalServerError, map[string]any{"error": "failed to delete record"})
		}
		return re.JSON(http.StatusOK, map[string]any{"deleted": true, "id": id})
	}).Bind(apis.RequireAuth())

	// 4. Individual tool endpoints
	registerNmapRoutes(e)
	registerNucleiRoutes(e)
	registerPrometheusRoutes(e)
}

func collectDirectToolsStatus(ctx context.Context, promURLOverride, blackboxURLOverride string) DirectToolsStatusResponse {
	return DirectToolsStatusResponse{
		OS:         runtime.GOOS,
		Arch:       runtime.GOARCH,
		CheckedAt:  time.Now().UTC().Format(time.RFC3339),
		Nmap:       detectNmapStatus(ctx),
		Nuclei:     detectNucleiStatus(ctx),
		Prometheus: detectPrometheusStatus(ctx, promURLOverride, blackboxURLOverride),
	}
}

func findExecutable(candidates []string, windowsFallbacks []string) string {
	for _, name := range candidates {
		if strings.TrimSpace(name) == "" {
			continue
		}
		if p, err := exec.LookPath(name); err == nil && p != "" {
			return p
		}
	}
	if runtime.GOOS == "windows" {
		for _, p := range windowsFallbacks {
			if p == "" {
				continue
			}
			if info, err := os.Stat(p); err == nil && !info.IsDir() {
				return p
			}
		}
	} else {
		// Also inspect common Go/local binary folders in case service PATH is minimal (e.g., systemd).
		home, _ := os.UserHomeDir()
		extraDirs := []string{"/usr/local/bin", "/usr/bin", "/snap/bin"}
		if home != "" {
			extraDirs = append(extraDirs, filepath.Join(home, "go", "bin"), filepath.Join(home, ".local", "bin"))
		}
		for _, dir := range extraDirs {
			for _, name := range candidates {
				candidate := filepath.Join(dir, name)
				if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
					return candidate
				}
			}
		}
	}
	return ""
}

func probeBinaryVersion(ctx context.Context, binPath string, args ...string) string {
	if binPath == "" {
		return ""
	}
	vCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	cmd := exec.CommandContext(vCtx, binPath, args...)
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	_ = cmd.Run()

	lines := strings.Split(strings.ReplaceAll(out.String(), "\r\n", "\n"), "\n")
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed != "" {
			return truncateRunes(trimmed, 120)
		}
	}
	return ""
}

// sanitizeHostTarget extracts a single safe IPv4, IPv6, or hostname from user input
// (accepting URLs like https://host:8090/path and extracting the host portion).
// Rejects leading dashes (flag injection), whitespace, and shell metacharacters.
func sanitizeHostTarget(raw string) (string, error) {
	input := strings.TrimSpace(raw)
	if input == "" {
		return "", fmt.Errorf("target is required")
	}
	if len(input) > 253 {
		return "", fmt.Errorf("target exceeds maximum length")
	}
	if reUnsafeShellCh.MatchString(input) {
		return "", fmt.Errorf("target contains disallowed characters")
	}

	candidate := input
	if strings.Contains(candidate, "://") {
		parsed, err := url.Parse(candidate)
		if err != nil || parsed.Hostname() == "" {
			return "", fmt.Errorf("invalid target URL")
		}
		candidate = parsed.Hostname()
	} else {
		// Strip trailing path if someone pasted "example.com/status"
		if idx := strings.IndexByte(candidate, '/'); idx != -1 {
			candidate = candidate[:idx]
		}
		// Strip host:port (while preserving bare IPv6 literals)
		if host, _, err := net.SplitHostPort(candidate); err == nil && host != "" {
			candidate = host
		}
		candidate = strings.Trim(candidate, "[]")
	}

	candidate = strings.TrimSpace(candidate)
	if candidate == "" {
		return "", fmt.Errorf("empty target host")
	}
	if strings.HasPrefix(candidate, "-") {
		return "", fmt.Errorf("target cannot start with '-'")
	}
	if reUnsafeShellCh.MatchString(candidate) {
		return "", fmt.Errorf("target host contains disallowed characters")
	}

	if ip := net.ParseIP(candidate); ip != nil {
		return ip.String(), nil
	}
	if !reSafeHostLabel.MatchString(candidate) {
		return "", fmt.Errorf("target must be a valid IPv4, IPv6, or hostname")
	}
	return strings.ToLower(candidate), nil
}

// sanitizeHTTPTarget validates and normalizes an http:// or https:// target URL for Nuclei/Blackbox.
func sanitizeHTTPTarget(raw string) (string, error) {
	input := strings.TrimSpace(raw)
	if input == "" {
		return "", fmt.Errorf("target URL is required")
	}
	if len(input) > 512 {
		return "", fmt.Errorf("target URL exceeds maximum length")
	}
	if strings.HasPrefix(input, "-") {
		return "", fmt.Errorf("target URL cannot start with '-'")
	}
	if reUnsafeShellCh.MatchString(input) {
		return "", fmt.Errorf("target URL contains disallowed characters")
	}

	if !strings.Contains(input, "://") {
		input = "http://" + input
	}

	parsed, err := url.Parse(input)
	if err != nil {
		return "", fmt.Errorf("invalid URL format")
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", fmt.Errorf("only http:// and https:// URLs are permitted")
	}
	if parsed.User != nil {
		return "", fmt.Errorf("embedded credentials in target URL are not permitted")
	}
	host := strings.TrimSpace(parsed.Hostname())
	if host == "" || strings.HasPrefix(host, "-") {
		return "", fmt.Errorf("invalid host in target URL")
	}
	if net.ParseIP(host) == nil && !reSafeHostLabel.MatchString(host) {
		return "", fmt.Errorf("invalid hostname in target URL")
	}
	if p := parsed.Port(); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil || n < 1 || n > 65535 {
			return "", fmt.Errorf("invalid port in target URL")
		}
	}
	parsed.Scheme = scheme
	parsed.Fragment = ""
	return parsed.String(), nil
}

func validatePortListCSV(raw string) (string, error) {
	cleaned := strings.ReplaceAll(strings.TrimSpace(raw), " ", "")
	if cleaned == "" {
		return "", fmt.Errorf("custom ports list is required")
	}
	if !rePortCSV.MatchString(cleaned) {
		return "", fmt.Errorf("ports must be a comma-separated list of up to 20 port numbers (e.g. 22,80,443,8090)")
	}
	parts := strings.Split(cleaned, ",")
	seen := make(map[string]struct{}, len(parts))
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 1 || n > 65535 {
			return "", fmt.Errorf("port %q is out of valid range (1-65535)", p)
		}
		norm := strconv.Itoa(n)
		if _, dup := seen[norm]; !dup {
			seen[norm] = struct{}{}
			out = append(out, norm)
		}
	}
	return strings.Join(out, ","), nil
}

func saveDirectToolRun(
	app core.App,
	tool string,
	target string,
	targetLabel string,
	profile string,
	status string,
	durationMs int64,
	summary string,
	findingsCount int,
	highRiskCount int,
	resultPayload any,
	requestedBy string,
) string {
	if app == nil {
		return ""
	}
	col, err := app.FindCachedCollectionByNameOrId(directToolRunsCollection)
	if err != nil {
		return ""
	}

	storedResult := resultPayload
	if rawJSON, err := json.Marshal(resultPayload); err != nil || len(rawJSON) > maxToolOutputBytes {
		storedResult = map[string]any{"truncated": true}
	}

	rec := core.NewRecord(col)
	rec.Set("tool", tool)
	rec.Set("target", truncateRunes(strings.TrimSpace(target), 240))
	rec.Set("target_label", truncateRunes(strings.TrimSpace(targetLabel), 200))
	rec.Set("profile", truncateRunes(strings.TrimSpace(profile), 64))
	rec.Set("status", status)
	rec.Set("duration_ms", durationMs)
	rec.Set("summary", truncateRunes(strings.TrimSpace(summary), 1000))
	rec.Set("findings_count", findingsCount)
	rec.Set("high_risk_count", highRiskCount)
	rec.Set("result_json", storedResult)
	rec.Set("requested_by", truncateRunes(strings.TrimSpace(requestedBy), 160))

	if err := app.Save(rec); err != nil {
		return ""
	}
	return rec.Id
}

func listDirectToolRuns(app core.App, toolFilter string, limit int) ([]DirectToolRunItem, error) {
	if app == nil {
		return []DirectToolRunItem{}, nil
	}
	filter := "id != ''"
	params := dbx.Params{}
	if toolFilter != "" {
		filter = "tool = {:tool}"
		params["tool"] = toolFilter
	}

	recs, err := app.FindRecordsByFilter(directToolRunsCollection, filter, "-created", limit, 0, params)
	if err != nil {
		// Collection might not be populated yet
		return []DirectToolRunItem{}, nil
	}

	out := make([]DirectToolRunItem, 0, len(recs))
	for _, rec := range recs {
		var raw json.RawMessage
		_ = rec.UnmarshalJSONField("result_json", &raw)
		out = append(out, DirectToolRunItem{
			ID:            rec.Id,
			Tool:          rec.GetString("tool"),
			Target:        rec.GetString("target"),
			TargetLabel:   rec.GetString("target_label"),
			Profile:       rec.GetString("profile"),
			Status:        rec.GetString("status"),
			DurationMs:    int64(rec.GetFloat("duration_ms")),
			Summary:       rec.GetString("summary"),
			FindingsCount: rec.GetInt("findings_count"),
			HighRiskCount: rec.GetInt("high_risk_count"),
			Result:        raw,
			RequestedBy:   rec.GetString("requested_by"),
			Created:       rec.GetString("created"),
		})
	}
	return out, nil
}
