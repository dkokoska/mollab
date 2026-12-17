import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Compass,
  FileCode2,
  Radar,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { Viewer3D } from "../../components/Viewer3D";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type { DockingTargetItem, PocketDetectResponse } from "../../types";

interface Props {
  targets: DockingTargetItem[];
  selectedPdb: string;
  activeSmiles: string;
  activeName: string;
  audience: "dual" | "plain" | "chemist";
  res: PocketDetectResponse | null;
  onChangeRes: React.Dispatch<React.SetStateAction<PocketDetectResponse | null>>;
  selectedPocketId: string | null;
  onChangeSelectedPocketId: React.Dispatch<React.SetStateAction<string | null>>;
  onDockInPocket: (pdbId: string, center: number[], pocketId: string) => void;
}

const QUICK_POCKET_PDBS = [
  { pdb_id: "6J63", label: "6J63 · HPPD" },
  { pdb_id: "1YBH", label: "1YBH · ALS" },
  { pdb_id: "5N56", label: "5N56 · SDHI" },
  { pdb_id: "2P1Q", label: "2P1Q · TIR1" },
  { pdb_id: "3LN1", label: "3LN1 · COX-2" },
];

export const PocketFinderPanel: React.FC<Props> = ({
  targets,
  selectedPdb,
  activeSmiles,
  activeName,
  audience,
  res,
  onChangeRes,
  selectedPocketId,
  onChangeSelectedPocketId,
  onDockInPocket,
}) => {
  const [pdbInput, setPdbInput] = useState(res?.pdb_id || selectedPdb || "6J63");
  const [showCustomPdbText, setShowCustomPdbText] = useState(false);
  const [customPdbText, setCustomPdbText] = useState("");
  const [maxPockets, setMaxPockets] = useState(6);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const elapsed = useElapsedSeconds(loading);

  const handleDetect = async (pdbOverride?: string) => {
    const cleanId = (pdbOverride ?? pdbInput).trim().toUpperCase();
    const rawText = showCustomPdbText ? customPdbText.trim() : "";
    if (!cleanId && !rawText) {
      setErr("Enter a 4-character PDB ID or paste custom PDB coordinates.");
      return;
    }
    if (pdbOverride) setPdbInput(pdbOverride);
    setLoading(true);
    setErr(null);
    try {
      const data = await mollabApi.detectProteinPockets({
        pdb_id: cleanId || "CUSTOM",
        pdb_text: rawText || undefined,
        max_pockets: maxPockets,
        min_spheres: 8,
      });
      onChangeRes(data);
      onChangeSelectedPocketId(data.pockets[0]?.pocket_id ?? null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Voronoi pocket detection failed.");
    } finally {
      setLoading(false);
    }
  };

  const activePocket = useMemo(() => {
    if (!res || res.pockets.length === 0) return null;
    return res.pockets.find((p) => p.pocket_id === selectedPocketId) ?? res.pockets[0];
  }, [res, selectedPocketId]);

  const activePocketResi = useMemo(() => {
    if (!activePocket?.lining_residues) return [];
    const out: number[] = [];
    for (const r of activePocket.lining_residues) {
      const m = String(r).match(/(\d+)/);
      if (m) out.push(Number(m[1]));
    }
    return Array.from(new Set(out));
  }, [activePocket]);

  const pocketBubbles = useMemo(() => {
    if (!res) return [];
    const out: { x: number; y: number; z: number; r: number; color: string; opacity: number }[] = [];
    for (const pk of res.pockets) {
      const isSelected = pk.pocket_id === activePocket?.pocket_id;
      for (const s of pk.spheres) {
        out.push({
          x: s.x,
          y: s.y,
          z: s.z,
          r: s.r,
          color: pk.color,
          opacity: isSelected ? 0.56 : 0.22,
        });
      }
    }
    return out;
  }, [res, activePocket?.pocket_id]);

  const allostericCount = res
    ? res.pockets.filter((p) => p.site_classification.toLowerCase().includes("allosteric")).length
    : 0;

  return (
    <div className="space-y-4 text-xs">
      {/* Control Header */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Radar className="w-4 h-4 text-emerald-300" />
              Pocket Finder
            </h3>
            <p className="text-[11px] text-slate-400">
              Finds active &amp; allosteric cavities across PDB or AlphaFold/Boltz-2 structures via Voronoi α-spheres.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_POCKET_PDBS.map((q) => (
              <button
                key={q.pdb_id}
                type="button"
                disabled={loading}
                onClick={() => void handleDetect(q.pdb_id)}
                className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold transition ${
                  pdbInput.toUpperCase() === q.pdb_id
                    ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                    : "bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300"
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-[240px] flex-1">
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Target Protein (Curated or Any 4-Char RCSB PDB)
            </label>
            <div className="flex gap-1.5">
              <select
                value={targets.some((t) => t.pdb_id === pdbInput.toUpperCase()) ? pdbInput.toUpperCase() : ""}
                onChange={(e) => {
                  if (e.target.value) setPdbInput(e.target.value);
                }}
                className="flex-1 bg-[#0a101e] border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100"
              >
                <option value="">Custom PDB / Uploaded Coordinates</option>
                {targets.map((t) => (
                  <option key={t.pdb_id} value={t.pdb_id}>
                    {t.pdb_id} — {t.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={pdbInput}
                onChange={(e) => setPdbInput(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="PDB"
                className="w-20 bg-[#0a101e] border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-center text-slate-100 uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Max Cavities
            </label>
            <select
              value={maxPockets}
              onChange={(e) => setMaxPockets(Number(e.target.value))}
              className="bg-[#0a101e] border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100"
            >
              {[3, 5, 6, 8].map((n) => (
                <option key={n} value={n}>
                  Top {n}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowCustomPdbText((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition ${
              showCustomPdbText
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                : "bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300"
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Paste Custom PDB
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleDetect()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-100 font-semibold disabled:opacity-50"
          >
            <Radar className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? `Scanning Cavities (${formatElapsed(elapsed)})` : "Detect Cavities"}
          </button>
        </div>

        {showCustomPdbText && (
          <textarea
            rows={4}
            value={customPdbText}
            onChange={(e) => setCustomPdbText(e.target.value)}
            placeholder="Paste raw PDB ATOM coordinates (e.g., an apo AlphaFold / Boltz-2 monomer PDB)..."
            className="w-full bg-[#070b15] border border-slate-800 rounded-lg px-3 py-2 font-mono text-[10.5px] text-slate-200"
          />
        )}

        {err && (
          <div className="rounded-lg bg-rose-950/40 border border-rose-500/40 px-3 py-2 text-rose-200">
            {err}
          </div>
        )}
      </div>

      {/* Results Hero */}
      {res ? (
        <>
          <WorkbenchDecisionStrip
            verdict={allostericCount > 0 ? "go" : "info"}
            verdictLabel={`${res.pockets.length} Cavities Found (${allostericCount} Allosteric)`}
            summary={
              activePocket
                ? `Selected ${activePocket.pocket_id}: ${activePocket.site_classification} · ${activePocket.druggability_score}/100`
                : res.target_name
            }
            metrics={[
              {
                label: "Top Druggability",
                value: `${res.pockets[0]?.druggability_score ?? 0}/100`,
                tone: (res.pockets[0]?.druggability_score ?? 0) >= 70 ? "emerald" : "cyan",
              },
              {
                label: "Top Volume",
                value: `${res.pockets[0]?.volume_a3 ?? 0} Å³`,
              },
              {
                label: "Allosteric Sites",
                value: String(allostericCount),
                tone: allostericCount > 0 ? "emerald" : "slate",
              },
              {
                label: "Runtime",
                value: `${res.runtime_ms} ms`,
              },
            ]}
            provenance={{
              kind: "insilico",
              label: "Voronoi α-Spheres",
              detail: `${res.pdb_id} geometry`,
            }}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* 3D Protein + Alpha-Sphere Cloud */}
            <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="font-semibold text-slate-200 flex items-center gap-2">
                  <span>{res.pdb_id} · {res.target_name}</span>
                  {activePocket && (
                    <span
                      className="px-2 py-0.5 rounded-full border text-[10px] font-bold"
                      style={{
                        backgroundColor: `${activePocket.color}22`,
                        borderColor: `${activePocket.color}66`,
                        color: activePocket.color,
                      }}
                    >
                      Highlighting {activePocket.pocket_id}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10.5px] text-slate-400">
                    Colored spheres = detected binding cavities
                  </span>
                  <SaveToNotebookButton
                    entryKey={`pockets_${res.pdb_id}_${res.runtime_ms}`}
                    buildPayload={() => ({
                      title: `Blind Pocket Scan: ${res.pdb_id} (${res.target_name})`,
                      category: "lab_note",
                      status: allostericCount > 0 ? "active_hypothesis" : "draft",
                      active_smiles: activeSmiles,
                      active_name: activeName || "Active Ligand",
                      tags: ["pocket-finder", res.pdb_id.toLowerCase(), "voronoi"],
                      molecules: activeSmiles
                        ? [{ smiles: activeSmiles, name: activeName || "Active Ligand", role: "Lead" }]
                        : [],
                      metrics: res.pockets.slice(0, 3).map((p) => ({
                        label: `${p.pocket_id} (${p.druggability_tier})`,
                        value: `${p.druggability_score}/100 · ${p.volume_a3} Å³`,
                        tone: p.avoids_known_tsr ? "emerald" : "amber",
                      })),
                      content: `### Voronoi Pocket Finder (${res.pdb_id})\n${res.plain_summary}\n\n- **Chemist readout:** \`${res.chemist_summary}\``,
                    })}
                  />
                </div>
              </div>

              <Viewer3D
                receptorPdb={res.receptor_pdb}
                nativeLigandPdb={res.native_ligand_pdb}
                showNativeGhost={Boolean(res.native_ligand_pdb)}
                pocketCenter={activePocket?.center ?? null}
                pocketResidues={activePocketResi}
                pocketBubbles={pocketBubbles}
                height={490}
                cameraFocus="protein"
                showSurface={false}
              />
            </div>

            {/* Ranked Pocket List */}
            <div className="lg:col-span-5 space-y-2.5 max-h-[545px] overflow-y-auto pr-1">
              {res.pockets.map((pk) => {
                const isSel = pk.pocket_id === activePocket?.pocket_id;
                return (
                  <div
                    key={pk.pocket_id}
                    onClick={() => onChangeSelectedPocketId(pk.pocket_id)}
                    className={`rounded-xl border p-3.5 space-y-2 cursor-pointer transition ${
                      isSel
                        ? "bg-slate-900/90 border-cyan-400/60"
                        : "bg-[#0d1424] border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-6 h-6 rounded-md border flex items-center justify-center font-mono font-bold text-[11px]"
                          style={{
                            backgroundColor: `${pk.color}22`,
                            borderColor: `${pk.color}88`,
                            color: pk.color,
                          }}
                        >
                          {pk.pocket_id}
                        </span>
                        <div>
                          <div className="text-[12px] font-bold text-slate-100">
                            {pk.site_classification}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            Center [{pk.center.join(", ")}]
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                          pk.druggability_score >= 70
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                            : pk.druggability_score >= 45
                            ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                            : "bg-slate-800 border-slate-700 text-slate-300"
                        }`}
                      >
                        Score {pk.druggability_score}/100 ({pk.druggability_tier})
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5 text-[10.5px]">
                      <div className="bg-[#080d1a] border border-slate-800/80 rounded-lg px-2 py-1">
                        <div className="text-slate-500 text-[9.5px]">Volume</div>
                        <div className="font-mono font-semibold text-slate-200">{pk.volume_a3} Å³</div>
                      </div>
                      <div className="bg-[#080d1a] border border-slate-800/80 rounded-lg px-2 py-1">
                        <div className="text-slate-500 text-[9.5px]">Apolar</div>
                        <div className="font-mono font-semibold text-slate-200">{pk.hydrophobicity_pct}%</div>
                      </div>
                      <div className="bg-[#080d1a] border border-slate-800/80 rounded-lg px-2 py-1">
                        <div className="text-slate-500 text-[9.5px]">Spheres</div>
                        <div className="font-mono font-semibold text-slate-200">{pk.alpha_sphere_count}</div>
                      </div>
                      <div className="bg-[#080d1a] border border-slate-800/80 rounded-lg px-2 py-1">
                        <div className="text-slate-500 text-[9.5px]">Metal</div>
                        <div className="font-mono font-semibold text-amber-200">{pk.metal_present || "None"}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {pk.avoids_known_tsr ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/35 text-emerald-200 font-semibold">
                          <ShieldCheck className="w-3 h-3" />
                          Avoids Known TSR Mutations
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          Near TSR: {pk.tsr_hotspots.join(", ")}
                        </span>
                      )}
                    </div>

                    {pk.lining_residues.length > 0 && (
                      <div className="text-[10px] text-slate-400 leading-relaxed">
                        Lining: <span className="font-mono text-slate-300">{pk.lining_residues.slice(0, 10).join(", ")}</span>
                      </div>
                    )}

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDockInPocket(res.pdb_id, pk.center, pk.pocket_id);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-500/45 text-cyan-100 text-[11px] font-semibold transition"
                      >
                        <Compass className="w-3 h-3" />
                        <span>Dock {activeName || "Ligand"} Into {pk.pocket_id}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dual-Audience Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {(audience === "dual" || audience === "plain") && (
              <div className="bg-[#0d1424] border border-emerald-500/25 rounded-xl p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  In Plain English · Binding Cavities
                </div>
                <p className="text-[11.5px] text-slate-200 leading-relaxed">{res.plain_summary}</p>
              </div>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <div className="bg-[#0d1424] border border-cyan-500/25 rounded-xl p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  Chemist Readout · Voronoi Geometry
                </div>
                <p className="text-[11px] font-mono text-slate-300 leading-relaxed">{res.chemist_summary}</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="bg-[#0d1424] border border-dashed border-slate-800 rounded-xl p-8 text-center text-slate-400 space-y-2">
          <p>
            Pick a target above (e.g. <strong>6J63 HPPD</strong>, <strong>1YBH ALS</strong>, or paste an apo PDB) and click{" "}
            <strong className="text-emerald-300">Detect Cavities</strong> to discover druggable &amp; allosteric pockets.
          </p>
        </div>
      )}
    </div>
  );
};
