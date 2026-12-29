import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Beaker,
  CheckCircle2,
  Layers,
  Play,
  RefreshCw,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type { DockingBatchResponse, DockingTargetItem } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  targets: DockingTargetItem[];
  selectedPdb: string;
  onChangePdb: (pdbId: string) => void;
  activeSmiles: string;
  activeName: string;
  workingSet: { name: string; smiles: string }[];
  audience: "dual" | "plain" | "chemist";
  onInspectPose: (smiles: string, name: string, pdbId: string) => void;
}

const ANALOG_SERIES_PRESETS: {
  id: string;
  label: string;
  pdbId: string;
  items: { smiles: string; name: string }[];
}[] = [
  {
    id: "hppd",
    label: "HPPD Triketones (6J63)",
    pdbId: "6J63",
    items: [
      {
        name: "Mesotrione",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
      },
      {
        name: "Sulcotrione",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1",
      },
      {
        name: "Tembotrione",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(COCC(F)(F)F)c1Cl",
      },
      {
        name: "Isoxaflutole DKN",
        smiles: "CS(=O)(=O)c1ccc(C(=O)C(C#N)C(=O)C2CC2)c(C(F)(F)F)c1",
      },
    ],
  },
  {
    id: "auxin",
    label: "Synthetic Auxins (2P1Q)",
    pdbId: "2P1Q",
    items: [
      { name: "2,4-D", smiles: "O=C(O)COc1ccc(Cl)cc1Cl" },
      { name: "MCPA", smiles: "Cc1cc(Cl)ccc1OCC(=O)O" },
      { name: "Dicamba", smiles: "COc1c(Cl)ccc(Cl)c1C(=O)O" },
      { name: "Fluroxypyr", smiles: "Nc1nc(F)c(Cl)c(OCC(=O)O)c1Cl" },
    ],
  },
  {
    id: "als",
    label: "ALS Sulfonylureas (1YBH)",
    pdbId: "1YBH",
    items: [
      {
        name: "Chlorimuron-ethyl",
        smiles: "CCOC(=O)c1ccccc1S(=O)(=O)NC(=O)Nc1nc(Cl)cc(OC)n1",
      },
      {
        name: "Metsulfuron-methyl",
        smiles: "COC(=O)c1ccccc1S(=O)(=O)NC(=O)Nc1nc(C)nc(OC)n1",
      },
      {
        name: "Chlorsulfuron",
        smiles: "Cc1nc(OC)nc(NC(=O)NS(=O)(=O)c2ccccc2Cl)n1",
      },
      {
        name: "Nicosulfuron",
        smiles: "COc1cc(OC)nc(NC(=O)NS(=O)(=O)c2cccnc2C(=O)N(C)C)n1",
      },
    ],
  },
  {
    id: "cox2",
    label: "COX-2 Diaryls (3LN1)",
    pdbId: "3LN1",
    items: [
      {
        name: "Celecoxib",
        smiles: "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1",
      },
      {
        name: "Rofecoxib",
        smiles: "CS(=O)(=O)c1ccc(-c2c(-c3ccccc3)occ2=O)cc1",
      },
      {
        name: "Etoricoxib",
        smiles: "Cc1ccc(-c2ncc(Cl)cc2-c2ccc(S(C)(=O)=O)cc2)cn1",
      },
    ],
  },
];

function serializeLines(items: { smiles: string; name?: string }[]): string {
  return items
    .map((it) => (it.name ? `${it.smiles} ${it.name}` : it.smiles))
    .join("\n");
}

function parseLines(text: string): { smiles: string; name: string }[] {
  const out: { smiles: string; name: string }[] = [];
  const lines = (text || "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#")) continue;
    // Support tab, comma (if followed by space or last token without parens), or whitespace separator
    let smi = raw;
    let name = `Analog ${out.length + 1}`;
    const tabIdx = raw.indexOf("\t");
    if (tabIdx > 0) {
      smi = raw.slice(0, tabIdx).trim();
      name = raw.slice(tabIdx + 1).trim() || name;
    } else {
      const wsMatch = raw.match(/^(\S+)\s+(.+)$/);
      if (wsMatch) {
        smi = wsMatch[1].trim();
        name = wsMatch[2].trim() || name;
      }
    }
    if (smi) {
      out.push({ smiles: smi, name });
    }
    if (out.length >= 10) break;
  }
  return out;
}

