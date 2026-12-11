import { pb } from '@/lib/pocketbase';
import { Server, ServerStats } from '@/types/server.types';

export const serverService = {
  async getServers(): Promise<Server[]> {
    try {
      const records = await pb.collection('servers').getFullList<Server>({
        sort: 'name',
        requestKey: null,
      });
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

  async getServerMetrics(serverId: string, timeRange?: string): Promise<any[]> {
    try {
      
      // First, get the server to find the correct server_id for metrics
      let server;
      try {
        server = await this.getServer(serverId);
      } catch (error) {
      }

      // Let's first check what data exists in the database for this server
      const allServerRecords = await pb.collection('server_metrics').getFullList({
        filter: `server_id = "${serverId}" || server_id = "${server?.server_id}" || server_id = "${server?.id}"`,
        sort: '-created',
        requestKey: null
      });
      
      if (allServerRecords.length > 0) {
        
        // Check last 5 records
      }

      // Calculate time range for filtering
      const now = new Date();
      let cutoffTime;
      
      if (timeRange === '60m') {
        cutoffTime = new Date(now.getTime() - (60 * 60 * 1000)); // Exactly 60 minutes
      } else if (timeRange === '1d') {
        cutoffTime = new Date(now.getTime() - (24 * 60 * 60 * 1000));
      } else if (timeRange === '7d') {
        cutoffTime = new Date(now.getTime() - (7 * 24 * 60 * 60 * 1000));
      } else if (timeRange === '1m') {
        cutoffTime = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));
      } else if (timeRange === '3m') {
        cutoffTime = new Date(now.getTime() - (90 * 24 * 60 * 60 * 1000));
      } else {
        cutoffTime = new Date(now.getTime() - (24 * 60 * 60 * 1000));
      }

      // Try to get filtered records
      const searchStrategies = [
        server?.server_id,
        serverId,
        server?.id
      ].filter(Boolean);

      let filteredRecords: any[] = [];

      for (const strategy of searchStrategies) {
        try {
          const cutoffISO = cutoffTime.toISOString();
          const filter = `server_id = "${strategy}" && created >= "${cutoffISO}"`;
          

          const records = await pb.collection('server_metrics').getFullList({
            filter: filter,
            sort: '-created',
            requestKey: null
          });

          if (records.length > 0) {
            filteredRecords = records;
            break;
          }
        } catch (error) {
          continue;
        }
      }

      // If no filtered records found and it's 60m, let's see what we have in a larger window
      if (filteredRecords.length === 0 && timeRange === '60m') {
        
        const last24h = new Date(now.getTime() - (24 * 60 * 60 * 1000));
        
        for (const strategy of searchStrategies) {
          try {
            const filter = `server_id = "${strategy}" && created >= "${last24h.toISOString()}"`;
            
            const records = await pb.collection('server_metrics').getFullList({
              filter: filter,
              sort: '-created',
              requestKey: null
            });

            
            if (records.length > 0) {
              
              // Return all recent records for 60m if we have any
              filteredRecords = records;
              break;
            }
          } catch (error) {
            continue;
          }
        }
      }

      if (filteredRecords.length > 0) {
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