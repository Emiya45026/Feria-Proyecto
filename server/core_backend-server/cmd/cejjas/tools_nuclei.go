// CEJJAS Monitor — Módulo Directo de Nuclei (Auditoría Defensiva de Cabeceras, TLS y Postura)
// Autor: Cesar Valenzuela
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os/exec"
	"sort"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

type NucleiScanRequest struct {
	Target      string `json:"target"`
	TargetLabel string `json:"target_label,omitempty"`
	Profile     string `json:"profile,omitempty"` // headers-tls | tech-detect | misconfig
}

type NucleiFinding struct {
	TemplateID       string   `json:"template_id"`
	Name             string   `json:"name"`
	Severity         string   `json:"severity"` // critical | high | medium | low | info
	Type             string   `json:"type,omitempty"`
	MatchedAt        string   `json:"matched_at"`
	Host             string   `json:"host,omitempty"`
	Description      string   `json:"description,omitempty"`
	Tags             []string `json:"tags,omitempty"`
	Reference        []string `json:"reference,omitempty"`
	CVEIDs           []string `json:"cve_ids,omitempty"`
	MatcherName      string   `json:"matcher_name,omitempty"`
	ExtractedResults []string `json:"extracted_results,omitempty"`
}

type NucleiSeverityCounts struct {
	Critical int `json:"critical"`
	High     int `json:"high"`
	Medium   int `json:"medium"`
	Low      int `json:"low"`
	Info     int `json:"info"`
}

type NucleiScanResponse struct {
	RunID          string               `json:"run_id,omitempty"`
	Tool           string               `json:"tool"`
	Target         string               `json:"target"`
	TargetLabel    string               `json:"target_label,omitempty"`
	Profile        string               `json:"profile"`
	Status         string               `json:"status"` // ok | warning | error
	NucleiVersion  string               `json:"nuclei_version,omitempty"`
	CommandPreview string               `json:"command_preview"`
	DurationMs     int64                `json:"duration_ms"`
	FindingsCount  int                  `json:"findings_count"`
	HighRiskCount  int                  `json:"high_risk_count"`
	SeverityCounts NucleiSeverityCounts `json:"severity_counts"`
	Findings       []NucleiFinding      `json:"findings"`
	Summary        string               `json:"summary"`
	Warning        string               `json:"warning,omitempty"`
	Error          string               `json:"error,omitempty"`
	ExecutedAt     string               `json:"executed_at"`
}

type nucleiJSONLLine struct {
	TemplateID string `json:"template-id"`
	Type       string `json:"type"`
	Host       string `json:"host"`
	MatchedAt  string `json:"matched-at"`
	Matcher    string `json:"matcher-name"`
	Extracted  []string `json:"extracted-results"`
	Info       struct {
		Name           string   `json:"name"`
		Severity       string   `json:"severity"`
		Description    string   `json:"description"`
		Tags           any      `json:"tags"`
		Reference      any      `json:"reference"`
		Classification struct {
			CVEID any `json:"cve-id"`
		} `json:"classification"`
	} `json:"info"`
}

func findNucleiBinary() string {
	return findExecutable(
		[]string{"nuclei", "nuclei.exe"},
		[]string{
			`C:\Program Files\Nuclei\nuclei.exe`,
		},
	)
}

func detectNucleiStatus(ctx context.Context) DirectToolBinaryStatus {
	bin := findNucleiBinary()
	st := DirectToolBinaryStatus{
		Available:          bin != "",
		BinaryPath:         bin,
		InstallHintLinux:   "sudo apt install -y nuclei  # o: go install github.com/projectdiscovery/nuclei/v3/cmd/nuclei@latest",
		InstallHintWindows: "winget install -e --id ProjectDiscovery.Nuclei",
	}
	if bin != "" {
		st.Version = probeBinaryVersion(ctx, bin, "-version")
	}
	return st
}

