package notification

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"service-operation/pocketbase"
)

var notifyHTTPClient = &http.Client{Timeout: 10 * time.Second}

// sendHTTPRequest executes an HTTP call with shared timeouts and optional JSON response decoding.
func sendHTTPRequest(method, targetURL, contentType string, headers map[string]string, body []byte, decodeTarget any) (int, []byte, error) {
	req, err := http.NewRequest(method, targetURL, bytes.NewReader(body))
	if err != nil {
		return 0, nil, err
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}

	resp, err := notifyHTTPClient.Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return resp.StatusCode, nil, err
	}

	if decodeTarget != nil && len(respBody) > 0 {
		if err := json.Unmarshal(respBody, decodeTarget); err != nil {
			if resp.StatusCode >= 200 && resp.StatusCode < 300 {
				return resp.StatusCode, respBody, err
			}
		}
	}

	return resp.StatusCode, respBody, nil
}

// postJSON marshals payload as JSON and sends an HTTP POST request.
func postJSON(targetURL string, payload any, decodeTarget any) (int, []byte, error) {
	data, err := json.Marshal(payload)
	if err != nil {
		return 0, nil, err
	}
	return sendHTTPRequest(http.MethodPost, targetURL, "application/json", nil, data, decodeTarget)
}

func severityOf(message string) string {
	lower := strings.ToLower(message)
	switch {
	case strings.Contains(lower, "down"),
		strings.Contains(lower, "failed"),
		strings.Contains(lower, "error"),
		strings.Contains(lower, "expired"),
		strings.Contains(lower, "critical"),
		strings.Contains(lower, "🔴"),
		strings.Contains(lower, "🚨"):
		return "critical"
	case strings.Contains(lower, "expiring_soon"),
		strings.Contains(lower, "expiring soon"),
		strings.Contains(lower, "expiring"),
		strings.Contains(lower, "warning"),
		strings.Contains(lower, "incident"),
		strings.Contains(lower, "🟡"),
		strings.Contains(lower, "⚠️"):
		return "warning"
	case strings.Contains(lower, "maintenance"),
		strings.Contains(lower, "paused"),
		strings.Contains(lower, "🟠"):
		return "maintenance"
	case strings.Contains(lower, "up"),
		strings.Contains(lower, "resolved"),
		strings.Contains(lower, "restored"),
		strings.Contains(lower, "success"),
		strings.Contains(lower, "valid"),
		strings.Contains(lower, "🟢"),
		strings.Contains(lower, "✅"):
		return "success"
	default:
		return "info"
	}
}

func splitAlertLines(message string) (string, []string) {
	lines := strings.Split(strings.TrimSpace(message), "\n")
	if len(lines) == 0 {
		return message, nil
	}
	title := strings.TrimSpace(lines[0])
	var details []string
	for _, raw := range lines[1:] {
		line := strings.TrimSpace(raw)
		if line != "" {
			details = append(details, line)
		}
	}
	return title, details
}

func stripBullet(line string) string {
	cleaned := strings.TrimSpace(line)
	for _, prefix := range []string{"•", "-", "*"} {
		cleaned = strings.TrimPrefix(cleaned, prefix)
	}
	return strings.TrimSpace(cleaned)
}

func splitKeyValueLine(line string) (string, string, bool) {
	cleaned := stripBullet(line)
	parts := strings.SplitN(cleaned, ":", 2)
	if len(parts) != 2 {
		return "", cleaned, false
	}
	k := strings.TrimSpace(parts[0])
	v := strings.TrimSpace(parts[1])
	if k == "" || v == "" {
		return "", cleaned, false
	}
	return k, v, true
}

func safeStr(value string) string {
	if value == "" {
		return "N/A"
	}
	return value
}

func parseNotificationIDs(notificationID string) []string {
	if notificationID == "" {
		return nil
	}
	parts := strings.Split(notificationID, ",")
	ids := make([]string, 0, len(parts))
	for _, raw := range parts {
		if clean := strings.TrimSpace(raw); clean != "" {
			ids = append(ids, clean)
		}
	}
	return ids
}

func fetchPocketBaseRecord[T any](pbClient *pocketbase.PocketBaseClient, collection, recordID string) (*T, error) {
	url := fmt.Sprintf("%s/api/collections/%s/records/%s", pbClient.GetBaseURL(), collection, recordID)
	resp, err := pbClient.GetHTTPClient().Get(url)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("failed to fetch %s/%s, status: %d", collection, recordID, resp.StatusCode)
	}
	var out T
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, err
	}
	return &out, nil
}

