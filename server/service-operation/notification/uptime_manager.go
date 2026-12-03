package notification

import (
	"fmt"
	"strings"

	"service-operation/pocketbase"
)

type UptimeNotificationManager struct {
	pbClient *pocketbase.PocketBaseClient
	services map[string]NotificationService
}

func NewUptimeNotificationManager(pbClient *pocketbase.PocketBaseClient, services map[string]NotificationService) *UptimeNotificationManager {
	return &UptimeNotificationManager{pbClient: pbClient, services: services}
}

func (unm *UptimeNotificationManager) SendUptimeServiceNotification(payload *NotificationPayload, notificationID, templateID string) error {
	return dispatchToChannels(unm.pbClient, unm.services, notificationID, func() string {
		var tmpl *ServiceNotificationTemplate
		if templateID != "" {
			tmpl, _ = getServiceNotificationTemplate(unm.pbClient, templateID)
		}
		return unm.generateUptimeMessage(payload, tmpl)
	})
}

func (unm *UptimeNotificationManager) generateUptimeMessage(payload *NotificationPayload, template *ServiceNotificationTemplate) string {
	var baseMessage string
	if template != nil {
		switch strings.ToLower(payload.Status) {
		case "up":
			baseMessage = template.UpMessage
		case "down":
			baseMessage = template.DownMessage
		case "maintenance":
			baseMessage = template.MaintenanceMessage
		case "incident":
			baseMessage = template.IncidentMessage
		case "resolved":
			baseMessage = template.ResolvedMessage
		default:
			baseMessage = template.WarningMessage
		}
	}

	if baseMessage == "" {
		baseMessage = unm.getDefaultUptimeMessage(payload)
	}
	return replaceCommonPlaceholders(baseMessage, payload)
}

func (unm *UptimeNotificationManager) getDefaultUptimeMessage(payload *NotificationPayload) string {
	statusEmoji := "✅"
	if payload.Status == "down" {
		statusEmoji = "❌"
	} else if payload.Status == "warning" {
		statusEmoji = "⚠️"
	}

	var b strings.Builder
	fmt.Fprintf(&b, "%s [UPTIME] %s is %s", statusEmoji, payload.ServiceName, strings.ToUpper(payload.Status))
	if payload.Host != "" {
		fmt.Fprintf(&b, " | Host: %s", payload.Host)
	}
	if payload.ResponseTime > 0 {
		fmt.Fprintf(&b, " | %dms", payload.ResponseTime)
	}
	fmt.Fprintf(&b, " | %s", payload.Timestamp.Format("15:04:05"))
	return b.String()
}
