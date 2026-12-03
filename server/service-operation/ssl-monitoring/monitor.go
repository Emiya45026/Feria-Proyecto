
package sslmonitoring

import (
	"time"

	"service-operation/pocketbase"
)

// SSLMonitor monitors SSL certificates and sends notifications
type SSLMonitor struct {
	client              *SSLClient
	notificationService *SSLNotificationService
	checkInterval       time.Duration
	stopChan            chan bool
}

// NewSSLMonitor creates a new SSL monitor
func NewSSLMonitor(pbClient *pocketbase.PocketBaseClient) *SSLMonitor {
	// Initialize SSL client
	sslClient := NewSSLClient(pbClient)
	
	// Initialize notification service
	notificationService := NewSSLNotificationService(sslClient, pbClient)

	// Set check interval to 30 seconds to match other services
	checkInterval := 30 * time.Second

	return &SSLMonitor{
		client:              sslClient,
		notificationService: notificationService,
		checkInterval:       checkInterval,
		stopChan:            make(chan bool, 1),
	}
}

// Start begins monitoring SSL certificates
func (sm *SSLMonitor) Start() {

	// Run initial check
	sm.checkCertificates()

	// Set up periodic checking every 30 seconds
	ticker := time.NewTicker(sm.checkInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ticker.C:
			sm.checkCertificates()
		case <-sm.stopChan:
			return
		}
	}
}

// Stop gracefully stops the SSL monitoring
func (sm *SSLMonitor) Stop() {
	select {
	case sm.stopChan <- true:
	default:
	}
}

// checkCertificates fetches all SSL certificates and checks their notification requirements
func (sm *SSLMonitor) checkCertificates() {

	certificates, err := sm.client.GetSSLCertificates()
	if err != nil {
		return
	}

	successCount := 0
	errorCount := 0

	for _, cert := range certificates {
		// Check each certificate for notification requirements
		if err := sm.notificationService.CheckAndNotifySSLCertificate(cert); err != nil {
			errorCount++
		} else {
			successCount++
		}
	}

	_ = successCount // Prevent unused variable warning
	_ = errorCount   // Prevent unused variable warning
}