export const DockingBatchComparePanel: React.FC<Props> = ({
  targets,
  selectedPdb,
  onChangePdb,
  activeSmiles,
  activeName,
  workingSet,
  audience,
  onInspectPose,
}) => {
  const [batchText, setBatchText] = useState<string>(() => {
    if (workingSet && workingSet.length >= 2) {
      const hasActive = workingSet.some((w) => w.smiles.trim() === activeSmiles.trim());
      const seed = hasActive || !activeSmiles.trim()
        ? workingSet.slice(0, 8)
        : [{ name: activeName || "Active Molecule", smiles: activeSmiles }, ...workingSet].slice(0, 8);
      return serializeLines(seed);
    }
    const preset = ANALOG_SERIES_PRESETS.find((p) => p.pdbId === selectedPdb) ?? ANALOG_SERIES_PRESETS[0];
    return serializeLines(preset.items);
  });

  const [batchRes, setBatchRes] = useState<DockingBatchResponse | null>(null);
  const [batchSort, setBatchSort] = useState<"consensus" | "vina" | "cnn">("consensus");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const elapsedSec = useElapsedSeconds(loading);
  const parsedCount = useMemo(() => parseLines(batchText).length, [batchText]);

  const handleLoadTray = () => {
    const items: { smiles: string; name: string }[] = [];
    const seen = new Set<string>();
    if (activeSmiles.trim()) {
      seen.add(activeSmiles.trim());
      items.push({ smiles: activeSmiles.trim(), name: activeName || "Active Molecule" });
    }
    for (const w of workingSet || []) {
      const s = (w.smiles || "").trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      items.push({ smiles: s, name: w.name || s.slice(0, 18) });
      if (items.length >= 10) break;
    }
    if (items.length > 0) {
      setBatchText(serializeLines(items));
    }
  };

  const handleRunBatch = async (
    pdbOverride?: string,
    itemsOverride?: { smiles: string; name: string }[],
    force = false
  ) => {
    const targetPdb = pdbOverride ?? selectedPdb;
    const items = itemsOverride ?? parseLines(batchText);
    if (items.length === 0) {
      setErr("Enter at least 1 valid SMILES line (up to 10 analogs).");
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.runDockingBatch({
        items,
        pdb_id: targetPdb,
        conformer_count: 8,
        box_size: 22.0,
        force,
      });
      setBatchRes(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Batch pocket docking failed.");
    } finally {
      setLoading(false);
    }
  };

  const sortedRows = useMemo(() => {
    const raw = batchRes?.rows || [];
    return [...raw].sort((a, b) => {
      const aErr = a.affinity_kcal_mol == null || Boolean(a.error);
      const bErr = b.affinity_kcal_mol == null || Boolean(b.error);
      if (aErr !== bErr) return aErr ? 1 : -1;
      if (batchSort === "consensus") {
        return (b.consensus_score ?? -1) - (a.consensus_score ?? -1);
      }
      if (batchSort === "cnn") {
        return (b.cnn_pose_score ?? -1) - (a.cnn_pose_score ?? -1);
      }
      return a.rank - b.rank;
    });
  }, [batchRes, batchSort]);

  const validRows = useMemo(
    () => sortedRows.filter((r) => r.affinity_kcal_mol != null && !r.error),
    [sortedRows]
  );

  const chartData = useMemo(
    () =>
      validRows.map((r) => ({
        name: r.name.length > 16 ? `${r.name.slice(0, 14)}…` : r.name,
        fullName: r.name,
        bindingStrength: Number((-(r.affinity_kcal_mol ?? 0)).toFixed(2)),
        strainPenalty: Number((r.strain_kcal_mol ?? 0).toFixed(2)),
      })),
    [validRows]
  );

  const topWinner = validRows[0] ?? null;
  const relaxedCount = validRows.filter((r) => (r.strain_kcal_mol ?? 0) <= 5.0).length;
  const refLineAbs =
    batchRes?.reference_benchmark_kcal_mol != null
      ? Number(Math.abs(batchRes.reference_benchmark_kcal_mol).toFixed(2))
      : null;

  const batchResultKey = batchRes
    ? `${batchRes.pdb_id}:${batchRes.rows.map((r) => `${r.smiles}:${r.affinity_kcal_mol}`).join("|")}`
    : "";

  return (
    <div className="space-y-4">
      {/* Control Card */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-400" />
              Pocket Analog Series Batch-Dock &amp; SAR Ranker
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Dock up to 10 analogs into the same binding pocket under identical ETKDGv3 + Vina + MMFF94 strain rules and compare side by side.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadTray}
              disabled={!activeSmiles.trim() && workingSet.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold disabled:opacity-40"
            >
              Load Compare Tray ({workingSet.length})
            </button>
            <button
              type="button"
              disabled={loading || parsedCount === 0}
              onClick={() => void handleRunBatch()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50"
            >
              {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              {loading ? `Docking ${parsedCount} Analogs (${formatElapsed(elapsedSec)})...` : `Dock Analog Series (${parsedCount})`}
            </button>
          </div>
        </div>

        {/* Curated Analog Series Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
            Curated Series:
          </span>
          {ANALOG_SERIES_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={loading}
              onClick={() => {
                onChangePdb(preset.pdbId);
                setBatchText(serializeLines(preset.items));
                void handleRunBatch(preset.pdbId, preset.items, false);
              }}
              className="px-2.5 py-1 rounded-md text-[11px] bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 transition-colors disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Receptor selector + Batch SMILES textarea */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 space-y-1.5">
            <label className="block text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
              Target Binding Pocket
            </label>
            <select
              value={selectedPdb}
              onChange={(e) => onChangePdb(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 text-xs"
            >
              {targets.map((t) => (
                <option key={t.pdb_id} value={t.pdb_id}>
                  {t.pdb_id} — {t.name} {t.moa_code ? `(${t.moa_code})` : ""}
                </option>
              ))}
            </select>
            <p className="text-[10.5px] text-slate-500 leading-relaxed">
              Format: one ligand per line as <code className="text-slate-300">SMILES Name</code> (max 10 analogs). Cached GPU poses return instantaneously.
            </p>
          </div>
          <div className="lg:col-span-8 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[10.5px] uppercase tracking-wider text-slate-400 font-semibold">
                Analog Series ({parsedCount} / 10 queued)
              </label>
              {batchRes && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleRunBatch(batchRes.pdb_id, undefined, true)}
                  className="inline-flex items-center gap-1 text-[10.5px] text-slate-400 hover:text-slate-200"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                  Force Re-dock Batch
                </button>
              )}
            </div>
            <textarea
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              rows={4}
              spellCheck={false}
              placeholder="CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1 Mesotrione"
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-mono text-[11px] leading-relaxed"
            />
          </div>
        </div>

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs">
            {err}
          </div>
        )}
      </div>

      {/* Results View */}
      {batchRes && (
        <div className="space-y-4">
          {topWinner && (
            <WorkbenchDecisionStrip
              verdict={
                (topWinner.affinity_kcal_mol ?? 0) <= -8.5 && (topWinner.strain_kcal_mol ?? 0) <= 5
                  ? "go"
                  : "caution"
              }
              verdictLabel={`#1 Winner: ${topWinner.name}`}
              summary={`${batchRes.pdb_id} · ${batchRes.target_name} · ${validRows.length}/${batchRes.rows.length} docked cleanly`}
              metrics={[
                {
                  label: "Top Affinity / Est. Ki",
                  value: `${topWinner.affinity_kcal_mol?.toFixed(2)} kcal · ~${
                    topWinner.estimated_ki_nm != null
                      ? topWinner.estimated_ki_nm < 1000
                        ? `${topWinner.estimated_ki_nm.toFixed(0)} nM`
                        : `${(topWinner.estimated_ki_nm / 1000).toFixed(2)} µM`
                      : "—"
                  }`,
                  tone: (topWinner.affinity_kcal_mol ?? 0) <= -8.5 ? "emerald" : "amber",
                },
                {
                  label: "Δ vs. Reference",
                  value:
                    topWinner.delta_vs_reference_kcal_mol != null
                      ? `${topWinner.delta_vs_reference_kcal_mol > 0 ? "+" : ""}${topWinner.delta_vs_reference_kcal_mol} kcal`
                      : "—",
                  tone:
                    topWinner.delta_vs_reference_kcal_mol != null && topWinner.delta_vs_reference_kcal_mol <= 0.3
                      ? "emerald"
                      : "slate",
                },
                {
                  label: "Relaxed Poses (<=5 kcal)",
                  value: `${relaxedCount} / ${validRows.length}`,
                  tone: relaxedCount === validRows.length ? "emerald" : "amber",
                },
                {
                  label: "Runtime / Engine",
                  value: `${(batchRes.runtime_ms / 1000).toFixed(2)}s · ${batchRes.device}`,
                  tone: "cyan",
                },
              ]}
              provenance={{
                kind: "insilico",
                label: "IN SILICO · BATCH SAR",
                detail: `Same-pocket ETKDGv3 + PyTorch Vina + MMFF94 Strain (${batchRes.pdb_id})`,
              }}
            />
          )}

          {/* Dual Audience Summary Cards */}
          <div
            className={`grid gap-3 ${
              audience === "dual" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
            }`}
          >
            {(audience === "dual" || audience === "plain") && (
              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    In Plain English · Series Winner
                  </div>
                  <SaveToNotebookButton
                    entryKey={batchResultKey}
                    label="Save Batch to Notebook"
                    savedLabel="Saved Batch Note"
                    buildPayload={() => {
                      const tableLines = [
                        "| Rank | Analog | ΔG (kcal/mol) | ΔBest | Est. Ki (nM) | CNN Pose | Consensus | Strain (+kcal) | HB | Top Contacts |",
                        "|---:|---|---:|---:|---:|---:|---:|---:|---:|---|",
                        ...sortedRows.map(
                          (r) =>
                            `| ${r.rank} | ${r.name} | ${r.affinity_kcal_mol ?? "err"} | ${r.delta_vs_best_kcal_mol ?? "—"} | ${r.estimated_ki_nm ?? "—"} | ${r.cnn_pose_score != null ? `${Math.round(r.cnn_pose_score * 100)}% (pKd ${r.cnn_affinity_pkd ?? "—"})` : "—"} | ${r.consensus_score ?? "—"} | ${r.strain_kcal_mol ?? "—"} | ${r.hbond_count} | ${r.top_contacts.slice(0, 2).join(", ") || r.error || "—"} |`
                        ),
                      ].join("\n");
                      return {
                        title: `Batch Pocket SAR in ${batchRes.pdb_id}: ${topWinner?.name || batchRes.rows[0]?.name || "Series"}`,
                        category: "lab_note",
                        status: (topWinner?.affinity_kcal_mol ?? 0) <= -8.5 ? "validated" : "active_hypothesis",
                        active_smiles: topWinner?.smiles || activeSmiles,
                        active_name: topWinner?.name || activeName,
                        tags: ["docking-batch", batchRes.pdb_id, "3d-cnn"],
                        molecules: validRows.slice(0, 4).map((r, idx) => ({
                          smiles: r.smiles,
                          name: r.name,
                          role: idx === 0 ? "Lead" : "Analog",
                        })),
                        metrics: [
                          {
                            label: "Top Affinity",
                            value: topWinner?.affinity_kcal_mol != null ? `${topWinner.affinity_kcal_mol.toFixed(2)} kcal` : "—",
                            tone: (topWinner?.affinity_kcal_mol ?? 0) <= -8.5 ? "emerald" : "amber",
                          },
                          ...(topWinner?.cnn_pose_score != null
                            ? [
                                {
                                  label: "3D-CNN / Consensus",
                                  value: `${Math.round(topWinner.cnn_pose_score * 100)}% · ${topWinner.consensus_score ?? "—"}/100`,
                                  tone: topWinner.cnn_pose_score >= 0.72 ? ("emerald" as const) : ("amber" as const),
                                },
                              ]
                            : []),
                          {
                            label: "Relaxed Poses",
                            value: `${relaxedCount}/${validRows.length}`,
                            tone: relaxedCount === validRows.length ? "emerald" : "amber",
                          },
                        ],
                        content: `## Batch Pocket Comparison — ${batchRes.target_name} (${batchRes.pdb_id})\n\n**Plain English:** ${batchRes.layperson_summary}\n\n**Chemist Readout:** \`${batchRes.chemist_summary}\`\n\n${tableLines}`,
                      };
                    }}
                  />
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{batchRes.layperson_summary}</p>
              </div>
            )}

            {(audience === "dual" || audience === "chemist") && (
              <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                  <Beaker className="w-3.5 h-3.5" />
                  Chemist Readout · Pocket SAR Ranking
                </div>
                <p className="text-[11.5px] font-mono text-slate-200 leading-relaxed break-words">
                  {batchRes.chemist_summary}
                </p>
              </div>
            )}
          </div>

          {/* Recharts Affinity vs Strain Chart */}
          {chartData.length > 0 && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Binding Strength (−ΔG) vs. Internal Bending Strain (MMFF94)
                </h4>
                {refLineAbs != null && (
                  <span className="text-[10.5px] font-mono text-cyan-300">
                    Dashed Cyan Line = Commercial Reference Benchmark ({batchRes.reference_benchmark_kcal_mol} kcal/mol)
                  </span>
                )}
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b1426",
                        borderColor: "#334155",
                        borderRadius: "8px",
                        fontSize: "11px",
                        color: "#e2e8f0",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    {refLineAbs != null && (
                      <ReferenceLine
                        y={refLineAbs}
                        stroke="#22d3ee"
                        strokeDasharray="5 4"
                        label={{
                          value: `Ref ${batchRes.reference_benchmark_kcal_mol} kcal`,
                          fill: "#22d3ee",
                          fontSize: 10,
                          position: "right",
                        }}
                      />
                    )}
                    <Bar
                      dataKey="bindingStrength"
                      name="Binding Strength (−ΔG kcal/mol)"
                      fill="#10b981"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="strainPenalty"
                      name="MMFF Strain (+kcal/mol)"
                      fill="#f59e0b"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Dark-Canvas Comparison Table */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-900/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Ranked Analog Comparison ({validRows.length} docked)
              </span>
              <div className="inline-flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-0.5">
                <span className="px-2 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Sort:
                </span>
                {(
                  [
                    { id: "consensus", label: "Consensus" },
                    { id: "vina", label: "Vina ΔG" },
                    { id: "cnn", label: "3D-CNN" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBatchSort(opt.id)}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                      batchSort === opt.id
                        ? "bg-emerald-500/20 border border-emerald-500/45 text-emerald-200"
                        : "border border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2.5">Rank</th>
                    <th className="px-3 py-2.5">2D Structure</th>
                    <th className="px-3 py-2.5">Analog</th>
                    <th className="px-3 py-2.5">Affinity / ΔBest</th>
                    <th className="px-3 py-2.5">3D-CNN / Consensus</th>
                    <th className="px-3 py-2.5">Est. Ki &amp; LE</th>
                    <th className="px-3 py-2.5">MMFF Strain</th>
                    <th className="px-3 py-2.5">Metal / Overlap</th>
                    <th className="px-3 py-2.5">Top Contacts &amp; TSR</th>
                    <th className="px-3 py-2.5 text-right">3D View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 tabular-nums">
                  {sortedRows.map((r, dispIdx) => {
                    const isWinner = dispIdx === 0 && !r.error;
                    const highStrain = (r.strain_kcal_mol ?? 0) > 5.0;
                    const kiStr =
                      r.estimated_ki_nm != null
                        ? r.estimated_ki_nm < 1000
                          ? `${r.estimated_ki_nm.toFixed(0)} nM`
                          : `${(r.estimated_ki_nm / 1000).toFixed(2)} µM`
                        : "—";

                    return (
                      <tr
                        key={`${r.rank}-${r.smiles}`}
                        className={isWinner ? "bg-emerald-950/15" : "hover:bg-slate-900/45"}
                      >
                        <td className="px-3 py-2.5 font-bold">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-full border text-[11px] ${
                              isWinner
                                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                                : "bg-slate-900 border-slate-700 text-slate-300"
                            }`}
                          >
                            {dispIdx + 1}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {r.svg ? (
                            <SafeSvg
                              className="mol-svg-dark w-[124px] h-[74px] rounded-lg border border-slate-800 overflow-hidden flex items-center justify-center p-1"
                              svg={r.svg}
                            />
                          ) : (
                            <div className="w-[124px] h-[74px] rounded-lg border border-slate-800 bg-[#0b1426] flex items-center justify-center text-[10px] text-slate-500">
                              No preview
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-100">{r.name}</div>
                          <div className="text-[10px] font-mono text-slate-500 truncate max-w-[170px]" title={r.smiles}>
                            {r.smiles}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          {r.error ? (
                            <span className="text-rose-300 text-[11px]">{r.error}</span>
                          ) : (
                            <div>
                              <div className="font-bold text-emerald-300 text-sm">
                                {r.affinity_kcal_mol?.toFixed(2)} kcal/mol
                              </div>
                              <div className="text-[10px] text-slate-400">
                                ΔBest:{" "}
                                <span className="font-mono text-slate-200">
                                  {r.delta_vs_best_kcal_mol === 0
                                    ? "0.00"
                                    : `${(r.delta_vs_best_kcal_mol ?? 0) > 0 ? "+" : ""}${r.delta_vs_best_kcal_mol}`}
                                </span>
                                {r.delta_vs_reference_kcal_mol != null && (
                                  <span>
                                    {" · "}ΔRef:{" "}
                                    <span className="font-mono text-cyan-300">
                                      {r.delta_vs_reference_kcal_mol > 0 ? "+" : ""}
                                      {r.delta_vs_reference_kcal_mol}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {r.cnn_pose_score != null ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${
                                    r.cnn_pose_score >= 0.72
                                      ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                                      : r.cnn_pose_score >= 0.48
                                      ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                      : "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  }`}
                                >
                                  CNN {Math.round(r.cnn_pose_score * 100)}%
                                </span>
                                {r.consensus_score != null && (
                                  <span className="text-[10.5px] font-mono text-amber-200">
                                    {r.consensus_score}/100
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                pKd {r.cnn_affinity_pkd ?? "—"}
                              </div>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-cyan-200">{kiStr}</div>
                          <div className="text-[10px] text-slate-400">
                            LE {r.ligand_efficiency ?? "—"} · {r.hbond_count} HB
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          {r.strain_kcal_mol != null ? (
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[10.5px] font-semibold ${
                                highStrain
                                  ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  : r.strain_kcal_mol > 3
                                  ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                  : "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                              }`}
                            >
                              +{r.strain_kcal_mol} kcal
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[11px]">
                          {r.metal_anchor_distance_a != null && (
                            <div className="text-amber-200">
                              Metal {r.metal_anchor_distance_a} Å
                            </div>
                          )}
                          {r.native_contact_overlap_pct != null && (
                            <div className="text-slate-300">
                              Native {r.native_contact_overlap_pct}%
                            </div>
                          )}
                          {r.metal_anchor_distance_a == null && r.native_contact_overlap_pct == null && "—"}
                        </td>
                        <td className="px-3 py-2.5 space-y-1 max-w-[220px]">
                          <div className="text-[10.5px] text-slate-300 truncate">
                            {r.top_contacts.slice(0, 2).join(" · ") || "—"}
                          </div>
                          {r.tsr_hotspot_contacts.length > 0 && (
                            <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-200 text-[9.5px] font-semibold">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              TSR: {r.tsr_hotspot_contacts.join(", ")}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {!r.error && (
                            <button
                              type="button"
                              onClick={() => onInspectPose(r.smiles, r.name, batchRes.pdb_id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/50 text-slate-200 hover:text-emerald-200 text-[11px] font-semibold"
                            >
                              <span>Inspect 3D Pose</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
