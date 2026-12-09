import React, { useEffect, useState } from "react";
import { Box, Laptop, Loader2, Sparkles, Zap } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ASSET_CATEGORY_META,
  AssetCategory,
  AssetCriticality,
  BusinessAsset,
  BusinessAssetInput,
  assetService,
  getCategoryLabel,
} from "@/services/assetService";
import {
  getHardwareModelsForCategory,
  resolveHardwareModel,
} from "@/services/hardwareCatalog";
import { Server } from "@/types/server.types";
import { Service } from "@/types/service.types";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import { pb } from "@/lib/pocketbase";

interface AssetFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  asset?: BusinessAsset | null;
  servers: Server[];
  services: Service[];
  allAssets: BusinessAsset[];
  onSave: (data: BusinessAssetInput, existingId?: string) => Promise<void>;
}

const DEFAULT_FORM: BusinessAssetInput = {
  asset_tag: "",
  name: "",
  category: "server",
  branch: "Matriz",
  owner: "Operaciones TI",
  ip_address: "",
  mac_address: "",
  os_firmware: "",
  hardware_model: "",
  warranty_expiry: "",
  criticality: "high",
  linked_server_id: "",
  linked_service_id: "",
  parent_asset_id: "",
  cpu_warn_threshold: 80,
  ram_warn_threshold: 80,
  disk_warn_threshold: 85,
  latency_warn_ms: 500,
  notes: "",
};

interface NavigatorWithUAData extends Navigator {
  deviceMemory?: number;
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
    brands?: Array<{ brand: string; version: string }>;
    getHighEntropyValues?: (hints: string[]) => Promise<{
      platform?: string;
      platformVersion?: string;
      architecture?: string;
      bitness?: string;
      model?: string;
    }>;
  };
}

async function detectBrowserDeviceDetails(): Promise<{
  osLabel: string;
  browser: string;
  cores: number;
  memoryGb?: number;
  screen: string;
  timezone: string;
  isMobile: boolean;
}> {
  const nav = navigator as NavigatorWithUAData;
  const ua = nav.userAgent || "";
  let osLabel = "";
  let isMobile = Boolean(nav.userAgentData?.mobile);

  if (nav.userAgentData?.getHighEntropyValues) {
    try {
      const hi = await nav.userAgentData.getHighEntropyValues([
        "platform",
        "platformVersion",
        "architecture",
        "bitness",
      ]);
      const plat = (hi.platform || nav.userAgentData.platform || "").trim();
      const majorVer = parseInt((hi.platformVersion || "").split(".")[0] || "0", 10);
      const arch = hi.architecture ? `${hi.architecture}${hi.bitness ? `-${hi.bitness}` : ""}` : "";

      if (plat.toLowerCase() === "windows") {
        const winName = majorVer >= 13 ? "Windows 11" : majorVer > 0 ? "Windows 10" : "Windows";
        osLabel = arch ? `${winName} (${arch})` : winName;
      } else if (plat) {
        osLabel = [plat, hi.platformVersion?.split(".")[0], arch ? `(${arch})` : ""]
          .filter(Boolean)
          .join(" ");
      }
    } catch {
      // Fallback to userAgent string parsing below
    }
  }

  if (!osLabel) {
    if (/Windows NT 10\.0/i.test(ua)) osLabel = "Windows 10/11";
    else if (/Windows/i.test(ua)) osLabel = "Windows";
    else if (/Mac OS X/i.test(ua)) osLabel = "macOS";
    else if (/Android/i.test(ua)) {
      osLabel = "Android";
      isMobile = true;
    } else if (/iPhone|iPad/i.test(ua)) {
      osLabel = "iOS / iPadOS";
      isMobile = true;
    } else if (/Linux/i.test(ua)) osLabel = "Linux";
    else osLabel = nav.platform || "Unknown OS";
  }

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  return {
    osLabel,
    browser,
    cores: nav.hardwareConcurrency || 0,
    memoryGb: nav.deviceMemory,
    screen: `${window.screen.width}x${window.screen.height}`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    isMobile,
  };
}

