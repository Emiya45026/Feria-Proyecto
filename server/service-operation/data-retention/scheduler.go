package dataretention

import (
	"service-operation/pocketbase"
	"time"
)

// Scheduler handles periodic data retention cleanup
type Scheduler struct {
	service  *Service
	interval time.Duration
	stopChan chan bool
}

// NewScheduler creates a new cleanup scheduler
func NewScheduler(pbClient *pocketbase.PocketBaseClient, interval time.Duration) *Scheduler {
	return &Scheduler{
		service:  NewService(pbClient),
		interval: interval,
		stopChan: make(chan bool),
	}
}

// Start begins the periodic cleanup process
func (s *Scheduler) Start() {
	
	ticker := time.NewTicker(s.interval)
	defer ticker.Stop()

	// Run initial cleanup
	go func() {
		if err := s.service.ScheduleCleanup(); err != nil {
		}
	}()

	for {
		select {
		case <-ticker.C:
			go func() {
				if err := s.service.ScheduleCleanup(); err != nil {
				}
			}()
		case <-s.stopChan:
			return
		}
	}
}

// Stop stops the scheduler
func (s *Scheduler) Stop() {
	s.stopChan <- true
}

// RunOnce executes cleanup immediately (for manual triggers)
func (s *Scheduler) RunOnce() (*CleanupSummary, error) {
	return s.service.CleanupOldRecords()
}