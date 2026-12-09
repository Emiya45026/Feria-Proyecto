// CEJJAS Monitor — Lanzador nativo
// Autor: Cesar Valenzuela
package main

import (
	"crypto/rand"
	"encoding/hex"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
)

func main() {
	noBrowser := flag.Bool("no-browser", false, "Do not open the web browser automatically")
	httpAddr := flag.String("http", envOrDefault("PB_HTTP_ADDR", "0.0.0.0:8090"), "HTTP listen address for CEJJAS backend & UI")
	enginePort := flag.String("engine-port", envOrDefault("PORT", "8091"), "HTTP port for CEJJAS probe engine")
	flag.Parse()

	if os.Getenv("CEJJAS_NO_BROWSER") == "1" {
		*noBrowser = true
	}

	port := extractPort(*httpAddr, "8090")
	localURL := fmt.Sprintf("http://127.0.0.1:%s", port)

	// If CEJJAS Monitor is already running cleanly, just focus/open the dashboard and return.
	if isHealthy(localURL + "/api/cejjas/health") {
		fmt.Printf("CEJJAS Monitor is already running at %s\n", localURL)
		if !*noBrowser {
			openBrowser(localURL)
		}
		return
	}

	exePath, err := os.Executable()
	if err != nil {
		fmt.Fprintf(os.Stderr, "Failed to resolve executable path: %v\n", err)
		os.Exit(1)
	}
	exeDir := filepath.Dir(exePath)

	backendBin := resolveBinary(exeDir, "cejjas-backend")
	engineBin := resolveBinary(exeDir, "cejjas-engine")
	publicDir := resolvePublicDir(exeDir)
	dataDir := resolveDataDir(exeDir)
	logDir := filepath.Join(dataDir, "logs")
	if err := os.MkdirAll(logDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "Failed creating data/logs directory %s: %v\n", logDir, err)
		os.Exit(1)
	}

	backendLog, err := os.OpenFile(filepath.Join(logDir, "backend.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Failed opening backend log: %v\n", err)
		os.Exit(1)
	}
	defer backendLog.Close()

	engineLog, err := os.OpenFile(filepath.Join(logDir, "engine.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Failed opening engine log: %v\n", err)
		os.Exit(1)
	}
	defer engineLog.Close()

	engineURL := fmt.Sprintf("http://127.0.0.1:%s", *enginePort)
	backendOut := io.MultiWriter(os.Stdout, backendLog)
	engineOut := io.MultiWriter(os.Stdout, engineLog)

	fmt.Println("====================================================")
	fmt.Println("  CEJJAS Monitor — Cesar Valenzuela")
	fmt.Println("  Monitor de Infraestructura y Activos TI")
	fmt.Println("====================================================")
	fmt.Printf("Data directory : %s\n", dataDir)
	fmt.Printf("Public UI dir  : %s\n", publicDir)
	fmt.Printf("Dashboard URL  : %s\n", localURL)
	fmt.Printf("Probe engine   : %s\n", engineURL)

	engineToken := strings.TrimSpace(os.Getenv("CEJJAS_ENGINE_TOKEN"))
	if engineToken == "" {
		buf := make([]byte, 24)
		if _, rErr := rand.Read(buf); rErr == nil {
			engineToken = hex.EncodeToString(buf)
		}
	}

	backendCmd := exec.Command(backendBin, "serve", "--http="+*httpAddr, "--dir="+dataDir)
	backendCmd.Env = append(os.Environ(),
		"PB_DATA_DIR="+dataDir,
		"PB_PUBLIC_DIR="+publicDir,
		"CEJJAS_ENGINE_URL="+engineURL,
		"CEJJAS_ENGINE_TOKEN="+engineToken,
	)
	backendCmd.Stdout = backendOut
	backendCmd.Stderr = backendOut

	if err := backendCmd.Start(); err != nil {
		fmt.Fprintf(os.Stderr, "Failed starting backend (%s): %v\n", backendBin, err)
		os.Exit(1)
	}

	ready := waitForHealth(localURL+"/api/health", 30*time.Second)
	if !ready {
		fmt.Fprintln(os.Stderr, "Backend did not become healthy in time; inspect", filepath.Join(logDir, "backend.log"))
		stopProcess(backendCmd)
		os.Exit(1)
	}

	engineCmd := exec.Command(engineBin)
	engineCmd.Env = append(os.Environ(),
		"BIND_ADDR=127.0.0.1",
		"PORT="+*enginePort,
		"CEJJAS_ENGINE_TOKEN="+engineToken,
		"POCKETBASE_ENABLED=true",
		"POCKETBASE_URL="+localURL,
		"ENABLE_LOGGING=true",
	)
	engineCmd.Stdout = engineOut
	engineCmd.Stderr = engineOut

	if err := engineCmd.Start(); err != nil {
		fmt.Fprintf(os.Stderr, "Warning: failed starting probe engine (%s): %v\n", engineBin, err)
	}

	fmt.Printf("Ready! Sign in at %s (default: admin@admin.com / admin)\n", localURL)
	if !*noBrowser {
		openBrowser(localURL)
	}

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)

	exitCh := make(chan error, 2)
	go func() { exitCh <- backendCmd.Wait() }()
	if engineCmd.Process != nil {
		go func() { exitCh <- engineCmd.Wait() }()
	}

	select {
	case <-sigCh:
		fmt.Println("\nShutting down CEJJAS Monitor...")
	case err := <-exitCh:
		if err != nil {
			fmt.Fprintf(os.Stderr, "Child process exited unexpectedly: %v\n", err)
		}
	}

	stopProcess(engineCmd)
	stopProcess(backendCmd)
}

