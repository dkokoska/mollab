import React, { useMemo, useState } from "react";
import {
  Atom,
  CheckSquare,
  Crosshair,
  FlaskConical,
  Play,
  Sparkles,
  Square,
} from "lucide-react";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { Viewer3D } from "../../components/Viewer3D";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type {
  PharmacophoreExtractResponse,
  PharmacophoreFeatureItem,
  PharmacophoreHitItem,
  PharmacophoreScreenResponse,
} from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  activeSmiles: string;
  activeName: string;
  dockedPoseMolblock?: string | null;
  dockedTargetLabel?: string | null;
  workingSet?: { name: string; smiles: string }[];
  audience: "dual" | "plain" | "chemist";
  extractRes: PharmacophoreExtractResponse | null;
  onChangeExtractRes: React.Dispatch<React.SetStateAction<PharmacophoreExtractResponse | null>>;
  features: PharmacophoreFeatureItem[];
  onChangeFeatures: React.Dispatch<React.SetStateAction<PharmacophoreFeatureItem[]>>;
  screenRes: PharmacophoreScreenResponse | null;
  onChangeScreenRes: React.Dispatch<React.SetStateAction<PharmacophoreScreenResponse | null>>;
  selectedHit: PharmacophoreHitItem | null;
  onChangeSelectedHit: React.Dispatch<React.SetStateAction<PharmacophoreHitItem | null>>;
  onDockHit: (smiles: string, name: string) => void;
  onSelectActive: (smiles: string, name: string) => void;
}

const FAMILY_LEGEND = [
  { family: "Donor", color: "#38bdf8", label: "H-Bond Donor" },
  { family: "Acceptor", color: "#f43f5e", label: "H-Bond Acceptor" },
  { family: "Aromatic", color: "#a855f7", label: "Aromatic Ring" },
  { family: "Hydrophobe", color: "#f59e0b", label: "Hydrophobe" },
  { family: "NegIonizable", color: "#ef4444", label: "Anionic (-)" },
  { family: "PosIonizable", color: "#3b82f6", label: "Cationic (+)" },
  { family: "MetalBinder", color: "#10b981", label: "Metal Binder" },
];

