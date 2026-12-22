import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Database, Flame, Grid3X3, Layers, Play, Sliders, Sparkles, Upload } from "lucide-react";
import { InfoTooltip } from "../../components/InfoTooltip";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SubTabBar } from "../../../../core/components/AlphaTabs";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  DomainProfileId,
  PlatePotencyAssayResponse,
  WetlabAssayPresetsResponse,
} from "../../types";

type AudienceMode = "dual" | "plain" | "chemist";
type PlateSubMode = "plate_qc" | "paired_dr" | "enzymology" | "dsf" | "synergy";
type SynergyMetricView = "bliss_excess" | "hsa_excess" | "loewe_excess" | "obs_pct";

function synergyCellColor(val: number, isMono: boolean, view: SynergyMetricView, goal: "efficacy" | "safener"): string {
  if (isMono) return "bg-slate-900 border-slate-700/80 text-slate-300";
  if (view === "obs_pct") {
    if (val >= 75) return "bg-cyan-500/35 border-cyan-400/60 text-cyan-100 font-semibold";
    if (val >= 40) return "bg-sky-500/20 border-sky-500/40 text-sky-100";
    return "bg-slate-900 border-slate-800 text-slate-300";
  }
  const effective = goal === "safener" ? -val : val;
  if (effective >= 15) return "bg-emerald-500/35 border-emerald-400/65 text-emerald-100 font-bold";
  if (effective >= 7) return "bg-emerald-500/18 border-emerald-500/40 text-emerald-200";
  if (effective <= -15) return "bg-rose-500/35 border-rose-400/65 text-rose-100 font-bold";
  if (effective <= -7) return "bg-amber-500/20 border-amber-500/45 text-amber-100";
  return "bg-slate-900/90 border-slate-800 text-slate-300";
}

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  domainProfile?: DomainProfileId;
  audience: AudienceMode;
  presets: WetlabAssayPresetsResponse["plate_potency"];
  requestedSubMode?: { mode: PlateSubMode; seq: number } | null;
  onLibraryChanged?: () => void;
}

const VERDICT_STYLE: Record<string, string> = {
  go: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  caution: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  stop: "bg-rose-500/15 border-rose-500/40 text-rose-200",
};

function heatColor(pct: number, role: string): string {
  if (role === "pos_ctrl") return "bg-emerald-500/70 border-emerald-300/70 text-white";
  if (role === "neg_ctrl") return "bg-slate-700/70 border-slate-500/60 text-slate-200";
  if (pct >= 70) return "bg-rose-500/80 border-rose-300/80 text-white font-bold";
  if (pct >= 50) return "bg-amber-500/70 border-amber-300/70 text-slate-950 font-bold";
  if (pct >= 25) return "bg-cyan-500/35 border-cyan-500/40 text-cyan-100";
  return "bg-slate-900 border-slate-800 text-slate-400";
}