func resolveBinary(exeDir, base string) string {
	name := base
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	candidates := []string{
		filepath.Join(exeDir, name),
		filepath.Join(".", "dist", name),
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return c
		}
	}
	return filepath.Join(exeDir, name)
}

func resolvePublicDir(exeDir string) string {
	if v := os.Getenv("PB_PUBLIC_DIR"); v != "" {
		return v
	}
	candidates := []string{
		filepath.Join(exeDir, "pb_public"),
		filepath.Clean(filepath.Join(exeDir, "..", "Resources", "pb_public")),
		filepath.Join(".", "dist", "pb_public"),
		filepath.Join(".", "application", "dist"),
	}
	for _, c := range candidates {
		if info, err := os.Stat(filepath.Join(c, "index.html")); err == nil && !info.IsDir() {
			return c
		}
	}
	return filepath.Join(exeDir, "pb_public")
}

func resolveDataDir(exeDir string) string {
	if v := os.Getenv("CEJJAS_DATA_DIR"); v != "" {
		return v
	}
	if v := os.Getenv("PB_DATA_DIR"); v != "" {
		return v
	}
	// Inside a macOS .app bundle, store mutable DB & logs in Application Support.
	if runtime.GOOS == "darwin" && strings.HasSuffix(exeDir, string(filepath.Separator)+"Contents"+string(filepath.Separator)+"MacOS") {
		if home, err := os.UserHomeDir(); err == nil {
			return filepath.Join(home, "Library", "Application Support", "CEJJAS Monitor", "pb_data")
		}
	}
	return filepath.Join(exeDir, "pb_data")
}

func waitForHealth(url string, timeout time.Duration) bool {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if isHealthy(url) {
			return true
		}
		time.Sleep(350 * time.Millisecond)
	}
	return false
}

func isHealthy(url string) bool {
	client := &http.Client{Timeout: 1200 * time.Millisecond}
	resp, err := client.Get(url)
	if err != nil {
		return false
	}
	_ = resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}

func stopProcess(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	_ = cmd.Process.Signal(os.Interrupt)
	done := make(chan struct{})
	go func() {
		_, _ = cmd.Process.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		_ = cmd.Process.Kill()
	}
}

func extractPort(addr, fallback string) string {
	if idx := strings.LastIndex(addr, ":"); idx >= 0 && idx+1 < len(addr) {
		return addr[idx+1:]
	}
	return fallback
}

func envOrDefault(k, fallback string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return fallback
}
