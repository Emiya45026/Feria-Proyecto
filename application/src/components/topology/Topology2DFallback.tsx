import React, { useMemo, useState } from "react";
import { EffectiveHealth } from "@/services/assetService";
import { TopologyGraph, TopologyNode, TopologyNodeKind } from "@/services/topologyBuilder";

export interface Topology2DFallbackProps {
  graph: TopologyGraph;
  theme: "light" | "dark";
  language: string;
  selectedNodeId: string | null;
  onSelectNode: (node: TopologyNode | null) => void;
  onInspectNode: (node: TopologyNode) => void;
}

const STATUS_STROKE: Record<EffectiveHealth, { light: string; dark: string }> = {
  up: { light: "#457B55", dark: "#67A377" },
  low: { light: "#C48231", dark: "#DDA24F" },
  down: { light: "#B84740", dark: "#E0645C" },
  paused: { light: "#76706C", dark: "#968F8B" },
};

function renderSvgDeviceIcon(kind: TopologyNodeKind): React.ReactNode {
  const stroke = "#FAF9F5";
  switch (kind) {
    case "core":
      return (
        <g stroke={stroke} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4L19 7V12.5C19 16.8 16 19.8 12 21C8 19.8 5 16.8 5 12.5V7L12 4Z" />
          <path d="M9 10L12 15.5L15 10" />
        </g>
      );
    case "branch":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={5} y={5} width={9} height={15} rx={1} />
          <rect x={14} y={10} width={5} height={10} rx={1} />
          <path d="M8 8.5H8.5M11 8.5H11.5M8 12H8.5M11 12H11.5" />
        </g>
      );
    case "network":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={4} y={13} width={16} height={6} rx={1} />
          <path d="M8 13L6.5 6M16 13L17.5 6" />
          <path d="M7.5 16H8.5M11.5 16H12.5M15.5 16H16.5" />
        </g>
      );
    case "server":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={5} y={5} width={14} height={4.2} rx={0.8} />
          <rect x={5} y={10.4} width={14} height={4.2} rx={0.8} />
          <rect x={5} y={15.8} width={14} height={4.2} rx={0.8} />
          <path d="M15.5 7.1H16.5M15.5 12.5H16.5M15.5 17.9H16.5" />
        </g>
      );
    case "storage":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx={12} cy={7} rx={7} ry={2.8} />
          <path d="M5 7V17C5 18.6 8.1 19.8 12 19.8C15.9 19.8 19 18.6 19 17V7" />
          <path d="M5 12C5 13.6 8.1 14.8 12 14.8C15.9 14.8 19 13.6 19 12" />
        </g>
      );
    case "workstation":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={4} y={5.5} width={16} height={10.5} rx={1.2} />
          <path d="M12 16V19.5M8 19.5H16" />
        </g>
      );
    case "pos":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x={6} y={7.5} width={12} height={7.5} rx={1} />
          <rect x={4.5} y={15.5} width={15} height={4.5} rx={0.8} />
          <path d="M9 7.5V4.5H15V7.5" />
        </g>
      );
    case "printer":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7.5 9V4.8H16.5V9" />
          <rect x={4.5} y={9} width={15} height={7.5} rx={1.2} />
          <rect x={7.5} y={14} width={9} height={5.8} rx={0.6} fill={stroke} fillOpacity={0.18} />
        </g>
      );
    case "ups_iot":
      return (
        <g stroke={stroke} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M13 4.5L6.8 13H12L11 19.5L17.2 11H12L13 4.5Z" />
        </g>
      );
    case "service":
      return (
        <g stroke={stroke} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx={12} cy={12} r={7.2} />
          <ellipse cx={12} cy={12} rx={3.3} ry={7.2} />
          <path d="M4.8 12H19.2" />
        </g>
      );
  }
}

