// CEJJAS Monitor — Módulo Directo de Nmap (Inventario Seguro de Puertos y Servicios)
// Autor: Cesar Valenzuela
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"os/exec"
	"sort"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

type NmapScanRequest struct {
	Target      string `json:"target"`
	TargetLabel string `json:"target_label,omitempty"`
	Profile     string `json:"profile,omitempty"`      // quick | services | web | custom-ports
	CustomPorts string `json:"custom_ports,omitempty"` // comma-separated up to 20 ports (when profile=custom-ports)
}

type NmapPortResult struct {
	Port      int    `json:"port"`
	Protocol  string `json:"protocol"`
	State     string `json:"state"`
	Reason    string `json:"reason,omitempty"`
	Service   string `json:"service,omitempty"`
	Product   string `json:"product,omitempty"`
	Version   string `json:"version,omitempty"`
	ExtraInfo string `json:"extra_info,omitempty"`
}

type NmapHostResult struct {
	Address  string           `json:"address"`
	AddrType string           `json:"addr_type,omitempty"`
	Hostname string           `json:"hostname,omitempty"`
	Status   string           `json:"status"`
	Ports    []NmapPortResult `json:"ports"`
}

type NmapScanResponse struct {
	RunID          string           `json:"run_id,omitempty"`
	Tool           string           `json:"tool"`
	Target         string           `json:"target"`
	TargetLabel    string           `json:"target_label,omitempty"`
	Profile        string           `json:"profile"`
	Status         string           `json:"status"` // ok | warning | error
	NmapVersion    string           `json:"nmap_version,omitempty"`
	CommandPreview string           `json:"command_preview"`
	DurationMs     int64            `json:"duration_ms"`
	ElapsedSec     string           `json:"elapsed_sec,omitempty"`
	OpenPortsCount int              `json:"open_ports_count"`
	Hosts          []NmapHostResult `json:"hosts"`
	Summary        string           `json:"summary"`
	Error          string           `json:"error,omitempty"`
	ExecutedAt     string           `json:"executed_at"`
}

// cappedBuffer protects backend memory from unbounded child-process output.
type cappedBuffer struct {
	buf       bytes.Buffer
	limit     int
	truncated bool
}

func newCappedBuffer(limit int) *cappedBuffer {
	if limit <= 0 {
		limit = maxToolOutputBytes
	}
	return &cappedBuffer{limit: limit}
}

func (c *cappedBuffer) Write(p []byte) (int, error) {
	origLen := len(p)
	remaining := c.limit - c.buf.Len()
	if remaining <= 0 {
		c.truncated = true
		return origLen, nil
	}
	if len(p) > remaining {
		c.truncated = true
		p = p[:remaining]
	}
	_, _ = c.buf.Write(p)
	return origLen, nil
}

func (c *cappedBuffer) Bytes() []byte { return c.buf.Bytes() }
func (c *cappedBuffer) String() string { return c.buf.String() }

// Internal XML mapping for `nmap -oX -`
type nmapXMLRun struct {
	Version string         `xml:"version,attr"`
	Hosts   []nmapXMLHost  `xml:"host"`
	Stats   nmapXMLRunStat `xml:"runstats"`
}

type nmapXMLRunStat struct {
	Finished struct {
		Elapsed  string `xml:"elapsed,attr"`
		Summary  string `xml:"summary,attr"`
		Exit     string `xml:"exit,attr"`
		ErrorMsg string `xml:"errormsg,attr"`
	} `xml:"finished"`
}

type nmapXMLHost struct {
	Status struct {
		State string `xml:"state,attr"`
	} `xml:"status"`
	Addresses []struct {
		Addr     string `xml:"addr,attr"`
		AddrType string `xml:"addrtype,attr"`
	} `xml:"address"`
	Hostnames struct {
		Items []struct {
			Name string `xml:"name,attr"`
		} `xml:"hostname"`
	} `xml:"hostnames"`
	Ports struct {
		Items []struct {
			Protocol string `xml:"protocol,attr"`
			PortID   int    `xml:"portid,attr"`
			State    struct {
				State  string `xml:"state,attr"`
				Reason string `xml:"reason,attr"`
			} `xml:"state"`
			Service struct {
				Name      string `xml:"name,attr"`
				Product   string `xml:"product,attr"`
				Version   string `xml:"version,attr"`
				ExtraInfo string `xml:"extrainfo,attr"`
			} `xml:"service"`
		} `xml:"port"`
	} `xml:"ports"`
}

