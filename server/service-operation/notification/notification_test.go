package notification

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestSeverityAndAlertLineParsing(t *testing.T) {
	cases := []struct {
		msg  string
		want string
	}{
		{"🔴 Server prod-01 is DOWN", "critical"},
		{"⚠️ SSL Expiring Soon", "warning"},
		{"🟠 Scheduled Maintenance window", "maintenance"},
		{"✅ Service API is UP", "success"},
		{"Informational status note", "info"},
	}
	for _, tc := range cases {
		if got := severityOf(tc.msg); got != tc.want {
			t.Fatalf("severityOf(%q) = %q, want %q", tc.msg, got, tc.want)
		}
	}

	title, lines := splitAlertLines("Header Line\n• Host: 10.0.0.1\n- Status: UP\n")
	if title != "Header Line" || len(lines) != 2 {
		t.Fatalf("unexpected splitAlertLines output: title=%q lines=%v", title, lines)
	}
	if k, v, ok := splitKeyValueLine(lines[0]); !ok || k != "Host" || v != "10.0.0.1" {
		t.Fatalf("unexpected key/value parse: %q %q %v", k, v, ok)
	}
}

func TestWebhookAndChatChannels(t *testing.T) {
	var received []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		received = append(received, r.Method+":"+r.URL.Path)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":42,"ok":true,"status":1}`))
	}))
	defer srv.Close()

	cfg := &AlertConfiguration{
		DiscordWebhookURL:    srv.URL + "/discord",
		SlackWebhookURL:      srv.URL + "/slack",
		GoogleChatWebhookURL: srv.URL + "/gchat",
		WebhookURL:           srv.URL + "/hook",
		NotifyName:           "CEJJAS",
		SignalNumber:         "+521234567890",
		SignalAPIEndpoint:    srv.URL + "/signal",
		MatrixHomeserver:     srv.URL,
		MatrixRoomID:         "!room:example.com",
		MatrixAccessToken:    "tok",
		ServerURL:            srv.URL,
		APIToken:             "app-token",
		NtfyEndpoint:         srv.URL + "/ntfy",
	}

	msg := "🔴 Alert Title\n• Host: api.cejjas.local\n• Status: DOWN"
	for name, fn := range map[string]NotifierFunc{
		"discord":     sendDiscord,
		"slack":       sendSlack,
		"google_chat": sendGoogleChat,
		"webhook":     sendWebhook,
		"signal":      sendSignal,
		"matrix":      sendMatrix,
		"gotify":      sendGotify,
		"ntfy":        sendNtfy,
	} {
		if err := fn(cfg, msg); err != nil {
			t.Fatalf("%s failed: %v", name, err)
		}
	}

	// Custom webhook JSON template check
	cfg.WebhookPayloadTemplate = `{"text":"{{.message}}","source":"{{.notify_name}}"}`
	if err := sendWebhook(cfg, "hello"); err != nil {
		t.Fatalf("custom webhook failed: %v", err)
	}

	if len(received) != 9 {
		t.Fatalf("expected 9 HTTP calls, got %d (%v)", len(received), received)
	}
}

func TestEmailAndPlaceholders(t *testing.T) {
	payload := &NotificationPayload{
		ServiceName:  "edge-gw",
		Status:       "down",
		Host:         "10.0.0.8",
		Port:         443,
		ResponseTime: 120,
		Timestamp:    time.Date(2026, 11, 15, 18, 0, 0, 0, time.UTC),
		CPUUsage:     "94%",
	}
	msg := replaceCommonPlaceholders("${service_name} (${host}:${port}) ${status} ${response_time} CPU=${cpu_usage}", payload)
	if !strings.Contains(msg, "edge-gw (10.0.0.8:443) DOWN 120ms CPU=94%") {
		t.Fatalf("unexpected placeholder expansion: %q", msg)
	}

	subj := createEmailSubject("CEJJAS Monitor", "critical")
	if !strings.Contains(subj, "CEJJAS Monitor") || !strings.Contains(subj, "CRITICAL") {
		t.Fatalf("unexpected subject: %q", subj)
	}
	htmlBody := createHTMLEmailBody("Service: API\nStatus: DOWN", "critical")
	if !strings.Contains(htmlBody, "CEJJAS Monitor") || !strings.Contains(htmlBody, "<strong>Service:</strong>") {
		t.Fatalf("unexpected HTML email body")
	}
}
