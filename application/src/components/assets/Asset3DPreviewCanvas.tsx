import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { AssetCategory, EffectiveHealth } from "@/services/assetService";
import { HardwareModelId } from "@/services/hardwareCatalog";
import {
  HARDWARE_DARK_PALETTE,
  HARDWARE_LIGHT_PALETTE,
  SharedHardwareGeometries,
  buildHardwareMeshGroup,
  createHardwareMaterialBundle,
  createSharedHardwareGeometries,
  disposeHardwareMaterialBundle,
  disposeSharedHardwareGeometries,
} from "@/components/topology/hardwareModels3D";

export interface Asset3DPreviewCanvasProps {
  category: AssetCategory;
  hardwareModel?: HardwareModelId;
  status: EffectiveHealth;
  theme: "light" | "dark";
  autoRotate: boolean;
  resetNonce: number;
  label: string;
  onWebGLUnavailable: () => void;
}

const Asset3DPreviewCanvas: React.FC<Asset3DPreviewCanvasProps> = ({
  category,
  hardwareModel,
  status,
  theme,
  autoRotate,
  resetNonce,
  label,
  onWebGLUnavailable,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onUnavailableRef = useRef(onWebGLUnavailable);
  onUnavailableRef.current = onWebGLUnavailable;

  const engineRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    modelAnchor: THREE.Group;
    stageGroup: THREE.Group;
    geos: SharedHardwareGeometries;
    stageDisposables: Array<{ dispose: () => void }>;
    modelDisposables: Array<{ dispose: () => void }>;
    haloMesh: THREE.Mesh | null;
    reducedMotion: boolean;
    isVisible: boolean;
    autoRotate: boolean;
    status: EffectiveHealth;
    rafId: number | null;
    requestRender: () => void;
    resetView: () => void;
  } | null>(null);

  // 1. Mount lightweight single-asset Three.js turntable stage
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
    } catch {
      onUnavailableRef.current();
      return;
    }

    const palette = theme === "dark" ? HARDWARE_DARK_PALETTE : HARDWARE_LIGHT_PALETTE;
    const width = Math.max(container.clientWidth, 240);
    const height = Math.max(container.clientHeight, 200);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.cursor = "grab";
    renderer.domElement.setAttribute("aria-label", label);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(palette.bg);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
    const defaultPos = new THREE.Vector3(3.35, 2.45, 4.45);
    const defaultTarget = new THREE.Vector3(0, 0.0, 0);
    camera.position.copy(defaultPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.8;
    controls.maxDistance = 9.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.copy(defaultTarget);
    controls.update();

    const ambient = new THREE.AmbientLight(0xffffff, 0.86);
    const hemi = new THREE.HemisphereLight(0xfffaf0, 0x5c5952, 0.56);
    const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.15);
    keyLight.position.set(5.5, 8.5, 6.5);
    const rimLight = new THREE.DirectionalLight(0xdbe3ee, 0.55);
    rimLight.position.set(-6, 4.5, -5.5);
    scene.add(ambient, hemi, keyLight, rimLight);

    const stageGroup = new THREE.Group();
    const modelAnchor = new THREE.Group();
    scene.add(stageGroup, modelAnchor);

    const geos = createSharedHardwareGeometries();
    const clock = new THREE.Clock();

    const engine = {
      scene,
      camera,
      renderer,
      controls,
      modelAnchor,
      stageGroup,
      geos,
      stageDisposables: [] as Array<{ dispose: () => void }>,
      modelDisposables: [] as Array<{ dispose: () => void }>,
      haloMesh: null as THREE.Mesh | null,
      reducedMotion,
      isVisible: true,
      autoRotate,
      status,
      rafId: null as number | null,
      requestRender: () => {},
      resetView: () => {},
    };

    const renderFrame = () => {
      engine.rafId = null;
      if (!engine.isVisible || document.hidden) return;

      const elapsed = clock.getElapsedTime();
      let keepAnimating = false;

      if (engine.autoRotate && !engine.reducedMotion) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = 1.65;
        keepAnimating = true;
      } else {
        controls.autoRotate = false;
      }

      if (engine.haloMesh && !engine.reducedMotion && engine.status === "down") {
        const wave = (Math.sin(elapsed * 3.0) + 1) * 0.5;
        const s = 1.0 + wave * 0.16;
        engine.haloMesh.scale.set(s, 1, s);
        const mat = engine.haloMesh.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.45 + (1 - wave) * 0.45;
        keepAnimating = true;
      }

      const moved = controls.update();
      if (moved && controls.enableDamping) {
        keepAnimating = true;
      }

      renderer.render(scene, camera);

      if (keepAnimating) {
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
    engine.resetView = () => {
      camera.position.copy(defaultPos);
      controls.target.copy(defaultTarget);
      controls.update();
      requestRender();
    };
    engineRef.current = engine;

    const onControlsChange = () => requestRender();
    controls.addEventListener("change", onControlsChange);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      if (engine.rafId !== null) {
        window.cancelAnimationFrame(engine.rafId);
        engine.rafId = null;
      }
      onUnavailableRef.current();
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 220);
        const h = Math.max(Math.floor(entry.contentRect.height), 180);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        engine.isVisible = Boolean(entries[0]?.isIntersecting);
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

    const onVisibility = () => {
      if (document.hidden) {
        if (engine.rafId !== null) {
          window.cancelAnimationFrame(engine.rafId);
          engine.rafId = null;
        }
      } else {
        requestRender();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (engine.rafId !== null) {
        window.cancelAnimationFrame(engine.rafId);
        engine.rafId = null;
      }
      document.removeEventListener("visibilitychange", onVisibility);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      controls.removeEventListener("change", onControlsChange);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      engine.stageDisposables.forEach((d) => d.dispose());
      engine.modelDisposables.forEach((d) => d.dispose());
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

  // 2. Rebuild studio turntable rings on theme change
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const palette = theme === "dark" ? HARDWARE_DARK_PALETTE : HARDWARE_LIGHT_PALETTE;
    engine.scene.background = new THREE.Color(palette.bg);

    engine.stageGroup.clear();
    engine.stageDisposables.forEach((d) => d.dispose());
    engine.stageDisposables = [];

    [1.65, 2.35].forEach((r, idx) => {
      const pts: THREE.Vector3[] = [];
      const segs = 64;
      for (let i = 0; i <= segs; i++) {
        const t = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(t) * r, -1.04, Math.sin(t) * r));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: idx === 0 ? palette.floorRingMajor : palette.floorRingMinor,
        transparent: true,
        opacity: idx === 0 ? 0.65 : 0.42,
      });
      engine.stageGroup.add(new THREE.Line(geo, mat));
      engine.stageDisposables.push(geo, mat);
    });

    const axisPts: THREE.Vector3[] = [
      new THREE.Vector3(-2.5, -1.04, 0),
      new THREE.Vector3(2.5, -1.04, 0),
      new THREE.Vector3(0, -1.04, -2.5),
      new THREE.Vector3(0, -1.04, 2.5),
    ];
    const axisGeo = new THREE.BufferGeometry().setFromPoints(axisPts);
    const axisMat = new THREE.LineBasicMaterial({
      color: palette.floorAxis,
      transparent: true,
      opacity: 0.35,
    });
    engine.stageGroup.add(new THREE.LineSegments(axisGeo, axisMat));
    engine.stageDisposables.push(axisGeo, axisMat);

    engine.requestRender();
  }, [theme]);

  // 3. Rebuild sculpted hardware mesh whenever category, status, or theme changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const palette = theme === "dark" ? HARDWARE_DARK_PALETTE : HARDWARE_LIGHT_PALETTE;

    engine.modelAnchor.clear();
    engine.modelDisposables.forEach((d) => d.dispose());
    engine.modelDisposables = [];
    engine.haloMesh = null;
    engine.status = status;

    const mats = createHardwareMaterialBundle({
      kind: category,
      hardwareModel,
      status,
      palette,
    });
    engine.modelDisposables.push({ dispose: () => disposeHardwareMaterialBundle(mats) });

    const hwGroup = buildHardwareMeshGroup(category, engine.geos, mats, hardwareModel);
    hwGroup.scale.setScalar(1.16);
    engine.modelAnchor.add(hwGroup);

    const statusHex = palette.statusColors[status] ?? palette.statusColors.up;
    const haloMat = new THREE.MeshBasicMaterial({
      color: statusHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: status === "down" ? 0.88 : 0.62,
    });
    const halo = new THREE.Mesh(engine.geos.halo, haloMat);
    halo.position.y = -1.02;
    halo.scale.setScalar(1.1);
    engine.modelAnchor.add(halo);
    engine.haloMesh = halo;
    engine.modelDisposables.push(haloMat);

    engine.requestRender();
  }, [category, hardwareModel, status, theme]);

  // 4. Sync autoRotate & camera reset
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.autoRotate = autoRotate;
    engine.requestRender();
  }, [autoRotate]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || resetNonce === 0) return;
    engine.resetView();
  }, [resetNonce]);

  return <div ref={containerRef} className="w-full h-full select-none overflow-hidden" />;
};

export default Asset3DPreviewCanvas;
