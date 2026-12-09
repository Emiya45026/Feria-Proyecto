package operations

import (
	"testing"
	"time"

	"service-operation/types"
)

func TestParseSystemPingOutput_WindowsSpanishSubMillisecond(t *testing.T) {
	sample := `
Haciendo ping a 192.168.53.62 con 32 bytes de datos:
Respuesta desde 192.168.53.62: bytes=32 tiempo<1m TTL=128
Respuesta desde 192.168.53.62: bytes=32 tiempo<1m TTL=128
Respuesta desde 192.168.53.62: bytes=32 tiempo=14ms TTL=128
Respuesta desde 192.168.53.62: bytes=32 tiempo=12ms TTL=128

Estadísticas de ping para 192.168.53.62:
    Paquetes: enviados = 4, recibidos = 4, perdidos = 0
    (0% perdidos),
Tiempos aproximados de ida y vuelta en milisegundos:
    Mínimo = 0ms, Máximo = 14ms, Media = 6ms
`
	op := NewPingOperation(5 * time.Second)
	res := &types.OperationResult{Type: types.OperationPing, PacketsSent: 4}
	op.parseSystemPingOutput(res, sample, 4)

	if !res.Success {
		t.Fatalf("expected ping success on Windows Spanish output")
	}
	if res.PacketsRecv != 4 {
		t.Fatalf("expected 4 packets received, got %d", res.PacketsRecv)
	}
	if res.PacketLoss != 0 {
		t.Fatalf("expected 0%% packet loss, got %.1f%%", res.PacketLoss)
	}
	if res.AvgRTT <= 0 {
		t.Fatalf("expected positive AvgRTT, got %v", res.AvgRTT)
	}
}

func TestParseSystemPingOutput_WindowsSpanishIPv6Localhost(t *testing.T) {
	sample := `
Haciendo ping a ::1 con 32 bytes de datos:
Respuesta desde ::1: tiempo<1m
Respuesta desde ::1: tiempo<1m
Respuesta desde ::1: tiempo<1m
Respuesta desde ::1: tiempo<1m
`
	op := NewPingOperation(5 * time.Second)
	res := &types.OperationResult{Type: types.OperationPing, PacketsSent: 4}
	op.parseSystemPingOutput(res, sample, 4)

	if !res.Success || res.PacketsRecv != 4 {
		t.Fatalf("expected 4/4 replies on Windows Spanish IPv6 localhost, got success=%v recv=%d", res.Success, res.PacketsRecv)
	}
}

func TestParseSystemPingOutput_WindowsSpanishUnreachableMustFail(t *testing.T) {
	sample := `
Haciendo ping a 192.168.53.250 con 32 bytes de datos:
Respuesta desde 192.168.53.62: Host de destino inaccesible.
Respuesta desde 192.168.53.62: Host de destino inaccesible.
Tiempo de espera agotado para esta solicitud.
Tiempo de espera agotado para esta solicitud.

Estadísticas de ping para 192.168.53.250:
    Paquetes: enviados = 4, recibidos = 2, perdidos = 2
    (50% perdidos),
`
	op := NewPingOperation(5 * time.Second)
	res := &types.OperationResult{Type: types.OperationPing, PacketsSent: 4}
	op.parseSystemPingOutput(res, sample, 4)

	if res.Success || res.PacketsRecv != 0 {
		t.Fatalf("expected unreachable host to fail with 0 recv, got success=%v recv=%d", res.Success, res.PacketsRecv)
	}
}

func TestParseSystemPingOutput_WindowsEnglishAndLinuxDecimalComma(t *testing.T) {
	winEN := `
Pinging 1.1.1.1 with 32 bytes of data:
Reply from 1.1.1.1: bytes=32 time=14ms TTL=56
Reply from 1.1.1.1: bytes=32 time<1ms TTL=56
Request timed out.
Reply from 1.1.1.1: bytes=32 time=16ms TTL=56
`
	op := NewPingOperation(5 * time.Second)
	resEN := &types.OperationResult{Type: types.OperationPing, PacketsSent: 4}
	op.parseSystemPingOutput(resEN, winEN, 4)

	if !resEN.Success || resEN.PacketsRecv != 3 || resEN.PacketLoss != 25.0 {
		t.Fatalf("expected 3/4 (25%% loss) on Windows EN partial reply, got success=%v recv=%d loss=%.1f", resEN.Success, resEN.PacketsRecv, resEN.PacketLoss)
	}

	linuxES := `
PING 1.1.1.1 (1.1.1.1) 56(84) bytes de datos.
64 bytes desde 1.1.1.1: icmp_seq=1 ttl=56 tiempo=12,4 ms
64 bytes desde 1.1.1.1: icmp_seq=2 ttl=56 tiempo=13,6 ms
--- 1.1.1.1 estadísticas de ping ---
2 paquetes transmitidos, 2 recibidos, 0% paquetes perdidos, tiempo 1001ms
rtt min/avg/max/mdev = 12,400/13,000/13,600/0,600 ms
`
	resES := &types.OperationResult{Type: types.OperationPing, PacketsSent: 2}
	op.parseSystemPingOutput(resES, linuxES, 2)

	if !resES.Success || resES.PacketsRecv != 2 || resES.PacketLoss != 0 {
		t.Fatalf("expected 2/2 on Linux ES decimal comma output, got success=%v recv=%d loss=%.1f", resES.Success, resES.PacketsRecv, resES.PacketLoss)
	}
	if resES.AvgRTT != 13*time.Millisecond {
		t.Fatalf("expected 13ms AvgRTT from summary, got %v", resES.AvgRTT)
	}
}

func TestValidatePingHostBlocksFlagAndShellInjection(t *testing.T) {
	valid := []string{"127.0.0.1", "192.168.53.62", "::1", "app.example.com"}
	for _, h := range valid {
		if _, err := validatePingHost(h); err != nil {
			t.Errorf("validatePingHost(%q) unexpected error: %v", h, err)
		}
	}

	invalid := []string{"", "-f", "-c 9999", "127.0.0.1; id", "127.0.0.1 && whoami", "host`id`", "host$(id)"}
	for _, bad := range invalid {
		if got, err := validatePingHost(bad); err == nil {
			t.Errorf("validatePingHost(%q) succeeded with %q; expected rejection", bad, got)
		}
	}
}
