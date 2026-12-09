package pocketbase

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

type PocketBaseClient struct {
	baseURL       string
	adminEmail    string
	adminPassword string
	httpClient    *http.Client
	rawClient     *http.Client

	mu    sync.Mutex
	token string
}

type authRoundTripper struct {
	client *PocketBaseClient
	base   http.RoundTripper
}

func (rt *authRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if req == nil {
		return nil, fmt.Errorf("nil request")
	}

	// Only inject auth for requests targeting PocketBase API (skip auth endpoint & health)
	reqURL := req.URL.String()
	isAuthCall := strings.Contains(reqURL, "/auth-with-password") || strings.HasSuffix(req.URL.Path, "/api/health")
	if isAuthCall {
		return rt.base.RoundTrip(req)
	}

	// Buffer small request body so we can replay once if a token expires (401/403).
	var bodyBytes []byte
	if req.Body != nil && req.Body != http.NoBody {
		var err error
		bodyBytes, err = io.ReadAll(req.Body)
		_ = req.Body.Close()
		if err != nil {
			return nil, err
		}
		req.Body = io.NopCloser(bytes.NewReader(bodyBytes))
	}

	tok, _ := rt.client.ensureToken(false)
	attemptReq := req.Clone(req.Context())
	if bodyBytes != nil {
		attemptReq.Body = io.NopCloser(bytes.NewReader(bodyBytes))
	}
	if tok != "" {
		attemptReq.Header.Set("Authorization", "Bearer "+tok)
	}

	resp, err := rt.base.RoundTrip(attemptReq)
	if err != nil {
		return nil, err
	}

	// If unauthorized/forbidden, force a token refresh once and retry.
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()

		freshTok, authErr := rt.client.ensureToken(true)
		if authErr != nil || freshTok == "" {
			// Return original failure response by re-running without valid token? Better: return error.
			return nil, fmt.Errorf("pocketbase service authentication failed: %v", authErr)
		}

		retryReq := req.Clone(req.Context())
		if bodyBytes != nil {
			retryReq.Body = io.NopCloser(bytes.NewReader(bodyBytes))
		}
		retryReq.Header.Set("Authorization", "Bearer "+freshTok)
		return rt.base.RoundTrip(retryReq)
	}

	return resp, nil
}

func envDefault(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func NewPocketBaseClient(baseURL string) (*PocketBaseClient, error) {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = "http://127.0.0.1:8090"
	}
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")

	c := &PocketBaseClient{
		baseURL:       baseURL,
		adminEmail:    envDefault("CEJJAS_ADMIN_EMAIL", "admin@admin.com"),
		adminPassword: envDefault("CEJJAS_ADMIN_PASSWORD", "admin"),
		rawClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
	c.httpClient = &http.Client{
		Timeout: 30 * time.Second,
		Transport: &authRoundTripper{
			client: c,
			base:   http.DefaultTransport,
		},
	}
	return c, nil
}

func (c *PocketBaseClient) ensureToken(forceRefresh bool) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if !forceRefresh && c.token != "" {
		return c.token, nil
	}

	payload, err := json.Marshal(map[string]string{
		"identity": c.adminEmail,
		"password": c.adminPassword,
	})
	if err != nil {
		return "", err
	}

	authURL := fmt.Sprintf("%s/api/collections/_superusers/auth-with-password", c.baseURL)
	resp, err := c.rawClient.Post(authURL, "application/json", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("superuser auth returned HTTP %d", resp.StatusCode)
	}

	var decoded struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64*1024)).Decode(&decoded); err != nil {
		return "", err
	}
	if strings.TrimSpace(decoded.Token) == "" {
		return "", fmt.Errorf("empty token returned from PocketBase")
	}

	c.token = strings.TrimSpace(decoded.Token)
	return c.token, nil
}

func (c *PocketBaseClient) GetBaseURL() string {
	return c.baseURL
}

func (c *PocketBaseClient) TestConnection() error {
	resp, err := c.rawClient.Get(fmt.Sprintf("%s/api/health", c.baseURL))
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("PocketBase health check failed with status: %d", resp.StatusCode)
	}

	// Best-effort initial superuser authentication (also retried lazily on first API call).
	_, _ = c.ensureToken(false)
	return nil
}

func (c *PocketBaseClient) IsAuthenticated() bool {
	tok, err := c.ensureToken(false)
	return err == nil && tok != ""
}
