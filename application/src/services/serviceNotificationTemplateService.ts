
import { pb } from "@/lib/pocketbase";

export interface ServiceNotificationTemplate {
  id: string;
  collectionId: string;
  collectionName: string;
  name: string;
  up_message: string;
  down_message: string;
  maintenance_message: string;
  incident_message: string;
  resolved_message: string;
  placeholder: string;
  warning_message: string;
  created: string;
  updated: string;
}

export interface CreateUpdateServiceNotificationTemplateData {
  name: string;
  up_message: string;
  down_message: string;
  maintenance_message: string;
  incident_message: string;
  resolved_message: string;
  placeholder: string;
  warning_message: string;
}

export const serviceNotificationTemplateService = {
  async getTemplates(): Promise<ServiceNotificationTemplate[]> {
    try {
      const response = await pb.collection('service_notification_templates').getList(1, 50, {
        sort: '-created',
      });
      return response.items as unknown as ServiceNotificationTemplate[];
    } catch (error) {
      throw error;
    }
  },

  async getTemplate(id: string): Promise<ServiceNotificationTemplate> {
    try {
      const response = await pb.collection('service_notification_templates').getOne(id);
      return response as unknown as ServiceNotificationTemplate;
    } catch (error) {
      throw error;
    }
  },

  async createTemplate(data: CreateUpdateServiceNotificationTemplateData): Promise<ServiceNotificationTemplate> {
    try {
      const response = await pb.collection('service_notification_templates').create(data);
      return response as unknown as ServiceNotificationTemplate;
    } catch (error) {
      throw error;
    }
  },

  async updateTemplate(id: string, data: Partial<CreateUpdateServiceNotificationTemplateData>): Promise<ServiceNotificationTemplate> {
    try {
      const response = await pb.collection('service_notification_templates').update(id, data);
      return response as unknown as ServiceNotificationTemplate;
    } catch (error) {
      throw error;
    }
  },

  async deleteTemplate(id: string): Promise<boolean> {
    try {
      await pb.collection('service_notification_templates').delete(id);
      return true;
    } catch (error) {
      throw error;
    }
  }
};