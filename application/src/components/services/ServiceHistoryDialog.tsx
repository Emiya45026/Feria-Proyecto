import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Service } from "@/types/service.types";
import { ServiceUptimeHistory } from "@/components/services/ServiceUptimeHistory";
import { DateRangeFilter, DateRangeOption } from "@/components/services/DateRangeFilter";
import { useLanguage } from "@/contexts/LanguageContext";

interface ServiceHistoryDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  selectedService: Service | null;
}

export const ServiceHistoryDialog = ({
  isOpen,
  onOpenChange,
  selectedService,
}: ServiceHistoryDialogProps) => {
  const { language } = useLanguage();
  const isEs = language === "es";
  const [startDate, setStartDate] = useState<Date>(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const [endDate, setEndDate] = useState<Date>(new Date());

  useEffect(() => {
    if (isOpen) {
      setStartDate(new Date(Date.now() - 24 * 60 * 60 * 1000));
      setEndDate(new Date());
    }
  }, [isOpen]);

  const handleDateRangeChange = (start: Date, end: Date, _option: DateRangeOption) => {
    setStartDate(start);
    setEndDate(end);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card text-card-foreground border-border/80 sm:max-w-[800px]">
        <DialogHeader>
          <DialogTitle className="text-xl font-display">
            {selectedService?.name} — {isEs ? "Historial de Disponibilidad" : "Uptime History"}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {isEs
              ? "Mostrando las comprobaciones de disponibilidad más recientes para este servicio."
              : "Showing the most recent uptime checks for this service."}
            {selectedService?.interval && (
              <span>
                {isEs
                  ? ` Verificado cada ${selectedService.interval} segundos.`
                  : ` Checked every ${selectedService.interval} seconds.`}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="mb-4">
          <DateRangeFilter onRangeChange={handleDateRangeChange} />
        </div>

        {selectedService && (
          <ServiceUptimeHistory
            serviceId={selectedService.id}
            serviceType={selectedService.type}
            startDate={startDate}
            endDate={endDate}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
