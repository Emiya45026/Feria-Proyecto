import {
  AssetCategory,
  AssetCriticality,
  BusinessAsset,
  EffectiveHealth,
  computeServerMetricsPercents,
  evaluateAssetHealth,
} from "@/services/assetService";
import { Server } from "@/types/server.types";
import { Service } from "@/types/service.types";
import { DockerContainer } from "@/types/docker.types";
import { SSLCertificate } from "@/services/ssl/types";
import { HardwareModelId, resolveHardwareModel } from "@/services/hardwareCatalog";

export type TopologyNodeKind =
  | "core"
  | "branch"
  | "network"
  | "server"
  | "storage"
  | "workstation"
  | "pos"
  | "printer"
  | "ups_iot"
  | "service";

export interface TopologyNode {
  id: string;
  parentId: string | null;
  label: string;
  subtitle: string;
  kind: TopologyNodeKind;
  hardwareModel?: HardwareModelId;
  hardwareLabel?: string;
  branch: string;
  depth: number;
  status: EffectiveHealth;
  criticality?: AssetCriticality;
  ipOrHost?: string;
  assetTag?: string;
  reasons: string[];
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  responseMs: number;
  isVirtualContainer: boolean;
  isDemo: boolean;
  /** True when an upstream real infrastructure node is currently DOWN */
  cascadeImpacted: boolean;
  /** IDs of all real downstream infrastructure descendants */
  descendantIds: string[];
  /** Number of direct children in the tree */
  directChildrenCount: number;
  /** 3D spatial coordinates (Y up, floor plane at Y = 0) */
  position3D: { x: number; y: number; z: number };
  /** 2D SVG coordinates for lightweight fallback */
  position2D: { x: number; y: number };
  /** Original linked CEJJAS records for CloserLookDrawer */
  asset?: BusinessAsset | null;
  server?: Server | null;
  service?: Service | null;
}

export interface TopologyEdge {
  id: string;
  sourceId: string;
  targetId: string;
  sourceStatus: EffectiveHealth;
  targetStatus: EffectiveHealth;
  isCascadeImpacted: boolean;
}

export interface TopologyGraph {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  branches: string[];
  isDemo: boolean;
  maxDepth: number;
  stats: {
    totalInfra: number;
    upCount: number;
    lowCount: number;
    downCount: number;
    pausedCount: number;
    impactedCount: number;
  };
}

export interface TopologyBuildInput {
  assets: BusinessAsset[];
  servers: Server[];
  services: Service[];
  dockers?: DockerContainer[];
  sslCertificates?: SSLCertificate[];
  language: string;
  branchFilter?: string;
  healthFilter?: "all" | "up" | "low" | "down" | "impacted";
  searchQuery?: string;
}

interface DraftNode {
  id: string;
  parentId: string | null;
  label: string;
  subtitle: string;
  kind: TopologyNodeKind;
  hardwareModel?: HardwareModelId;
  hardwareLabel?: string;
  branch: string;
  status: EffectiveHealth;
  criticality?: AssetCriticality;
  ipOrHost?: string;
  assetTag?: string;
  reasons: string[];
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  responseMs: number;
  isVirtualContainer: boolean;
  isDemo: boolean;
  asset?: BusinessAsset | null;
  server?: Server | null;
  service?: Service | null;
  children: DraftNode[];
  depth: number;
  leafWeight: number;
  descendantIds: string[];
  cascadeImpacted: boolean;
  position3D: { x: number; y: number; z: number };
  position2D: { x: number; y: number };
}

function normalizeHost(raw?: string): string {
  if (!raw) return "";
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      return new URL(trimmed).hostname.toLowerCase();
    } catch {
      return trimmed;
    }
  }
  return trimmed.split(":")[0];
}

function mapCategoryToKind(category?: AssetCategory): TopologyNodeKind {
  switch (category) {
    case "network":
    case "server":
    case "storage":
    case "workstation":
    case "pos":
    case "printer":
    case "ups_iot":
      return category;
    default:
      return "server";
  }
}

function worstStatus(statuses: EffectiveHealth[]): EffectiveHealth {
  if (statuses.includes("down")) return "down";
  if (statuses.includes("low")) return "low";
  if (statuses.includes("up")) return "up";
  if (statuses.includes("paused")) return "paused";
  return "up";
}

