import * as THREE from "three";
import { EffectiveHealth } from "@/services/assetService";
import { HardwareModelId } from "@/services/hardwareCatalog";
import { TopologyNodeKind } from "@/services/topologyBuilder";

export interface HardwareThemePalette {
  bg: number;
  fog: number;
  floorRingMajor: number;
  floorRingMinor: number;
  floorAxis: number;
  dropLine: number;
  edgeNormal: number;
  edgeBlast: number;
  edgePreview: number;
  coreFill: number;
  branchFill: number;
  trimDark: number;
  trimLight: number;
  screenGlow: number;
  paperColor: number;
  labelBg: string;
  labelBorder: string;
  labelText: string;
  labelSubText: string;
  labelShadow: string;
  statusColors: Record<EffectiveHealth, number>;
}

export const HARDWARE_LIGHT_PALETTE: HardwareThemePalette = {
  bg: 0xf4f2ec,
  fog: 0xf4f2ec,
  floorRingMajor: 0xbdb5a7,
  floorRingMinor: 0xd6cfc3,
  floorAxis: 0xc9c2b5,
  dropLine: 0xb9b1a3,
  edgeNormal: 0x6f6b60,
  edgeBlast: 0xb84740,
  edgePreview: 0xc28538,
  coreFill: 0x2f2f27,
  branchFill: 0x57564c,
  trimDark: 0x1f201c,
  trimLight: 0xe6e3dc,
  screenGlow: 0xdfe8e2,
  paperColor: 0xfdfdfb,
  labelBg: "rgba(255, 255, 253, 0.96)",
  labelBorder: "rgba(57, 57, 47, 0.36)",
  labelText: "#23231C",
  labelSubText: "#625C56",
  labelShadow: "rgba(35, 35, 28, 0.14)",
  statusColors: {
    up: 0x457b55,
    low: 0xc48231,
    down: 0xb84740,
    paused: 0x76706c,
  },
};

export const HARDWARE_DARK_PALETTE: HardwareThemePalette = {
  bg: 0x1d1d18,
  fog: 0x1d1d18,
  floorRingMajor: 0x4a4a3f,
  floorRingMinor: 0x35352c,
  floorAxis: 0x3c3c32,
  dropLine: 0x525246,
  edgeNormal: 0x8d897c,
  edgeBlast: 0xe0645c,
  edgePreview: 0xe6ad5c,
  coreFill: 0xded9cb,
  branchFill: 0x918c7f,
  trimDark: 0x171814,
  trimLight: 0xdcd9d1,
  screenGlow: 0x364a3e,
  paperColor: 0xf4f1ea,
  labelBg: "rgba(34, 34, 27, 0.96)",
  labelBorder: "rgba(220, 206, 193, 0.36)",
  labelText: "#FAF9F5",
  labelSubText: "#B9B2AB",
  labelShadow: "rgba(0, 0, 0, 0.42)",
  statusColors: {
    up: 0x67a377,
    low: 0xdda24f,
    down: 0xe0645c,
    paused: 0x968f8b,
  },
};

export interface SharedHardwareGeometries {
  hitSphere: THREE.SphereGeometry;
  halo: THREE.RingGeometry;
  floorDot: THREE.CircleGeometry;
  unitBox: THREE.BoxGeometry;
  unitCyl: THREE.CylinderGeometry;
  unitSphere: THREE.SphereGeometry;

  coreBase: THREE.CylinderGeometry;
  coreTower: THREE.CylinderGeometry;
  coreCap: THREE.ConeGeometry;
  coreRing: THREE.TorusGeometry;

  branchBase: THREE.CylinderGeometry;
  unifiDome: THREE.CylinderGeometry;
  unifiRing: THREE.TorusGeometry;
  serviceGlobe: THREE.SphereGeometry;
  serviceRing: THREE.TorusGeometry;
  cctvLens: THREE.CylinderGeometry;
}

export function createSharedHardwareGeometries(): SharedHardwareGeometries {
  const halo = new THREE.RingGeometry(1.22, 1.46, 32);
  halo.rotateX(-Math.PI / 2);

  const floorDot = new THREE.CircleGeometry(0.24, 18);
  floorDot.rotateX(-Math.PI / 2);

  const coreRing = new THREE.TorusGeometry(1.62, 0.045, 10, 48);
  coreRing.rotateX(Math.PI / 2.7);

  const unifiRing = new THREE.TorusGeometry(0.36, 0.045, 10, 32);
  unifiRing.rotateX(Math.PI / 2);

  const serviceRing = new THREE.TorusGeometry(1.06, 0.05, 10, 36);

  const cctvLens = new THREE.CylinderGeometry(0.34, 0.34, 0.14, 18);
  cctvLens.rotateX(Math.PI / 2);

  return {
    hitSphere: new THREE.SphereGeometry(1.55, 12, 10),
    halo,
    floorDot,
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    unitCyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
    unitSphere: new THREE.SphereGeometry(0.5, 12, 10),

    coreBase: new THREE.CylinderGeometry(1.22, 1.38, 0.34, 6),
    coreTower: new THREE.CylinderGeometry(0.84, 0.94, 1.52, 6),
    coreCap: new THREE.ConeGeometry(0.84, 0.44, 6),
    coreRing,

    branchBase: new THREE.CylinderGeometry(1.24, 1.38, 0.28, 6),
    unifiDome: new THREE.CylinderGeometry(0.92, 1.12, 0.26, 28),
    unifiRing,
    serviceGlobe: new THREE.SphereGeometry(0.78, 20, 16),
    serviceRing,
    cctvLens,
  };
}

