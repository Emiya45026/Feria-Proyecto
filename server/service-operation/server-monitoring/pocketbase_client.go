package servermonitoring

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"time"

	"service-operation/pocketbase"
)

// ServerMetrics represents server metrics record in PocketBase
type ServerMetrics struct {
	ID             string `json:"id"`
	ServerID       string `json:"server_id"`
	Timestamp      string `json:"timestamp"` // Changed to string for custom parsing
	RAMTotal       string `json:"ram_total"`
	RAMUsed        string `json:"ram_used"`
	RAMFree        string `json:"ram_free"`
	CPUCores       string `json:"cpu_cores"`
	CPUUsage       string `json:"cpu_usage"`
	CPUFree        string `json:"cpu_free"`
	DiskTotal      string `json:"disk_total"`
	DiskUsed        string `json:"disk_used"`
	DiskFree        string `json:"disk_free"`
	Status         string `json:"status"`
	NetworkRxBytes int64  `json:"network_rx_bytes"`
	NetworkTxBytes int64  `json:"network_tx_bytes"`
	NetworkRxSpeed int64  `json:"network_rx_speed"`
	NetworkTxSpeed int64  `json:"network_tx_speed"`
	Created        string `json:"created"` // Changed to string for custom parsing
	Updated        string `json:"updated"` // Changed to string for custom parsing
}

// ParsedServerMetrics represents ServerMetrics with parsed time fields
type ParsedServerMetrics struct {
	ServerMetrics
	CreatedTime   time.Time
	UpdatedTime   time.Time
	TimestampTime time.Time
}

// ParseServerMetrics converts ServerMetrics to ParsedServerMetrics with proper time parsing
func ParseServerMetrics(sm ServerMetrics) (ParsedServerMetrics, error) {
	psm := ParsedServerMetrics{ServerMetrics: sm}
	
	var err error
	
	// Parse Created time
	if sm.Created != "" {
		psm.CreatedTime, err = parsePocketBaseTime(sm.Created)
		if err != nil {
			log.Printf("Warning: Failed to parse Created time '%s': %v", sm.Created, err)
		}
	}
	
	// Parse Updated time
	if sm.Updated != "" {
		psm.UpdatedTime, err = parsePocketBaseTime(sm.Updated)
		if err != nil {
			log.Printf("Warning: Failed to parse Updated time '%s': %v", sm.Updated, err)
		}
	}
	
	// Parse Timestamp
	if sm.Timestamp != "" {
		psm.TimestampTime, err = parsePocketBaseTime(sm.Timestamp)
		if err != nil {
			log.Printf("Warning: Failed to parse Timestamp '%s': %v", sm.Timestamp, err)
		}
	}
	
	return psm, nil
}

// parsePocketBaseTime parses PocketBase time format "2025-08-11 13:09:13.243Z"
func parsePocketBaseTime(timeStr string) (time.Time, error) {
	// First try the PocketBase format with space separator
	if t, err := time.Parse("2006-01-02 15:04:05.000Z", timeStr); err == nil {
		return t, nil
	}
	
	// Fallback to RFC3339 format with T separator
	if t, err := time.Parse(time.RFC3339, timeStr); err == nil {
		return t, nil
	}
	
	// Fallback to RFC3339Nano format
	if t, err := time.Parse(time.RFC3339Nano, timeStr); err == nil {
		return t, nil
	}
	
	return time.Time{}, fmt.Errorf("unable to parse time string: %s", timeStr)
}

// ServerPocketBaseClient is a wrapper around the PocketBase client for server monitoring
type ServerPocketBaseClient struct {
	client *pocketbase.PocketBaseClient
}

// NewServerPocketBaseClient creates a new server PocketBase client
func NewServerPocketBaseClient(client *pocketbase.PocketBaseClient) *ServerPocketBaseClient {
	return &ServerPocketBaseClient{
		client: client,
	}
}

func (spc *ServerPocketBaseClient) GetServerThreshold(thresholdID string) (*ServerThreshold, error) {
	if thresholdID == "" {
		return nil, nil
	}

	reqURL := fmt.Sprintf("%s/api/collections/server_threshold_templates/records/%s", spc.client.GetBaseURL(), thresholdID)
	resp, err := spc.client.GetHTTPClient().Get(reqURL)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("failed to fetch server threshold, status: %d", resp.StatusCode)
	}

	var threshold ServerThreshold
	if err := json.NewDecoder(resp.Body).Decode(&threshold); err != nil {
		return nil, err
	}
	return &threshold, nil
}

func (spc *ServerPocketBaseClient) GetAllServers() ([]Server, error) {
	reqURL := fmt.Sprintf("%s/api/collections/servers/records?perPage=500", spc.client.GetBaseURL())
	resp, err := spc.client.GetHTTPClient().Get(reqURL)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("failed to fetch servers, status: %d", resp.StatusCode)
	}

	var response struct {
		Items []Server `json:"items"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&response); err != nil {
		return nil, err
	}
	return response.Items, nil
}

func (spc *ServerPocketBaseClient) GetLatestServerMetrics(serverID string, timeout time.Duration) ([]ParsedServerMetrics, error) {
	cutoff := time.Now().Add(-timeout).UTC().Format("2006-01-02 15:04:05.000Z")
	filter := fmt.Sprintf("server_id='%s'&&created>'%s'", serverID, cutoff)
	requestURL := fmt.Sprintf("%s/api/collections/server_metrics/records?filter=%s&sort=-created&perPage=1",
		spc.client.GetBaseURL(), url.QueryEscape(filter))

	resp, err := spc.client.GetHTTPClient().Get(requestURL)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("failed to fetch server metrics, status: %d", resp.StatusCode)
	}

	var response struct {
		Items []ServerMetrics `json:"items"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&response); err != nil {
		return nil, err
	}

	var parsedMetrics []ParsedServerMetrics
	for _, metric := range response.Items {
		parsed, err := ParseServerMetrics(metric)
		if err != nil {
			continue
		}
		parsedMetrics = append(parsedMetrics, parsed)
	}
	return parsedMetrics, nil
}

func (spc *ServerPocketBaseClient) UpdateServerStatus(serverID string, status string) error {
	reqURL := fmt.Sprintf("%s/api/collections/servers/records/%s", spc.client.GetBaseURL(), serverID)
	payloadBytes, err := json.Marshal(map[string]interface{}{
		"status":       status,
		"last_checked": time.Now().UTC().Format("2006-01-02 15:04:05.000Z"),
	})
	if err != nil {
		return err
	}

	req, err := http.NewRequest(http.MethodPatch, reqURL, bytes.NewBuffer(payloadBytes))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := spc.client.GetHTTPClient().Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("failed to update server status, status: %d", resp.StatusCode)
	}
	return nil
}