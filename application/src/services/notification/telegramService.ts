
import { toast } from "@/hooks/use-toast";
import { AlertConfiguration } from "../alertConfigService";
import api from "@/api";

/**
 * Send a notification via Telegram
 */
export async function sendTelegramNotification(
  config: AlertConfiguration, 
  message: string
): Promise<boolean> {
  try {
    
    // Use provided credentials
    const chatId = config.telegram_chat_id;
    const botToken = config.bot_token;
    
    if (!chatId || !botToken) {
      console.error("Missing Telegram configuration - Chat ID:", chatId, "Bot token present:", !!botToken);
      toast({
        title: "Configuration Error",
        description: "Missing Telegram chat ID or bot token",
        variant: "destructive"
      });
      return false;
    }

    
    // Prepare payload for the API call
    const payload = {
      type: "telegram",
      chatId: chatId,
      botToken: botToken,
      message: message
    };
    
    
    try {
      // Call our client-side API handler
      const response = await api.handleRequest('/api/realtime', 'POST', payload);

      
      // Check if response is ok
      if (response.status !== 200) {
        console.error("Error response from notification API:", response.status);
        toast({
          title: "Notification Failed",
          description: `Server returned error ${response.status}: ${response.json?.description || "Unknown error"}`,
          variant: "destructive"
        });
        return false;
      }
      
      const responseData = response.json;
      
      if (responseData && responseData.ok === false) {
        console.error("Error sending notification:", responseData);
        toast({
          title: "Notification Failed",
          description: responseData.description || "Failed to send notification",
          variant: "destructive"
        });
        return false;
      }

      toast({
        title: "Notification Sent",
        description: "Telegram notification sent successfully"
      });
      return true;
    } catch (error) {
      console.error("Error calling notification API:", error);
      toast({
        title: "API Error",
        description: `Failed to communicate with notification service: ${error instanceof Error ? error.message : "Network error"}`,
        variant: "destructive"
      });
      return false;
    }
  } catch (error) {
    console.error("Error in sendTelegramNotification:", error);
    toast({
      title: "Notification Error",
      description: `Error sending Telegram notification: ${error instanceof Error ? error.message : "Unknown error"}`,
      variant: "destructive"
    });
    return false;
  }
}