function evaluateStandaloneServerHealth(
  server: Server,
  isEs: boolean
): {
  status: EffectiveHealth;
  reasons: string[];
  cpuPct: number;
  ramPct: number;
  diskPct: number;
} {
  const { cpuPct, ramPct, diskPct } = computeServerMetricsPercents(server);
  const conn = (server.connection || "").toLowerCase();
  const reasons: string[] = [];

  if (server.status === "down" || conn === "disconnected" || conn === "offline") {
    reasons.push(
      isEs
        ? `Agente de servidor inaccesible (${server.connection || "caído"})`
        : `Server agent unreachable (${server.connection || "down"})`
    );
    return { status: "down", reasons, cpuPct, ramPct, diskPct };
  }

  if (server.status === "paused") {
    return {
      status: "paused",
      reasons: [isEs ? "Monitoreo pausado" : "Monitoring paused"],
      cpuPct,
      ramPct,
      diskPct,
    };
  }

  if (server.status === "warning") {
    reasons.push(isEs ? "Servidor en estado de alerta" : "Server flagged warning");
  }
  if (cpuPct >= 80) {
    reasons.push(isEs ? `CPU elevada (${cpuPct}%)` : `High CPU (${cpuPct}%)`);
  }
  if (ramPct >= 80) {
    reasons.push(isEs ? `RAM elevada (${ramPct}%)` : `High RAM (${ramPct}%)`);
  }
  if (diskPct >= 85) {
    reasons.push(isEs ? `Disco elevado (${diskPct}%)` : `High Disk (${diskPct}%)`);
  }

  if (reasons.length > 0) {
    return { status: "low", reasons, cpuPct, ramPct, diskPct };
  }

  return {
    status: "up",
    reasons: [isEs ? "Telemetría dentro de umbrales óptimos" : "Telemetry within healthy thresholds"],
    cpuPct,
    ramPct,
    diskPct,
  };
}

function evaluateStandaloneServiceHealth(
  service: Service,
  isEs: boolean
): {
  status: EffectiveHealth;
  reasons: string[];
  responseMs: number;
} {
  const responseMs = Number(service.responseTime || 0);
  if (service.status === "down") {
    return {
      status: "down",
      reasons: [isEs ? `Servicio ${service.type.toUpperCase()} caído` : `${service.type.toUpperCase()} service down`],
      responseMs,
    };
  }
  if (service.status === "paused") {
    return {
      status: "paused",
      reasons: [isEs ? "Sonda pausada" : "Check paused"],
      responseMs,
    };
  }
  if (service.status === "warning" || responseMs > 500) {
    return {
      status: "low",
      reasons: [
        responseMs > 500
          ? isEs
            ? `Latencia alta (${responseMs} ms)`
            : `High latency (${responseMs} ms)`
          : isEs
            ? "Servicio en advertencia"
            : "Service warning",
      ],
      responseMs,
    };
  }
  return {
    status: "up",
    reasons: [isEs ? `Respondiendo en ${responseMs || 1} ms` : `Responding in ${responseMs || 1} ms`],
    responseMs,
  };
}

function computeDepthsAndWeights(node: DraftNode, depth: number): number {
  node.depth = depth;
  let maxDepth = depth;
  if (node.children.length === 0) {
    node.leafWeight = 1;
    return maxDepth;
  }
  let sumWeight = 0;
  for (const child of node.children) {
    const childMax = computeDepthsAndWeights(child, depth + 1);
    if (childMax > maxDepth) maxDepth = childMax;
    sumWeight += child.leafWeight;
  }
  node.leafWeight = Math.max(1, sumWeight);
  return maxDepth;
}

function propagateRollupAndBlastRadius(node: DraftNode, upstreamDown: boolean): string[] {
  node.cascadeImpacted = !node.isVirtualContainer && upstreamDown;
  const nextUpstreamDown = upstreamDown || (!node.isVirtualContainer && node.status === "down");

  const descendants: string[] = [];
  const childStatuses: EffectiveHealth[] = [];

  for (const child of node.children) {
    const childDesc = propagateRollupAndBlastRadius(child, nextUpstreamDown);
    if (!child.isVirtualContainer) {
      descendants.push(child.id);
    }
    descendants.push(...childDesc);
    childStatuses.push(child.status);
  }

  node.descendantIds = descendants;

  if (node.isVirtualContainer && childStatuses.length > 0) {
    node.status = worstStatus(childStatuses);
  }

  return descendants;
}

function assign3DPositions(
  node: DraftNode,
  maxDepth: number,
  angleStart: number,
  angleEnd: number,
  depthCounts: Map<number, number>
): void {
  const effectiveMaxDepth = Math.max(2, maxDepth);
  const verticalStep = 3.55;
  const floorOffset = 1.9;
  const y = floorOffset + (effectiveMaxDepth - node.depth) * verticalStep;

  if (node.depth === 0) {
    node.position3D = { x: 0, y, z: 0 };
  } else {
    const midAngle = (angleStart + angleEnd) / 2;
    const countAtDepth = depthCounts.get(node.depth) || 1;
    const baseRadiusByDepth = [0, 5.4, 10.6, 15.2, 19.6, 23.8];
    const baseR =
      node.depth < baseRadiusByDepth.length
        ? baseRadiusByDepth[node.depth]
        : 23.8 + (node.depth - 5) * 4.1;
    const minArc = node.depth === 1 ? 4.4 : 2.65;
    const neededR = (countAtDepth * minArc) / (2 * Math.PI);
    const radius = countAtDepth === 1 && node.depth === 1 ? 0 : Math.max(baseR, neededR);

    node.position3D = {
      x: Math.round(Math.cos(midAngle) * radius * 100) / 100,
      y: Math.round(y * 100) / 100,
      z: Math.round(Math.sin(midAngle) * radius * 100) / 100,
    };
  }

  if (node.children.length === 0) return;

  // If root has a single branch placed at center (0,y,0), let its children span full 2π
  const span =
    node.depth === 0 || (node.depth === 1 && node.position3D.x === 0 && node.position3D.z === 0)
      ? Math.PI * 2
      : angleEnd - angleStart;
  const start =
    node.depth === 0 || (node.depth === 1 && node.position3D.x === 0 && node.position3D.z === 0)
      ? -Math.PI / 2
      : angleStart;

  const totalWeight = node.children.reduce((acc, c) => acc + c.leafWeight, 0) || 1;
  let cursor = start;

  for (const child of node.children) {
    const childSpan = (child.leafWeight / totalWeight) * span;
    assign3DPositions(child, maxDepth, cursor, cursor + childSpan, depthCounts);
    cursor += childSpan;
  }
}