export function disposeSharedHardwareGeometries(g: SharedHardwareGeometries): void {
  Object.values(g).forEach((geo) => geo.dispose());
}

export interface HardwareMaterialBundle {
  chassisMat: THREE.MeshStandardMaterial;
  secondaryMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  darkTrimMat: THREE.MeshStandardMaterial;
  metalMat: THREE.MeshStandardMaterial;
  ledMat: THREE.MeshBasicMaterial;
  screenMat: THREE.MeshStandardMaterial;
  paperMat: THREE.MeshStandardMaterial;
}

interface VendorVisualProfile {
  chassis: number;
  secondary: number;
  accent: number;
  metalness: number;
  roughness: number;
}

function getVendorProfile(
  kind: TopologyNodeKind,
  modelId: HardwareModelId | undefined,
  palette: HardwareThemePalette,
  status: EffectiveHealth
): VendorVisualProfile {
  if (kind === "core") {
    return {
      chassis: palette.coreFill,
      secondary: palette.trimDark,
      accent: palette.statusColors[status],
      metalness: 0.22,
      roughness: 0.36,
    };
  }
  if (kind === "branch") {
    return {
      chassis: palette.branchFill,
      secondary: palette.trimDark,
      accent: palette.statusColors[status],
      metalness: 0.12,
      roughness: 0.46,
    };
  }
  if (kind === "service") {
    return {
      chassis: palette.statusColors[status],
      secondary: palette.trimLight,
      accent: palette.statusColors[status],
      metalness: 0.16,
      roughness: 0.35,
    };
  }

  switch (modelId) {
    case "cisco_catalyst":
      // Cisco Catalyst: enterprise slate-gray metallic 1U rack switch + Cisco teal accent
      return { chassis: 0x3b4248, secondary: 0x22272c, accent: 0x049fd9, metalness: 0.36, roughness: 0.38 };
    case "fortinet_fortigate":
      // Fortinet FortiGate: light brushed silver/white appliance + iconic crimson stripe
      return { chassis: 0xe6e7e9, secondary: 0x282b30, accent: 0xd93829, metalness: 0.28, roughness: 0.34 };
    case "tplink_archer":
      // TP-Link Archer: sleek matte obsidian black desktop router + signature teal-cyan accent
      return { chassis: 0x23262b, secondary: 0x15171b, accent: 0x1aa6b7, metalness: 0.2, roughness: 0.32 };
    case "ubiquiti_unifi":
      // Ubiquiti UniFi: crisp matte pure-white AP disc + glowing UniFi/status LED ring
      return { chassis: 0xf4f5f7, secondary: 0xd8dce0, accent: 0x1f82e6, metalness: 0.08, roughness: 0.32 };
    case "mikrotik_routerboard":
      // MikroTik CCR/RB: crisp industrial matte-white housing + dark front fascia + blue LCD
      return { chassis: 0xdedfe2, secondary: 0x2a2d33, accent: 0x2d78c4, metalness: 0.24, roughness: 0.4 };
    case "paloalto_firewall":
      // Palo Alto PA-Series: dark gunmetal 1U appliance + burnt orange accent stripe
      return { chassis: 0x2f3338, secondary: 0x1b1e22, accent: 0xe8612c, metalness: 0.32, roughness: 0.38 };
    case "dell_poweredge":
      // Dell PowerEdge 2U: dark body + silver perforated bezel + Dell blue tag
      return { chassis: 0x2a2d31, secondary: 0xc2c6cc, accent: 0x007db8, metalness: 0.38, roughness: 0.36 };
    case "hpe_proliant":
      // HPE ProLiant 2U: dark graphite rack + signature HPE emerald bar
      return { chassis: 0x26292d, secondary: 0x3f444b, accent: 0x01a982, metalness: 0.36, roughness: 0.38 };
    case "lenovo_thinksystem":
      // Lenovo ThinkSystem: matte black server tower + crimson corner accent
      return { chassis: 0x232428, secondary: 0x35383e, accent: 0xe2231a, metalness: 0.28, roughness: 0.42 };
    case "synology_ds":
      // Synology DiskStation: iconic matte charcoal-black 4-bay cube
      return { chassis: 0x242629, secondary: 0x17181b, accent: 0x67a377, metalness: 0.16, roughness: 0.44 };
    case "qnap_ts":
      // QNAP Turbo NAS: two-tone graphite + anodized silver-champagne side fascia
      return { chassis: 0x2e3136, secondary: 0xc4b9a3, accent: 0x2e8bc0, metalness: 0.3, roughness: 0.38 };
    case "dell_optiplex":
      // Dell OptiPlex / HP EliteDesk: matte charcoal monitor + SFF tower + aluminum stand
      return { chassis: 0x2d3035, secondary: 0xb6bbc2, accent: 0x007db8, metalness: 0.22, roughness: 0.4 };
    case "thinkpad_laptop":
      // Lenovo ThinkPad: matte carbon-black clamshell + iconic red TrackPoint
      return { chassis: 0x222428, secondary: 0x34373d, accent: 0xd92b2b, metalness: 0.18, roughness: 0.42 };
    case "imac_allinone":
      // Apple iMac: brushed silver anodized aluminum
      return { chassis: 0xd8dce0, secondary: 0x1e2024, accent: 0x5c8967, metalness: 0.46, roughness: 0.26 };
    case "elo_pos":
      // Elo / NCR POS: matte dark retail kiosk + chrome accent
      return { chassis: 0x272a2e, secondary: 0x454950, accent: 0x457b55, metalness: 0.2, roughness: 0.38 };
    case "verifone_terminal":
      // Verifone / Ingenico: dark graphite payment terminal + metallic cradle
      return { chassis: 0x25282e, secondary: 0x8f959e, accent: 0x2b82c9, metalness: 0.22, roughness: 0.36 };
    case "hp_laserjet":
      // HP LaserJet: crisp off-white enterprise shell + dark charcoal paper bays
      return { chassis: 0xeceae4, secondary: 0x35383d, accent: 0x0096d6, metalness: 0.1, roughness: 0.46 };
    case "zebra_label":
      // Zebra ZD421: light gray/white clamshell + dark charcoal top lid + yellow feed accent
      return { chassis: 0xd9dad6, secondary: 0x303338, accent: 0xd9a11e, metalness: 0.1, roughness: 0.45 };
    case "apc_smartups":
      // APC Smart-UPS: matte obsidian tower + backlit blue-slate LCD + status load bar
      return { chassis: 0x202225, secondary: 0x35383e, accent: 0x2d8a4e, metalness: 0.2, roughness: 0.42 };
    case "hikvision_cctv":
      // Hikvision / Axis CCTV: matte pearl-white bullet body + dark glass optical barrel
      return { chassis: 0xf0efe9, secondary: 0x202226, accent: 0xd93829, metalness: 0.15, roughness: 0.35 };
    default:
      return {
        chassis: palette.statusColors[status],
        secondary: palette.trimDark,
        accent: palette.statusColors[status],
        metalness: 0.18,
        roughness: 0.4,
      };
  }
}