func getAlertConfiguration(pbClient *pocketbase.PocketBaseClient, notificationID string) (*AlertConfiguration, error) {
	return fetchPocketBaseRecord[AlertConfiguration](pbClient, "alert_configurations", notificationID)
}

func getNotificationTemplate(pbClient *pocketbase.PocketBaseClient, templateID string) (*ServerNotificationTemplate, error) {
	return fetchPocketBaseRecord[ServerNotificationTemplate](pbClient, "server_notification_templates", templateID)
}

func getServiceNotificationTemplate(pbClient *pocketbase.PocketBaseClient, templateID string) (*ServiceNotificationTemplate, error) {
	return fetchPocketBaseRecord[ServiceNotificationTemplate](pbClient, "service_notification_templates", templateID)
}

func dispatchToChannels(pbClient *pocketbase.PocketBaseClient, services map[string]NotificationService, notificationID string, buildMessage func() string) error {
	ids := parseNotificationIDs(notificationID)
	if len(ids) == 0 {
		return fmt.Errorf("notification ID is required")
	}

	var errs []string
	successCount := 0
	var cachedMessage string

	for _, id := range ids {
		cfg, err := getAlertConfiguration(pbClient, id)
		if err != nil {
			errs = append(errs, fmt.Sprintf("config %s: %v", id, err))
			continue
		}

		enabled, err := strconv.ParseBool(cfg.Enabled)
		if err != nil || !enabled {
			continue
		}

		service, ok := services[cfg.NotificationType]
		if !ok {
			errs = append(errs, fmt.Sprintf("unsupported notification type for %s: %s", id, cfg.NotificationType))
			continue
		}

		if cachedMessage == "" {
			cachedMessage = buildMessage()
		}

		if err := service.SendNotification(cfg, cachedMessage); err != nil {
			errs = append(errs, fmt.Sprintf("%s (%s): %v", cfg.NotificationType, id, err))
			continue
		}
		successCount++
	}

	if len(errs) > 0 && successCount == 0 {
		return fmt.Errorf("all notifications failed: %v", errs)
	}
	return nil
}

func replaceCommonPlaceholders(message string, payload *NotificationPayload) string {
	port := "N/A"
	if payload.Port > 0 {
		port = fmt.Sprintf("%d", payload.Port)
	}
	responseTime := "N/A"
	if payload.ResponseTime > 0 {
		responseTime = fmt.Sprintf("%dms", payload.ResponseTime)
	}
	uptime := "N/A"
	if payload.Uptime > 0 {
		uptime = fmt.Sprintf("%d%%", payload.Uptime)
	}

	replacer := strings.NewReplacer(
		"${service_name}", payload.ServiceName,
		"${server_name}", payload.ServiceName,
		"${status}", strings.ToUpper(payload.Status),
		"${host}", safeStr(payload.Host),
		"${ip}", safeStr(payload.Host),
		"${ip_address}", safeStr(payload.Host),
		"${hostname}", safeStr(payload.Hostname),
		"${port}", port,
		"${response_time}", responseTime,
		"${timestamp}", payload.Timestamp.Format("2006-01-02 15:04:05"),
		"${time}", payload.Timestamp.Format("2006-01-02 15:04:05"),
		"${date}", payload.Timestamp.Format("2006-01-02"),
		"${service_type}", safeStr(payload.ServiceType),
		"${error}", payload.ErrorMessage,
		"${error_message}", payload.ErrorMessage,
		"${url}", safeStr(payload.URL),
		"${domain}", safeStr(payload.Domain),
		"${region_name}", safeStr(payload.RegionName),
		"${agent_id}", safeStr(payload.AgentID),
		"${uptime}", uptime,
		"${cpu_usage}", safeStr(payload.CPUUsage),
		"${ram_usage}", safeStr(payload.RAMUsage),
		"${disk_usage}", safeStr(payload.DiskUsage),
		"${network_usage}", safeStr(payload.NetworkUsage),
		"${cpu_temp}", safeStr(payload.CPUTemp),
		"${disk_io}", safeStr(payload.DiskIO),
		"${threshold}", safeStr(payload.Threshold),
		"${certificate_name}", safeStr(payload.CertificateName),
		"${expiry_date}", safeStr(payload.ExpiryDate),
		"${days_left}", safeStr(payload.DaysLeft),
		"${issuer_cn}", safeStr(payload.IssuerCN),
		"${serial_number}", safeStr(payload.SerialNumber),
	)
	out := replacer.Replace(message)
	if payload.Message != "" {
		out = strings.ReplaceAll(out, "${message}", payload.Message)
	}
	return out
}