export const PlatePotencyTab: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  domainProfile = "pharma",
  audience,
  presets,
  requestedSubMode = null,
  onLibraryChanged,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const [subMode, setSubMode] = useState<PlateSubMode>(requestedSubMode?.mode ?? "plate_qc");
  useEffect(() => {
    if (requestedSubMode?.mode) setSubMode(requestedSubMode.mode);
  }, [requestedSubMode]);
  const [res, setRes] = useState<PlatePotencyAssayResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Plate QC state
  const [plateCsv, setPlateCsv] = useState(presets.plate_qc[0]?.csv_text || "");
  const [posCol, setPosCol] = useState(1);
  const [negCol, setNegCol] = useState(12);
  const [hitThresh, setHitThresh] = useState(50);

  // Paired DR state
  const [drCsv, setDrCsv] = useState(presets.paired_dr[0]?.csv_text || "");
  const [drMode, setDrMode] = useState<"selectivity" | "resistance">("selectivity");
  const [labelA, setLabelA] = useState("On-Target");
  const [labelB, setLabelB] = useState("Off-Target");
  const [xUnit, setXUnit] = useState("nM");
  const [yUnit, setYUnit] = useState("% Activity");

  // Enzymology state
  const [ic50Nm, setIc50Nm] = useState(18.5);
  const [substrateUm, setSubstrateUm] = useState(50);
  const [kmUm, setKmUm] = useState(12.5);
  const [mechanism, setMechanism] = useState<"competitive" | "noncompetitive" | "uncompetitive">("competitive");
  const [enzymeNm, setEnzymeNm] = useState(20);
  const [enzCsv, setEnzCsv] = useState(presets.enzymology[0]?.csv_text || "");

  // DSF state
  const [dsfCsv, setDsfCsv] = useState(presets.dsf[0]?.csv_text || "");
  const [dsfView, setDsfView] = useState<"rfu" | "deriv">("rfu");

  // Combination Synergy state (Bliss / Loewe / HSA)
  const synergyPresets = presets.synergy || [];
  const [synCsv, setSynCsv] = useState(synergyPresets[0]?.csv_text || "");
  const [synDrugA, setSynDrugA] = useState(synergyPresets[0]?.drug_a_name || "Agent A");
  const [synDrugB, setSynDrugB] = useState(synergyPresets[0]?.drug_b_name || "Agent B");
  const [synUnitA, setSynUnitA] = useState(synergyPresets[0]?.unit_a || "nM");
  const [synUnitB, setSynUnitB] = useState(synergyPresets[0]?.unit_b || "nM");
  const [synGoal, setSynGoal] = useState<"efficacy" | "safener">(synergyPresets[0]?.synergy_goal || "efficacy");
  const [synView, setSynView] = useState<SynergyMetricView>("bliss_excess");

  // Sync preset CSVs once presets finish loading
  useEffect(() => {
    if (!plateCsv && presets.plate_qc[0]) setPlateCsv(presets.plate_qc[0].csv_text);
    if (!drCsv && presets.paired_dr[0]) {
      const p0 = presets.paired_dr.find((p) => p.domain === (isAgro ? "agro" : "pharma")) || presets.paired_dr[0];
      setDrCsv(p0.csv_text);
      setDrMode(p0.comparison_mode);
      setLabelA(p0.label_a);
      setLabelB(p0.label_b);
      setXUnit(p0.x_unit);
      setYUnit(p0.y_unit);
    }
    if (!enzCsv && presets.enzymology[0]) setEnzCsv(presets.enzymology[0].csv_text);
    if (!dsfCsv && presets.dsf[0]) setDsfCsv(presets.dsf[0].csv_text);
    if (!synCsv && synergyPresets[0]) {
      const s0 = synergyPresets.find((p) => p.domain === (isAgro ? "agro" : "pharma")) || synergyPresets[0];
      setSynCsv(s0.csv_text);
      setSynDrugA(s0.drug_a_name);
      setSynDrugB(s0.drug_b_name);
      setSynUnitA(s0.unit_a);
      setSynUnitB(s0.unit_b);
      setSynGoal(s0.synergy_goal);
    }
  }, [presets, isAgro, plateCsv, drCsv, enzCsv, dsfCsv, synCsv, synergyPresets]);

  const sortByDomain = <T extends { domain: "pharma" | "agro" }>(arr: T[]) =>
    [...arr].sort((a, b) => (a.domain === (isAgro ? "agro" : "pharma") ? -1 : b.domain === (isAgro ? "agro" : "pharma") ? 1 : 0));

  const runFit = useCallback(
    async (mode: PlateSubMode, ov?: Record<string, any>) => {
      const csvForMode =
        mode === "plate_qc"
          ? ov?.csv_text ?? plateCsv
          : mode === "paired_dr"
          ? ov?.csv_text ?? drCsv
          : mode === "enzymology"
          ? ov?.csv_text ?? enzCsv
          : mode === "synergy"
          ? ov?.csv_text ?? synCsv
          : ov?.csv_text ?? dsfCsv;
      if (mode !== "enzymology" && !csvForMode.trim()) return;
      setLoading(true);
      setErr(null);
      setSavedMsg(null);
      try {
        const data = await mollabApi.fitPlatePotencyAssay(
          mode === "plate_qc"
            ? {
                assay_type: "plate_qc",
                csv_text: csvForMode,
                pos_ctrl_col: ov?.pos_ctrl_col ?? posCol,
                neg_ctrl_col: ov?.neg_ctrl_col ?? negCol,
                hit_threshold_pct: ov?.hit_threshold_pct ?? hitThresh,
                signal_direction: "inhibition",
              }
            : mode === "paired_dr"
            ? {
                assay_type: "paired_dr",
                csv_text: csvForMode,
                comparison_mode: ov?.comparison_mode ?? drMode,
                label_a: ov?.label_a ?? labelA,
                label_b: ov?.label_b ?? labelB,
                x_unit: ov?.x_unit ?? xUnit,
                y_unit: ov?.y_unit ?? yUnit,
              }
            : mode === "enzymology"
            ? {
                assay_type: "enzymology",
                csv_text: csvForMode,
                ic50_nm: ov?.ic50_nm ?? ic50Nm,
                substrate_um: ov?.substrate_um ?? substrateUm,
                km_um: ov?.km_um ?? kmUm,
                mechanism: ov?.mechanism ?? mechanism,
                enzyme_conc_nm: ov?.enzyme_conc_nm ?? enzymeNm,
              }
            : mode === "synergy"
            ? {
                assay_type: "synergy",
                csv_text: csvForMode,
                drug_a_name: ov?.drug_a_name ?? synDrugA,
                drug_b_name: ov?.drug_b_name ?? synDrugB,
                unit_a: ov?.unit_a ?? synUnitA,
                unit_b: ov?.unit_b ?? synUnitB,
                synergy_goal: ov?.synergy_goal ?? synGoal,
              }
            : {
                assay_type: "dsf",
                csv_text: csvForMode,
              }
        );
        setRes(data);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Assay analysis failed.");
      } finally {
        setLoading(false);
      }
    },
    [plateCsv, posCol, negCol, hitThresh, drCsv, drMode, labelA, labelB, xUnit, yUnit, enzCsv, ic50Nm, substrateUm, kmUm, mechanism, enzymeNm, dsfCsv, synCsv, synDrugA, synDrugB, synUnitA, synUnitB, synGoal]
  );

  useEffect(() => {
    void runFit(subMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subMode, presets.plate_qc.length]);

  const handleSaveToLibrary = async () => {
    if (!res || saving || !activeSmiles.trim() || Object.keys(res.library_writeback).length === 0) return;
    setSaving(true);
    setSavedMsg(null);
    setErr(null);
    try {
      await mollabApi.attachCompoundExperimental({
        project_id: typeof activeProjectId === "number" ? activeProjectId : null,
        smiles: activeSmiles,
        name: activeName,
        experimental: res.library_writeback,
        tags: [`bench-${res.assay_type}`, "potency-assay"],
        notes: res.chemist_detail,
      });
      setSavedMsg(`Saved ${Object.keys(res.library_writeback).join(", ")} to ${activeName || "Library"}.`);
      onLibraryChanged?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save potency result.");
    } finally {
      setSaving(false);
    }
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>, target: PlateSubMode) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || "");
      if (target === "plate_qc") setPlateCsv(txt);
      else if (target === "paired_dr") setDrCsv(txt);
      else if (target === "enzymology") setEnzCsv(txt);
      else setDsfCsv(txt);
      void runFit(target, { csv_text: txt });
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const mergedDrData = useMemo(() => {
    if (!res || res.assay_type !== "paired_dr") return [];
    const rows: Array<Record<string, number>> = [];
    for (const c of res.curve_points || []) rows.push({ log_x: c.log_x, fit_a: c.fit_a, fit_b: c.fit_b });
    for (const o of res.obs_points || []) rows.push({ log_x: o.log_x, obs_a: o.obs_a, obs_b: o.obs_b });
    return rows.sort((a, b) => a.log_x - b.log_x);
  }, [res]);

  const mergedEnzData = useMemo(() => {
    if (!res || res.assay_type !== "enzymology") return [];
    const rows: Array<Record<string, number>> = [];
    for (const c of res.curve_points || []) rows.push({ log_x: c.log_x, fit_frac: c.fit_frac });
    for (const o of res.obs_points || []) rows.push({ log_x: o.log_x, obs_frac: o.obs_frac });
    return rows.sort((a, b) => a.log_x - b.log_x);
  }, [res]);

  const rowLabels = "ABCDEFGH";

  return (
    <div className="space-y-4">
      <SubTabBar
        ariaLabel="Plate QC and potency assay modes"
        activeId={subMode}
        onChange={setSubMode}
        tabs={[
          { id: "plate_qc", label: "96-Well Plate QC (Z')", icon: <Grid3X3 className="w-3.5 h-3.5" /> },
          { id: "paired_dr", label: "Paired 4PL (SI / RF)", icon: <Layers className="w-3.5 h-3.5" /> },
          { id: "enzymology", label: "Ki & Morrison", icon: <Sliders className="w-3.5 h-3.5" /> },
          { id: "dsf", label: "DSF Thermal Shift (ΔTm)", icon: <Flame className="w-3.5 h-3.5" /> },
          { id: "synergy", label: "Combo Synergy (Bliss/Loewe)", icon: <Sparkles className="w-3.5 h-3.5" /> },
        ]}
      />

      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Presets:
            </span>
            {subMode === "plate_qc" &&
              sortByDomain(presets.plate_qc).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setPlateCsv(p.csv_text);
                    setPosCol(p.pos_ctrl_col);
                    setNegCol(p.neg_ctrl_col);
                    setHitThresh(p.hit_threshold_pct);
                    void runFit("plate_qc", p);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "paired_dr" &&
              sortByDomain(presets.paired_dr).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setDrCsv(p.csv_text);
                    setDrMode(p.comparison_mode);
                    setLabelA(p.label_a);
                    setLabelB(p.label_b);
                    setXUnit(p.x_unit);
                    setYUnit(p.y_unit);
                    void runFit("paired_dr", p);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "enzymology" &&
              sortByDomain(presets.enzymology).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setIc50Nm(p.ic50_nm);
                    setSubstrateUm(p.substrate_um);
                    setKmUm(p.km_um);
                    setMechanism(p.mechanism);
                    setEnzymeNm(p.enzyme_conc_nm);
                    setEnzCsv(p.csv_text);
                    void runFit("enzymology", p);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "dsf" &&
              sortByDomain(presets.dsf).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.note}
                  onClick={() => {
                    setDsfCsv(p.csv_text);
                    void runFit("dsf", { csv_text: p.csv_text });
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
            {subMode === "synergy" &&
              sortByDomain(synergyPresets).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.description || p.note}
                  onClick={() => {
                    setSynCsv(p.csv_text);
                    setSynDrugA(p.drug_a_name);
                    setSynDrugB(p.drug_b_name);
                    setSynUnitA(p.unit_a);
                    setSynUnitB(p.unit_b);
                    setSynGoal(p.synergy_goal);
                    void runFit("synergy", p);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200"
                >
                  {p.name}
                </button>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {res && Object.keys(res.library_writeback).length > 0 && (
              <button
                type="button"
                disabled={saving || !activeSmiles.trim()}
                onClick={() => void handleSaveToLibrary()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold disabled:opacity-50"
              >
                <Database className="w-3.5 h-3.5" />
                {saving ? "Saving..." : "Save to Library"}
              </button>
            )}
            {res && (
              <SaveToNotebookButton
                entryKey={`wetlab-plate:${subMode}:${activeSmiles}:${res.decision_badge}`}
                buildPayload={() => ({
                  title: `Plate/Potency (${subMode}): ${activeName || activeSmiles} — ${res.decision_badge}`,
                  content: `${res.plain_summary}\n\n${res.chemist_detail}`,
                  category: "lab_note",
                  active_smiles: activeSmiles,
                  active_name: activeName,
                  tags: ["bench", "potency", subMode],
                  project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                })}
              />
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void runFit(subMode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? "Analyzing..." : "Analyze"}
            </button>
          </div>
        </div>

        {/* Plate QC */}
        {subMode === "plate_qc" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <label className="text-slate-400">
                  Pos Ctrl Col
                  <input type="number" min={1} max={12} value={posCol} onChange={(e) => setPosCol(Number(e.target.value) || 1)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  Neg Ctrl Col
                  <input type="number" min={1} max={12} value={negCol} onChange={(e) => setNegCol(Number(e.target.value) || 12)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  Hit % Cutoff
                  <input type="number" value={hitThresh} onChange={(e) => setHitThresh(Number(e.target.value) || 50)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>8×12 Matrix CSV</span>
                <label className="inline-flex items-center gap-1 text-cyan-300 cursor-pointer hover:underline">
                  <Upload className="w-3 h-3" /> Upload
                  <input type="file" accept=".csv,.txt,.tsv" className="hidden" onChange={(e) => handleCsvUpload(e, "plate_qc")} />
                </label>
              </div>
              <textarea rows={5} value={plateCsv} onChange={(e) => setPlateCsv(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[10px] text-slate-100" />
              {res?.hits && res.hits.length > 0 && (
                <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-amber-300">Top Hit Wells ({res.hits.length})</div>
                  <div className="flex flex-wrap gap-1.5">
                    {res.hits.slice(0, 10).map((h) => (
                      <span key={h.well} className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 font-mono text-[10px]">
                        {h.well} ({h.pct_effect}%)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="lg:col-span-8 overflow-x-auto">
              <div className="min-w-[520px] space-y-1">
                <div className="grid gap-1 text-center text-[10px] text-slate-400 font-mono" style={{ gridTemplateColumns: "24px repeat(12, minmax(0, 1fr))" }}>
                  <span />
                  {Array.from({ length: 12 }, (_, c) => (
                    <span key={c}>{c + 1}</span>
                  ))}
                </div>
                {Array.from({ length: res?.metrics?.n_rows || 8 }, (_, r) => (
                  <div key={r} className="grid gap-1 items-center" style={{ gridTemplateColumns: "24px repeat(12, minmax(0, 1fr))" }}>
                    <span className="text-[10px] text-slate-400 font-mono text-center">{rowLabels[r]}</span>
                    {Array.from({ length: res?.metrics?.n_cols || 12 }, (_, c) => {
                      const w = res?.wells?.find((it) => it.row === r && it.col === c);
                      return (
                        <div
                          key={c}
                          title={w ? `${w.well}: ${w.raw} (${w.pct_effect}% effect · ${w.role})` : ""}
                          className={`h-7 rounded border text-[9px] font-mono flex items-center justify-center ${
                            w ? heatColor(w.pct_effect, w.role) : "bg-slate-900 border-slate-800 text-slate-600"
                          }`}
                        >
                          {w ? (w.role === "pos_ctrl" ? "+" : w.role === "neg_ctrl" ? "−" : `${Math.round(w.pct_effect)}`) : ""}
                        </div>
                      );
                    })}
                  </div>
                ))}
                <div className="flex flex-wrap gap-3 pt-1 text-[10px] text-slate-400">
                  <span><span className="inline-block w-2.5 h-2.5 rounded bg-emerald-500/70 mr-1" />Pos Ctrl</span>
                  <span><span className="inline-block w-2.5 h-2.5 rounded bg-slate-700/70 mr-1" />Neg Ctrl</span>
                  <span><span className="inline-block w-2.5 h-2.5 rounded bg-rose-500/80 mr-1" />Strong Hit (≥70%)</span>
                  <span><span className="inline-block w-2.5 h-2.5 rounded bg-amber-500/70 mr-1" />Hit (≥50%)</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Paired 4PL */}
        {subMode === "paired_dr" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="text-slate-400">
                  Mode
                  <select value={drMode} onChange={(e) => setDrMode(e.target.value as "selectivity" | "resistance")} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100">
                    <option value="selectivity">Selectivity (SI)</option>
                    <option value="resistance">Resistance (RF)</option>
                  </select>
                </label>
                <label className="text-slate-400">
                  X Unit
                  <input value={xUnit} onChange={(e) => setXUnit(e.target.value)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  Curve A Label
                  <input value={labelA} onChange={(e) => setLabelA(e.target.value)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  Curve B Label
                  <input value={labelB} onChange={(e) => setLabelB(e.target.value)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
              </div>
              <textarea rows={6} value={drCsv} onChange={(e) => setDrCsv(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100" />
            </div>
            <div className="lg:col-span-8 h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={mergedDrData} margin={{ top: 22, right: 18, left: 4, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    type="number"
                    dataKey="log_x"
                    domain={["dataMin", "dataMax"]}
                    stroke="#94a3b8"
                    fontSize={11}
                    tickFormatter={(v: number) => `${(10 ** v).toPrecision(2)}`}
                  />
                  <YAxis domain={[0, 105]} stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  <ReferenceLine y={50} stroke="#64748b" strokeDasharray="4 4" label={{ value: "50%", fill: "#94a3b8", fontSize: 10, position: "insideTopRight" }} />
                  <Line type="monotone" dataKey="fit_a" stroke="#10b981" strokeWidth={2} dot={false} name={`${labelA} (Fit)`} />
                  <Line type="monotone" dataKey="fit_b" stroke="#f59e0b" strokeWidth={2} dot={false} name={`${labelB} (Fit)`} />
                  <Scatter dataKey="obs_a" fill="#34d399" name={`${labelA} (Obs)`} />
                  <Scatter dataKey="obs_b" fill="#fbbf24" name={`${labelB} (Obs)`} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Enzymology */}
        {subMode === "enzymology" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-5 space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                <label className="text-slate-400">
                  IC50 (nM)
                  <input type="number" step={0.5} value={ic50Nm} onChange={(e) => setIc50Nm(Number(e.target.value))} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  [S] (µM)
                  <input type="number" step={1} value={substrateUm} onChange={(e) => setSubstrateUm(Number(e.target.value))} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  Km (µM)
                  <input type="number" step={0.5} value={kmUm} onChange={(e) => setKmUm(Number(e.target.value))} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  Mechanism
                  <select value={mechanism} onChange={(e) => setMechanism(e.target.value as any)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100">
                    <option value="competitive">Competitive</option>
                    <option value="noncompetitive">Non-competitive</option>
                    <option value="uncompetitive">Uncompetitive</option>
                  </select>
                </label>
                <label className="text-slate-400">
                  [E] (nM, Morrison)
                  <input type="number" step={1} value={enzymeNm} onChange={(e) => setEnzymeNm(Number(e.target.value))} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
              </div>
              <textarea rows={5} value={enzCsv} onChange={(e) => setEnzCsv(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100" />
            </div>
            <div className="lg:col-span-7 h-[230px]">
              {mergedEnzData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={mergedEnzData} margin={{ top: 22, right: 16, left: 4, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" dataKey="log_x" domain={["dataMin", "dataMax"]} stroke="#94a3b8" fontSize={11} tickFormatter={(v: number) => `${(10 ** v).toPrecision(2)}`} />
                    <YAxis domain={[0, 1.05]} stroke="#94a3b8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                    <Line type="monotone" dataKey="fit_frac" stroke="#a78bfa" strokeWidth={2} dot={false} name="Morrison Fit (vi/v0)" />
                    <Scatter dataKey="obs_frac" fill="#38bdf8" name="Measured (vi/v0)" />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full rounded-lg border border-slate-800 bg-slate-950/60 flex items-center justify-center text-slate-400 text-xs px-6 text-center">
                  Cheng–Prusoff Ki computed directly. Add [E] &gt; 0 and (conc_nm, frac_activity) CSV to render Morrison tight-binding fit.
                </div>
              )}
            </div>
          </div>
        )}

        {/* DSF */}
        {subMode === "dsf" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-1">
            <div className="lg:col-span-4 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <div className="inline-flex rounded-md bg-slate-950 border border-slate-800 p-0.5">
                  <button type="button" onClick={() => setDsfView("rfu")} className={`px-2 py-0.5 rounded font-semibold ${dsfView === "rfu" ? "bg-sky-500/20 text-sky-200" : "text-slate-400"}`}>RFU Melt</button>
                  <button type="button" onClick={() => setDsfView("deriv")} className={`px-2 py-0.5 rounded font-semibold ${dsfView === "deriv" ? "bg-amber-500/20 text-amber-200" : "text-slate-400"}`}>dF/dT Peak</button>
                </div>
                <label className="inline-flex items-center gap-1 text-cyan-300 cursor-pointer hover:underline">
                  <Upload className="w-3 h-3" /> CSV
                  <input type="file" accept=".csv,.txt,.tsv" className="hidden" onChange={(e) => handleCsvUpload(e, "dsf")} />
                </label>
              </div>
              <textarea rows={7} value={dsfCsv} onChange={(e) => setDsfCsv(e.target.value)} className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100" />
            </div>
            <div className="lg:col-span-8 h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={res?.assay_type === "dsf" ? res.curve_points || [] : []} margin={{ top: 24, right: 20, left: 4, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="temp_c" type="number" domain={["dataMin", "dataMax"]} stroke="#94a3b8" fontSize={11} unit="°C" />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }} />
                  {res?.metrics?.tm_apo_c != null && (
                    <ReferenceLine x={res.metrics.tm_apo_c} stroke="#94a3b8" strokeDasharray="3 3" label={{ value: `Apo ${res.metrics.tm_apo_c}°C`, fill: "#cbd5e1", fontSize: 10, position: "top" }} />
                  )}
                  {res?.metrics?.tm_ligand_c != null && (
                    <ReferenceLine x={res.metrics.tm_ligand_c} stroke="#f59e0b" strokeDasharray="3 3" label={{ value: `Lig ${res.metrics.tm_ligand_c}°C`, fill: "#fbbf24", fontSize: 10, position: "top" }} />
                  )}
                  <Line type="monotone" dataKey={dsfView === "rfu" ? "apo_rfu" : "apo_deriv"} stroke="#94a3b8" strokeWidth={2} dot={false} name="Apo Protein" />
                  <Line type="monotone" dataKey={dsfView === "rfu" ? "ligand_rfu" : "ligand_deriv"} stroke="#f59e0b" strokeWidth={2} dot={false} name="+ Ligand" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Combination Synergy / Antagonism Matrix (Bliss / Loewe / HSA) */}
        {subMode === "synergy" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
            <div className="lg:col-span-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <InfoTooltip term="bliss_synergy_score" showIcon>
                  <span className="text-[11px] font-semibold text-slate-200">
                    Dose-Combination Matrix
                  </span>
                </InfoTooltip>
                <div className="inline-flex rounded bg-slate-950 border border-slate-800 p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setSynGoal("efficacy");
                      void runFit("synergy", { synergy_goal: "efficacy" });
                    }}
                    className={`px-2 py-0.5 rounded font-semibold ${synGoal === "efficacy" ? "bg-emerald-500/20 text-emerald-200" : "text-slate-400"}`}
                  >
                    Efficacy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSynGoal("safener");
                      void runFit("synergy", { synergy_goal: "safener" });
                    }}
                    className={`px-2 py-0.5 rounded font-semibold ${synGoal === "safener" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400"}`}
                  >
                    Safener
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <label className="text-slate-400">
                  Agent A (Rows)
                  <input value={synDrugA} onChange={(e) => setSynDrugA(e.target.value)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
                <label className="text-slate-400">
                  Agent B (Cols)
                  <input value={synDrugB} onChange={(e) => setSynDrugB(e.target.value)} className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100" />
                </label>
              </div>
              <textarea
                rows={7}
                value={synCsv}
                onChange={(e) => setSynCsv(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
                placeholder={"conc_a\\conc_b,0,1,5,20\n0,0,6,18,41\n10,8,29,48,68"}
              />
              <div className="text-[10px] text-slate-400">
                Row 0 = Agent B doses; Col 0 = Agent A doses; Interior = % {synGoal === "safener" ? "crop injury" : "inhibition / kill"}.
              </div>
            </div>

            <div className="lg:col-span-8 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[10.5px]">
                  {(
                    [
                      { id: "bliss_excess", label: "Bliss Excess" },
                      { id: "hsa_excess", label: "HSA Excess" },
                      { id: "loewe_excess", label: "Loewe Excess" },
                      { id: "obs_pct", label: "Observed %" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSynView(m.id)}
                      className={`px-2.5 py-1 rounded font-semibold ${
                        synView === m.id
                          ? "bg-sky-500/20 text-sky-200 border border-sky-500/40"
                          : "text-slate-400 hover:text-slate-200 border border-transparent"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] text-slate-400">
                  {synGoal === "safener"
                    ? "Emerald = injury reduced (safening) · Rose = worsened injury"
                    : "Emerald = synergistic (+≥10%) · Slate = additive · Rose = antagonistic (≤−10%)"}
                </span>
              </div>

              {res?.assay_type === "synergy" && res.matrix_cells && res.doses_a && res.doses_b ? (
                <div className="overflow-x-auto border border-slate-800 rounded-lg">
                  <table className="w-full text-center border-collapse text-[11px] tabular-nums">
                    <thead>
                      <tr className="bg-slate-900 text-slate-300 border-b border-slate-800">
                        <th className="px-2 py-2 border-r border-slate-800 text-[10px] text-slate-400 whitespace-nowrap">
                          {synDrugA} \ {synDrugB} ({synUnitB})
                        </th>
                        {res.doses_b.map((db, j) => (
                          <th key={j} className="px-2 py-2 font-mono text-[10.5px] border-r border-slate-800 last:border-r-0">
                            {db}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {res.doses_a.map((da, i) => (
                        <tr key={i} className="border-b border-slate-800 last:border-b-0">
                          <th className="bg-slate-900 px-2 py-2 font-mono text-[10.5px] text-slate-300 border-r border-slate-800 whitespace-nowrap">
                            {da} {synUnitA}
                          </th>
                          {res.doses_b!.map((_db, j) => {
                            const cell = res.matrix_cells!.find((c) => c.row === i && c.col === j);
                            if (!cell) return <td key={j} />;
                            const val = cell[synView];
                            const cls = synergyCellColor(val, cell.is_monotherapy, synView, synGoal);
                            return (
                              <td
                                key={j}
                                title={`Obs ${cell.obs_pct}% | Bliss exp ${cell.bliss_expected}% (Δ ${cell.bliss_excess >= 0 ? "+" : ""}${cell.bliss_excess}%) | HSA ${cell.hsa_excess >= 0 ? "+" : ""}${cell.hsa_excess}% | Loewe ${cell.loewe_excess >= 0 ? "+" : ""}${cell.loewe_excess}%`}
                                className={`px-2 py-2.5 border border-slate-950/60 ${cls}`}
                              >
                                <div className="font-mono text-[12px]">
                                  {synView === "obs_pct"
                                    ? `${val.toFixed(0)}%`
                                    : cell.is_monotherapy
                                    ? `${cell.obs_pct.toFixed(0)}%`
                                    : `${val >= 0 ? "+" : ""}${val.toFixed(1)}`}
                                </div>
                                {!cell.is_monotherapy && synView !== "obs_pct" && (
                                  <div className="text-[9px] opacity-75 font-mono">
                                    obs {cell.obs_pct.toFixed(0)}%
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-[220px] flex items-center justify-center border border-slate-800 rounded-lg text-slate-500">
                  Click a preset or Analyze to compute Bliss / HSA / Loewe synergy matrix.
                </div>
              )}
            </div>
          </div>
        )}

        {err && <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200">{err}</div>}
        {savedMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 flex items-center gap-1.5">
            <Check className="w-4 h-4 shrink-0" /> {savedMsg}
          </div>
        )}
      </div>

      {res && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${VERDICT_STYLE[res.verdict] || VERDICT_STYLE.caution}`}>
              {res.decision_badge}
            </span>
            <div className="flex flex-wrap gap-2 text-[11px]">
              {Object.entries(res.metrics)
                .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
                .slice(0, 6)
                .map(([k, v]) => (
                  <span key={k} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300 font-mono">
                    {k}: <strong className="text-white">{String(v)}</strong>
                  </span>
                ))}
            </div>
          </div>
          <div className={`grid grid-cols-1 ${audience === "dual" ? "md:grid-cols-2" : ""} gap-3 text-xs`}>
            {audience !== "chemist" && (
              <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-slate-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 mb-1">In Plain English</div>
                {res.plain_summary}
              </div>
            )}
            {audience !== "plain" && (
              <div className="p-3 rounded-lg bg-cyan-500/5 border border-cyan-500/20 text-slate-200 font-mono text-[11px]">
                <div className="text-[10px] font-sans font-bold uppercase tracking-wider text-cyan-300 mb-1">Chemist Detail</div>
                {res.chemist_detail}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
