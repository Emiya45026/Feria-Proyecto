package main

import (
	"strings"
	"testing"
)

func TestBuildDeterministicTopologyReview_CompositionStructureAndHealth(t *testing.T) {
	req := AITopologyReviewRequest{
		Language: "es",
		MaxDepth: 4,
		Branches: []string{"Sede Central · Data Center", "Sucursal Norte · Operaciones"},
		Stats: AITopologyStatsInput{
			TotalInfra:    6,
			UpCount:       4,
			LowCount:      1,
			DownCount:     1,
			ImpactedCount: 2,
		},
		Nodes: []AITopologyNodeSummary{
			{ID: "asset-fw", Label: "FortiGate 100F", Kind: "network", HardwareLabel: "Fortinet FortiGate", Branch: "Sede Central · Data Center", Depth: 2, Status: "up", DescendantsCount: 2},
			{ID: "asset-erp", ParentID: "asset-fw", Label: "Dell PowerEdge R750 ERP", Kind: "server", HardwareLabel: "Dell PowerEdge", Branch: "Sede Central · Data Center", Depth: 3, Status: "low", CPUPct: 87.4, RAMPct: 85.0},
			{ID: "asset-ups", ParentID: "asset-fw", Label: "APC Smart-UPS", Kind: "ups_iot", HardwareLabel: "APC Smart-UPS", Branch: "Sede Central · Data Center", Depth: 3, Status: "up"},
			{ID: "asset-sw", Label: "Cisco Catalyst 2960-X PoE", Kind: "network", HardwareLabel: "Cisco Catalyst", Branch: "Sucursal Norte · Operaciones", Depth: 2, Status: "down", DescendantsCount: 2, Reasons: []string{"ICMP Switch PoE CAÍDO"}},
			{ID: "asset-pos1", ParentID: "asset-sw", Label: "Elo POS Caja 01", Kind: "pos", HardwareLabel: "Elo POS", Branch: "Sucursal Norte · Operaciones", Depth: 3, Status: "up", CascadeImpacted: true},
			{ID: "asset-prt1", ParentID: "asset-sw", Label: "Zebra ZD421", Kind: "printer", HardwareLabel: "Zebra ZD421", Branch: "Sucursal Norte · Operaciones", Depth: 3, Status: "up", CascadeImpacted: true},
		},
	}

	res := buildDeterministicTopologyReview(req, aiConfig{Configured: false}, "local")

	if res.Mode != "fallback" {
		t.Fatalf("expected fallback mode, got %q", res.Mode)
	}
	if res.Grade != "critical" {
		t.Fatalf("expected critical grade with down SPOF + 2 cascaded, got %q (score=%d)", res.Grade, res.HealthScore)
	}
	if len(res.CompositionBreakdown) < 4 {
		t.Fatalf("expected at least 4 device categories in breakdown, got %d", len(res.CompositionBreakdown))
	}
	if len(res.SinglePointsOfFailure) == 0 || res.SinglePointsOfFailure[0].NodeID != "asset-sw" {
		t.Fatalf("expected DOWN switch asset-sw as top SPOF, got %+v", res.SinglePointsOfFailure)
	}
	if len(res.Recommendations) == 0 || res.Recommendations[0].Priority != "critical" {
		t.Fatalf("expected critical top recommendation, got %+v", res.Recommendations)
	}
	if !strings.Contains(res.HealthSummary, "CAÍDO") {
		t.Fatalf("expected Spanish health summary mentioning outage, got %q", res.HealthSummary)
	}
}

func TestSanitizeTopologyReviewRequest_MasksExecutiveIPs(t *testing.T) {
	req := AITopologyReviewRequest{
		Language: "EN",
		Nodes: []AITopologyNodeSummary{
			{ID: "asset-1", Label: "Firewall\x00HQ", Kind: "NETWORK", IPOrHost: "10.0.0.1"},
		},
	}

	execSan := sanitizeTopologyReviewRequest(req, true)
	if execSan.Nodes[0].IPOrHost != "" {
		t.Fatalf("expected executive mode to mask internal IP, got %q", execSan.Nodes[0].IPOrHost)
	}
	if execSan.Nodes[0].Kind != "network" {
		t.Fatalf("expected lowercased kind, got %q", execSan.Nodes[0].Kind)
	}

	techSan := sanitizeTopologyReviewRequest(req, false)
	if techSan.Nodes[0].IPOrHost != "10.0.0.1" {
		t.Fatalf("expected technical mode to preserve IP, got %q", techSan.Nodes[0].IPOrHost)
	}
}
