import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FlaskConical,
  HelpCircle,
  Microscope,
  Play,
  Shield,
  ShieldAlert,
  Sparkles,
  Sprout,
  Wind,
  Wrench,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import { SubTabBar } from "../../../../core/components/AlphaTabs";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { WorkbenchDecisionStrip } from "../../components/WorkbenchDecisionStrip";
import { useElapsedSeconds } from "../../useElapsedSeconds";
import { CropSelectivitySubPanel } from "./CropSelectivitySubPanel";
import { ProHerbicideMaskSubPanel } from "./ProHerbicideMaskSubPanel";
import type {
  PlantTranslationBenchmarkItem,
  PlantTranslationDiagnoseResponse,
  PlantTranslationGapResponse,
} from "../../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  onChangeActive: (smiles: string, name: string) => void;
  onOpenInLeadLab?: (
    smiles: string,
    name: string,
    objective?: string,
    sourceLabel?: string
  ) => void;
  onOpenProfiler?: (smiles: string, name: string) => void;
}

type AudienceMode = "dual" | "plain" | "chemist";

const CASE_STUDIES: {
  label: string;
  tag: string;
  smiles: string;
  name: string;
  ic50Nm: number;
  compartment: string;
  tissue: string;
  kmRatio: number;
}[] = [
  {
    label: "2,4-D Ethyl Ester (Pro-Herbicide)",
    tag: "Trojan Horse",
    smiles: "CCOC(=O)COc1ccc(Cl)cc1Cl",
    name: "2,4-D Ethyl Ester",
    ic50Nm: 15,
    compartment: "cytosol",
    tissue: "meristem_systemic",
    kmRatio: 3,
  },
  {
    label: "Mesotrione (Translates Cleanly)",
    tag: "Pass",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    name: "Mesotrione",
    ic50Nm: 8,
    compartment: "chloroplast_stroma",
    tissue: "meristem_systemic",
    kmRatio: 5,
  },
  {
    label: "Basic Amine (Vacuole Trap)",
    tag: "Base Sink",
    smiles: "CN(C)CCOc1ccc(-c2nc3ccccc3[nH]2)cc1",
    name: "Basic Amine Target Analog",
    ic50Nm: 8,
    compartment: "chloroplast_stroma",
    tissue: "meristem_systemic",
    kmRatio: 5,
  },
  {
    label: "High-LogP (Wax Lock-Up)",
    tag: "Wax Trap",
    smiles: "CCCCCCCCOc1ccc(Oc2ccc(C(F)(F)F)cc2Cl)cc1",
    name: "High-LogP Wax-Locked Inhibitor",
    ic50Nm: 5,
    compartment: "chloroplast_stroma",
    tissue: "meristem_systemic",
    kmRatio: 5,
  },
  {
    label: "GST/UGT-Labile Phenol (Fast Detox)",
    tag: "NTSR Risk",
    smiles: "Oc1ccc(Cl)c(NC(=O)CCl)c1",
    name: "GST/UGT-Labile Chloro-Phenol",
    ic50Nm: 12,
    compartment: "chloroplast_stroma",
    tissue: "meristem_systemic",
    kmRatio: 5,
  },
];

const STATUS_COLORS: Record<string, string> = {
  pass: "#10b981",
  caution: "#f59e0b",
  bottleneck: "#f43f5e",
};

const BARRIER_BADGE: Record<string, string> = {
  pass: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  caution: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  bottleneck: "bg-rose-500/15 border-rose-500/40 text-rose-200",
};

function benchmarksToCsv(items: PlantTranslationBenchmarkItem[]): string {
  return [
    "Name,SMILES,Enzyme_pIC50,Plant_pED50",
    ...items.map((x) => `${x.name.replace(/,/g, " ")},${x.smiles},${x.enzyme_pic50},${x.plant_ped50}`),
  ].join("\n");
}

function parseGapCsv(raw: string): { name: string; smiles: string; enzyme_pic50: number; plant_ped50: number }[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const out: { name: string; smiles: string; enzyme_pic50: number; plant_ped50: number }[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (i === 0 && /smiles/i.test(line) && /pic50/i.test(line)) continue;
    const parts = line.includes("\t") ? line.split("\t") : line.split(",");
    if (parts.length < 4) continue;
    const name = parts[0].trim();
    const smiles = parts[1].trim();
    const enz = Number(parts[2].trim());
    const plant = Number(parts[3].trim());
    if (!smiles || !Number.isFinite(enz) || !Number.isFinite(plant)) continue;
    out.push({ name: name || `Compound ${out.length + 1}`, smiles, enzyme_pic50: enz, plant_ped50: plant });
  }
  return out;
}