func findNmapBinary() string {
	return findExecutable(
		[]string{"nmap", "nmap.exe"},
		[]string{
			`C:\Program Files (x86)\Nmap\nmap.exe`,
			`C:\Program Files\Nmap\nmap.exe`,
		},
	)
}

func detectNmapStatus(ctx context.Context) DirectToolBinaryStatus {
	bin := findNmapBinary()
	st := DirectToolBinaryStatus{
		Available:          bin != "",
		BinaryPath:         bin,
		InstallHintLinux:   "sudo apt update && sudo apt install -y nmap",
		InstallHintWindows: "winget install -e --id Insecure.Nmap",
	}
	if bin != "" {
		st.Version = probeBinaryVersion(ctx, bin, "--version")
	}
	return st
}

// buildNmapArgs constructs strictly non-intrusive, fixed-profile Nmap arguments.
// Never accepts arbitrary user flags; uses TCP connect (-sT) so it works without root privileges.
func buildNmapArgs(profile, target, customPorts string) (string, []string, time.Duration, error) {
	norm := strings.ToLower(strings.TrimSpace(profile))
	if norm == "" {
		norm = "quick"
	}

	switch norm {
	case "quick":
		return norm, []string{"-sT", "-T3", "--top-ports", "100", "-Pn", "--open", "-oX", "-", target}, 45 * time.Second, nil
	case "services":
		return norm, []string{"-sT", "-sV", "--version-light", "-T3", "--top-ports", "100", "-Pn", "--open", "-oX", "-", target}, 75 * time.Second, nil
	case "web":
		return norm, []string{"-sT", "-sV", "--version-light", "-p", "80,443,8080,8443,3000,5000,8000,8090,9090,9115", "-Pn", "-oX", "-", target}, 45 * time.Second, nil
	case "custom-ports":
		validPorts, err := validatePortListCSV(customPorts)
		if err != nil {
			return "", nil, 0, err
		}
		return norm, []string{"-sT", "-sV", "--version-light", "-p", validPorts, "-Pn", "-oX", "-", target}, 45 * time.Second, nil
	default:
		return "", nil, 0, fmt.Errorf("unsupported nmap profile %q (expected quick, services, web, or custom-ports)", profile)
	}
}

func parseNmapXML(raw []byte) ([]NmapHostResult, int, string, string, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return nil, 0, "", "", fmt.Errorf("empty nmap XML output")
	}

	// Nmap occasionally emits non-XML warning banners before <?xml ...?>
	if idx := bytes.Index(trimmed, []byte("<nmaprun")); idx > 0 {
		trimmed = trimmed[idx:]
	}

	var parsed nmapXMLRun
	if err := xml.Unmarshal(trimmed, &parsed); err != nil {
		return nil, 0, "", "", fmt.Errorf("failed to parse nmap XML: %w", err)
	}
	if strings.EqualFold(strings.TrimSpace(parsed.Stats.Finished.Exit), "error") {
		errMsg := strings.TrimSpace(parsed.Stats.Finished.ErrorMsg)
		if errMsg == "" {
			errMsg = "nmap scan exited with error"
		}
		return nil, 0, parsed.Version, parsed.Stats.Finished.Elapsed, fmt.Errorf("%s", errMsg)
	}

	hosts := make([]NmapHostResult, 0, len(parsed.Hosts))
	openTotal := 0

	for _, h := range parsed.Hosts {
		hostRes := NmapHostResult{
			Status: h.Status.State,
			Ports:  make([]NmapPortResult, 0, len(h.Ports.Items)),
		}
		for _, a := range h.Addresses {
			if a.AddrType == "ipv4" || a.AddrType == "ipv6" || hostRes.Address == "" {
				hostRes.Address = a.Addr
				hostRes.AddrType = a.AddrType
				if a.AddrType == "ipv4" || a.AddrType == "ipv6" {
					break
				}
			}
		}
		if len(h.Hostnames.Items) > 0 {
			hostRes.Hostname = h.Hostnames.Items[0].Name
		}

		for _, p := range h.Ports.Items {
			pr := NmapPortResult{
				Port:      p.PortID,
				Protocol:  p.Protocol,
				State:     p.State.State,
				Reason:    p.State.Reason,
				Service:   p.Service.Name,
				Product:   p.Service.Product,
				Version:   p.Service.Version,
				ExtraInfo: p.Service.ExtraInfo,
			}
			if pr.State == "open" || pr.State == "open|filtered" {
				openTotal++
			}
			hostRes.Ports = append(hostRes.Ports, pr)
		}

		sort.SliceStable(hostRes.Ports, func(i, j int) bool {
			return hostRes.Ports[i].Port < hostRes.Ports[j].Port
		})
		hosts = append(hosts, hostRes)
	}

	return hosts, openTotal, parsed.Version, parsed.Stats.Finished.Elapsed, nil
}

