package notification

import (
	"log"
	"time"

	"service-operation/pocketbase"
	"service-operation/types"
)

// ServiceNotifier dispatches service-level status notifications.
type ServiceNotifier struct {
	manager *NotificationManager
}

func NewServiceNotifier(pbClient *pocketbase.PocketBaseClient) *ServiceNotifier {
	return &ServiceNotifier{manager: NewNotificationManager(pbClient)}
}

func (sn *ServiceNotifier) NotifyServiceStatus(service pocketbase.Service, result *types.OperationResult) {
	if service.NotificationID == "" {
		return
	}

	payload := &NotificationPayload{
		ServiceName:  service.Name,
		Status:       service.Status,
		Host:         service.Host,
		Port:         service.Port,
		ServiceType:  service.ServiceType,
		ResponseTime: result.ResponseTime.Milliseconds(),
		Timestamp:    time.Now(),
		ErrorMessage: result.Error,
	}

	if err := sn.manager.SendServiceNotification(payload, service.NotificationID, service.TemplateID); err != nil {
		log.Printf("notification error for service %s: %v", service.Name, err)
	}
}

func (sn *ServiceNotifier) NotifyCustom(notificationID, templateID, serviceName, status, message string) error {
	payload := &NotificationPayload{
		ServiceName: serviceName,
		Status:      status,
		Message:     message,
		Timestamp:   time.Now(),
	}
	return sn.manager.SendServiceNotification(payload, notificationID, templateID)
}