export const PlantTranslationPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  onChangeActive,
  onOpenInLeadLab,
  onOpenProfiler,
}) => {
  const [subMode, setSubMode] = useState<"single" | "selectivity" | "promask" | "series">("single");
  const [audience, setAudience] = useState<AudienceMode>("dual");

  // Single-molecule state
  const [smiles, setSmiles] = useState(activeSmiles);
  const [name, setName] = useState(activeName);
  const [enzymeIc50Nm, setEnzymeIc50Nm] = useState(15);
  const [targetCompartment, setTargetCompartment] = useState("chloroplast_stroma");
  const [targetTissue, setTargetTissue] = useState("meristem_systemic");
  const [kmRatio, setKmRatio] = useState(5);
  const [appMode, setAppMode] = useState("foliar_spray");
  const [sprayRate, setSprayRate] = useState(100);
  const [adjuvant, setAdjuvant] = useState("none");
  const [rainHr, setRainHr] = useState("");

  const [diag, setDiag] = useState<PlantTranslationDiagnoseResponse | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagErr, setDiagErr] = useState<string | null>(null);
  const diagSeqRef = useRef(0);
  const diagElapsed = useElapsedSeconds(diagLoading);

  // Series Gap Analyzer state
  const [seriesCsv, setSeriesCsv] = useState("");
  const [benchmarks, setBenchmarks] = useState<PlantTranslationBenchmarkItem[]>([]);
  const [gapRes, setGapRes] = useState<PlantTranslationGapResponse | null>(null);
  const [gapLoading, setGapLoading] = useState(false);
  const [gapErr, setGapErr] = useState<string | null>(null);
  const gapElapsed = useElapsedSeconds(gapLoading);

  useEffect(() => {
    setSmiles(activeSmiles);
    setName(activeName);
  }, [activeSmiles, activeName]);

  const runDiagnose = useCallback(
    async (overrides?: {
      smiles?: string;
      name?: string;
      enzyme_ic50_nm?: number;
      target_compartment?: string;
      target_tissue?: string;
      substrate_km_ratio?: number;
    }) => {
      const targetSmi = (overrides?.smiles ?? smiles).trim();
      const targetName = (overrides?.name ?? name).trim() || "Candidate";
      if (!targetSmi) return;
      const seq = ++diagSeqRef.current;
      setDiagLoading(true);
      setDiagErr(null);
      try {
        const res = await mollabApi.diagnosePlantTranslation({
          smiles: targetSmi,
          name: targetName,
          enzyme_ic50_nm: overrides?.enzyme_ic50_nm ?? enzymeIc50Nm,
          target_compartment: overrides?.target_compartment ?? targetCompartment,
          target_tissue: overrides?.target_tissue ?? targetTissue,
          substrate_km_ratio: overrides?.substrate_km_ratio ?? kmRatio,
          application_mode: appMode,
          spray_rate_g_ha: sprayRate,
          adjuvant,
          rain_event_hr: rainHr.trim() ? Number(rainHr) : null,
          include_pro_ester_comparison: true,
        });
        if (seq === diagSeqRef.current) {
          setDiag(res);
        }
      } catch (e) {
        if (seq === diagSeqRef.current) {
          setDiagErr(e instanceof Error ? e.message : "Translation diagnosis failed");
        }
      } finally {
        if (seq === diagSeqRef.current) {
          setDiagLoading(false);
        }
      }
    },
    [smiles, name, enzymeIc50Nm, targetCompartment, targetTissue, kmRatio, appMode, sprayRate, adjuvant, rainHr]
  );

  // Auto-run once on initial mount for the active compound
  useEffect(() => {
    if (activeSmiles.trim() && !diag && !diagLoading) {
      void runDiagnose({ smiles: activeSmiles, name: activeName });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadCuratedBenchmarks = useCallback(
    async (autoAnalyze = true) => {
      setGapErr(null);
      try {
        const list =
          benchmarks.length > 0
            ? benchmarks
            : await mollabApi.getPlantTranslationBenchmarks();
        setBenchmarks(list);
        const csv = benchmarksToCsv(list);
        setSeriesCsv(csv);
        if (autoAnalyze && list.length >= 3) {
          setGapLoading(true);
          const analyzed = await mollabApi.analyzePlantTranslationGap({
            rows: list.map((b) => ({
              name: b.name,
              smiles: b.smiles,
              enzyme_pic50: b.enzyme_pic50,
              plant_ped50: b.plant_ped50,
            })),
            target_compartment: targetCompartment,
            target_tissue: targetTissue,
            application_mode: appMode,
          });
          setGapRes(analyzed);
        }
      } catch (e) {
        setGapErr(e instanceof Error ? e.message : "Failed to load benchmark series");
      } finally {
        setGapLoading(false);
      }
    },
    [benchmarks, targetCompartment, targetTissue, appMode]
  );

  const runSeriesGapAnalysis = useCallback(async () => {
    const parsed = parseGapCsv(seriesCsv);
    if (parsed.length < 3) {
      setGapErr("Supply at least 3 CSV rows (Name, SMILES, Enzyme_pIC50, Plant_pED50).");
      return;
    }
    setGapLoading(true);
    setGapErr(null);
    try {
      const res = await mollabApi.analyzePlantTranslationGap({
        rows: parsed,
        target_compartment: targetCompartment,
        target_tissue: targetTissue,
        application_mode: appMode,
      });
      setGapRes(res);
    } catch (e) {
      setGapErr(e instanceof Error ? e.message : "Gap analysis failed");
    } finally {
      setGapLoading(false);
    }
  }, [seriesCsv, targetCompartment, targetTissue, appMode]);

  const handleLoadCaseStudy = (cs: (typeof CASE_STUDIES)[number]) => {
    setSubMode("single");
    setSmiles(cs.smiles);
    setName(cs.name);
    setEnzymeIc50Nm(cs.ic50Nm);
    setTargetCompartment(cs.compartment);
    setTargetTissue(cs.tissue);
    setKmRatio(cs.kmRatio);
    onChangeActive(cs.smiles, cs.name);
    void runDiagnose({
      smiles: cs.smiles,
      name: cs.name,
      enzyme_ic50_nm: cs.ic50Nm,
      target_compartment: cs.compartment,
      target_tissue: cs.tissue,
      substrate_km_ratio: cs.kmRatio,
    });
  };

  const verdictTone: "go" | "caution" | "stop" = useMemo(() => {
    if (!diag) return "caution";
    if (diag.verdict === "likely_translates") return "go";
    if (diag.verdict === "borderline") return "caution";
    return "stop";
  }, [diag]);

  const scatterData = useMemo(() => {
    if (!gapRes) return [];
    return gapRes.rows.map((r) => ({
      ...r,
      x: r.enzyme_pic50,
      y: r.plant_ped50,
    }));
  }, [gapRes]);

  const showPlain = audience === "dual" || audience === "plain";
  const showChemist = audience === "dual" || audience === "chemist";

  return (
    <div className="space-y-4 text-xs">
      {/* Sleek Level-2 Translation Sub-Tabs + Audience Switcher */}
      <SubTabBar
        ariaLabel="In vitro to in planta translation workflows"
        activeId={subMode}
        onChange={(next) => {
          setSubMode(next);
          if (next === "series" && !gapRes && !seriesCsv.trim()) {
            void loadCuratedBenchmarks(true);
          }
        }}
        tabs={[
          { id: "single", label: "1. 6-Barrier Diagnosis", icon: <Microscope className="w-3.5 h-3.5" /> },
          { id: "selectivity", label: "2. Crop vs. Weed", icon: <Shield className="w-3.5 h-3.5" /> },
          { id: "promask", label: "3. Pro-Mask & Drift", icon: <Wind className="w-3.5 h-3.5" /> },
          {
            id: "series",
            label: "4. Series Drop-Off",
            icon: <BarChart3 className="w-3.5 h-3.5" />,
            badge: gapRes ? gapRes.n_compounds : null,
          },
        ]}
        rightSlot={
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
            {(
              [
                { id: "dual", label: "Dual View" },
                { id: "plain", label: "Plain English" },
                { id: "chemist", label: "Chemist Detail" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAudience(opt.id)}
                className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition ${
                  audience === opt.id
                    ? "bg-cyan-500/20 text-cyan-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Quick 1-Click Case Studies (visible on Single Diagnosis view) */}
      {subMode === "single" && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
            1-Click Case Studies:
          </span>
          {CASE_STUDIES.map((cs) => (
            <button
              key={cs.label}
              type="button"
              onClick={() => handleLoadCaseStudy(cs)}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition ${
                smiles === cs.smiles && subMode === "single"
                  ? "bg-cyan-500/15 border-cyan-500/45 text-cyan-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
              }`}
            >
              {cs.label}
            </button>
          ))}
        </div>
      )}

      {/* ================================================================== */}
      {/* SINGLE MOLECULE 6-BARRIER DIAGNOSTIC                               */}
      {/* ================================================================== */}
      {subMode === "single" && (
        <div className="space-y-4">
          {/* Linear Parameter Bar */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <div className="md:col-span-3">
                <label className="block text-[10.5px] text-slate-400 mb-1">Molecule Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
              <div className="md:col-span-5">
                <label className="block text-[10.5px] text-slate-400 mb-1">SMILES</label>
                <input
                  type="text"
                  value={smiles}
                  onChange={(e) => setSmiles(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[11px]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[10.5px] text-slate-400 mb-1">
                  In Vitro Enzyme IC50 (nM)
                </label>
                <input
                  type="number"
                  min={0.05}
                  step={1}
                  value={enzymeIc50Nm}
                  onChange={(e) => setEnzymeIc50Nm(Math.max(0.05, Number(e.target.value) || 1))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={diagLoading}
                  onClick={() => void runDiagnose()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold transition disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {diagLoading ? `Analyzing (${diagElapsed}s)` : "Diagnose Translation"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-1">
              <div className="lg:col-span-2">
                <label className="block text-[10.5px] text-slate-400 mb-1">
                  Where Inside the Cell Does the Target Enzyme Live?
                </label>
                <select
                  value={targetCompartment}
                  onChange={(e) => setTargetCompartment(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                >
                  <option value="chloroplast_stroma">Chloroplast Stroma (pH 8.0 · HPPD / ALS / ACCase / EPSPS)</option>
                  <option value="cytosol">Cytosol / Main Cell Fluid (pH 7.2 · Auxin / Cytosolic)</option>
                  <option value="mitochondrial_matrix">Mitochondrial Matrix (pH 7.8 · Complex III / Respiration)</option>
                  <option value="apoplast">Apoplast / Cell Wall Space (pH 5.5 · Extracellular)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">Target Plant Tissue</label>
                <select
                  value={targetTissue}
                  onChange={(e) => setTargetTissue(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                >
                  <option value="meristem_systemic">Growing Tips &amp; Roots (Phloem)</option>
                  <option value="mature_foliage_contact">Sprayed Leaves Only (Contact)</option>
                  <option value="root_xylem">Roots → Upper Leaves (Xylem)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">
                  Cell Competition ([S] / Km)
                </label>
                <select
                  value={kmRatio}
                  onChange={(e) => setKmRatio(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                >
                  <option value={0}>0x (Non-competitive)</option>
                  <option value={5}>5x (Moderate natural substrate)</option>
                  <option value={25}>25x (High millimolar substrate)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">Spray Mode &amp; Adjuvant</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={appMode}
                    onChange={(e) => setAppMode(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                  >
                    <option value="foliar_spray">Foliar</option>
                    <option value="soil_drench">Soil</option>
                    <option value="seed_coating">Seed</option>
                  </select>
                  <select
                    value={adjuvant}
                    onChange={(e) => setAdjuvant(e.target.value)}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                  >
                    <option value="none">No Adj.</option>
                    <option value="nonionic_surfactant">NIS</option>
                    <option value="crop_oil">MSO Oil</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] text-slate-400 mb-1">
                  Rate (g/ha) &amp; Rain (h)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={sprayRate}
                    onChange={(e) => setSprayRate(Math.max(1, Number(e.target.value) || 100))}
                    title="Spray rate in g a.i./ha"
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                  />
                  <input
                    type="text"
                    value={rainHr}
                    onChange={(e) => setRainHr(e.target.value)}
                    placeholder="Rain h"
                    title="Optional rainfall hours after spray (e.g. 4)"
                    className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                  />
                </div>
              </div>
            </div>

            {diagErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {diagErr}
              </div>
            )}
          </div>

          {diag && (
            <>
              {/* Decision Strip with 1-Click Lead Lab Handoff & Notebook Capture */}
              <div className="flex flex-col xl:flex-row xl:items-center gap-2">
                <div className="flex-1 min-w-0">
                  <WorkbenchDecisionStrip
                    verdict={verdictTone}
                    verdictLabel={diag.verdict_label}
                    summary={diag.layperson_story.headline}
                    metrics={[
                      {
                        label: "Score",
                        value: `${diag.overall_translation_score}/100`,
                        tone: diag.overall_translation_score >= 66 ? "emerald" : diag.overall_translation_score >= 46 ? "amber" : "rose",
                      },
                      {
                        label: "Margin (Cfree/IC50)",
                        value: `${diag.occupancy_metrics.occupancy_margin}x`,
                        tone: diag.occupancy_metrics.occupancy_margin >= 2 ? "emerald" : diag.occupancy_metrics.occupancy_margin >= 0.7 ? "amber" : "rose",
                      },
                      {
                        label: "Plant t1/2",
                        value: `${diag.plant_metabolism.plant_half_life_hr}h`,
                        tone: diag.plant_metabolism.plant_half_life_hr >= 14 ? "emerald" : diag.plant_metabolism.plant_half_life_hr >= 4.5 ? "amber" : "rose",
                      },
                      {
                        label: "Vacuole Sink",
                        value: `${diag.subcellular.vacuole_sink_pct}%`,
                        tone: diag.subcellular.vacuolar_trapping_alert ? "rose" : "slate",
                      },
                    ]}
                    provenance={{
                      kind: "insilico",
                      label: diag.pro_herbicide_spray.detected ? "Pro-Ester Cleaved Model" : "Mechanistic Biophysics",
                      detail: `Primary bottleneck: ${diag.primary_bottleneck_label}`,
                    }}
                    action={
                      onOpenInLeadLab
                        ? {
                            label: "Fix Bottleneck in Lead Lab →",
                            onClick: () =>
                              onOpenInLeadLab(
                                diag.canonical_smiles,
                                diag.name,
                                diag.lead_lab_objective,
                                `Translation Diagnosis (${diag.primary_bottleneck_plain})`
                              ),
                            tone: verdictTone === "go" ? "cyan" : "amber",
                          }
                        : undefined
                    }
                  />
                </div>
                <SaveToNotebookButton
                  entryKey={`translation:${diag.canonical_smiles}:${diag.overall_translation_score}:${diag.primary_bottleneck_label}`}
                  className="shrink-0 py-2 rounded-xl"
                  buildPayload={() => ({
                    title: `${diag.name} — In Vitro → Planta Diagnosis (${diag.overall_translation_score}/100)`,
                    category: "hypothesis",
                    status: diag.overall_translation_score >= 66 ? "validated" : "active_hypothesis",
                    active_smiles: diag.canonical_smiles,
                    active_name: diag.name,
                    tags: ["translation", "in-planta", diag.primary_bottleneck_label.toLowerCase().replace(/\s+/g, "-")],
                    molecules: [
                      {
                        smiles: diag.canonical_smiles,
                        name: diag.name,
                        role: "Lead",
                      },
                    ],
                    metrics: [
                      { label: "Translation Score", value: `${diag.overall_translation_score}/100`, tone: diag.overall_translation_score >= 66 ? "emerald" : "amber" },
                      { label: "Margin", value: `${diag.occupancy_metrics.occupancy_margin}x`, tone: "cyan" },
                      { label: "Plant t1/2", value: `${diag.plant_metabolism.plant_half_life_hr}h`, tone: "slate" },
                      { label: "Bottleneck", value: diag.primary_bottleneck_label, tone: "rose" },
                    ],
                    content: `## In Vitro → In Planta 6-Barrier Diagnosis — ${diag.name}\n\n- **Headline:** ${diag.layperson_story.headline}\n- **Primary Bottleneck:** ${diag.primary_bottleneck_label} — ${diag.primary_bottleneck_plain}\n- **Plant Metabolic Half-Life:** ${diag.plant_metabolism.plant_half_life_hr}h · **Vacuole Sink:** ${diag.subcellular.vacuole_sink_pct}%\n- **Recommended Remediation Objective:** ${diag.lead_lab_objective}`,
                  })}
                />
              </div>

              {/* Layperson Plain-English Story Card */}
              {showPlain && (
                <div
                  className={`rounded-xl border p-4 space-y-2 ${
                    verdictTone === "go"
                      ? "bg-emerald-500/8 border-emerald-500/35"
                      : verdictTone === "caution"
                      ? "bg-amber-500/8 border-amber-500/35"
                      : "bg-rose-500/8 border-rose-500/35"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-[13px] text-slate-100">
                      <HelpCircle className="w-4 h-4 text-amber-300" />
                      <span>In Plain English &mdash; What Happens From Spray to Plant Target</span>
                    </div>
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-slate-900/80 border border-slate-700 text-slate-300">
                      Primary Focus: {diag.primary_bottleneck_plain}
                    </span>
                  </div>
                  <p className="text-[12.5px] text-slate-100 font-medium leading-relaxed">
                    {diag.layperson_story.what_happens_summary}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                    <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                      <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mb-0.5">
                        Why It Works / Fails Here
                      </div>
                      <p className="text-[11.5px] text-slate-200 leading-relaxed">
                        {diag.layperson_story.biggest_blocker_analogy}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                      <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-300 mb-0.5">
                        How To Fix It
                      </div>
                      <p className="text-[11.5px] text-slate-200 leading-relaxed">
                        {diag.layperson_story.next_step_plain}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Chemist Summary Banner (when in Chemist or Dual mode) */}
              {showChemist && (
                <div className="bg-[#0d1424] border border-cyan-500/30 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex items-center gap-2 text-cyan-100">
                    <FlaskConical className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>
                      <strong className="text-cyan-300">Chemist Biophysical Readout:</strong>{" "}
                      {diag.chemist_summary}
                    </span>
                  </div>
                  {onOpenProfiler && (
                    <button
                      type="button"
                      onClick={() => onOpenProfiler(diag.canonical_smiles, diag.name)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 text-[11px] font-semibold"
                    >
                      Open 2D Profiler <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {/* Pro-Herbicide Ester Cleavage Spotlight Card */}
              {diag.pro_herbicide_spray.detected && diag.pro_ester_comparison && (
                <div className="bg-gradient-to-r from-emerald-500/10 via-cyan-500/10 to-slate-900 border border-emerald-500/40 rounded-xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-[13px] text-emerald-200">
                      <Sparkles className="w-4 h-4 text-emerald-300" />
                      <span>Pro-Herbicide Bioactivation Detected ({diag.pro_herbicide_spray.ester_type})</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 font-bold text-[11px]">
                      {diag.pro_ester_comparison.delivery_gain_fold}x Internal Delivery Gain vs. Unmasked Acid
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-200 leading-relaxed">
                    {showPlain
                      ? diag.pro_ester_comparison.plain_english
                      : diag.pro_herbicide_spray.chemist_note}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
                      <div className="text-slate-400 text-[10px] uppercase font-semibold">1. Sprayed Form (Cuticle Entry)</div>
                      <div className="font-mono text-emerald-300 truncate mt-0.5">{diag.pro_ester_comparison.ester_smiles}</div>
                      <div className="text-slate-300 mt-1">Cuticle Score: <strong>{diag.pro_ester_comparison.ester_cuticle_score}/100</strong></div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex flex-col justify-center">
                      <div className="text-slate-400 text-[10px] uppercase font-semibold">2. Plant Esterase Hydrolysis</div>
                      <div className="text-cyan-200 font-semibold mt-0.5">Carboxylesterase (AtCXE) Cleaves Ester</div>
                      <div className="text-slate-400 mt-0.5">Unlocks anionic acid inside leaf cells</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex flex-col justify-between">
                      <div>
                        <div className="text-slate-400 text-[10px] uppercase font-semibold">3. Active Acid at Target</div>
                        <div className="font-mono text-amber-200 truncate mt-0.5">{diag.pro_ester_comparison.active_acid_smiles}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const acidSmi = diag.pro_ester_comparison!.active_acid_smiles;
                          const acidName = `${diag.name} (Cleaved Free Acid)`;
                          setSmiles(acidSmi);
                          setName(acidName);
                          void runDiagnose({ smiles: acidSmi, name: acidName });
                        }}
                        className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-cyan-300 hover:text-cyan-200"
                      >
                        Compare Unmasked Free Acid Directly <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Visual Row: 6-Barrier Waterfall + Subcellular Organelle Partitioning */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Waterfall Chart */}
                <div className="lg:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-100 text-[12.5px]">
                        Dose Attrition Waterfall (% Spray Remaining Active)
                      </h3>
                      <p className="text-[10.5px] text-slate-400">
                        Tracks how 100% applied spray drops across each physical &amp; biological barrier
                      </p>
                    </div>
                  </div>
                  <div className="h-[250px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={diag.waterfall_steps}
                        margin={{ top: 10, right: 12, left: 0, bottom: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          dataKey="short_label"
                          stroke="#94a3b8"
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                        />
                        <YAxis
                          domain={[0, 100]}
                          stroke="#94a3b8"
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                          unit="%"
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#0f172a",
                            borderColor: "#334155",
                            borderRadius: 8,
                            fontSize: 11,
                          }}
                          formatter={(val: number) => [`${val}% remaining`, "Effective Dose"]}
                        />
                        <Bar dataKey="remaining_pct" radius={[6, 6, 0, 0]}>
                          {diag.waterfall_steps.map((entry) => (
                            <Cell
                              key={entry.short_label}
                              fill={STATUS_COLORS[entry.status] || "#38bdf8"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Subcellular Organelle Distribution */}
                <div className="lg:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-100 text-[12.5px]">
                        Inside the Cell: Where Does the Compound Actually Go?
                      </h3>
                      <p className="text-[10.5px] text-slate-400">
                        Multi-compartment pH ion-trapping across Vacuole (pH 5.2) vs. Organelles (pH 7.2–8.0)
                      </p>
                    </div>
                    {diag.subcellular.vacuolar_trapping_alert ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/45 text-rose-200 text-[10px] font-bold">
                        Vacuole Trap Alert
                      </span>
                    ) : diag.subcellular.chloroplast_accumulation_bonus ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 text-[10px] font-bold">
                        Chloroplast Ion-Trap Bonus
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-2 pt-1">
                    {diag.subcellular.compartments.map((c) => {
                      const barColor = c.is_trap_sink
                        ? "bg-rose-500"
                        : c.is_target
                        ? "bg-emerald-400"
                        : "bg-cyan-500/70";
                      return (
                        <div key={c.id} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-slate-200 truncate">
                                {showPlain && audience === "plain" ? c.plain_label : c.label}
                              </span>
                              <span className="text-[10px] text-slate-500 shrink-0">pH {c.ph}</span>
                              {c.is_target && (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[9.5px] font-bold">
                                  TARGET
                                </span>
                              )}
                              {c.is_trap_sink && (
                                <span className="px-1.5 py-0.2 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 text-[9.5px] font-bold">
                                  TRAP SINK
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-slate-300 shrink-0">
                              {c.cell_mass_pct}% mass &middot; {c.enrichment_vs_apoplast}x
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${Math.min(100, Math.max(3, c.cell_mass_pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-[11px] text-slate-300 pt-1 leading-relaxed">
                    {showPlain ? diag.subcellular.plain_english : diag.subcellular.chemist_note}
                  </p>
                </div>
              </div>

              {/* 6-Barrier Detailed Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {diag.barriers.map((b) => {
                  const isPrimary = b.id === diag.primary_bottleneck_id;
                  return (
                    <div
                      key={b.id}
                      className={`bg-[#0d1424] border rounded-xl p-3.5 space-y-2 ${
                        isPrimary
                          ? "border-amber-500/60 ring-1 ring-amber-500/30"
                          : "border-slate-800"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-100 text-[12px]">
                            {showPlain ? b.plain_title : b.chemist_title}
                          </div>
                          {audience === "dual" && (
                            <div className="text-[10px] text-slate-400">{b.chemist_title}</div>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10.5px] font-bold tabular-nums shrink-0 ${
                            BARRIER_BADGE[b.status] || "bg-slate-800 border-slate-700 text-slate-200"
                          }`}
                        >
                          {b.score}/100
                        </span>
                      </div>

                      {showPlain && (
                        <p className="text-[11.5px] text-slate-200 leading-relaxed">{b.plain_english}</p>
                      )}
                      {showChemist && (
                        <p className="text-[10.5px] text-cyan-200/85 font-mono leading-relaxed">
                          {b.chemist_detail}
                        </p>
                      )}
                      <div className="pt-1.5 border-t border-slate-800/80 text-[10.5px] text-emerald-300 flex items-start gap-1.5">
                        <Wrench className="w-3 h-3 shrink-0 mt-0.5" />
                        <span>{b.fix_hint}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Plant Xenobiotic Detoxification (NTSR) Soft-Spots */}
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-100 text-[12.5px]">
                    <ShieldAlert className="w-4 h-4 text-amber-300" />
                    <span>
                      Plant Xenobiotic Detoxification (CYP81A / GST / UGT Soft-Spots)
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                      Est. Plant t1/2: <strong>{diag.plant_metabolism.plant_half_life_hr}h</strong>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border font-bold ${
                        diag.plant_metabolism.ntsr_risk_level === "High"
                          ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                          : diag.plant_metabolism.ntsr_risk_level === "Moderate"
                          ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                          : "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                      }`}
                    >
                      NTSR Risk: {diag.plant_metabolism.ntsr_risk_level}
                    </span>
                  </div>
                </div>

                {diag.plant_metabolism.soft_spots.length === 0 ? (
                  <div className="flex items-center gap-2 text-emerald-300 text-[11.5px]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{diag.plant_metabolism.summary_plain}</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {diag.plant_metabolism.soft_spots.map((spot) => (
                      <div
                        key={spot.id}
                        className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-100">
                            {spot.name} <span className="text-slate-400 font-normal">({spot.count}x)</span>
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[10px]">
                            {spot.enzyme_family}
                          </span>
                        </div>
                        {showPlain && (
                          <p className="text-[11px] text-slate-300">{spot.plain_english}</p>
                        )}
                        {showChemist && (
                          <p className="text-[10.5px] text-cyan-200/80">{spot.chemist_note}</p>
                        )}
                        <p className="text-[10.5px] text-emerald-300">Fix: {spot.fix_hint}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* PAIRED SERIES DROP-OFF ANALYZER                                    */}
      {/* ================================================================== */}
      {subMode === "series" && (
        <div className="space-y-4">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-100 text-[13px]">
                  Paired Assay Series Analyzer (Enzyme pIC50 vs. Greenhouse Plant pED50)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Paste your SAR table (or load the curated 8-compound agro translation benchmark) to compute potency drop-off (&Delta;p = pIC50 &minus; pED50) and correlate which barrier actually drives loss in whole plants.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadCuratedBenchmarks(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Load Curated 8-Pair Benchmark
                </button>
                <button
                  type="button"
                  disabled={gapLoading}
                  onClick={() => void runSeriesGapAnalysis()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {gapLoading ? `Correlating (${gapElapsed}s)` : "Analyze Translation Drop-Off"}
                </button>
              </div>
            </div>

            <textarea
              rows={5}
              value={seriesCsv}
              onChange={(e) => setSeriesCsv(e.target.value)}
              placeholder={"Name,SMILES,Enzyme_pIC50,Plant_pED50\nMesotrione,CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1,8.2,7.7"}
              className="w-full p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[11px]"
            />

            {gapErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {gapErr}
              </div>
            )}
          </div>

          {gapRes && (
            <>
              <div className="bg-gradient-to-r from-amber-500/10 via-[#0d1424] to-cyan-500/10 border border-amber-500/35 rounded-xl p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-slate-100 text-[13px]">
                    <AlertTriangle className="w-4 h-4 text-amber-300" />
                    <span>#1 Series Translation Driver: {gapRes.top_driver_label}</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-amber-200 font-bold text-[11px]">
                    Mean Drop-Off: {gapRes.mean_dropoff_delta >= 0 ? `+${gapRes.mean_dropoff_delta}` : gapRes.mean_dropoff_delta} log units (n={gapRes.n_compounds})
                  </span>
                </div>
                {showPlain && (
                  <p className="text-[12px] text-slate-200 leading-relaxed">{gapRes.plain_english_finding}</p>
                )}
                {showChemist && (
                  <p className="text-[11px] text-cyan-200/85 font-mono">{gapRes.chemist_finding}</p>
                )}
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Enzyme vs Plant Scatter */}
                <div className="lg:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
                  <div>
                    <h4 className="font-bold text-slate-100 text-[12px]">
                      Test-Tube Potency (pIC50) vs. Greenhouse Activity (pED50)
                    </h4>
                    <p className="text-[10.5px] text-slate-400">
                      Points below the dashed 1:1 diagonal lose potency in live plants; points above gain activity (pro-herbicides)
                    </p>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 10, right: 16, bottom: 16, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          type="number"
                          dataKey="x"
                          name="Enzyme pIC50"
                          domain={[4.5, 9.5]}
                          stroke="#94a3b8"
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                          label={{ value: "Enzyme pIC50", position: "insideBottom", offset: -8, fill: "#94a3b8", fontSize: 10 }}
                        />
                        <YAxis
                          type="number"
                          dataKey="y"
                          name="Plant pED50"
                          domain={[4.5, 9.5]}
                          stroke="#94a3b8"
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                          label={{ value: "Plant pED50", angle: -90, position: "insideLeft", fill: "#94a3b8", fontSize: 10 }}
                        />
                        <ReferenceLine
                          segment={[
                            { x: 4.5, y: 4.5 },
                            { x: 9.5, y: 9.5 },
                          ]}
                          stroke="#64748b"
                          strokeDasharray="4 4"
                        />
                        <Tooltip
                          cursor={{ strokeDasharray: "3 3" }}
                          contentStyle={{
                            backgroundColor: "#0f172a",
                            borderColor: "#334155",
                            borderRadius: 8,
                            fontSize: 11,
                          }}
                          formatter={(_v: number, _n: string, props: { payload?: { name?: string; enzyme_pic50?: number; plant_ped50?: number; primary_bottleneck_plain?: string } }) => {
                            const p = props.payload;
                            if (!p) return ["", ""];
                            return [
                              `Enzyme ${p.enzyme_pic50} → Plant ${p.plant_ped50} (${p.primary_bottleneck_plain})`,
                              p.name || "Compound",
                            ];
                          }}
                        />
                        <Scatter data={scatterData} fill="#38bdf8" />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Barrier Correlation Ranking */}
                <div className="lg:col-span-6 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
                  <div>
                    <h4 className="font-bold text-slate-100 text-[12px]">
                      Which Barrier Correlates With In Planta Drop-Off? (Pearson r)
                    </h4>
                    <p className="text-[10.5px] text-slate-400">
                      Higher positive correlation means failing that step directly predicts losing potency in plants
                    </p>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        layout="vertical"
                        data={gapRes.barrier_correlations}
                        margin={{ top: 8, right: 20, left: 10, bottom: 8 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis
                          type="number"
                          domain={[-1, 1]}
                          stroke="#94a3b8"
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                        />
                        <YAxis
                          type="category"
                          dataKey={audience === "plain" ? "plain_label" : "label"}
                          width={175}
                          stroke="#94a3b8"
                          tick={{ fill: "#cbd5e1", fontSize: 10 }}
                        />
                        <ReferenceLine x={0} stroke="#475569" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#0f172a",
                            borderColor: "#334155",
                            borderRadius: 8,
                            fontSize: 11,
                          }}
                          formatter={(val: number) => [`r = ${val}`, "Correlation with Drop-Off"]}
                        />
                        <Bar dataKey="pearson_r" radius={[0, 4, 4, 0]}>
                          {gapRes.barrier_correlations.map((c) => (
                            <Cell
                              key={c.barrier_id}
                              fill={c.pearson_r >= 0.45 ? "#f43f5e" : c.pearson_r >= 0.2 ? "#f59e0b" : "#38bdf8"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Per-Compound Gap Table */}
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Compound</th>
                      <th className="py-2 px-2">Enzyme pIC50</th>
                      <th className="py-2 px-2">Plant pED50</th>
                      <th className="py-2 px-2">&Delta;p Drop-Off</th>
                      <th className="py-2 px-2">cLogP</th>
                      <th className="py-2 px-2">Vacuole %</th>
                      <th className="py-2 px-2">Plant t1/2</th>
                      <th className="py-2 px-2">Main Bottleneck</th>
                      <th className="py-2 pl-2 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gapRes.rows.map((r) => (
                      <tr key={`${r.name}-${r.canonical_smiles}`} className="border-b border-slate-800/60 hover:bg-slate-900/50">
                        <td className="py-2 pr-3 font-semibold text-slate-100">
                          {r.name}
                          {r.pro_herbicide_detected && (
                            <span className="ml-1.5 px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[9.5px]">
                              Pro-Ester
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-300">{r.enzyme_pic50}</td>
                        <td className="py-2 px-2 font-mono text-slate-300">{r.plant_ped50}</td>
                        <td
                          className={`py-2 px-2 font-mono font-bold ${
                            r.dropoff_delta <= 0
                              ? "text-emerald-300"
                              : r.dropoff_delta >= 2.0
                              ? "text-rose-300"
                              : "text-amber-200"
                          }`}
                        >
                          {r.dropoff_delta > 0 ? `+${r.dropoff_delta}` : r.dropoff_delta}
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-300">{r.clogp}</td>
                        <td className="py-2 px-2 font-mono text-slate-300">{r.vacuole_sink_pct}%</td>
                        <td className="py-2 px-2 font-mono text-slate-300">{r.plant_half_life_hr}h</td>
                        <td className="py-2 px-2 text-slate-200">
                          {audience === "chemist" ? r.primary_bottleneck_label : r.primary_bottleneck_plain}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const ic50 = Number((10 ** (9 - r.enzyme_pic50)).toFixed(1));
                              setSubMode("single");
                              setSmiles(r.canonical_smiles);
                              setName(r.name);
                              setEnzymeIc50Nm(ic50);
                              onChangeActive(r.canonical_smiles, r.name);
                              void runDiagnose({
                                smiles: r.canonical_smiles,
                                name: r.name,
                                enzyme_ic50_nm: ic50,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
                          >
                            Diagnose <ArrowRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* CROP VS WEED SELECTIVITY & SAFENER SIMULATOR                       */}
      {/* ================================================================== */}
      {subMode === "selectivity" && (
        <CropSelectivitySubPanel
          smiles={smiles}
          name={name}
          enzymeIc50Nm={enzymeIc50Nm}
          targetCompartment={targetCompartment}
          targetTissue={targetTissue}
          kmRatio={kmRatio}
          audience={audience}
          onChangeSmilesName={(s, n) => {
            setSmiles(s);
            setName(n);
          }}
          onChangeActive={onChangeActive}
        />
      )}

      {/* ================================================================== */}
      {/* PRO-HERBICIDE MASKING & VAPOR DRIFT GUARD                          */}
      {/* ================================================================== */}
      {subMode === "promask" && (
        <ProHerbicideMaskSubPanel
          smiles={smiles}
          name={name}
          enzymeIc50Nm={enzymeIc50Nm}
          targetCompartment={targetCompartment}
          targetTissue={targetTissue}
          kmRatio={kmRatio}
          audience={audience}
          onChangeSmilesName={(s, n) => {
            setSmiles(s);
            setName(n);
          }}
          onChangeActive={onChangeActive}
          onDiagnoseCandidate={(s, n) => {
            setSubMode("single");
            setSmiles(s);
            setName(n);
            onChangeActive(s, n);
            void runDiagnose({ smiles: s, name: n });
          }}
          onOpenInLeadLab={onOpenInLeadLab}
        />
      )}
    </div>
  );
};
