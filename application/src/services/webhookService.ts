
import { pb } from "@/lib/pocketbase";
import { toast } from "@/hooks/use-toast";

export interface WebhookConfiguration {
  id?: string;
  collectionId?: string;
  collectionName?: string;
  user_id?: string;
  url: string;
  enabled: string;
  secret?: string;
  headers?: string;
  retry_count?: string;
  trigger_events?: string;
  description?: string;
  name: string;
  method?: string;
  payload_template?: string;
  created?: string;
  updated?: string;
}

export const webhookService = {
  async createWebhook(config: Omit<WebhookConfiguration, 'id' | 'collectionId' | 'collectionName' | 'created' | 'updated'>): Promise<WebhookConfiguration | null> {
    try {
      const result = await pb.collection('webhook').create(config);
      toast({
        title: "Success",
        description: "Webhook created successfully",
      });
      return result as WebhookConfiguration;
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to create webhook",
        variant: "destructive"
      });
      return null;
    }
  },

  async updateWebhook(id: string, config: Partial<WebhookConfiguration>): Promise<WebhookConfiguration | null> {
    try {
      const result = await pb.collection('webhook').update(id, config);
      toast({
        title: "Success",
        description: "Webhook updated successfully",
      });
      return result as WebhookConfiguration;
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update webhook",
        variant: "destructive"
      });
      return null;
    }
  }
};