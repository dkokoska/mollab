import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Maximize2, Sparkles, X } from "lucide-react";
import type {
  DockingInteraction,
  Ligand2DAtom,
  Ligand2DGraph,
  ResistanceSiteItem,
} from "../types";

interface Props {
  ligand2d?: Ligand2DGraph | null;
  interactions: DockingInteraction[];
  resistanceSites?: ResistanceSiteItem[];
  ligandName?: string;
  audience?: "dual" | "plain" | "chemist";
  wide?: boolean;
}

const CPK_DARK: Record<string, string> = {
  C: "#cbd5e1",
  O: "#f87171",
  N: "#60a5fa",
  S: "#facc15",
  P: "#fb923c",
  F: "#34d399",
  CL: "#34d399",
  BR: "#fb7185",
  I: "#c084fc",
};

interface InteractionStyle {
  stroke: string;
  pillFill: string;
  pillBorder: string;
  textFill: string;
  dash?: string;
  width: number;
  plainDesc: (res: string, dist: number) => string;
}

const INTER_STYLE: Record<string, InteractionStyle> = {
  "Metal Anchor": {
    stroke: "#f59e0b",
    pillFill: "#451a03",
    pillBorder: "#fbbf24",
    textFill: "#fef3c7",
    dash: "6 2",
    width: 2.6,
    plainDesc: (res, dist) =>
      `Coordinates tightly onto the catalytic metal ion (${res}) at ${dist} Å — key anchor locking the molecule into the active site.`,
  },
  "H-Bond": {
    stroke: "#fbbf24",
    pillFill: "#2a1d06",
    pillBorder: "#f59e0b",
    textFill: "#fde68a",
    dash: "5 3",
    width: 2.0,
    plainDesc: (res, dist) =>
      `Forms a directional hydrogen bond with ${res} (${dist} Å) — acts like molecular Velcro stabilizing orientation.`,
  },
  "Salt Bridge": {
    stroke: "#e879f9",
    pillFill: "#33103b",
    pillBorder: "#e879f9",
    textFill: "#f5d0fe",
    dash: "4 2",
    width: 2.1,
    plainDesc: (res, dist) =>
      `Strong electrostatic (+) ↔ (−) charge attraction with ${res} (${dist} Å).`,
  },
  Hydrophobic: {
    stroke: "#22d3ee",
    pillFill: "#082936",
    pillBorder: "#06b6d4",
    textFill: "#cffafe",
    dash: "2 3",
    width: 1.5,
    plainDesc: (res, dist) =>
      `Greasy pocket contact against ${res} (${dist} Å) — drives water displacement and shape complementarity.`,
  },
  Clash: {
    stroke: "#fb7185",
    pillFill: "#3b0a18",
    pillBorder: "#f43f5e",
    textFill: "#ffe4e6",
    dash: "3 2",
    width: 2.2,
    plainDesc: (res, dist) =>
      `Steric bump / close contact with ${res} (${dist} Å < 2.0 Å) — may penalize binding unless protein side chain flexes.`,
  },
};

function normalizeResKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/^[A-Z]:/, "")
    .replace(/[^A-Z0-9]/g, "");
}

function matchTsrSite(
  residue: string,
  sites?: ResistanceSiteItem[]
): ResistanceSiteItem | undefined {
  if (!sites || sites.length === 0) return undefined;
  const norm = normalizeResKey(residue);
  return sites.find((s) => {
    const key = normalizeResKey(s.residue);
    return key.length >= 4 && (norm.includes(key) || key.includes(norm));
  });
}

function resolveLigandAtom(
  ligandAtomLabel: string,
  atoms: Ligand2DAtom[]
): Ligand2DAtom | undefined {
  if (!atoms.length) return undefined;
  const clean = (ligandAtomLabel || "").trim().toUpperCase();
  const exact = atoms.find((a) => a.label.toUpperCase() === clean);
  if (exact) return exact;
  const numMatch = clean.match(/(\d+)$/);
  if (numMatch) {
    const idx1Based = parseInt(numMatch[1], 10);
    if (!Number.isNaN(idx1Based) && idx1Based >= 1 && idx1Based <= atoms.length) {
      return atoms[idx1Based - 1];
    }
  }
  return atoms[0];
}

