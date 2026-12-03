import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Server, Activity, AlertTriangle, Power } from "lucide-react";
import { ServerStats } from "@/types/server.types";
import { useLanguage } from "@/contexts/LanguageContext";

interface ServerStatsCardsProps {
  stats: ServerStats;
}

export const ServerStatsCards = ({ stats }: ServerStatsCardsProps) => {
  const { t } = useLanguage();

  const cards = [
    {
      title: t("totalServers", "instance"),
      value: stats.total,
      icon: Server,
      skin: "kpi-cyber-violet",
      iconWrap: "bg-violet-400/20 border-violet-300/35 text-violet-300",
    },
    {
      title: t("onlineServers", "instance"),
      value: stats.online,
      icon: Activity,
      skin: "kpi-cyber-up",
      iconWrap: "bg-emerald-400/20 border-emerald-300/35 text-emerald-300",
    },
    {
      title: t("offlineServers", "instance"),
      value: stats.offline,
      icon: Power,
      skin: "kpi-cyber-down",
      iconWrap: "bg-rose-400/20 border-rose-300/35 text-rose-300",
    },
    {
      title: t("warningServers", "instance"),
      value: stats.warning,
      icon: AlertTriangle,
      skin: "kpi-cyber-warn",
      iconWrap: "bg-amber-400/20 border-amber-300/35 text-amber-300",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8 w-full">
      {cards.map((card, index) => (
        <Card
          key={index}
          className={`rounded-sm overflow-hidden transition-[border-color] duration-150 relative z-10 ${card.skin}`}
        >
          <CardHeader className="pb-2 relative z-10">
            <CardTitle className="text-[11px] font-mono uppercase tracking-wider text-[#A8A29E]">
              {card.title}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between relative z-10">
            <span className="text-4xl font-display font-medium tabular-nums text-[#FAF9F6]">{card.value}</span>
            <div className="rounded-sm p-2.5 border border-[#2F2D2A] bg-[#1F1E1B] text-[#FAF9F6]">
              <card.icon className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
