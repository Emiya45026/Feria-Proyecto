import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  Box,
  Building2,
  Compass,
  Crosshair,
  Eye,
  GitBranch,
  Globe,
  HardDrive,
  Layers,
  Monitor,
  Network,
  Orbit,
  Printer,
  RefreshCw,
  RotateCcw,
  Router,
  Search,
  Server as ServerIcon,
  Shield,
  Sparkles,
  Tag,
  Zap,
} from "lucide-react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Header } from "@/components/dashboard/Header";
import { useSidebar } from "@/contexts/SidebarContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useAIChat } from "@/contexts/AIChatContext";
import { pb } from "@/lib/pocketbase";
import { authService } from "@/services/authService";
import { assetService, getHealthBadge } from "@/services/assetService";
import { serverService } from "@/services/serverService";
import { serviceService } from "@/services/serviceService";
import { DockerContainer } from "@/types/docker.types";
import { SSLCertificate } from "@/services/ssl/types";
import { AITopologyReviewResponse, aiService } from "@/services/aiService";
import {
  TopologyNode,
  buildDemoTopologyGraph,
  buildTopologyGraph,
} from "@/services/topologyBuilder";
import { Topology2DFallback } from "@/components/topology/Topology2DFallback";
import { TopologyAIReviewPanel } from "@/components/topology/TopologyAIReviewPanel";
import { CloserLookDrawer, CloserLookTarget } from "@/components/assets/CloserLookDrawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Strict lazy code-splitting: keeps Three.js out of the initial application bundle
const Topology3DCanvas = React.lazy(
  () => import("@/components/topology/Topology3DCanvas")
);

interface CanvasErrorBoundaryProps {
  onError: (reason: string) => void;
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface CanvasErrorBoundaryState {
  hasError: boolean;
}

class CanvasErrorBoundary extends React.Component<
  CanvasErrorBoundaryProps,
  CanvasErrorBoundaryState
> {
  constructor(props: CanvasErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): CanvasErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    this.props.onError(error.message || "3D rendering error");
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

type RenderMode = "3d" | "2d";
type HealthFilter = "all" | "up" | "low" | "down" | "impacted";

const Topology3D: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { sidebarCollapsed } = useSidebar();
  const { language } = useLanguage();
  const { theme } = useTheme();
  const { openChat, sendMessage } = useAIChat();
  const isEs = language !== "en";
  const currentUser = authService.getCurrentUser();

  const [renderMode, setRenderMode] = useState<RenderMode>("3d");
  const [webglError, setWebglError] = useState<string | null>(null);
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [healthFilter, setHealthFilter] = useState<HealthFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [forceDemoMode, setForceDemoMode] = useState<boolean | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    nodeId: string | null;
    nonce: number;
  } | null>(null);
  const [resetCameraNonce, setResetCameraNonce] = useState<number>(0);

  const [closerLookTarget, setCloserLookTarget] = useState<CloserLookTarget | null>(null);
  const [closerLookOpen, setCloserLookOpen] = useState<boolean>(false);

  const [aiReviewOpen, setAiReviewOpen] = useState<boolean>(false);
  const [aiReviewLoading, setAiReviewLoading] = useState<boolean>(false);
  const [aiReviewError, setAiReviewError] = useState<string | null>(null);
  const [aiReviewData, setAiReviewData] = useState<AITopologyReviewResponse | null>(null);

  const handleLogout = () => {
    authService.logout();
    navigate("/login");
  };

