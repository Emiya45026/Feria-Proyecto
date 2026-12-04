import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowUp, ArrowDown, Pause, AlertTriangle } from "lucide-react";
import { Service } from "@/services/serviceService";
import { useLanguage } from "@/contexts/LanguageContext";

interface StatusCardsProps {
  services: Service[];
}

export const StatusCards = ({ services }: StatusCardsProps) => {
  const { t } = useLanguage();

  const upServices = services.filter((s) => s.status === "up").length;
  const downServices = services.filter((s) => s.status === "down").length;
  const pausedServices = services.filter((s) => s.status === "paused").length;
  const warningServices = services.filter((s) => s.responseTime > 1000).length;

  const cards = [
    {
      label: t("upServices"),
      value: upServices,
      skin: "kpi-cyber-up",
      iconWrap: "bg-emerald-400/20 border-emerald-300/35 text-emerald-300",
      Icon: ArrowUp,
    },
    {
      label: t("downServices"),
      value: downServices,
      skin: "kpi-cyber-down",
      iconWrap: "bg-rose-400/20 border-rose-300/35 text-rose-300",
      Icon: ArrowDown,
    },
    {
      label: t("pausedServices"),
      value: pausedServices,
      skin: "kpi-cyber-paused",
      iconWrap: "bg-cyan-400/20 border-cyan-300/35 text-cyan-300",
      Icon: Pause,
    },
    {
      label: t("warningServices"),
      value: warningServices,
      skin: "kpi-cyber-warn",
      iconWrap: "bg-amber-400/20 border-amber-300/35 text-amber-300",
      Icon: AlertTriangle,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8 w-full">
      {cards.map(({ label, value, skin, iconWrap, Icon }) => (
        <Card
          key={label}
          className={`rounded-sm overflow-hidden transition-[border-color] duration-150 relative z-10 ${skin}`}
        >
          <CardHeader className="pb-2 relative z-10">
            <CardTitle className="text-[11px] font-mono uppercase tracking-wider text-[#B6AEAB]">
              {label}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between relative z-10">
            <span className="text-4xl font-display font-medium tabular-nums text-[#FAF9F5]">{value}</span>
            <div className="rounded-sm p-2.5 border border-[#4D4D40] bg-[#2E2E26] text-[#DCCEC1]">
              <Icon className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
