import React, { ReactNode } from 'react';
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { useLanguage } from "@/contexts/LanguageContext";

interface OverviewCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon: ReactNode;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  className?: string;
  valueClassName?: string;
  isLoading?: boolean;
  color?: string;
  gradient?: string;
}

const SKIN_MAP: Record<string, string> = {
  blue: "kpi-cyber-paused",
  green: "kpi-cyber-up",
  amber: "kpi-cyber-warn",
  red: "kpi-cyber-down",
  purple: "kpi-cyber-violet",
  orange: "kpi-cyber-warn",
};

export const OverviewCard = ({
  title,
  value,
  description,
  icon,
  trend,
  className,
  valueClassName,
  isLoading = false,
  color = "blue",
  gradient,
}: OverviewCardProps) => {
  const { language } = useLanguage();
  const skinClass = SKIN_MAP[color] || SKIN_MAP.blue;

  return (
    <Card
      className={cn(
        "rounded-xl overflow-hidden transition-all duration-300 hover:shadow-xl transform hover:-translate-y-1 relative z-10",
        !gradient && skinClass,
        className
      )}
      style={gradient ? { background: gradient } : undefined}
    >
      <div className="absolute inset-0 z-0 opacity-20 kpi-cyber-grid-overlay pointer-events-none" />

      <CardContent className="p-6 relative z-10">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-slate-200/90 mb-1">{title}</p>
            {isLoading ? (
              <Skeleton className="h-8 w-16 bg-white/20" />
            ) : (
              <h3 className={cn("text-3xl font-display font-bold tabular-nums text-white", valueClassName)}>{value}</h3>
            )}
            {description && (
              <p className="text-xs text-slate-200/75 mt-1">{description}</p>
            )}
            {trend && (
              <div className={`flex items-center mt-2 text-sm ${trend.isPositive ? 'text-emerald-200' : 'text-rose-200'}`}>
                <span className="mr-1">{trend.isPositive ? '↑' : '↓'}</span>
                <span>{Math.abs(trend.value)}%</span>
                <span className="ml-1 text-white/70">
                  {language === 'es' ? 'vs mes anterior' : 'vs last month'}
                </span>
              </div>
            )}
          </div>
          <div className="rounded-xl p-3 bg-white/15 border border-white/25 backdrop-blur-sm">
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