// buildNucleiArgs strictly limits execution to non-intrusive defensive posture templates,
// excluding dos, fuzz, intrusive, and bruteforce tags, with conservative rate limiting.
func buildNucleiArgs(profile, targetURL string) (string, []string, time.Duration, error) {
	norm := strings.ToLower(strings.TrimSpace(profile))
	if norm == "" {
		norm = "headers-tls"
	}

	baseArgs := []string{
		"-u", targetURL,
		"-etags", "dos,fuzz,intrusive,bruteforce",
		"-jsonl",
		"-silent",
		"-nc",
		"-rl", "20",
		"-c", "10",
		"-timeout", "8",
		"-retries", "1",
		"-no-interactsh",
	}

	switch norm {
	case "headers-tls":
		args := append([]string{"-tags", "headers,ssl,tls", "-severity", "info,low,medium,high,critical"}, baseArgs...)
		return norm, args, 90 * time.Second, nil
	case "tech-detect":
		args := append([]string{"-tags", "tech,detect", "-severity", "info,low,medium,high,critical"}, baseArgs...)
		return norm, args, 90 * time.Second, nil
	case "misconfig":
		args := append([]string{"-tags", "misconfig,headers,ssl,tls,exposure", "-severity", "low,medium,high,critical"}, baseArgs...)
		return norm, args, 105 * time.Second, nil
	default:
		return "", nil, 0, fmt.Errorf("unsupported nuclei profile %q (expected headers-tls, tech-detect, or misconfig)", profile)
	}
}

func coerceStringList(val any) []string {
	switch v := val.(type) {
	case string:
		parts := strings.Split(v, ",")
		out := make([]string, 0, len(parts))
		for _, p := range parts {
			if s := strings.TrimSpace(p); s != "" {
				out = append(out, s)
			}
		}
		return out
	case []any:
		out := make([]string, 0, len(v))
		for _, item := range v {
			if s, ok := item.(string); ok {
				if trimmed := strings.TrimSpace(s); trimmed != "" {
					out = append(out, trimmed)
				}
			}
		}
		return out
	default:
		return nil
	}
}

func nucleiSeverityRank(sev string) int {
	switch strings.ToLower(strings.TrimSpace(sev)) {
	case "critical":
		return 0
	case "high":
		return 1
	case "medium":
		return 2
	case "low":
		return 3
	default:
		return 4
	}
}

func parseNucleiJSONL(raw []byte) ([]NucleiFinding, NucleiSeverityCounts) {
	findings := make([]NucleiFinding, 0)
	var counts NucleiSeverityCounts

	scanner := bufio.NewScanner(bytes.NewReader(raw))
	scanner.Buffer(make([]byte, 0, 64*1024), 512*1024)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || !strings.HasPrefix(line, "{") {
			continue
		}
		var parsed nucleiJSONLLine
		if err := json.Unmarshal([]byte(line), &parsed); err != nil {
			continue
		}
		if parsed.TemplateID == "" && parsed.Info.Name == "" {
			continue
		}

		sev := strings.ToLower(strings.TrimSpace(parsed.Info.Severity))
		switch sev {
		case "critical":
			counts.Critical++
		case "high":
			counts.High++
		case "medium":
			counts.Medium++
		case "low":
			counts.Low++
		default:
			sev = "info"
			counts.Info++
		}

		name := strings.TrimSpace(parsed.Info.Name)
		if name == "" {
			name = parsed.TemplateID
		}

		matched := strings.TrimSpace(parsed.MatchedAt)
		if matched == "" {
			matched = strings.TrimSpace(parsed.Host)
		}

		findings = append(findings, NucleiFinding{
			TemplateID:       parsed.TemplateID,
			Name:             name,
			Severity:         sev,
			Type:             parsed.Type,
			MatchedAt:        matched,
			Host:             parsed.Host,
			Description:      truncateRunes(strings.TrimSpace(parsed.Info.Description), 360),
			Tags:             coerceStringList(parsed.Info.Tags),
			Reference:        coerceStringList(parsed.Info.Reference),
			CVEIDs:           coerceStringList(parsed.Info.Classification.CVEID),
			MatcherName:      parsed.Matcher,
			ExtractedResults: parsed.Extracted,
		})
		if len(findings) >= 200 {
			break
		}
	}

	sort.SliceStable(findings, func(i, j int) bool {
		ri := nucleiSeverityRank(findings[i].Severity)
		rj := nucleiSeverityRank(findings[j].Severity)
		if ri != rj {
			return ri < rj
		}
		return findings[i].TemplateID < findings[j].TemplateID
	})

	return findings, counts
}

