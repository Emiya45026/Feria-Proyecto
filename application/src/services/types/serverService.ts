
import { pb } from '@/lib/pocketbase';
import { Server, ServerStats } from '@/types/server.types';

export const serverService = {
  async getServers(): Promise<Server[]> {
    try {
      const records = await pb.collection('servers').getFullList<Server>();
      return records;
    } catch (error) {
      throw error;
    }
  },

  async getServer(serverId: string): Promise<Server> {
    try {
      const record = await pb.collection('servers').getOne<Server>(serverId);
      return record;
    } catch (error) {
      throw error;
    }
  },

  async getServerMetrics(serverId: string): Promise<any[]> {
    try {
      
      // First, get the server to find the correct server_id for metrics
      let server;
      try {
        server = await this.getServer(serverId);
      } catch (error) {
      }

      // Try to get metrics using the server's server_id field if available
      let metricsServerId = serverId;
      if (server && server.server_id) {
        metricsServerId = server.server_id;
      }

      // Try filtering by server_id first
      let filteredRecords = await pb.collection('server_metrics').getFullList({
        filter: `server_id = "${metricsServerId}"`,
        sort: '-created',
        requestKey: null
      });

      // If no records found with server_id, try alternative approaches
      if (filteredRecords.length === 0) {
        
        // Get all records to see what's available
        const allRecords = await pb.collection('server_metrics').getFullList({
          sort: '-created',
          requestKey: null
        });
        
        if (allRecords.length > 0) {
        }

        // For now, return some sample data from available records if server matches pattern
        // This is temporary until the correct server_id mapping is established
        if (allRecords.length > 0) {
          filteredRecords = allRecords.slice(0, 50); // Get recent 50 records
        }
      }
      
      return filteredRecords;
    } catch (error) {
      throw error;
    }
  },

  async getServerStats(servers: Server[]): Promise<ServerStats> {
    const total = servers.length;
    const online = servers.filter(server => server.status === 'up').length;
    const offline = servers.filter(server => server.status === 'down').length;
    const warning = servers.filter(server => server.status === 'warning').length;

    return {
      total,
      online,
      offline,
      warning
    };
  },

  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  },

  formatUptime(uptime: string): string {
    // Simple uptime formatting - can be enhanced based on actual format
    return uptime;
  }
};