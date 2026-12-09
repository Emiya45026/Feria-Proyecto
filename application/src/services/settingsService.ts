
import { getAuthHeaders, getBaseUrl } from "@/api/settings/utils";

export interface GeneralSettings {
  id?: string;
  created?: string;
  updated?: string;
  system_name?: string;
  system_name_kh?: string;
  logo_url?: string;
  system_description?: string;
  appearance?: string;
  language?: string;
  timezone?: string;
  date_format?: string;
  time_format?: string;
  retention_days?: number;
  server_retention_days?: number;
  uptime_retention_days?: number;
  notification_email?: string;
  session_timeout?: number;
  enable_public_stats?: boolean;
  enable_email_notifications?: boolean;
  enable_sms_notifications?: boolean;
  enable_two_factor?: boolean;
  enable_audit_logs?: boolean;
  
  // New fields for additional settings
  meta?: {
    appName?: string;
    appURL?: string;
    senderName?: string;
    senderAddress?: string;
    hideControls?: boolean;
  };
  smtp?: {
    enabled?: boolean;
    port?: number;
    host?: string;
    username?: string;
    password?: string;
    authMethod?: string;
    tls?: boolean;
    localName?: string;
  };
}

export const settingsService = {
  async getGeneralSettings(): Promise<GeneralSettings | null> {
    try {
      const response = await fetch(`${getBaseUrl()}/api/settings`, {
        method: 'GET',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return {
        ...data,
        system_name: data?.meta?.appName && data.meta.appName !== 'CEJJAS Monitor'
          ? data.meta.appName
          : data?.system_name && data.system_name !== 'CEJJAS Monitor'
            ? data.system_name
            : 'ViperIDS',
      };
    } catch (error) {
      console.error("Failed to fetch general settings:", error);
      return null;
    }
  },
  
  async updateGeneralSettings(data: Partial<GeneralSettings>): Promise<GeneralSettings | null> {
    try {
      const { id, created, updated, system_name, ...updateData } = data;
      const response = await fetch(`${getBaseUrl()}/api/settings`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify(updateData),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.message || `HTTP error! status: ${response.status}`);
      }

      const result = await response.json();
      return {
        ...result,
        system_name: result?.meta?.appName || system_name || 'ViperIDS',
      };
    } catch (error) {
      console.error("Failed to update general settings:", error);
      throw error;
    }
  },
  
  async testEmailConnection(smtpConfig: any): Promise<boolean> {
    try {
      const response = await fetch(`${getBaseUrl()}/api/settings/test/email`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          email: smtpConfig?.email || smtpConfig?.senderAddress || 'admin@admin.com',
          template: smtpConfig?.template || 'verification',
          collection: smtpConfig?.collection || '_superusers',
        }),
      });

      return response.ok;
    } catch (error) {
      console.error("Failed to test email connection:", error);
      return false;
    }
  }
};