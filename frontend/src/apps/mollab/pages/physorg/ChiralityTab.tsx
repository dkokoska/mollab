import React, { useEffect, useState } from "react";
import { CheckCircle2, FlipHorizontal2, Layers, Sparkles } from "lucide-react";
import { mollabApi } from "../../api";
import { Viewer3D } from "../../components/Viewer3D";
import type { StereochemBlock } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  activeSmiles: string;
  baseSvg: string;
  stereochemistry: StereochemBlock;
  audience: "dual" | "plain" | "chemist";
}

export const ChiralityTab: React.FC<Props> = ({
  activeSmiles,
  baseSvg,
  stereochemistry,
  audience,
}) => {
  const [mirrorMode, setMirrorMode] = useState<"side_by_side" | "superimpose">("side_by_side");
  const [hlSvg, setHlSvg] = useState<string>(baseSvg);
  const [selectedCenterIdx, setSelectedCenterIdx] = useState<number | null>(null);

  useEffect(() => {
    setSelectedCenterIdx(null);
    if (!stereochemistry.chiral_atom_indices.length) {
      setHlSvg(baseSvg);
      return;
    }
    let active = true;
    mollabApi
      .getSpectraHighlightSvg(activeSmiles, stereochemistry.chiral_atom_indices, "emerald")
      .then((res) => {
        if (active) setHlSvg(res.svg);
      })
      .catch(() => {
        if (active) setHlSvg(baseSvg);
      });
    return () => {
      active = false;
    };
  }, [activeSmiles, baseSvg, stereochemistry]);

  const focusCenter = (atomIdx: number) => {
    setSelectedCenterIdx(atomIdx);
    mollabApi
      .getSpectraHighlightSvg(activeSmiles, [atomIdx], "cyan")
      .then((res) => setHlSvg(res.svg))
      .catch(() => {});
  };

  return (
    <div className="space-y-4">
      {/* Top Chirality Classification & Superposition Mode Toggle */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-lg border font-bold text-xs ${
                stereochemistry.superimposable
                  ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                  : "bg-violet-500/15 border-violet-500/45 text-violet-200"
              }`}
            >
              {stereochemistry.classification}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-cyan-200">
              Best 3D Mirror Overlap RMSD: {stereochemistry.mirror_rmsd_a.toFixed(2)} Å
            </span>
          </div>

          {audience !== "chemist" && (
            <p className="text-[11.5px] text-slate-200 leading-relaxed">
              <strong className="text-emerald-300">Plain English: </strong>
              {stereochemistry.plain_summary}
            </p>
          )}
          {audience !== "plain" && (
            <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
              <strong className="text-cyan-300 font-sans">Chemist Detail: </strong>
              {stereochemistry.chemist_summary}
            </p>
          )}
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px] shrink-0">
          <button
            type="button"
            onClick={() => setMirrorMode("side_by_side")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-semibold transition whitespace-nowrap ${
              mirrorMode === "side_by_side"
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            <span>Side-by-Side Mirror Plane</span>
          </button>
          <button
            type="button"
            onClick={() => setMirrorMode("superimpose")}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-semibold transition whitespace-nowrap ${
              mirrorMode === "superimpose"
                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Superimposed Enantiomer Test</span>
          </button>
        </div>
      </div>

      {/* 3D Mirror Stage + CIP Center Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8">
          {mirrorMode === "side_by_side" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 relative">
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-100">Original Molecule (Left Hand)</span>
                  <span className="text-slate-400 font-mono">As Drawn</span>
                </div>
                <Viewer3D height={340} ligandMolblock={stereochemistry.original_molblock} />
              </div>

              <div className="bg-[#0d1424] border border-cyan-500/35 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-cyan-200">3D Mirror Image (Right Hand)</span>
                  <span className="text-cyan-300 font-mono">Reflected Across Mirror</span>
                </div>
                <Viewer3D
                  height={340}
                  ligandMolblock={stereochemistry.mirror_molblock}
                  mirrorPlaneX={0}
                />
              </div>
            </div>
          ) : (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                  Kabsch 3D Alignment: Original (Jmol Sticks) vs. Mirror Image (Glowing Cyan)
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    stereochemistry.superimposable ? "text-emerald-300" : "text-amber-300"
                  }`}
                >
                  {stereochemistry.superimposable && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {stereochemistry.superimposable
                    ? "Exact Overlap (RMSD 0.00 Å)"
                    : `Cannot Superimpose (Mismatched RMSD ${stereochemistry.mirror_rmsd_a.toFixed(2)} Å)`}
                </span>
              </div>
              <Viewer3D
                height={360}
                ligandMolblock={stereochemistry.original_molblock}
                overlayLigandMolblock={stereochemistry.aligned_mirror_molblock}
              />
            </div>
          )}
        </div>

        {/* Right: 2D Highlight + CIP Priority Rules */}
        <div className="xl:col-span-4 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="font-bold text-xs text-slate-100">
            CIP Stereocenters &amp; Priority Rules
          </div>

          <SafeSvg
            className="mol-svg-dark rounded-xl border border-slate-800 overflow-hidden flex items-center justify-center p-1 [&>svg]:w-full [&>svg]:max-h-[200px]"
            svg={hlSvg}
          />

          {stereochemistry.chiral_centers.length === 0 ? (
            <div className="text-[11px] text-slate-400">
              No tetrahedral sp³ chiral centers detected. Try <strong>(R)-Limonene</strong>, <strong>Meso-Tartaric Acid</strong>, or <strong>(S)-Ibuprofen</strong>!
            </div>
          ) : (
            <div className="space-y-2">
              {stereochemistry.chiral_centers.map((c) => {
                const isSel = selectedCenterIdx === c.atom_idx;
                return (
                  <button
                    key={c.atom_idx}
                    type="button"
                    onClick={() => focusCenter(c.atom_idx)}
                    className={`w-full text-left rounded-lg border p-2.5 space-y-1 transition ${
                      isSel
                        ? "bg-cyan-500/15 border-cyan-400 text-slate-100"
                        : "bg-slate-900/70 hover:bg-slate-800 border-slate-800 text-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs">{c.atom_label}</span>
                      <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-500/40 text-violet-200 font-mono font-bold text-[10.5px]">
                        ({c.cip_label})
                      </span>
                    </div>
                    <div className="text-[10.5px] font-mono text-cyan-300">
                      CIP Priority: {c.priority_order}
                    </div>
                    {audience !== "chemist" && (
                      <div className="text-[10.5px] text-slate-400">{c.plain_english}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {stereochemistry.double_bonds.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-slate-800">
              <div className="text-[10.5px] font-bold text-slate-300">Alkene E/Z Geometry:</div>
              <div className="flex flex-wrap gap-1.5">
                {stereochemistry.double_bonds.map((db, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[10px] text-emerald-200"
                  >
                    {db.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
