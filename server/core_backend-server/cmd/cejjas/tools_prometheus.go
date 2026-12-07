// CEJJAS Monitor — Módulo Directo de Prometheus y Blackbox Exporter (Telemetría Read-Only)
// Autor: Cesar Valenzuela
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

const (
	defaultPrometheusURL       = "http://127.0.0.1:9090"
	defaultBlackboxExporterURL = "http://127.0.0.1:9115"
)

type PrometheusOverviewRequest struct {
	PrometheusURL string `json:"prometheus_url,omitempty"`
	BlackboxURL   string `json:"blackbox_url,omitempty"`
}

type PrometheusQueryRequest struct {
	PrometheusURL string `json:"prometheus_url,omitempty"`
	Preset        string `json:"preset,omitempty"` // up | probe_success | probe_latency_ms | ssl_days_left | node_cpu_pct | node_ram_pct | custom
	Query         string `json:"query,omitempty"`
	SaveHistory   bool   `json:"save_history,omitempty"`
}

type BlackboxProbeRequest struct {
	BlackboxURL string `json:"blackbox_url,omitempty"`
	Target      string `json:"target"`
	TargetLabel string `json:"target_label,omitempty"`
	Module      string `json:"module,omitempty"` // http_2xx | tcp_connect | icmp
}

type PrometheusTargetItem struct {
	Job                string            `json:"job"`
	Instance           string            `json:"instance"`
	Health             string            `json:"health"` // up | down | unknown
	LastError          string            `json:"last_error,omitempty"`
	LastScrape         string            `json:"last_scrape,omitempty"`
	LastScrapeDuration float64           `json:"last_scrape_duration_ms"`
	ScrapeURL          string            `json:"scrape_url,omitempty"`
	Labels             map[string]string `json:"labels,omitempty"`
}

type PrometheusSeriesItem struct {
	Metric         map[string]string `json:"metric"`
	Instance       string            `json:"instance,omitempty"`
	Job            string            `json:"job,omitempty"`
	Value          float64           `json:"value"`
	FormattedValue string            `json:"formatted_value"`
	Timestamp      float64           `json:"timestamp"`
}

type PrometheusOverviewResponse struct {
	Tool              string                 `json:"tool"`
	PrometheusURL     string                 `json:"prometheus_url"`
	Reachable         bool                   `json:"reachable"`
	BlackboxURL       string                 `json:"blackbox_url"`
	BlackboxReachable bool                   `json:"blackbox_reachable"`
	ActiveTargets     int                    `json:"active_targets"`
	UpTargets         int                    `json:"up_targets"`
	DownTargets       int                    `json:"down_targets"`
	Targets           []PrometheusTargetItem `json:"targets"`
	DurationMs        int64                  `json:"duration_ms"`
	Error             string                 `json:"error,omitempty"`
	CheckedAt         string                 `json:"checked_at"`
}

type PrometheusQueryResponse struct {
	RunID         string                 `json:"run_id,omitempty"`
	Tool          string                 `json:"tool"`
	PrometheusURL string                 `json:"prometheus_url"`
	Preset        string                 `json:"preset"`
	Query         string                 `json:"query"`
	ResultType    string                 `json:"result_type,omitempty"`
	Status        string                 `json:"status"` // ok | warning | error
	SeriesCount   int                    `json:"series_count"`
	Series        []PrometheusSeriesItem `json:"series"`
	DurationMs    int64                  `json:"duration_ms"`
	Summary       string                 `json:"summary"`
	Error         string                 `json:"error,omitempty"`
	ExecutedAt    string                 `json:"executed_at"`
}

