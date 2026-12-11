import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { getHealthBadge } from "@/services/assetService";
import { TopologyGraph, TopologyNode, TopologyNodeKind } from "@/services/topologyBuilder";
import {
  HARDWARE_DARK_PALETTE,
  HARDWARE_LIGHT_PALETTE,
  HardwareThemePalette,
  SharedHardwareGeometries,
  buildHardwareMeshGroup,
  createHardwareMaterialBundle,
  createSharedHardwareGeometries,
  disposeHardwareMaterialBundle,
  disposeSharedHardwareGeometries,
} from "@/components/topology/hardwareModels3D";

export interface Topology3DCanvasProps {
  graph: TopologyGraph;
  theme: "light" | "dark";
  language: string;
  selectedNodeId: string | null;
  focusRequestId: { nodeId: string | null; nonce: number } | null;
  resetCameraNonce: number;
  showLabels: boolean;
  autoRotate: boolean;
  onSelectNode: (node: TopologyNode | null) => void;
  onInspectNode: (node: TopologyNode) => void;
  onWebGLUnavailable: (reason: string) => void;
}

interface HoveredTooltipState {
  node: TopologyNode;
  x: number;
  y: number;
}

type ThemePalette = HardwareThemePalette;
const LIGHT_PALETTE = HARDWARE_LIGHT_PALETTE;
const DARK_PALETTE = HARDWARE_DARK_PALETTE;

/**
 * Draws a crisp, recognizable vector device icon inside the 3D floating label pill
 * (pure Canvas2D vector paths — zero HTML, zero external textures).
 */
function drawDeviceGlyph(
  ctx: CanvasRenderingContext2D,
  kind: TopologyNodeKind,
  cx: number,
  cy: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (kind) {
    case "core": {
      // Shield + V core mark
      ctx.beginPath();
      ctx.moveTo(cx, cy - 13);
      ctx.lineTo(cx + 11, cy - 8);
      ctx.lineTo(cx + 11, cy + 2);
      ctx.quadraticCurveTo(cx + 11, cy + 10, cx, cy + 14);
      ctx.quadraticCurveTo(cx - 11, cy + 10, cx - 11, cy + 2);
      ctx.lineTo(cx - 11, cy - 8);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 5, cy - 3);
      ctx.lineTo(cx, cy + 6);
      ctx.lineTo(cx + 5, cy - 3);
      ctx.stroke();
      break;
    }
    case "branch": {
      // Building silhouette
      ctx.strokeRect(cx - 10, cy - 11, 12, 22);
      ctx.strokeRect(cx + 2, cy - 4, 8, 15);
      ctx.fillRect(cx - 7, cy - 7, 2.5, 2.5);
      ctx.fillRect(cx - 2.5, cy - 7, 2.5, 2.5);
      ctx.fillRect(cx - 7, cy - 2, 2.5, 2.5);
      ctx.fillRect(cx - 2.5, cy - 2, 2.5, 2.5);
      break;
    }
    case "network": {
      // Router box + antennas
      ctx.strokeRect(cx - 12, cy + 1, 24, 9);
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 1);
      ctx.lineTo(cx - 9, cy - 10);
      ctx.moveTo(cx + 7, cy + 1);
      ctx.lineTo(cx + 9, cy - 10);
      ctx.stroke();
      ctx.fillRect(cx - 8, cy + 4.5, 3, 2.5);
      ctx.fillRect(cx - 2, cy + 4.5, 3, 2.5);
      ctx.fillRect(cx + 4, cy + 4.5, 3, 2.5);
      break;
    }
    case "server": {
      // 3-tier server rack
      ctx.strokeRect(cx - 11, cy - 11, 22, 7);
      ctx.strokeRect(cx - 11, cy - 2, 22, 7);
      ctx.strokeRect(cx - 11, cy + 7, 22, 6);
      ctx.fillRect(cx + 5, cy - 8.5, 3, 2);
      ctx.fillRect(cx + 5, cy + 0.5, 3, 2);
      ctx.fillRect(cx + 5, cy + 9, 3, 2);
      break;
    }
    case "storage": {
      // Database / NAS cylinder
      ctx.beginPath();
      ctx.ellipse(cx, cy - 8, 10, 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 8);
      ctx.lineTo(cx - 10, cy + 8);
      ctx.ellipse(cx, cy + 8, 10, 4, 0, Math.PI, 0, true);
      ctx.lineTo(cx + 10, cy - 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, 10, 3.6, 0, 0, Math.PI);
      ctx.stroke();
      break;
    }
    case "workstation": {
      // Desktop monitor
      ctx.strokeRect(cx - 12, cy - 10, 24, 15);
      ctx.beginPath();
      ctx.moveTo(cx, cy + 5);
      ctx.lineTo(cx, cy + 11);
      ctx.moveTo(cx - 7, cy + 11);
      ctx.lineTo(cx + 7, cy + 11);
      ctx.stroke();
      break;
    }
    case "pos": {
      // POS kiosk / receipt terminal
      ctx.strokeRect(cx - 10, cy - 9, 20, 11);
      ctx.strokeRect(cx - 12, cy + 4, 24, 7);
      ctx.fillRect(cx - 5, cy - 13, 10, 4);
      break;
    }
    case "printer": {
      // Office printer with paper
      ctx.strokeRect(cx - 7, cy - 12, 14, 7);
      ctx.strokeRect(cx - 12, cy - 5, 24, 12);
      ctx.strokeRect(cx - 7, cy + 3, 14, 9);
      break;
    }
    case "ups_iot": {
      // Power lightning bolt
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy - 12);
      ctx.lineTo(cx - 8, cy + 1);
      ctx.lineTo(cx, cy + 1);
      ctx.lineTo(cx - 2, cy + 12);
      ctx.lineTo(cx + 8, cy - 1);
      ctx.lineTo(cx, cy - 1);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "service": {
      // Globe
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, 5, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy);
      ctx.lineTo(cx + 11, cy);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