export const PharmacophorePanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  dockedPoseMolblock = null,
  dockedTargetLabel = null,
  workingSet = [],
  audience,
  extractRes,
  onChangeExtractRes,
  features,
  onChangeFeatures,
  screenRes,
  onChangeScreenRes,
  selectedHit,
  onChangeSelectedHit,
  onDockHit,
  onSelectActive,
}) => {
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractErr, setExtractErr] = useState<string | null>(null);

  const [poolSource, setPoolSource] = useState<"curated" | "library" | "agro_moa" | "custom">("curated");
  const [customSmilesText, setCustomSmilesText] = useState("");
  const [toleranceA, setToleranceA] = useState(1.8);
  const [sortBy, setSortBy] = useState<"score" | "hop">("score");

  const [screenLoading, setScreenLoading] = useState(false);
  const [screenErr, setScreenErr] = useState<string | null>(null);

  const extractElapsed = useElapsedSeconds(extractLoading);
  const screenElapsed = useElapsedSeconds(screenLoading);

  const enabledCount = features.filter((f) => f.enabled).length;

  const handleExtract = async (useDockedPose = false) => {
    const clean = activeSmiles.trim();
    if (!clean && !dockedPoseMolblock) return;
    setExtractLoading(true);
    setExtractErr(null);
    onChangeSelectedHit(null);
    onChangeScreenRes(null);
    try {
      const res = await mollabApi.extractPharmacophore({
        smiles: clean,
        name: activeName || clean.slice(0, 20),
        molblock: useDockedPose && dockedPoseMolblock ? dockedPoseMolblock : undefined,
      });
      onChangeExtractRes(res);
      onChangeFeatures(res.features);
    } catch (e) {
      setExtractErr(e instanceof Error ? e.message : "Could not extract 3D pharmacophore.");
    } finally {
      setExtractLoading(false);
    }
  };

  const toggleFeature = (id: string) => {
    onChangeFeatures((prev) =>
      prev.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f))
    );
  };

  const handleScreen = async () => {
    if (!extractRes || enabledCount < 2) {
      setScreenErr("Extract features first and leave at least 2 features enabled.");
      return;
    }
    let customItems: { name?: string; smiles: string }[] | undefined;
    if (poolSource === "custom") {
      const parsed = customSmilesText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, i) => {
          const parts = line.split(/[,\t]/).map((s) => s.trim());
          if (parts.length >= 2) {
            return { name: parts[0], smiles: parts[1] };
          }
          return { name: `Custom ${i + 1}`, smiles: parts[0] };
        });
      customItems = parsed.length > 0 ? parsed : workingSet;
    }

    setScreenLoading(true);
    setScreenErr(null);
    onChangeSelectedHit(null);
    try {
      const res = await mollabApi.screenPharmacophore({
        query_smiles: extractRes.smiles,
        features,
        pool_source: poolSource,
        custom_items: customItems,
        tolerance_a: toleranceA,
        max_hits: 25,
      });
      onChangeScreenRes(res);
      const firstOther = res.hits.find((h) => h.smiles !== extractRes.smiles) ?? res.hits[0] ?? null;
      onChangeSelectedHit(firstOther);
    } catch (e) {
      setScreenErr(e instanceof Error ? e.message : "Pharmacophore 3D screening failed.");
    } finally {
      setScreenLoading(false);
    }
  };

  const sortedHits = useMemo(() => {
    if (!screenRes) return [];
    const arr = [...screenRes.hits];
    if (sortBy === "hop") {
      arr.sort((a, b) => b.scaffold_hop_index - a.scaffold_hop_index || b.pharmacophore_score - a.pharmacophore_score);
    } else {
      arr.sort((a, b) => b.pharmacophore_score - a.pharmacophore_score || a.rmsd_angstrom - b.rmsd_angstrom);
    }
    return arr;
  }, [screenRes, sortBy]);

  const viewerFeatures = useMemo(
    () =>
      features.map((f) => ({
        x: f.x,
        y: f.y,
        z: f.z,
        radius: f.radius,
        color: f.color,
        label: f.label,
        enabled: f.enabled,
      })),
    [features]
  );

  return (
    <div className="space-y-4 text-xs">
      {/* Control Header */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-cyan-300" />
              3D Pharmacophore Studio &amp; Scaffold Hopper (Pharmer-Style)
            </h3>
            <p className="text-[11px] text-slate-400">
              Extracts 3D binding features (&ldquo;key-teeth&rdquo;) and screens for structurally novel scaffolds with low 2D similarity that still match in 3D space.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {dockedPoseMolblock && (
              <button
                type="button"
                disabled={extractLoading}
                onClick={() => void handleExtract(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-100 font-semibold disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Use Docked 3D Pose{dockedTargetLabel ? ` (${dockedTargetLabel})` : ""}
              </button>
            )}
            <button
              type="button"
              disabled={extractLoading || !activeSmiles}
              onClick={() => void handleExtract(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-100 font-semibold disabled:opacity-50"
            >
              <Atom className={`w-3.5 h-3.5 ${extractLoading ? "animate-spin" : ""}`} />
              {extractLoading
                ? `Extracting (${formatElapsed(extractElapsed)})`
                : `Extract From ${activeName || "Active Molecule"}`}
            </button>
          </div>
        </div>

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80 text-[10px] text-slate-400">
          <span className="font-semibold text-slate-300">Feature Spheres:</span>
          {FAMILY_LEGEND.map((item) => (
            <span key={item.family} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
              {item.label}
            </span>
          ))}
        </div>

        {extractErr && (
          <div className="rounded-lg bg-rose-950/40 border border-rose-500/40 px-3 py-2 text-rose-200">
            {extractErr}
          </div>
        )}
      </div>

      {/* Main Workspace: 3D Spheres + Feature Toggle & Screener */}
      {extractRes ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: 3D Pharmacophore Viewer */}
            <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="font-semibold text-slate-200">
                  {extractRes.name} ·{" "}
                  <span className="text-cyan-300 font-mono text-[10.5px]">
                    {extractRes.source === "docked_pose" ? "Docked Pose Frame" : "ETKDGv3 Conformer"}
                  </span>
                </div>
                {selectedHit ? (
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold">
                      Cyan Overlay: {selectedHit.name} ({selectedHit.rmsd_angstrom} Å RMSD)
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeSelectedHit(null)}
                      className="text-[10px] text-slate-400 hover:text-slate-200 underline"
                    >
                      Clear
                    </button>
                  </div>
                ) : (
                  <span className="text-[10px] text-slate-400">
                    {enabledCount}/{features.length} spheres active
                  </span>
                )}
              </div>

              <Viewer3D
                ligandMolblock={extractRes.molblock}
                overlayLigandMolblock={selectedHit?.aligned_molblock ?? null}
                pharmacophoreFeatures={viewerFeatures}
                height={440}
                cameraFocus="pocket"
                showCartoon={false}
                showSurface={false}
              />
            </div>

            {/* Right: Interactive Feature List + Screen Controls */}
            <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-100">
                  Interactive 3D Feature Query ({enabledCount}/{features.length})
                </span>
                <div className="flex gap-1.5 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => onChangeFeatures((p) => p.map((f) => ({ ...f, enabled: true })))}
                    className="text-cyan-300 hover:underline"
                  >
                    All
                  </button>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={() => onChangeFeatures((p) => p.map((f, idx) => ({ ...f, enabled: idx < 3 })))}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    Core 3
                  </button>
                </div>
              </div>

              <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                {features.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => toggleFeature(f.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition ${
                      f.enabled
                        ? "bg-slate-900/90 border-slate-700 text-slate-100"
                        : "bg-[#080d1a] border-slate-800/70 text-slate-500 opacity-65"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {f.enabled ? (
                        <CheckSquare className="w-3.5 h-3.5 shrink-0" style={{ color: f.color }} />
                      ) : (
                        <Square className="w-3.5 h-3.5 shrink-0 text-slate-600" />
                      )}
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                      <span className="font-semibold truncate">{f.label}</span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      atoms [{f.atom_indices.slice(0, 3).join(",")}{f.atom_indices.length > 3 ? "…" : ""}]
                    </span>
                  </button>
                ))}
              </div>

              {/* Screen Pool & Tolerance Controls */}
              <div className="pt-2 border-t border-slate-800 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-400 font-semibold mb-1">
                      Screen Library
                    </label>
                    <select
                      value={poolSource}
                      onChange={(e) => setPoolSource(e.target.value as any)}
                      className="w-full bg-[#0a101e] border border-slate-800 rounded-lg px-2 py-1.5 text-slate-100"
                    >
                      <option value="curated">Curated Agro &amp; Pharma</option>
                      <option value="library">My Saved Library</option>
                      <option value="agro_moa">Agro MoA Reference DB</option>
                      <option value="custom">Custom / Working Set</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 font-semibold mb-1">
                      3D Tolerance (±{toleranceA.toFixed(1)} Å)
                    </label>
                    <input
                      type="range"
                      min={1.0}
                      max={2.6}
                      step={0.1}
                      value={toleranceA}
                      onChange={(e) => setToleranceA(Number(e.target.value))}
                      className="w-full accent-cyan-400 mt-1.5"
                    />
                  </div>
                </div>

                {poolSource === "custom" && (
                  <textarea
                    rows={3}
                    value={customSmilesText}
                    onChange={(e) => setCustomSmilesText(e.target.value)}
                    placeholder={
                      workingSet.length > 0
                        ? `Leave blank to screen your ${workingSet.length}-compound Working Set, or paste Name,SMILES lines...`
                        : "Paste Name,SMILES (one per line)..."
                    }
                    className="w-full bg-[#070b15] border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-[10.5px] text-slate-200"
                  />
                )}

                <button
                  type="button"
                  disabled={screenLoading || enabledCount < 2}
                  onClick={() => void handleScreen()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-100 font-semibold disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {screenLoading
                    ? `Aligning 3D Conformers (${formatElapsed(screenElapsed)})`
                    : `Screen ${enabledCount}-Feature Pharmacophore`}
                </button>

                {screenErr && (
                  <div className="rounded-lg bg-rose-950/40 border border-rose-500/40 px-2.5 py-1.5 text-rose-200 text-[11px]">
                    {screenErr}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Screening Hits & Scaffold Hops */}
          {screenRes && (
            <div className="space-y-3">
              <WorkbenchDecisionStrip
                verdict={screenRes.scaffold_hop_count > 0 ? "go" : "info"}
                verdictLabel={`${screenRes.hits.length} 3D Hits (${screenRes.scaffold_hop_count} Scaffold Hops)`}
                summary={`Screened ${screenRes.evaluated_count} molecules against ${enabledCount} enabled 3D features`}
                metrics={[
                  { label: "Top 3D Score", value: `${sortedHits[0]?.pharmacophore_score ?? 0}/100`, tone: "emerald" },
                  { label: "Best RMSD", value: `${sortedHits[0]?.rmsd_angstrom ?? "—"} Å` },
                  { label: "Scaffold Hops", value: String(screenRes.scaffold_hop_count), tone: screenRes.scaffold_hop_count > 0 ? "emerald" : "slate" },
                  { label: "Runtime", value: `${screenRes.runtime_ms} ms` },
                ]}
                provenance={{
                  kind: "insilico",
                  label: "Kabsch 3D Align",
                  detail: `${screenRes.pool_source} pool`,
                }}
              />

              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-100">
                    Kabsch-Aligned 3D Pharmacophore Hits
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <SaveToNotebookButton
                      entryKey={`pharma_${screenRes.query_smiles}_${screenRes.runtime_ms}`}
                      buildPayload={() => ({
                        title: `3D Pharmacophore Hop Screen: ${extractRes.name}`,
                        category: "hypothesis",
                        status: screenRes.scaffold_hop_count > 0 ? "active_hypothesis" : "draft",
                        active_smiles: extractRes.smiles,
                        active_name: extractRes.name,
                        tags: ["pharmacophore", "scaffold-hop", screenRes.pool_source],
                        molecules: [
                          { smiles: extractRes.smiles, name: extractRes.name, role: "Parent" },
                          ...sortedHits
                            .filter((h) => h.smiles !== extractRes.smiles)
                            .slice(0, 3)
                            .map((h) => ({
                              smiles: h.smiles,
                              name: h.name,
                              role: h.is_scaffold_hop ? "Scaffold Hop" : "Analog",
                            })),
                        ],
                        metrics: sortedHits.slice(0, 3).map((h) => ({
                          label: h.name,
                          value: `${h.match_pct}% · ${h.rmsd_angstrom}Å (Tan ${h.tanimoto_2d})`,
                          tone: h.is_scaffold_hop ? "emerald" : "cyan",
                        })),
                        content: `### 3D Pharmacophore Screen Summary\n${screenRes.plain_summary}\n\n- **Method:** \`${screenRes.chemist_summary}\``,
                      })}
                    />
                  <div className="inline-flex items-center bg-[#080d1a] border border-slate-800 rounded-lg p-0.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => setSortBy("score")}
                      className={`px-2 py-0.5 rounded font-semibold ${
                        sortBy === "score" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"
                      }`}
                    >
                      Best 3D Match
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortBy("hop")}
                      className={`px-2 py-0.5 rounded font-semibold ${
                        sortBy === "hop" ? "bg-emerald-500/20 text-emerald-200" : "text-slate-400"
                      }`}
                    >
                      Best Scaffold Hop (Low 2D Sim)
                    </button>
                  </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {sortedHits.map((h) => {
                    const isOverlay = selectedHit?.smiles === h.smiles;
                    return (
                      <div
                        key={h.smiles}
                        className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                          isOverlay
                            ? "bg-cyan-950/20 border-cyan-400/60"
                            : "bg-[#080d1a] border-slate-800 hover:border-slate-700"
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-100 truncate">{h.name}</div>
                              <div className="text-[10px] font-mono text-slate-500 truncate">{h.smiles}</div>
                            </div>
                            {h.is_scaffold_hop && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[9.5px] font-bold shrink-0">
                                Scaffold Hop
                              </span>
                            )}
                          </div>

                          {h.svg && (
                            <SafeSvg
                              className="mol-svg-dark h-24 rounded-lg border border-slate-800/80 flex items-center justify-center p-1.5 overflow-hidden"
                              svg={h.svg}
                            />
                          )}

                          <div className="grid grid-cols-4 gap-1 text-[10px]">
                            <div className="bg-[#0d1424] rounded px-1.5 py-1 border border-slate-800/70">
                              <div className="text-slate-500">Match</div>
                              <div className="font-mono font-bold text-emerald-300">
                                {h.matched_count}/{h.total_features}
                              </div>
                            </div>
                            <div className="bg-[#0d1424] rounded px-1.5 py-1 border border-slate-800/70">
                              <div className="text-slate-500">RMSD</div>
                              <div className="font-mono font-bold text-cyan-200">{h.rmsd_angstrom}Å</div>
                            </div>
                            <div className="bg-[#0d1424] rounded px-1.5 py-1 border border-slate-800/70">
                              <div className="text-slate-500">2D Tan</div>
                              <div className={`font-mono font-bold ${h.tanimoto_2d <= 0.45 ? "text-amber-300" : "text-slate-300"}`}>
                                {h.tanimoto_2d}
                              </div>
                            </div>
                            <div className="bg-[#0d1424] rounded px-1.5 py-1 border border-slate-800/70">
                              <div className="text-slate-500">3D Score</div>
                              <div className="font-mono font-bold text-slate-100">{h.pharmacophore_score}</div>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => onChangeSelectedHit(isOverlay ? null : h)}
                            className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold transition ${
                              isOverlay
                                ? "bg-cyan-500/25 border-cyan-400/50 text-cyan-100"
                                : "bg-slate-900 border-slate-700 hover:border-cyan-500/40 text-cyan-200"
                            }`}
                          >
                            {isOverlay ? "Aligned in 3D" : "Overlay in 3D"}
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onSelectActive(h.smiles, h.name)}
                              className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10.5px]"
                            >
                              Make Active
                            </button>
                            <button
                              type="button"
                              onClick={() => onDockHit(h.smiles, h.name)}
                              className="px-2 py-1 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold"
                            >
                              Dock →
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Dual-Audience Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {(audience === "dual" || audience === "plain") && (
              <div className="bg-[#0d1424] border border-emerald-500/25 rounded-xl p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  In Plain English · 3D Pharmacophore
                </div>
                <p className="text-[11.5px] text-slate-200 leading-relaxed">
                  {screenRes ? screenRes.plain_summary : extractRes.plain_summary}
                </p>
              </div>
            )}
            {(audience === "dual" || audience === "chemist") && (
              <div className="bg-[#0d1424] border border-cyan-500/25 rounded-xl p-3.5 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                  <FlaskConical className="w-3 h-3" />
                  Chemist Readout · Alignment Engine
                </div>
                <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                  {screenRes ? screenRes.chemist_summary : extractRes.chemist_summary}
                </p>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="bg-[#0d1424] border border-dashed border-slate-800 rounded-xl p-8 text-center text-slate-400">
          Click <strong className="text-cyan-300">Extract From {activeName || "Active Molecule"}</strong>{" "}
          {dockedPoseMolblock ? "or Use Docked 3D Pose " : ""}to map 3D pharmacophore spheres and hunt structurally novel scaffold hops.
        </div>
      )}
    </div>
  );
};
