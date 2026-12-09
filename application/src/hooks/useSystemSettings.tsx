
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from "@/components/ui/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { authService } from "@/services/authService";
import { GeneralSettings, settingsService } from "@/services/settingsService";

export function useSystemSettings() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();
  
  // Check if user is super admin
  const currentUser = authService.getCurrentUser();
  const isSuperAdmin = currentUser?.role === "superadmin";
  
  // Fetch settings from PocketBase native /api/settings - only if user is super admin
  const { 
    data: settings,
    isLoading,
    error,
    refetch
  } = useQuery({
    queryKey: ['generalSettings'],
    queryFn: async (): Promise<GeneralSettings | null> => {
      try {
        const result = await settingsService.getGeneralSettings();
        if (!result) {
          throw new Error('Failed to fetch settings');
        }
        return result;
      } catch (error) {
        toast({
          title: t("errorFetchingSettings", "settings"),
          description: error instanceof Error ? error.message : String(error),
          variant: "destructive",
        });
        return null;
      }
    },
    enabled: isSuperAdmin, // Only run query if user is super admin
  });

  // Update settings mutation
  const updateSettingsMutation = useMutation({
    mutationFn: async (updatedSettings: GeneralSettings): Promise<GeneralSettings> => {
      const updated = await settingsService.updateGeneralSettings(updatedSettings);
      if (!updated) {
        throw new Error('Failed to update settings');
      }
      return updated;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['generalSettings'] });
      toast({
        title: t("settingsUpdated", "settings"),
        description: "",
        variant: "default",
      });
    },
    onError: (error) => {
      toast({
        title: t("errorSavingSettings", "settings"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  });

  // Test email connection
  const testEmailConnectionMutation = useMutation({
    mutationFn: async (smtpConfig: any): Promise<{success: boolean, message: string}> => {
      const ok = await settingsService.testEmailConnection(smtpConfig);
      return {
        success: ok,
        message: ok ? t("connectionSuccess", "settings") : t("connectionFailed", "settings")
      };
    },
    onSuccess: (result) => {
      toast({
        title: result.success ? t("connectionSuccess", "settings") : t("connectionFailed", "settings"),
        description: result.message,
        variant: result.success ? "default" : "destructive",
      });
    },
    onError: (error) => {
      toast({
        title: t("connectionFailed", "settings"),
        description: error instanceof Error ? error.message : String(error),
        variant: "destructive",
      });
    }
  });

  const rawSystemName = settings?.meta?.appName || settings?.system_name || '';
  const systemName =
    !rawSystemName || rawSystemName === 'CEJJAS Monitor' ? 'ViperIDS' : rawSystemName;

  return {
    settings,
    isLoading,
    error,
    refetch,
    updateSettings: updateSettingsMutation.mutateAsync,
    isUpdating: updateSettingsMutation.isPending,
    testEmailConnection: testEmailConnectionMutation.mutate,
    isTestingConnection: testEmailConnectionMutation.isPending,
    systemName,
  };
}