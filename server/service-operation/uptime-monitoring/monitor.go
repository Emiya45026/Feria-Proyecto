
package uptimemonitoring

import (
	"time"

	"service-operation/pocketbase"
)

// UptimeMonitor monitors uptime services and sends notifications
type UptimeMonitor struct {
	client              *UptimeClient
	notificationService *UptimeNotificationService
	checkInterval       time.Duration
	stopChan            chan bool
}

// NewUptimeMonitor creates a new uptime monitor
func NewUptimeMonitor(pbClient *pocketbase.PocketBaseClient) *UptimeMonitor {
	// Initialize uptime client
	uptimeClient := NewUptimeClient(pbClient)
	
	// Initialize notification service
	notificationService := NewUptimeNotificationService(uptimeClient, pbClient)

	// Set check interval to 30 seconds to match server monitoring
	checkInterval := 30 * time.Second

	return &UptimeMonitor{
		client:              uptimeClient,
		notificationService: notificationService,
		checkInterval:       checkInterval,
		stopChan:            make(chan bool, 1),
	}
}

// Start begins monitoring uptime services
func (um *UptimeMonitor) Start() {

	// Run initial check
	um.checkServices()

	// Set up periodic checking every 30 seconds
	ticker := time.NewTicker(um.checkInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ticker.C:
			um.checkServices()
		case <-um.stopChan:
			return
		}
	}
}

// Stop gracefully stops the uptime monitoring
func (um *UptimeMonitor) Stop() {
	select {
	case um.stopChan <- true:
	default:
	}
}

// checkServices fetches all services and checks their notification requirements
func (um *UptimeMonitor) checkServices() {
	services, err := um.client.GetServices()
	if err != nil {
		return
	}

	for _, service := range services {
		if service.Status == "paused" {
			continue
		}
		_ = um.notificationService.CheckAndNotifyService(service)
	}
}