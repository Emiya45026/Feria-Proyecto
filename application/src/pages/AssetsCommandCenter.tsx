import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowDownCircle,
  CheckCircle2,
  Cpu,
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Server as ServerIcon,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Header } from "@/components/dashboard/Header";
import { useSidebar } from "@/contexts/SidebarContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { authService } from "@/services/authService";
import { serverService } from "@/services/serverService";
import { serviceService, Service } from "@/services/serviceService";
import { Server } from "@/types/server.types";
import {
  ASSET_CATEGORY_META,
  AssetCategory,
  BusinessAsset,
  BusinessAssetInput,
  EffectiveHealth,
  assetService,
  evaluateAssetHealth,
  getCategoryLabel,
  getHealthBadge,
  invalidateInventoryQueries,
} from "@/services/assetService";
import { resolveHardwareModel } from "@/services/hardwareCatalog";
import { AssetFormDialog } from "@/components/assets/AssetFormDialog";
import { AssetDetailSidePanel } from "@/components/assets/AssetDetailSidePanel";
import { CloserLookDrawer, CloserLookTarget } from "@/components/assets/CloserLookDrawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

const AssetsCommandCenter: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { sidebarCollapsed } = useSidebar();
  const { language } = useLanguage();
  const isEs = language !== "en";
  const currentUser = authService.getCurrentUser();

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [healthFilter, setHealthFilter] = useState<string>("all");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");

  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<BusinessAsset | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [recentAssetSnapshot, setRecentAssetSnapshot] = useState<BusinessAsset | null>(null);
  const [justCreatedAssetId, setJustCreatedAssetId] = useState<string | null>(null);
  const [closerLookTarget, setCloserLookTarget] = useState<CloserLookTarget | null>(null);
  const [closerLookOpen, setCloserLookOpen] = useState(false);
  const [importingUnmanaged, setImportingUnmanaged] = useState(false);

  const handleLogout = () => {
    authService.logout();
    navigate("/login");
  };

  const {
    data: assets = [],
    isLoading: loadingAssets,
    isFetching: fetchingAssets,
    refetch: refetchAssets,
  } = useQuery({
    queryKey: ["business-assets"],
    queryFn: () => assetService.getAssets(),
    refetchInterval: 15000,
  });

  const { data: servers = [], refetch: refetchServers } = useQuery({
    queryKey: ["servers-for-assets"],
    queryFn: () => serverService.getServers(),
    refetchInterval: 15000,
  });

  const { data: services = [], refetch: refetchServices } = useQuery({
    queryKey: ["services-for-assets"],
    queryFn: () => serviceService.getServices(),
    refetchInterval: 15000,
  });

  const { data: engineHealth } = useQuery({
    queryKey: ["cejjas-engine-health"],
    queryFn: () => assetService.getEngineHealth(),
    refetchInterval: 20000,
    retry: false,
  });

  const serverMap = useMemo(() => {
    const map = new Map<string, Server>();
    servers.forEach((s) => {
      map.set(s.id, s);
      if (s.server_id) map.set(s.server_id, s);
    });
    return map;
  }, [servers]);

  const serviceMap = useMemo(() => {
    const map = new Map<string, Service>();
    services.forEach((s) => map.set(s.id, s));
    return map;
  }, [services]);

  const enrichedAssets = useMemo(() => {
    return assets.map((asset) => {
      const linkedServer = asset.linked_server_id
        ? serverMap.get(asset.linked_server_id) || null
        : null;
      const linkedService = asset.linked_service_id
        ? serviceMap.get(asset.linked_service_id) || null
        : null;
      const health = evaluateAssetHealth(asset, linkedServer, linkedService, language);
      return { asset, linkedServer, linkedService, health };
    });
  }, [assets, serverMap, serviceMap, language]);

  const unmanagedCount = useMemo(() => {
    const linkedServerIds = new Set(assets.map((a) => a.linked_server_id).filter(Boolean));
    const linkedServiceIds = new Set(assets.map((a) => a.linked_service_id).filter(Boolean));
    const extraServers = servers.filter((s) => !linkedServerIds.has(s.id)).length;
    const extraServices = services.filter((s) => !linkedServiceIds.has(s.id)).length;
    return extraServers + extraServices;
  }, [assets, servers, services]);

  const branches = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((a) => {
      if (a.branch?.trim()) set.add(a.branch.trim());
    });
    return Array.from(set).sort();
  }, [assets]);

  const summary = useMemo(() => {
    const counts: Record<EffectiveHealth, number> = { up: 0, low: 0, down: 0, paused: 0 };
    enrichedAssets.forEach((item) => {
      counts[item.health.status]++;
    });
    return { total: enrichedAssets.length, ...counts };
  }, [enrichedAssets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedAssets.filter(({ asset, health }) => {
      if (categoryFilter !== "all" && asset.category !== categoryFilter) return false;
      if (healthFilter !== "all" && health.status !== healthFilter) return false;
      if (branchFilter !== "all" && (asset.branch || "") !== branchFilter) return false;
      if (!q) return true;
      return (
        asset.name.toLowerCase().includes(q) ||
        (asset.asset_tag || "").toLowerCase().includes(q) ||
        (asset.ip_address || "").toLowerCase().includes(q) ||
        (asset.branch || "").toLowerCase().includes(q) ||
        (asset.owner || "").toLowerCase().includes(q)
      );
    });
  }, [enrichedAssets, search, categoryFilter, healthFilter, branchFilter]);

  const handleSaveAsset = async (data: BusinessAssetInput, existingId?: string) => {
    if (existingId) {
      const updated = await assetService.updateAsset(existingId, data);
      setRecentAssetSnapshot(updated);
      setSelectedAssetId(updated.id);
      setJustCreatedAssetId(null);
      toast({
        title: isEs ? "Activo actualizado" : "Asset updated",
        description: isEs ? `${data.name} guardado.` : `${data.name} saved.`,
      });
    } else {
      const created = await assetService.createAsset(data);
      // Immediately open the right-hand 3D detail panel for the newly generated asset
      setRecentAssetSnapshot(created);
      setSelectedAssetId(created.id);
      setJustCreatedAssetId(created.id);
      toast({
        title: isEs ? "Activo registrado" : "Asset registered",
        description: isEs
          ? `${data.name} agregado al inventario.`
          : `${data.name} added to inventory.`,
      });
    }
    await invalidateInventoryQueries(queryClient);
    await refetchAssets();
    setRecentAssetSnapshot(null);
  };

  const handleDeleteAsset = async (asset: BusinessAsset) => {
    const msg = isEs
      ? `¿Eliminar el activo "${asset.name}" del inventario?`
      : `Remove asset "${asset.name}" from inventory?`;
    if (!window.confirm(msg)) return;
    try {
      await assetService.deleteAsset(asset.id);
      if (selectedAssetId === asset.id) {
        setSelectedAssetId(null);
        setRecentAssetSnapshot(null);
        setJustCreatedAssetId(null);
      }
      toast({ title: isEs ? "Activo eliminado" : "Asset deleted", description: asset.name });
      await invalidateInventoryQueries(queryClient);
      refetchAssets();
    } catch (err) {
      toast({
        title: isEs ? "Error al eliminar" : "Delete failed",
        description:
          err instanceof Error
            ? err.message
            : isEs
            ? "No se pudo eliminar el registro"
            : "Could not delete record",
        variant: "destructive",
      });
    }
  };

  const handleImportUnmanaged = async () => {
    setImportingUnmanaged(true);
    let created = 0;
    try {
      const linkedServerIds = new Set(assets.map((a) => a.linked_server_id).filter(Boolean));
      const linkedServiceIds = new Set(assets.map((a) => a.linked_service_id).filter(Boolean));
      let idx = assets.length + 1;
      let firstImported: BusinessAsset | null = null;

      for (const srv of servers) {
        if (linkedServerIds.has(srv.id)) continue;
        const createdAsset = await assetService.createAsset({
          asset_tag: `VPR-SRV-${String(idx++).padStart(3, "0")}`,
          name: srv.name || srv.hostname || (isEs ? "Servidor Administrado" : "Managed Server"),
          category: "server",
          branch: isEs ? "Matriz" : "HQ",
          owner: isEs ? "Equipo de Infraestructura" : "Infrastructure Team",
          ip_address: srv.ip_address || srv.hostname || "",
          os_firmware: srv.os_type || "",
          criticality: "high",
          linked_server_id: srv.id,
          cpu_warn_threshold: 80,
          ram_warn_threshold: 80,
          disk_warn_threshold: 85,
          latency_warn_ms: 500,
          notes: isEs ? "Autoimportado desde monitoreo de servidores" : "Auto-imported from server monitoring",
        });
        if (!firstImported) firstImported = createdAsset;
        created++;
      }

      for (const svc of services) {
        if (linkedServiceIds.has(svc.id)) continue;
        const createdAsset = await assetService.createAsset({
          asset_tag: `VPR-SVC-${String(idx++).padStart(3, "0")}`,
          name: svc.name,
          category: svc.type === "ping" || svc.type === "tcp" ? "network" : "server",
          branch: svc.region_name || "Core",
          owner: isEs ? "Redes y Operaciones" : "Network & Ops",
          ip_address: svc.host || svc.domain || svc.url || "",
          criticality: "high",
          linked_service_id: svc.id,
          cpu_warn_threshold: 80,
          ram_warn_threshold: 80,
          disk_warn_threshold: 85,
          latency_warn_ms: 500,
          notes: isEs
            ? `Monitor ${svc.type.toUpperCase()} importado automáticamente`
            : `Auto-imported ${svc.type.toUpperCase()} service monitor`,
        });
        if (!firstImported) firstImported = createdAsset;
        created++;
      }

      if (firstImported) {
        setRecentAssetSnapshot(firstImported);
        setSelectedAssetId(firstImported.id);
        setJustCreatedAssetId(firstImported.id);
      }

      toast({
        title: isEs ? "Inventario sincronizado" : "Inventory synced",
        description: isEs
          ? `Se registraron ${created} nodo(s) como Activos ViperIDS.`
          : `Registered ${created} infrastructure target(s) as ViperIDS Assets.`,
      });
      await invalidateInventoryQueries(queryClient);
      await refetchAssets();
      setRecentAssetSnapshot(null);
    } catch (err) {
      toast({
        title: isEs ? "Error de sincronización" : "Sync error",
        description:
          err instanceof Error
            ? err.message
            : isEs
            ? "Error al sincronizar objetivos"
            : "Failed syncing targets",
        variant: "destructive",
      });
    } finally {
      setImportingUnmanaged(false);
    }
  };

  const openCloserLook = (item: (typeof enrichedAssets)[number]) => {
    setCloserLookTarget({
      asset: item.asset,
      server: item.linkedServer,
      service: item.linkedService,
    });
    setCloserLookOpen(true);
  };

  const selectedDetailItem = useMemo(() => {
    if (!selectedAssetId) return null;
    const found = enrichedAssets.find((item) => item.asset.id === selectedAssetId);
    if (found) return found;
    if (fetchingAssets && recentAssetSnapshot && recentAssetSnapshot.id === selectedAssetId) {
      const linkedServer = recentAssetSnapshot.linked_server_id
        ? serverMap.get(recentAssetSnapshot.linked_server_id) || null
        : null;
      const linkedService = recentAssetSnapshot.linked_service_id
        ? serviceMap.get(recentAssetSnapshot.linked_service_id) || null
        : null;
      return {
        asset: recentAssetSnapshot,
        linkedServer,
        linkedService,
        health: evaluateAssetHealth(recentAssetSnapshot, linkedServer, linkedService, language),
      };
    }
    return null;
  }, [selectedAssetId, enrichedAssets, fetchingAssets, recentAssetSnapshot, serverMap, serviceMap, language]);

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar collapsed={sidebarCollapsed} />
      <div className="flex flex-col flex-1 min-w-0">
        <Header currentUser={currentUser} onLogout={handleLogout} />

        <main className="flex-1 overflow-auto cyber-grid-bg p-5 lg:p-7 space-y-6">
          {/* Header Row */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-display font-medium tracking-tight">
                  {isEs ? "Centro de Comando de Activos y Dispositivos" : "Assets & Devices Command"}
                </h1>
                <Badge
                  variant="outline"
                  className={
                    engineHealth?.engine_online
                      ? "bg-emerald-700/10 text-emerald-800 dark:text-emerald-300 border-emerald-700/30 font-mono"
                      : "bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/35 font-mono"
                  }
                >
                  <Radio className="h-3 w-3 mr-1" />
                  {engineHealth?.engine_online
                    ? isEs
                      ? "Motor de Sondas Activo"
                      : "Probe Engine Live"
                    : isEs
                    ? "Motor en Espera"
                    : "Probe Engine Standby"}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground mt-1">
                {isEs
                  ? "Inventario unificado de servidores, switches, POS, PCs, impresoras e IoT con inspección profunda en vivo."
                  : "Unified inventory across servers, switches, POS, workstations, printers & IoT with live Closer Look inspection."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {unmanagedCount > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleImportUnmanaged}
                  disabled={importingUnmanaged}
                >
                  <Sparkles className="h-4 w-4 mr-1.5 text-[hsl(var(--clay))]" />
                  {importingUnmanaged
                    ? isEs
                      ? "Sincronizando..."
                      : "Syncing..."
                    : isEs
                    ? `Sincronizar ${unmanagedCount} Nodos`
                    : `Sync ${unmanagedCount} Monitored Nodes`}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  refetchAssets();
                  refetchServers();
                  refetchServices();
                }}
              >
                <RefreshCw className="h-4 w-4 mr-1.5" />
                {isEs ? "Actualizar" : "Refresh"}
              </Button>
              <Button
                size="sm"
                className="editorial-cta bg-primary text-primary-foreground hover:bg-primary/90 font-medium"
                onClick={() => {
                  setEditingAsset(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4 mr-1.5 text-[hsl(var(--clay))]" />
                {isEs ? "Agregar Activo" : "Add Asset / Device"}
              </Button>
            </div>
          </div>

          {/* Cyber KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="kpi-cyber-neutral rounded-xl relative overflow-hidden">
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-400/90">
                    {isEs ? "Total de Activos" : "Total Assets"}
                  </p>
                  <p className="text-2xl font-display font-bold mt-1">{summary.total}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30">
                  <ServerIcon className="h-5 w-5 text-cyan-400" />
                </div>
              </CardContent>
            </Card>
            <Card className="kpi-cyber-up rounded-xl relative overflow-hidden">
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
                    {isEs ? "Óptimos / UP" : "Healthy / UP"}
                  </p>
                  <p className="text-2xl font-display font-bold mt-1 text-emerald-400">
                    {summary.up}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                </div>
              </CardContent>
            </Card>
            <Card className="kpi-cyber-warn rounded-xl relative overflow-hidden">
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
                    {isEs ? "Lento / Degradado" : "Low / Degraded"}
                  </p>
                  <p className="text-2xl font-display font-bold mt-1 text-amber-400">
                    {summary.low}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30">
                  <AlertTriangle className="h-5 w-5 text-amber-400" />
                </div>
              </CardContent>
            </Card>
            <Card className="kpi-cyber-down rounded-xl relative overflow-hidden">
              <div className="kpi-cyber-grid-overlay" />
              <CardContent className="p-4 flex items-center justify-between relative z-10">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-wider text-rose-400">
                    {isEs ? "Caído / Offline" : "Down / Offline"}
                  </p>
                  <p className="text-2xl font-display font-bold mt-1 text-rose-400">
                    {summary.down}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30">
                  <ArrowDownCircle className="h-5 w-5 text-rose-400" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Filter Toolbar */}
          <div className="cyber-panel flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between rounded-xl p-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-cyan-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isEs
                    ? "Buscar por código, nombre, IP, sucursal o responsable..."
                    : "Search by tag, name, IP, branch, owner..."
                }
                className="pl-9 h-9 bg-background/70"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-[165px] h-9">
                  <SelectValue placeholder={isEs ? "Categoría" : "Category"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {isEs ? "Todas las categorías" : "All Categories"}
                  </SelectItem>
                  {(Object.keys(ASSET_CATEGORY_META) as AssetCategory[]).map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {getCategoryLabel(cat, language)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={healthFilter} onValueChange={setHealthFilter}>
                <SelectTrigger className="w-[155px] h-9">
                  <SelectValue placeholder={isEs ? "Salud" : "Health"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {isEs ? "Todos los estados" : "All States"}
                  </SelectItem>
                  <SelectItem value="up">{isEs ? "Operativo (UP)" : "UP"}</SelectItem>
                  <SelectItem value="low">{isEs ? "Lento / Degradado" : "LOW / Degraded"}</SelectItem>
                  <SelectItem value="down">{isEs ? "Caído (DOWN)" : "DOWN"}</SelectItem>
                  <SelectItem value="paused">{isEs ? "Pausado" : "Paused"}</SelectItem>
                </SelectContent>
              </Select>

              {branches.length > 0 && (
                <Select value={branchFilter} onValueChange={setBranchFilter}>
                  <SelectTrigger className="w-[150px] h-9">
                    <SelectValue placeholder={isEs ? "Sucursal" : "Branch"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {isEs ? "Todas las sedes" : "All Branches"}
                    </SelectItem>
                    {branches.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <div className="flex border border-border rounded-md overflow-hidden">
                <Button
                  size="sm"
                  variant={viewMode === "grid" ? "secondary" : "ghost"}
                  className="rounded-none h-9 px-2.5"
                  onClick={() => setViewMode("grid")}
                >
                  <LayoutGrid className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant={viewMode === "table" ? "secondary" : "ghost"}
                  className="rounded-none h-9 px-2.5"
                  onClick={() => setViewMode("table")}
                >
                  <List className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {/* Asset Content + Right-hand 3D Detail Side Panel */}
          <div className="flex flex-col lg:flex-row items-start gap-5">
            <div className="flex-1 min-w-0 w-full">
              {loadingAssets ? (
                <div className="rounded-xl border border-border bg-card/80 p-12 text-center text-muted-foreground">
                  {isEs ? "Cargando flota de activos ViperIDS..." : "Loading ViperIDS asset fleet..."}
                </div>
              ) : filtered.length === 0 ? (
                <div className="cyber-panel rounded-xl border-dashed p-12 text-center space-y-3">
                  <ServerIcon className="h-10 w-10 mx-auto text-muted-foreground opacity-75" />
                  <h3 className="text-lg font-display font-semibold">
                    {isEs
                      ? "No hay activos que coincidan con el filtro"
                      : "No business assets match your view"}
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    {isEs
                      ? "Registra servidores, switches, cajas POS, impresoras o estaciones para controlar su salud, garantías y diagnóstico en vivo."
                      : "Register servers, switches, POS terminals, printers, or workstations to track health, owners, warranties, and live diagnostics."}
                  </p>
                  <div className="flex justify-center gap-2 pt-2">
                    {unmanagedCount > 0 && (
                      <Button variant="outline" onClick={handleImportUnmanaged} disabled={importingUnmanaged}>
                        <Sparkles className="h-4 w-4 mr-1.5 text-[hsl(var(--clay))]" />
                        {isEs
                          ? `Importar ${unmanagedCount} Nodos Existentes`
                          : `Import ${unmanagedCount} Existing Nodes`}
                      </Button>
                    )}
                    <Button
                      className="editorial-cta bg-primary text-primary-foreground hover:bg-primary/90 font-medium"
                      onClick={() => {
                        setEditingAsset(null);
                        setFormOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4 mr-1.5 text-[hsl(var(--clay))]" />
                      {isEs ? "Agregar Primer Activo" : "Add First Asset"}
                    </Button>
                  </div>
                </div>
              ) : viewMode === "grid" ? (
                <div
                  className={`grid grid-cols-1 gap-4 ${
                    selectedDetailItem ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"
                  }`}
                >
                  {filtered.map((item) => {
                    const { asset, linkedServer, linkedService, health } = item;
                    const hStyle = getHealthBadge(health.status, language);
                    const catMeta =
                      ASSET_CATEGORY_META[asset.category as AssetCategory] || ASSET_CATEGORY_META.server;
                    const hwMeta = resolveHardwareModel({
                      hardware_model: asset.hardware_model,
                      category: asset.category,
                      name: asset.name,
                      os_firmware: asset.os_firmware || linkedServer?.os_type,
                      notes: asset.notes,
                    });
                    const isSelected = selectedAssetId === asset.id;
                    return (
                      <Card
                        key={asset.id}
                        onClick={() => {
                          setSelectedAssetId(asset.id);
                          setJustCreatedAssetId(null);
                        }}
                        className={`cursor-pointer transition-all bg-card/90 flex flex-col justify-between ${
                          isSelected
                            ? "border-primary ring-1 ring-primary/40"
                            : "border-border/80 hover:border-foreground/35"
                        }`}
                      >
                        <CardContent className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                {asset.asset_tag && (
                                  <Badge variant="outline" className="font-mono text-[11px]">
                                    {asset.asset_tag}
                                  </Badge>
                                )}
                                <Badge variant="outline" className={`text-[11px] ${catMeta.badgeClass}`}>
                                  {getCategoryLabel(asset.category as AssetCategory, language)}
                                </Badge>
                              </div>
                              <h3 className="font-display font-semibold text-base truncate">{asset.name}</h3>
                              <p className="text-[11px] font-mono text-muted-foreground truncate">
                                {hwMeta.vendor} {hwMeta.series} ·{" "}
                                {asset.ip_address ||
                                  linkedServer?.ip_address ||
                                  linkedService?.host ||
                                  (isEs ? "Sin IP asignada" : "No IP set")}
                              </p>
                            </div>
                            <Badge variant="outline" className={`shrink-0 ${hStyle.pill}`}>
                              <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${hStyle.dot}`} />
                              {hStyle.text}
                            </Badge>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground border-t border-border/70 pt-2.5">
                            <div>
                              <span className="block opacity-70">{isEs ? "Sucursal" : "Branch"}</span>
                              <span className="text-foreground font-medium">{asset.branch || "—"}</span>
                            </div>
                            <div>
                              <span className="block opacity-70">{isEs ? "Responsable" : "Owner"}</span>
                              <span className="text-foreground font-medium">{asset.owner || "—"}</span>
                            </div>
                          </div>

                          {(linkedServer || linkedService) && (
                            <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 border border-border/60 p-2 text-xs font-mono">
                              <div>
                                <span className="text-[10px] text-muted-foreground block">CPU</span>
                                <span className="text-foreground font-medium">
                                  {linkedServer ? `${health.cpuPct}%` : "—"}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-muted-foreground block">RAM</span>
                                <span className="text-foreground font-medium">
                                  {linkedServer ? `${health.ramPct}%` : "—"}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-muted-foreground block">
                                  {isEs ? "LATENCIA" : "LATENCY"}
                                </span>
                                <span className="text-foreground font-medium">
                                  {linkedService ? `${health.responseMs}ms` : "—"}
                                </span>
                              </div>
                            </div>
                          )}

                          <p className="text-xs text-muted-foreground line-clamp-1">{health.reasons[0]}</p>

                          <div
                            className="flex items-center justify-between gap-2 pt-2 border-t border-border/70"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              size="sm"
                              className="h-8 text-xs bg-primary/10 hover:bg-primary/20 text-foreground border border-border font-medium"
                              variant="outline"
                              onClick={() => openCloserLook(item)}
                            >
                              <Eye className="h-3.5 w-3.5 mr-1.5" />
                              {isEs ? "Inspección Profunda" : "Closer Look"}
                            </Button>
                            <div className="flex items-center gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                onClick={() => {
                                  setEditingAsset(asset);
                                  setFormOpen(true);
                                }}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-destructive hover:text-destructive"
                                onClick={() => handleDeleteAsset(asset)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-border/80 bg-card overflow-x-auto shadow-sm">
                  <table className="w-full text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="text-left p-3">{isEs ? "Código / Activo" : "Tag / Asset"}</th>
                        <th className="text-left p-3">{isEs ? "Categoría" : "Category"}</th>
                        <th className="text-left p-3">{isEs ? "Sucursal y Responsable" : "Branch & Owner"}</th>
                        <th className="text-left p-3">{isEs ? "IP / Destino" : "IP / Target"}</th>
                        <th className="text-left p-3">{isEs ? "Salud" : "Health"}</th>
                        <th className="text-left p-3">{isEs ? "Telemetría" : "Telemetry"}</th>
                        <th className="text-right p-3">{isEs ? "Acciones" : "Actions"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {filtered.map((item) => {
                        const { asset, linkedServer, linkedService, health } = item;
                        const hStyle = getHealthBadge(health.status, language);
                        const catMeta =
                          ASSET_CATEGORY_META[asset.category as AssetCategory] ||
                          ASSET_CATEGORY_META.server;
                        const isSelected = selectedAssetId === asset.id;
                        return (
                          <tr
                            key={asset.id}
                            onClick={() => {
                              setSelectedAssetId(asset.id);
                              setJustCreatedAssetId(null);
                            }}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? "bg-secondary/70" : "hover:bg-secondary/40"
                            }`}
                          >
                            <td className="p-3">
                              <div className="font-medium">{asset.name}</div>
                              <div className="text-xs font-mono text-muted-foreground">{asset.asset_tag}</div>
                            </td>
                            <td className="p-3">
                              <Badge variant="outline" className={catMeta.badgeClass}>
                                {getCategoryLabel(asset.category as AssetCategory, language)}
                              </Badge>
                            </td>
                            <td className="p-3 text-xs">
                              <div>{asset.branch || "—"}</div>
                              <div className="text-muted-foreground">{asset.owner || "—"}</div>
                            </td>
                            <td className="p-3 font-mono text-xs">
                              {asset.ip_address || linkedServer?.ip_address || linkedService?.host || "—"}
                            </td>
                            <td className="p-3">
                              <Badge variant="outline" className={hStyle.pill}>
                                {hStyle.text}
                              </Badge>
                            </td>
                            <td className="p-3 font-mono text-xs text-muted-foreground">
                              {linkedServer ? (
                                <span className="inline-flex items-center gap-1 mr-2">
                                  <Cpu className="h-3 w-3" /> {health.cpuPct}% / {health.ramPct}%
                                </span>
                              ) : null}
                              {linkedService ? (
                                <span className="inline-flex items-center gap-1">
                                  <Activity className="h-3 w-3" /> {health.responseMs}ms
                                </span>
                              ) : !linkedServer ? (
                                "—"
                              ) : null}
                            </td>
                            <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs"
                                  onClick={() => openCloserLook(item)}
                                >
                                  <Eye className="h-3 w-3 mr-1" />{" "}
                                  {isEs ? "Inspección" : "Closer Look"}
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7"
                                  onClick={() => {
                                    setEditingAsset(asset);
                                    setFormOpen(true);
                                  }}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-destructive hover:text-destructive"
                                  onClick={() => handleDeleteAsset(asset)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {selectedDetailItem && (
              <AssetDetailSidePanel
                asset={selectedDetailItem.asset}
                linkedServer={selectedDetailItem.linkedServer}
                linkedService={selectedDetailItem.linkedService}
                health={selectedDetailItem.health}
                allAssets={assets}
                justCreated={justCreatedAssetId === selectedDetailItem.asset.id}
                onClose={() => {
                  setSelectedAssetId(null);
                  setJustCreatedAssetId(null);
                }}
                onSelectAsset={(id) => {
                  setSelectedAssetId(id);
                  setJustCreatedAssetId(null);
                }}
                onInspect={() => openCloserLook(selectedDetailItem)}
                onEdit={() => {
                  setEditingAsset(selectedDetailItem.asset);
                  setFormOpen(true);
                }}
                onDelete={() => handleDeleteAsset(selectedDetailItem.asset)}
              />
            )}
          </div>
        </main>
      </div>

      <AssetFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        asset={editingAsset}
        servers={servers}
        services={services}
        allAssets={assets}
        onSave={handleSaveAsset}
      />

      <CloserLookDrawer
        open={closerLookOpen}
        onOpenChange={setCloserLookOpen}
        target={closerLookTarget}
        allAssets={assets}
        onIncidentCreated={() => queryClient.invalidateQueries({ queryKey: ["incidents"] })}
      />
    </div>
  );
};

export default AssetsCommandCenter;
