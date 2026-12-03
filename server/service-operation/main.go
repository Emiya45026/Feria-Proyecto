package main

import (
	"log"
	"net/http"
	"os"
	"os/signal"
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

	router := mux.NewRouter()
	router.HandleFunc("/operation", handler.HandleOperation).Methods("POST")
	router.HandleFunc("/operation/quick", handler.HandleQuickOperation).Methods("GET")
	router.HandleFunc("/ping", handler.HandleOperation).Methods("POST")
	router.HandleFunc("/ping/quick", handler.HandleQuickOperation).Methods("GET")
	router.HandleFunc("/health", handler.HandleHealth).Methods("GET")

	log.Printf("CEJJAS Monitor engine listening on port %s", cfg.Port)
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

	if err := http.ListenAndServe(":"+cfg.Port, router); err != nil {
		log.Fatal("failed to start HTTP server:", err)
	}
}
