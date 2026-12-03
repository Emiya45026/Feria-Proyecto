package notification

import (
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

func sendTelegram(config *AlertConfiguration, message string) error {
	if config.BotToken == "" || config.TelegramChatID == "" {
		return fmt.Errorf("telegram bot token and chat ID are required")
	}

	endpoint := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", config.BotToken)
	var result NotificationResponse
	_, _, err := postJSON(endpoint, map[string]string{
		"chat_id": config.TelegramChatID,
		"text":    message,
	}, &result)
	if err != nil {
		return err
	}
	if !result.OK {
		return fmt.Errorf("telegram API error: %s", result.Description)
	}
	return nil
}

func sendSignal(config *AlertConfiguration, message string) error {
	if config.SignalNumber == "" {
		return fmt.Errorf("signal phone number is required")
	}
	if config.SignalAPIEndpoint == "" {
		return fmt.Errorf("signal API endpoint is required")
	}

	status, body, err := postJSON(config.SignalAPIEndpoint, map[string]any{
		"number":     config.SignalNumber,
		"recipients": []string{config.SignalNumber},
		"message":    message,
	}, nil)
	if err != nil {
		return fmt.Errorf("failed to send signal request: %w", err)
	}
	if status != http.StatusOK && status != http.StatusCreated {
		var errResp map[string]any
		if jsonErr := json.Unmarshal(body, &errResp); jsonErr == nil {
			return fmt.Errorf("signal API error (status %d): %v", status, errResp)
		}
		return fmt.Errorf("signal API returned status %d", status)
	}
	return nil
}

func sendMatrix(config *AlertConfiguration, message string) error {
	if config.MatrixHomeserver == "" || config.MatrixRoomID == "" || config.MatrixAccessToken == "" {
		return fmt.Errorf("matrix homeserver, room ID and access token are required")
	}

	apiURL := fmt.Sprintf("%s/_matrix/client/v3/rooms/%s/send/m.room.message/%d",
		strings.TrimRight(config.MatrixHomeserver, "/"),
		url.PathEscape(config.MatrixRoomID),
		time.Now().UnixNano(),
	)

	data, err := json.Marshal(map[string]string{
		"msgtype":        "m.text",
		"body":           message,
		"format":         "org.matrix.custom.html",
		"formatted_body": buildMatrixHTML(message),
	})
	if err != nil {
		return fmt.Errorf("matrix: failed to marshal payload: %w", err)
	}

	headers := map[string]string{"Authorization": "Bearer " + config.MatrixAccessToken}
	status, _, err := sendHTTPRequest(http.MethodPut, apiURL, "application/json", headers, data, nil)
	if err != nil {
		return fmt.Errorf("matrix: HTTP request failed: %w", err)
	}
	if status < 200 || status >= 300 {
		return fmt.Errorf("matrix: API returned status %d", status)
	}
	return nil
}

func buildMatrixHTML(plainText string) string {
	title, lines := splitAlertLines(plainText)
	colorMap := map[string]string{
		"critical":    "#E74C3C",
		"warning":     "#F39C12",
		"maintenance": "#E67E22",
		"success":     "#2ECC71",
		"info":        "#3498DB",
	}

	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("<p><strong><font color=%q>%s</font></strong></p>", colorMap[severityOf(title)], html.EscapeString(title)))
	if len(lines) > 0 {
		sb.WriteString("<ul>")
		for _, line := range lines {
			if cleaned := stripBullet(line); cleaned != "" {
				sb.WriteString("<li>" + html.EscapeString(cleaned) + "</li>")
			}
		}
		sb.WriteString("</ul>")
	}
	sb.WriteString("<p><em>Alerta del Sistema CEJJAS Monitor</em></p>")
	return sb.String()
}

func sendGotify(config *AlertConfiguration, message string) error {
	if config.APIToken == "" || config.ServerURL == "" {
		return fmt.Errorf("Gotify API token and server URL are required")
	}

	apiURL := strings.TrimRight(config.ServerURL, "/") + "/message?token=" + config.APIToken
	var resp struct {
		ID int `json:"id"`
	}
	status, _, err := postJSON(apiURL, map[string]any{
		"message":  message,
		"title":    config.NotifyName,
		"priority": 5,
	}, &resp)
	if err != nil {
		return err
	}
	if status < 200 || status >= 300 {
		return fmt.Errorf("Gotify API error: HTTP %d", status)
	}
	if resp.ID == 0 {
		return fmt.Errorf("Gotify API error: message not created")
	}
	return nil
}

func sendNtfy(config *AlertConfiguration, message string) error {
	if config.NtfyEndpoint == "" {
		return fmt.Errorf("ntfy endpoint is required")
	}

	headers := map[string]string{
		"Title":    "Alerta CEJJAS Monitor",
		"Tags":     "monitoring",
		"Priority": "default",
	}
	if config.APIToken != "" {
		headers["Authorization"] = "Bearer " + config.APIToken
	}

	status, _, err := sendHTTPRequest(http.MethodPost, config.NtfyEndpoint, "text/plain; charset=utf-8", headers, []byte(message), nil)
	if err != nil {
		return fmt.Errorf("failed to send NTFY notification: %w", err)
	}
	if status < 200 || status >= 300 {
		return fmt.Errorf("ntfy API error, status: %d", status)
	}
	return nil
}

func sendPushover(config *AlertConfiguration, message string) error {
	if config.APIToken == "" || config.UserKey == "" {
		return fmt.Errorf("Pushover API token and user key are required")
	}

	var resp struct {
		Status int      `json:"status"`
		Errors []string `json:"errors"`
	}
	_, _, err := postJSON("https://api.pushover.net/1/messages.json", map[string]string{
		"token":   config.APIToken,
		"user":    config.UserKey,
		"message": message,
		"title":   config.NotifyName,
	}, &resp)
	if err != nil {
		return err
	}
	if resp.Status != 1 {
		errText := "Unknown error"
		if len(resp.Errors) > 0 {
			errText = strings.Join(resp.Errors, ", ")
		}
		return fmt.Errorf("Pushover API error: %s", errText)
	}
	return nil
}

func sendNotifiarr(config *AlertConfiguration, message string) error {
	if config.APIToken == "" {
		return fmt.Errorf("notifiarr API token is required")
	}

	var channelID int64
	if config.ChannelID != "" {
		if parsed, err := strconv.ParseInt(config.ChannelID, 10, 64); err == nil {
			channelID = parsed
		}
	}

	colorMap := map[string]string{
		"critical":    "FF0000",
		"warning":     "FFA500",
		"maintenance": "FFA500",
		"success":     "00FF00",
		"info":        "0099FF",
	}

	payload := map[string]any{
		"notification": map[string]any{
			"update": false,
			"name":   "Notificación automática de CEJJAS Monitor",
		},
		"discord": map[string]any{
			"color": colorMap[severityOf(message)],
			"text": map[string]any{
				"title":       "Alerta de Servicio",
				"description": message,
				"footer":      "CEJJAS Monitor",
			},
			"ids": map[string]any{
				"channel": channelID,
			},
		},
	}

	endpoint := fmt.Sprintf("https://notifiarr.com/api/v1/notification/passthrough/%s", config.APIToken)
	status, _, err := postJSON(endpoint, payload, nil)
	if err != nil {
		return err
	}
	if status != http.StatusOK {
		return fmt.Errorf("notifiarr API error: status code %d", status)
	}
	return nil
}
