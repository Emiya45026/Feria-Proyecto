import { AssetCategory } from "@/services/assetService";

export type HardwareModelId =
  // Network
  | "cisco_catalyst"
  | "fortinet_fortigate"
  | "tplink_archer"
  | "ubiquiti_unifi"
  | "mikrotik_routerboard"
  | "paloalto_firewall"
  // Servers
  | "dell_poweredge"
  | "hpe_proliant"
  | "lenovo_thinksystem"
  // Storage
  | "synology_ds"
  | "qnap_ts"
  // Workstations
  | "dell_optiplex"
  | "thinkpad_laptop"
  | "imac_allinone"
  // POS
  | "elo_pos"
  | "verifone_terminal"
  // Printers
  | "hp_laserjet"
  | "zebra_label"
  // UPS / IoT
  | "apc_smartups"
  | "hikvision_cctv";

export interface HardwareModelMeta {
  id: HardwareModelId;
  category: AssetCategory;
  vendor: string;
  series: string;
  label: string;
  formFactorEs: string;
  formFactorEn: string;
  keywords: string[];
}

export const HARDWARE_MODELS: HardwareModelMeta[] = [
  // ── Network ─────────────────────────────────────────────────────────────
  {
    id: "cisco_catalyst",
    category: "network",
    vendor: "Cisco",
    series: "Catalyst 2960 / 9200 / 9300",
    label: "Cisco Catalyst (Switch Rack 1U)",
    formFactorEs: "Switch Rack 1U · 24p + SFP+",
    formFactorEn: "1U Rack Switch · 24p + SFP+",
    keywords: ["cisco", "catalyst", "c9200", "c9300", "2960", "3850", "nexus", "meraki", "switch core", "switch l3", "switch poe", "switch cajas"],
  },
  {
    id: "fortinet_fortigate",
    category: "network",
    vendor: "Fortinet",
    series: "FortiGate 60F / 100F / 200F",
    label: "Fortinet FortiGate (Firewall NGFW)",
    formFactorEs: "Appliance NGFW · Aluminio + Franja Roja",
    formFactorEn: "NGFW Appliance · Silver + Red Stripe",
    keywords: ["fortinet", "fortigate", "fg-", "fg60", "fg100", "fg200", "forti", "firewall", "perimetral"],
  },
  {
    id: "tplink_archer",
    category: "network",
    vendor: "TP-Link",
    series: "Archer / Omada Router",
    label: "TP-Link Archer / Omada (Wi-Fi 4 Antenas)",
    formFactorEs: "Router Desktop · 4 Antenas Externas",
    formFactorEn: "Desktop Router · 4 External Antennas",
    keywords: ["tp-link", "tplink", "tp link", "archer", "omada", "deco", "asus", "netgear", "linksys", "d-link", "wifi"],
  },
  {
    id: "ubiquiti_unifi",
    category: "network",
    vendor: "Ubiquiti",
    series: "UniFi U6 / U7 Access Point",
    label: "Ubiquiti UniFi (Access Point Disco LED)",
    formFactorEs: "Access Point Techo · Anillo LED Central",
    formFactorEn: "Ceiling Access Point · Central LED Ring",
    keywords: ["ubiquiti", "unifi", "u6-", "u7-", "uap", "access point", "punto de acceso", "ap wifi"],
  },
  {
    id: "mikrotik_routerboard",
    category: "network",
    vendor: "MikroTik",
    series: "RouterBOARD / CCR / RB4011",
    label: "MikroTik RouterBOARD / CCR",
    formFactorEs: "Router Metálico · 10p + SFP + Micro-LCD",
    formFactorEn: "Metal Router · 10p + SFP + Micro-LCD",
    keywords: ["mikrotik", "routerboard", "ccr", "rb4011", "rb5009", "hex", "routeros", "router sucursal"],
  },
  {
    id: "paloalto_firewall",
    category: "network",
    vendor: "Palo Alto",
    series: "PA-400 / PA-800 / PA-3200",
    label: "Palo Alto Networks (Firewall PA-Series)",
    formFactorEs: "Firewall 1U · Chasis Grafito + Acento Naranja",
    formFactorEn: "1U Firewall · Gunmetal + Orange Accent",
    keywords: ["palo alto", "paloalto", "pa-4", "pa-8", "pa-32", "pan-os", "sophos", "watchguard", "pfsense"],
  },

  // ── Servers ─────────────────────────────────────────────────────────────
  {
    id: "dell_poweredge",
    category: "server",
    vendor: "Dell",
    series: "PowerEdge R650 / R750",
    label: "Dell PowerEdge (Servidor Rack 2U)",
    formFactorEs: "Rack 2U · Bezel Perforado Plateado",
    formFactorEn: "2U Rack · Silver Perforated Bezel",
    keywords: ["dell", "poweredge", "r650", "r750", "r740", "r640", "r450", "idrac", "erp"],
  },
  {
    id: "hpe_proliant",
    category: "server",
    vendor: "HPE",
    series: "ProLiant DL360 / DL380 Gen11",
    label: "HPE ProLiant (Servidor Rack 2U)",
    formFactorEs: "Rack 2U · Chasis Grafito + Bahías SFF",
    formFactorEn: "2U Rack · Charcoal Chassis + SFF Bays",
    keywords: ["hpe", "proliant", "dl380", "dl360", "dl325", "ilo", "hewlett", "cluster", "postgres", "database", "db"],
  },
  {
    id: "lenovo_thinksystem",
    category: "server",
    vendor: "Lenovo",
    series: "ThinkSystem ST / SR Series",
    label: "Lenovo ThinkSystem (Torre / Rack)",
    formFactorEs: "Torre Servidor · 3 Bahías Frontales",
    formFactorEn: "Server Tower · 3 Front Drive Tiers",
    keywords: ["lenovo", "thinksystem", "sr650", "st250", "supermicro", "tower", "torre"],
  },

  // ── Storage ─────────────────────────────────────────────────────────────
  {
    id: "synology_ds",
    category: "storage",
    vendor: "Synology",
    series: "DiskStation DS923+ / DS1522+",
    label: "Synology DiskStation (NAS 4 Bahías)",
    formFactorEs: "NAS Desktop · 4 Bahías Hot-Swap Negras",
    formFactorEn: "Desktop NAS · 4 Black Hot-Swap Bays",
    keywords: ["synology", "diskstation", "ds923", "ds920", "ds1522", "dsm", "nas"],
  },
  {
    id: "qnap_ts",
    category: "storage",
    vendor: "QNAP",
    series: "TS-464 / TVS-h874",
    label: "QNAP Turbo NAS (Panel Bi-Tono + OLED)",
    formFactorEs: "NAS Bi-Tono · Bahías + Pantalla OLED",
    formFactorEn: "Two-Tone NAS · Bays + OLED Display",
    keywords: ["qnap", "ts-4", "ts-6", "tvs-", "truenas", "netapp", "san"],
  },

  // ── Workstations ────────────────────────────────────────────────────────
  {
    id: "dell_optiplex",
    category: "workstation",
    vendor: "Dell / HP",
    series: "OptiPlex / EliteDesk SFF",
    label: "PC Escritorio (Monitor + Torre SFF)",
    formFactorEs: "Monitor Panorámico + Mini-Torre + Teclado",
    formFactorEn: "Widescreen Monitor + SFF Tower + Keyboard",
    keywords: ["optiplex", "elitedesk", "prodesk", "thinkcentre", "desktop", "escritorio", "pc ", "workstation"],
  },
  {
    id: "thinkpad_laptop",
    category: "workstation",
    vendor: "Lenovo / Apple",
    series: "ThinkPad / MacBook Pro",
    label: "Laptop Empresarial (Clamshell)",
    formFactorEs: "Portátil Abierta · Pantalla + Teclado",
    formFactorEn: "Open Clamshell Laptop · Screen + Keyboard",
    keywords: ["thinkpad", "laptop", "portatil", "portátil", "macbook", "latitude", "elitebook", "notebook", "gerencia", "este equipo"],
  },
  {
    id: "imac_allinone",
    category: "workstation",
    vendor: "Apple",
    series: "iMac / All-in-One",
    label: "Apple iMac / Todo-en-Uno Aluminio",
    formFactorEs: "All-in-One Delgado · Aluminio Plateado",
    formFactorEn: "Slim All-in-One · Brushed Silver Aluminum",
    keywords: ["imac", "apple", "macos", "all-in-one", "aio", "studio display"],
  },

  // ── POS ─────────────────────────────────────────────────────────────────
  {
    id: "elo_pos",
    category: "pos",
    vendor: "Elo / NCR",
    series: "Elo PayPoint / NCR POS",
    label: "Terminal POS Mostrador (Pantalla Táctil)",
    formFactorEs: "Quiosco Táctil + Caja + Impresora Ticket",
    formFactorEn: "Touch Kiosk + Cash Base + Receipt Slot",
    keywords: ["elo", "ncr", "square", "clover", "toast", "pos", "caja"],
  },
  {
    id: "verifone_terminal",
    category: "pos",
    vendor: "Verifone / Ingenico",
    series: "V400m / Move 5000",
    label: "PinPad / Terminal Bancaria NFC",
    formFactorEs: "Terminal Compacta · Teclado + NFC + Ticket",
    formFactorEn: "Compact Terminal · Keypad + NFC + Receipt",
    keywords: ["verifone", "ingenico", "pax", "pinpad", "datáfono", "datafono", "bancaria", "tarjeta"],
  },

  // ── Printers ────────────────────────────────────────────────────────────
  {
    id: "hp_laserjet",
    category: "printer",
    vendor: "HP / Brother",
    series: "LaserJet Pro / Enterprise",
    label: "HP LaserJet / Multifuncional Oficina",
    formFactorEs: "Impresora Láser · Bandeja + Escáner Superior",
    formFactorEn: "Laser Printer · Cassette Tray + Top Scanner",
    keywords: ["hp", "laserjet", "brother", "epson", "canon", "ricoh", "kyocera", "multifuncional"],
  },
  {
    id: "zebra_label",
    category: "printer",
    vendor: "Zebra",
    series: "ZD421 / ZT411 Térmica",
    label: "Zebra Térmica (Etiquetas / Códigos)",
    formFactorEs: "Impresora Térmica Compacta · Rollo Etiquetas",
    formFactorEn: "Compact Thermal Printer · Label Strip",
    keywords: ["zebra", "zd4", "zt4", "gk420", "etiqueta", "label", "térmica", "termica", "honeywell", "tsc"],
  },

  // ── UPS / IoT ───────────────────────────────────────────────────────────
  {
    id: "apc_smartups",
    category: "ups_iot",
    vendor: "APC / Eaton",
    series: "Smart-UPS SMT / SRT",
    label: "APC Smart-UPS (Torre Respaldo LCD)",
    formFactorEs: "Torre UPS Negra · Pantalla LCD + Barra Carga",
    formFactorEn: "Black UPS Tower · Backlit LCD + Load Bar",
    keywords: ["apc", "smart-ups", "smartups", "eaton", "tripp", "cyberpower", "ups", "batería", "bateria", "no-break"],
  },
  {
    id: "hikvision_cctv",
    category: "ups_iot",
    vendor: "Hikvision / Axis",
    series: "IP Bullet / Domo CCTV",
    label: "Cámara IP CCTV (Hikvision / Axis)",
    formFactorEs: "Cámara Bullet IP · Visera + Lente + IR",
    formFactorEn: "IP Bullet Camera · Hood + Lens + IR Ring",
    keywords: ["hikvision", "axis", "dahua", "cctv", "camara", "cámara", "camera", "nvr", "dvr", "videovigilancia"],
  },
];

