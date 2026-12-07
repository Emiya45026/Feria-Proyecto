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
	"strings"
	"time"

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
			"product":       "CEJJAS Monitor",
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
}