export const AssetFormDialog: React.FC<AssetFormDialogProps> = ({
  open,
  onOpenChange,
  asset,
  servers,
  services,
  allAssets,
  onSave,
}) => {
  const { language } = useLanguage();
  const { toast } = useToast();
  const isEs = language !== "en";
  const [form, setForm] = useState<BusinessAssetInput>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [autoAdding, setAutoAdding] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (asset) {
      setForm({
        asset_tag: asset.asset_tag || "",
        name: asset.name || "",
        category: (asset.category as AssetCategory) || "server",
        branch: asset.branch || "",
        owner: asset.owner || "",
        ip_address: asset.ip_address || "",
        mac_address: asset.mac_address || "",
        os_firmware: asset.os_firmware || "",
        hardware_model: asset.hardware_model || "",
        warranty_expiry: asset.warranty_expiry || "",
        criticality: (asset.criticality as AssetCriticality) || "high",
        linked_server_id: asset.linked_server_id || "",
        linked_service_id: asset.linked_service_id || "",
        parent_asset_id: asset.parent_asset_id || "",
        cpu_warn_threshold: asset.cpu_warn_threshold || 80,
        ram_warn_threshold: asset.ram_warn_threshold || 80,
        disk_warn_threshold: asset.disk_warn_threshold || 85,
        latency_warn_ms: asset.latency_warn_ms || 500,
        notes: asset.notes || "",
      });
    } else {
      const seq = String(allAssets.length + 1).padStart(3, "0");
      setForm({
        ...DEFAULT_FORM,
        branch: isEs ? "Matriz" : "HQ",
        owner: isEs ? "Operaciones TI" : "IT Operations",
        asset_tag: `VPR-${seq}`,
      });
    }
  }, [open, asset, allAssets.length, isEs]);

  const buildCurrentDevicePayload = async (): Promise<{
    payload: BusinessAssetInput;
    isLocalOrDocker: boolean;
  }> => {
    const [browserInfo, clientInfo] = await Promise.all([
      detectBrowserDeviceDetails(),
      assetService.getClientInfo().catch(() => ({
        ip_address: window.location.hostname || "127.0.0.1",
        hostname: "",
        is_local_or_docker: true,
      })),
    ]);

    const seq = String(allAssets.length + 1).padStart(3, "0");
    const shortOs = browserInfo.osLabel.split(" ")[0].toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "DEV";
    const resolvedIp = clientInfo.ip_address || window.location.hostname || "127.0.0.1";
    const baseName = clientInfo.hostname
      ? clientInfo.hostname
      : isEs
      ? `Este Equipo (${browserInfo.osLabel.split(" (")[0]})`
      : `This Device (${browserInfo.osLabel.split(" (")[0]})`;

    const currentUserRecord = pb.authStore.record as { full_name?: string; email?: string } | null;
    const ownerName =
      currentUserRecord?.full_name ||
      currentUserRecord?.email ||
      form.owner ||
      (isEs ? "Operaciones TI" : "IT Operations");

    const hwParts: string[] = [];
    if (browserInfo.cores > 0) hwParts.push(`CPU: ${browserInfo.cores} hilos`);
    if (browserInfo.memoryGb) hwParts.push(`RAM aprox: ${browserInfo.memoryGb} GB`);
    hwParts.push(`Pantalla: ${browserInfo.screen}`);
    hwParts.push(`Navegador: ${browserInfo.browser}`);
    if (browserInfo.timezone) hwParts.push(`TZ: ${browserInfo.timezone}`);

    const autoNote = isEs
      ? `Auto-detectado desde la sesión web actual. ${hwParts.join(" | ")}.${
          clientInfo.is_local_or_docker
            ? " Nota: IP detectada vía red local/Docker; ajústala si deseas monitorear su IP LAN física."
            : ""
        }`
      : `Auto-detected from current browser session. ${hwParts.join(" | ")}.${
          clientInfo.is_local_or_docker
            ? " Note: IP detected via local/Docker network; adjust it if monitoring physical LAN IP."
            : ""
        }`;

    return {
      isLocalOrDocker: Boolean(clientInfo.is_local_or_docker),
      payload: {
        ...form,
        asset_tag: `WS-${shortOs}-${seq}`,
        name: baseName,
        category: "workstation",
        criticality: "medium",
        branch: form.branch?.trim() || (isEs ? "Local / Matriz" : "Local / HQ"),
        owner: ownerName,
        ip_address: resolvedIp,
        os_firmware: browserInfo.osLabel,
        notes: autoNote,
      },
    };
  };

  const handleAutoDetectCurrentDevice = async () => {
    setDetecting(true);
    try {
      const { payload, isLocalOrDocker } = await buildCurrentDevicePayload();
      setForm(payload);
      toast({
        title: isEs ? "Equipo actual detectado" : "Current device detected",
        description: isEs
          ? `${payload.name} • ${payload.os_firmware} (${payload.ip_address})${
              isLocalOrDocker ? " — Puedes ajustar la IP LAN o MAC antes de guardar." : ""
            }`
          : `${payload.name} • ${payload.os_firmware} (${payload.ip_address})`,
      });
    } catch (err) {
      toast({
        title: isEs ? "No se pudo detectar el equipo" : "Could not detect device",
        description: err instanceof Error ? err.message : "Error",
        variant: "destructive",
      });
    } finally {
      setDetecting(false);
    }
  };

  const handleQuickAddCurrentDevice = async () => {
    setAutoAdding(true);
    try {
      const { payload } = await buildCurrentDevicePayload();
      await onSave(payload, asset?.id);
      onOpenChange(false);
    } catch (err) {
      toast({
        title: isEs ? "No se pudo auto-agregar el equipo" : "Could not auto-add device",
        description: err instanceof Error ? err.message : "Error",
        variant: "destructive",
      });
    } finally {
      setAutoAdding(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await onSave(
        {
          ...form,
          name: form.name.trim(),
          asset_tag: form.asset_tag.trim(),
          branch: form.branch.trim(),
          owner: form.owner.trim(),
          ip_address: form.ip_address.trim(),
          mac_address: (form.mac_address || "").trim(),
          os_firmware: (form.os_firmware || "").trim(),
          hardware_model: (form.hardware_model || "").trim(),
          warranty_expiry: (form.warranty_expiry || "").trim(),
          notes: (form.notes || "").trim(),
        },
        asset?.id
      );
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const parentCandidates = allAssets.filter((item) => item.id !== asset?.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-card border-border">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {asset
              ? isEs
                ? "Editar Activo Empresarial"
                : "Edit Business Asset"
              : isEs
              ? "Registrar Activo / Dispositivo"
              : "Register Business Asset / Device"}
          </DialogTitle>
          <DialogDescription>
            {isEs
              ? "Controla servidores, equipos de red, terminales POS o sensores IoT vinculados a monitores y umbrales de alerta en vivo."
              : "Track servers, network gear, workstations, POS terminals, or IoT devices and bind them to live monitors and warning thresholds."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!asset && (
            <div className="rounded-sm border border-border border-l-2 border-l-[hsl(var(--clay))] bg-secondary/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Laptop className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                  {isEs
                    ? "Auto-detectar el equipo desde el que consultas"
                    : "Auto-detect the device you are using"}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {isEs
                    ? "Detecta SO, IP vista por el servidor, hardware y responsable. (La MAC no es accesible desde el navegador por seguridad)."
                    : "Detects OS, server-seen IP, hardware, and owner. (MAC address is restricted by browsers for security)."}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={detecting || autoAdding || saving}
                  onClick={handleAutoDetectCurrentDevice}
                  className="h-8 text-xs"
                >
                  {detecting ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 mr-1.5 text-[hsl(var(--clay))]" />
                  )}
                  {isEs ? "Autocompletar" : "Auto-fill"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={detecting || autoAdding || saving}
                  onClick={handleQuickAddCurrentDevice}
                  className="h-8 text-xs editorial-cta bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {autoAdding ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Zap className="h-3.5 w-3.5 mr-1.5 text-[hsl(var(--clay))]" />
                  )}
                  {isEs ? "Auto-agregar" : "Quick Add"}
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="asset_tag">{isEs ? "Etiqueta / Código" : "Asset Tag"}</Label>
              <Input
                id="asset_tag"
                value={form.asset_tag}
                onChange={(e) => setForm({ ...form, asset_tag: e.target.value })}
                placeholder="VPR-001"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="asset_name">
                {isEs ? "Nombre del Activo / Dispositivo *" : "Asset / Device Name *"}
              </Label>
              <Input
                id="asset_name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={
                  isEs
                    ? "Ej. Nodo BD ERP 01 o Router Principal Sucursal"
                    : "e.g. ERP Database Node 01 or Store 2 Core Router"
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>{isEs ? "Categoría" : "Category"}</Label>
              <Select
                value={form.category}
                onValueChange={(v) => {
                  const nextCat = v as AssetCategory;
                  const validModels = getHardwareModelsForCategory(nextCat);
                  const keepModel = validModels.some((m) => m.id === form.hardware_model);
                  setForm({
                    ...form,
                    category: nextCat,
                    hardware_model: keepModel ? form.hardware_model : "",
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ASSET_CATEGORY_META) as AssetCategory[]).map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {getCategoryLabel(cat, language)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>{isEs ? "Criticidad" : "Criticality"}</Label>
              <Select
                value={form.criticality}
                onValueChange={(v) => setForm({ ...form, criticality: v as AssetCriticality })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="critical">{isEs ? "Crítico" : "Critical"}</SelectItem>
                  <SelectItem value="high">{isEs ? "Alto" : "High"}</SelectItem>
                  <SelectItem value="medium">{isEs ? "Medio" : "Medium"}</SelectItem>
                  <SelectItem value="low">{isEs ? "Bajo" : "Low"}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ip_address">{isEs ? "IP / Host" : "IP / Hostname"}</Label>
              <Input
                id="ip_address"
                value={form.ip_address}
                onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                placeholder="192.168.10.20"
                className="font-mono"
              />
            </div>
          </div>

          {/* Real-world 3D Hardware Series Selector */}
          {(() => {
            const categoryModels = getHardwareModelsForCategory(form.category);
            const previewModel = resolveHardwareModel({
              hardware_model: form.hardware_model,
              category: form.category,
              name: form.name,
              os_firmware: form.os_firmware,
              notes: form.notes,
            });
            return (
              <div className="rounded-sm border border-border/80 bg-secondary/35 p-3 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <Label className="flex items-center gap-1.5 text-xs font-medium">
                    <Box className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                    {isEs ? "Modelo / Serie de Hardware (Vista 3D)" : "Hardware Model / Series (3D View)"}
                  </Label>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {isEs ? "Render 3D:" : "3D Render:"}{" "}
                    <strong className="text-foreground font-medium">
                      {previewModel.vendor} {previewModel.series}
                    </strong>
                  </span>
                </div>
                <Select
                  value={form.hardware_model || "__auto__"}
                  onValueChange={(val) =>
                    setForm({ ...form, hardware_model: val === "__auto__" ? "" : val })
                  }
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__auto__">
                      {isEs
                        ? `Auto-detectar por nombre (actual: ${previewModel.vendor} ${previewModel.series})`
                        : `Auto-detect from name (current: ${previewModel.vendor} ${previewModel.series})`}
                    </SelectItem>
                    {categoryModels.map((model) => (
                      <SelectItem key={model.id} value={model.id}>
                        {model.label} — {isEs ? model.formFactorEs : model.formFactorEn}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="branch">{isEs ? "Sucursal / Sede" : "Branch / Site"}</Label>
              <Input
                id="branch"
                value={form.branch}
                onChange={(e) => setForm({ ...form, branch: e.target.value })}
                placeholder={isEs ? "Matriz / Sucursal Norte" : "HQ / North Branch"}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="owner">{isEs ? "Responsable" : "Responsible Owner"}</Label>
              <Input
                id="owner"
                value={form.owner}
                onChange={(e) => setForm({ ...form, owner: e.target.value })}
                placeholder={isEs ? "Operaciones TI / Encargado" : "IT Ops / Store Lead"}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="warranty">{isEs ? "Vencimiento Garantía" : "Warranty Expiry"}</Label>
              <Input
                id="warranty"
                type="date"
                value={form.warranty_expiry || ""}
                onChange={(e) => setForm({ ...form, warranty_expiry: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mac_address">{isEs ? "Dirección MAC" : "MAC Address"}</Label>
              <Input
                id="mac_address"
                value={form.mac_address || ""}
                onChange={(e) => setForm({ ...form, mac_address: e.target.value })}
                placeholder="00:1A:2B:3C:4D:5E"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="os_firmware">{isEs ? "Sistema / Firmware" : "OS / Firmware"}</Label>
              <Input
                id="os_firmware"
                value={form.os_firmware || ""}
                onChange={(e) => setForm({ ...form, os_firmware: e.target.value })}
                placeholder="Ubuntu 24.04 / RouterOS 7.15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/80">
            <div className="space-y-1.5">
              <Label>{isEs ? "Agente de Servidor" : "Linked Server Agent"}</Label>
              <Select
                value={form.linked_server_id || "__none__"}
                onValueChange={(v) =>
                  setForm({ ...form, linked_server_id: v === "__none__" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={isEs ? "Ninguno" : "None"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{isEs ? "Ninguno" : "None"}</SelectItem>
                  {servers.map((srv) => (
                    <SelectItem key={srv.id} value={srv.id}>
                      {srv.name} ({srv.ip_address || srv.hostname})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>{isEs ? "Monitor de Servicio" : "Linked Uptime Monitor"}</Label>
              <Select
                value={form.linked_service_id || "__none__"}
                onValueChange={(v) =>
                  setForm({ ...form, linked_service_id: v === "__none__" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={isEs ? "Ninguno" : "None"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{isEs ? "Ninguno" : "None"}</SelectItem>
                  {services.map((svc) => (
                    <SelectItem key={svc.id} value={svc.id}>
                      {svc.name} ({svc.type.toUpperCase()})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>{isEs ? "Dependencia Superior" : "Upstream Dependency"}</Label>
              <Select
                value={form.parent_asset_id || "__none__"}
                onValueChange={(v) =>
                  setForm({ ...form, parent_asset_id: v === "__none__" ? "" : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={isEs ? "Ninguno (Nodo Raíz)" : "None (Root)"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">
                    {isEs ? "Ninguno (Nodo Raíz)" : "None (Root Node)"}
                  </SelectItem>
                  {parentCandidates.map((cand) => (
                    <SelectItem key={cand.id} value={cand.id}>
                      {cand.asset_tag ? `${cand.asset_tag} - ` : ""}
                      {cand.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/80">
            <div className="space-y-1.5">
              <Label htmlFor="cpu_warn">{isEs ? "Umbral CPU %" : "Low CPU %"}</Label>
              <Input
                id="cpu_warn"
                type="number"
                min={1}
                max={100}
                value={form.cpu_warn_threshold || 80}
                onChange={(e) =>
                  setForm({ ...form, cpu_warn_threshold: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ram_warn">{isEs ? "Umbral RAM %" : "Low RAM %"}</Label>
              <Input
                id="ram_warn"
                type="number"
                min={1}
                max={100}
                value={form.ram_warn_threshold || 80}
                onChange={(e) =>
                  setForm({ ...form, ram_warn_threshold: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="disk_warn">{isEs ? "Umbral Disco %" : "Low Disk %"}</Label>
              <Input
                id="disk_warn"
                type="number"
                min={1}
                max={100}
                value={form.disk_warn_threshold || 85}
                onChange={(e) =>
                  setForm({ ...form, disk_warn_threshold: Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="latency_warn">{isEs ? "Latencia Máx ms" : "Low Latency ms"}</Label>
              <Input
                id="latency_warn"
                type="number"
                min={10}
                value={form.latency_warn_ms || 500}
                onChange={(e) =>
                  setForm({ ...form, latency_warn_ms: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notes">{isEs ? "Notas Operativas / Rack / Bitácora" : "Operational Notes / Rack / Runbook"}</Label>
            <Textarea
              id="notes"
              rows={2}
              value={form.notes || ""}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder={
                isEs
                  ? "Rack B2, respaldado con UPS, contacto de reinicio..."
                  : "Rack B2, UPS backed, reboot contact..."
              }
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {isEs ? "Cancelar" : "Cancel"}
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-slate-950 font-semibold shadow-[0_0_16px_-4px_rgba(0,229,255,0.65)]"
            >
              {saving
                ? isEs
                  ? "Guardando..."
                  : "Saving..."
                : asset
                ? isEs
                  ? "Guardar Cambios"
                  : "Save Changes"
                : isEs
                ? "Registrar Activo"
                : "Register Asset"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