export const HARDWARE_MODEL_MAP: Record<HardwareModelId, HardwareModelMeta> = HARDWARE_MODELS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<HardwareModelId, HardwareModelMeta>
);

const DEFAULT_MODEL_BY_CATEGORY: Record<AssetCategory, HardwareModelId> = {
  network: "cisco_catalyst",
  server: "dell_poweredge",
  storage: "synology_ds",
  workstation: "dell_optiplex",
  pos: "elo_pos",
  printer: "hp_laserjet",
  ups_iot: "apc_smartups",
};

export function getHardwareModelsForCategory(category: AssetCategory): HardwareModelMeta[] {
  return HARDWARE_MODELS.filter((m) => m.category === category);
}

export function getHardwareModelMeta(id?: string | null): HardwareModelMeta | null {
  if (!id) return null;
  return (HARDWARE_MODEL_MAP as Record<string, HardwareModelMeta | undefined>)[id] || null;
}

export function resolveHardwareModel(input: {
  hardware_model?: string | null;
  category?: AssetCategory | string | null;
  name?: string | null;
  os_firmware?: string | null;
  notes?: string | null;
}): HardwareModelMeta {
  const explicit = getHardwareModelMeta(input.hardware_model);
  if (explicit) return explicit;

  const haystack = `${input.hardware_model || ""} ${input.name || ""} ${input.os_firmware || ""} ${input.notes || ""}`
    .toLowerCase()
    .trim();

  const category = (input.category as AssetCategory) || "server";

  if (haystack) {
    // 1. Prefer a keyword match within the asset's own category first
    const sameCategory = HARDWARE_MODELS.filter((m) => m.category === category);
    for (const model of sameCategory) {
      if (model.keywords.some((kw) => haystack.includes(kw))) {
        return model;
      }
    }
    // 2. Fallback to cross-category vendor/series match (e.g., someone put FortiGate or Catalyst under server)
    for (const model of HARDWARE_MODELS) {
      if (model.keywords.some((kw) => haystack.includes(kw))) {
        return model;
      }
    }
  }

  const defaultId = DEFAULT_MODEL_BY_CATEGORY[category] || "dell_poweredge";
  return HARDWARE_MODEL_MAP[defaultId];
}
