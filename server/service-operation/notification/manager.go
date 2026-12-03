package notification

import "service-operation/pocketbase"

// NotificationManager coordinates notification delivery across servers, uptime services, and SSL checks.
type NotificationManager struct {
	pbClient      *pocketbase.PocketBaseClient
	services      map[string]NotificationService
	serverManager *ServerNotificationManager
	uptimeManager *UptimeNotificationManager
	sslManager    *SSLNotificationManager
}

func NewNotificationManager(pbClient *pocketbase.PocketBaseClient) *NotificationManager {
	services := map[string]NotificationService{
		"telegram":    NotifierFunc(sendTelegram),
		"signal":      NotifierFunc(sendSignal),
		"discord":     NotifierFunc(sendDiscord),
		"slack":       NotifierFunc(sendSlack),
		"google_chat": NotifierFunc(sendGoogleChat),
		"email":       NewEmailService(),
		"webhook":     NotifierFunc(sendWebhook),
		"ntfy":        NotifierFunc(sendNtfy),
		"pushover":    NotifierFunc(sendPushover),
		"notifiarr":   NotifierFunc(sendNotifiarr),
		"gotify":      NotifierFunc(sendGotify),
		"matrix":      NotifierFunc(sendMatrix),
	}

	return &NotificationManager{
		pbClient:      pbClient,
		services:      services,
		serverManager: NewServerNotificationManager(pbClient, services),
		uptimeManager: NewUptimeNotificationManager(pbClient, services),
		sslManager:    NewSSLNotificationManager(pbClient, services),
	}
}

func (nm *NotificationManager) SendServiceNotification(payload *NotificationPayload, notificationID, templateID string) error {
	return nm.serverManager.SendServiceNotification(payload, notificationID, templateID)
}

func (nm *NotificationManager) SendResourceNotification(payload *NotificationPayload, notificationID, templateID, resourceType string) error {
	return nm.serverManager.SendResourceNotification(payload, notificationID, templateID, resourceType)
}

func (nm *NotificationManager) SendUptimeServiceNotification(payload *NotificationPayload, notificationID, templateID string) error {
	return nm.uptimeManager.SendUptimeServiceNotification(payload, notificationID, templateID)
}

func (nm *NotificationManager) SendSSLNotification(payload *NotificationPayload, notificationID, templateID string) error {
	return nm.sslManager.SendSSLNotification(payload, notificationID, templateID)
}
