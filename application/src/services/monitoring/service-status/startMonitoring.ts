
import { pb } from '@/lib/pocketbase';
import { monitoringIntervals } from '../monitoringIntervals';

/**
 * Start monitoring for a specific service with optimized performance
 */
export async function startMonitoringService(serviceId: string): Promise<void> {
  try {
    // First check if the service is already being monitored
    if (monitoringIntervals.has(serviceId)) {
      return;
    }
    
    // Fetch the service to get its current configuration
    const service = await pb.collection('services').getOne(serviceId);
    
    // If service was manually paused, don't auto-resume
    if (service.status === "paused") {
      return;
    }
    
    
    // Keep the service's current database status intact; do not overwrite real
    // "down" or "warning" detections when the Dashboard mounts.
    // The actual service checking is handled by the Go engine.
    // This frontend service just tracks the monitoring state with much less frequency
    const intervalMs = Math.max((service.heartbeat_interval || 60) * 1000, 60000); // Minimum 1 minute
    
    // Store a placeholder interval to track that this service is being monitored
    // Significantly reduce frequency to prevent excessive logging and CPU usage
    const intervalId = window.setInterval(() => {
      // Only log every 5 minutes to reduce console spam
      if (Date.now() % (5 * 60 * 1000) < intervalMs) {
      }
    }, Math.max(intervalMs, 300000)); // Minimum 5 minutes for logging
    
    // Store the interval ID for this service
    monitoringIntervals.set(serviceId, intervalId);
    
  } catch (error) {
  }
}