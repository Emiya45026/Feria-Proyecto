
package servermonitoring

import (
	"time"

	"service-operation/notification"
	"service-operation/pocketbase"
)

// ServerNotificationService handles server-specific notifications
type ServerNotificationService struct {
	notificationManager *notification.NotificationManager
}

// NewServerNotificationService creates a new server notification service
func NewServerNotificationService(pbClient *pocketbase.PocketBaseClient) *ServerNotificationService {
	return &ServerNotificationService{
		notificationManager: notification.NewNotificationManager(pbClient),
	}
}

// SendResourceNotification sends a resource-specific notification (CPU, RAM, Disk, etc.)
func (sns *ServerNotificationService) SendResourceNotification(server Server, status string, message string, resourceType string) error {
	return sns.SendResourceNotificationWithValues(server, status, message, resourceType, "N/A", "N/A")
}

// SendResourceNotificationWithValues sends a resource-specific notification with actual usage and threshold values
func (sns *ServerNotificationService) SendResourceNotificationWithValues(server Server, status string, message string, resourceType string, usageValue string, thresholdValue string) error {
	
	// Validate notification configuration
	if server.NotificationID == "" {
		return nil
	}

	// Get server metrics for notification
	cpuUsage, ramUsage, diskUsage, networkUsage, cpuTemp, diskIO := sns.getServerMetrics(server.ServerID)

	// Override specific resource metric with actual value
	switch resourceType {
	case "cpu":
		cpuUsage = usageValue
	case "ram", "memory":
		ramUsage = usageValue
	case "disk":
		diskUsage = usageValue
	case "network":
		networkUsage = usageValue
	case "cpu_temp", "cpu_temperature":
		cpuTemp = usageValue
	case "disk_io":
		diskIO = usageValue
	}

	// Convert to generic notification payload
	notificationPayload := &notification.NotificationPayload{
		ServiceName:  server.Name,
		Status:       status,
		Host:         server.IPAddress,
		Hostname:     server.Hostname,
		Port:         0,
		ServiceType:  "server",
		ResponseTime: 0,
		Timestamp:    time.Now(),
		Message:      message,
		// Server monitoring metrics
		CPUUsage:     cpuUsage,
		RAMUsage:     ramUsage,
		DiskUsage:    diskUsage,
		NetworkUsage: networkUsage,
		CPUTemp:      cpuTemp,
		DiskIO:       diskIO,
		Threshold:    thresholdValue,
	}

	// Send resource-specific notification using the notification manager
	err := sns.notificationManager.SendResourceNotification(notificationPayload, server.NotificationID, server.TemplateID, resourceType)
	if err != nil {
		return err
	}

	
	return nil
}

// SendServerNotification sends a notification for server status change
func (sns *ServerNotificationService) SendServerNotification(server Server, status string, message string) error {
	
	// Validate notification configuration
	if server.NotificationID == "" {
		return nil
	}

	// Get server metrics for notification
	cpuUsage, ramUsage, diskUsage, networkUsage, cpuTemp, diskIO := sns.getServerMetrics(server.ServerID)

	// Convert to generic notification payload
	notificationPayload := &notification.NotificationPayload{
		ServiceName:  server.Name,
		Status:       status,
		Host:         server.IPAddress,
		Hostname:     server.Hostname,
		Port:         0, // Servers don't have ports
		ServiceType:  "server",
		ResponseTime: 0,
		Timestamp:    time.Now(),
		Message:      message,
		// Server monitoring metrics
		CPUUsage:     cpuUsage,
		RAMUsage:     ramUsage,
		DiskUsage:    diskUsage,
		NetworkUsage: networkUsage,
		CPUTemp:      cpuTemp,
		DiskIO:       diskIO,
		Threshold:    "N/A", // Can be set based on server configuration
	}

	// Send notification using the notification manager
	err := sns.notificationManager.SendServiceNotification(notificationPayload, server.NotificationID, server.TemplateID)
	if err != nil {
		return err
	}

	
	return nil
}

// getServerMetrics retrieves the latest server metrics (placeholder implementation)
// This should be replaced with actual metric retrieval from your monitoring system
func (sns *ServerNotificationService) getServerMetrics(_ string) (cpuUsage, ramUsage, diskUsage, networkUsage, cpuTemp, diskIO string) {
	return "N/A", "N/A", "N/A", "N/A", "N/A", "N/A"
}