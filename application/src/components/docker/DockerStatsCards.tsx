import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Container, Play, Square, AlertTriangle } from "lucide-react";
import { DockerStats } from "@/types/docker.types";
import { useLanguage } from "@/contexts/LanguageContext";

interface DockerStatsCardsProps {
  stats: DockerStats;
}

export const DockerStatsCards = ({ stats }: DockerStatsCardsProps) => {
  const { t } = useLanguage();

  const cards = [
    {
      title: t("totalContainers", "docker"),
      value: stats.total,
      icon: Container,
      skin: "kpi-cyber-paused",
      iconWrap: "bg-cyan-400/20 border-cyan-300/35 text-cyan-300",
    },
    {
      title: t("running", "docker"),
      value: stats.running,
      icon: Play,
      skin: "kpi-cyber-up",
      iconWrap: "bg-emerald-400/20 border-emerald-300/35 text-emerald-300",
    },
    {
      title: t("stopped", "docker"),
      value: stats.stopped,
      icon: Square,
      skin: "kpi-cyber-neutral",
      iconWrap: "bg-slate-400/20 border-slate-300/30 text-slate-300",
    },
    {
      title: t("warning", "docker"),
      value: stats.warning,
      icon: AlertTriangle,
      skin: "kpi-cyber-warn",
      iconWrap: "bg-amber-400/20 border-amber-300/35 text-amber-300",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
      {cards.map((card) => {
        const IconComponent = card.icon;
        return (
          <Card
            key={card.title}
            className={`rounded-xl overflow-hidden transition-all duration-300 hover:shadow-xl transform hover:-translate-y-1 relative ${card.skin}`}
          >
            <div className="absolute inset-0 z-0 opacity-20 kpi-cyber-grid-overlay pointer-events-none" />
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 relative z-10">
              <CardTitle className="text-xs font-mono uppercase tracking-wider text-slate-200/90">
                {card.title}
              </CardTitle>
              <div className={`p-2.5 rounded-xl border backdrop-blur-sm ${card.iconWrap}`}>
                <IconComponent className="h-4 w-4" />
              </div>
            </CardHeader>
            <CardContent className="relative z-10">
              <div className="flex items-center justify-between">
                <div className="text-3xl font-display font-bold tabular-nums text-white">
                  {card.value}
                </div>
                <Badge
                  variant="outline"
                  className="text-xs font-mono font-bold px-2 py-1 rounded-md bg-white/10 backdrop-blur-sm text-white border border-white/25"
                >
                  {t("containersLabel", "docker")}
                </Badge>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};