type BlackboxProbeResponse struct {
	RunID          string             `json:"run_id,omitempty"`
	Tool           string             `json:"tool"`
	BlackboxURL    string             `json:"blackbox_url"`
	Target         string             `json:"target"`
	TargetLabel    string             `json:"target_label,omitempty"`
	Module         string             `json:"module"`
	Status         string             `json:"status"` // ok | warning | error
	Success        bool               `json:"success"`
	DurationMs     float64            `json:"duration_ms"`
	HTTPStatusCode int                `json:"http_status_code,omitempty"`
	SSLDaysLeft    *float64           `json:"ssl_days_left,omitempty"`
	IPProtocol     int                `json:"ip_protocol,omitempty"`
	Metrics        map[string]float64 `json:"metrics,omitempty"`
	Summary        string             `json:"summary"`
	Error          string             `json:"error,omitempty"`
	ExecutedAt     string             `json:"executed_at"`
}

var prometheusPresetQueries = map[string]string{
	"up":               `up`,
	"probe_success":    `probe_success`,
	"probe_latency_ms": `probe_duration_seconds * 1000`,
	"ssl_days_left":    `(probe_ssl_earliest_cert_expiry - time()) / 86400`,
	"node_cpu_pct":     `100 - (avg by (instance) (irate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)`,
	"node_ram_pct":     `(1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100`,
}

func resolveServiceHTTPURL(override, envKey, fallback string) (string, error) {
	loadDotEnvOnce()
	raw := strings.TrimSpace(override)
	if raw == "" {
		raw = strings.TrimSpace(os.Getenv(envKey))
	}
	if raw == "" {
		raw = fallback
	}
	normalized, err := sanitizeHTTPTarget(raw)
	if err != nil {
		return "", err
	}
	return strings.TrimRight(normalized, "/"), nil
}

func probeHTTPHealth(ctx context.Context, targetURL string) bool {
	client := &http.Client{Timeout: 2500 * time.Millisecond}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return false
	}
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	return resp.StatusCode >= 200 && resp.StatusCode < 300
}

func detectPrometheusStatus(ctx context.Context, promOverride, blackboxOverride string) DirectPrometheusStatus {
	promURL, err := resolveServiceHTTPURL(promOverride, "PROMETHEUS_URL", defaultPrometheusURL)
	if err != nil {
		promURL = defaultPrometheusURL
	}
	blackboxURL, err := resolveServiceHTTPURL(blackboxOverride, "BLACKBOX_EXPORTER_URL", defaultBlackboxExporterURL)
	if err != nil {
		blackboxURL = defaultBlackboxExporterURL
	}

	bin := findExecutable([]string{"prometheus", "prometheus.exe"}, nil)
	st := DirectPrometheusStatus{
		URL:                promURL,
		BinaryPath:         bin,
		BlackboxURL:        blackboxURL,
		InstallHintLinux:   "sudo apt update && sudo apt install -y prometheus prometheus-blackbox-exporter && sudo systemctl enable --now prometheus prometheus-blackbox-exporter",
		InstallHintWindows: "docker run -d -p 9090:9090 --name prometheus prom/prometheus  # o descargar binario oficial desde prometheus.io",
	}
	if bin != "" {
		st.Version = probeBinaryVersion(ctx, bin, "--version")
	}

	st.Reachable = probeHTTPHealth(ctx, promURL+"/-/healthy")
	st.BlackboxReachable = probeHTTPHealth(ctx, blackboxURL+"/-/healthy")
	st.Available = st.Reachable || bin != ""

	if st.Reachable {
		if targets, tErr := fetchPrometheusTargets(ctx, promURL); tErr == nil {
			st.ActiveTargets = len(targets)
			for _, t := range targets {
				if t.Health == "up" {
					st.UpTargets++
				} else if t.Health == "down" {
					st.DownTargets++
				}
			}
		} else {
			st.Error = tErr.Error()
		}
	}
	return st
}