function assign2DPositions(root: DraftNode): void {
  const spacingX = 208;
  const spacingY = 136;
  let leafIndex = 0;

  const place = (node: DraftNode): number => {
    const y = 76 + node.depth * spacingY;
    if (node.children.length === 0) {
      const x = 110 + leafIndex * spacingX;
      leafIndex += 1;
      node.position2D = { x, y };
      return x;
    }
    const childXs = node.children.map((child) => place(child));
    const avgX = (childXs[0] + childXs[childXs.length - 1]) / 2;
    node.position2D = { x: avgX, y };
    return avgX;
  };

  place(root);
}

function pruneTree(
  node: DraftNode,
  predicate: (n: DraftNode) => boolean
): DraftNode | null {
  const keptChildren: DraftNode[] = [];
  for (const child of node.children) {
    const kept = pruneTree(child, predicate);
    if (kept) keptChildren.push(kept);
  }
  if (node.depth === 0) {
    return { ...node, children: keptChildren };
  }
  const matchesSelf = !node.isVirtualContainer && predicate(node);
  if (matchesSelf || keptChildren.length > 0) {
    return { ...node, children: keptChildren };
  }
  return null;
}

function flattenDraftTree(
  root: DraftNode,
  branches: string[],
  isDemo: boolean
): TopologyGraph {
  const depthCounts = new Map<number, number>();
  const countDepths = (n: DraftNode) => {
    depthCounts.set(n.depth, (depthCounts.get(n.depth) || 0) + 1);
    n.children.forEach(countDepths);
  };

  const maxDepth = computeDepthsAndWeights(root, 0);
  propagateRollupAndBlastRadius(root, false);
  countDepths(root);
  assign3DPositions(root, maxDepth, 0, Math.PI * 2, depthCounts);
  assign2DPositions(root);

  const nodes: TopologyNode[] = [];
  const edges: TopologyEdge[] = [];

  const walk = (n: DraftNode) => {
    nodes.push({
      id: n.id,
      parentId: n.parentId,
      label: n.label,
      subtitle: n.subtitle,
      kind: n.kind,
      hardwareModel: n.hardwareModel,
      hardwareLabel: n.hardwareLabel,
      branch: n.branch,
      depth: n.depth,
      status: n.status,
      criticality: n.criticality,
      ipOrHost: n.ipOrHost,
      assetTag: n.assetTag,
      reasons: n.reasons,
      cpuPct: n.cpuPct,
      ramPct: n.ramPct,
      diskPct: n.diskPct,
      responseMs: n.responseMs,
      isVirtualContainer: n.isVirtualContainer,
      isDemo: n.isDemo,
      cascadeImpacted: n.cascadeImpacted,
      descendantIds: n.descendantIds,
      directChildrenCount: n.children.length,
      position3D: n.position3D,
      position2D: n.position2D,
      asset: n.asset,
      server: n.server,
      service: n.service,
    });

    for (const child of n.children) {
      edges.push({
        id: `${n.id}__${child.id}`,
        sourceId: n.id,
        targetId: child.id,
        sourceStatus: n.status,
        targetStatus: child.status,
        isCascadeImpacted:
          child.cascadeImpacted || (!n.isVirtualContainer && n.status === "down"),
      });
      walk(child);
    }
  };

  walk(root);

  const infraNodes = nodes.filter((n) => !n.isVirtualContainer);
  return {
    nodes,
    edges,
    branches,
    isDemo,
    maxDepth,
    stats: {
      totalInfra: infraNodes.length,
      upCount: infraNodes.filter((n) => n.status === "up").length,
      lowCount: infraNodes.filter((n) => n.status === "low").length,
      downCount: infraNodes.filter((n) => n.status === "down").length,
      pausedCount: infraNodes.filter((n) => n.status === "paused").length,
      impactedCount: infraNodes.filter((n) => n.cascadeImpacted).length,
    },
  };
}

