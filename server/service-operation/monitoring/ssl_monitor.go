package monitoring

import (
	"fmt"
	"log"
	"time"

	"service-operation/operations"
	"service-operation/pocketbase"
	"service-operation/types"
)

type SSLMonitoringService struct {
	pbClient   *pocketbase.PocketBaseClient
	stopChan   chan bool
	retryQueue map[string]int
	maxRetries int
}

func NewSSLMonitoringService(pbClient *pocketbase.PocketBaseClient) *SSLMonitoringService {
	return &SSLMonitoringService{
		pbClient:   pbClient,
		stopChan:   make(chan bool),
		retryQueue: make(map[string]int),
		maxRetries: 3,
	}
}

func (s *SSLMonitoringService) Start() {
	ticker := time.NewTicker(1 * time.Minute)
	defer ticker.Stop()

	for {
		select {
		case <-ticker.C:
			s.checkSSLCertificates()
		case <-s.stopChan:
			return
		}
	}
}

func (s *SSLMonitoringService) Stop() {
	s.stopChan <- true
}

func (s *SSLMonitoringService) checkSSLCertificates() {
	certificates, err := s.pbClient.GetSSLCertificates()
	if err != nil {
		log.Printf("ssl monitor: fetch certificates: %v", err)
		return
	}

	for _, cert := range certificates {
		if s.shouldCheckCertificate(cert) {
			go s.checkSingleCertificateWithRetry(cert)
		}
	}
}

func (s *SSLMonitoringService) shouldCheckCertificate(cert types.SSLCertificate) bool {
	now := time.Now()

	if cert.CheckAt != "" {
		if checkAt, err := s.parseFlexibleTime(cert.CheckAt); err == nil {
			return !now.Before(checkAt)
		}
	}

	if cert.Updated == "" {
		return true
	}

	lastCheck, err := s.parseFlexibleTime(cert.Updated)
	if err != nil {
		return true
	}

	checkIntervalDays := cert.CheckInterval
	if checkIntervalDays <= 0 {
		checkIntervalDays = 1
	}

	adjustedIntervalDays := s.adjustCheckIntervalDays(cert, checkIntervalDays)
	nextCheck := lastCheck.Add(time.Duration(adjustedIntervalDays) * 24 * time.Hour)
	return now.After(nextCheck)
}

func (s *SSLMonitoringService) parseFlexibleTime(timeStr string) (time.Time, error) {
	formats := []string{
		time.RFC3339,
		time.RFC3339Nano,
		"2006-01-02 15:04:05.999Z",
		"2006-01-02 15:04:05.999999Z",
		"2006-01-02 15:04:05Z",
		"2006-01-02T15:04:05.999Z",
		"2006-01-02T15:04:05.999999Z",
		"2006-01-02T15:04:05Z",
		"2006-01-02 15:04:05.999999999 -0700 MST",
		"2006-01-02 15:04:05.999999 -0700 MST",
		"2006-01-02 15:04:05 -0700 MST",
		"2006-01-02 15:04:05.999999999",
		"2006-01-02 15:04:05.999999",
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05.999999999Z",
	}

	for _, format := range formats {
		if t, err := time.Parse(format, timeStr); err == nil {
			return t, nil
		}
	}

	return time.Time{}, fmt.Errorf("unable to parse time string: %s", timeStr)
}

func (s *SSLMonitoringService) adjustCheckIntervalDays(cert types.SSLCertificate, defaultIntervalDays int) int {
	if cert.DaysLeft <= 7 || cert.Status == "error" {
		return 1
	}
	if cert.DaysLeft <= 30 && defaultIntervalDays > 2 {
		return 2
	}
	return defaultIntervalDays
}

func (s *SSLMonitoringService) checkSingleCertificateWithRetry(cert types.SSLCertificate) {
	retryCount := s.retryQueue[cert.ID]
	result, err := s.performSSLCheck(cert.Domain)

	if err != nil && retryCount < s.maxRetries {
		s.retryQueue[cert.ID] = retryCount + 1
		go func() {
			time.Sleep(time.Duration((retryCount+1)*30) * time.Second)
			s.checkSingleCertificateWithRetry(cert)
		}()
		return
	}

	delete(s.retryQueue, cert.ID)
	if err != nil {
		s.updateCertificateWithError(cert, err)
		return
	}

	s.updateCertificateWithResults(cert, result)
}

func (s *SSLMonitoringService) performSSLCheck(domain string) (*types.OperationResult, error) {
	result, err := operations.NewSSLOperation(30 * time.Second).Execute(domain)
	if err != nil {
		return nil, err
	}
	if result == nil {
		return nil, fmt.Errorf("SSL check returned nil result")
	}
	return result, nil
}

func (s *SSLMonitoringService) updateCertificateWithError(cert types.SSLCertificate, err error) {
	checkIntervalDays := cert.CheckInterval
	if checkIntervalDays <= 0 {
		checkIntervalDays = 1
	}
	errorIntervalDays := checkIntervalDays / 2
	if errorIntervalDays < 1 {
		errorIntervalDays = 1
	}

	updateData := map[string]interface{}{
		"status":        "error",
		"updated":       time.Now().Format(time.RFC3339),
		"error_message": err.Error(),
		"check_at":      time.Now().Add(time.Duration(errorIntervalDays) * 24 * time.Hour).Format(time.RFC3339),
	}

	if updateErr := s.pbClient.UpdateSSLCertificate(cert.ID, updateData); updateErr != nil {
		log.Printf("ssl monitor: update error status for %s: %v", cert.Domain, updateErr)
	}
}

func (s *SSLMonitoringService) updateCertificateWithResults(cert types.SSLCertificate, result *types.OperationResult) {
	checkIntervalDays := cert.CheckInterval
	if checkIntervalDays <= 0 {
		checkIntervalDays = 1
	}
	adjustedIntervalDays := s.adjustCheckIntervalDays(cert, checkIntervalDays)

	updateData := map[string]interface{}{
		"status":               getSSLStatus(result),
		"valid_from":           result.SSLValidFrom.Format(time.RFC3339),
		"valid_till":           result.SSLValidTill.Format(time.RFC3339),
		"days_left":            result.SSLDaysLeft,
		"valid_days_to_expire": result.SSLDaysLeft,
		"resolved_ip":          result.SSLResolvedIP,
		"issuer_cn":            result.SSLIssuer,
		"issued_to":            result.SSLSubject,
		"serial_number":        result.SSLSerialNumber,
		"cert_alg":             result.SSLAlgorithm,
		"cert_sans":            result.SSLSANs,
		"updated":              time.Now().Format(time.RFC3339),
		"error_message":        "",
		"check_at":             time.Now().Add(time.Duration(adjustedIntervalDays) * 24 * time.Hour).Format(time.RFC3339),
	}

	if err := s.pbClient.UpdateSSLCertificate(cert.ID, updateData); err != nil {
		log.Printf("ssl monitor: update results for %s: %v", cert.Domain, err)
	}
}

func getSSLStatus(result *types.OperationResult) string {
	if !result.Success {
		return "error"
	}
	if result.SSLDaysLeft <= 0 {
		return "expired"
	}
	if result.SSLDaysLeft <= 7 {
		return "critical"
	}
	if result.SSLDaysLeft <= 30 {
		return "expiring_soon"
	}
	return "valid"
}
