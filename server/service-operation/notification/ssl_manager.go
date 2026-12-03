package notification

import (
	"fmt"
	"strings"

	"service-operation/pocketbase"
)

type SSLNotificationTemplate struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Expired      string `json:"expired"`
	ExpiringSoon string `json:"exiring_soon"`
	Warning      string `json:"warning"`
	Placeholder  string `json:"placeholder"`
}

type SSLNotificationManager struct {
	pbClient *pocketbase.PocketBaseClient
	services map[string]NotificationService
}

func NewSSLNotificationManager(pbClient *pocketbase.PocketBaseClient, services map[string]NotificationService) *SSLNotificationManager {
	return &SSLNotificationManager{pbClient: pbClient, services: services}
}

func (snm *SSLNotificationManager) SendSSLNotification(payload *NotificationPayload, notificationID, templateID string) error {
	return dispatchToChannels(snm.pbClient, snm.services, notificationID, func() string {
		var tmpl *SSLNotificationTemplate
		if templateID != "" {
			tmpl, _ = fetchPocketBaseRecord[SSLNotificationTemplate](snm.pbClient, "ssl_notification_templates", templateID)
		}
		return snm.generateSSLMessage(payload, tmpl)
	})
}

func (snm *SSLNotificationManager) generateSSLMessage(payload *NotificationPayload, template *SSLNotificationTemplate) string {
	var baseMessage string
	if template != nil {
		switch strings.ToLower(payload.Status) {
		case "expired":
			baseMessage = template.Expired
		case "expiring_soon":
			baseMessage = template.ExpiringSoon
		default:
			baseMessage = template.Warning
		}
	}

	if baseMessage == "" {
		baseMessage = snm.getDefaultSSLMessage(payload)
	}

	message := replaceCommonPlaceholders(baseMessage, payload)
	if payload.Message == "" {
		message = strings.ReplaceAll(message, "${message}", "N/A")
	}
	return message
}

func (snm *SSLNotificationManager) getDefaultSSLMessage(payload *NotificationPayload) string {
	statusEmoji := "🔒"
	switch payload.Status {
	case "expired":
		statusEmoji = "🚨"
	case "expiring_soon":
		statusEmoji = "⚠️"
	case "warning":
		statusEmoji = "🔔"
	}

	var b strings.Builder
	fmt.Fprintf(&b, "%s SSL certificate for %s has %s", statusEmoji, payload.Domain, strings.ToUpper(payload.Status))
	if payload.CertificateName != "" && payload.CertificateName != payload.Domain {
		fmt.Fprintf(&b, "\n • Certs Name: %s", payload.CertificateName)
	}
	if payload.ExpiryDate != "" {
		fmt.Fprintf(&b, "\n • Expiry Date: %s", payload.ExpiryDate)
	}
	if payload.DaysLeft != "" {
		fmt.Fprintf(&b, "\n • Days Left: %s", payload.DaysLeft)
	}
	if payload.IssuerCN != "" {
		fmt.Fprintf(&b, "\n • Issuer: %s", payload.IssuerCN)
	}
	fmt.Fprintf(&b, "\n • Time: %s", payload.Timestamp.Format("2006-01-02 15:04:05"))
	return b.String()
}