function createLabelSprite(
  node: TopologyNode,
  palette: ThemePalette,
  accentHex: number,
  disposables: Array<{ dispose: () => void }>
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const title = node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label;
    const subText = node.ipOrHost || (node.kind === "branch" ? `${node.descendantIds.length} nodos` : "");
    const truncatedSub = subText.length > 26 ? `${subText.slice(0, 25)}…` : subText;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.font = "700 28px ui-sans-serif, system-ui, -apple-system, sans-serif";
    const titleW = Math.min(370, Math.ceil(ctx.measureText(title).width));
    ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, monospace";
    const subW = truncatedSub ? Math.min(370, Math.ceil(ctx.measureText(truncatedSub).width)) : 0;

    const iconBoxSize = 54;
    const padX = 16;
    const contentW = Math.max(titleW, subW);
    const pillW = Math.min(492, iconBoxSize + contentW + padX * 2 + 22);
    const pillH = truncatedSub ? 82 : 68;
    const x = Math.floor((canvas.width - pillW) / 2);
    const y = Math.floor((canvas.height - pillH) / 2);
    const r = 10;

    // Subtle crisp elevation shadow
    ctx.save();
    ctx.shadowColor = palette.labelShadow;
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;

    ctx.fillStyle = palette.labelBg;
    ctx.strokeStyle = palette.labelBorder;
    ctx.lineWidth = 2.6;

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + pillW - r, y);
    ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
    ctx.lineTo(x + pillW, y + pillH - r);
    ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
    ctx.lineTo(x + r, y + pillH);
    ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.stroke();

    // Colored device-icon square badge on the left
    const accentCss = `#${accentHex.toString(16).padStart(6, "0")}`;
    const bx = x + 12;
    const by = y + Math.floor((pillH - iconBoxSize) / 2);
    ctx.fillStyle = accentCss;
    ctx.beginPath();
    ctx.roundRect(bx, by, iconBoxSize, iconBoxSize, 7);
    ctx.fill();

    drawDeviceGlyph(ctx, node.kind, bx + iconBoxSize / 2, by + iconBoxSize / 2, "#FAF9F5");

    // Bold Title + optional mono IP/subline
    const tx = bx + iconBoxSize + 14;
    const maxTextW = pillW - (iconBoxSize + 38);
    ctx.fillStyle = palette.labelText;
    ctx.font = "700 28px ui-sans-serif, system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillText(title, tx, truncatedSub ? y + pillH * 0.36 : y + pillH * 0.52, maxTextW);

    if (truncatedSub) {
      ctx.fillStyle = palette.labelSubText;
      ctx.font = "500 20px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(truncatedSub, tx, y + pillH * 0.72, maxTextW);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(5.4, 1.18, 1);

  disposables.push(texture, material);
  return sprite;
}

function getLabelElevation(kind: TopologyNodeKind): number {
  switch (kind) {
    case "core":
      return 2.35;
    case "server":
      return 2.15;
    case "ups_iot":
      return 1.95;
    case "branch":
      return 1.85;
    case "network":
      return 1.92;
    case "workstation":
    case "service":
    case "storage":
      return 1.82;
    default:
      return 1.65;
  }
}