export function createHardwareMaterialBundle(options: {
  kind: TopologyNodeKind;
  hardwareModel?: HardwareModelId;
  status: EffectiveHealth;
  palette: HardwareThemePalette;
  isSelected?: boolean;
  cascadeImpacted?: boolean;
  isDimmed?: boolean;
}): HardwareMaterialBundle {
  const {
    kind,
    hardwareModel,
    status,
    palette,
    isSelected = false,
    cascadeImpacted = false,
    isDimmed = false,
  } = options;
  const alpha = isDimmed ? 0.28 : 1.0;
  const statusHex = palette.statusColors[status] ?? palette.statusColors.up;
  const ledColor = cascadeImpacted ? palette.edgeBlast : statusHex;
  const profile = getVendorProfile(kind, hardwareModel, palette, status);

  // Subtle alert emissive when DOWN or cascade-impacted so outages stand out even on realistic vendor colors
  const alertEmissive =
    status === "down"
      ? palette.statusColors.down
      : cascadeImpacted
        ? palette.edgeBlast
        : isSelected
          ? statusHex
          : 0x000000;
  const alertIntensity =
    status === "down" ? 0.34 : cascadeImpacted ? 0.24 : isSelected ? 0.16 : 0;

  const chassisMat = new THREE.MeshStandardMaterial({
    color: profile.chassis,
    roughness: profile.roughness,
    metalness: profile.metalness,
    emissive: new THREE.Color(alertEmissive),
    emissiveIntensity: alertIntensity,
    transparent: isDimmed,
    opacity: alpha,
  });

  const secondaryMat = new THREE.MeshStandardMaterial({
    color: profile.secondary,
    roughness: 0.42,
    metalness: 0.28,
    emissive: new THREE.Color(alertEmissive),
    emissiveIntensity: alertIntensity * 0.5,
    transparent: isDimmed,
    opacity: alpha,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: profile.accent,
    roughness: 0.35,
    metalness: 0.18,
    transparent: isDimmed,
    opacity: alpha,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: palette.trimDark,
    roughness: 0.52,
    metalness: 0.18,
    transparent: isDimmed,
    opacity: alpha,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xc2c5cb,
    roughness: 0.3,
    metalness: 0.62,
    transparent: isDimmed,
    opacity: alpha,
  });

  const ledMat = new THREE.MeshBasicMaterial({
    color: ledColor,
    transparent: isDimmed,
    opacity: isDimmed ? 0.25 : 0.98,
  });

  const screenMat = new THREE.MeshStandardMaterial({
    color: palette.screenGlow,
    emissive: new THREE.Color(ledColor),
    emissiveIntensity: isDimmed ? 0.05 : 0.34,
    roughness: 0.18,
    metalness: 0.05,
    transparent: isDimmed,
    opacity: alpha,
  });

  const paperMat = new THREE.MeshStandardMaterial({
    color: palette.paperColor,
    roughness: 0.72,
    metalness: 0.0,
    transparent: isDimmed,
    opacity: alpha,
  });

  return {
    chassisMat,
    secondaryMat,
    accentMat,
    darkTrimMat,
    metalMat,
    ledMat,
    screenMat,
    paperMat,
  };
}

export function disposeHardwareMaterialBundle(bundle: HardwareMaterialBundle): void {
  bundle.chassisMat.dispose();
  bundle.secondaryMat.dispose();
  bundle.accentMat.dispose();
  bundle.darkTrimMat.dispose();
  bundle.metalMat.dispose();
  bundle.ledMat.dispose();
  bundle.screenMat.dispose();
  bundle.paperMat.dispose();
}

function addBox(
  group: THREE.Group,
  geos: SharedHardwareGeometries,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geos.unitBox, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  group.add(m);
  return m;
}