export function buildTopologyGraph(input: TopologyBuildInput): TopologyGraph {
  const {
    assets,
    servers,
    services,
    dockers = [],
    sslCertificates = [],
    language,
    branchFilter = "all",
    healthFilter = "all",
    searchQuery = "",
  } = input;
  const isEs = language !== "en";

  const serverMap = new Map<string, Server>();
  servers.forEach((s) => {
    serverMap.set(s.id, s);
    if (s.server_id) serverMap.set(s.server_id, s);
  });

  const serviceMap = new Map<string, Service>();
  services.forEach((s) => serviceMap.set(s.id, s));

  const coveredServerIds = new Set<string>();
  const coveredServiceIds = new Set<string>();

  const defaultBranchLabel = isEs ? "Sede Principal" : "Main Branch";
  const serversBranchLabel = isEs ? "Servidores Directos" : "Direct Servers";
  const servicesBranchLabel = isEs ? "Servicios Web / Red" : "Monitored Services";
  const dockerBranchLabel = isEs ? "Contenedores Docker" : "Docker Containers";
  const sslBranchLabel = isEs ? "Certificados SSL / TLS" : "SSL / TLS Certificates";

  const root: DraftNode = {
    id: "core-root",
    parentId: null,
    label: "ViperIDS Core",
    subtitle: isEs ? "Núcleo de Infraestructura" : "Infrastructure Hub",
    kind: "core",
    branch: "all",
    status: "up",
    reasons: [isEs ? "Raíz consolidada del árbol topológico" : "Consolidated topology root"],
    cpuPct: 0,
    ramPct: 0,
    diskPct: 0,
    responseMs: 0,
    isVirtualContainer: true,
    isDemo: false,
    children: [],
    depth: 0,
    leafWeight: 1,
    descendantIds: [],
    cascadeImpacted: false,
    position3D: { x: 0, y: 0, z: 0 },
    position2D: { x: 0, y: 0 },
  };

  const branchNodeMap = new Map<string, DraftNode>();
  const ensureBranchNode = (branchName: string): DraftNode => {
    const clean = branchName.trim() || defaultBranchLabel;
    const existing = branchNodeMap.get(clean);
    if (existing) return existing;
    const branchNode: DraftNode = {
      id: `branch-${clean.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      parentId: root.id,
      label: clean,
      subtitle: isEs ? "Sede / Segmento" : "Branch / Segment",
      kind: "branch",
      branch: clean,
      status: "up",
      reasons: [],
      cpuPct: 0,
      ramPct: 0,
      diskPct: 0,
      responseMs: 0,
      isVirtualContainer: true,
      isDemo: false,
      children: [],
      depth: 1,
      leafWeight: 1,
      descendantIds: [],
      cascadeImpacted: false,
      position3D: { x: 0, y: 0, z: 0 },
      position2D: { x: 0, y: 0 },
    };
    branchNodeMap.set(clean, branchNode);
    root.children.push(branchNode);
    return branchNode;
  };

  // 1. Create DraftNodes for all BusinessAssets
  const assetDraftMap = new Map<string, DraftNode>();
  const hostToDraftNode = new Map<string, DraftNode>();

  for (const asset of assets) {
    const srv = asset.linked_server_id ? serverMap.get(asset.linked_server_id) || null : null;
    const svc = asset.linked_service_id ? serviceMap.get(asset.linked_service_id) || null : null;
    if (srv) coveredServerIds.add(srv.id);
    if (svc) coveredServiceIds.add(svc.id);

    const health = evaluateAssetHealth(asset, srv, svc, language);
    const branch = asset.branch?.trim() || defaultBranchLabel;
    const ipOrHost = asset.ip_address?.trim() || srv?.ip_address?.trim() || svc?.host?.trim() || "";
    const resolvedHw = resolveHardwareModel({
      hardware_model: asset.hardware_model,
      category: asset.category,
      name: asset.name,
      os_firmware: asset.os_firmware || srv?.os_type,
      notes: asset.notes,
    });

    const draft: DraftNode = {
      id: `asset-${asset.id}`,
      parentId: null,
      label: asset.name,
      subtitle: `${resolvedHw.vendor} ${resolvedHw.series}${asset.asset_tag ? ` · ${asset.asset_tag}` : ""}`,
      kind: mapCategoryToKind(asset.category),
      hardwareModel: resolvedHw.id,
      hardwareLabel: `${resolvedHw.vendor} ${resolvedHw.series}`,
      branch,
      status: health.status,
      criticality: asset.criticality,
      ipOrHost,
      assetTag: asset.asset_tag,
      reasons: health.reasons,
      cpuPct: health.cpuPct,
      ramPct: health.ramPct,
      diskPct: health.diskPct,
      responseMs: health.responseMs,
      isVirtualContainer: false,
      isDemo: false,
      asset,
      server: srv,
      service: svc,
      children: [],
      depth: 2,
      leafWeight: 1,
      descendantIds: [],
      cascadeImpacted: false,
      position3D: { x: 0, y: 0, z: 0 },
      position2D: { x: 0, y: 0 },
    };

    assetDraftMap.set(asset.id, draft);
    const norm = normalizeHost(ipOrHost);
    if (norm && !hostToDraftNode.has(norm)) {
      hostToDraftNode.set(norm, draft);
    }
  }

  // Helper to detect cycles when attaching parent_asset_id
  const createsCycle = (childAssetId: string, candidateParentAssetId: string): boolean => {
    if (childAssetId === candidateParentAssetId) return true;
    const visited = new Set<string>([childAssetId]);
    let curr: string | undefined = candidateParentAssetId;
    while (curr) {
      if (visited.has(curr)) return true;
      visited.add(curr);
      const currAsset = assets.find((a) => a.id === curr);
      curr = currAsset?.parent_asset_id;
    }
    return false;
  };

  // Attach assets either to their parent asset or their branch node
  for (const asset of assets) {
    const draft = assetDraftMap.get(asset.id);
    if (!draft) continue;
    const parentId = asset.parent_asset_id?.trim();
    if (parentId && assetDraftMap.has(parentId) && !createsCycle(asset.id, parentId)) {
      const parentDraft = assetDraftMap.get(parentId)!;
      draft.parentId = parentDraft.id;
      parentDraft.children.push(draft);
    } else {
      const branchNode = ensureBranchNode(draft.branch);
      draft.parentId = branchNode.id;
      branchNode.children.push(draft);
    }
  }

  // 2. Attach unlinked Servers
  for (const srv of servers) {
    if (coveredServerIds.has(srv.id)) continue;
    const evalSrv = evaluateStandaloneServerHealth(srv, isEs);
    const branchNode = ensureBranchNode(serversBranchLabel);
    const resolvedSrvHw = resolveHardwareModel({
      category: "server",
      name: srv.name || srv.hostname,
      os_firmware: srv.os_type,
      notes: srv.system_info,
    });
    const draft: DraftNode = {
      id: `server-${srv.id}`,
      parentId: branchNode.id,
      label: srv.name || srv.hostname || srv.ip_address,
      subtitle: `${resolvedSrvHw.vendor} ${resolvedSrvHw.series} · ${srv.ip_address || srv.hostname || "—"}`,
      kind: "server",
      hardwareModel: resolvedSrvHw.id,
      hardwareLabel: `${resolvedSrvHw.vendor} ${resolvedSrvHw.series}`,
      branch: serversBranchLabel,
      status: evalSrv.status,
      criticality: "high",
      ipOrHost: srv.ip_address || srv.hostname,
      reasons: evalSrv.reasons,
      cpuPct: evalSrv.cpuPct,
      ramPct: evalSrv.ramPct,
      diskPct: evalSrv.diskPct,
      responseMs: 0,
      isVirtualContainer: false,
      isDemo: false,
      server: srv,
      children: [],
      depth: 2,
      leafWeight: 1,
      descendantIds: [],
      cascadeImpacted: false,
      position3D: { x: 0, y: 0, z: 0 },
      position2D: { x: 0, y: 0 },
    };
    branchNode.children.push(draft);
    const normIp = normalizeHost(srv.ip_address);
    const normHost = normalizeHost(srv.hostname);
    if (normIp && !hostToDraftNode.has(normIp)) hostToDraftNode.set(normIp, draft);
    if (normHost && !hostToDraftNode.has(normHost)) hostToDraftNode.set(normHost, draft);
  }

  // 3. Attach unlinked Services (auto-parent under matching host IP if possible!)
  const serviceHostMap = new Map<string, DraftNode>();
  for (const svc of services) {
    if (coveredServiceIds.has(svc.id)) continue;
    const evalSvc = evaluateStandaloneServiceHealth(svc, isEs);
    const hostCandidate = normalizeHost(svc.host || svc.domain || svc.url);
    const matchedParent = hostCandidate ? hostToDraftNode.get(hostCandidate) : undefined;
    const parentDraft = matchedParent || ensureBranchNode(servicesBranchLabel);

    const draft: DraftNode = {
      id: `service-${svc.id}`,
      parentId: parentDraft.id,
      label: svc.name,
      subtitle: `${(svc.type || "http").toUpperCase()}${svc.port ? ` :${svc.port}` : ""}`,
      kind: "service",
      branch: matchedParent ? matchedParent.branch : servicesBranchLabel,
      status: evalSvc.status,
      criticality: "medium",
      ipOrHost: svc.url || svc.host || svc.domain,
      reasons: evalSvc.reasons,
      cpuPct: 0,
      ramPct: 0,
      diskPct: 0,
      responseMs: evalSvc.responseMs,
      isVirtualContainer: false,
      isDemo: false,
      service: svc,
      children: [],
      depth: 2,
      leafWeight: 1,
      descendantIds: [],
      cascadeImpacted: false,
      position3D: { x: 0, y: 0, z: 0 },
      position2D: { x: 0, y: 0 },
    };

    parentDraft.children.push(draft);
    if (hostCandidate && !serviceHostMap.has(hostCandidate)) {
      serviceHostMap.set(hostCandidate, draft);
    }
  }

  // 4. Attach Docker Containers (parent under matching host server/asset when available)
  for (const container of dockers) {
    const normHost = normalizeHost(container.hostname);
    const normIp = normalizeHost(container.ip_address);
    const matchedParent =
      (normHost && hostToDraftNode.get(normHost)) ||
      (normIp && hostToDraftNode.get(normIp)) ||
      undefined;
    const parentDraft = matchedParent || ensureBranchNode(dockerBranchLabel);

    const rawStatus = (container.status || "").toLowerCase();
    let status: EffectiveHealth = "up";
    if (rawStatus.includes("paused")) {
      status = "paused";
    } else if (
      rawStatus.includes("exited") ||
      rawStatus.includes("stopped") ||
      rawStatus.includes("dead") ||
      rawStatus === "down"
    ) {
      status = "down";
    } else if (
      rawStatus.includes("unhealthy") ||
      rawStatus.includes("restarting") ||
      rawStatus.includes("warning")
    ) {
      status = "low";
    }

    const cpuPct = Math.round(Number(container.cpu_usage || 0) * 10) / 10;
    const ramTotal = Number(container.ram_total || 0);
    const ramUsed = Number(container.ram_used || 0);
    const ramPct = ramTotal > 0 ? Math.round((ramUsed / ramTotal) * 1000) / 10 : 0;
    const diskTotal = Number(container.disk_total || 0);
    const diskUsed = Number(container.disk_used || 0);
    const diskPct = diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 1000) / 10 : 0;

    parentDraft.children.push({
      id: `docker-${container.id}`,
      parentId: parentDraft.id,
      label: container.name || container.hostname || container.docker_id,
      subtitle: container.os_template
        ? `Docker · ${container.os_template}`
        : `Docker · ${container.hostname || container.ip_address || "Container"}`,
      kind: "service",
      hardwareLabel: container.os_template ? `Docker (${container.os_template})` : "Docker Container",
      branch: matchedParent ? matchedParent.branch : dockerBranchLabel,
      status,
      criticality: "medium",
      ipOrHost: container.ip_address || container.hostname || container.docker_id,
      reasons: [
        isEs
          ? `Contenedor Docker estado "${container.status || "running"}"${container.uptime ? ` (uptime: ${container.uptime})` : ""}`
          : `Docker container status "${container.status || "running"}"${container.uptime ? ` (uptime: ${container.uptime})` : ""}`,
      ],
      cpuPct,
      ramPct,
      diskPct,
      responseMs: 0,
      isVirtualContainer: false,
      isDemo: false,
      children: [],
      depth: 2,
      leafWeight: 1,
      descendantIds: [],
      cascadeImpacted: false,
      position3D: { x: 0, y: 0, z: 0 },
      position2D: { x: 0, y: 0 },
    });
  }

  // 5. Attach Monitored SSL Certificates (parent under matching host/service or SSL branch)
  for (const cert of sslCertificates) {
    const normDomain = normalizeHost(cert.domain);
    const normIp = normalizeHost(cert.resolved_ip);
    const matchedParent =
      (normDomain && (hostToDraftNode.get(normDomain) || serviceHostMap.get(normDomain))) ||
      (normIp && hostToDraftNode.get(normIp)) ||
      undefined;
    const parentDraft = matchedParent || ensureBranchNode(sslBranchLabel);

    const rawStatus = (cert.status || "").toLowerCase();
    const daysLeft = typeof cert.days_left === "number" ? cert.days_left : Number(cert.days_left ?? 0);
    const warnThresh = Number(cert.warning_threshold) || 30;

    let status: EffectiveHealth = "up";
    if (rawStatus === "expired" || rawStatus === "error" || rawStatus === "invalid" || rawStatus === "down") {
      status = "down";
    } else if (rawStatus === "expiring_soon" || rawStatus === "warning" || rawStatus === "pending") {
      status = "low";
    } else if (rawStatus !== "valid") {
      if (daysLeft <= 0) status = "down";
      else if (daysLeft <= warnThresh) status = "low";
    }

    const issuerLabel = cert.issuer_o || cert.issuer_cn || "TLS / X.509";
    parentDraft.children.push({
      id: `ssl-${cert.id}`,
      parentId: parentDraft.id,
      label: `SSL · ${cert.domain}`,
      subtitle:
        daysLeft > 0
          ? `${issuerLabel} · ${daysLeft}d`
          : issuerLabel,
      kind: "service",
      hardwareLabel: `SSL/TLS (${issuerLabel})`,
      branch: matchedParent ? matchedParent.branch : sslBranchLabel,
      status,
      criticality: "high",
      ipOrHost: cert.resolved_ip ? `${cert.domain} (${cert.resolved_ip})` : cert.domain,
      reasons: [
        isEs
          ? `Certificado SSL emitido por ${issuerLabel} (${cert.status || "valid"}${daysLeft ? `, ${daysLeft} días restantes` : ""})`
          : `SSL certificate issued by ${issuerLabel} (${cert.status || "valid"}${daysLeft ? `, ${daysLeft} days left` : ""})`,
      ],
      cpuPct: 0,
      ramPct: 0,
      diskPct: 0,
      responseMs: 0,
      isVirtualContainer: false,
      isDemo: false,
      children: [],
      depth: 2,
      leafWeight: 1,
      descendantIds: [],
      cascadeImpacted: false,
      position3D: { x: 0, y: 0, z: 0 },
      position2D: { x: 0, y: 0 },
    });
  }

  // Sort branches and children deterministically for stable camera framing
  root.children.sort((a, b) => a.label.localeCompare(b.label));
  const sortRecursive = (n: DraftNode) => {
    n.children.sort((a, b) => a.label.localeCompare(b.label));
    n.children.forEach(sortRecursive);
  };
  root.children.forEach(sortRecursive);

  const allBranches = Array.from(branchNodeMap.keys()).sort((a, b) => a.localeCompare(b));

  // First compute full cascade impact before filtering so "impacted" filter works accurately
  computeDepthsAndWeights(root, 0);
  propagateRollupAndBlastRadius(root, false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const hasFilters =
    branchFilter !== "all" || healthFilter !== "all" || normalizedQuery.length > 0;

  let finalRoot = root;
  if (hasFilters) {
    const pruned = pruneTree(root, (n) => {
      if (branchFilter !== "all" && n.branch !== branchFilter) return false;
      if (healthFilter === "impacted") {
        if (!n.cascadeImpacted && n.status !== "down") return false;
      } else if (healthFilter !== "all" && n.status !== healthFilter) {
        return false;
      }
      if (normalizedQuery) {
        const hay = `${n.label} ${n.subtitle} ${n.ipOrHost || ""} ${n.assetTag || ""} ${n.branch}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    });
    if (pruned) {
      finalRoot = pruned;
    }
  }

  return flattenDraftTree(finalRoot, allBranches, false);
}