export const DockingInteractionMap2D: React.FC<Props> = ({
  ligand2d,
  interactions,
  resistanceSites,
  ligandName,
  audience = "dual",
  wide = false,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [hoveredAtomIdx, setHoveredAtomIdx] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isFullscreen]);

  const W = 540;
  const H = 360;
  const CX = W / 2;
  const CY = H / 2;
  const LIG_X0 = 158;
  const LIG_W = 224;
  const LIG_Y0 = 96;
  const LIG_H = 168;

  const { atomCoords, mappedContacts } = useMemo(() => {
    const atoms = ligand2d?.atoms ?? [];
    const coordByIdx = new Map<number, { x: number; y: number; atom: Ligand2DAtom }>();
    for (const a of atoms) {
      const sx = LIG_X0 + a.x * LIG_W;
      const sy = LIG_Y0 + a.y * LIG_H;
      coordByIdx.set(a.idx, { x: sx, y: sy, atom: a });
    }

    const capped = (interactions || []).slice(0, 14);
    const items = capped.map((inter, i) => {
      const matchedAtom = resolveLigandAtom(inter.ligand_atom, atoms);
      const atomPos = matchedAtom
        ? coordByIdx.get(matchedAtom.idx)
        : { x: CX, y: CY, atom: undefined };
      const ax = atomPos ? atomPos.x : CX;
      const ay = atomPos ? atomPos.y : CY;
      let angle = Math.atan2(ay - CY, ax - CX);
      if (Math.abs(ax - CX) < 4 && Math.abs(ay - CY) < 4) {
        angle = (i / Math.max(1, capped.length)) * Math.PI * 2 - Math.PI / 2;
      }
      return {
        idx: i,
        inter,
        atomIdx: matchedAtom?.idx ?? -1,
        ax,
        ay,
        angle,
        tsrSite: matchTsrSite(inter.residue, resistanceSites),
      };
    });

    // Angular repulsion pass on normalized [0, 2pi) sorted items to prevent pill overlap
    if (items.length > 1) {
      const sorted = [...items].sort((a, b) => a.angle - b.angle);
      const minGap = Math.min(0.42, (Math.PI * 2) / Math.max(items.length + 1, 6));
      for (let pass = 0; pass < 14; pass++) {
        for (let k = 0; k < sorted.length; k++) {
          const cur = sorted[k];
          const nxt = sorted[(k + 1) % sorted.length];
          let diff = nxt.angle - cur.angle;
          if (k === sorted.length - 1) diff += Math.PI * 2;
          if (diff < minGap) {
            const push = (minGap - diff) * 0.45;
            cur.angle -= push;
            nxt.angle += push;
          }
        }
      }
    }

    const RX = 205;
    const RY = 136;
    const placed = items.map((item) => {
      const px = CX + Math.cos(item.angle) * RX;
      const py = CY + Math.sin(item.angle) * RY;
      return {
        ...item,
        px,
        py,
        mx: item.ax * 0.46 + px * 0.54,
        my: item.ay * 0.46 + py * 0.54,
      };
    });

    return { atomCoords: coordByIdx, mappedContacts: placed };
  }, [ligand2d, interactions, resistanceSites]);

  const activeContact =
    selectedIdx !== null
      ? mappedContacts.find((c) => c.idx === selectedIdx) ?? null
      : hoveredAtomIdx !== null
      ? mappedContacts.find((c) => c.atomIdx === hoveredAtomIdx) ?? null
      : null;

  if (!ligand2d || !ligand2d.atoms || ligand2d.atoms.length === 0) {
    return (
      <div className="rounded-xl bg-[#0b1426] border border-slate-800 p-4 text-xs text-slate-400">
        2D ligand-pocket coordinate diagram unavailable for this cached entry — click <strong>Re-run GPU</strong> to compute 2D atom coordinates.
      </div>
    );
  }

  const renderCard = (fullscreen: boolean) => (
    <div className="rounded-xl bg-[#0b1426] border border-slate-800 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/90 bg-slate-950/60">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          <span>2D Ligand–Pocket Interaction Map (PoseView)</span>
          {ligandName && (
            <span className="text-[10px] text-slate-400 font-normal truncate max-w-[160px]">
              · {ligandName}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[9.5px] text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Metal/H-Bond
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-fuchsia-400 inline-block" /> Salt Bridge
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-cyan-400 inline-block" /> Hydrophobic
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-400 inline-block" /> Clash / TSR
          </span>
          {fullscreen ? (
            <button
              type="button"
              onClick={() => setIsFullscreen(false)}
              title="Close expanded view (Esc)"
              className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-semibold"
            >
              <X className="w-3 h-3" />
              Close
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              title="Expand 2D PoseView fullscreen"
              className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 text-[10px] font-semibold"
            >
              <Maximize2 className="w-3 h-3" />
              Expand
            </button>
          )}
        </div>
      </div>

      <div className="p-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={
            fullscreen
              ? "w-full h-auto max-h-[75vh] select-none"
              : wide
              ? "w-full h-auto max-h-[540px] select-none"
              : "w-full h-auto max-h-[340px] select-none"
          }
          role="img"
          aria-label="Interactive 2D ligand pocket interaction diagram"
          onMouseLeave={() => {
            setHoveredAtomIdx(null);
          }}
        >
          {/* Subtle pocket boundary ellipse */}
          <ellipse
            cx={CX}
            cy={CY}
            rx={155}
            ry={102}
            fill="rgba(15, 23, 42, 0.45)"
            stroke="#1e293b"
            strokeDasharray="4 4"
            strokeWidth={1}
          />

          {/* Connector lines between ligand atom and pocket residue pills */}
          {mappedContacts.map((c) => {
            const st = INTER_STYLE[c.inter.interaction_type] ?? INTER_STYLE.Hydrophobic;
            const isActive =
              activeContact === null ||
              activeContact.idx === c.idx ||
              (hoveredAtomIdx !== null && c.atomIdx === hoveredAtomIdx);
            return (
              <g
                key={`line-${c.idx}`}
                opacity={isActive ? 0.95 : 0.22}
                className="transition-opacity duration-150"
              >
                <line
                  x1={c.ax}
                  y1={c.ay}
                  x2={c.px}
                  y2={c.py}
                  stroke={st.stroke}
                  strokeWidth={st.width}
                  strokeDasharray={st.dash}
                  strokeLinecap="round"
                />
                <rect
                  x={c.mx - 17}
                  y={c.my - 8}
                  width={34}
                  height={16}
                  rx={4}
                  fill="#0b1426"
                  stroke={st.stroke}
                  strokeOpacity={0.5}
                  strokeWidth={0.8}
                />
                <text
                  x={c.mx}
                  y={c.my + 3.2}
                  textAnchor="middle"
                  fill={st.textFill}
                  fontSize="8.5"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fontWeight={600}
                >
                  {c.inter.distance_angstrom.toFixed(1)}Å
                </text>
              </g>
            );
          })}

          {/* Ligand Bonds */}
          {(ligand2d.bonds || []).map((b, bi) => {
            const p1 = atomCoords.get(b.a1);
            const p2 = atomCoords.get(b.a2);
            if (!p1 || !p2) return null;
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy) || 1;
            const nx = (-dy / len) * 2.5;
            const ny = (dx / len) * 2.5;

            if (b.order >= 2 && b.order < 3) {
              return (
                <g key={`bond-${bi}`}>
                  <line
                    x1={p1.x + nx * 0.75}
                    y1={p1.y + ny * 0.75}
                    x2={p2.x + nx * 0.75}
                    y2={p2.y + ny * 0.75}
                    stroke="#cbd5e1"
                    strokeWidth={1.7}
                    strokeLinecap="round"
                  />
                  <line
                    x1={p1.x - nx * 0.75}
                    y1={p1.y - ny * 0.75}
                    x2={p2.x - nx * 0.75}
                    y2={p2.y - ny * 0.75}
                    stroke={b.aromatic ? "#94a3b8" : "#cbd5e1"}
                    strokeWidth={1.3}
                    strokeDasharray={b.aromatic ? "3 2" : undefined}
                    strokeLinecap="round"
                  />
                </g>
              );
            }
            if (b.order >= 3) {
              return (
                <g key={`bond-${bi}`}>
                  <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#e2e8f0" strokeWidth={1.7} />
                  <line x1={p1.x + nx * 1.1} y1={p1.y + ny * 1.1} x2={p2.x + nx * 1.1} y2={p2.y + ny * 1.1} stroke="#cbd5e1" strokeWidth={1.1} />
                  <line x1={p1.x - nx * 1.1} y1={p1.y - ny * 1.1} x2={p2.x - nx * 1.1} y2={p2.y - ny * 1.1} stroke="#cbd5e1" strokeWidth={1.1} />
                </g>
              );
            }
            return (
              <line
                key={`bond-${bi}`}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="#cbd5e1"
                strokeWidth={b.aromatic ? 1.8 : 1.9}
                strokeDasharray={b.aromatic ? "4 2" : undefined}
                strokeLinecap="round"
              />
            );
          })}

          {/* Ligand Atoms (heteroatoms labeled, interacting atoms highlighted) */}
          {ligand2d.atoms.map((a) => {
            const pos = atomCoords.get(a.idx);
            if (!pos) return null;
            const symUp = a.symbol.toUpperCase();
            const isCarbon = symUp === "C";
            const hasContact = mappedContacts.some((c) => c.atomIdx === a.idx);
            const isHovered = hoveredAtomIdx === a.idx || activeContact?.atomIdx === a.idx;
            const color = CPK_DARK[symUp] || "#e2e8f0";

            return (
              <g
                key={`atom-${a.idx}`}
                transform={`translate(${pos.x}, ${pos.y})`}
                onMouseEnter={() => setHoveredAtomIdx(a.idx)}
                onClick={() => {
                  const hit = mappedContacts.find((c) => c.atomIdx === a.idx);
                  if (hit) setSelectedIdx((prev) => (prev === hit.idx ? null : hit.idx));
                }}
                className={hasContact ? "cursor-pointer" : undefined}
              >
                {hasContact && (
                  <circle
                    r={isHovered ? 10 : 7.5}
                    fill={isHovered ? "rgba(34,211,238,0.22)" : "rgba(251,191,36,0.14)"}
                    stroke={isHovered ? "#22d3ee" : "#fbbf24"}
                    strokeWidth={1.1}
                  />
                )}
                {!isCarbon && (
                  <>
                    <circle r={7.2} fill="#0b1426" />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={color}
                      fontSize="10.5"
                      fontWeight={700}
                      fontFamily="ui-sans-serif, system-ui, sans-serif"
                    >
                      {a.symbol}
                      {(a.formal_charge ?? 0) > 0 ? "+" : (a.formal_charge ?? 0) < 0 ? "−" : ""}
                    </text>
                  </>
                )}
                {isCarbon && hasContact && (
                  <circle r={2.8} fill="#22d3ee" />
                )}
              </g>
            );
          })}

          {/* Surrounding Pocket Residue Pills */}
          {mappedContacts.map((c) => {
            const st = INTER_STYLE[c.inter.interaction_type] ?? INTER_STYLE.Hydrophobic;
            const isActive = activeContact === null || activeContact.idx === c.idx;
            const isSelected = selectedIdx === c.idx;
            const label = c.inter.residue;
            const pillW = Math.max(58, label.length * 7.2 + (c.tsrSite ? 22 : 12));
            return (
              <g
                key={`pill-${c.idx}`}
                transform={`translate(${c.px}, ${c.py})`}
                opacity={isActive ? 1 : 0.35}
                onMouseEnter={() => setSelectedIdx(c.idx)}
                onClick={() => setSelectedIdx((prev) => (prev === c.idx ? null : c.idx))}
                className="cursor-pointer transition-opacity duration-150"
              >
                {c.tsrSite && (
                  <rect
                    x={-pillW / 2 - 3}
                    y={-14}
                    width={pillW + 6}
                    height={28}
                    rx={14}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth={1.3}
                    strokeOpacity={0.85}
                  />
                )}
                <rect
                  x={-pillW / 2}
                  y={-11}
                  width={pillW}
                  height={22}
                  rx={11}
                  fill={st.pillFill}
                  stroke={isSelected ? "#ffffff" : st.pillBorder}
                  strokeWidth={isSelected ? 1.8 : 1.2}
                />
                <text
                  x={c.tsrSite ? -8 : 0}
                  y={0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={st.textFill}
                  fontSize="9.5"
                  fontWeight={700}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {label}
                </text>
                {c.tsrSite && (
                  <g transform={`translate(${pillW / 2 - 12}, 0)`}>
                    <rect x={-9} y={-6} width={18} height={12} rx={3} fill="#be123c" />
                    <text
                      x={0}
                      y={0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#ffe4e6"
                      fontSize="7"
                      fontWeight={800}
                    >
                      TSR
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive Contact Detail Bar */}
      <div className="px-3 py-2 border-t border-slate-800/90 bg-slate-950/75 text-[11px] min-h-[42px] flex flex-wrap items-center justify-between gap-2">
        {activeContact ? (
          <div className="space-y-0.5 w-full">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                <span className="font-mono text-cyan-200">{activeContact.inter.residue}</span>
                <span className="text-slate-500">·</span>
                <span className="text-amber-200">{activeContact.inter.interaction_type}</span>
                {activeContact.tsrSite && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-rose-200 text-[9.5px] font-bold">
                    <AlertTriangle className="w-2.5 h-2.5" />
                    TSR {activeContact.tsrSite.mutation} ({activeContact.tsrSite.risk})
                  </span>
                )}
              </div>
              {audience !== "plain" && (
                <span className="font-mono text-[10.5px] text-slate-300">
                  {activeContact.inter.ligand_atom} ↔ {activeContact.inter.receptor_atom} ({activeContact.inter.distance_angstrom} Å)
                </span>
              )}
            </div>
            {audience !== "chemist" && (
              <p className="text-slate-300 leading-snug">
                {(INTER_STYLE[activeContact.inter.interaction_type] ?? INTER_STYLE.Hydrophobic).plainDesc(
                  activeContact.inter.residue,
                  activeContact.inter.distance_angstrom
                )}
                {activeContact.tsrSite ? ` Resistance watch: ${activeContact.tsrSite.note}` : ""}
              </p>
            )}
          </div>
        ) : (
          <span className="text-slate-400">
            Hover or click any pocket residue pill or glowing ligand atom to inspect contact geometry &amp; TSR alerts ({mappedContacts.length} mapped contacts).
          </span>
        )}
      </div>
    </div>
  );

  return (
    <>
      {renderCard(false)}
      {isFullscreen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
          onClick={() => setIsFullscreen(false)}
        >
          <div className="w-full max-w-6xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {renderCard(true)}
          </div>
        </div>
      )}
    </>
  );
};
