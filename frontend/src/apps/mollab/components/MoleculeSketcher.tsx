import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Eraser, Link2, Plus, Redo2, RotateCcw, Sparkles, Undo2 } from "lucide-react";
import { mollabApi } from "../api";
import type { DomainProfileId, SketchGraphResponse } from "../types";

interface Props {
  smiles: string;
  onApply: (newSmiles: string) => void;
  domainProfile?: DomainProfileId;
  parentName?: string;
  onPinToWorkingSet?: (smiles: string, name: string) => void;
  expanded?: boolean;
}

type ToolMode = "attach" | "element" | "bond" | "delete";

const ELEMENTS = ["C", "N", "O", "F", "Cl", "S", "Br"];

const SUBSTITUENTS = [
  { key: "CH3", label: "-CH3" },
  { key: "F", label: "-F" },
  { key: "Cl", label: "-Cl" },
  { key: "OH", label: "-OH" },
  { key: "OCH3", label: "-OCH3" },
  { key: "NH2", label: "-NH2" },
  { key: "CF3", label: "-CF3" },
  { key: "CN", label: "-CN" },
  { key: "COOH", label: "-COOH" },
  { key: "CONH2", label: "-CONH2" },
  { key: "Ph", label: "-Ph" },
  { key: "cPr", label: "-cPr" },
  { key: "SO2NH2", label: "-SO2NH2" },
];

const BIOISOSTERES = [
  { key: "phenyl_to_pyridine", label: "Ph→Pyr" },
  { key: "methyl_to_cf3", label: "Me→CF3" },
  { key: "add_fluoro", label: "+Ar-F" },
  { key: "oh_to_och3", label: "OH→OMe" },
  { key: "ester_to_amide", label: "Ester→Amide" },
  { key: "acid_to_tetrazole", label: "Acid→Tetrazole" },
];

const ATOM_COLOR: Record<string, string> = {
  C: "#cbd5e1",
  N: "#38bdf8",
  O: "#fb7185",
  F: "#34d399",
  Cl: "#4ade80",
  Br: "#fb923c",
  S: "#fbbf24",
  P: "#a78bfa",
  I: "#c084fc",
};

