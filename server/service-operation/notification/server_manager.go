package notification

import (
	"fmt"
	"strings"

	"service-operation/pocketbase"
)

type ServerNotificationManager struct {
	pbClient *pocketbase.PocketBaseClient
	services map[string]NotificationService
}

func NewServerNotificationManager(pbClient *pocketbase.PocketBaseClient, services map[string]NotificationService) *ServerNotificationManager {
	return &ServerNotificationManager{pbClient: pbClient, services: services}
}

func (snm *ServerNotificationManager) SendServiceNotification(payload *NotificationPayload, notificationID, templateID string) error {
	return dispatchToChannels(snm.pbClient, snm.services, notificationID, func() string {
		var tmpl *ServerNotificationTemplate
		if templateID != "" {
			tmpl, _ = getNotificationTemplate(snm.pbClient, templateID)
		}
		return snm.generateMessage(payload, tmpl)
	})
}

func (snm *ServerNotificationManager) SendResourceNotification(payload *NotificationPayload, notificationID, templateID, resourceType string) error {
	return dispatchToChannels(snm.pbClient, snm.services, notificationID, func() string {
		var tmpl *ServerNotificationTemplate
		if templateID != "" {
			tmpl, _ = getNotificationTemplate(snm.pbClient, templateID)
		}
		return snm.generateResourceMessage(payload, tmpl, resourceType)
	})
}

func (snm *ServerNotificationManager) generateResourceMessage(payload *NotificationPayload, template *ServerNotificationTemplate, resourceType string) string {
	var baseMessage string
	if template != nil {
		res := strings.ToLower(resourceType)
		if payload.Status == "up" {
			switch res {
			case "cpu":
				baseMessage = template.RestoreCPUMessage
			case "ram", "memory":
				baseMessage = template.RestoreRAMMessage
			case "disk":
				baseMessage = template.RestoreDiskMessage
			case "network":
				baseMessage = template.RestoreNetworkMessage
			case "cpu_temp", "cpu_temperature":
				baseMessage = template.RestoreCPUTempMessage
			case "disk_io":
				baseMessage = template.RestoreDiskIOMessage
			default:
				baseMessage = template.UpMessage
			}
		} else {
			switch res {
			case "cpu":
				baseMessage = template.CPUMessage
			case "ram", "memory":
				baseMessage = template.RAMMessage
			case "disk":
				baseMessage = template.DiskMessage
			case "network":
				baseMessage = template.NetworkMessage
			case "cpu_temp", "cpu_temperature":
				baseMessage = template.CPUTempMessage
			case "disk_io":
				baseMessage = template.DiskIOMessage
			default:
				baseMessage = template.WarningMessage
			}
		}
	}

	if baseMessage == "" {
		baseMessage = snm.getDefaultResourceMessage(payload, resourceType)
	}
	return replaceCommonPlaceholders(baseMessage, payload)
}

func (snm *ServerNotificationManager) getDefaultResourceMessage(payload *NotificationPayload, resourceType string) string {
	statusEmoji, statusText := "⚠️", "Alert"
	if payload.Status == "up" {
		statusEmoji, statusText = "✅", "Recovery"
	} else if payload.Status == "down" {
		statusEmoji, statusText = "❌", "Critical"
	}

	resourceSpecs := map[string]struct {
		label string
		value string
	}{
		"cpu":             {"CPU usage", payload.CPUUsage},
		"ram":             {"RAM usage", payload.RAMUsage},
		"memory":          {"RAM usage", payload.RAMUsage},
		"disk":            {"disk usage", payload.DiskUsage},
		"network":         {"network usage", payload.NetworkUsage},
		"cpu_temp":        {"CPU temperature", payload.CPUTemp},
		"cpu_temperature": {"CPU temperature", payload.CPUTemp},
		"disk_io":         {"disk I/O", payload.DiskIO},
	}

	spec, ok := resourceSpecs[strings.ToLower(resourceType)]
	if !ok {
		if payload.Status == "up" {
			return fmt.Sprintf("%s Resource %s: Server %s %s has recovered", statusEmoji, statusText, payload.ServiceName, payload.Message)
		}
		return fmt.Sprintf("%s Resource %s: Server %s %s", statusEmoji, statusText, payload.ServiceName, payload.Message)
	}

	prefix := strings.ToUpper(strings.SplitN(spec.label, " ", 2)[0])
	if spec.label == "CPU temperature" {
		prefix = "CPU Temperature"
	} else if spec.label == "disk usage" || spec.label == "disk I/O" {
		prefix = "Disk"
		if spec.label == "disk I/O" {
			prefix = "Disk I/O"
		}
	} else if spec.label == "network usage" {
		prefix = "Network"
	}

	if payload.Status == "up" {
		return fmt.Sprintf("%s %s %s: Server %s %s has returned to normal: %s", statusEmoji, prefix, statusText, payload.ServiceName, spec.label, spec.value)
	}
	return fmt.Sprintf("%s %s %s: Server %s %s is %s", statusEmoji, prefix, statusText, payload.ServiceName, spec.label, spec.value)
}

func (snm *ServerNotificationManager) generateMessage(payload *NotificationPayload, template *ServerNotificationTemplate) string {
	var baseMessage string
	if template != nil {
		switch strings.ToLower(payload.Status) {
		case "up":
			baseMessage = template.UpMessage
		case "down":
			baseMessage = template.DownMessage
		case "warning":
			baseMessage = template.WarningMessage
		case "paused":
			baseMessage = template.PausedMessage
		default:
			baseMessage = template.UpMessage
		}
	}

	if baseMessage == "" {
		baseMessage = snm.getDefaultMessage(payload)
	}
	return replaceCommonPlaceholders(baseMessage, payload)
}

func (snm *ServerNotificationManager) getDefaultMessage(payload *NotificationPayload) string {
	statusEmoji := "✅"
	if payload.Status == "down" {
		statusEmoji = "❌"
	} else if payload.Status == "warning" {
		statusEmoji = "⚠️"
	}

	var b strings.Builder
	fmt.Fprintf(&b, "%s Server Alert\n\n", statusEmoji)
	fmt.Fprintf(&b, "Server: %s\n", payload.ServiceName)
	fmt.Fprintf(&b, "Status: %s\n", strings.ToUpper(payload.Status))
	fmt.Fprintf(&b, "IP Address: %s\n", payload.Host)
	if payload.CPUUsage != "" {
		fmt.Fprintf(&b, "CPU Usage: %s\n", payload.CPUUsage)
	}
	if payload.RAMUsage != "" {
		fmt.Fprintf(&b, "RAM Usage: %s\n", payload.RAMUsage)
	}
	if payload.DiskUsage != "" {
		fmt.Fprintf(&b, "Disk Usage: %s\n", payload.DiskUsage)
	}
	fmt.Fprintf(&b, "Time: %s\n", payload.Timestamp.Format("2006-01-02 15:04:05"))
	if payload.ErrorMessage != "" {
		fmt.Fprintf(&b, "Error: %s\n", payload.ErrorMessage)
	}
	return b.String()
}
