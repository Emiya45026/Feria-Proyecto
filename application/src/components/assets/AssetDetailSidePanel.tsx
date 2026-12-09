import React, { Suspense, useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Box,
  Calendar,
  Cpu,
  Edit3,
  Eye,
  GitBranch,
  HardDrive,
  Monitor,
  Network,
  Orbit,
  Printer,
  RotateCcw,
  Router,
  Server as ServerIcon,
  Trash2,
  User,
  X,
  Zap,
} from "lucide-react";
import {
  AssetCategory,
  BusinessAsset,
  EvaluatedAssetHealth,
  getCategoryLabel,
  getHealthBadge,
} from "@/services/assetService";
import { resolveHardwareModel } from "@/services/hardwareCatalog";
import { Server } from "@/types/server.types";
import { Service } from "@/types/service.types";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTheme } from "@/contexts/ThemeContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// Lazy-load the Three.js preview so it stays split out of the initial root bundle
const Asset3DPreviewCanvas = React.lazy(
  () => import("@/components/assets/Asset3DPreviewCanvas")
);

interface PreviewErrorBoundaryProps {
  onError: () => void;
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface PreviewErrorBoundaryState {
  hasError: boolean;
}

class PreviewErrorBoundary extends React.Component<
  PreviewErrorBoundaryProps,
  PreviewErrorBoundaryState
> {
  constructor(props: PreviewErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): PreviewErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface AssetDetailSidePanelProps {
  asset: BusinessAsset;
  linkedServer: Server | null;
  linkedService: Service | null;
  health: EvaluatedAssetHealth;
  allAssets: BusinessAsset[];
  justCreated?: boolean;
  onClose: () => void;
  onSelectAsset: (assetId: string) => void;
  onInspect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function renderFallbackCategoryIcon(category: AssetCategory) {
  const cls = "h-12 w-12 text-foreground/80";
  switch (category) {
    case "network":
      return <Router className={cls} />;
    case "storage":
      return <HardDrive className={cls} />;
    case "workstation":
    case "pos":
      return <Monitor className={cls} />;
    case "printer":
      return <Printer className={cls} />;
    case "ups_iot":
      return <Zap className={cls} />;
    default:
      return <ServerIcon className={cls} />;
  }
}

function getCriticalityBadge(criticality: string, isEs: boolean) {
  switch (criticality) {
    case "critical":
      return {
        label: isEs ? "CRÍTICA" : "CRITICAL",
        cls: "bg-red-700/10 text-red-800 dark:text-red-300 border-red-700/35",
      };
    case "high":
      return {
        label: isEs ? "ALTA" : "HIGH",
        cls: "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/35",
      };
    case "medium":
      return {
        label: isEs ? "MEDIA" : "MEDIUM",
        cls: "bg-secondary text-foreground border-border",
      };
    default:
      return {
        label: isEs ? "BAJA" : "LOW",
        cls: "bg-secondary text-muted-foreground border-border",
      };
  }
}

export const AssetDetailSidePanel: React.FC<AssetDetailSidePanelProps> = ({
  asset,
  linkedServer,
  linkedService,
  health,
  allAssets,
  justCreated = false,
  onClose,
  onSelectAsset,
  onInspect,
  onEdit,
  onDelete,
}) => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { theme } = useTheme();
  const isEs = language !== "en";

  const [autoRotate, setAutoRotate] = useState(true);
  const [resetNonce, setResetNonce] = useState(0);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const handleWebGLUnavailable = useCallback(() => {
    setWebglUnavailable(true);
  }, []);

  const category = (asset.category as AssetCategory) || "server";
  const resolvedHw = resolveHardwareModel({
    hardware_model: asset.hardware_model,
    category,
    name: asset.name,
    os_firmware: asset.os_firmware || linkedServer?.os_type,
    notes: asset.notes,
  });
  const healthBadge = getHealthBadge(health.status, language);
  const critBadge = getCriticalityBadge(asset.criticality, isEs);

  const parentAsset = asset.parent_asset_id
    ? allAssets.find((a) => a.id === asset.parent_asset_id) || null
    : null;
  const childAssets = allAssets.filter((a) => a.parent_asset_id === asset.id);
  const targetAddress =
    asset.ip_address ||
    linkedServer?.ip_address ||
    linkedService?.host ||
    linkedService?.url ||
    "—";

  const fallback2DStage = (
    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-secondary/40 text-center p-4">
      <div className="h-20 w-20 rounded-sm border border-border bg-card flex items-center justify-center">
        {renderFallbackCategoryIcon(category)}
      </div>
      <span className="text-[11px] font-mono text-muted-foreground">
        {getCategoryLabel(category, language)}
      </span>
    </div>
  );

  return (
    <aside
      aria-label={isEs ? "Detalle 3D del activo" : "Asset 3D detail panel"}
      className="w-full lg:w-[390px] xl:w-[420px] shrink-0 cyber-panel overflow-hidden flex flex-col animate-cejjas-fade-slide lg:sticky lg:top-4 lg:max-h-[calc(100vh-140px)]"
    >
      {/* Top Bar */}
      <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 bg-secondary/35">
        <div className="flex items-center gap-2 min-w-0">
          <Box className="h-4 w-4 text-[hsl(var(--clay))] shrink-0" />
          <span className="text-xs font-mono uppercase tracking-wider text-foreground truncate">
            {justCreated
              ? isEs
                ? "Activo Generado · Vista 3D"
                : "New Asset · 3D View"
              : isEs
                ? "Ficha del Activo · Vista 3D"
                : "Asset Dossier · 3D View"}
          </span>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="h-7 w-7 shrink-0"
          onClick={onClose}
          aria-label={isEs ? "Cerrar panel lateral" : "Close side panel"}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Interactive 3D Hardware Stage */}
      <div className="relative h-60 w-full border-b border-border bg-secondary/20 shrink-0 overflow-hidden">
        {!webglUnavailable ? (
          <PreviewErrorBoundary onError={handleWebGLUnavailable} fallback={fallback2DStage}>
            <Suspense
              fallback={
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs font-mono text-muted-foreground">
                  <Box className="h-5 w-5 animate-pulse" />
                  <span>{isEs ? "Cargando modelo 3D..." : "Loading 3D model..."}</span>
                </div>
              }
            >
              <Asset3DPreviewCanvas
                category={category}
                hardwareModel={resolvedHw.id}
                status={health.status}
                theme={theme}
                autoRotate={autoRotate}
                resetNonce={resetNonce}
                label={
                  isEs
                    ? `Modelo 3D interactivo de ${asset.name} (${resolvedHw.vendor} ${resolvedHw.series})`
                    : `Interactive 3D model of ${asset.name} (${resolvedHw.vendor} ${resolvedHw.series})`
                }
                onWebGLUnavailable={handleWebGLUnavailable}
              />
            </Suspense>
          </PreviewErrorBoundary>
        ) : (
          fallback2DStage
        )}

        {/* Top-left Hardware Series Overlay Pill */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-1.5">
          <Badge
            variant="outline"
            className="bg-card/90 backdrop-blur-sm border-border text-[10px] font-mono text-foreground truncate max-w-[68%]"
          >
            {resolvedHw.vendor} · {resolvedHw.series}
          </Badge>
          <Badge
            variant="outline"
            className="bg-card/90 backdrop-blur-sm border-border text-[10px] font-mono text-muted-foreground shrink-0"
          >
            {getCategoryLabel(category, language)}
          </Badge>
        </div>

        {/* Bottom Interactive Controls Overlay */}
        {!webglUnavailable && (
          <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
            <span className="rounded-sm bg-card/85 backdrop-blur-sm border border-border/80 px-2 py-0.5 text-[10px] font-mono text-muted-foreground">
              {isEs ? "Arrastra para rotar 3D" : "Drag to orbit 3D"}
            </span>
            <div className="flex items-center gap-1 pointer-events-auto">
              <Button
                type="button"
                size="sm"
                variant={autoRotate ? "secondary" : "outline"}
                className="h-6 px-2 text-[10px] gap-1 bg-card/90"
                onClick={() => setAutoRotate((v) => !v)}
                title={isEs ? "Activar o pausar rotación" : "Toggle auto-rotation"}
              >
                <Orbit className="h-3 w-3" />
                {isEs ? "Rotar" : "Spin"}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-6 w-6 bg-card/90"
                onClick={() => setResetNonce((n) => n + 1)}
                title={isEs ? "Restablecer ángulo" : "Reset angle"}
              >
                <RotateCcw className="h-3 w-3" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Asset Information */}
      <div className="p-4 space-y-4 overflow-y-auto custom-scrollbar flex-1">
        {/* Title, Tag & Health Badges */}
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                {asset.asset_tag && (
                  <Badge variant="outline" className="font-mono text-[10px] bg-secondary/70">
                    {asset.asset_tag}
                  </Badge>
                )}
                <Badge variant="outline" className={`font-mono text-[10px] ${critBadge.cls}`}>
                  {critBadge.label}
                </Badge>
              </div>
              <h2 className="text-xl font-display font-semibold leading-tight text-foreground break-words">
                {asset.name}
              </h2>
            </div>
            <Badge variant="outline" className={`shrink-0 ${healthBadge.pill}`}>
              <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${healthBadge.dot}`} />
              {healthBadge.text}
            </Badge>
          </div>

          <div className="rounded-sm border border-border bg-secondary/50 px-2.5 py-1.5 font-mono text-xs text-foreground flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {isEs ? "IP / Destino" : "IP / Target"}
            </span>
            <span className="truncate font-medium">{targetAddress}</span>
          </div>
        </div>

        {/* Core Metadata Grid */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-sm border border-border/80 bg-card p-2.5 col-span-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
              {isEs ? "Modelo / Serie Hardware 3D" : "3D Hardware Model / Series"}
            </span>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="font-medium text-foreground truncate">
                {resolvedHw.vendor} {resolvedHw.series}
              </span>
              <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                {isEs ? resolvedHw.formFactorEs : resolvedHw.formFactorEn}
              </span>
            </div>
          </div>

          <div className="rounded-sm border border-border/80 bg-card p-2.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
              {isEs ? "Sucursal / Sede" : "Branch / Site"}
            </span>
            <span className="mt-0.5 block font-medium text-foreground truncate">
              {asset.branch || "—"}
            </span>
          </div>

          <div className="rounded-sm border border-border/80 bg-card p-2.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <User className="h-3 w-3" />
              {isEs ? "Responsable" : "Owner"}
            </span>
            <span className="mt-0.5 block font-medium text-foreground truncate">
              {asset.owner || "—"}
            </span>
          </div>

          <div className="rounded-sm border border-border/80 bg-card p-2.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
              {isEs ? "SO / Firmware" : "OS / Firmware"}
            </span>
            <span className="mt-0.5 block font-medium text-foreground truncate">
              {asset.os_firmware || linkedServer?.os_type || "—"}
            </span>
          </div>

          <div className="rounded-sm border border-border/80 bg-card p-2.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {isEs ? "Garantía / MAC" : "Warranty / MAC"}
            </span>
            <span className="mt-0.5 block font-mono text-[11px] text-foreground truncate">
              {asset.warranty_expiry || asset.mac_address || "—"}
            </span>
          </div>
        </div>

        {/* Live Telemetry if linked */}
        {(linkedServer || linkedService) && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
              {isEs ? "Telemetría Vinculada" : "Linked Telemetry"}
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-sm border border-border bg-secondary/40 p-2.5 text-xs font-mono">
              <div>
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Cpu className="h-3 w-3" /> CPU
                </span>
                <span className="font-semibold text-foreground">
                  {linkedServer ? `${health.cpuPct}%` : "—"}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground block">RAM</span>
                <span className="font-semibold text-foreground">
                  {linkedServer ? `${health.ramPct}%` : "—"}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Activity className="h-3 w-3" /> {isEs ? "LAT." : "LAT."}
                </span>
                <span className="font-semibold text-foreground">
                  {linkedService ? `${health.responseMs}ms` : "—"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Thresholds */}
        <div className="rounded-sm border border-border/70 bg-secondary/30 px-3 py-2 flex items-center justify-between text-[11px] font-mono text-muted-foreground">
          <span>{isEs ? "Umbrales:" : "Thresholds:"}</span>
          <span>
            CPU {asset.cpu_warn_threshold || 80}% · RAM {asset.ram_warn_threshold || 80}% ·{" "}
            {asset.latency_warn_ms || 500}ms
          </span>
        </div>

        {/* Health Diagnosis */}
        <div className="space-y-1">
          <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
            {isEs ? "Estado y Diagnóstico" : "Health & Notes"}
          </div>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {health.reasons.map((reason, idx) => (
              <li key={idx} className="leading-relaxed">
                • {reason}
              </li>
            ))}
          </ul>
          {asset.notes && (
            <p className="mt-2 rounded-sm border border-border/70 bg-secondary/30 p-2.5 text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed">
              {asset.notes}
            </p>
          )}
        </div>

        {/* Topology Relationships */}
        {(parentAsset || childAssets.length > 0) && (
          <div className="space-y-2 border-t border-border/70 pt-3">
            <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <GitBranch className="h-3 w-3" />
              {isEs ? "Dependencias en Árbol" : "Tree Dependencies"}
            </div>
            {parentAsset && (
              <button
                type="button"
                onClick={() => onSelectAsset(parentAsset.id)}
                className="w-full text-left rounded-sm border border-border bg-secondary/40 hover:bg-secondary px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors"
              >
                <span className="text-muted-foreground text-[11px] shrink-0">
                  {isEs ? "Padre:" : "Parent:"}
                </span>
                <span className="font-medium text-foreground truncate">{parentAsset.name}</span>
              </button>
            )}
            {childAssets.length > 0 && (
              <div className="space-y-1">
                <span className="text-[11px] text-muted-foreground block">
                  {isEs
                    ? `${childAssets.length} equipo(s) dependiente(s):`
                    : `${childAssets.length} dependent asset(s):`}
                </span>
                {childAssets.slice(0, 4).map((child) => (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => onSelectAsset(child.id)}
                    className="w-full text-left rounded-sm border border-border/80 bg-card hover:bg-secondary/60 px-2.5 py-1 text-xs truncate transition-colors"
                  >
                    {child.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="p-3 border-t border-border bg-secondary/25 space-y-2 shrink-0">
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" className="h-8 text-xs gap-1.5" onClick={onInspect}>
            <Eye className="h-3.5 w-3.5" />
            {isEs ? "Inspección Profunda" : "Closer Look"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs gap-1.5"
            onClick={() => navigate(`/topology?focus=${encodeURIComponent(`asset-${asset.id}`)}`)}
          >
            <Network className="h-3.5 w-3.5" />
            {isEs ? "Ver en Árbol 3D" : "View in 3D Tree"}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs flex-1 gap-1.5"
            onClick={onEdit}
          >
            <Edit3 className="h-3 w-3" />
            {isEs ? "Editar activo" : "Edit asset"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs text-destructive hover:text-destructive gap-1.5"
            onClick={onDelete}
          >
            <Trash2 className="h-3 w-3" />
            {isEs ? "Eliminar" : "Delete"}
          </Button>
        </div>
      </div>
    </aside>
  );
};
