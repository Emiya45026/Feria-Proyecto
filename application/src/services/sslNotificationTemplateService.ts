
import { pb } from "@/lib/pocketbase";

export interface SslNotificationTemplate {
  id: string;
  collectionId: string;
  collectionName: string;
  name: string;
  expired: string;
  exiring_soon: string;
  warning: string;
  placeholder: string;
  created: string;
  updated: string;
}

export interface CreateUpdateSslNotificationTemplateData {
  name: string;
  expired: string;
  exiring_soon: string;
  warning: string;
  placeholder: string;
}

export const sslNotificationTemplateService = {
  async getTemplates(): Promise<SslNotificationTemplate[]> {
    try {
      const response = await pb.collection('ssl_notification_templates').getList(1, 50, {
        sort: '-created',
      });
      return response.items as unknown as SslNotificationTemplate[];
    } catch (error) {
      throw error;
    }
  },

  async getTemplate(id: string): Promise<SslNotificationTemplate> {
    try {
      const response = await pb.collection('ssl_notification_templates').getOne(id);
      return response as unknown as SslNotificationTemplate;
    } catch (error) {
      throw error;
    }
  },

  async createTemplate(data: CreateUpdateSslNotificationTemplateData): Promise<SslNotificationTemplate> {
    try {
      const response = await pb.collection('ssl_notification_templates').create(data);
      return response as unknown as SslNotificationTemplate;
    } catch (error) {
      throw error;
    }
  },

  async updateTemplate(id: string, data: Partial<CreateUpdateSslNotificationTemplateData>): Promise<SslNotificationTemplate> {
    try {
      const response = await pb.collection('ssl_notification_templates').update(id, data);
      return response as unknown as SslNotificationTemplate;
    } catch (error) {
      throw error;
    }
  },

  async deleteTemplate(id: string): Promise<boolean> {
    try {
      await pb.collection('ssl_notification_templates').delete(id);
      return true;
    } catch (error) {
      throw error;
    }
  }
};