export const MoleculeSketcher: React.FC<Props> = ({
  smiles,
  onApply,
  domainProfile = "agro_herbicide",
  parentName,
  onPinToWorkingSet,
  expanded = false,
}) => {
  const [parentGraph, setParentGraph] = useState<SketchGraphResponse | null>(null);
  const [graph, setGraph] = useState<SketchGraphResponse | null>(null);
  const [history, setHistory] = useState<string[]>([smiles]);
  const [histIdx, setHistIdx] = useState(0);
  const [mode, setMode] = useState<ToolMode>("attach");
  const [selectedGroup, setSelectedGroup] = useState("F");
  const [selectedElem, setSelectedElem] = useState("N");
  const [bondFirstAtom, setBondFirstAtom] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reqSeqRef = useRef(0);

  const loadGraph = useCallback(async (targetSmiles: string, isInitialParent = false) => {
    const seq = ++reqSeqRef.current;
    setBusy(true);
    setErr(null);
    try {
      const res = await mollabApi.getSketchGraph(targetSmiles);
      if (seq === reqSeqRef.current) {
        setGraph(res);
        if (isInitialParent) {
          setParentGraph(res);
        }
      }
    } catch (e) {
      if (seq === reqSeqRef.current) {
        setErr(e instanceof Error ? e.message : "Could not load 2D sketch graph.");
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setBusy(false);
      }
    }
  }, []);

  useEffect(() => {
    setHistory([smiles]);
    setHistIdx(0);
    setBondFirstAtom(null);
    setParentGraph(null);
    void loadGraph(smiles, true);
  }, [smiles, loadGraph]);

  const currentSmiles = history[histIdx] ?? smiles;

  const commitMutation = async (payload: {
    action: string;
    atom_idx?: number;
    target_atom_idx?: number;
    value?: string;
  }) => {
    const seq = ++reqSeqRef.current;
    setBusy(true);
    setErr(null);
    try {
      const res = await mollabApi.mutateSketch({
        smiles: currentSmiles,
        ...payload,
      });
      if (seq !== reqSeqRef.current) return;
      setGraph(res);
      const nextHist = history.slice(0, histIdx + 1);
      nextHist.push(res.canonical_smiles);
      setHistory(nextHist);
      setHistIdx(nextHist.length - 1);
      setBondFirstAtom(null);
    } catch (e) {
      if (seq === reqSeqRef.current) {
        setErr(e instanceof Error ? e.message : "Invalid chemical edit");
      }
    } finally {
      if (seq === reqSeqRef.current) {
        setBusy(false);
      }
    }
  };

  const handleAtomClick = (idx: number) => {
    if (busy) return;
    if (mode === "attach") {
      void commitMutation({ action: "attach_group", atom_idx: idx, value: selectedGroup });
    } else if (mode === "element") {
      void commitMutation({ action: "replace_element", atom_idx: idx, value: selectedElem });
    } else if (mode === "delete") {
      void commitMutation({ action: "delete_atom", atom_idx: idx });
    } else if (mode === "bond") {
      if (bondFirstAtom === null) {
        setBondFirstAtom(idx);
      } else if (bondFirstAtom === idx) {
        setBondFirstAtom(null);
      } else {
        void commitMutation({ action: "add_bond", atom_idx: bondFirstAtom, target_atom_idx: idx });
      }
    }
  };

  const handleBondClick = (a1: number, a2: number) => {
    if (busy) return;
    if (mode === "delete") {
      void commitMutation({ action: "delete_bond", atom_idx: a1, target_atom_idx: a2 });
    } else {
      void commitMutation({ action: "cycle_bond", atom_idx: a1, target_atom_idx: a2 });
    }
  };

  const stepHistory = (dir: -1 | 1) => {
    const nextIdx = histIdx + dir;
    if (nextIdx < 0 || nextIdx >= history.length) return;
    setHistIdx(nextIdx);
    setBondFirstAtom(null);
    void loadGraph(history[nextIdx]);
  };

  const renderBondLines = (b: SketchGraphResponse["bonds"][number]) => {
    if (!graph) return null;
    const a1 = graph.atoms[b.a1];
    const a2 = graph.atoms[b.a2];
    if (!a1 || !a2) return null;
    const dx = a2.x - a1.x;
    const dy = a2.y - a1.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 2.6;
    const ny = (dx / len) * 2.6;

    return (
      <g
        key={b.idx}
        onClick={() => handleBondClick(b.a1, b.a2)}
        className="cursor-pointer group"
      >
        {/* Wider invisible hit-target */}
        <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke="transparent" strokeWidth={11} />
        {b.order === 2 || b.order === 1.5 ? (
          <>
            <line
              x1={a1.x + nx}
              y1={a1.y + ny}
              x2={a2.x + nx}
              y2={a2.y + ny}
              stroke="#94a3b8"
              strokeWidth={1.8}
              className="group-hover:stroke-cyan-400"
            />
            <line
              x1={a1.x - nx}
              y1={a1.y - ny}
              x2={a2.x - nx}
              y2={a2.y - ny}
              stroke={b.is_aromatic ? "#38bdf8" : "#94a3b8"}
              strokeWidth={b.is_aromatic ? 1.4 : 1.8}
              strokeDasharray={b.is_aromatic ? "3 2" : undefined}
              className="group-hover:stroke-cyan-400"
            />
          </>
        ) : b.order === 3 ? (
          <>
            <line x1={a1.x} y1={a1.y} x2={a2.x} y2={a2.y} stroke="#94a3b8" strokeWidth={1.6} />
            <line x1={a1.x + nx * 1.4} y1={a1.y + ny * 1.4} x2={a2.x + nx * 1.4} y2={a2.y + ny * 1.4} stroke="#94a3b8" strokeWidth={1.4} />
            <line x1={a1.x - nx * 1.4} y1={a1.y - ny * 1.4} x2={a2.x - nx * 1.4} y2={a2.y - ny * 1.4} stroke="#94a3b8" strokeWidth={1.4} />
          </>
        ) : (
          <line
            x1={a1.x}
            y1={a1.y}
            x2={a2.x}
            y2={a2.y}
            stroke="#cbd5e1"
            strokeWidth={2.0}
            className="group-hover:stroke-cyan-400"
          />
        )}
      </g>
    );
  };

  return (
    <div className="space-y-2.5 text-xs">
      {/* Mode Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => {
              setMode("attach");
              setBondFirstAtom(null);
            }}
            className={`px-2 py-1 rounded border text-[10px] font-semibold ${
              mode === "attach"
                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                : "bg-slate-900 border-slate-700 text-slate-400"
            }`}
          >
            + Group
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("element");
              setBondFirstAtom(null);
            }}
            className={`px-2 py-1 rounded border text-[10px] font-semibold ${
              mode === "element"
                ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-200"
                : "bg-slate-900 border-slate-700 text-slate-400"
            }`}
          >
            Atom Swap
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("bond");
              setBondFirstAtom(null);
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold ${
              mode === "bond"
                ? "bg-violet-500/20 border-violet-500/50 text-violet-200"
                : "bg-slate-900 border-slate-700 text-slate-400"
            }`}
          >
            <Link2 className="w-3 h-3" />
            Bond
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("delete");
              setBondFirstAtom(null);
            }}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold ${
              mode === "delete"
                ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                : "bg-slate-900 border-slate-700 text-slate-400"
            }`}
          >
            <Eraser className="w-3 h-3" />
            Erase
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={histIdx <= 0 || busy}
            onClick={() => stepHistory(-1)}
            title="Undo sketch edit"
            className="p-1 rounded bg-slate-900 border border-slate-700 text-slate-300 disabled:opacity-40"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={histIdx >= history.length - 1 || busy}
            onClick={() => stepHistory(1)}
            title="Redo sketch edit"
            className="p-1 rounded bg-slate-900 border border-slate-700 text-slate-300 disabled:opacity-40"
          >
            <Redo2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Sub-palette for current mode */}
      {mode === "attach" && (
        <div className="flex flex-wrap gap-1">
          {SUBSTITUENTS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSelectedGroup(s.key)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                selectedGroup === s.key
                  ? "bg-emerald-500/25 border-emerald-400 text-emerald-100"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      {mode === "element" && (
        <div className="flex flex-wrap gap-1">
          {ELEMENTS.map((el) => (
            <button
              key={el}
              type="button"
              onClick={() => setSelectedElem(el)}
              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                selectedElem === el
                  ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              {el}
            </button>
          ))}
        </div>
      )}

      {mode === "bond" && (
        <div className="text-[10px] text-violet-300 bg-violet-500/10 border border-violet-500/25 rounded px-2 py-1">
          {bondFirstAtom === null
            ? "Click any bond to cycle Single/Double/Triple, or click 2 atoms to connect them."
            : `Select second atom to bond with atom #${bondFirstAtom}.`}
        </div>
      )}

      {/* Interactive SVG Canvas */}
      <div className="relative rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
        {graph ? (
          <svg
            viewBox="0 0 400 260"
            className={`w-full select-none transition-[height] duration-150 ${
              expanded ? "h-[480px]" : "h-[220px]"
            }`}
          >
            {graph.bonds.map((b) => renderBondLines(b))}
            {graph.atoms.map((a) => {
              const isSelected = bondFirstAtom === a.idx;
              const showLabel = a.symbol !== "C" || a.formal_charge !== 0 || a.degree <= 1;
              const col = ATOM_COLOR[a.symbol] || "#e2e8f0";
              return (
                <g
                  key={a.idx}
                  onClick={() => handleAtomClick(a.idx)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={a.x}
                    cy={a.y}
                    r={isSelected ? 12 : 9.5}
                    fill={showLabel ? "#0b1222" : "transparent"}
                    stroke={isSelected ? "#a78bfa" : "transparent"}
                    strokeWidth={2}
                    className="hover:fill-slate-800/80 hover:stroke-cyan-400/70"
                  />
                  {showLabel ? (
                    <text
                      x={a.x}
                      y={a.y + 3.5}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight="700"
                      fill={col}
                    >
                      {a.symbol}
                    </text>
                  ) : (
                    <circle
                      cx={a.x}
                      cy={a.y}
                      r={3.2}
                      fill="#475569"
                      className="hover:fill-cyan-400"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        ) : (
          <div
            className={`${
              expanded ? "h-[480px]" : "h-[220px]"
            } flex items-center justify-center text-slate-500`}
          >
            Loading interactive 2D graph...
          </div>
        )}
        {busy && (
          <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-[10px] text-cyan-300">
            Updating...
          </div>
        )}
      </div>

      {/* Quick Bioisosteres */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="inline-flex items-center gap-1 text-[10px] text-violet-300 font-medium mr-1">
          <Sparkles className="w-3 h-3" />
          Quick Swaps:
        </span>
        {BIOISOSTERES.map((b) => (
          <button
            key={b.key}
            type="button"
            disabled={busy}
            onClick={() => void commitMutation({ action: "bioisostere", value: b.key })}
            className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-violet-500/20 border border-slate-800 hover:border-violet-500/40 text-[10px] text-slate-300"
          >
            {b.label}
          </button>
        ))}
      </div>

      {err && (
        <div className="text-[10.5px] text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded px-2 py-1">
          {err}
        </div>
      )}

      {/* Live Parent vs. Edit Readout + Apply CTA */}
      {graph && (() => {
        const isEdited = Boolean(parentGraph && graph.canonical_smiles !== parentGraph.canonical_smiles);
        const isAgro = domainProfile.startsWith("agro_");
        const round2 = (n: number) => Math.round(n * 100) / 100;
        const round1 = (n: number) => Math.round(n * 10) / 10;

        const parentDeltas = isEdited && parentGraph
          ? {
              mw: round2(graph.descriptors.mw - parentGraph.descriptors.mw),
              clogp: round2(graph.descriptors.clogp - parentGraph.descriptors.clogp),
              tpsa: round2(graph.descriptors.tpsa - parentGraph.descriptors.tpsa),
              qed: Math.round((graph.descriptors.qed - parentGraph.descriptors.qed) * 1000) / 1000,
              pka:
                graph.dominant_pka != null && parentGraph.dominant_pka != null
                  ? round2(graph.dominant_pka - parentGraph.dominant_pka)
                  : null,
              agroScore:
                graph.agro_herbicide_score != null && parentGraph.agro_herbicide_score != null
                  ? round1(graph.agro_herbicide_score - parentGraph.agro_herbicide_score)
                  : null,
              alerts:
                graph.alerts_count != null && parentGraph.alerts_count != null
                  ? graph.alerts_count - parentGraph.alerts_count
                  : null,
              dt50:
                graph.soil_dt50_days != null && parentGraph.soil_dt50_days != null
                  ? round1(graph.soil_dt50_days - parentGraph.soil_dt50_days)
                  : null,
            }
          : null;

        const mobilityChanged =
          isEdited &&
          parentGraph?.agro_mobility_class &&
          graph.agro_mobility_class &&
          parentGraph.agro_mobility_class !== graph.agro_mobility_class;

        return (
          <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2 space-y-2">
            {(graph.change_summary || isEdited) && (
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] font-medium text-emerald-300 truncate">
                  {graph.change_summary || "Modified structure vs. parent"}
                </div>
                {isEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      setHistory([smiles]);
                      setHistIdx(0);
                      setBondFirstAtom(null);
                      if (parentGraph) {
                        setGraph(parentGraph);
                      } else {
                        void loadGraph(smiles, true);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[9.5px] text-slate-300 shrink-0"
                    title="Reset sketch back to parent molecule"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    Reset
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
              <div className="flex flex-wrap gap-2 text-slate-300 tabular-nums">
                <span>MW {graph.descriptors.mw}</span>
                <span>cLogP {graph.descriptors.clogp}</span>
                <span>TPSA {graph.descriptors.tpsa}</span>
                {graph.dominant_pka != null && (
                  <span className="text-amber-200">pKa {graph.dominant_pka}</span>
                )}
                <span className="text-emerald-300">
                  {isAgro && graph.agro_herbicide_score != null
                    ? `Agro ${graph.agro_herbicide_score}`
                    : `QED ${graph.descriptors.qed}`}
                </span>
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 truncate max-w-[155px]">
                {isAgro && graph.agro_mobility_class
                  ? graph.agro_mobility_class.split(" (")[0]
                  : graph.boiled_egg.region}
              </span>
            </div>

            {parentDeltas && (
              <div className="bg-slate-950/80 border border-cyan-500/25 rounded p-1.5 space-y-1">
                <div className="flex items-center justify-between text-[9.5px] uppercase tracking-wider font-semibold text-cyan-300">
                  <span>Parent vs. Edit Δ</span>
                  {isAgro && graph.alerts_count != null && (
                    <span className="text-slate-400 font-mono">
                      Alerts: {parentGraph?.alerts_count ?? 0} → {graph.alerts_count}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 text-[9.5px] font-mono tabular-nums">
                  {[
                    { label: "ΔMW", v: parentDeltas.mw, goodWhen: "neutral" as const },
                    { label: "ΔcLogP", v: parentDeltas.clogp, goodWhen: "neutral" as const },
                    { label: "ΔTPSA", v: parentDeltas.tpsa, goodWhen: "neutral" as const },
                    ...(parentDeltas.pka != null ? [{ label: "ΔpKa", v: parentDeltas.pka, goodWhen: "neutral" as const }] : []),
                    ...(isAgro && parentDeltas.agroScore != null
                      ? [{ label: "ΔAgro", v: parentDeltas.agroScore, goodWhen: "pos" as const }]
                      : [{ label: "ΔQED", v: parentDeltas.qed, goodWhen: "pos" as const }]),
                    ...(parentDeltas.alerts != null
                      ? [{ label: "ΔAlerts", v: parentDeltas.alerts, goodWhen: "neg" as const }]
                      : []),
                    ...(isAgro && parentDeltas.dt50 != null
                      ? [{ label: "ΔDT50d", v: parentDeltas.dt50, goodWhen: "neg" as const }]
                      : []),
                  ].map((dl) =>
                    dl.v != null && dl.v !== 0 ? (
                      <span
                        key={dl.label}
                        className={`px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 ${
                          dl.goodWhen === "pos"
                            ? dl.v > 0
                              ? "text-emerald-300 border-emerald-500/35"
                              : "text-amber-300"
                            : dl.goodWhen === "neg"
                            ? dl.v < 0
                              ? "text-emerald-300 border-emerald-500/35"
                              : "text-rose-300 border-rose-500/35"
                            : "text-cyan-300"
                        }`}
                      >
                        {dl.label} {dl.v > 0 ? `+${dl.v}` : dl.v}
                      </span>
                    ) : null
                  )}
                  {mobilityChanged && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-sans">
                      {parentGraph?.agro_mobility_class?.split(" (")[0]} →{" "}
                      {graph.agro_mobility_class?.split(" (")[0]}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onApply(graph.canonical_smiles)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
              >
                <Check className="w-3.5 h-3.5" />
                Apply &amp; Profile
              </button>
              {onPinToWorkingSet && isEdited && (
                <button
                  type="button"
                  onClick={() =>
                    onPinToWorkingSet(
                      graph.canonical_smiles,
                      `${parentName || "Mol"}-edit`
                    )
                  }
                  title="Pin edited analog directly to Working Set"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-200 font-semibold text-[11px] shrink-0"
                >
                  <Plus className="w-3 h-3" />
                  Working Set
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