func registerNmapRoutes(e *core.ServeEvent) {
	e.Router.POST("/api/cejjas/tools/nmap", func(re *core.RequestEvent) error {
		actorID, actorEmail, actorRole, ok := requireTechnicalRoleGuard(e.App, re)
		if !ok {
			return nil
		}

		body, err := io.ReadAll(io.LimitReader(re.Request.Body, 16*1024))
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "failed to read request body"})
		}

		var req NmapScanRequest
		if err := json.Unmarshal(body, &req); err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": "invalid JSON payload"})
		}

		target, err := sanitizeHostTarget(req.Target)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": err.Error()})
		}

		profile, args, timeout, err := buildNmapArgs(req.Profile, target, req.CustomPorts)
		if err != nil {
			return re.JSON(http.StatusBadRequest, map[string]any{"error": err.Error()})
		}

		binPath := findNmapBinary()
		if binPath == "" {
			return re.JSON(http.StatusServiceUnavailable, map[string]any{
				"error":                "Nmap no está instalado en este servidor. Instálalo para ejecutar escaneos de puertos.",
				"tool_unavailable":     true,
				"install_hint_linux":   "sudo apt update && sudo apt install -y nmap",
				"install_hint_windows": "winget install -e --id Insecure.Nmap",
			})
		}

		start := time.Now()
		ctx, cancel := context.WithTimeout(re.Request.Context(), timeout)
		defer cancel()

		cmd := exec.CommandContext(ctx, binPath, args...)
		stdout := newCappedBuffer(maxToolOutputBytes)
		stderr := newCappedBuffer(64 * 1024)
		cmd.Stdout = stdout
		cmd.Stderr = stderr

		runErr := cmd.Run()
		durationMs := time.Since(start).Milliseconds()

		resp := NmapScanResponse{
			Tool:           directToolNmap,
			Target:         target,
			TargetLabel:    truncateRunes(strings.TrimSpace(req.TargetLabel), 160),
			Profile:        profile,
			CommandPreview: "nmap " + strings.Join(args, " "),
			DurationMs:     durationMs,
			Hosts:          []NmapHostResult{},
			ExecutedAt:     time.Now().UTC().Format(time.RFC3339),
		}

		hosts, openCount, version, elapsed, parseErr := parseNmapXML(stdout.Bytes())
		if parseErr != nil {
			resp.Status = "error"
			if ctx.Err() == context.DeadlineExceeded {
				resp.Error = fmt.Sprintf("Tiempo máximo superado (%ds) al escanear %s", int(timeout.Seconds()), target)
			} else if errTxt := strings.TrimSpace(stderr.String()); errTxt != "" {
				resp.Error = truncateRunes(errTxt, 400)
			} else if runErr != nil {
				resp.Error = truncateRunes(runErr.Error(), 400)
			} else {
				resp.Error = parseErr.Error()
			}
			resp.Summary = "Error al ejecutar Nmap: " + resp.Error
			resp.RunID = saveDirectToolRun(e.App, directToolNmap, target, resp.TargetLabel, profile, resp.Status, durationMs, resp.Summary, 0, 0, resp, actorEmail)
			return re.JSON(http.StatusOK, resp)
		}

		resp.NmapVersion = version
		resp.ElapsedSec = elapsed
		resp.Hosts = hosts
		resp.OpenPortsCount = openCount
		resp.Status = "ok"
		if openCount > 0 {
			resp.Summary = fmt.Sprintf("Nmap (%s) detectó %d puerto(s) abierto(s) en %s.", profile, openCount, target)
		} else {
			resp.Summary = fmt.Sprintf("Nmap (%s) finalizó sin puertos abiertos detectados en %s.", profile, target)
		}

		resp.RunID = saveDirectToolRun(
			e.App,
			directToolNmap,
			target,
			resp.TargetLabel,
			profile,
			resp.Status,
			durationMs,
			resp.Summary,
			openCount,
			0,
			resp,
			actorEmail,
		)
		recordSecurityAuditEvent(
			e.App,
			"direct_tool_nmap",
			"info",
			actorID,
			actorEmail,
			actorRole,
			"",
			"/api/cejjas/tools/nmap",
			re.RealIP(),
			fmt.Sprintf("nmap profile=%s target=%s open_ports=%d", profile, target, openCount),
		)

		return re.JSON(http.StatusOK, resp)
	}).Bind(apis.RequireAuth())
}