function getKindDisplayName(kind: TopologyNodeKind, isEs: boolean): string {
  const labels: Record<TopologyNodeKind, { es: string; en: string }> = {
    core: { es: "Núcleo Central", en: "Core Hub" },
    branch: { es: "Sede / Segmento", en: "Branch / Segment" },
    network: { es: "Router / Switch / FW", en: "Router / Switch / FW" },
    server: { es: "Servidor / Rack VM", en: "Server / VM Rack" },
    storage: { es: "NAS / Almacenamiento", en: "NAS / Storage Array" },
    workstation: { es: "Estación / PC", en: "Workstation / PC" },
    pos: { es: "Terminal POS", en: "POS Terminal" },
    printer: { es: "Impresora / Escáner", en: "Printer / Scanner" },
    ups_iot: { es: "UPS / Energía / IoT", en: "UPS / Power / IoT" },
    service: { es: "Servicio de Red / Web", en: "Network / Web Service" },
  };
  return isEs ? labels[kind].es : labels[kind].en;
}

const Topology3DCanvas: React.FC<Topology3DCanvasProps> = ({
  graph,
  theme,
  language,
  selectedNodeId,
  focusRequestId,
  resetCameraNonce,
  showLabels,
  autoRotate,
  onSelectNode,
  onInspectNode,
  onWebGLUnavailable,
}) => {
  const isEs = language !== "en";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<HoveredTooltipState | null>(null);

  const onSelectRef = useRef(onSelectNode);
  const onInspectRef = useRef(onInspectNode);
  const onWebGLUnavailableRef = useRef(onWebGLUnavailable);
  onSelectRef.current = onSelectNode;
  onInspectRef.current = onInspectNode;
  onWebGLUnavailableRef.current = onWebGLUnavailable;

  const engineRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    graphGroup: THREE.Group;
    floorGroup: THREE.Group;
    geos: SharedHardwareGeometries;
    pickables: THREE.Object3D[];
    nodeById: Map<string, TopologyNode>;
    pulsingHalos: Array<{ mesh: THREE.Mesh; phase: number; baseOpacity: number }>;
    sceneDisposables: Array<{ dispose: () => void }>;
    floorDisposables: Array<{ dispose: () => void }>;
    reducedMotion: boolean;
    isVisible: boolean;
    autoRotate: boolean;
    needsContinuousLoop: boolean;
    rafId: number | null;
    targetCamPos: THREE.Vector3 | null;
    targetLookAt: THREE.Vector3 | null;
    defaultCamPos: THREE.Vector3;
    defaultLookAt: THREE.Vector3;
    requestRender: () => void;
    fitCameraToGraph: (immediate: boolean) => void;
    focusOnNode: (nodeId: string, immediate: boolean) => void;
  } | null>(null);

  // 1. Initialize WebGLRenderer, Scene, Camera, OrbitControls, Resize/Visibility observers ONCE
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch (err) {
      onWebGLUnavailableRef.current(
        err instanceof Error ? err.message : "WebGL renderer initialization failed"
      );
      return;
    }

    const palette = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.setAttribute(
      "aria-label",
      isEs
        ? "Árbol 3D interactivo de topología de infraestructura"
        : "Interactive 3D infrastructure topology tree"
    );

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.bg);
    scene.fog = new THREE.FogExp2(palette.fog, 0.0085);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 240);
    const defaultCamPos = new THREE.Vector3(0, 15.5, 24);
    const defaultLookAt = new THREE.Vector3(0, 4.4, 0);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.75;
    controls.minDistance = 6.5;
    controls.maxDistance = 75;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.copy(defaultLookAt);
    controls.update();

    // Clear architectural 3-point studio lighting so hardware faces read sharply
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.82);
    const hemiLight = new THREE.HemisphereLight(0xfffaf0, 0x625f57, 0.58);
    const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.05);
    keyLight.position.set(18, 30, 22);
    const fillLight = new THREE.DirectionalLight(0xe4eaf3, 0.48);
    fillLight.position.set(-20, 14, -14);
    scene.add(ambientLight, hemiLight, keyLight, fillLight);

    const floorGroup = new THREE.Group();
    const graphGroup = new THREE.Group();
    scene.add(floorGroup, graphGroup);

    const geos = createSharedHardwareGeometries();
    const clock = new THREE.Clock();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const engine = {
      scene,
      camera,
      renderer,
      controls,
      graphGroup,
      floorGroup,
      geos,
      pickables: [] as THREE.Object3D[],
      nodeById: new Map<string, TopologyNode>(),
      pulsingHalos: [] as Array<{ mesh: THREE.Mesh; phase: number; baseOpacity: number }>,
      sceneDisposables: [] as Array<{ dispose: () => void }>,
      floorDisposables: [] as Array<{ dispose: () => void }>,
      reducedMotion,
      isVisible: true,
      autoRotate,
      needsContinuousLoop: false,
      rafId: null as number | null,
      targetCamPos: null as THREE.Vector3 | null,
      targetLookAt: null as THREE.Vector3 | null,
      defaultCamPos,
      defaultLookAt,
      requestRender: () => {},
      fitCameraToGraph: () => {},
      focusOnNode: () => {},
    };

    const renderFrame = () => {
      engine.rafId = null;
      if (!engine.isVisible || document.hidden) return;

      const elapsed = clock.getElapsedTime();
      let keepAnimating = false;

      if (engine.autoRotate && !engine.reducedMotion) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.55;
        keepAnimating = true;
      } else {
        controls.autoRotate = false;
      }

      if (engine.targetCamPos && engine.targetLookAt) {
        const alpha = engine.reducedMotion ? 1 : 0.12;
        camera.position.lerp(engine.targetCamPos, alpha);
        controls.target.lerp(engine.targetLookAt, alpha);

        const posDist = camera.position.distanceTo(engine.targetCamPos);
        const tgtDist = controls.target.distanceTo(engine.targetLookAt);
        if (posDist < 0.06 && tgtDist < 0.06) {
          camera.position.copy(engine.targetCamPos);
          controls.target.copy(engine.targetLookAt);
          engine.targetCamPos = null;
          engine.targetLookAt = null;
        } else {
          keepAnimating = true;
        }
      }

      if (!engine.reducedMotion && engine.pulsingHalos.length > 0) {
        for (const item of engine.pulsingHalos) {
          const wave = (Math.sin(elapsed * 2.8 + item.phase) + 1) * 0.5;
          const scale = 1.0 + wave * 0.24;
          item.mesh.scale.set(scale, 1, scale);
          const mat = item.mesh.material as THREE.MeshBasicMaterial;
          mat.opacity = item.baseOpacity * (0.48 + (1 - wave) * 0.52);
        }
        keepAnimating = true;
      }

      const controlsChanged = controls.update();
      if (controlsChanged && controls.enableDamping) {
        keepAnimating = true;
      }

      renderer.render(scene, camera);

      if (keepAnimating || engine.needsContinuousLoop) {
        engine.rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const requestRender = () => {
      if (!engine.isVisible || document.hidden) return;
      if (engine.rafId === null) {
        engine.rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    engine.requestRender = requestRender;

    engine.fitCameraToGraph = (immediate: boolean) => {
      const nodes = Array.from(engine.nodeById.values());
      if (nodes.length === 0) return;

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;

      for (const n of nodes) {
        minX = Math.min(minX, n.position3D.x);
        maxX = Math.max(maxX, n.position3D.x);
        minY = Math.min(minY, n.position3D.y);
        maxY = Math.max(maxY, n.position3D.y);
        minZ = Math.min(minZ, n.position3D.z);
        maxZ = Math.max(maxZ, n.position3D.z);
      }

      const cx = (minX + maxX) / 2;
      const cy = Math.max(2.6, (minY + maxY) / 2);
      const cz = (minZ + maxZ) / 2;
      const spanXZ = Math.max(maxX - minX, maxZ - minZ, 12);
      const spanY = Math.max(maxY - minY, 7);
      const radius = Math.max(spanXZ * 0.64, spanY * 0.92, 12.2);

      const lookAt = new THREE.Vector3(cx, cy, cz);
      const camPos = new THREE.Vector3(cx + radius * 0.48, cy + radius * 0.68, cz + radius * 1.12);
      engine.defaultCamPos.copy(camPos);
      engine.defaultLookAt.copy(lookAt);

      if (immediate || engine.reducedMotion) {
        engine.targetCamPos = null;
        engine.targetLookAt = null;
        camera.position.copy(camPos);
        controls.target.copy(lookAt);
        controls.update();
      } else {
        engine.targetCamPos = camPos;
        engine.targetLookAt = lookAt;
      }
      requestRender();
    };

    engine.focusOnNode = (nodeId: string, immediate: boolean) => {
      const node = engine.nodeById.get(nodeId);
      if (!node) return;
      const radialLen = Math.hypot(node.position3D.x, node.position3D.z);
      const outX = radialLen > 0.5 ? node.position3D.x / radialLen : 0.42;
      const outZ = radialLen > 0.5 ? node.position3D.z / radialLen : 0.91;
      const sideX = -outZ * 0.35;
      const sideZ = outX * 0.35;

      const hasSubtree = node.descendantIds.length > 0;
      const dist = hasSubtree ? 13.8 : 10.6;
      const liftY = hasSubtree ? 6.4 : 4.8;
      const lookY = hasSubtree ? Math.max(1.4, node.position3D.y - 0.8) : node.position3D.y + 0.2;

      const lookAt = new THREE.Vector3(node.position3D.x, lookY, node.position3D.z);
      const camPos = new THREE.Vector3(
        node.position3D.x + (outX + sideX) * dist,
        node.position3D.y + liftY,
        node.position3D.z + (outZ + sideZ) * dist
      );
      if (immediate || engine.reducedMotion) {
        engine.targetCamPos = null;
        engine.targetLookAt = null;
        camera.position.copy(camPos);
        controls.target.copy(lookAt);
        controls.update();
      } else {
        engine.targetCamPos = camPos;
        engine.targetLookAt = lookAt;
      }
      requestRender();
    };

    engineRef.current = engine;

    const handleControlsStart = () => {
      engine.targetCamPos = null;
      engine.targetLookAt = null;
      requestRender();
    };
    const handleControlsChange = () => {
      requestRender();
    };
    controls.addEventListener("start", handleControlsStart);
    controls.addEventListener("change", handleControlsChange);

    const pickNodeAtEvent = (ev: PointerEvent | MouseEvent): TopologyNode | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(engine.pickables, false);
      if (hits.length === 0) return null;
      const nodeId = hits[0].object.userData?.nodeId as string | undefined;
      if (!nodeId) return null;
      return engine.nodeById.get(nodeId) || null;
    };

    let downX = 0;
    let downY = 0;

    const handlePointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      const node = pickNodeAtEvent(ev);
      if (node) {
        renderer.domElement.style.cursor = "pointer";
        const rect = container.getBoundingClientRect();
        const relX = Math.max(12, Math.min(rect.width - 260, ev.clientX - rect.left + 16));
        const relY = Math.max(12, Math.min(rect.height - 132, ev.clientY - rect.top + 16));
        setHovered({ node, x: relX, y: relY });
      } else {
        renderer.domElement.style.cursor = "grab";
        setHovered((prev) => (prev ? null : prev));
      }
    };

    const handlePointerLeave = () => {
      setHovered(null);
      renderer.domElement.style.cursor = "grab";
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved > 6) return;
      const node = pickNodeAtEvent(ev);
      if (node) {
        onSelectRef.current(node);
      } else {
        onSelectRef.current(null);
      }
    };

    const handleDoubleClick = (ev: MouseEvent) => {
      const node = pickNodeAtEvent(ev);
      if (node && !node.isVirtualContainer) {
        onInspectRef.current(node);
      }
    };

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      if (engine.rafId !== null) {
        window.cancelAnimationFrame(engine.rafId);
        engine.rafId = null;
      }
      onWebGLUnavailableRef.current("WebGL context lost");
    };

    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerleave", handlePointerLeave);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);
    renderer.domElement.addEventListener("dblclick", handleDoubleClick);
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 320);
        const h = Math.max(Math.floor(entry.contentRect.height), 360);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        engine.isVisible = Boolean(entry?.isIntersecting);
        if (engine.isVisible) {
          requestRender();
        } else if (engine.rafId !== null) {
          window.cancelAnimationFrame(engine.rafId);
          engine.rafId = null;
        }
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(container);

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (engine.rafId !== null) {
          window.cancelAnimationFrame(engine.rafId);
          engine.rafId = null;
        }
      } else {
        requestRender();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (engine.rafId !== null) {
        window.cancelAnimationFrame(engine.rafId);
        engine.rafId = null;
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      controls.removeEventListener("start", handleControlsStart);
      controls.removeEventListener("change", handleControlsChange);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerleave", handlePointerLeave);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      renderer.domElement.removeEventListener("dblclick", handleDoubleClick);
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);

      engine.sceneDisposables.forEach((d) => d.dispose());
      engine.floorDisposables.forEach((d) => d.dispose());
      disposeSharedHardwareGeometries(geos);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Rebuild Architectural Floor + Theme Atmosphere
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const palette = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
    engine.scene.background = new THREE.Color(palette.bg);
    engine.scene.fog = new THREE.FogExp2(palette.fog, 0.0085);

    engine.floorGroup.clear();
    engine.floorDisposables.forEach((d) => d.dispose());
    engine.floorDisposables = [];

    const ringRadii = [5.4, 10.6, 15.2, 20.0];
    ringRadii.forEach((r, idx) => {
      const segs = 72;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(theta) * r, 0, Math.sin(theta) * r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: idx % 2 === 0 ? palette.floorRingMajor : palette.floorRingMinor,
        transparent: true,
        opacity: idx % 2 === 0 ? 0.62 : 0.42,
      });
      engine.floorGroup.add(new THREE.Line(geo, mat));
      engine.floorDisposables.push(geo, mat);
    });

    const axisCount = 8;
    const axisPoints: THREE.Vector3[] = [];
    for (let i = 0; i < axisCount; i++) {
      const a = (i / axisCount) * Math.PI * 2;
      axisPoints.push(
        new THREE.Vector3(Math.cos(a) * 1.4, 0, Math.sin(a) * 1.4),
        new THREE.Vector3(Math.cos(a) * 21, 0, Math.sin(a) * 21)
      );
    }
    const axisGeo = new THREE.BufferGeometry().setFromPoints(axisPoints);
    const axisMat = new THREE.LineBasicMaterial({
      color: palette.floorAxis,
      transparent: true,
      opacity: 0.36,
    });
    engine.floorGroup.add(new THREE.LineSegments(axisGeo, axisMat));
    engine.floorDisposables.push(axisGeo, axisMat);

    engine.requestRender();
  }, [theme]);

  // 3. Rebuild 3D Hardware Models, Curved Canopy Edges & High-Contrast Labels
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const palette = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;

    engine.graphGroup.clear();
    engine.sceneDisposables.forEach((d) => d.dispose());
    engine.sceneDisposables = [];
    engine.pickables = [];
    engine.nodeById.clear();
    engine.pulsingHalos = [];

    const selectedNode = selectedNodeId
      ? graph.nodes.find((n) => n.id === selectedNodeId) || null
      : null;
    const selectedBlastSet = new Set<string>(
      selectedNode ? [selectedNode.id, ...selectedNode.descendantIds] : []
    );

    for (const node of graph.nodes) {
      engine.nodeById.set(node.id, node);
    }

    // Shared invisible hit-proxy material (1 material for all pickable proxies)
    const hitProxyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    engine.sceneDisposables.push(hitProxyMat);

    // Curved 3D canopy edges
    for (const edge of graph.edges) {
      const src = engine.nodeById.get(edge.sourceId);
      const tgt = engine.nodeById.get(edge.targetId);
      if (!src || !tgt) continue;

      const p0 = new THREE.Vector3(src.position3D.x, src.position3D.y - 0.55, src.position3D.z);
      const p3 = new THREE.Vector3(tgt.position3D.x, tgt.position3D.y + 0.35, tgt.position3D.z);
      const dy = p0.y - p3.y;
      const p1 = new THREE.Vector3(p0.x, p0.y - dy * 0.44, p0.z);
      const p2 = new THREE.Vector3(p3.x, p3.y + dy * 0.44, p3.z);

      const curve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
      const isSelectedPath =
        selectedNode !== null &&
        selectedBlastSet.has(edge.sourceId) &&
        selectedBlastSet.has(edge.targetId);
      const isActiveBlast = edge.isCascadeImpacted;
      const isDimmed = selectedNode !== null && !isSelectedPath && !isActiveBlast;

      if (isActiveBlast || isSelectedPath) {
        const tubeGeo = new THREE.TubeGeometry(
          curve,
          24,
          isActiveBlast ? 0.088 : 0.072,
          8,
          false
        );
        const tubeMat = new THREE.MeshStandardMaterial({
          color: isActiveBlast ? palette.edgeBlast : palette.edgePreview,
          roughness: 0.42,
          metalness: 0.1,
          transparent: true,
          opacity: 0.95,
        });
        engine.graphGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
        engine.sceneDisposables.push(tubeGeo, tubeMat);
      } else {
        const tubeGeo = new THREE.TubeGeometry(curve, 18, 0.036, 6, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: palette.edgeNormal,
          transparent: true,
          opacity: isDimmed ? 0.18 : 0.62,
        });
        engine.graphGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
        engine.sceneDisposables.push(tubeGeo, tubeMat);
      }
    }

    // Build sculpted 3D hardware groups
    const dropLinePoints: THREE.Vector3[] = [];
    const shouldRenderAllLabels = showLabels && graph.nodes.length <= 34;

    for (let i = 0; i < graph.nodes.length; i++) {
      const node = graph.nodes[i];
      const isSelected = node.id === selectedNodeId;
      const isInBlastPreview = selectedNode !== null && selectedBlastSet.has(node.id);
      const isDimmed = selectedNode !== null && !isInBlastPreview && !node.cascadeImpacted;
      const statusHex = palette.statusColors[node.status] ?? palette.statusColors.up;
      const mats = createHardwareMaterialBundle({
        kind: node.kind,
        hardwareModel: node.hardwareModel,
        status: node.status,
        palette,
        isSelected,
        cascadeImpacted: node.cascadeImpacted,
        isDimmed,
      });
      engine.sceneDisposables.push({ dispose: () => disposeHardwareMaterialBundle(mats) });

      const hwGroup = buildHardwareMeshGroup(node.kind, engine.geos, mats, node.hardwareModel);
      if (node.depth >= 2 && (Math.abs(node.position3D.x) > 0.1 || Math.abs(node.position3D.z) > 0.1)) {
        hwGroup.rotation.y = Math.atan2(node.position3D.x, node.position3D.z);
      } else if (node.kind === "core") {
        hwGroup.rotation.y = 0.35;
      }
      hwGroup.position.set(node.position3D.x, node.position3D.y, node.position3D.z);
      const scaleFactor = isSelected ? 1.24 : node.kind === "core" ? 1.12 : 1.05;
      hwGroup.scale.setScalar(scaleFactor);
      engine.graphGroup.add(hwGroup);

      // Generous invisible raycast hit proxy around the hardware model
      const hitMesh = new THREE.Mesh(engine.geos.hitSphere, hitProxyMat);
      hitMesh.position.set(node.position3D.x, node.position3D.y + 0.1, node.position3D.z);
      hitMesh.scale.setScalar(scaleFactor);
      hitMesh.userData = { nodeId: node.id };
      engine.graphGroup.add(hitMesh);
      engine.pickables.push(hitMesh);

      // Crisp Status Pedestal Ring
      const haloColor = node.cascadeImpacted ? palette.edgeBlast : statusHex;
      const haloOpacity = isSelected
        ? 0.96
        : isDimmed
          ? 0.14
          : node.status === "down"
            ? 0.86
            : 0.56;
      const haloMat = new THREE.MeshBasicMaterial({
        color: haloColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: haloOpacity,
      });
      const halo = new THREE.Mesh(engine.geos.halo, haloMat);
      halo.position.set(node.position3D.x, node.position3D.y - 0.94, node.position3D.z);
      if (node.kind === "core") halo.scale.setScalar(1.26);
      else if (node.kind === "branch") halo.scale.setScalar(1.16);
      else if (isSelected) halo.scale.setScalar(1.22);
      engine.graphGroup.add(halo);
      engine.sceneDisposables.push(haloMat);

      if ((node.status === "down" || node.cascadeImpacted || isSelected) && !node.isVirtualContainer) {
        engine.pulsingHalos.push({
          mesh: halo,
          phase: i * 0.65,
          baseOpacity: Math.max(0.55, haloOpacity),
        });
      }

      // Vertical architectural drop hairline to floor
      if (node.depth >= 1) {
        dropLinePoints.push(
          new THREE.Vector3(node.position3D.x, node.position3D.y - 0.94, node.position3D.z),
          new THREE.Vector3(node.position3D.x, 0.02, node.position3D.z)
        );
        const dotMat = new THREE.MeshBasicMaterial({
          color: node.cascadeImpacted || node.status === "down" ? palette.edgeBlast : palette.dropLine,
          transparent: true,
          opacity: isDimmed ? 0.15 : 0.72,
        });
        const floorDot = new THREE.Mesh(engine.geos.floorDot, dotMat);
        floorDot.position.set(node.position3D.x, 0.02, node.position3D.z);
        engine.graphGroup.add(floorDot);
        engine.sceneDisposables.push(dotMat);
      }

      // High-contrast label pill with embedded vector device icon
      const showThisLabel =
        showLabels &&
        (shouldRenderAllLabels ||
          node.depth <= 1 ||
          isSelected ||
          node.status === "down" ||
          isInBlastPreview);

      if (showThisLabel && !isDimmed) {
        const sprite = createLabelSprite(node, palette, haloColor, engine.sceneDisposables);
        sprite.position.set(
          node.position3D.x,
          node.position3D.y + getLabelElevation(node.kind),
          node.position3D.z
        );
        engine.graphGroup.add(sprite);
      }
    }

    if (dropLinePoints.length > 0) {
      const dropGeo = new THREE.BufferGeometry().setFromPoints(dropLinePoints);
      const dropMat = new THREE.LineBasicMaterial({
        color: palette.dropLine,
        transparent: true,
        opacity: 0.38,
      });
      engine.graphGroup.add(new THREE.LineSegments(dropGeo, dropMat));
      engine.sceneDisposables.push(dropGeo, dropMat);
    }

    engine.needsContinuousLoop =
      !engine.reducedMotion && (engine.pulsingHalos.length > 0 || engine.autoRotate);

    engine.requestRender();
  }, [graph, theme, selectedNodeId, showLabels]);

  // 4. Auto-fit camera on initial graph load or when switching Demo <-> Live
  const hasFittedOnceRef = useRef(false);
  const lastModeRef = useRef<boolean | null>(null);
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || graph.nodes.length === 0) return;
    if (!hasFittedOnceRef.current || lastModeRef.current !== graph.isDemo) {
      const immediate = !hasFittedOnceRef.current;
      hasFittedOnceRef.current = true;
      lastModeRef.current = graph.isDemo;
      engine.fitCameraToGraph(immediate);
    }
  }, [graph.nodes.length, graph.isDemo]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || resetCameraNonce === 0) return;
    engine.fitCameraToGraph(false);
  }, [resetCameraNonce]);

  // 5. Focus camera on requested node
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !focusRequestId?.nodeId) return;
    engine.focusOnNode(focusRequestId.nodeId, false);
  }, [focusRequestId]);

  // 6. Sync autoRotate toggle
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.autoRotate = autoRotate;
    engine.needsContinuousLoop =
      !engine.reducedMotion && (engine.pulsingHalos.length > 0 || autoRotate);
    engine.requestRender();
  }, [autoRotate]);

  return (
    <div ref={containerRef} className="relative w-full h-full select-none overflow-hidden">
      {hovered && (
        <div
          className="pointer-events-none absolute z-20 w-64 rounded-sm border border-border bg-card/95 px-3 py-2.5 text-xs shadow-sm backdrop-blur-sm"
          style={{ left: hovered.x, top: hovered.y }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold text-foreground truncate">{hovered.node.label}</div>
              <div className="text-[11px] text-muted-foreground truncate">
                {hovered.node.hardwareLabel || getKindDisplayName(hovered.node.kind, isEs)}
              </div>
            </div>
            <span
              className={`shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${
                getHealthBadge(hovered.node.status, language).pill
              }`}
            >
              {getHealthBadge(hovered.node.status, language).text}
            </span>
          </div>

          <div className="mt-2 space-y-1 border-t border-border/70 pt-1.5 font-mono text-[11px] text-muted-foreground">
            {hovered.node.ipOrHost && (
              <div className="truncate">
                {isEs ? "Destino:" : "Target:"} {hovered.node.ipOrHost}
              </div>
            )}
            {hovered.node.cpuPct > 0 && (
              <div>
                CPU {hovered.node.cpuPct}% · RAM {hovered.node.ramPct}%
              </div>
            )}
            {hovered.node.responseMs > 0 && (
              <div>
                {isEs ? "Latencia:" : "Latency:"} {hovered.node.responseMs} ms
              </div>
            )}
            {hovered.node.descendantIds.length > 0 && (
              <div className="text-foreground font-sans">
                {isEs
                  ? `Radio de impacto: ${hovered.node.descendantIds.length} nodo(s) dependiente(s)`
                  : `Blast radius: ${hovered.node.descendantIds.length} downstream node(s)`}
              </div>
            )}
            {hovered.node.cascadeImpacted && (
              <div className="text-red-700 dark:text-red-300 font-sans font-medium">
                {isEs ? "Impactado por caída aguas arriba" : "Impacted by upstream outage"}
              </div>
            )}
          </div>

          {!hovered.node.isVirtualContainer && (
            <div className="mt-1.5 text-[10px] text-muted-foreground">
              {isEs
                ? "Clic: seleccionar · Doble clic: Inspección Profunda"
                : "Click: select · Double-click: Closer Look"}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Topology3DCanvas;