export const Topology2DFallback: React.FC<Topology2DFallbackProps> = ({
  graph,
  theme,
  language,
  selectedNodeId,
  onSelectNode,
  onInspectNode,
}) => {
  const isEs = language !== "en";
  const [zoom, setZoom] = useState(1);

  const nodeById = useMemo(() => {
    const map = new Map<string, TopologyNode>();
    graph.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [graph.nodes]);

  const selectedBlastSet = useMemo(() => {
    if (!selectedNodeId) return null;
    const selected = nodeById.get(selectedNodeId);
    if (!selected) return null;
    return new Set<string>([selected.id, ...selected.descendantIds]);
  }, [selectedNodeId, nodeById]);

  const bounds = useMemo(() => {
    if (graph.nodes.length === 0) {
      return { width: 960, height: 540 };
    }
    let maxX = 0;
    let maxY = 0;
    for (const n of graph.nodes) {
      if (n.position2D.x > maxX) maxX = n.position2D.x;
      if (n.position2D.y > maxY) maxY = n.position2D.y;
    }
    return {
      width: Math.max(960, maxX + 180),
      height: Math.max(540, maxY + 130),
    };
  }, [graph.nodes]);

  const isDark = theme === "dark";
  const canvasBg = isDark ? "#1D1D18" : "#F4F2EC";
  const cardBg = isDark ? "#2A2A22" : "#FDFDFB";
  const textMain = isDark ? "#F4F2EA" : "#24241D";
  const textMuted = isDark ? "#B6AEAB" : "#625C56";
  const edgeNormal = isDark ? "#737065" : "#8F8A7E";
  const edgeBlast = isDark ? "#E0645C" : "#B84740";
  const edgePreview = isDark ? "#E6AD5C" : "#C48231";

  return (
    <div
      className="relative w-full h-full overflow-auto custom-scrollbar"
      style={{ backgroundColor: canvasBg }}
      onClick={() => onSelectNode(null)}
    >
      {/* Lightweight 2D zoom controls */}
      <div
        className="sticky top-3 left-3 z-10 inline-flex items-center gap-1 rounded-sm border border-border bg-card/95 px-2 py-1 text-xs ml-3 mt-3"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="font-mono text-[11px] text-muted-foreground mr-1">
          {isEs ? "Vista 2D SVG" : "2D SVG View"}
        </span>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded-sm border border-border hover:bg-secondary text-foreground font-mono"
          onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.15) * 100) / 100))}
          aria-label={isEs ? "Alejar" : "Zoom out"}
        >
          -
        </button>
        <span className="font-mono text-[11px] w-11 text-center tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded-sm border border-border hover:bg-secondary text-foreground font-mono"
          onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
          aria-label={isEs ? "Acercar" : "Zoom in"}
        >
          +
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 rounded-sm border border-border hover:bg-secondary text-foreground text-[11px]"
          onClick={() => setZoom(1)}
        >
          1:1
        </button>
      </div>

      <svg
        width={bounds.width * zoom}
        height={bounds.height * zoom}
        viewBox={`0 0 ${bounds.width} ${bounds.height}`}
        className="block mx-auto"
        role="img"
        aria-label={
          isEs
            ? "Árbol jerárquico 2D de topología de infraestructura"
            : "2D hierarchical infrastructure topology tree"
        }
      >
        {/* Curved hierarchy connectors */}
        <g>
          {graph.edges.map((edge) => {
            const src = nodeById.get(edge.sourceId);
            const tgt = nodeById.get(edge.targetId);
            if (!src || !tgt) return null;

            const x1 = src.position2D.x;
            const y1 = src.position2D.y + 30;
            const x2 = tgt.position2D.x;
            const y2 = tgt.position2D.y - 30;
            const midY = (y1 + y2) / 2;

            const inPreview =
              selectedBlastSet !== null &&
              selectedBlastSet.has(edge.sourceId) &&
              selectedBlastSet.has(edge.targetId);
            const isDimmed = selectedBlastSet !== null && !inPreview && !edge.isCascadeImpacted;

            const stroke = edge.isCascadeImpacted
              ? edgeBlast
              : inPreview
                ? edgePreview
                : edgeNormal;

            return (
              <path
                key={edge.id}
                d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                fill="none"
                stroke={stroke}
                strokeWidth={edge.isCascadeImpacted || inPreview ? 3 : 1.75}
                strokeDasharray={edge.isCascadeImpacted ? "6 3" : undefined}
                opacity={isDimmed ? 0.24 : 0.92}
              />
            );
          })}
        </g>

        {/* Interactive Node Cards with Recognizable Device Icon Badges */}
        <g>
          {graph.nodes.map((node) => {
            const isSelected = node.id === selectedNodeId;
            const inPreview = selectedBlastSet !== null && selectedBlastSet.has(node.id);
            const isDimmed =
              selectedBlastSet !== null && !inPreview && !node.cascadeImpacted;
            const statusColor = isDark
              ? STATUS_STROKE[node.status].dark
              : STATUS_STROKE[node.status].light;
            const badgeColor = node.cascadeImpacted ? edgeBlast : statusColor;
            const cardW = node.isVirtualContainer ? 168 : 180;
            const cardH = node.isVirtualContainer ? 54 : 62;
            const x = node.position2D.x - cardW / 2;
            const y = node.position2D.y - cardH / 2;
            const title =
              node.label.length > 18 ? `${node.label.slice(0, 17)}…` : node.label;
            const sub =
              (node.ipOrHost || node.subtitle).length > 20
                ? `${(node.ipOrHost || node.subtitle).slice(0, 19)}…`
                : node.ipOrHost || node.subtitle;

            return (
              <g
                key={node.id}
                transform={`translate(${x}, ${y})`}
                opacity={isDimmed ? 0.34 : 1}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(node);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!node.isVirtualContainer) {
                    onInspectNode(node);
                  }
                }}
              >
                <rect
                  width={cardW}
                  height={cardH}
                  rx={5}
                  fill={cardBg}
                  stroke={
                    isSelected
                      ? badgeColor
                      : node.cascadeImpacted
                        ? edgeBlast
                        : isDark
                          ? "#4C4C42"
                          : "#BEB7AB"
                  }
                  strokeWidth={isSelected || node.cascadeImpacted ? 2.4 : 1.3}
                />
                {/* Device icon square badge */}
                <rect
                  x={9}
                  y={(cardH - 34) / 2}
                  width={34}
                  height={34}
                  rx={4}
                  fill={badgeColor}
                />
                <g transform={`translate(${14}, ${(cardH - 24) / 2})`}>
                  {renderSvgDeviceIcon(node.kind)}
                </g>

                <text
                  x={52}
                  y={node.isVirtualContainer ? 31 : 26}
                  fill={textMain}
                  fontSize={12.5}
                  fontWeight={700}
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                >
                  {title}
                </text>
                {!node.isVirtualContainer && (
                  <text
                    x={52}
                    y={44}
                    fill={textMuted}
                    fontSize={10.5}
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {sub}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};
