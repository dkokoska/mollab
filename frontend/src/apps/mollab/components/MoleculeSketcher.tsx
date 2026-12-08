import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Eraser, Link2, Redo2, Sparkles, Undo2 } from "lucide-react";
import { mollabApi } from "../api";
import type { SketchGraphResponse } from "../types";

interface Props {
  smiles: string;
  onApply: (newSmiles: string) => void;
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

export const MoleculeSketcher: React.FC<Props> = ({ smiles, onApply }) => {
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

  const loadGraph = useCallback(async (targetSmiles: string) => {
    const seq = ++reqSeqRef.current;
    setBusy(true);
    setErr(null);
    try {
      const res = await mollabApi.getSketchGraph(targetSmiles);
      if (seq === reqSeqRef.current) {
        setGraph(res);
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
    void loadGraph(smiles);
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
          <svg viewBox="0 0 400 260" className="w-full h-[220px] select-none">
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
          <div className="h-[220px] flex items-center justify-center text-slate-500">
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

      {/* Live What-If Readout + Apply CTA */}
      {graph && (
        <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2 space-y-2">
          {graph.change_summary && (
            <div className="text-[10px] font-medium text-emerald-300 truncate">
              {graph.change_summary}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
            <div className="flex flex-wrap gap-2 text-slate-300 tabular-nums">
              <span>MW {graph.descriptors.mw}</span>
              <span>cLogP {graph.descriptors.clogp}</span>
              <span>TPSA {graph.descriptors.tpsa}</span>
              <span className="text-emerald-300">QED {graph.descriptors.qed}</span>
            </div>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
              {graph.boiled_egg.region}
            </span>
          </div>

          {graph.deltas && (
            <div className="flex flex-wrap gap-1.5 text-[9.5px] font-mono tabular-nums">
              {[
                { label: "ΔMW", v: graph.deltas.mw },
                { label: "ΔlogP", v: graph.deltas.clogp },
                { label: "ΔTPSA", v: graph.deltas.tpsa },
                { label: "ΔQED", v: graph.deltas.qed },
              ].map((dl) =>
                dl.v != null && dl.v !== 0 ? (
                  <span
                    key={dl.label}
                    className={`px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 ${
                      dl.label === "ΔQED"
                        ? dl.v > 0
                          ? "text-emerald-300"
                          : "text-amber-300"
                        : "text-cyan-300"
                    }`}
                  >
                    {dl.label} {dl.v > 0 ? `+${dl.v}` : dl.v}
                  </span>
                ) : null
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => onApply(graph.canonical_smiles)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
          >
            <Check className="w-3.5 h-3.5" />
            Apply Edit &amp; Run GPU ADMET Profile
          </button>
        </div>
      )}
    </div>
  );
};
