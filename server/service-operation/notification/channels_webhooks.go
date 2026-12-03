package notification

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"text/template"
	"time"
)

type discordWebhookPayload struct {
	Embeds []discordEmbed `json:"embeds,omitempty"`
}

type discordEmbed struct {
	Title       string              `json:"title,omitempty"`
	Description string              `json:"description,omitempty"`
	Color       int                 `json:"color,omitempty"`
	Timestamp   string              `json:"timestamp,omitempty"`
	Fields      []discordEmbedField `json:"fields,omitempty"`
	Footer      *discordEmbedFooter `json:"footer,omitempty"`
}

type discordEmbedField struct {
	Name   string `json:"name"`
	Value  string `json:"value"`
	Inline bool   `json:"inline,omitempty"`
}

type discordEmbedFooter struct {
	Text string `json:"text"`
}

func sendDiscord(config *AlertConfiguration, message string) error {
	if config.DiscordWebhookURL == "" {
		return fmt.Errorf("discord webhook URL is required")
	}

	title, lines := splitAlertLines(message)
	var fields []discordEmbedField
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if !strings.HasPrefix(trimmed, "•") && !strings.HasPrefix(trimmed, "-") {
			continue
		}
		if k, v, ok := splitKeyValueLine(trimmed); ok {
			fields = append(fields, discordEmbedField{Name: k, Value: v, Inline: true})
		} else if cleaned := stripBullet(trimmed); cleaned != "" {
			fields = append(fields, discordEmbedField{Name: "Details", Value: cleaned})
		}
	}

	colorMap := map[string]int{
		"critical":    15158332,
		"warning":     15105570,
		"maintenance": 15105570,
		"success":     3066993,
		"info":        3447003,
	}

	embed := discordEmbed{
		Title:     title,
		Color:     colorMap[severityOf(title)],
		Timestamp: time.Now().Format(time.RFC3339),
		Fields:    fields,
		Footer:    &discordEmbedFooter{Text: "Alerta CEJJAS Monitor"},
	}
	if len(fields) == 0 && len(lines) > 0 {
		embed.Description = strings.Join(lines, "\n")
	}

	status, _, err := postJSON(config.DiscordWebhookURL, discordWebhookPayload{Embeds: []discordEmbed{embed}}, nil)
	if err != nil {
		return fmt.Errorf("discord webhook request failed: %w", err)
	}
	if status < 200 || status >= 300 {
		return fmt.Errorf("discord webhook error, status: %d", status)
	}
	return nil
}

type slackPayload struct {
	Text        string            `json:"text,omitempty"`
	Username    string            `json:"username,omitempty"`
	IconEmoji   string            `json:"icon_emoji,omitempty"`
	Attachments []slackAttachment `json:"attachments,omitempty"`
}

type slackAttachment struct {
	Color     string       `json:"color,omitempty"`
	Title     string       `json:"title,omitempty"`
	Timestamp int64        `json:"ts,omitempty"`
	Fields    []slackField `json:"fields,omitempty"`
}

type slackField struct {
	Title string `json:"title"`
	Value string `json:"value"`
	Short bool   `json:"short"`
}

func sendSlack(config *AlertConfiguration, message string) error {
	if config.SlackWebhookURL == "" {
		return fmt.Errorf("slack webhook URL is required")
	}

	title, lines := splitAlertLines(message)
	var fields []slackField
	for _, line := range lines {
		if k, v, ok := splitKeyValueLine(line); ok {
			fields = append(fields, slackField{Title: k, Value: v, Short: len(v) < 30})
		} else if strings.HasPrefix(line, "•") || strings.HasPrefix(line, "-") || strings.HasPrefix(line, "*") {
			if cleaned := stripBullet(line); cleaned != "" {
				fields = append(fields, slackField{Title: "Info", Value: cleaned})
			}
		}
	}

	sev := severityOf(message)
	colorMap := map[string]string{
		"critical":    "#FF0000",
		"warning":     "#FFA500",
		"success":     "#00FF00",
		"maintenance": "#0080FF",
		"info":        "#808080",
	}
	emojiMap := map[string]string{
		"critical":    ":red_circle:",
		"warning":     ":warning:",
		"success":     ":white_check_mark:",
		"maintenance": ":construction:",
		"info":        ":information_source:",
	}

	payload := slackPayload{
		Username:  config.NotifyName,
		IconEmoji: emojiMap[sev],
		Text:      title,
	}
	if len(fields) > 0 {
		payload.Text = ""
		payload.Attachments = []slackAttachment{{
			Color:     colorMap[sev],
			Title:     title,
			Timestamp: time.Now().Unix(),
			Fields:    fields,
		}}
	}

	status, _, err := postJSON(config.SlackWebhookURL, payload, nil)
	if err != nil {
		return err
	}
	if status != 200 {
		return fmt.Errorf("slack webhook error, status: %d", status)
	}
	return nil
}

func sendGoogleChat(config *AlertConfiguration, message string) error {
	if config.GoogleChatWebhookURL == "" {
		return fmt.Errorf("google chat webhook URL is required")
	}
	status, _, err := postJSON(config.GoogleChatWebhookURL, map[string]string{"text": message}, nil)
	if err != nil {
		return err
	}
	if status != 200 {
		return fmt.Errorf("google chat webhook error, status: %d", status)
	}
	return nil
}

func sendWebhook(config *AlertConfiguration, message string) error {
	if config.WebhookURL == "" {
		return fmt.Errorf("webhook URL is required")
	}

	var body []byte
	var err error
	if strings.TrimSpace(config.WebhookPayloadTemplate) != "" {
		body, err = renderCustomWebhookPayload(config, message)
	} else if strings.Contains(strings.ToLower(config.WebhookURL), "discord") {
		body, err = json.Marshal(map[string]string{"content": message})
	} else {
		body, err = json.Marshal(map[string]string{
			"message":     message,
			"notify_name": config.NotifyName,
			"timestamp":   time.Now().Format(time.RFC3339),
		})
	}
	if err != nil {
		return err
	}

	status, _, err := sendHTTPRequest("POST", config.WebhookURL, "application/json", nil, body, nil)
	if err != nil {
		return err
	}
	if status < 200 || status >= 300 {
		return fmt.Errorf("webhook error, status: %d", status)
	}
	return nil
}

func renderCustomWebhookPayload(config *AlertConfiguration, message string) ([]byte, error) {
	tmpl, err := template.New("webhook").Parse(config.WebhookPayloadTemplate)
	if err != nil {
		return nil, fmt.Errorf("failed to parse webhook payload template: %w", err)
	}

	var buf bytes.Buffer
	err = tmpl.Execute(&buf, map[string]any{
		"message":     message,
		"notify_name": config.NotifyName,
		"timestamp":   time.Now().Format(time.RFC3339),
	})
	if err != nil {
		return nil, fmt.Errorf("failed to execute webhook payload template: %w", err)
	}

	var check any
	if err := json.Unmarshal(buf.Bytes(), &check); err != nil {
		return nil, fmt.Errorf("webhook payload template did not generate valid JSON: %w", err)
	}
	return buf.Bytes(), nil
}
