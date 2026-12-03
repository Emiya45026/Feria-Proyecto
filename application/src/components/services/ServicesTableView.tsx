
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Service } from "@/types/service.types";
import { ServiceRow } from "@/components/services/ServiceRow";
import { useLanguage } from "@/contexts/LanguageContext";

interface ServicesTableViewProps {
  services: Service[];
  onViewDetail: (service: Service) => void;
  onPauseResume: (service: Service) => Promise<void>;
  onEdit: (service: Service) => void;
  onDelete: (service: Service) => void;
  onMuteAlerts?: (service: Service) => Promise<void>;
}

export const ServicesTableView = ({ 
  services,
  onViewDetail,
  onPauseResume,
  onEdit,
  onDelete,
  onMuteAlerts
}: ServicesTableViewProps) => {
  const { t } = useLanguage();

  return (
    <div className="bg-card rounded-xl overflow-hidden border border-border/80 shadow-md">
      <div className="overflow-auto">
        <Table>
          <TableHeader className="bg-muted/40 sticky top-0 z-10 border-b border-border/80">
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="text-muted-foreground font-semibold text-sm py-3.5">{t("serviceName")}</TableHead>
              <TableHead className="text-muted-foreground font-semibold text-sm py-3.5">{t("serviceType")}</TableHead>
              <TableHead className="text-muted-foreground font-semibold text-sm py-3.5">{t("serviceStatus")}</TableHead>
              <TableHead className="text-muted-foreground font-semibold text-sm py-3.5">{t("responseTime")}</TableHead>
              <TableHead className="text-muted-foreground font-semibold text-sm py-3.5">{t("uptime")}</TableHead>
              <TableHead className="text-muted-foreground font-semibold text-sm py-3.5">{t("lastChecked")}</TableHead>
              <TableHead className="text-muted-foreground font-semibold text-sm py-3.5">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {services.length > 0 ? (
              services.map((service) => (
                <ServiceRow 
                  key={service.id}
                  service={service}
                  onViewDetail={onViewDetail}
                  onPauseResume={onPauseResume}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onMuteAlerts={onMuteAlerts}
                />
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-8 text-base text-muted-foreground">
                  {t("noServices")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};