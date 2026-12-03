
package uptimemonitoring

import (
	"fmt"
	"strings"
	"time"

	"service-operation/notification"
	"service-operation/pocketbase"
)

// UptimeNotificationService handles notifications for uptime services
type UptimeNotificationService struct {
	client          *UptimeClient
	notificationMgr *notification.NotificationManager
	statusTracker   *ServiceStatusTracker
	startupTime     time.Time
	gracePeriod     time.Duration
}

// NewUptimeNotificationService creates a new uptime notification service
func NewUptimeNotificationService(client *UptimeClient, pbClient *pocketbase.PocketBaseClient) *UptimeNotificationService {
	return &UptimeNotificationService{
		client:          client,
		notificationMgr: notification.NewNotificationManager(pbClient),
		statusTracker:   NewServiceStatusTracker(),
		startupTime:     time.Now(),
		gracePeriod:     2 * time.Minute, // 2 minute grace period after startup
	}
}

// isInGracePeriod checks if we're still in the startup grace period
func (uns *UptimeNotificationService) isInGracePeriod() bool {
	return time.Since(uns.startupTime) < uns.gracePeriod
}

// CheckAndNotifyService checks a service and sends notifications for status changes
func (uns *UptimeNotificationService) CheckAndNotifyService(service UptimeService) error {

	// Check if notifications are enabled for this service
	if !uns.isNotificationEnabled(service) {
		return nil
	}

	// Get ACTUAL current status from PocketBase metrics (including error message)
	actualCurrentStatus, responseTime, errorMessage, err := uns.getActualServiceStatusWithError(service)
	if err != nil {
		// If we can't get status, assume it's down
		actualCurrentStatus = "down"
		responseTime = 0
		errorMessage = fmt.Sprintf("Failed to retrieve service metrics: %v", err)
	}

	// Get previously tracked status
	previousStatus := uns.statusTracker.GetLastStatus(service.ID)
	

	// Initialize tracking for new services
	if previousStatus == "" {
		
		// Check if we're in startup grace period
		if uns.isInGracePeriod() {
			uns.statusTracker.UpdateStatus(service.ID, actualCurrentStatus)
			return nil
		}
		
		// Only send initial notification if service is DOWN (critical status)
		if actualCurrentStatus == "down" {
			if err := uns.sendImmediateNotification(service, actualCurrentStatus, responseTime, errorMessage, "INITIAL_DOWN_DETECTED"); err == nil {
				uns.statusTracker.SetLastNotificationTime(service.ID, time.Now())
			}
		}
		
		uns.statusTracker.UpdateStatus(service.ID, actualCurrentStatus)
		return nil
	}

	// Check if there's a REAL status change
	if previousStatus != actualCurrentStatus {
		
		// Send notification immediately for real status change
		err := uns.sendImmediateNotification(service, actualCurrentStatus, responseTime, errorMessage, fmt.Sprintf("STATUS_CHANGE_%s_TO_%s", previousStatus, actualCurrentStatus))
		if err != nil {
			return err
		}

		uns.statusTracker.SetLastNotificationTime(service.ID, time.Now())
		uns.statusTracker.UpdateStatus(service.ID, actualCurrentStatus)
		
	} else if actualCurrentStatus == "down" {
		// For services that remain down, send periodic notifications (every 5 minutes)
		lastNotified := uns.statusTracker.GetLastNotificationTime(service.ID)
		if time.Since(lastNotified) >= 5*time.Minute {
			
			err := uns.sendImmediateNotification(service, actualCurrentStatus, responseTime, errorMessage, "PERIODIC_DOWN_REMINDER")
			if err != nil {
				return err
			}

			uns.statusTracker.SetLastNotificationTime(service.ID, time.Now())
		}
	} else {
	}

	return nil
}

// getActualServiceStatusWithError gets the real current status from PocketBase metrics including error message
func (uns *UptimeNotificationService) getActualServiceStatusWithError(service UptimeService) (string, int64, string, error) {
	// Get the appropriate collection based on service type
	collection := uns.getCollectionForServiceType(service.ServiceType)
	
	
	// Get the latest metric record for this service
	records, err := uns.client.GetLatestMetricRecord(service.ID, collection)
	if err != nil {
		return "unknown", 0, fmt.Sprintf("Failed to retrieve metrics: %v", err), err
	}

	if len(records) == 0 {
		return "down", 0, "No metrics data available", fmt.Errorf("no metrics found for service %s", service.Name)
	}

	// Get the latest record
	latestRecord := records[0]
	actualStatus := latestRecord.Status
	responseTime := int64(latestRecord.ResponseTime)
	errorMessage := latestRecord.ErrorMessage // Get the error message from the record
	

	return actualStatus, responseTime, errorMessage, nil
}

// getCollectionForServiceType maps service types to their corresponding collections
func (uns *UptimeNotificationService) getCollectionForServiceType(serviceType string) string {
	switch strings.ToLower(serviceType) {
	case "ping", "icmp":
		return "ping_data"
	case "dns":
		return "dns_data"
	case "tcp":
		return "tcp_data"
	case "http", "https":
		return "uptime_data"
	default:
		return "uptime_data"
	}
}

// sendImmediateNotification sends notification with zero delay for status changes
func (uns *UptimeNotificationService) sendImmediateNotification(service UptimeService, status string, responseTime int64, errorMessage, reason string) error {

	// Build notification payload with actual current status and error message
	payload := &notification.NotificationPayload{
		ServiceName:  service.Name,
		Status:       status,
		Host:         service.Host,
		Port:         service.Port,
		ServiceType:  service.ServiceType,
		ResponseTime: responseTime,
		ErrorMessage: errorMessage, // Include the error message from metrics
		Timestamp:    time.Now(),
		Message:      uns.generateMessage(service, status, reason),
	}

	// Add optional fields
	if service.Domain != "" {
		payload.Domain = service.Domain
	}
	if service.URL != "" {
		payload.URL = service.URL
	}
	if service.RegionName != "" {
		payload.RegionName = service.RegionName
	}
	if service.AgentID != "" {
		payload.AgentID = service.AgentID
	}
	payload.Uptime = service.Uptime

	// Send notification using the uptime manager
	return uns.notificationMgr.SendUptimeServiceNotification(payload, service.NotificationID, service.TemplateID)
}

// generateMessage creates a status message for notifications
func (uns *UptimeNotificationService) generateMessage(service UptimeService, status, reason string) string {
	statusEmoji := "✅"
	action := "is operational"

	switch strings.ToLower(status) {
	case "down":
		statusEmoji = "❌"
		action = "is DOWN"
	case "warning":
		statusEmoji = "⚠️"
		action = "has issues"
	case "up":
		statusEmoji = "✅"
		previousStatus := uns.statusTracker.GetLastStatus(service.ID)
		if previousStatus == "down" {
			action = "has RECOVERED"
			statusEmoji = "🔄"
		} else {
			action = "is operational"
		}
	}

	message := fmt.Sprintf("%s [UPTIME] %s %s", statusEmoji, service.Name, action)

	if service.Host != "" {
		message += fmt.Sprintf(" | Host: %s", service.Host)
	}

	// Add reason for debugging (only in logs, not in user message)

	return message
}

// isNotificationEnabled checks if notifications should be sent
func (uns *UptimeNotificationService) isNotificationEnabled(service UptimeService) bool {
	// Check notification_status boolean field
	if !service.NotificationStatus {
		return false
	}

	// Check alerts field for muted status
	if service.Alerts == "muted" {
		return false
	}

	// Check if notification_id is configured
	if service.NotificationID == "" {
		return false
	}

	return true
}