/**
 * Generates an interactive architectural Demo Tree (strictly read-only preview, never persisted to PocketBase)
 * so operators can explore the 3D tree and Blast Radius even before populating Business Assets.
 */
export function buildDemoTopologyGraph(
  language: string,
  branchFilter = "all",
  healthFilter: "all" | "up" | "low" | "down" | "impacted" = "all",
  searchQuery = ""
): TopologyGraph {
  const isEs = language !== "en";

  const demoAssets: BusinessAsset[] = [
    {
      id: "demo-fw-hq",
      asset_tag: "NET-HQ-01",
      name: isEs ? "FortiGate 100F Perimetral" : "FortiGate 100F Perimeter FW",
      category: "network",
      hardware_model: "fortinet_fortigate",
      branch: isEs ? "Sede Central · Data Center" : "HQ · Data Center",
      owner: "NetOps",
      ip_address: "10.0.0.1",
      criticality: "critical",
      notes: isEs ? "Enlace redundante ISP + VLAN Core" : "Dual ISP uplink + Core VLAN",
    },
    {
      id: "demo-sw-core",
      asset_tag: "NET-HQ-02",
      name: "Cisco Catalyst 9300 Core",
      category: "network",
      hardware_model: "cisco_catalyst",
      branch: isEs ? "Sede Central · Data Center" : "HQ · Data Center",
      owner: "NetOps",
      ip_address: "10.0.0.2",
      criticality: "critical",
      parent_asset_id: "demo-fw-hq",
    },
    {
      id: "demo-srv-erp",
      asset_tag: "SRV-ERP-01",
      name: isEs ? "Dell PowerEdge R750 ERP" : "Dell PowerEdge R750 ERP",
      category: "server",
      hardware_model: "dell_poweredge",
      branch: isEs ? "Sede Central · Data Center" : "HQ · Data Center",
      owner: "Infra TI",
      ip_address: "10.0.10.20",
      criticality: "critical",
      parent_asset_id: "demo-sw-core",
      linked_server_id: "demo-srv-rec-erp",
      linked_service_id: "demo-svc-rec-erp",
      cpu_warn_threshold: 80,
    },
    {
      id: "demo-srv-db",
      asset_tag: "SRV-DB-01",
      name: "HPE ProLiant DL380 DB",
      category: "server",
      hardware_model: "hpe_proliant",
      branch: isEs ? "Sede Central · Data Center" : "HQ · Data Center",
      owner: "DBA Team",
      ip_address: "10.0.10.30",
      criticality: "critical",
      parent_asset_id: "demo-sw-core",
      linked_server_id: "demo-srv-rec-db",
    },
    {
      id: "demo-nas-01",
      asset_tag: "STO-NAS-01",
      name: "Synology DS923+ Backup",
      category: "storage",
      hardware_model: "synology_ds",
      branch: isEs ? "Sede Central · Data Center" : "HQ · Data Center",
      owner: "Infra TI",
      ip_address: "10.0.10.45",
      criticality: "high",
      parent_asset_id: "demo-srv-db",
    },
    {
      id: "demo-ups-dc",
      asset_tag: "IOT-UPS-01",
      name: "APC Smart-UPS SMT3000",
      category: "ups_iot",
      hardware_model: "apc_smartups",
      branch: isEs ? "Sede Central · Data Center" : "HQ · Data Center",
      owner: "Facilities",
      ip_address: "10.0.10.99",
      criticality: "high",
      parent_asset_id: "demo-fw-hq",
    },
    {
      id: "demo-rt-norte",
      asset_tag: "NET-NR-01",
      name: "TP-Link Archer AX73 Norte",
      category: "network",
      hardware_model: "tplink_archer",
      branch: isEs ? "Sucursal Norte · Operaciones" : "North Branch · Operations",
      owner: "NetOps",
      ip_address: "10.20.0.1",
      criticality: "critical",
    },
    {
      id: "demo-sw-pos",
      asset_tag: "NET-NR-02",
      name: "Cisco Catalyst 2960-X PoE",
      category: "network",
      hardware_model: "cisco_catalyst",
      branch: isEs ? "Sucursal Norte · Operaciones" : "North Branch · Operations",
      owner: "Soporte Campo",
      ip_address: "10.20.0.12",
      criticality: "high",
      parent_asset_id: "demo-rt-norte",
      linked_service_id: "demo-svc-rec-swpos",
    },
    {
      id: "demo-pos-01",
      asset_tag: "POS-NR-01",
      name: isEs ? "Elo POS Caja 01" : "Elo POS Lane 01",
      category: "pos",
      hardware_model: "elo_pos",
      branch: isEs ? "Sucursal Norte · Operaciones" : "North Branch · Operations",
      owner: "Operaciones",
      ip_address: "10.20.1.101",
      criticality: "high",
      parent_asset_id: "demo-sw-pos",
    },
    {
      id: "demo-pos-02",
      asset_tag: "POS-NR-02",
      name: isEs ? "Elo POS Caja 02" : "Elo POS Lane 02",
      category: "pos",
      hardware_model: "elo_pos",
      branch: isEs ? "Sucursal Norte · Operaciones" : "North Branch · Operations",
      owner: "Operaciones",
      ip_address: "10.20.1.102",
      criticality: "high",
      parent_asset_id: "demo-sw-pos",
    },
    {
      id: "demo-prt-01",
      asset_tag: "PRT-NR-01",
      name: "Zebra ZD421 Etiquetas",
      category: "printer",
      hardware_model: "zebra_label",
      branch: isEs ? "Sucursal Norte · Operaciones" : "North Branch · Operations",
      owner: "Almacén",
      ip_address: "10.20.1.140",
      criticality: "medium",
      parent_asset_id: "demo-sw-pos",
    },
    {
      id: "demo-ws-admin",
      asset_tag: "WS-NR-01",
      name: isEs ? "ThinkPad Gerencia" : "Manager ThinkPad",
      category: "workstation",
      hardware_model: "thinkpad_laptop",
      branch: isEs ? "Sucursal Norte · Operaciones" : "North Branch · Operations",
      owner: "Gerencia",
      ip_address: "10.20.2.15",
      criticality: "medium",
      parent_asset_id: "demo-rt-norte",
    },
  ];

  const demoServers: Server[] = [
    {
      collectionId: "demo",
      collectionName: "servers",
      id: "demo-srv-rec-erp",
      server_id: "demo-srv-rec-erp",
      name: "erp-prod-01",
      hostname: "erp-prod-01.local",
      ip_address: "10.0.10.20",
      os_type: "Ubuntu 24.04",
      status: "warning",
      uptime: "18d 4h",
      ram_total: 32,
      ram_used: 27.2,
      cpu_cores: 8,
      cpu_usage: 87.4,
      disk_total: 500,
      disk_used: 310,
      last_checked: new Date().toISOString(),
      server_token: "",
      template_id: "",
      threshold_id: "",
      notification_id: "",
      notification_status: true,
      max_retries: 3,
      timestamp: new Date().toISOString(),
      connection: "online",
      agent_status: "running",
      system_info: "Linux x86_64",
      network_rx_bytes: "0",
      network_tx_bytes: "0",
      network_rx_speed: "0",
      network_tx_speed: "0",
      check_interval: 30,
      docker: "false",
      created: "",
      updated: "",
    },
    {
      collectionId: "demo",
      collectionName: "servers",
      id: "demo-srv-rec-db",
      server_id: "demo-srv-rec-db",
      name: "pg-cluster-01",
      hostname: "pg-cluster-01.local",
      ip_address: "10.0.10.30",
      os_type: "Debian 12",
      status: "up",
      uptime: "64d 11h",
      ram_total: 64,
      ram_used: 34.5,
      cpu_cores: 16,
      cpu_usage: 31.2,
      disk_total: 2000,
      disk_used: 920,
      last_checked: new Date().toISOString(),
      server_token: "",
      template_id: "",
      threshold_id: "",
      notification_id: "",
      notification_status: true,
      max_retries: 3,
      timestamp: new Date().toISOString(),
      connection: "online",
      agent_status: "running",
      system_info: "Linux x86_64",
      network_rx_bytes: "0",
      network_tx_bytes: "0",
      network_rx_speed: "0",
      network_tx_speed: "0",
      check_interval: 30,
      docker: "false",
      created: "",
      updated: "",
    },
  ];

  const demoServices: Service[] = [
    {
      id: "demo-svc-rec-erp",
      name: "API ERP HTTPS",
      url: "https://erp.viperids.local/health",
      host: "10.0.10.20",
      port: 443,
      type: "https",
      status: "warning",
      responseTime: 642,
      uptime: 99.4,
      lastChecked: new Date().toISOString(),
      interval: 30,
      retries: 3,
    },
    {
      id: "demo-svc-rec-swpos",
      name: "ICMP Switch PoE",
      host: "10.20.0.12",
      type: "ping",
      status: "down",
      responseTime: 0,
      uptime: 91.2,
      lastChecked: new Date().toISOString(),
      interval: 30,
      retries: 3,
    },
    {
      id: "demo-svc-public-portal",
      name: isEs ? "Portal Público HTTPS" : "Public HTTPS Portal",
      url: "https://portal.viperids.local",
      host: "10.0.10.20",
      port: 443,
      type: "https",
      status: "up",
      responseTime: 48,
      uptime: 99.98,
      lastChecked: new Date().toISOString(),
      interval: 60,
      retries: 3,
    },
  ];

  const graph = buildTopologyGraph({
    assets: demoAssets,
    servers: demoServers,
    services: demoServices,
    language,
    branchFilter,
    healthFilter,
    searchQuery,
  });

  return {
    ...graph,
    isDemo: true,
    nodes: graph.nodes.map((n) => ({ ...n, isDemo: true })),
  };
}
