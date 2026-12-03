package servermonitoring

import (
	"fmt"
	"log"
	"strconv"
	"sync"
	"time"

	"service-operation/pocketbase"
)

type StatusAlert struct {
	IsActive    bool
	Status      string
	LastAlerted time.Time
	RetryCount  int
}

type ServerMonitor struct {
	pbClient            *ServerPocketBaseClient
	notificationService *ServerNotificationService
	thresholdMonitor    *ThresholdMonitor
	lastStatuses        map[string]string
	activeStatusAlerts  map[string]*StatusAlert
	mu                  sync.RWMutex
	stopChan            chan bool
	isRunning           bool
}

func NewServerMonitor(pbClient *pocketbase.PocketBaseClient) *ServerMonitor {
	serverPBClient := NewServerPocketBaseClient(pbClient)
	notificationService := NewServerNotificationService(pbClient)
	thresholdMonitor := NewThresholdMonitor(serverPBClient, notificationService)

	return &ServerMonitor{
		pbClient:            serverPBClient,
		notificationService: notificationService,
		thresholdMonitor:    thresholdMonitor,
		lastStatuses:        make(map[string]string),
		activeStatusAlerts:  make(map[string]*StatusAlert),
		stopChan:            make(chan bool),
	}
}

func (sm *ServerMonitor) Start() {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if sm.isRunning {
		return
	}

	sm.isRunning = true
	go sm.monitoringLoop()
}

func (sm *ServerMonitor) Stop() {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if !sm.isRunning {
		return
	}

	sm.isRunning = false
	sm.stopChan <- true
}

func (sm *ServerMonitor) monitoringLoop() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	sm.checkAllServers()

	for {
		select {
		case <-ticker.C:
			sm.checkAllServers()
		case <-sm.stopChan:
			return
		}
	}
}

func (sm *ServerMonitor) checkAllServers() {
	servers, err := sm.pbClient.GetAllServers()
	if err != nil {
		log.Printf("failed to fetch servers: %v", err)
		return
	}

	for _, server := range servers {
		sm.checkServerMetrics(server)
	}
}

func (sm *ServerMonitor) checkServerMetrics(server Server) {
	if server.Status == "paused" {
		return
	}

	currentStatus := "up"
	var message string

	switch server.AgentStatus {
	case "stopped":
		currentStatus = "down"
		message = fmt.Sprintf("🔴 Server %s is DOWN - Agent has stopped running", server.Name)
	case "running":
		metricsTimeout := time.Duration(server.CheckInterval)*time.Minute + 30*time.Second
		if metricsTimeout < 2*time.Minute {
			metricsTimeout = 2 * time.Minute
		}

		metrics, err := sm.pbClient.GetLatestServerMetrics(server.ServerID, metricsTimeout)
		if err != nil {
			log.Printf("failed to fetch metrics for server %s: %v", server.Name, err)
			return
		}

		if len(metrics) == 0 {
			currentStatus = "down"
			message = fmt.Sprintf("🔴 Server %s is DOWN - No metrics received in the last %v (check interval: %d minutes)",
				server.Name, metricsTimeout, server.CheckInterval)
		} else {
			currentStatus = "up"
			age := time.Since(metrics[0].CreatedTime).Round(time.Second)
			message = fmt.Sprintf("✅ Server %s is operational - Latest metrics received %v ago (check interval: %d minutes)",
				server.Name, age, server.CheckInterval)
			sm.thresholdMonitor.CheckServerThresholds(server, metrics)
		}
	default:
		currentStatus = "up"
		message = fmt.Sprintf("⚠️ Server %s has unknown agent status: %s", server.Name, server.AgentStatus)
	}

	sm.mu.Lock()
	sm.lastStatuses[server.ServerID] = currentStatus
	sm.mu.Unlock()

	if server.Status != currentStatus {
		if err := sm.pbClient.UpdateServerStatus(server.ID, currentStatus); err != nil {
			log.Printf("failed to update status for server %s: %v", server.Name, err)
		}
	}

	sm.handleStatusNotifications(server, currentStatus, message)
}

func (sm *ServerMonitor) handleStatusNotifications(server Server, currentStatus, message string) {
	if server.NotificationID == "" {
		return
	}

	maxRetries, err := strconv.Atoi(server.MaxRetries)
	if err != nil {
		maxRetries = 3
	}

	shouldSend := false
	if currentStatus == "down" {
		shouldSend = sm.shouldSendStatusAlert(server.ServerID, maxRetries)
	} else if currentStatus == "up" && sm.shouldSendRecoveryStatusAlert(server.ServerID) {
		shouldSend = true
	}

	if !shouldSend {
		return
	}

	if err := sm.notificationService.SendServerNotification(server, currentStatus, message); err != nil {
		log.Printf("notification failed for server %s: %v", server.Name, err)
		return
	}

	if currentStatus == "down" {
		sm.setStatusAlert(server.ServerID, "down")
	} else if currentStatus == "up" {
		sm.clearStatusAlert(server.ServerID)
	}
}

func (sm *ServerMonitor) shouldSendStatusAlert(serverID string, maxRetries int) bool {
	sm.mu.RLock()
	alert, exists := sm.activeStatusAlerts[serverID]
	sm.mu.RUnlock()

	if !exists {
		return true
	}
	if alert.RetryCount >= maxRetries {
		return false
	}
	return time.Since(alert.LastAlerted) > 5*time.Minute
}

func (sm *ServerMonitor) shouldSendRecoveryStatusAlert(serverID string) bool {
	sm.mu.RLock()
	defer sm.mu.RUnlock()
	_, exists := sm.activeStatusAlerts[serverID]
	return exists
}

func (sm *ServerMonitor) setStatusAlert(serverID, status string) {
	sm.mu.Lock()
	defer sm.mu.Unlock()

	if alert, exists := sm.activeStatusAlerts[serverID]; exists {
		alert.Status = status
		alert.LastAlerted = time.Now()
		alert.RetryCount++
		return
	}

	sm.activeStatusAlerts[serverID] = &StatusAlert{
		IsActive:    true,
		Status:      status,
		LastAlerted: time.Now(),
		RetryCount:  1,
	}
}

func (sm *ServerMonitor) clearStatusAlert(serverID string) {
	sm.mu.Lock()
	defer sm.mu.Unlock()
	delete(sm.activeStatusAlerts, serverID)
}
