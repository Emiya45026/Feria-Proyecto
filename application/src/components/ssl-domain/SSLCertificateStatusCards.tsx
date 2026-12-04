import React from "react";
import { SSLCertificate } from "@/types/ssl.types";
import { useLanguage } from "@/contexts/LanguageContext";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Shield, ShieldAlert, ShieldX } from "lucide-react";

interface SSLCertificateStatusCardsProps {
  certificates: SSLCertificate[];
}

export const SSLCertificateStatusCards = ({ certificates }: SSLCertificateStatusCardsProps) => {
  const { t } = useLanguage();

  const validCount = certificates.filter((cert) => cert.status === "valid").length;
  const expiringCount = certificates.filter((cert) => cert.status === "expiring_soon").length;
  const expiredCount = certificates.filter((cert) => cert.status === "expired").length;

  const cards = [
    {
      label: t("validCertificates"),
      value: validCount,
      skin: "kpi-cyber-up",
      iconWrap: "bg-emerald-400/20 border-emerald-300/35 text-emerald-300",
      Icon: Shield,
    },
    {
      label: t("expiringSoon"),
      value: expiringCount,
      skin: "kpi-cyber-warn",
      iconWrap: "bg-amber-400/20 border-amber-300/35 text-amber-300",
      Icon: ShieldAlert,
    },
    {
      label: t("expired"),
      value: expiredCount,
      skin: "kpi-cyber-down",
      iconWrap: "bg-rose-400/20 border-rose-300/35 text-rose-300",
      Icon: ShieldX,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-8 w-full">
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
