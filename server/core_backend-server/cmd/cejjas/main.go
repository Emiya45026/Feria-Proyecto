// CEJJAS Monitor — Punto de entrada del servidor backend
// Autor: Cesar Valenzuela
package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/hook"
)

func main() {
	injectDefaultServeFlags()

	dataDir := resolveDataDir()
	publicDir := resolvePublicDir()
	engineURL := envOrDefault("CEJJAS_ENGINE_URL", "http://127.0.0.1:8091")

	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		log.Fatal(err)
	}
	if err := normalizeLegacySystemCollections(dataDir); err != nil {
		log.Printf("legacy db check: %v", err)
	}

	app := pocketbase.NewWithConfig(pocketbase.Config{
		DefaultDataDir:       dataDir,
		DefaultEncryptionEnv: "PB_ENCRYPTION_KEY",
		DBConnect:            core.DefaultDBConnect,
	})

	registerCejjasSecurityHooks(app)

	app.OnServe().Bind(&hook.Handler[*core.ServeEvent]{
		Func: func(e *core.ServeEvent) error {
			if err := ensureSchemaAndAdmin(app); err != nil {
				return err
			}

			registerCejjasRoutes(e, engineURL)

			if publicDir != "" {
				if info, err := os.Stat(publicDir); err == nil && info.IsDir() {
					if !e.Router.HasRoute(http.MethodGet, "/{path...}") {
						staticHandler := apis.Static(os.DirFS(publicDir), true)
						e.Router.GET("/{path...}", func(re *core.RequestEvent) error {
							p := re.Request.URL.Path
							if p == "/api" || strings.HasPrefix(p, "/api/") {
								return re.JSON(http.StatusNotFound, map[string]any{
									"error": "API endpoint not found",
									"path":  p,
								})
							}
							return staticHandler(re)
						})
					}
				}
			}

			return e.Next()
		},
		Priority: 999,
	})

	if err := app.Start(); err != nil {
		log.Fatal(err)
	}
}

func injectDefaultServeFlags() {
	if len(os.Args) == 1 {
		os.Args = append(os.Args, "serve")
	}
	if os.Args[1] != "serve" {
		return
	}
	for _, arg := range os.Args[2:] {
		if arg == "--http" || strings.HasPrefix(arg, "--http=") {
			return
		}
	}
	httpAddr := os.Getenv("PB_HTTP_ADDR")
	if httpAddr == "" {
		httpAddr = "0.0.0.0:8090"
	}
	os.Args = append(os.Args, "--http="+httpAddr)
}

func resolveDataDir() string {
	for i := 1; i < len(os.Args); i++ {
		if strings.HasPrefix(os.Args[i], "--dir=") {
			return strings.TrimPrefix(os.Args[i], "--dir=")
		}
		if os.Args[i] == "--dir" && i+1 < len(os.Args) {
			return os.Args[i+1]
		}
	}
	if v := os.Getenv("PB_DATA_DIR"); v != "" {
		return v
	}
	cwd, err := os.Getwd()
	if err == nil {
		candidate := filepath.Join(cwd, "pb_data")
		if info, statErr := os.Stat(candidate); statErr == nil && info.IsDir() {
			return candidate
		}
	}
	exe, err := os.Executable()
	if err == nil {
		return filepath.Join(filepath.Dir(exe), "pb_data")
	}
	return "pb_data"
}

func resolvePublicDir() string {
	if v := os.Getenv("PB_PUBLIC_DIR"); v != "" {
		return v
	}
	candidates := []string{}
	if cwd, err := os.Getwd(); err == nil {
		candidates = append(candidates,
			filepath.Join(cwd, "pb_public"),
			filepath.Join(cwd, "application", "dist"),
			filepath.Join(cwd, "..", "..", "application", "dist"),
		)
	}
	if exe, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exe)
		candidates = append(candidates,
			filepath.Join(exeDir, "pb_public"),
			filepath.Join(exeDir, "..", "Resources", "pb_public"),
		)
	}
	for _, c := range candidates {
		if info, err := os.Stat(filepath.Join(c, "index.html")); err == nil && !info.IsDir() {
			return c
		}
	}
	return ""
}
