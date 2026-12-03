
package servermonitoring

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// ThresholdAlert tracks alert state and retry count
type ThresholdAlert struct {
	IsActive     bool
	Threshold    int
	CurrentValue float64
	LastAlerted  time.Time
	RetryCount   int // Track how many times we've sent this alert
}

// ThresholdMonitor handles server threshold monitoring and alerting
type ThresholdMonitor struct {
	pbClient            *ServerPocketBaseClient
	notificationService *ServerNotificationService
	activeAlerts        map[string]*ThresholdAlert // serverID-metricType -> alert
}

// NewThresholdMonitor creates a new threshold monitor
func NewThresholdMonitor(pbClient *ServerPocketBaseClient, notificationService *ServerNotificationService) *ThresholdMonitor {
	return &ThresholdMonitor{
		pbClient:            pbClient,
		notificationService: notificationService,
		activeAlerts:        make(map[string]*ThresholdAlert),
	}
}

// CheckServerThresholds checks all thresholds for a server
func (tm *ThresholdMonitor) CheckServerThresholds(server Server, metrics []ParsedServerMetrics) {
	if server.ThresholdID == "" {
		return
	}

	// Get threshold configuration
	threshold, err := tm.pbClient.GetServerThreshold(server.ThresholdID)
	if err != nil || threshold == nil {
		return
	}

	if len(metrics) == 0 {
		return
	}

	latestMetric := metrics[0]

	// Parse MaxRetries from string to int
	maxRetries, err := strconv.Atoi(server.MaxRetries)
	if err != nil {
		maxRetries = 3
	}

	// Check CPU threshold
	tm.checkCPUThreshold(server, latestMetric, threshold, maxRetries)

	// Check RAM threshold
	tm.checkRAMThreshold(server, latestMetric, threshold, maxRetries)

	// Check Disk threshold
	tm.checkDiskThreshold(server, latestMetric, threshold, maxRetries)
}

// checkCPUThreshold checks CPU usage against threshold
func (tm *ThresholdMonitor) checkCPUThreshold(server Server, metric ParsedServerMetrics, threshold *ServerThreshold, maxRetries int) {
	cpuThresholdValue, err := strconv.Atoi(threshold.CPUThreshold)
	if err != nil {
		return
	}

	// Parse CPU usage from metric (format: "XX.XX%")
	cpuUsageStr := strings.TrimSuffix(metric.CPUUsage, "%")
	cpuUsage, err := strconv.ParseFloat(cpuUsageStr, 64)
	if err != nil {
		return
	}

	alertKey := fmt.Sprintf("%s-cpu", server.ServerID)
	
	if cpuUsage > float64(cpuThresholdValue) {
		// Threshold exceeded
		if tm.shouldCreateAlert(alertKey, cpuUsage, float64(cpuThresholdValue), maxRetries) {
			
			message := fmt.Sprintf("🚨 CPU Alert: Server %s CPU usage is %.2f%% (threshold: %d%%)", 
				server.Name, cpuUsage, cpuThresholdValue)
			
			tm.sendThresholdAlert(server, "cpu", message, cpuUsage, float64(cpuThresholdValue), fmt.Sprintf("%.2f%%", cpuUsage), fmt.Sprintf("%d%%", cpuThresholdValue))
			tm.setAlert(alertKey, cpuUsage, float64(cpuThresholdValue))
		} else {
		}
	} else {
		// Check if we need to send recovery notification
		if tm.shouldSendRecoveryAlert(alertKey) {
			
			message := fmt.Sprintf("✅ CPU Recovery: Server %s CPU usage is back to normal: %.2f%% (threshold: %d%%)", 
				server.Name, cpuUsage, cpuThresholdValue)
			
			tm.sendThresholdRecovery(server, "cpu", message, fmt.Sprintf("%.2f%%", cpuUsage), fmt.Sprintf("%d%%", cpuThresholdValue))
			tm.clearAlert(alertKey)
		}
	}
}

// checkRAMThreshold checks RAM usage against threshold
func (tm *ThresholdMonitor) checkRAMThreshold(server Server, metric ParsedServerMetrics, threshold *ServerThreshold, maxRetries int) {
	ramThresholdValue, err := strconv.Atoi(threshold.RAMThreshold)
	if err != nil {
		return
	}

	// Parse RAM usage from metric (format: "X.XX GB (XX.X%)")
	ramUsageStr := metric.RAMUsed
	if strings.Contains(ramUsageStr, "(") && strings.Contains(ramUsageStr, "%)") {
		// Extract percentage from parentheses
		start := strings.Index(ramUsageStr, "(") + 1
		end := strings.Index(ramUsageStr, "%)")
		if start < end {
			ramPercentageStr := ramUsageStr[start:end]
			ramUsage, err := strconv.ParseFloat(ramPercentageStr, 64)
			if err != nil {
				return
			}

			alertKey := fmt.Sprintf("%s-ram", server.ServerID)
			
			if ramUsage > float64(ramThresholdValue) {
				// Threshold exceeded
				if tm.shouldCreateAlert(alertKey, ramUsage, float64(ramThresholdValue), maxRetries) {
					
					message := fmt.Sprintf("🚨 RAM Alert: Server %s RAM usage is %.2f%% (threshold: %d%%)", 
						server.Name, ramUsage, ramThresholdValue)
					
					tm.sendThresholdAlert(server, "ram", message, ramUsage, float64(ramThresholdValue), fmt.Sprintf("%.2f%%", ramUsage), fmt.Sprintf("%d%%", ramThresholdValue))
					tm.setAlert(alertKey, ramUsage, float64(ramThresholdValue))
				} else {
				}
			} else {
				// Check if we need to send recovery notification
				if tm.shouldSendRecoveryAlert(alertKey) {
					
					message := fmt.Sprintf("✅ RAM Recovery: Server %s RAM usage is back to normal: %.2f%% (threshold: %d%%)", 
						server.Name, ramUsage, ramThresholdValue)
					
					tm.sendThresholdRecovery(server, "ram", message, fmt.Sprintf("%.2f%%", ramUsage), fmt.Sprintf("%d%%", ramThresholdValue))
					tm.clearAlert(alertKey)
				}
			}
		}
	}
}

