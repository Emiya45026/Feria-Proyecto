import React, { useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { MaintenanceTable, MaintenanceStatusChecker } from './maintenance';
import { LoadingState } from '@/components/services/LoadingState';
import { Calendar, Clock, CheckCircle } from 'lucide-react';
import { useMaintenanceData } from './hooks/useMaintenanceData';
import { useToast } from '@/hooks/use-toast';

interface ScheduledMaintenanceTabProps {
  refreshTrigger?: number;
}

export const ScheduledMaintenanceTab = ({ refreshTrigger = 0 }: ScheduledMaintenanceTabProps) => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [manualRefresh, setManualRefresh] = React.useState(0);

  const combinedRefreshTrigger = refreshTrigger + manualRefresh;

  const {
    loading,
    filter,
    setFilter,
    maintenanceData,
    overviewStats,
    fetchMaintenanceData,
    isEmpty,
    error,
    initialized,
  } = useMaintenanceData({ refreshTrigger: combinedRefreshTrigger });

  useEffect(() => {
    if (error) {
      toast({
        title: t('error'),
        description: error,
        variant: 'destructive',
      });
    }
  }, [error, toast, t]);

  useEffect(() => {
    fetchMaintenanceData(true);
  }, [fetchMaintenanceData]);

  const handleMaintenanceUpdated = () => {
    setManualRefresh((prev) => prev + 1);
  };

  const handleTabChange = (value: string) => {
    setFilter(value);
  };

  if (loading && !initialized) {
    return <LoadingState />;
  }

  const cyberCard = (
    title: string,
    value: string | number,
    icon: JSX.Element,
    variantClass: string,
    iconTintBg: string
  ) => (
    <Card
      className={`${variantClass} rounded-xl shadow-lg overflow-hidden transition-all duration-300 hover:shadow-xl relative z-10`}
    >
      <div className="kpi-cyber-grid-overlay" />
      <CardHeader className="pb-2 relative z-10">
        <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex items-center justify-between relative z-10">
        <span className="text-3xl font-display font-bold text-foreground">{value}</span>
        <div className={`rounded-xl p-2.5 border backdrop-blur-sm ${iconTintBg}`}>
          {icon}
        </div>
      </CardContent>
    </Card>
  );

  return (
    <>
      <MaintenanceStatusChecker
        maintenanceData={maintenanceData}
        onStatusUpdated={handleMaintenanceUpdated}
      />

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8 w-full">
        {cyberCard(
          t('upcomingMaintenance'),
          loading ? '...' : overviewStats.upcoming,
          <Calendar className="h-5 w-5 text-cyan-400" />,
          'kpi-cyber-neutral',
          'bg-cyan-500/15 border-cyan-500/30'
        )}
        {cyberCard(
          t('ongoingMaintenance'),
          loading ? '...' : overviewStats.ongoing,
          <Clock className="h-5 w-5 text-amber-400" />,
          'kpi-cyber-warn',
          'bg-amber-500/15 border-amber-500/30'
        )}
        {cyberCard(
          t('completedMaintenance'),
          loading ? '...' : overviewStats.completed,
          <CheckCircle className="h-5 w-5 text-emerald-400" />,
          'kpi-cyber-up',
          'bg-emerald-500/15 border-emerald-500/30'
        )}
        {cyberCard(
          t('totalScheduledHours'),
          loading ? '...' : `${overviewStats.totalDuration}h`,
          <Clock className="h-5 w-5 text-violet-400" />,
          'kpi-cyber-violet',
          'bg-violet-500/15 border-violet-500/30'
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('scheduledMaintenance')}</CardTitle>
          <CardDescription>
            {t('scheduledMaintenanceDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            defaultValue="upcoming"
            value={filter}
            className="w-full"
            onValueChange={handleTabChange}
          >
            <TabsList className="mb-6">
              <TabsTrigger value="upcoming">{t('upcomingMaintenance')}</TabsTrigger>
              <TabsTrigger value="ongoing">{t('ongoingMaintenance')}</TabsTrigger>
              <TabsTrigger value="completed">{t('completedMaintenance')}</TabsTrigger>
            </TabsList>

            <TabsContent value="upcoming">
              <MaintenanceTable
                data={maintenanceData}
                isLoading={loading && initialized}
                onMaintenanceUpdated={handleMaintenanceUpdated}
              />
            </TabsContent>

            <TabsContent value="ongoing">
              <MaintenanceTable
                data={maintenanceData}
                isLoading={loading && initialized}
                onMaintenanceUpdated={handleMaintenanceUpdated}
              />
            </TabsContent>

            <TabsContent value="completed">
              <MaintenanceTable
                data={maintenanceData}
                isLoading={loading && initialized}
                onMaintenanceUpdated={handleMaintenanceUpdated}
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </>
  );
};