func fetchPrometheusTargets(ctx context.Context, baseURL string) ([]PrometheusTargetItem, error) {
	client := &http.Client{Timeout: 6 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/api/v1/targets?state=active", nil)
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxToolOutputBytes))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("prometheus returned HTTP %d", resp.StatusCode)
	}

	var payload struct {
		Status string `json:"status"`
		Error  string `json:"error"`
		Data   struct {
			ActiveTargets []struct {
				Labels             map[string]string `json:"labels"`
				ScrapeURL          string            `json:"scrapeUrl"`
				LastError          string            `json:"lastError"`
				LastScrape         string            `json:"lastScrape"`
				LastScrapeDuration float64           `json:"lastScrapeDuration"`
				Health             string            `json:"health"`
			} `json:"activeTargets"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("invalid prometheus targets response: %w", err)
	}
	if payload.Status != "success" {
		if payload.Error != "" {
			return nil, fmt.Errorf("prometheus error: %s", payload.Error)
		}
		return nil, fmt.Errorf("prometheus targets query failed")
	}

	out := make([]PrometheusTargetItem, 0, len(payload.Data.ActiveTargets))
	for _, t := range payload.Data.ActiveTargets {
		out = append(out, PrometheusTargetItem{
			Job:                t.Labels["job"],
			Instance:           t.Labels["instance"],
			Health:             strings.ToLower(strings.TrimSpace(t.Health)),
			LastError:          truncateRunes(strings.TrimSpace(t.LastError), 300),
			LastScrape:         t.LastScrape,
			LastScrapeDuration: round1(t.LastScrapeDuration * 1000),
			ScrapeURL:          t.ScrapeURL,
			Labels:             t.Labels,
		})
	}

	sort.SliceStable(out, func(i, j int) bool {
		if (out[i].Health == "down") != (out[j].Health == "down") {
			return out[i].Health == "down"
		}
		if out[i].Job != out[j].Job {
			return out[i].Job < out[j].Job
		}
		return out[i].Instance < out[j].Instance
	})
	return out, nil
}

func runPrometheusInstantQuery(ctx context.Context, baseURL, query string) (string, []PrometheusSeriesItem, error) {
	q := strings.TrimSpace(query)
	if q == "" {
		return "", nil, fmt.Errorf("PromQL query is required")
	}
	if len(q) > 600 {
		return "", nil, fmt.Errorf("PromQL query exceeds maximum length")
	}

	endpoint := baseURL + "/api/v1/query?query=" + url.QueryEscape(q)
	client := &http.Client{Timeout: 8 * time.Second}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", nil, err
	}

	resp, err := client.Do(req)
	if err != nil {
		return "", nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxToolOutputBytes))
	if err != nil {
		return "", nil, err
	}

	var payload struct {
		Status string `json:"status"`
		Error  string `json:"error"`
		Data   struct {
			ResultType string          `json:"resultType"`
			Result     json.RawMessage `json:"result"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return "", nil, fmt.Errorf("invalid prometheus query response: %w", err)
	}
	if payload.Status != "success" {
		if payload.Error != "" {
			return "", nil, fmt.Errorf("%s", payload.Error)
		}
		return "", nil, fmt.Errorf("prometheus query failed (HTTP %d)", resp.StatusCode)
	}

	series := make([]PrometheusSeriesItem, 0)
	switch payload.Data.ResultType {
	case "vector":
		var vec []struct {
			Metric map[string]string `json:"metric"`
			Value  []any             `json:"value"`
		}
		if err := json.Unmarshal(payload.Data.Result, &vec); err != nil {
			return payload.Data.ResultType, nil, err
		}
		for _, item := range vec {
			ts, val, formatted := parsePrometheusSamplePair(item.Value)
			series = append(series, PrometheusSeriesItem{
				Metric:         item.Metric,
				Instance:       item.Metric["instance"],
				Job:            item.Metric["job"],
				Value:          val,
				FormattedValue: formatted,
				Timestamp:      ts,
			})
			if len(series) >= 150 {
				break
			}
		}
	case "scalar":
		var pair []any
		if err := json.Unmarshal(payload.Data.Result, &pair); err == nil {
			ts, val, formatted := parsePrometheusSamplePair(pair)
			series = append(series, PrometheusSeriesItem{
				Metric:         map[string]string{"result": "scalar"},
				Value:          val,
				FormattedValue: formatted,
				Timestamp:      ts,
			})
		}
	}

	return payload.Data.ResultType, series, nil
}