function addCyl(
  group: THREE.Group,
  geos: SharedHardwareGeometries,
  mat: THREE.Material,
  dia: number,
  h: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geos.unitCyl, mat);
  m.scale.set(dia, h, dia);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  group.add(m);
  return m;
}

/**
 * Builds a vendor-accurate low-poly 3D model using shared unit & specialty geometries.
 * Zero per-instance BufferGeometry allocation — GPU-light & cleanly disposable.
 */
export function buildHardwareMeshGroup(
  kind: TopologyNodeKind,
  geos: SharedHardwareGeometries,
  mats: HardwareMaterialBundle,
  hardwareModel?: HardwareModelId
): THREE.Group {
  const { chassisMat, secondaryMat, accentMat, darkTrimMat, metalMat, ledMat, screenMat, paperMat } =
    mats;
  const group = new THREE.Group();

  // Structural / virtual nodes first
  if (kind === "core") {
    const base = new THREE.Mesh(geos.coreBase, darkTrimMat);
    base.position.y = -0.78;
    const tower = new THREE.Mesh(geos.coreTower, chassisMat);
    tower.position.y = 0.08;
    const cap = new THREE.Mesh(geos.coreCap, metalMat);
    cap.position.y = 1.06;
    const ring = new THREE.Mesh(geos.coreRing, ledMat);
    ring.position.y = 0.1;
    group.add(base, tower, cap, ring);
    return group;
  }

  if (kind === "branch") {
    const base = new THREE.Mesh(geos.branchBase, darkTrimMat);
    base.position.y = -0.68;
    group.add(base);
    addBox(group, geos, chassisMat, 0.84, 1.42, 0.78, -0.34, 0.12, 0.02);
    addBox(group, geos, chassisMat, 0.78, 0.96, 0.74, 0.46, -0.09, -0.06);
    addBox(group, geos, metalMat, 0.68, 0.1, 0.82, -0.34, 0.42, 0.02);
    addBox(group, geos, metalMat, 0.68, 0.1, 0.82, -0.34, 0.06, 0.02);
    addBox(group, geos, ledMat, 0.68, 0.1, 0.82, -0.34, 0.72, 0.02);
    return group;
  }

  if (kind === "service") {
    const globe = new THREE.Mesh(geos.serviceGlobe, chassisMat);
    const ringA = new THREE.Mesh(geos.serviceRing, metalMat);
    ringA.rotation.x = Math.PI * 0.35;
    const ringB = new THREE.Mesh(geos.serviceRing, ledMat);
    ringB.rotation.y = Math.PI * 0.5;
    ringB.rotation.x = Math.PI * 0.18;
    group.add(globe, ringA, ringB);
    return group;
  }

  // Real-world vendor / series hardware silhouettes
  switch (hardwareModel) {
    case "cisco_catalyst": {
      // Cisco Catalyst 1U Rack Switch: wide slim chassis, metallic rack ears, Cisco teal side bar, 24-port RJ45 blocks & 4 SFP+ cages
      addBox(group, geos, chassisMat, 2.32, 0.44, 1.24, 0, -0.22, 0);
      // Left & right metallic 19" rack-mount ears
      addBox(group, geos, metalMat, 0.16, 0.44, 0.08, -1.24, -0.22, 0.58);
      addBox(group, geos, metalMat, 0.16, 0.44, 0.08, 1.24, -0.22, 0.58);
      // Signature Cisco teal left badge + status LED column
      addBox(group, geos, accentMat, 0.14, 0.36, 0.05, -1.04, -0.22, 0.63);
      addBox(group, geos, ledMat, 0.07, 0.07, 0.06, -0.88, -0.14, 0.63);
      addBox(group, geos, ledMat, 0.07, 0.07, 0.06, -0.88, -0.3, 0.63);
      // Dark recessed front port bay
      addBox(group, geos, secondaryMat, 1.82, 0.3, 0.05, 0.14, -0.22, 0.62);
      // 3 high-density 8-port RJ45 groups (dual row) + tiny status LEDs
      [-0.5, -0.02, 0.46].forEach((bx) => {
        addBox(group, geos, darkTrimMat, 0.38, 0.1, 0.06, bx, -0.15, 0.64);
        addBox(group, geos, darkTrimMat, 0.38, 0.1, 0.06, bx, -0.29, 0.64);
        addBox(group, geos, ledMat, 0.34, 0.025, 0.065, bx, -0.22, 0.645);
      });
      // Right-hand 4x SFP+ fiber uplink cages (metallic outline)
      addBox(group, geos, metalMat, 0.24, 0.24, 0.06, 0.88, -0.22, 0.64);
      addBox(group, geos, darkTrimMat, 0.18, 0.08, 0.07, 0.88, -0.16, 0.645);
      addBox(group, geos, darkTrimMat, 0.18, 0.08, 0.07, 0.88, -0.28, 0.645);
      return group;
    }

    case "fortinet_fortigate": {
      // Fortinet FortiGate 60F/100F: brushed light-silver aluminum body + signature bold crimson Fortinet top-front stripe + dark port bezel
      addBox(group, geos, chassisMat, 2.02, 0.46, 1.2, 0, -0.22, 0);
      // Iconic Fortinet crimson-red top accent stripe across front lip
      addBox(group, geos, accentMat, 2.04, 0.09, 0.16, 0, 0.01, 0.54);
      // Dark recessed front bezel
      addBox(group, geos, secondaryMat, 1.88, 0.28, 0.06, 0, -0.25, 0.6);
      // Left Fortinet LED bank (PWR / STA / HA / ALM)
      [-0.76, -0.64, -0.52, -0.4].forEach((lx) => {
        addBox(group, geos, ledMat, 0.06, 0.06, 0.07, lx, -0.25, 0.62);
      });
      // WAN / DMZ / Internal port blocks
      [-0.14, 0.16, 0.46, 0.74].forEach((px) => {
        addBox(group, geos, darkTrimMat, 0.22, 0.16, 0.07, px, -0.26, 0.625);
        addBox(group, geos, metalMat, 0.22, 0.03, 0.072, px, -0.17, 0.626);
      });
      // Top side ventilation grooves
      addBox(group, geos, secondaryMat, 1.5, 0.03, 0.16, 0, 0.02, -0.24);
      return group;
    }

    case "tplink_archer": {
      // TP-Link Archer / Omada: angular stealth matte-black desktop router with 4 articulated Wi-Fi antennas!
      addBox(group, geos, chassisMat, 1.76, 0.34, 1.24, 0, -0.3, 0);
      // Sculpted bevelled upper deck (signature Archer X-contour)
      addBox(group, geos, secondaryMat, 1.52, 0.1, 1.0, 0, -0.09, -0.02);
      addBox(group, geos, accentMat, 1.48, 0.04, 0.06, 0, -0.26, 0.63);
      // 4 front glowing status LEDs
      [-0.45, -0.15, 0.15, 0.45].forEach((lx) => {
        addBox(group, geos, ledMat, 0.12, 0.06, 0.07, lx, -0.34, 0.63);
      });
      // 4 tall external articulated antennas (2 rear + 2 outer sides!)
      const antennas: Array<[number, number, number, number]> = [
        [-0.56, 0.34, -0.56, 0.1],
        [0.56, 0.34, -0.56, -0.1],
        [-0.94, 0.26, 0.04, 0.22],
        [0.94, 0.26, 0.04, -0.22],
      ];
      antennas.forEach(([ax, ay, az, rz]) => {
        addBox(group, geos, darkTrimMat, 0.08, 1.18, 0.14, ax, ay, az, 0, 0, rz);
        const tipX = ax - Math.sin(rz) * 0.58;
        const tipY = ay + Math.cos(rz) * 0.58;
        addBox(group, geos, ledMat, 0.09, 0.08, 0.14, tipX, tipY, az, 0, 0, rz);
      });
      return group;
    }

    case "ubiquiti_unifi": {
      // Ubiquiti UniFi U6 / U7: pure matte-white domed saucer AP with central glowing LED ring
      const basePlate = addCyl(group, geos, secondaryMat, 1.65, 0.1, 0, -0.38, 0);
      void basePlate;
      const dome = new THREE.Mesh(geos.unifiDome, chassisMat);
      dome.position.y = -0.2;
      const ledRing = new THREE.Mesh(geos.unifiRing, ledMat);
      ledRing.position.y = -0.055;
      // Subtle center cap inside the glowing ring
      addCyl(group, geos, chassisMat, 0.58, 0.08, 0, -0.07, 0);
      group.add(dome, ledRing);
      return group;
    }

    case "mikrotik_routerboard": {
      // MikroTik CCR / RB4011: crisp matte-white metal enclosure + dark front port strip + right touchscreen micro-LCD
      addBox(group, geos, chassisMat, 1.94, 0.44, 1.14, 0, -0.22, 0);
      addBox(group, geos, secondaryMat, 1.82, 0.3, 0.06, 0, -0.22, 0.57);
      // 2x5 Ethernet port banks
      [-0.64, -0.36, -0.08, 0.2].forEach((px) => {
        addBox(group, geos, darkTrimMat, 0.22, 0.16, 0.07, px, -0.24, 0.59);
        addBox(group, geos, ledMat, 0.18, 0.03, 0.075, px, -0.14, 0.595);
      });
      // Signature MikroTik right micro-LCD screen
      addBox(group, geos, accentMat, 0.36, 0.22, 0.07, 0.66, -0.22, 0.59);
      addBox(group, geos, screenMat, 0.3, 0.16, 0.075, 0.66, -0.22, 0.6);
      return group;
    }

    case "paloalto_firewall": {
      // Palo Alto PA-Series: dark gunmetal 1U appliance + burnt-orange left diagonal stripe + management/traffic ports
      addBox(group, geos, chassisMat, 2.18, 0.48, 1.24, 0, -0.22, 0);
      addBox(group, geos, metalMat, 0.14, 0.48, 0.08, -1.16, -0.22, 0.58);
      addBox(group, geos, metalMat, 0.14, 0.48, 0.08, 1.16, -0.22, 0.58);
      // Signature burnt-orange diagonal/left accent
      addBox(group, geos, accentMat, 0.18, 0.42, 0.07, -0.92, -0.22, 0.63, 0, 0, -0.18);
      addBox(group, geos, secondaryMat, 1.66, 0.32, 0.06, 0.14, -0.22, 0.62);
      [-0.48, -0.12, 0.24, 0.6].forEach((px) => {
        addBox(group, geos, darkTrimMat, 0.28, 0.18, 0.07, px, -0.23, 0.64);
        addBox(group, geos, ledMat, 0.24, 0.03, 0.075, px, -0.12, 0.645);
      });
      return group;
    }

    case "dell_poweredge": {
      // Dell PowerEdge R650/R750 2U Rack Server: wide 2U horizontal rack chassis, brushed silver perforated bezel, rack ears & Dell blue badge
      addBox(group, geos, chassisMat, 2.28, 0.82, 1.48, 0, -0.05, 0);
      // Silver front bezel frame + recessed dark mesh/drives
      addBox(group, geos, secondaryMat, 2.16, 0.72, 0.1, 0, -0.05, 0.75);
      addBox(group, geos, darkTrimMat, 1.66, 0.52, 0.06, -0.1, -0.05, 0.79);
      // Silver honeycomb/vertical grille slats across drive wall
      [-0.78, -0.52, -0.26, 0, 0.26, 0.52].forEach((sx) => {
        addBox(group, geos, metalMat, 0.05, 0.5, 0.07, sx, -0.05, 0.8);
      });
      // Right-hand Dell blue badge + status LCD + rack latch ears
      addBox(group, geos, accentMat, 0.24, 0.14, 0.08, 0.88, 0.14, 0.8);
      addBox(group, geos, screenMat, 0.24, 0.18, 0.08, 0.88, -0.12, 0.8);
      addBox(group, geos, ledMat, 0.08, 0.42, 0.08, -1.02, -0.05, 0.8);
      addBox(group, geos, metalMat, 0.14, 0.82, 0.12, -1.21, -0.05, 0.72);
      addBox(group, geos, metalMat, 0.14, 0.82, 0.12, 1.21, -0.05, 0.72);
      return group;
    }

    case "hpe_proliant": {
      // HPE ProLiant DL380 2U Rack Server: dark graphite 2U chassis + signature HPE emerald bezel bar + 8 SFF drive caddies
      addBox(group, geos, chassisMat, 2.28, 0.8, 1.48, 0, -0.05, 0);
      addBox(group, geos, metalMat, 0.14, 0.8, 0.12, -1.21, -0.05, 0.72);
      addBox(group, geos, metalMat, 0.14, 0.8, 0.12, 1.21, -0.05, 0.72);
      // Signature HPE emerald-green horizontal trim strip at top front
      addBox(group, geos, accentMat, 2.16, 0.08, 0.08, 0, 0.31, 0.74);
      // 8 SFF drive caddies (4 columns x 2 rows) with status LEDs
      [-0.78, -0.34, 0.1, 0.54].forEach((dx) => {
        addBox(group, geos, secondaryMat, 0.36, 0.22, 0.08, dx, 0.08, 0.75);
        addBox(group, geos, secondaryMat, 0.36, 0.22, 0.08, dx, -0.2, 0.75);
        addBox(group, geos, ledMat, 0.06, 0.06, 0.09, dx + 0.13, 0.08, 0.76);
        addBox(group, geos, ledMat, 0.06, 0.06, 0.09, dx + 0.13, -0.2, 0.76);
      });
      // Right-hand HPE Systems Insight Display
      addBox(group, geos, darkTrimMat, 0.26, 0.54, 0.08, 0.94, -0.06, 0.75);
      addBox(group, geos, ledMat, 0.16, 0.1, 0.09, 0.94, 0.1, 0.76);
      return group;
    }

    case "lenovo_thinksystem": {
      // Lenovo ThinkSystem Server Tower: tall sculpted black monolith + crimson corner tab + 3 drive tiers
      addBox(group, geos, chassisMat, 1.36, 2.08, 1.26, 0, 0.16, 0);
      // Signature Lenovo crimson corner tag
      addBox(group, geos, accentMat, 0.24, 0.12, 0.08, -0.52, 1.06, 0.64);
      [0.64, 0.12, -0.4].forEach((by) => {
        addBox(group, geos, secondaryMat, 1.14, 0.38, 0.08, 0, by, 0.63);
        addBox(group, geos, ledMat, 0.14, 0.1, 0.09, 0.42, by, 0.64);
      });
      return group;
    }

    case "synology_ds": {
      // Synology DiskStation DS923+ 4-Bay NAS: compact matte-black cube + 4 hot-swap drive bays + vertical right LED column
      addBox(group, geos, chassisMat, 1.66, 1.38, 1.36, 0, -0.02, 0);
      // 4 distinct vertical drive trays on the left/center
      [-0.56, -0.24, 0.08, 0.4].forEach((bx) => {
        addBox(group, geos, secondaryMat, 0.26, 1.12, 0.09, bx, -0.04, 0.69);
        addBox(group, geos, darkTrimMat, 0.18, 0.16, 0.11, bx, -0.42, 0.7);
        addBox(group, geos, ledMat, 0.07, 0.05, 0.11, bx, 0.42, 0.7);
      });
      // Right vertical glossy Synology status LED bar + power button
      addBox(group, geos, darkTrimMat, 0.2, 1.26, 0.06, 0.69, -0.02, 0.68);
      [0.42, 0.24, 0.06, -0.12].forEach((ly) => {
        addBox(group, geos, ledMat, 0.08, 0.045, 0.08, 0.69, ly, 0.7);
      });
      addBox(group, geos, metalMat, 0.1, 0.1, 0.08, 0.69, -0.44, 0.7);
      return group;
    }

    case "qnap_ts": {
      // QNAP Turbo NAS: two-tone charcoal + champagne-silver left panel + OLED screen + 4 metallic sleds
      addBox(group, geos, chassisMat, 1.68, 1.36, 1.34, 0, -0.02, 0);
      // Left anodized silver-champagne fascia with OLED & LEDs
      addBox(group, geos, secondaryMat, 0.42, 1.34, 0.08, -0.62, -0.02, 0.68);
      addBox(group, geos, screenMat, 0.28, 0.2, 0.09, -0.62, 0.36, 0.69);
      addBox(group, geos, ledMat, 0.24, 0.06, 0.09, -0.62, 0.12, 0.69);
      // 4 metallic drive caddies on the right
      [-0.2, 0.08, 0.36, 0.64].forEach((bx) => {
        addBox(group, geos, darkTrimMat, 0.23, 1.06, 0.08, bx, -0.04, 0.68);
        addBox(group, geos, metalMat, 0.18, 0.14, 0.1, bx, 0.34, 0.69);
      });
      return group;
    }

    case "thinkpad_laptop": {
      // Lenovo ThinkPad / Business Laptop: open clamshell + keyboard deck + red TrackPoint + angled display
      // Lower laptop base deck
      addBox(group, geos, chassisMat, 1.72, 0.11, 1.18, 0, -0.52, 0.08);
      // Dark recessed keyboard island + trackpad + iconic red TrackPoint
      addBox(group, geos, secondaryMat, 1.46, 0.03, 0.56, 0, -0.455, -0.06);
      addBox(group, geos, secondaryMat, 0.52, 0.03, 0.3, 0, -0.455, 0.42);
      addBox(group, geos, accentMat, 0.08, 0.05, 0.08, 0, -0.44, -0.04);
      // Hinged angled open screen lid
      addBox(group, geos, chassisMat, 1.72, 1.12, 0.08, 0, 0.04, -0.58, -0.26, 0, 0);
      addBox(group, geos, screenMat, 1.56, 0.94, 0.04, 0, 0.04, -0.53, -0.26, 0, 0);
      return group;
    }

    case "imac_allinone": {
      // Apple iMac / All-in-One: ultra-thin brushed aluminum screen + silver chin + L-stand + slim keyboard
      addBox(group, geos, secondaryMat, 1.94, 1.24, 0.1, 0, 0.32, -0.08);
      addBox(group, geos, screenMat, 1.82, 0.98, 0.05, 0, 0.42, -0.02);
      // Signature aluminum chin + thin aluminum rear shell
      addBox(group, geos, chassisMat, 1.94, 0.24, 0.11, 0, -0.2, -0.075);
      addBox(group, geos, chassisMat, 1.94, 1.24, 0.05, 0, 0.32, -0.14);
      // Sculpted aluminum L-stand + slim keyboard
      addBox(group, geos, chassisMat, 0.34, 0.52, 0.07, 0, -0.44, -0.14, 0.14, 0, 0);
      addBox(group, geos, chassisMat, 0.86, 0.06, 0.52, 0, -0.68, -0.02);
      addBox(group, geos, paperMat, 1.22, 0.05, 0.36, 0, -0.68, 0.56);
      return group;
    }

    case "dell_optiplex": {
      // Desktop Workstation: Widescreen Monitor + Compact SFF Desktop Tower beside it + Keyboard
      addBox(group, geos, chassisMat, 1.58, 1.04, 0.14, -0.28, 0.34, -0.12);
      addBox(group, geos, screenMat, 1.44, 0.86, 0.05, -0.28, 0.34, -0.03);
      addBox(group, geos, secondaryMat, 0.22, 0.44, 0.16, -0.28, -0.34, -0.14);
      addBox(group, geos, secondaryMat, 0.86, 0.09, 0.5, -0.28, -0.58, -0.08);
      addBox(group, geos, secondaryMat, 1.18, 0.07, 0.38, -0.28, -0.59, 0.48);
      // Standing SFF PC Tower on the right
      addBox(group, geos, chassisMat, 0.52, 1.24, 0.92, 0.9, 0.0, -0.04);
      addBox(group, geos, accentMat, 0.44, 0.06, 0.06, 0.9, 0.44, 0.43);
      addBox(group, geos, ledMat, 0.08, 0.08, 0.07, 1.04, 0.28, 0.43);
      return group;
    }

    case "verifone_terminal": {
      // Verifone / Ingenico Payment PinPad: angled compact handheld body, bright screen, physical keypad & NFC bar
      addBox(group, geos, secondaryMat, 0.92, 0.22, 1.18, 0, -0.56, 0);
      // Tilted ergonomic payment unit
      addBox(group, geos, chassisMat, 0.84, 1.42, 0.38, 0, 0.02, -0.06, -0.45, 0, 0);
      addBox(group, geos, screenMat, 0.66, 0.48, 0.06, 0, 0.34, 0.04, -0.45, 0, 0);
      // NFC contactless wave indicator at top
      addBox(group, geos, accentMat, 0.54, 0.08, 0.07, 0, 0.62, -0.08, -0.45, 0, 0);
      // Keypad button grid
      addBox(group, geos, secondaryMat, 0.62, 0.54, 0.06, 0, -0.18, 0.22, -0.45, 0, 0);
      addBox(group, geos, ledMat, 0.16, 0.08, 0.07, 0.2, -0.36, 0.3, -0.45, 0, 0);
      // Top thermal paper roll tongue
      addBox(group, geos, paperMat, 0.46, 0.34, 0.05, 0, 0.66, -0.34, -0.2, 0, 0);
      return group;
    }

    case "elo_pos": {
      // Elo / NCR Countertop POS Kiosk: cash base + angled touchscreen + card swipe rail + thermal receipt
      addBox(group, geos, darkTrimMat, 1.48, 0.48, 1.16, 0, -0.46, 0);
      addBox(group, geos, chassisMat, 1.36, 0.96, 0.14, 0, 0.24, -0.1, -0.4, 0, 0);
      addBox(group, geos, screenMat, 1.18, 0.78, 0.05, 0, 0.25, -0.01, -0.4, 0, 0);
      // Side magnetic/chip card reader rail
      addBox(group, geos, secondaryMat, 0.14, 0.64, 0.18, 0.73, 0.24, -0.08, -0.4, 0, 0);
      addBox(group, geos, paperMat, 0.4, 0.44, 0.05, 0.46, 0.02, 0.34, 0.2, 0, 0);
      addBox(group, geos, ledMat, 0.2, 0.06, 0.07, -0.46, -0.44, 0.59);
      return group;
    }

    case "zebra_label": {
      // Zebra ZD421 Compact Thermal Label Printer: clamshell body + dark top lid + amber feed button + emerging label strip
      addBox(group, geos, chassisMat, 1.38, 0.66, 1.42, 0, -0.26, 0);
      // Curved-feel upper clamshell dark lid + media window
      addBox(group, geos, secondaryMat, 1.24, 0.3, 1.24, 0, 0.18, -0.04);
      addBox(group, geos, screenMat, 0.72, 0.06, 0.56, 0, 0.34, -0.08);
      // Signature Zebra yellow/amber front feed button + status LED
      addBox(group, geos, accentMat, 0.22, 0.12, 0.08, 0.42, -0.08, 0.72);
      addBox(group, geos, ledMat, 0.14, 0.08, 0.08, -0.42, -0.08, 0.72);
      // Emerging adhesive thermal label strip
      addBox(group, geos, darkTrimMat, 0.92, 0.09, 0.08, 0, -0.26, 0.72);
      addBox(group, geos, paperMat, 0.76, 0.05, 0.56, 0, -0.32, 0.96, 0.2, 0, 0);
      return group;
    }

    case "hp_laserjet": {
      // HP LaserJet Pro / Enterprise: crisp off-white laser printer with top scanner lid, lower paper cassette & printed sheet
      addBox(group, geos, chassisMat, 1.76, 0.84, 1.28, 0, -0.18, 0);
      // Top flatbed scanner lid + blue/accent touch control strip
      addBox(group, geos, secondaryMat, 1.72, 0.14, 1.24, 0, 0.3, -0.02);
      addBox(group, geos, accentMat, 0.42, 0.12, 0.08, 0.56, 0.18, 0.65);
      addBox(group, geos, ledMat, 0.12, 0.06, 0.09, 0.56, 0.18, 0.67);
      // Recessed front output tray + printed sheet
      addBox(group, geos, secondaryMat, 1.18, 0.22, 0.36, -0.12, 0.04, 0.52);
      addBox(group, geos, paperMat, 0.92, 0.05, 0.54, -0.12, -0.02, 0.78);
      // Bottom pull-out paper cassette drawer
      addBox(group, geos, secondaryMat, 1.44, 0.22, 0.08, 0, -0.44, 0.65);
      return group;
    }

    case "hikvision_cctv": {
      // Hikvision / Axis IP Bullet Security Camera: wall bracket + white armored cylindrical body + sunshield hood + glass lens + IR LED ring
      // Rear mounting plate & arm
      addBox(group, geos, secondaryMat, 0.62, 0.62, 0.12, 0, -0.14, -0.92);
      addBox(group, geos, metalMat, 0.18, 0.18, 0.56, 0, -0.14, -0.62);
      // White cylindrical/box camera body + angled sunshield hood
      addBox(group, geos, chassisMat, 0.82, 0.74, 1.26, 0, 0.06, 0.04);
      addBox(group, geos, chassisMat, 0.9, 0.1, 1.44, 0, 0.46, 0.16);
      // Front black optical bezel & circular lens
      addBox(group, geos, secondaryMat, 0.74, 0.66, 0.08, 0, 0.06, 0.68);
      const lens = new THREE.Mesh(geos.cctvLens, darkTrimMat);
      lens.position.set(0, 0.06, 0.72);
      group.add(lens);
      // Glowing status / IR indicator ring dots around lens
      addBox(group, geos, ledMat, 0.12, 0.12, 0.09, 0, 0.3, 0.74);
      addBox(group, geos, accentMat, 0.1, 0.1, 0.09, -0.24, -0.14, 0.74);
      addBox(group, geos, accentMat, 0.1, 0.1, 0.09, 0.24, -0.14, 0.74);
      return group;
    }

    case "apc_smartups":
    default: {
      // APC Smart-UPS SMT/SRT Tower: sculpted black vertical tower + bright backlit LCD + charge bar + front cooling grille
      addBox(group, geos, chassisMat, 1.18, 1.72, 1.24, 0, 0.08, 0);
      // Slight curved-feel sculpted front bezel panel
      addBox(group, geos, secondaryMat, 0.98, 1.56, 0.08, 0, 0.08, 0.62);
      // Backlit LCD telemetry display + status battery charge bar
      addBox(group, geos, darkTrimMat, 0.76, 0.44, 0.07, 0, 0.52, 0.66);
      addBox(group, geos, screenMat, 0.62, 0.24, 0.08, 0, 0.56, 0.67);
      addBox(group, geos, ledMat, 0.56, 0.07, 0.09, 0, 0.37, 0.67);
      // Lower horizontal intake louvers
      [-0.08, -0.26, -0.44, -0.62].forEach((gy) => {
        addBox(group, geos, darkTrimMat, 0.76, 0.07, 0.08, 0, gy, 0.66);
      });
      return group;
    }
  }
}