func registerNucleiRoutes(e *core.ServeEvent) {
	e.Router.POST("/api/cejjas/tools/nuclei", func(re *core.RequestEvent) error {
		actorID, actorEmail, actorRole, ok := requireTechnicalRoleGuard(e.App, re)
		if !ok {
			return nil
		}

		body, err := io.ReadAll(io.LimitReader(re.Request.Body, 16*1024))
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "failed to read request body"})
		}

		var req NucleiScanRequest
		if err := json.Unmarshal(body, &req); err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid JSON payload"})
		}

		targetURL, err := sanitizeHTTPTarget(req.Target)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": err.Error()})
		}

		profile, args, timeout, err := buildNucleiArgs(req.Profile, targetURL)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": err.Error()})
		}

		binPath := findNucleiBinary()
		if binPath == "" {
			return re.JSON(http.StatusServiceUnavailable, map[string]any{
				"error":                "Nuclei no está instalado en este servidor. Instálalo para auditar cabeceras, TLS y postura defensiva.",
				"tool_unavailable":     true,
				"install_hint_linux":   "sudo apt install -y nuclei && nuclei -ut",
				"install_hint_windows": "winget install -e --id ProjectDiscovery.Nuclei",
			})
		}

		start := time.Now()
		ctx, cancel := context.WithTimeout(re.Request.Context(), timeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, binPath, args...)
		stdout := newCappedBuffer(maxToolOutputBytes)
		stderr := newCappedBuffer(64 * 1024)
		cmd.Stdout = stdout
		cmd.Stderr = stderr

		runErr := cmd.Run()
		durationMs := time.Since(start).Milliseconds()

		findings, counts := parseNucleiJSONL(stdout.Bytes())
		highRisk := counts.Critical + counts.High

		resp := NucleiScanResponse{
			Tool:           directToolNuclei,
			Target:         targetURL,
			TargetLabel:    truncateRunes(strings.TrimSpace(req.TargetLabel), 160),
			Profile:        profile,
			NucleiVersion:  probeBinaryVersion(re.Request.Context(), binPath, "-version"),
			CommandPreview: "nuclei " + strings.Join(args, " "),
			DurationMs:     durationMs,
			FindingsCount:  len(findings),
			HighRiskCount:  highRisk,
			SeverityCounts: counts,
			Findings:       findings,
			ExecutedAt:     time.Now().UTC().Format(time.RFC3339),
		}

		stderrTxt := strings.TrimSpace(stderr.String())
		if ctx.Err() == context.DeadlineExceeded && len(findings) == 0 {
			resp.Status = "error"
			resp.Error = fmt.Sprintf("Tiempo máximo superado (%ds) al auditar %s", int(timeout.Seconds()), targetURL)
			resp.Summary = "Error en Nuclei: " + resp.Error
			resp.RunID = saveDirectToolRun(e.App, directToolNuclei, targetURL, resp.TargetLabel, profile, resp.Status, durationMs, resp.Summary, 0, 0, resp, actorEmail)
			return re.JSON(http.StatusOK, resp)
		}

		if runErr != nil && len(findings) == 0 && stderrTxt != "" {
			if strings.Contains(strings.ToLower(stderrTxt), "no templates") || strings.Contains(strings.ToLower(stderrTxt), "templates not found") {
				resp.Status = "error"
				resp.Error = "No se encontraron plantillas de Nuclei. Ejecuta `nuclei -ut` en el servidor para descargarlas."
				resp.Summary = resp.Error
				resp.RunID = saveDirectToolRun(e.App, directToolNuclei, targetURL, resp.TargetLabel, profile, resp.Status, durationMs, resp.Summary, 0, 0, resp, actorEmail)
				return re.JSON(http.StatusOK, resp)
			}
			resp.Warning = truncateRunes(stderrTxt, 300)
		}

		if highRisk > 0 {
			resp.Status = "warning"
		} else {
			resp.Status = "ok"
		}

		if len(findings) > 0 {
			resp.Summary = fmt.Sprintf(
				"Nuclei (%s) encontró %d hallazgo(s) en %s (Crítica: %d, Alta: %d, Media: %d, Baja: %d, Info: %d).",
				profile, len(findings), targetURL, counts.Critical, counts.High, counts.Medium, counts.Low, counts.Info,
			)
		} else {
			resp.Summary = fmt.Sprintf("Nuclei (%s) finalizó sin hallazgos reportados en %s.", profile, targetURL)
		}

		resp.RunID = saveDirectToolRun(
			e.App,
			directToolNuclei,
			targetURL,
			resp.TargetLabel,
			profile,
			resp.Status,
			durationMs,
			resp.Summary,
			len(findings),
			highRisk,
			resp,
			actorEmail,
		)
		recordSecurityAuditEvent(
			e.App,
			"direct_tool_nuclei",
			"info",
			actorID,
			actorEmail,
			actorRole,
			"",
			"/api/cejjas/tools/nuclei",
			re.RealIP(),
			fmt.Sprintf("nuclei profile=%s target=%s findings=%d high_risk=%d", profile, targetURL, len(findings), highRisk),
		)

		return re.JSON(http.StatusOK, resp)
	}).Bind(apis.RequireAuth())
}