func parsePrometheusSamplePair(pair []any) (float64, float64, string) {
	if len(pair) < 2 {
		return 0, 0, "0"
	}
	ts, _ := pair[0].(float64)
	valStr := fmt.Sprintf("%v", pair[1])
	val, err := strconv.ParseFloat(valStr, 64)
	if err != nil || math.IsNaN(val) || math.IsInf(val, 0) {
		return ts, 0, valStr
	}
	if val == math.Trunc(val) {
		return ts, val, fmt.Sprintf("%.0f", val)
	}
	return ts, val, fmt.Sprintf("%.2f", val)
}

func parseBlackboxPrometheusMetrics(raw []byte) map[string]float64 {
	metrics := make(map[string]float64)
	scanner := bufio.NewScanner(bytes.NewReader(raw))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		key := fields[0]
		// Keep simple gauge names cleanly
		if idx := strings.IndexByte(key, '{'); idx != -1 {
			continue
		}
		if val, err := strconv.ParseFloat(fields[1], 64); err == nil && !math.IsNaN(val) && !math.IsInf(val, 0) {
			metrics[key] = val
		}
	}
	return metrics
}

func registerPrometheusRoutes(e *core.ServeEvent) {
	// 1. Overview & targets table
	e.Router.POST("/api/cejjas/tools/prometheus/overview", func(re *core.RequestEvent) error {
		if _, _, _, ok := requireTechnicalRoleGuard(e.App, re); !ok {
			return nil
		}

		body, _ := io.ReadAll(io.LimitReader(re.Request.Body, 8*1024))
		var req PrometheusOverviewRequest
		if len(bytes.TrimSpace(body)) > 0 {
			_ = json.Unmarshal(body, &req)
		}

		promURL, err := resolveServiceHTTPURL(req.PrometheusURL, "PROMETHEUS_URL", defaultPrometheusURL)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid prometheus_url: " + err.Error()})
		}
		blackboxURL, err := resolveServiceHTTPURL(req.BlackboxURL, "BLACKBOX_EXPORTER_URL", defaultBlackboxExporterURL)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid blackbox_url: " + err.Error()})
		}

		start := time.Now()
		ctx, cancel := context.WithTimeout(re.Request.Context(), 8*time.Second)
		defer cancel()

		resp := PrometheusOverviewResponse{
			Tool:              directToolPrometheus,
			PrometheusURL:     promURL,
			Reachable:         probeHTTPHealth(ctx, promURL+"/-/healthy"),
			BlackboxURL:       blackboxURL,
			BlackboxReachable: probeHTTPHealth(ctx, blackboxURL+"/-/healthy"),
			Targets:           []PrometheusTargetItem{},
			CheckedAt:         time.Now().UTC().Format(time.RFC3339),
		}

		if resp.Reachable {
			targets, tErr := fetchPrometheusTargets(ctx, promURL)
			if tErr != nil {
				resp.Error = tErr.Error()
			} else {
				resp.Targets = targets
				resp.ActiveTargets = len(targets)
				for _, t := range targets {
					if t.Health == "up" {
						resp.UpTargets++
					} else if t.Health == "down" {
						resp.DownTargets++
					}
				}
			}
		} else {
			resp.Error = fmt.Sprintf("Prometheus no responde en %s", promURL)
		}
		resp.DurationMs = time.Since(start).Milliseconds()

		return re.JSON(http.StatusOK, resp)
	}).Bind(apis.RequireAuth())

	// 2. Instant read-only PromQL query (presets or custom)
	e.Router.POST("/api/cejjas/tools/prometheus/query", func(re *core.RequestEvent) error {
		actorID, actorEmail, actorRole, ok := requireTechnicalRoleGuard(e.App, re)
		if !ok {
			return nil
		}

		body, err := io.ReadAll(io.LimitReader(re.Request.Body, 16*1024))
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "failed to read request body"})
		}

		var req PrometheusQueryRequest
		if err := json.Unmarshal(body, &req); err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid JSON payload"})
		}

		promURL, err := resolveServiceHTTPURL(req.PrometheusURL, "PROMETHEUS_URL", defaultPrometheusURL)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid prometheus_url: " + err.Error()})
		}

		preset := strings.ToLower(strings.TrimSpace(req.Preset))
		query := strings.TrimSpace(req.Query)
		if preset != "" && preset != "custom" {
			presetExpr, exists := prometheusPresetQueries[preset]
			if !exists {
				return re.JSON(http.StatusBadRequest, map[string]any{"error": "unknown preset query"})
			}
			query = presetExpr
		} else {
			preset = "custom"
		}
		if query == "" {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "PromQL query is required"})
		}

		start := time.Now()
		ctx, cancel := context.WithTimeout(re.Request.Context(), 10*time.Second)
		defer cancel()

		resType, series, qErr := runPrometheusInstantQuery(ctx, promURL, query)
		durationMs := time.Since(start).Milliseconds()

		resp := PrometheusQueryResponse{
			Tool:          directToolPrometheus,
			PrometheusURL: promURL,
			Preset:        preset,
			Query:         query,
			ResultType:    resType,
			Series:        series,
			SeriesCount:   len(series),
			DurationMs:    durationMs,
			ExecutedAt:    time.Now().UTC().Format(time.RFC3339),
		}

		if qErr != nil {
			resp.Status = "error"
			resp.Error = qErr.Error()
			resp.Summary = "Error en consulta Prometheus: " + resp.Error
			return re.JSON(http.StatusOK, resp)
		}

		resp.Status = "ok"
		downCount := 0
		if preset == "up" || preset == "probe_success" {
			for _, s := range series {
				if s.Value == 0 {
					downCount++
				}
			}
			if downCount > 0 {
				resp.Status = "warning"
			}
		}
		resp.Summary = fmt.Sprintf("Prometheus (%s) devolvió %d serie(s) para `%s`.", preset, len(series), truncateRunes(query, 80))

		if req.SaveHistory {
			resp.RunID = saveDirectToolRun(e.App, directToolPrometheus, promURL, "Prometheus Query", preset, resp.Status, durationMs, resp.Summary, len(series), downCount, resp, actorEmail)
		}
		recordSecurityAuditEvent(e.App, "direct_tool_prometheus", "info", actorID, actorEmail, actorRole, "", "/api/cejjas/tools/prometheus/query", re.RealIP(), fmt.Sprintf("prometheus preset=%s series=%d", preset, len(series)))

		return re.JSON(http.StatusOK, resp)
	}).Bind(apis.RequireAuth())

	// 3. Direct Blackbox Exporter probe (checks an endpoint immediately via :9115/probe)
	e.Router.POST("/api/cejjas/tools/prometheus/blackbox-probe", func(re *core.RequestEvent) error {
		actorID, actorEmail, actorRole, ok := requireTechnicalRoleGuard(e.App, re)
		if !ok {
			return nil
		}

		body, err := io.ReadAll(io.LimitReader(re.Request.Body, 16*1024))
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "failed to read request body"})
		}

		var req BlackboxProbeRequest
		if err := json.Unmarshal(body, &req); err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid JSON payload"})
		}

		blackboxURL, err := resolveServiceHTTPURL(req.BlackboxURL, "BLACKBOX_EXPORTER_URL", defaultBlackboxExporterURL)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid blackbox_url: " + err.Error()})
		}

		module := strings.ToLower(strings.TrimSpace(req.Module))
		if module == "" {
			module = "http_2xx"
		}
		var target string
		switch module {
		case "http_2xx":
			target, err = sanitizeHTTPTarget(req.Target)
		case "tcp_connect":
			raw := strings.TrimSpace(req.Target)
			if host, portStr, splitErr := net.SplitHostPort(raw); splitErr == nil {
				cleanHost, hErr := sanitizeHostTarget(host)
				pNum, pErr := strconv.Atoi(portStr)
				if hErr != nil || pErr != nil || pNum < 1 || pNum > 65535 {
					err = fmt.Errorf("invalid tcp target (expected host:port)")
				} else {
					target = net.JoinHostPort(cleanHost, strconv.Itoa(pNum))
				}
			} else {
				target, err = sanitizeHostTarget(raw)
			}
		case "icmp":
			target, err = sanitizeHostTarget(req.Target)
		default:
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "unsupported blackbox module (expected http_2xx, tcp_connect, or icmp)"})
		}
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": err.Error()})
		}

		ctx, cancel := context.WithTimeout(re.Request.Context(), 12*time.Second)
		defer cancel()

		probeEndpoint := fmt.Sprintf("%s/probe?target=%s&module=%s", blackboxURL, url.QueryEscape(target), url.QueryEscape(module))
		client := &http.Client{Timeout: 10 * time.Second}
		httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, probeEndpoint, nil)
		if err != nil {
			return re.JSON(http.StatusInternalServerError, map[string]any{"error": err.Error()})
		}

		httpResp, err := client.Do(httpReq)
		if err != nil {
			return re.JSON(http.StatusOK, BlackboxProbeResponse{
				Tool:        directToolPrometheus,
				BlackboxURL: blackboxURL,
				Target:      target,
				TargetLabel: truncateRunes(strings.TrimSpace(req.TargetLabel), 160),
				Module:      module,
				Status:      "error",
				Error:       fmt.Sprintf("Blackbox Exporter no responde en %s: %v", blackboxURL, err),
				Summary:     "No se pudo contactar Blackbox Exporter.",
				ExecutedAt:  time.Now().UTC().Format(time.RFC3339),
			})
		}
		defer httpResp.Body.Close()

		rawBody, _ := io.ReadAll(io.LimitReader(httpResp.Body, 512*1024))
		metrics := parseBlackboxPrometheusMetrics(rawBody)

		success := metrics["probe_success"] == 1
		durMs := round1(metrics["probe_duration_seconds"] * 1000)
		httpCode := int(metrics["probe_http_status_code"])
		ipProto := int(metrics["probe_ip_protocol"])

		var sslDaysPtr *float64
		if exp, ok := metrics["probe_ssl_earliest_cert_expiry"]; ok && exp > 0 {
			days := round1((exp - float64(time.Now().Unix())) / 86400.0)
			sslDaysPtr = &days
		}

		status := "ok"
		highRisk := 0
		if !success {
			status = "warning"
			highRisk = 1
		}

		summary := fmt.Sprintf("Blackbox (%s) sobre %s: %s (%.1f ms)", module, target, map[bool]string{true: "OK", false: "FALLO"}[success], durMs)
		if httpCode > 0 {
			summary += fmt.Sprintf(" · HTTP %d", httpCode)
		}
		if sslDaysPtr != nil {
			summary += fmt.Sprintf(" · SSL %.1f días", *sslDaysPtr)
		}

		out := BlackboxProbeResponse{
			Tool:           directToolPrometheus,
			BlackboxURL:    blackboxURL,
			Target:         target,
			TargetLabel:    truncateRunes(strings.TrimSpace(req.TargetLabel), 160),
			Module:         module,
			Status:         status,
			Success:        success,
			DurationMs:     durMs,
			HTTPStatusCode: httpCode,
			SSLDaysLeft:    sslDaysPtr,
			IPProtocol:     ipProto,
			Metrics:        metrics,
			Summary:        summary,
			ExecutedAt:     time.Now().UTC().Format(time.RFC3339),
		}

		out.RunID = saveDirectToolRun(e.App, directToolPrometheus, target, out.TargetLabel, "blackbox:"+module, status, int64(durMs), summary, 1, highRisk, out, actorEmail)
		recordSecurityAuditEvent(e.App, "direct_tool_blackbox", "info", actorID, actorEmail, actorRole, "", "/api/cejjas/tools/prometheus/blackbox-probe", re.RealIP(), fmt.Sprintf("blackbox module=%s target=%s success=%v", module, target, success))

		return re.JSON(http.StatusOK, out)
	}).Bind(apis.RequireAuth())
}
