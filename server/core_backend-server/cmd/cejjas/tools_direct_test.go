package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestSanitizeHostTarget(t *testing.T) {
	validCases := []struct {
		in   string
		want string
	}{
		{"127.0.0.1", "127.0.0.1"},
		{"192.168.53.62:8090", "192.168.53.62"},
		{"https://App.Example.COM:8443/health", "app.example.com"},
		{"localhost/api", "localhost"},
		{"::1", "::1"},
	}
	for _, tc := range validCases {
		got, err := sanitizeHostTarget(tc.in)
		if err != nil {
			t.Errorf("sanitizeHostTarget(%q) unexpected error: %v", tc.in, err)
			continue
		}
		if got != tc.want {
			t.Errorf("sanitizeHostTarget(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}

	invalidCases := []string{
		"",
		"-sS",
		"--script=vuln",
		"127.0.0.1; id",
		"127.0.0.1 && whoami",
		"host$(id).local",
		"host`id`.local",
		"127.0.0.1 -p 22",
	}
	for _, bad := range invalidCases {
		if got, err := sanitizeHostTarget(bad); err == nil {
			t.Errorf("sanitizeHostTarget(%q) succeeded with %q; expected rejection", bad, got)
		}
	}
}

func TestSanitizeHTTPTarget(t *testing.T) {
	got, err := sanitizeHTTPTarget("192.168.1.10:8090")
	if err != nil || got != "http://192.168.1.10:8090" {
		t.Fatalf("expected http://192.168.1.10:8090, got %q err=%v", got, err)
	}

	got, err = sanitizeHTTPTarget("https://status.example.com:8443/api#frag")
	if err != nil || got != "https://status.example.com:8443/api" {
		t.Fatalf("expected https://status.example.com:8443/api, got %q err=%v", got, err)
	}

	rejected := []string{
		"",
		"file:///etc/passwd",
		"gopher://127.0.0.1:6379/_INFO",
		"http://user:pass@127.0.0.1:8090",
		"-u http://127.0.0.1",
		"http://127.0.0.1:99999",
		"http://127.0.0.1;rm -rf /",
	}
	for _, bad := range rejected {
		if res, err := sanitizeHTTPTarget(bad); err == nil {
			t.Errorf("sanitizeHTTPTarget(%q) succeeded with %q; expected rejection", bad, res)
		}
	}
}

func TestValidatePortListCSV(t *testing.T) {
	got, err := validatePortListCSV("80, 443, 8090, 80")
	if err != nil || got != "80,443,8090" {
		t.Fatalf("expected 80,443,8090, got %q err=%v", got, err)
	}

	for _, bad := range []string{"", "0", "70000", "22-80", "22;id"} {
		if _, err := validatePortListCSV(bad); err == nil {
			t.Errorf("validatePortListCSV(%q) expected error", bad)
		}
	}
}

func TestBuildNmapArgsProfiles(t *testing.T) {
	profile, args, _, err := buildNmapArgs("quick", "127.0.0.1", "")
	if err != nil {
		t.Fatalf("quick profile error: %v", err)
	}
	if profile != "quick" || !slices.Contains(args, "-sT") || !slices.Contains(args, "-oX") {
		t.Fatalf("unexpected quick args: %v", args)
	}

	_, _, _, err = buildNmapArgs("exploit", "127.0.0.1", "")
	if err == nil {
		t.Fatalf("expected unsupported profile to fail")
	}
}

func TestBuildNucleiArgsExcludesIntrusiveTags(t *testing.T) {
	profile, args, _, err := buildNucleiArgs("headers-tls", "https://example.com")
	if err != nil {
		t.Fatalf("headers-tls error: %v", err)
	}
	if profile != "headers-tls" {
		t.Fatalf("unexpected profile %q", profile)
	}
	joined := strings.Join(args, " ")
	if !strings.Contains(joined, "-etags dos,fuzz,intrusive,bruteforce") {
		t.Fatalf("expected intrusive exclusion tags in args: %s", joined)
	}
	if !strings.Contains(joined, "-jsonl") || !strings.Contains(joined, "-rl 20") {
		t.Fatalf("expected jsonl and conservative rate limit in args: %s", joined)
	}
}

func TestParseNmapXML(t *testing.T) {
	sample := []byte(`Warning: some notice before xml
<?xml version="1.0" encoding="UTF-8"?>
<nmaprun scanner="nmap" version="7.95">
  <host>
    <status state="up" />
    <address addr="192.168.53.62" addrtype="ipv4" />
    <hostnames><hostname name="cejjas-lab.local" type="PTR" /></hostnames>
    <ports>
      <port protocol="tcp" portid="8090">
        <state state="open" reason="syn-ack" />
        <service name="http" product="PocketBase" version="0.25" />
      </port>
      <port protocol="tcp" portid="22">
        <state state="open" reason="syn-ack" />
        <service name="ssh" product="OpenSSH" version="9.6" />
      </port>
    </ports>
  </host>
  <runstats><finished elapsed="1.42" summary="1 host up" /></runstats>
</nmaprun>`)

	hosts, openCount, version, elapsed, err := parseNmapXML(sample)
	if err != nil {
		t.Fatalf("parseNmapXML failed: %v", err)
	}
	if version != "7.95" || elapsed != "1.42" || openCount != 2 || len(hosts) != 1 {
		t.Fatalf("unexpected metadata version=%q elapsed=%q open=%d hosts=%d", version, elapsed, openCount, len(hosts))
	}
	if hosts[0].Ports[0].Port != 22 || hosts[0].Ports[1].Port != 8090 {
		t.Fatalf("expected sorted ports 22, 8090; got %+v", hosts[0].Ports)
	}

	errSample := []byte(`<?xml version="1.0"?><nmaprun version="7.95"><runstats><finished elapsed="0.05" exit="error" errormsg="NSE: could not locate nse_main.lua"/></runstats></nmaprun>`)
	if _, _, _, _, err := parseNmapXML(errSample); err == nil || !strings.Contains(err.Error(), "nse_main.lua") {
		t.Fatalf("expected parseNmapXML to surface XML finished exit=error, got err=%v", err)
	}
}

func TestParseNucleiJSONL(t *testing.T) {
	sample := []byte(strings.Join([]string{
		`{"template-id":"http-missing-security-headers","type":"http","host":"https://app.local","matched-at":"https://app.local","info":{"name":"Missing Security Headers","severity":"info","tags":["headers","misconfig"]}}`,
		`{"template-id":"tls-deprecated-1-0","type":"ssl","host":"app.local:443","matched-at":"app.local:443","info":{"name":"Deprecated TLS 1.0 Enabled","severity":"high","tags":"ssl,tls","classification":{"cve-id":["CVE-2011-3389"]}}}`,
		`{"template-id":"exposed-metrics","type":"http","host":"https://app.local","matched-at":"https://app.local/metrics","info":{"name":"Prometheus Metrics Exposed","severity":"medium","tags":["exposure"]}}`,
	}, "\n"))

	findings, counts := parseNucleiJSONL(sample)
	if len(findings) != 3 {
		t.Fatalf("expected 3 findings, got %d", len(findings))
	}
	if counts.High != 1 || counts.Medium != 1 || counts.Info != 1 {
		t.Fatalf("unexpected counts: %+v", counts)
	}
	// Highest severity first
	if findings[0].Severity != "high" || findings[1].Severity != "medium" || findings[2].Severity != "info" {
		t.Fatalf("findings not sorted by severity: %+v", findings)
	}
	if len(findings[0].CVEIDs) != 1 || findings[0].CVEIDs[0] != "CVE-2011-3389" {
		t.Fatalf("expected CVE parsing, got %+v", findings[0].CVEIDs)
	}
}

func TestPrometheusClientAndBlackboxParser(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/-/healthy":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte("Prometheus Server is Healthy.\n"))
		case "/api/v1/targets":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{
				"status":"success",
				"data":{"activeTargets":[
					{"labels":{"job":"cejjas","instance":"127.0.0.1:8090"},"scrapeUrl":"http://127.0.0.1:8090/metrics","health":"up","lastScrapeDuration":0.012},
					{"labels":{"job":"blackbox","instance":"https://down.local"},"scrapeUrl":"http://127.0.0.1:9115/probe","health":"down","lastError":"connection refused","lastScrapeDuration":0.25}
				]}
			}`))
		case "/api/v1/query":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{
				"status":"success",
				"data":{"resultType":"vector","result":[
					{"metric":{"job":"cejjas","instance":"127.0.0.1:8090"},"value":[1700000000,"1"]}
				]}
			}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	ctx := context.Background()
	if !probeHTTPHealth(ctx, srv.URL+"/-/healthy") {
		t.Fatalf("expected healthy prometheus mock")
	}

	targets, err := fetchPrometheusTargets(ctx, srv.URL)
	if err != nil || len(targets) != 2 {
		t.Fatalf("expected 2 targets, got %d err=%v", len(targets), err)
	}
	// Down target sorted first for visibility
	if targets[0].Health != "down" {
		t.Fatalf("expected down target sorted first, got %+v", targets)
	}

	resType, series, err := runPrometheusInstantQuery(ctx, srv.URL, "up")
	if err != nil || resType != "vector" || len(series) != 1 || series[0].Value != 1 {
		t.Fatalf("unexpected query result type=%q series=%+v err=%v", resType, series, err)
	}

	bbRaw := []byte("# HELP probe_success Displays whether or not the probe was a success\nprobe_success 1\nprobe_duration_seconds 0.0452\nprobe_http_status_code 200\nprobe_ssl_earliest_cert_expiry 1893456000\n")
	metrics := parseBlackboxPrometheusMetrics(bbRaw)
	if metrics["probe_success"] != 1 || metrics["probe_http_status_code"] != 200 {
		t.Fatalf("unexpected blackbox metrics: %+v", metrics)
	}
}
