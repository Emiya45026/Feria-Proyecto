// CEJJAS Monitor — Proxy HTTP hacia el motor de sondas
// Autor: Cesar Valenzuela
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func registerCejjasRoutes(e *core.ServeEvent, engineURL string) {
	baseEngineURL := strings.TrimRight(engineURL, "/")
	healthClient := &http.Client{Timeout: 2 * time.Second}
	probeClient := &http.Client{Timeout: 25 * time.Second}

	e.Router.GET("/api/cejjas/health", func(re *core.RequestEvent) error {
		engineOnline := false
		resp, err := healthClient.Get(baseEngineURL + "/health")
		if err == nil {
			_ = resp.Body.Close()
			engineOnline = true
		}

		return re.JSON(http.StatusOK, map[string]any{
			"status":        "ok",
			"product":       "ViperIDS",
			"author":        "Cesar Valenzuela",
			"engine_url":    baseEngineURL,
			"engine_online": engineOnline,
			"version":       "1.0.0",
		})
	})

	registerCejjasAIRoutes(e)
	registerCejjasDirectToolRoutes(e)

	e.Router.GET("/api/cejjas/client-info", func(re *core.RequestEvent) error {
		if _, _, _, ok := requireActiveUserAuth(e.App, re); !ok {
			return nil
		}
		clientIP := strings.TrimSpace(re.RealIP())
		if clientIP == "" {
			if host, _, err := net.SplitHostPort(re.Request.RemoteAddr); err == nil {
				clientIP = host
			} else {
				clientIP = re.Request.RemoteAddr
			}
		}
		clientIP = strings.TrimPrefix(clientIP, "::ffff:")
		if clientIP == "::1" {
			clientIP = "127.0.0.1"
		}

		hostname := ""
		if parsed := net.ParseIP(clientIP); parsed != nil && !parsed.IsLoopback() {
			ctx, cancel := context.WithTimeout(re.Request.Context(), 800*time.Millisecond)
			if names, err := net.DefaultResolver.LookupAddr(ctx, clientIP); err == nil && len(names) > 0 {
				hostname = strings.TrimSuffix(names[0], ".")
			}
			cancel()
		}

		isLocalOrDocker := false
		if parsed := net.ParseIP(clientIP); parsed != nil {
			if parsed.IsLoopback() || strings.HasPrefix(clientIP, "172.") || strings.HasPrefix(clientIP, "192.168.65.") {
				isLocalOrDocker = true
			}
		}

		return re.JSON(http.StatusOK, map[string]any{
			"ip_address":         clientIP,
			"hostname":           hostname,
			"user_agent":         re.Request.UserAgent(),
			"is_local_or_docker": isLocalOrDocker,
		})
	}).Bind(apis.RequireAuth())

	e.Router.POST("/api/cejjas/probe", func(re *core.RequestEvent) error {
		if _, _, _, ok := requireTechnicalRoleGuard(e.App, re); !ok {
			return nil
		}
		body, err := io.ReadAll(io.LimitReader(re.Request.Body, 64*1024))
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{
				"success": false,
				"error":   "failed to read probe payload",
			})
		}

		req, err := http.NewRequestWithContext(
			re.Request.Context(),
			http.MethodPost,
			baseEngineURL+"/operation",
			bytes.NewReader(body),
		)
		if err != nil {
			return re.JSON(http.StatusInternalServerError, map[string]any{
				"success": false,
				"error":   err.Error(),
			})
		}
		req.Header.Set("Content-Type", "application/json")
		if engineTok := strings.TrimSpace(os.Getenv("CEJJAS_ENGINE_TOKEN")); engineTok != "" {
			req.Header.Set("X-CEJJAS-Engine-Token", engineTok)
		}

		resp, err := probeClient.Do(req)
		if err != nil {
			return re.JSON(http.StatusBadGateway, map[string]any{
				"success":       false,
				"engine_online": false,
				"error":         "probe engine unreachable: " + err.Error(),
			})
		}
		defer resp.Body.Close()

		respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1024*1024))
		if err != nil {
			return re.JSON(http.StatusBadGateway, map[string]any{
				"success": false,
				"error":   "failed to read probe engine response",
			})
		}

		var decoded any
		if err := json.Unmarshal(respBytes, &decoded); err != nil {
			return re.JSON(resp.StatusCode, map[string]any{
				"success": resp.StatusCode >= 200 && resp.StatusCode < 300,
				"raw":     string(respBytes),
			})
		}

		return re.JSON(resp.StatusCode, decoded)
	}).Bind(apis.RequireAuth())

	// Safe minimized public endpoint for /public/:slug status pages (omits internal hosts/IPs/tokens).
	e.Router.GET("/api/cejjas/public-status/{slug}", func(re *core.RequestEvent) error {
		slug := strings.TrimSpace(re.Request.PathValue("slug"))
		if slug == "" || len(slug) > 120 {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid slug"})
		}

		pages, err := e.App.FindRecordsByFilter(
			"operational_page",
			"slug = {:slug} && is_public = 'true'",
			"",
			1,
			0,
			dbx.Params{"slug": slug},
		)
		if err != nil || len(pages) == 0 {
			return re.JSON(http.StatusNotFound, map[string]any{"error": "status page not found or not public"})
		}
		pageRec := pages[0]

		components, _ := e.App.FindRecordsByFilter(
			"status_page_components",
			"operational_status_id = {:pid}",
			"display_order",
			100,
			0,
			dbx.Params{"pid": pageRec.Id},
		)

		componentItems := make([]map[string]any, 0, len(components))
		serviceIDs := make([]string, 0, len(components))
		seenSvc := map[string]bool{}
		for _, c := range components {
			svcID := strings.TrimSpace(c.GetString("service_id"))
			componentItems = append(componentItems, map[string]any{
				"id":                    c.Id,
				"operational_status_id": c.GetString("operational_status_id"),
				"name":                  c.GetString("name"),
				"description":           c.GetString("description"),
				"service_id":            svcID,
				"server_id":             c.GetString("server_id"),
				"display_order":         c.GetInt("display_order"),
				"created":               c.GetString("created"),
				"updated":               c.GetString("updated"),
			})
			if svcID != "" && !seenSvc[svcID] {
				seenSvc[svcID] = true
				serviceIDs = append(serviceIDs, svcID)
			}
		}

		publicServices := make([]map[string]any, 0, len(serviceIDs))
		uptimeByService := make(map[string][]map[string]any, len(serviceIDs))
		for _, svcID := range serviceIDs {
			svc, findErr := e.App.FindRecordById("services", svcID)
			if findErr != nil || svc == nil {
				continue
			}
			// Minimized projection: never expose internal host, URL, IP, or port on public status pages.
			publicServices = append(publicServices, map[string]any{
				"id":           svc.Id,
				"name":         svc.GetString("name"),
				"type":         svc.GetString("service_type"),
				"status":       svc.GetString("status"),
				"uptime":       svc.GetFloat("uptime"),
				"responseTime": svc.GetFloat("response_time"),
				"lastChecked":  svc.GetString("last_checked"),
			})

			histRecs, _ := e.App.FindRecordsByFilter(
				"uptime_data",
				"service_id = {:sid}",
				"-timestamp",
				90,
				0,
				dbx.Params{"sid": svcID},
			)
			pts := make([]map[string]any, 0, len(histRecs))
			for _, u := range histRecs {
				pts = append(pts, map[string]any{
					"id":           u.Id,
					"service_id":   svcID,
					"status":       u.GetString("status"),
					"responseTime": u.GetFloat("response_time"),
					"timestamp":    u.GetString("timestamp"),
				})
			}
			uptimeByService[svcID] = pts
		}

		return re.JSON(http.StatusOK, map[string]any{
			"page": map[string]any{
				"id":                pageRec.Id,
				"title":             pageRec.GetString("title"),
				"description":       pageRec.GetString("description"),
				"slug":              pageRec.GetString("slug"),
				"theme":             pageRec.GetString("theme"),
				"status":            pageRec.GetString("status"),
				"is_public":         pageRec.GetString("is_public"),
				"logo_url":          pageRec.GetString("logo_url"),
				"custom_domain":     pageRec.GetString("custom_domain"),
				"page_style":        pageRec.GetString("page_style"),
				"custom_css":        pageRec.GetString("custom_css"),
				"created":           pageRec.GetString("created"),
				"updated":           pageRec.GetString("updated"),
			},
			"components":  componentItems,
			"services":    publicServices,
			"uptime_data": uptimeByService,
		})
	})
}
