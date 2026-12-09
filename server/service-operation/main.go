package main

import (
	"crypto/subtle"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/gorilla/mux"
	"service-operation/config"
	dataretention "service-operation/data-retention"
	"service-operation/handlers"
	"service-operation/monitoring"
	"service-operation/pocketbase"
	servermonitoring "service-operation/server-monitoring"
	sslmonitoring "service-operation/ssl-monitoring"
	uptimemonitoring "service-operation/uptime-monitoring"
)

func main() {
	cfg := config.Load()

	var (
		pbClient                *pocketbase.PocketBaseClient
		monitoringService       *monitoring.MonitoringService
		sslMonitoringService    *monitoring.SSLMonitoringService
		sslNotificationService  *sslmonitoring.SSLMonitor
		serverMonitoringService *servermonitoring.ServerMonitoringService
		uptimeMonitoringService *uptimemonitoring.UptimeMonitor
		dataRetentionScheduler  *dataretention.Scheduler
	)

	if cfg.PocketBaseEnabled {
		var err error
		pbClient, err = pocketbase.NewPocketBaseClient(cfg.PocketBaseURL)
		if err != nil {
			log.Printf("warning: failed to initialize backend client: %v", err)
		} else {
			var connErr error
			for attempt := 0; attempt < 15; attempt++ {
				connErr = pbClient.TestConnection()
				if connErr == nil {
					break
				}
				time.Sleep(1 * time.Second)
			}
			if connErr != nil {
				log.Printf("warning: backend connection failed after retries: %v", connErr)
			} else {
				monitoringService = monitoring.NewMonitoringService(pbClient)
				go monitoringService.Start()

				sslMonitoringService = monitoring.NewSSLMonitoringService(pbClient)
				go sslMonitoringService.Start()

				sslNotificationService = sslmonitoring.NewSSLMonitor(pbClient)
				go sslNotificationService.Start()

				serverMonitoringService = servermonitoring.NewServerMonitoringService(pbClient)
				serverMonitoringService.Start()

				uptimeMonitoringService = uptimemonitoring.NewUptimeMonitor(pbClient)
				go uptimeMonitoringService.Start()

				dataRetentionScheduler = dataretention.NewScheduler(pbClient, 24*time.Hour)
				go dataRetentionScheduler.Start()
			}
		}
	}

	handler := handlers.NewOperationHandler(cfg, pbClient)

	requireEngineToken := func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if cfg.EngineToken != "" {
				got := strings.TrimSpace(r.Header.Get("X-CEJJAS-Engine-Token"))
				if subtle.ConstantTimeCompare([]byte(got), []byte(cfg.EngineToken)) != 1 {
					http.Error(w, "Unauthorized", http.StatusUnauthorized)
					return
				}
			}
			next(w, r)
		}
	}

	router := mux.NewRouter()
	router.HandleFunc("/operation", requireEngineToken(handler.HandleOperation)).Methods("POST")
	router.HandleFunc("/operation/quick", requireEngineToken(handler.HandleQuickOperation)).Methods("GET")
	router.HandleFunc("/ping", requireEngineToken(handler.HandleOperation)).Methods("POST")
	router.HandleFunc("/ping/quick", requireEngineToken(handler.HandleQuickOperation)).Methods("GET")
	router.HandleFunc("/health", handler.HandleHealth).Methods("GET")

	listenAddr := cfg.BindAddr + ":" + cfg.Port
	log.Printf("CEJJAS Monitor engine listening on %s", listenAddr)
	if pbClient != nil {
		log.Printf("Backend integration enabled at %s", pbClient.GetBaseURL())
	}

	c := make(chan os.Signal, 1)
	signal.Notify(c, os.Interrupt, syscall.SIGTERM)

	go func() {
		<-c
		log.Println("Shutting down CEJJAS Monitor engine...")

		if monitoringService != nil {
			monitoringService.Stop()
		}
		if sslMonitoringService != nil {
			sslMonitoringService.Stop()
		}
		if sslNotificationService != nil {
			sslNotificationService.Stop()
		}
		if serverMonitoringService != nil {
			serverMonitoringService.Stop()
		}
		if uptimeMonitoringService != nil {
			uptimeMonitoringService.Stop()
		}
		if dataRetentionScheduler != nil {
			dataRetentionScheduler.Stop()
		}

		log.Println("Engine stopped.")
		os.Exit(0)
	}()

	if err := http.ListenAndServe(listenAddr, router); err != nil {
		log.Fatal("failed to start HTTP server:", err)
	}
}