// checkDiskThreshold checks disk usage against threshold
func (tm *ThresholdMonitor) checkDiskThreshold(server Server, metric ParsedServerMetrics, threshold *ServerThreshold, maxRetries int) {
	diskThresholdValue, err := strconv.Atoi(threshold.DiskThreshold)
	if err != nil {
		return
	}

	// Parse disk usage from metric (format: "X.XX GB (XX.X%)")
	diskUsageStr := metric.DiskUsed
	if strings.Contains(diskUsageStr, "(") && strings.Contains(diskUsageStr, "%)") {
		// Extract percentage from parentheses
		start := strings.Index(diskUsageStr, "(") + 1
		end := strings.Index(diskUsageStr, "%)")
		if start < end {
			diskPercentageStr := diskUsageStr[start:end]
			diskUsage, err := strconv.ParseFloat(diskPercentageStr, 64)
			if err != nil {
				return
			}

			alertKey := fmt.Sprintf("%s-disk", server.ServerID)
			
			if diskUsage > float64(diskThresholdValue) {
				// Threshold exceeded
				if tm.shouldCreateAlert(alertKey, diskUsage, float64(diskThresholdValue), maxRetries) {
					
					message := fmt.Sprintf("🚨 Disk Alert: Server %s disk usage is %.2f%% (threshold: %d%%)", 
						server.Name, diskUsage, diskThresholdValue)
					
					tm.sendThresholdAlert(server, "disk", message, diskUsage, float64(diskThresholdValue), fmt.Sprintf("%.2f%%", diskUsage), fmt.Sprintf("%d%%", diskThresholdValue))
					tm.setAlert(alertKey, diskUsage, float64(diskThresholdValue))
				} else {
				}
			} else {
				// Check if we need to send recovery notification
				if tm.shouldSendRecoveryAlert(alertKey) {
					
					message := fmt.Sprintf("✅ Disk Recovery: Server %s disk usage is back to normal: %.2f%% (threshold: %d%%)", 
						server.Name, diskUsage, diskThresholdValue)
					
					tm.sendThresholdRecovery(server, "disk", message, fmt.Sprintf("%.2f%%", diskUsage), fmt.Sprintf("%d%%", diskThresholdValue))
					tm.clearAlert(alertKey)
				}
			}
		}
	}
}

// shouldCreateAlert determines if an alert should be created based on retry count and max retries
func (tm *ThresholdMonitor) shouldCreateAlert(alertKey string, currentValue, threshold float64, maxRetries int) bool {
	alert, exists := tm.activeAlerts[alertKey]
	if !exists {
		return true // No existing alert, create new one
	}
	
	// Check if we've reached max retries
	if alert.RetryCount >= maxRetries {
		return false
	}
	
	// Check if enough time has passed since last alert (resend every 5 minutes)
	timeSinceLastAlert := time.Since(alert.LastAlerted)
	return timeSinceLastAlert > 5*time.Minute
}

// getRetryCount returns the current retry count for an alert
func (tm *ThresholdMonitor) getRetryCount(alertKey string) int {
	if alert, exists := tm.activeAlerts[alertKey]; exists {
		return alert.RetryCount
	}
	return 0
}

// shouldSendRecoveryAlert determines if a recovery alert should be sent
func (tm *ThresholdMonitor) shouldSendRecoveryAlert(alertKey string) bool {
	_, exists := tm.activeAlerts[alertKey]
	return exists // Send recovery only if there was an active alert
}

// setAlert creates or updates an alert with incremented retry count
func (tm *ThresholdMonitor) setAlert(alertKey string, currentValue, threshold float64) {
	alert, exists := tm.activeAlerts[alertKey]
	if exists {
		// Update existing alert and increment retry count
		alert.CurrentValue = currentValue
		alert.LastAlerted = time.Now()
		alert.RetryCount++
	} else {
		// Create new alert
		tm.activeAlerts[alertKey] = &ThresholdAlert{
			IsActive:     true,
			Threshold:    int(threshold),
			CurrentValue: currentValue,
			LastAlerted:  time.Now(),
			RetryCount:   1, // Start with 1 since we're sending the first notification
		}
	}
}

// clearAlert removes an alert
func (tm *ThresholdMonitor) clearAlert(alertKey string) {
	if _, exists := tm.activeAlerts[alertKey]; exists {
		delete(tm.activeAlerts, alertKey)
	}
}

// sendThresholdAlert sends a threshold exceeded notification using resource-specific templates
func (tm *ThresholdMonitor) sendThresholdAlert(server Server, metricType, message string, currentValue, threshold float64, usageStr, thresholdStr string) {
	if server.NotificationID == "" {
		return
	}
	_ = tm.notificationService.SendResourceNotificationWithValues(server, "warning", message, metricType, usageStr, thresholdStr)
}

func (tm *ThresholdMonitor) sendThresholdRecovery(server Server, metricType, message, usageStr, thresholdStr string) {
	if server.NotificationID == "" {
		return
	}
	_ = tm.notificationService.SendResourceNotificationWithValues(server, "up", message, metricType, usageStr, thresholdStr)
}