  const {
    data: assets = [],
    isLoading: loadingAssets,
    isFetching: fetchingAssets,
    error: assetsError,
    refetch: refetchAssets,
  } = useQuery({
    queryKey: ["topology-assets"],
    queryFn: () => assetService.getAssetsStrict(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 20000,
  });

  const {
    data: servers = [],
    isLoading: loadingServers,
    isFetching: fetchingServers,
    error: serversError,
    refetch: refetchServers,
  } = useQuery({
    queryKey: ["topology-servers"],
    queryFn: () => serverService.getServers(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 20000,
  });

  const {
    data: services = [],
    isLoading: loadingServices,
    isFetching: fetchingServices,
    error: servicesError,
    refetch: refetchServices,
  } = useQuery({
    queryKey: ["topology-services"],
    queryFn: () => serviceService.getServices(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 20000,
  });

  const {
    data: sslCertificates = [],
    isLoading: loadingSsl,
    isFetching: fetchingSsl,
    error: sslError,
    refetch: refetchSsl,
  } = useQuery({
    queryKey: ["topology-ssl"],
    queryFn: () =>
      pb.collection("ssl_certificates").getFullList<SSLCertificate>({
        sort: "-created",
        requestKey: null,
      }),
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 20000,
  });

  const {
    data: dockers = [],
    isLoading: loadingDockers,
    isFetching: fetchingDockers,
    error: dockersError,
    refetch: refetchDockers,
  } = useQuery({
    queryKey: ["topology-dockers"],
    queryFn: () =>
      pb.collection("dockers").getFullList<DockerContainer>({
        sort: "-created",
        requestKey: null,
      }),
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: 20000,
  });

  const isInitialLoading =
    loadingAssets || loadingServers || loadingServices || loadingSsl || loadingDockers;
  const isRefreshing =
    fetchingAssets || fetchingServers || fetchingServices || fetchingSsl || fetchingDockers;
  const inventoryError = assetsError || serversError || servicesError || sslError || dockersError;
  const hasRealInventory =
    assets.length > 0 ||
    servers.length > 0 ||
    services.length > 0 ||
    sslCertificates.length > 0 ||
    dockers.length > 0;
  const usingDemo = forceDemoMode !== null ? forceDemoMode : !hasRealInventory;

  const graph = useMemo(() => {
    if (usingDemo) {
      return buildDemoTopologyGraph(language, branchFilter, healthFilter, searchQuery);
    }
    return buildTopologyGraph({
      assets,
      servers,
      services,
      dockers,
      sslCertificates,
      language,
      branchFilter,
      healthFilter,
      searchQuery,
    });
  }, [
    usingDemo,
    assets,
    servers,
    services,
    dockers,
    sslCertificates,
    language,
    branchFilter,
    healthFilter,
    searchQuery,
  ]);

  const nodeById = useMemo(() => {
    const map = new Map<string, TopologyNode>();
    graph.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [graph.nodes]);

  const selectedNode = useMemo(
    () => (selectedNodeId ? nodeById.get(selectedNodeId) || null : null),
    [selectedNodeId, nodeById]
  );

  // Support deep linking via /topology?focus=<nodeId or raw record id>
  const focusQueryParam = searchParams.get("focus");
  useEffect(() => {
    if (!focusQueryParam || graph.nodes.length === 0) return;
    const exact = nodeById.get(focusQueryParam);
    const matched =
      exact ||
      graph.nodes.find(
        (n) =>
          n.asset?.id === focusQueryParam ||
          n.server?.id === focusQueryParam ||
          n.service?.id === focusQueryParam
      );
    if (matched) {
      setSelectedNodeId(matched.id);
      setFocusRequest((prev) => ({ nodeId: matched.id, nonce: (prev?.nonce || 0) + 1 }));
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("focus");
      setSearchParams(nextParams, { replace: true });
    }
  }, [focusQueryParam, graph.nodes, nodeById, searchParams, setSearchParams]);

  const handleRefreshAll = () => {
    refetchAssets();
    refetchServers();
    refetchServices();
    refetchSsl();
    refetchDockers();
  };

  const handleSelectAndFocus = useCallback((node: TopologyNode | null, focusCamera = false) => {
    setSelectedNodeId(node ? node.id : null);
    if (node && focusCamera) {
      setFocusRequest((prev) => ({ nodeId: node.id, nonce: (prev?.nonce || 0) + 1 }));
    }
  }, []);

  const handleInspectNode = useCallback((node: TopologyNode) => {
    if (node.isVirtualContainer || node.isDemo) return;
    if (!node.asset && !node.server && !node.service) return;
    setCloserLookTarget({
      asset: node.asset || null,
      server: node.server || null,
      service: node.service || null,
    });
    setCloserLookOpen(true);
  }, []);

  const handleWebGLUnavailable = useCallback((reason: string) => {
    setWebglError(reason);
    setRenderMode("2d");
  }, []);

  const handleToggleDataSource = (demo: boolean) => {
    setForceDemoMode(demo);
    setBranchFilter("all");
    setHealthFilter("all");
    setSearchQuery("");
    setSelectedNodeId(null);
    setAiReviewData(null);
    setAiReviewOpen(false);
    setResetCameraNonce((n) => n + 1);
  };

  const handleRunAIReview = useCallback(async () => {
    setAiReviewOpen(true);
    setAiReviewLoading(true);
    setAiReviewError(null);
    try {
      const payloadNodes = graph.nodes
        .filter((n) => !n.isVirtualContainer)
        .map((n) => ({
          id: n.id,
          parent_id: n.parentId || undefined,
          label: n.label,
          kind: n.kind,
          hardware_label: n.hardwareLabel,
          branch: n.branch,
          depth: n.depth,
          status: n.status,
          criticality: n.criticality,
          ip_or_host: n.ipOrHost,
          cpu_pct: n.cpuPct,
          ram_pct: n.ramPct,
          disk_pct: n.diskPct,
          response_ms: n.responseMs,
          cascade_impacted: n.cascadeImpacted,
          descendants_count: n.descendantIds.length,
          direct_children_count: n.directChildrenCount,
          reasons: n.reasons.slice(0, 3),
        }));

      const res = await aiService.reviewTopology({
        language: isEs ? "es" : "en",
        is_demo: graph.isDemo,
        branch_filter: branchFilter !== "all" ? branchFilter : undefined,
        max_depth: graph.maxDepth,
        branches: graph.branches,
        stats: {
          total_infra: graph.stats.totalInfra,
          up_count: graph.stats.upCount,
          low_count: graph.stats.lowCount,
          down_count: graph.stats.downCount,
          paused_count: graph.stats.pausedCount,
          impacted_count: graph.stats.impactedCount,
        },
        nodes: payloadNodes,
      });
      setAiReviewData(res);
    } catch (err) {
      setAiReviewError(
        err instanceof Error
          ? err.message
          : isEs
            ? "No se pudo completar la revisión IA de topología."
            : "Could not complete AI topology review."
      );
    } finally {
      setAiReviewLoading(false);
    }
  }, [graph, branchFilter, isEs]);

  const handleFocusFromAIReview = useCallback(
    (nodeId: string) => {
      const target = nodeById.get(nodeId);
      if (target) {
        handleSelectAndFocus(target, true);
      }
    },
    [nodeById, handleSelectAndFocus]
  );

  const handleOpenTopologyInChat = useCallback(() => {
    const prompt = isEs
      ? `Revisa en detalle la composición, estructura de dependencias, puntos únicos de fallo (SPOF) y el estado actual de mi topología (${graph.stats.totalInfra} nodos en ${graph.branches.length} sedes; ${graph.stats.downCount} caídos y ${graph.stats.impactedCount} en cascada) y dime qué acciones priorizar.`
      : `Review the composition, dependency structure, single points of failure (SPOFs), and live health of my topology (${graph.stats.totalInfra} nodes across ${graph.branches.length} branches; ${graph.stats.downCount} down and ${graph.stats.impactedCount} cascaded) and tell me what actions to prioritize.`;
    openChat();
    void sendMessage(prompt, {
      forceNewConversation: true,
      customTitle: isEs ? "Revisión de Topología 3D" : "3D Topology Review",
    });
  }, [isEs, graph.stats, graph.branches.length, openChat, sendMessage]);

  const alertNodes = useMemo(
    () =>
      graph.nodes.filter(
        (n) => !n.isVirtualContainer && (n.status === "down" || n.status === "low" || n.cascadeImpacted)
      ),
    [graph.nodes]
  );

  const selectedParent = selectedNode?.parentId ? nodeById.get(selectedNode.parentId) || null : null;
  const selectedDescendants = useMemo(() => {
    if (!selectedNode) return [];
    return selectedNode.descendantIds
      .map((id) => nodeById.get(id))
      .filter((n): n is TopologyNode => Boolean(n));
  }, [selectedNode, nodeById]);

  const fallback2DView = (
    <Topology2DFallback
      graph={graph}
      theme={theme}
      language={language}
      selectedNodeId={selectedNodeId}
      onSelectNode={(node) => handleSelectAndFocus(node, false)}
      onInspectNode={handleInspectNode}
    />
  );

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <Sidebar collapsed={sidebarCollapsed} />

      <div className="flex flex-col flex-1 min-w-0">
        <Header currentUser={currentUser} onLogout={handleLogout} />

        <main className="flex-1 overflow-auto cyber-grid-bg p-5 lg:p-7 space-y-5">
          {/* Editorial Header */}
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl lg:text-3xl font-semibold tracking-tight text-foreground">
                  {isEs ? "Topología 3D de Infraestructura" : "3D Infrastructure Topology"}
                </h1>
                <Badge
                  variant="outline"
                  className="font-mono text-[11px] bg-secondary text-foreground border-border"
                >
                  <Box className="h-3 w-3 mr-1" />
                  Three.js · {renderMode === "3d" ? "WebGL" : "2D SVG"}
                </Badge>
                {usingDemo && (
                  <Badge
                    variant="outline"
                    className="font-mono text-[11px] bg-amber-700/10 text-amber-800 dark:text-amber-300 border-amber-700/35"
                  >
                    <Sparkles className="h-3 w-3 mr-1" />
                    {isEs ? "Vista Demo (Simulación)" : "Demo Preview"}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground max-w-2xl">
                {isEs
                  ? "Árbol jerárquico interactivo de sedes, equipos, servidores y servicios con radio de impacto en cascada e inspección directa."
                  : "Interactive hierarchical tree of branches, assets, servers, and services with cascade blast-radius analysis and direct inspection."}
              </p>
            </div>

            {/* Source, AI Review & Refresh Controls */}
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="sm"
                onClick={handleRunAIReview}
                disabled={aiReviewLoading || graph.stats.totalInfra === 0}
                className="h-8 gap-1.5 text-xs editorial-cta bg-primary text-primary-foreground hover:bg-primary/90 font-medium"
              >
                <Bot className="h-3.5 w-3.5 text-[hsl(var(--clay))]" />
                {aiReviewLoading
                  ? isEs
                    ? "Analizando IA..."
                    : "Reviewing..."
                  : isEs
                    ? "Revisar con IA"
                    : "AI Review"}
              </Button>

              <div className="inline-flex rounded-sm border border-border bg-card p-0.5">
                <button
                  type="button"
                  onClick={() => handleToggleDataSource(false)}
                  className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
                    !usingDemo
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {isEs ? "Datos en Vivo" : "Live Data"}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleDataSource(true)}
                  className={`px-2.5 py-1 text-xs rounded-sm transition-colors ${
                    usingDemo
                      ? "bg-primary text-primary-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {isEs ? "Vista Demo" : "Demo Tree"}
                </button>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={handleRefreshAll}
                disabled={isRefreshing}
                className="h-8 gap-1.5 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                {isEs ? "Actualizar" : "Refresh"}
              </Button>
            </div>
          </div>

          {/* Demo / Error / WebGL Fallback Notices */}
          {inventoryError && (
            <div className="cyber-panel px-4 py-2.5 flex items-center justify-between gap-2 text-xs border-red-700/40 text-red-800 dark:text-red-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {isEs
                    ? `No se pudo consultar parte del inventario real: ${inventoryError instanceof Error ? inventoryError.message : "Error de conexión"}.`
                    : `Could not load some live inventory data: ${inventoryError instanceof Error ? inventoryError.message : "Connection error"}.`}
                </span>
              </div>
              <Button size="sm" variant="outline" className="h-7 text-xs shrink-0" onClick={handleRefreshAll}>
                {isEs ? "Reintentar" : "Retry"}
              </Button>
            </div>
          )}

          {!isInitialLoading && usingDemo && !hasRealInventory && (
            <div className="cyber-panel px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Sparkles className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  {isEs
                    ? "Tu inventario está vacío, por lo que se muestra un árbol de demostración interactivo. Registra activos o servicios para ver tu red real en 3D."
                    : "Your inventory is currently empty, so an interactive demo tree is shown. Register assets or services to map your live infrastructure in 3D."}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs shrink-0"
                onClick={() => navigate("/assets")}
              >
                {isEs ? "Ir a Activos y Equipos" : "Go to Assets & Devices"}
              </Button>
            </div>
          )}

          {webglError && (
            <div className="cyber-panel px-4 py-2.5 flex items-center gap-2 text-xs border-amber-700/40 text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {isEs
                  ? `WebGL no disponible en este entorno (${webglError}). Se activó automáticamente el árbol interactivo 2D SVG.`
                  : `WebGL unavailable in this environment (${webglError}). Automatically switched to the lightweight 2D SVG tree.`}
              </span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="kpi-cyber-neutral px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider opacity-75 font-mono">
                {isEs ? "Nodos en Árbol" : "Tree Nodes"}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-semibold tabular-nums">
                  {graph.stats.totalInfra}
                </span>
                <span className="text-[11px] font-mono opacity-75">
                  {graph.branches.length} {isEs ? "sede(s)" : "branch(es)"}
                </span>
              </div>
            </div>

            <div className="kpi-cyber-up px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider opacity-75 font-mono">
                {isEs ? "Operativos" : "Healthy / Up"}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-semibold tabular-nums">
                  {graph.stats.upCount}
                </span>
                <span className="text-[11px] font-mono opacity-75">
                  {graph.stats.totalInfra > 0
                    ? `${Math.round((graph.stats.upCount / graph.stats.totalInfra) * 100)}%`
                    : "0%"}
                </span>
              </div>
            </div>

            <div className="kpi-cyber-warn px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider opacity-75 font-mono">
                {isEs ? "Lentos / Alerta" : "Low / Degraded"}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-semibold tabular-nums">
                  {graph.stats.lowCount}
                </span>
                <span className="text-[11px] font-mono opacity-75">
                  {graph.stats.pausedCount} {isEs ? "pausados" : "paused"}
                </span>
              </div>
            </div>

            <div className="kpi-cyber-down px-4 py-3">
              <div className="text-[11px] uppercase tracking-wider opacity-75 font-mono">
                {isEs ? "Caídos · Radio de Impacto" : "Down · Blast Radius"}
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-2xl font-semibold tabular-nums">
                  {graph.stats.downCount}
                </span>
                <span className="text-[11px] font-mono opacity-85">
                  +{graph.stats.impactedCount} {isEs ? "en cascada" : "cascaded"}
                </span>
              </div>
            </div>
          </div>

          {/* Filter & Viewport Controls Toolbar */}
          <div className="cyber-panel p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isEs ? "Buscar equipo, IP o etiqueta..." : "Search node, IP, or tag..."
                  }
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <Select value={branchFilter} onValueChange={setBranchFilter}>
                <SelectTrigger className="h-8 w-44 text-xs">
                  <SelectValue placeholder={isEs ? "Todas las sedes" : "All branches"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    {isEs ? "Todas las sedes" : "All branches"}
                  </SelectItem>
                  {graph.branches.map((branch) => (
                    <SelectItem key={branch} value={branch}>
                      {branch}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={healthFilter}
                onValueChange={(val) => setHealthFilter(val as HealthFilter)}
              >
                <SelectTrigger className="h-8 w-40 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{isEs ? "Todos los estados" : "All states"}</SelectItem>
                  <SelectItem value="up">{isEs ? "Solo Operativos" : "Healthy only"}</SelectItem>
                  <SelectItem value="low">{isEs ? "Lentos / Alerta" : "Low / Warning"}</SelectItem>
                  <SelectItem value="down">{isEs ? "Solo Caídos" : "Down only"}</SelectItem>
                  <SelectItem value="impacted">
                    {isEs ? "Caídos + Cascada" : "Down + Cascaded"}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* 3D / 2D Mode Toggle */}
              <div className="inline-flex rounded-sm border border-border bg-secondary/60 p-0.5">
                <button
                  type="button"
                  disabled={Boolean(webglError)}
                  onClick={() => setRenderMode("3d")}
                  className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 transition-colors disabled:opacity-45 ${
                    renderMode === "3d"
                      ? "bg-card text-foreground border border-border font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  3D WebGL
                </button>
                <button
                  type="button"
                  onClick={() => setRenderMode("2d")}
                  className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 transition-colors ${
                    renderMode === "2d"
                      ? "bg-card text-foreground border border-border font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  2D SVG
                </button>
              </div>

              {renderMode === "3d" && (
                <>
                  <Button
                    variant={showLabels ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setShowLabels((v) => !v)}
                    className="h-8 text-xs gap-1.5"
                    title={isEs ? "Mostrar u ocultar etiquetas 3D" : "Toggle 3D labels"}
                  >
                    <Tag className="h-3.5 w-3.5" />
                    {isEs ? "Etiquetas" : "Labels"}
                  </Button>

                  <Button
                    variant={autoRotate ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setAutoRotate((v) => !v)}
                    className="h-8 text-xs gap-1.5"
                    title={isEs ? "Órbita automática suave" : "Gentle auto-orbit"}
                  >
                    <Orbit className="h-3.5 w-3.5" />
                    {isEs ? "Rotar" : "Orbit"}
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedNodeId(null);
                      setResetCameraNonce((n) => n + 1);
                    }}
                    className="h-8 text-xs gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {isEs ? "Centrar" : "Reset View"}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Expandable AI Topology Review Panel */}
          {aiReviewOpen && (
            <TopologyAIReviewPanel
              review={aiReviewData}
              loading={aiReviewLoading}
              error={aiReviewError}
              language={language}
              onRefresh={handleRunAIReview}
              onClose={() => setAiReviewOpen(false)}
              onFocusNode={handleFocusFromAIReview}
              onAskInChat={handleOpenTopologyInChat}
            />
          )}

          {/* Main 3D Viewport + Side Inspector Panel */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            {/* Viewport Container */}
            <div className="xl:col-span-9 cyber-panel relative overflow-hidden h-[540px] lg:h-[600px]">
              {isInitialLoading && forceDemoMode === null ? (
                <div className="flex flex-col items-center justify-center h-full gap-2 text-xs text-muted-foreground font-mono">
                  <Compass className="h-6 w-6 animate-spin text-foreground/60" />
                  <span>
                    {isEs ? "Cargando inventario real en vivo…" : "Loading live infrastructure inventory…"}
                  </span>
                </div>
              ) : graph.stats.totalInfra === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center px-6 space-y-3">
                  <Network className="h-10 w-10 text-muted-foreground/60" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">
                      {isEs
                        ? "No hay nodos que coincidan con los filtros actuales"
                        : "No nodes match the current filters"}
                    </p>
                    <p className="text-xs text-muted-foreground max-w-md">
                      {isEs
                        ? "Limpia los filtros, registra equipos en Activos y Equipos o activa la Vista Demo para explorar el árbol 3D."
                        : "Clear filters, register equipment in Assets & Devices, or enable Demo Tree to explore the 3D view."}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setBranchFilter("all");
                        setHealthFilter("all");
                        setSearchQuery("");
                      }}
                    >
                      {isEs ? "Limpiar filtros" : "Clear filters"}
                    </Button>
                    <Button size="sm" onClick={() => handleToggleDataSource(true)}>
                      {isEs ? "Abrir Vista Demo" : "Open Demo Tree"}
                    </Button>
                  </div>
                </div>
              ) : renderMode === "3d" && !webglError ? (
                <CanvasErrorBoundary onError={handleWebGLUnavailable} fallback={fallback2DView}>
                  <Suspense
                    fallback={
                      <div className="flex flex-col items-center justify-center h-full gap-2 text-xs text-muted-foreground font-mono">
                        <Compass className="h-6 w-6 animate-spin text-foreground/60" />
                        <span>
                          {isEs ? "Cargando motor Three.js…" : "Loading Three.js engine…"}
                        </span>
                      </div>
                    }
                  >
                    <Topology3DCanvas
                      graph={graph}
                      theme={theme}
                      language={language}
                      selectedNodeId={selectedNodeId}
                      focusRequestId={focusRequest}
                      resetCameraNonce={resetCameraNonce}
                      showLabels={showLabels}
                      autoRotate={autoRotate}
                      onSelectNode={(node) => handleSelectAndFocus(node, false)}
                      onInspectNode={handleInspectNode}
                      onWebGLUnavailable={handleWebGLUnavailable}
                    />
                  </Suspense>
                </CanvasErrorBoundary>
              ) : (
                fallback2DView
              )}

              {/* Subtle Legend Overlay */}
              {graph.stats.totalInfra > 0 && (
                <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden sm:flex items-center gap-3 rounded-sm border border-border/80 bg-card/90 px-3 py-1.5 text-[11px] backdrop-blur-sm">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#5C8967] dark:bg-[#6E9E7A]" />
                    {isEs ? "Operativo" : "Up"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#C28F4E] dark:bg-[#D4A15E]" />
                    {isEs ? "Lento / Impacto" : "Low / Preview"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#B8524C] dark:bg-[#D96861]" />
                    {isEs ? "Caído / Cascada" : "Down / Cascade"}
                  </span>
                  <span className="text-muted-foreground border-l border-border pl-2.5 font-mono text-[10px]">
                    {renderMode === "3d"
                      ? isEs
                        ? "Arrastra: orbitar · Rueda: zoom · Doble clic: Inspección"
                        : "Drag: orbit · Scroll: zoom · Double-click: Inspect"
                      : isEs
                        ? "Clic: seleccionar · Doble clic: Inspección"
                        : "Click: select · Double-click: Inspect"}
                  </span>
                </div>
              )}
            </div>

            {/* Right Inspector / Quick Focus Sidebar */}
            <aside className="xl:col-span-3 cyber-panel p-4 flex flex-col h-[540px] lg:h-[600px] overflow-hidden">
              {selectedNode ? (
                <div className="flex flex-col h-full overflow-y-auto custom-scrollbar pr-1 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-semibold leading-snug text-foreground">
                        {selectedNode.label}
                      </h2>
                      <Badge
                        variant="outline"
                        className={`shrink-0 text-[10px] ${
                          getHealthBadge(selectedNode.status, language).pill
                        }`}
                      >
                        {getHealthBadge(selectedNode.status, language).text}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{selectedNode.subtitle}</p>
                    {selectedNode.hardwareLabel && (
                      <div className="inline-flex items-center gap-1.5 rounded-sm border border-border/80 bg-secondary/45 px-2 py-0.5 text-[11px] font-mono text-foreground">
                        <Box className="h-3 w-3 text-[hsl(var(--clay))] shrink-0" />
                        <span className="truncate">{selectedNode.hardwareLabel}</span>
                      </div>
                    )}
                    {selectedNode.ipOrHost && (
                      <div className="font-mono text-xs bg-secondary/70 border border-border rounded-sm px-2 py-1 text-foreground">
                        {selectedNode.ipOrHost}
                      </div>
                    )}
                  </div>

                  {/* Quick Camera & Inspection Actions */}
                  <div className="flex flex-wrap gap-2">
                    {renderMode === "3d" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs gap-1.5 flex-1"
                        onClick={() => handleSelectAndFocus(selectedNode, true)}
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        {isEs ? "Enfocar" : "Focus"}
                      </Button>
                    )}

                    {!selectedNode.isVirtualContainer &&
                      !selectedNode.isDemo &&
                      Boolean(selectedNode.asset || selectedNode.server || selectedNode.service) && (
                      <Button
                        size="sm"
                        className="h-8 text-xs gap-1.5 flex-1"
                        onClick={() => handleInspectNode(selectedNode)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {isEs ? "Inspección Profunda" : "Closer Look"}
                      </Button>
                    )}
                  </div>

                  {selectedNode.isDemo && !selectedNode.isVirtualContainer && (
                    <div className="rounded-sm border border-amber-700/35 bg-amber-700/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                      {isEs
                        ? "Nodo de demostración. Cambia a Datos en Vivo para ejecutar sondas Ping/TCP/HTTP, Nmap o IA en Inspección Profunda."
                        : "Demo node. Switch to Live Data to run real Ping/TCP/HTTP probes, Nmap, or AI diagnosis in Closer Look."}
                    </div>
                  )}

                  {/* Cascade Alert Banner */}
                  {selectedNode.cascadeImpacted && (
                    <div className="rounded-sm border border-red-700/35 bg-red-700/10 px-2.5 py-2 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>
                        {isEs
                          ? "Este nodo está en el radio de impacto de un equipo padre caído aguas arriba."
                          : "This node is within the blast radius of a down upstream parent device."}
                      </span>
                    </div>
                  )}

                  {/* Telemetry Metrics */}
                  {(selectedNode.cpuPct > 0 ||
                    selectedNode.ramPct > 0 ||
                    selectedNode.diskPct > 0 ||
                    selectedNode.responseMs > 0) && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                        {isEs ? "Telemetría en vivo" : "Live Telemetry"}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        {selectedNode.cpuPct > 0 && (
                          <div className="rounded-sm border border-border bg-secondary/50 px-2.5 py-1.5">
                            <span className="text-muted-foreground block text-[10px]">CPU</span>
                            <span className="font-semibold">{selectedNode.cpuPct}%</span>
                          </div>
                        )}
                        {selectedNode.ramPct > 0 && (
                          <div className="rounded-sm border border-border bg-secondary/50 px-2.5 py-1.5">
                            <span className="text-muted-foreground block text-[10px]">RAM</span>
                            <span className="font-semibold">{selectedNode.ramPct}%</span>
                          </div>
                        )}
                        {selectedNode.diskPct > 0 && (
                          <div className="rounded-sm border border-border bg-secondary/50 px-2.5 py-1.5">
                            <span className="text-muted-foreground block text-[10px]">
                              {isEs ? "Disco" : "Disk"}
                            </span>
                            <span className="font-semibold">{selectedNode.diskPct}%</span>
                          </div>
                        )}
                        {selectedNode.responseMs > 0 && (
                          <div className="rounded-sm border border-border bg-secondary/50 px-2.5 py-1.5">
                            <span className="text-muted-foreground block text-[10px]">
                              {isEs ? "Latencia" : "Latency"}
                            </span>
                            <span className="font-semibold">{selectedNode.responseMs} ms</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Health Reasons */}
                  {selectedNode.reasons.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                        {isEs ? "Diagnóstico" : "Status Notes"}
                      </div>
                      <ul className="space-y-1 text-xs text-muted-foreground">
                        {selectedNode.reasons.map((reason, idx) => (
                          <li key={idx} className="leading-relaxed">
                            • {reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Upstream Parent */}
                  {selectedParent && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                        {isEs ? "Dependencia Superior" : "Upstream Parent"}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectAndFocus(selectedParent, true)}
                        className="w-full text-left rounded-sm border border-border bg-secondary/40 hover:bg-secondary px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="truncate font-medium">{selectedParent.label}</span>
                        <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                          {getHealthBadge(selectedParent.status, language).text}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Blast Radius Descendants */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <GitBranch className="h-3 w-3" />
                        {isEs ? "Radio de Impacto" : "Blast Radius"}
                      </span>
                      <span>{selectedDescendants.length}</span>
                    </div>

                    {selectedDescendants.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {isEs
                          ? "Nodo hoja: sin dependencias inferiores registradas."
                          : "Leaf node: no downstream dependents registered."}
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {selectedDescendants.map((child) => (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => handleSelectAndFocus(child, true)}
                            className="w-full text-left rounded-sm border border-border/80 bg-card hover:bg-secondary/60 px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors"
                          >
                            <span className="truncate">{child.label}</span>
                            <span
                              className={`h-2 w-2 rounded-full shrink-0 ${
                                getHealthBadge(child.status, language).dot
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 mt-auto border-t border-border">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full h-7 text-xs text-muted-foreground"
                      onClick={() => setSelectedNodeId(null)}
                    >
                      {isEs ? "Limpiar selección" : "Clear selection"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col h-full overflow-y-auto custom-scrollbar pr-1 space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold text-foreground">
                      {isEs ? "Explorador del Árbol" : "Tree Explorer"}
                    </h2>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {isEs
                        ? "Haz clic en cualquier nodo 3D para resaltar su radio de impacto descendente, o elige un punto crítico abajo."
                        : "Click any 3D node to highlight its downstream blast radius, or jump directly to a critical item below."}
                    </p>
                  </div>

                  {/* Device Symbols Legend */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                      {isEs ? "Símbolos de Dispositivos" : "Device Symbols"}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] text-muted-foreground">
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <Shield className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate font-medium text-foreground">ViperIDS Core</span>
                      </div>
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <Building2 className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "Sede / Edificio" : "Branch / Site"}</span>
                      </div>
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <Router className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "Router / Switch" : "Router / Switch"}</span>
                      </div>
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <ServerIcon className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "Servidor / Rack" : "Server / Rack"}</span>
                      </div>
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <HardDrive className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "NAS / Respaldo" : "NAS / Storage"}</span>
                      </div>
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <Monitor className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "PC / Terminal POS" : "PC / POS"}</span>
                      </div>
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <Printer className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "Impresora" : "Printer"}</span>
                      </div>
                      <div className="rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <Zap className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "UPS / IoT" : "UPS / IoT"}</span>
                      </div>
                      <div className="col-span-2 rounded-sm border border-border/70 bg-secondary/40 px-2 py-1.5 flex items-center gap-2">
                        <Globe className="h-3.5 w-3.5 text-foreground shrink-0" />
                        <span className="truncate">{isEs ? "Servicio Web / Red (Globo orbital)" : "Web / Network Service (Orbital Globe)"}</span>
                      </div>
                    </div>
                  </div>

                  {/* Active Alerts Quick Jump */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                      <span>{isEs ? "Focos de Atención" : "Attention Points"}</span>
                      <span>{alertNodes.length}</span>
                    </div>

                    {alertNodes.length === 0 ? (
                      <div className="rounded-sm border border-border bg-secondary/40 px-3 py-2.5 text-xs text-muted-foreground">
                        {isEs
                          ? "Sin nodos caídos ni degradados en la vista actual."
                          : "No down or degraded nodes in the current view."}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {alertNodes.slice(0, 8).map((node) => (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => handleSelectAndFocus(node, true)}
                            className="w-full text-left rounded-sm border border-border bg-card hover:bg-secondary/60 px-2.5 py-2 transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-foreground truncate">
                                {node.label}
                              </span>
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  getHealthBadge(node.status, language).dot
                                }`}
                              />
                            </div>
                            <div className="mt-0.5 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                              <span className="truncate">{node.ipOrHost || node.branch}</span>
                              {node.descendantIds.length > 0 && (
                                <span className="shrink-0 text-red-700 dark:text-red-300">
                                  +{node.descendantIds.length} dep.
                                </span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Branch Quick Focus */}
                  {graph.branches.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                        {isEs ? "Ramas / Sedes" : "Branches"}
                      </div>
                      <div className="space-y-1">
                        {graph.nodes
                          .filter((n) => n.kind === "branch")
                          .map((branchNode) => (
                            <button
                              key={branchNode.id}
                              type="button"
                              onClick={() => handleSelectAndFocus(branchNode, true)}
                              className="w-full text-left rounded-sm border border-border/80 bg-secondary/40 hover:bg-secondary px-2.5 py-1.5 text-xs flex items-center justify-between gap-2 transition-colors"
                            >
                              <span className="truncate">{branchNode.label}</span>
                              <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                {branchNode.descendantIds.length}
                              </span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </aside>
          </div>
        </main>
      </div>

      {/* Direct Integration with Existing CloserLookDrawer */}
      <CloserLookDrawer
        open={closerLookOpen}
        onOpenChange={setCloserLookOpen}
        target={closerLookTarget}
        allAssets={assets}
      />
    </div>
  );
};

export default Topology3D;
