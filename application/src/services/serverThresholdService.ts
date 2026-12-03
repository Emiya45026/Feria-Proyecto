
import { pb } from "@/lib/pocketbase";

export interface ServerThreshold {
  id: string;
  name: string;
  cpu_threshold: number;
  ram_threshold: number;
  // Some API responses may use a different field name; include it as optional
  ram_threshold_message?: number;
  disk_threshold: number;
  network_threshold: number;
  created: string;
  updated: string;
}

export interface CreateUpdateServerThresholdData {
  name: string;
  cpu_threshold: number;
  ram_threshold: number;
  disk_threshold: number;
  network_threshold: number;
}

export const serverThresholdService = {
  async getServerThresholds(): Promise<ServerThreshold[]> {
    try {
      const response = await pb.collection('server_threshold_templates').getList(1, 50, {
        sort: '-created',
      });
      return response.items as unknown as ServerThreshold[];
    } catch (error) {
      throw error;
    }
  },

  async getServerThreshold(id: string): Promise<ServerThreshold> {
    try {
      const response = await pb.collection('server_threshold_templates').getOne(id);
      return response as unknown as ServerThreshold;
    } catch (error) {
      throw error;
    }
  },

  async createServerThreshold(data: CreateUpdateServerThresholdData): Promise<ServerThreshold> {
    try {
      const response = await pb.collection('server_threshold_templates').create(data);
      return response as unknown as ServerThreshold;
    } catch (error) {
      throw error;
    }
  },

  async updateServerThreshold(id: string, data: Partial<CreateUpdateServerThresholdData>): Promise<ServerThreshold> {
    try {
      const response = await pb.collection('server_threshold_templates').update(id, data);
      return response as unknown as ServerThreshold;
    } catch (error) {
      throw error;
    }
  },

  async deleteServerThreshold(id: string): Promise<boolean> {
    try {
      await pb.collection('server_threshold_templates').delete(id);
      return true;
    } catch (error) {
      throw error;
    }
  }
};