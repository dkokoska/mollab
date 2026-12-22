import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, Layers, Lightbulb, Play, SlidersHorizontal, Sprout, Stethoscope, Tractor, Users } from "lucide-react";
import { PageTabBar, SubTabBar } from "../../../core/components/AlphaTabs";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EXAMPLE_AGRO_ACTIVES, EXAMPLE_DRUGS, mollabApi } from "../api";
import { AudienceModeToggle } from "../useAudienceMode";
import { InfoTooltip } from "../components/InfoTooltip";
import { WorkbenchDecisionStrip } from "../components/WorkbenchDecisionStrip";
import { FieldLabPanel } from "./pbpk/FieldLabPanel";
import { PharmaPopulationsPanel } from "./pbpk/PharmaPopulationsPanel";
import { PharmaTranslationPanel } from "./pbpk/PharmaTranslationPanel";
import { PlantBiokineticsPanel } from "./pbpk/PlantBiokineticsPanel";
import { PlantTranslationPanel } from "./pbpk/PlantTranslationPanel";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type { DomainProfileId, PbpkMeasuredOverrideHandoff, PbpkOverlayResponse, PbpkResponse } from "../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile?: DomainProfileId;
  learningMode?: boolean;
  initialOverlay: { name: string; smiles: string }[];
  requestedEngineMode?: {
    mode: "plant" | "translation" | "field" | "human" | "pharma_translation" | "pharma_pop";
    seq: number;
  } | null;
  requestedOverrides?: PbpkMeasuredOverrideHandoff | null;
  onClearInitialOverlay: () => void;
  onChangeActive: (smiles: string, name: string) => void;
  onOpenInLeadLab?: (
    smiles: string,
    name: string,
    objective?: string,
    sourceLabel?: string
  ) => void;
  onOpenProfiler?: (smiles: string, name: string) => void;
  onOpenBenchFormulation?: () => void;
}

const ORGAN_SERIES = [
  { id: "plasma", label: "Plasma", color: "#34d399" },
  { id: "liver", label: "Liver", color: "#f59e0b" },
  { id: "kidney", label: "Kidney", color: "#38bdf8" },
  { id: "brain", label: "Brain", color: "#a78bfa" },
  { id: "heart", label: "Heart", color: "#fb7185" },
  { id: "lung", label: "Lung", color: "#2dd4bf" },
  { id: "muscle", label: "Muscle", color: "#94a3b8" },
  { id: "adipose", label: "Adipose", color: "#fbbf24" },
];

const OVERLAY_COLORS = ["#34d399", "#38bdf8", "#f472b6", "#fbbf24", "#a78bfa"];

export const PbpkPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  learningMode = false,
  initialOverlay,
  requestedEngineMode = null,
  requestedOverrides = null,
  onClearInitialOverlay,
  onChangeActive,
  onOpenInLeadLab,
  onOpenProfiler,
  onOpenBenchFormulation,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const defaultAgroOverlay = `${EXAMPLE_AGRO_ACTIVES[0].name},${EXAMPLE_AGRO_ACTIVES[0].smiles}\n${EXAMPLE_AGRO_ACTIVES[1].name},${EXAMPLE_AGRO_ACTIVES[1].smiles}`;
  const defaultPharmaOverlay = `Caffeine,${EXAMPLE_DRUGS[0].smiles}\nIbuprofen,${EXAMPLE_DRUGS[1].smiles}`;
  const [mode, setMode] = useState<"single" | "overlay">(
    initialOverlay.length > 0 ? "overlay" : "single"
  );
  const [smilesInput, setSmilesInput] = useState(activeSmiles);
  const [nameInput, setNameInput] = useState(activeName);
  const [overlayText, setOverlayText] = useState(() =>
    initialOverlay.length > 0
      ? initialOverlay.map((c) => `${c.name},${c.smiles}`).join("\n")
      : isAgro
      ? defaultAgroOverlay
      : defaultPharmaOverlay
  );

  const [doseMg, setDoseMg] = useState(100);
  const [route, setRoute] = useState<"oral" | "iv_bolus" | "iv_infusion" | "sc_depot" | "im_depot">("oral");
  const [infusionHours, setInfusionHours] = useState(1.0);
  const [regimen, setRegimen] = useState<"single" | "qd" | "bid" | "tid">("single");
  const [numDoses, setNumDoses] = useState(1);
  const [simHours, setSimHours] = useState(24);
  const [bodyWeightKg, setBodyWeightKg] = useState(70);

  const [showOverrides, setShowOverrides] = useState(false);
  const [useAdmetPriors, setUseAdmetPriors] = useState(true);
  const [fupOverride, setFupOverride] = useState("");
  const [clIntOverride, setClIntOverride] = useState("");
  const [faOverride, setFaOverride] = useState("");
  const [kaOverride, setKaOverride] = useState("");
  const [rbpOverride, setRbpOverride] = useState("");
  const [renalGfrScale, setRenalGfrScale] = useState(1.0);

  const [ddiMode, setDdiMode] = useState("none");
  const [hepaticImpairment, setHepaticImpairment] = useState("normal");
  const [renalImpairment, setRenalImpairment] = useState("normal");
  const [foodState, setFoodState] = useState("fasted");
  const [mecInput, setMecInput] = useState("");
  const [mtcInput, setMtcInput] = useState("");

  const [logScale, setLogScale] = useState(false);
  const [unit, setUnit] = useState<"ng_ml" | "uM">("ng_ml");
  const [concBasis, setConcBasis] = useState<"total" | "unbound">("total");
  const [visibleCurves, setVisibleCurves] = useState<string[]>([
    "plasma",
    "liver",
    "kidney",
    "brain",
  ]);

  const [result, setResult] = useState<PbpkResponse | null>(null);
  const [overlayRes, setOverlayRes] = useState<PbpkOverlayResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const simElapsed = useElapsedSeconds(loading);

  const intervalHours =
    regimen === "bid" ? 12 : regimen === "tid" ? 8 : 24;

  const parseOverlayLines = (raw: string) => {
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 5)
      .map((line, i) => {
        const comma = line.lastIndexOf(",");
        if (comma > 0) {
          return {
            name: line.slice(0, comma).trim(),
            smiles: line.slice(comma + 1).trim(),
          };
        }
        return { name: `Compound ${i + 1}`, smiles: line };
      });
  };

  const reqSeqRef = useRef(0);
  const syncedSmilesRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialOverlay.length > 0) return;
    setOverlayText((prev) => {
      if (isAgro && prev === defaultPharmaOverlay) return defaultAgroOverlay;
      if (!isAgro && prev === defaultAgroOverlay) return defaultPharmaOverlay;
      return prev;
    });
  }, [isAgro, initialOverlay.length, defaultAgroOverlay, defaultPharmaOverlay]);

  const [engineMode, setEngineMode] = useState<
    "plant" | "translation" | "field" | "human" | "pharma_translation" | "pharma_pop"
  >(requestedEngineMode?.mode || (isAgro ? "plant" : "human"));
  const [showOtherDomainTabs, setShowOtherDomainTabs] = useState(false);
  const [measuredOverrideBanner, setMeasuredOverrideBanner] = useState<string | null>(null);
  useEffect(() => {
    setEngineMode(isAgro ? "plant" : "human");
    setShowOtherDomainTabs(false);
  }, [isAgro]);
  useEffect(() => {
    if (!requestedOverrides) return;
    setEngineMode("human");
    setShowOverrides(true);
    setUseAdmetPriors(false);
    if (requestedOverrides.cl_int_ul_min_mg != null) {
      setClIntOverride(String(requestedOverrides.cl_int_ul_min_mg));
    }
    if (requestedOverrides.fup != null) {
      setFupOverride(String(requestedOverrides.fup));
    }
    if (requestedOverrides.fa != null) {
      setFaOverride(String(requestedOverrides.fa));
    }
    setMeasuredOverrideBanner(
      requestedOverrides.sourceLabel || "Loaded measured wet-lab overrides from Bench ADME Assays."
    );
    void runSimulation({
      useAdmetPriors: false,
      clInt: requestedOverrides.cl_int_ul_min_mg,
      fup: requestedOverrides.fup,
      fa: requestedOverrides.fa,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedOverrides]);
  useEffect(() => {
    if (requestedEngineMode?.mode) {
      setEngineMode(requestedEngineMode.mode);
      const isAgroTab =
        requestedEngineMode.mode === "plant" ||
        requestedEngineMode.mode === "translation" ||
        requestedEngineMode.mode === "field";
      const isPharmaClinicalTab =
        requestedEngineMode.mode === "pharma_translation" ||
        requestedEngineMode.mode === "pharma_pop";
      if ((isAgro && isPharmaClinicalTab) || (!isAgro && isAgroTab)) {
        setShowOtherDomainTabs(true);
      }
    }
  }, [requestedEngineMode, isAgro]);

  const runSimulation = useCallback(
    async (overrideOpts?: {
      smiles?: string;
      name?: string;
      mec?: number | null;
      mtc?: number | null;
      useAdmetPriors?: boolean;
      clInt?: number | null;
      fup?: number | null;
      fa?: number | null;
    }) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      setErr(null);
      const effectiveDoses = regimen === "single" ? 1 : Math.max(1, numDoses);
      try {
        if (mode === "overlay" && !overrideOpts?.smiles) {
          const list = parseOverlayLines(overlayText);
          if (list.length === 0) throw new Error("Enter at least one Name,SMILES line.");
          const res = await mollabApi.runPbpkOverlay({
            compounds: list,
            dose_mg: doseMg,
            route,
            infusion_hours: infusionHours,
            interval_hours: intervalHours,
            num_doses: effectiveDoses,
            sim_hours: simHours,
            body_weight_kg: bodyWeightKg,
            use_admet_priors: useAdmetPriors,
          });
          if (seq === reqSeqRef.current) {
            setOverlayRes(res);
          }
        } else {
          const optFloat = (s: string) => {
            const v = parseFloat(s.trim());
            return Number.isFinite(v) ? v : null;
          };
          const targetSmiles = (overrideOpts?.smiles ?? smilesInput).trim();
          const targetName = (overrideOpts?.name ?? nameInput).trim() || undefined;
          const mecVal =
            overrideOpts?.mec !== undefined ? overrideOpts.mec : optFloat(mecInput);
          const mtcVal =
            overrideOpts?.mtc !== undefined ? overrideOpts.mtc : optFloat(mtcInput);
          const res = await mollabApi.runPbpk({
            smiles: targetSmiles,
            name: targetName,
            dose_mg: doseMg,
            route,
            infusion_hours: infusionHours,
            interval_hours: intervalHours,
            num_doses: effectiveDoses,
            sim_hours: simHours,
            body_weight_kg: bodyWeightKg,
            use_admet_priors: overrideOpts?.useAdmetPriors ?? useAdmetPriors,
            fup: overrideOpts?.fup !== undefined ? overrideOpts.fup : optFloat(fupOverride),
            cl_int_ul_min_mg:
              overrideOpts?.clInt !== undefined ? overrideOpts.clInt : optFloat(clIntOverride),
            fa: overrideOpts?.fa !== undefined ? overrideOpts.fa : optFloat(faOverride),
            ka_per_hr: optFloat(kaOverride),
            rbp: optFloat(rbpOverride),
            renal_gfr_scale: renalGfrScale,
            ddi_mode: ddiMode,
            hepatic_impairment: hepaticImpairment,
            renal_impairment: renalImpairment,
            food_state: foodState,
            mec_ng_ml: mecVal,
            mtc_ng_ml: mtcVal,
          });
          if (seq !== reqSeqRef.current) return;
          setResult(res);
          syncedSmilesRef.current = res.canonical_smiles;
          onChangeActive(res.canonical_smiles, res.name);
        }
      } catch (e) {
        if (seq === reqSeqRef.current) {
          setErr(e instanceof Error ? e.message : "PBPK simulation failed");
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    }, [
    mode,
    overlayText,
    smilesInput,
    nameInput,
    doseMg,
    route,
    infusionHours,
    intervalHours,
    regimen,
    numDoses,
    simHours,
    bodyWeightKg,
    useAdmetPriors,
    fupOverride,
    clIntOverride,
    faOverride,
    kaOverride,
    rbpOverride,
    renalGfrScale,
    ddiMode,
    hepaticImpairment,
    renalImpairment,
    foodState,
    mecInput,
    mtcInput,
    onChangeActive,
  ]);

  useEffect(() => {
    if (initialOverlay.length > 0) {
      setMode("overlay");
      setOverlayText(initialOverlay.map((c) => `${c.name},${c.smiles}`).join("\n"));
      onClearInitialOverlay();
    }
  }, [initialOverlay, onClearInitialOverlay]);

  useEffect(() => {
    setSmilesInput(activeSmiles);
    setNameInput(activeName);
    if (syncedSmilesRef.current === activeSmiles) {
      syncedSmilesRef.current = null;
      return;
    }
    if (mode === "single" && result?.canonical_smiles !== activeSmiles) {
      void runSimulation({ smiles: activeSmiles, name: activeName });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles, activeName]);

  useEffect(() => {
    if (mode === "overlay") {
      void runSimulation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const singleChartData = useMemo(() => {
    if (!result) return [];
    const fupMult = concBasis === "unbound" ? Number(result.inputs_used?.fup ?? 1) : 1;
    const factor = (unit === "uM" ? 1 / result.mw : 1) * fupMult;
    const logFloor = unit === "uM" ? 1e-4 : 0.01;
    return result.time_hr.map((t, idx) => {
      const row: Record<string, number> = { time: Number(t.toFixed(2)) };
      const rawP = unit === "uM" ? result.plasma_uM[idx] : result.plasma_ng_ml[idx];
      if (rawP != null) {
        const pVal = rawP * fupMult;
        row.plasma = logScale ? Math.max(logFloor, pVal) : Number(pVal.toFixed(4));
      }
      if (result.baseline_comparison) {
        const bArr =
          unit === "uM"
            ? result.baseline_comparison.baseline_plasma_uM
            : result.baseline_comparison.baseline_plasma_ng_ml;
        if (bArr && idx < bArr.length) {
          const bVal = bArr[idx] * fupMult;
          row.baseline = logScale ? Math.max(logFloor, bVal) : Number(bVal.toFixed(4));
        }
      }
      for (const org of ORGAN_SERIES) {
        if (org.id === "plasma") continue;
        const arr = result.organ_ng_ml[org.id];
        if (arr && idx < arr.length) {
          const val = arr[idx] * factor;
          row[org.id] = Number((logScale ? Math.max(logFloor, val) : val).toFixed(4));
        }
      }
      return row;
    });
  }, [result, unit, logScale, concBasis]);

  const overlayChartData = useMemo(() => {
    if (!overlayRes) return [];
    const logFloor = unit === "uM" ? 1e-4 : 0.01;
    return overlayRes.time_hr.map((t, idx) => {
      const row: Record<string, number> = { time: Number(t.toFixed(2)) };
      overlayRes.series.forEach((s, si) => {
        const arr = unit === "uM" ? s.plasma_uM : s.plasma_ng_ml;
        if (idx < arr.length) {
          const val = arr[idx];
          row[`s${si}`] = Number((logScale ? Math.max(logFloor, val) : val).toFixed(4));
        }
      });
      return row;
    });
  }, [overlayRes, unit, logScale]);

  const toggleCurve = (id: string) => {
    setVisibleCurves((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const pbpkXTicks = useMemo(() => {
    const activeData = mode === "single" ? singleChartData : overlayChartData;
    const maxTime = activeData.reduce((mx, row) => Math.max(mx, row.time ?? 0), 0);
    const span = maxTime > 0 ? maxTime : simHours;
    const step = span <= 12 ? 2 : span <= 24 ? 4 : span <= 48 ? 8 : span <= 72 ? 12 : 24;
    const ticks: number[] = [];
    for (let t = 0; t <= span + 1e-6; t += step) {
      ticks.push(t);
    }
    return ticks;
  }, [mode, singleChartData, overlayChartData, simHours]);

  const pharmaTabs = [
    {
      id: "human" as const,
      label: "Human 8-Organ PBPK",
      icon: <Activity className="w-3.5 h-3.5" />,
    },
    {
      id: "pharma_translation" as const,
      label: "In Vitro → Clinical",
      icon: <Stethoscope className="w-3.5 h-3.5" />,
      badge: "3 Tools",
      dot: "cyan" as const,
    },
    {
      id: "pharma_pop" as const,
      label: "Clinical Populations",
      icon: <Users className="w-3.5 h-3.5" />,
      badge: "N=100",
      dot: "emerald" as const,
    },
  ];
  const agroTabs = [
    {
      id: "plant" as const,
      label: "Plant Translocation",
      icon: <Layers className="w-3.5 h-3.5" />,
    },
    {
      id: "translation" as const,
      label: "In Vitro → In Planta",
      icon: <Sprout className="w-3.5 h-3.5" />,
      badge: "4 Tools",
      dot: "amber" as const,
    },
    {
      id: "field" as const,
      label: "Field Lab",
      icon: <Tractor className="w-3.5 h-3.5" />,
      badge: "4 Tools",
      dot: "emerald" as const,
    },
  ];

  const operatorPbpkTab = {
    id: "human" as const,
    label: "Operator PBPK",
    title: "Mammalian operator / bystander systemic exposure & Margin of Safety",
    icon: <Activity className="w-3.5 h-3.5" />,
  };
  const clinicalOnlyTabs = [pharmaTabs[1], pharmaTabs[2]];
  const visibleTabs = isAgro
    ? showOtherDomainTabs
      ? [...agroTabs, operatorPbpkTab, ...clinicalOnlyTabs]
      : [...agroTabs, operatorPbpkTab]
    : showOtherDomainTabs
    ? [...pharmaTabs, ...agroTabs]
    : pharmaTabs;

  return (
    <div className="space-y-4">
      <PageTabBar
        ariaLabel="PBPK and plant biokinetics modules"
        activeId={engineMode}
        onChange={setEngineMode}
        wrap
        compact
        tabs={visibleTabs}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <AudienceModeToggle ariaLabel="PBPK explanation mode" />
            <button
              type="button"
              onClick={() => setShowOtherDomainTabs((v) => !v)}
              className="px-2 py-0.5 rounded-md border border-slate-700 bg-slate-900/80 hover:bg-slate-800 text-[10.5px] font-semibold text-slate-300 whitespace-nowrap"
            >
              {showOtherDomainTabs
                ? isAgro
                  ? "Hide Clinical Pharma"
                  : "Hide Plant / Field"
                : isAgro
                ? "+ Clinical Pharma"
                : "+ Plant / Field"}
            </button>
            <span className="hidden xl:inline text-[11px] text-slate-400">
              {engineMode === "plant"
                ? "Briggs TSCF xylem + Kleier phloem trapping & rainfastness"
                : engineMode === "translation"
                ? "6-barrier bottleneck, crop selectivity, pro-masks & gap stats"
                : engineMode === "field"
                ? "Tank-mix chelation/antagonism, multi-year TSR/NTSR resistance & soil column leaching"
                : engineMode === "pharma_translation"
                ? "6-barrier oral/CNS diagnostic, target-occupancy dose & FDA FIH allometry"
                : engineMode === "pharma_pop"
                ? "Monte Carlo virtual patient cohort (N=100) & 7-phenotype PGx exposure matrix"
                : isAgro
                ? "Operator / bystander systemic plasma & organ Margin of Safety"
                : "Mechanistic 8-organ human PK (Oral, IV, SC/IM depot & Unbound Cu)"}
            </span>
          </div>
        }
      />

      {engineMode === "plant" ? (
        <PlantBiokineticsPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          initialOverlay={initialOverlay}
          onClearInitialOverlay={onClearInitialOverlay}
        />
      ) : engineMode === "translation" ? (
        <PlantTranslationPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          onChangeActive={onChangeActive}
          onOpenInLeadLab={onOpenInLeadLab}
          onOpenProfiler={onOpenProfiler}
        />
      ) : engineMode === "field" ? (
        <FieldLabPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          onChangeActive={onChangeActive}
          onOpenBenchFormulation={onOpenBenchFormulation}
        />
      ) : engineMode === "pharma_translation" ? (
        <PharmaTranslationPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
          onChangeActive={onChangeActive}
        />
      ) : engineMode === "pharma_pop" ? (
        <PharmaPopulationsPanel
          activeSmiles={activeSmiles}
          activeName={activeName}
        />
      ) : (
        <>
      {isAgro && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-amber-200">
              Mammalian Non-Target Exposure &amp; Margin of Safety
            </span>{" "}
            <span className="text-amber-100/80">
              — Human PBPK predicts systemic operator / bystander internal plasma &amp; organ exposure for toxicological Margin of Safety (MoS) comparison rather than therapeutic efficacy.
            </span>
          </div>
          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
            Agro Safety Lens
          </span>
        </div>
      )}
      {/* Regimen & ODE Parameter Form */}
      {measuredOverrideBanner && (
        <div className="bg-cyan-500/10 border border-cyan-500/35 rounded-xl px-4 py-2 text-xs text-cyan-100 flex items-center justify-between gap-2">
          <span>
            <strong className="text-cyan-200">Measured Wet-Lab Override Active:</strong> {measuredOverrideBanner}
          </span>
          <button
            type="button"
            onClick={() => setMeasuredOverrideBanner(null)}
            className="text-[11px] text-cyan-300 hover:text-white underline"
          >
            Dismiss
          </button>
        </div>
      )}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <SubTabBar
          ariaLabel="Human PBPK modes"
          activeId={mode}
          onChange={setMode}
          tabs={[
            { id: "single", label: "Single Compound Organs", icon: <Activity className="w-3.5 h-3.5" /> },
            { id: "overlay", label: "Cohort Overlay (Up to 5)", icon: <Layers className="w-3.5 h-3.5" /> },
          ]}
          rightSlot={
            <button
              type="button"
              onClick={() => setShowOverrides((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              PK Overrides ({useAdmetPriors ? "ADMET-AI Priors" : "Custom"})
            </button>
          }
        />

        {mode === "single" ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Compound name"
              className="sm:col-span-3 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <input
              type="text"
              value={smilesInput}
              onChange={(e) => setSmilesInput(e.target.value)}
              placeholder="SMILES"
              className="sm:col-span-9 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200"
            />
          </div>
        ) : (
          <textarea
            rows={3}
            value={overlayText}
            onChange={(e) => setOverlayText(e.target.value)}
            placeholder="One Name,SMILES per line (up to 5)"
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-emerald-200"
          />
        )}

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              <InfoTooltip term="dose">Dose (mg)</InfoTooltip>
            </label>
            <input
              type="number"
              min={1}
              max={5000}
              value={doseMg}
              onChange={(e) => setDoseMg(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              <InfoTooltip term="route">Route</InfoTooltip>
            </label>
            <select
              value={route}
              onChange={(e) => setRoute(e.target.value as any)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="oral">Oral (PO)</option>
              <option value="sc_depot">Subcutaneous (SC Depot)</option>
              <option value="im_depot">Intramuscular (IM Depot)</option>
              <option value="iv_bolus">IV Bolus</option>
              <option value="iv_infusion">IV Infusion</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-[10px] text-slate-400 mb-1">
              <InfoTooltip term="regimen">
                {route === "iv_infusion" ? "Regimen & Infusion (hr)" : "Regimen"}
              </InfoTooltip>
            </label>
            <select
              value={regimen}
              onChange={(e) => {
                const r = e.target.value as any;
                setRegimen(r);
                if (r === "single") {
                  setNumDoses(1);
                  setSimHours(24);
                } else if (r === "qd") {
                  setNumDoses(5);
                  setSimHours(120);
                } else if (r === "bid") {
                  setNumDoses(6);
                  setSimHours(72);
                } else {
                  setNumDoses(9);
                  setSimHours(72);
                }
              }}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
            >
              <option value="single">Single Dose</option>
              <option value="qd">QD (q24h)</option>
              <option value="bid">BID (q12h)</option>
              <option value="tid">TID (q8h)</option>
            </select>
            {route === "iv_infusion" && (
              <input
                type="number"
                step={0.25}
                min={0.1}
                max={48}
                title="Infusion duration (hr)"
                value={infusionHours}
                onChange={(e) => setInfusionHours(Number(e.target.value))}
                className="w-full px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-cyan-200 text-[11px]"
              />
            )}
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Doses / Horizon (hr)</label>
            <div className="grid grid-cols-2 gap-1">
              <input
                type="number"
                min={1}
                max={28}
                disabled={regimen === "single"}
                value={regimen === "single" ? 1 : numDoses}
                onChange={(e) => setNumDoses(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 disabled:opacity-50"
              />
              <input
                type="number"
                min={2}
                max={336}
                value={simHours}
                onChange={(e) => setSimHours(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Weight (kg)</label>
            <input
              type="number"
              min={25}
              max={180}
              value={bodyWeightKg}
              onChange={(e) => setBodyWeightKg(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={loading}
              onClick={() => void runSimulation()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? `Solving ODE... (${formatElapsed(simElapsed)})` : "Run PBPK"}
            </button>
          </div>
        </div>

        {showOverrides && (
          <div className="pt-2 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
            <label className="sm:col-span-6 inline-flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useAdmetPriors}
                onChange={(e) => setUseAdmetPriors(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>Seed fup, CLint, Fa &amp; ka automatically from GPU ADMET-AI predictions (leave blank below to use prior)</span>
            </label>
            {[
              { label: "fup (0-1)", val: fupOverride, set: setFupOverride, ph: result?.inputs_used?.fup, term: "fup" },
              { label: "CLint (uL/min/mg)", val: clIntOverride, set: setClIntOverride, ph: result?.inputs_used?.cl_int_ul_min_mg, term: "cl_int" },
              { label: "Fa (0-1)", val: faOverride, set: setFaOverride, ph: result?.inputs_used?.fa, term: "fa" },
              { label: "ka (1/hr)", val: kaOverride, set: setKaOverride, ph: result?.inputs_used?.ka_per_hr, term: "ka" },
              { label: "Rbp", val: rbpOverride, set: setRbpOverride, ph: result?.inputs_used?.rbp, term: "rbp" },
            ].map((f) => (
              <div key={f.label}>
                <label className="block text-[10px] text-slate-400 mb-1">
                  <InfoTooltip term={f.term}>{f.label}</InfoTooltip>
                </label>
                <input
                  type="text"
                  value={f.val}
                  onChange={(e) => f.set(e.target.value)}
                  placeholder={f.ph != null ? String(f.ph) : "auto"}
                  className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
            ))}
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                <InfoTooltip term="renal_gfr">Renal GFR Scale</InfoTooltip>
              </label>
              <input
                type="number"
                step={0.1}
                min={0}
                max={2}
                value={renalGfrScale}
                onChange={(e) => setRenalGfrScale(Number(e.target.value))}
                className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100"
              />
            </div>
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
            {err}
          </div>
        )}

        {/* Clinical Scenarios & Therapeutic Window Bar */}
        {mode === "single" && (
          <div className="pt-2.5 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                <InfoTooltip term="ddi_mode">DDI Co-Medication</InfoTooltip>
              </label>
              <select
                value={ddiMode}
                onChange={(e) => setDdiMode(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              >
                <option value="none">None (Baseline)</option>
                <option value="cyp_strong_inhibitor">Strong CYP Inhibitor (0.2x CL)</option>
                <option value="cyp_moderate_inhibitor">Mod. CYP Inhibitor (0.5x CL)</option>
                <option value="cyp_inducer">CYP Inducer / Rifampin (3x CL)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                <InfoTooltip term="hepatic_impairment">Hepatic Function</InfoTooltip>
              </label>
              <select
                value={hepaticImpairment}
                onChange={(e) => setHepaticImpairment(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              >
                <option value="normal">Normal Liver</option>
                <option value="child_pugh_a">Child-Pugh A (Mild)</option>
                <option value="child_pugh_b">Child-Pugh B (Moderate)</option>
                <option value="child_pugh_c">Child-Pugh C (Severe)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                <InfoTooltip term="renal_gfr">Renal Impairment</InfoTooltip>
              </label>
              <select
                value={renalImpairment}
                onChange={(e) => setRenalImpairment(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              >
                <option value="normal">Normal GFR</option>
                <option value="mild">Mild CKD (70%)</option>
                <option value="moderate">Moderate CKD (45%)</option>
                <option value="severe">Severe CKD (20%)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                <InfoTooltip term="food_effect">Meal / Food State</InfoTooltip>
              </label>
              <select
                value={foodState}
                onChange={(e) => setFoodState(e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              >
                <option value="fasted">Fasted</option>
                <option value="fed_high_fat">Fed (High-Fat Meal)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                <InfoTooltip term="therapeutic_window">MEC (ng/mL)</InfoTooltip>
              </label>
              <input
                type="text"
                value={mecInput}
                onChange={(e) => setMecInput(e.target.value)}
                placeholder="Min Effective"
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] text-slate-400">MTC (ng/mL)</label>
                {result && (
                  <button
                    type="button"
                    onClick={() => {
                      const mecVal = Math.round(result.nca.cmax_ng_ml * 0.25);
                      const mtcVal = Math.round(result.nca.cmax_ng_ml * 0.85);
                      setMecInput(String(mecVal));
                      setMtcInput(String(mtcVal));
                      void runSimulation({ mec: mecVal, mtc: mtcVal });
                    }}
                    className="text-[9.5px] text-emerald-300 hover:underline"
                  >
                    Auto
                  </button>
                )}
              </div>
              <input
                type="text"
                value={mtcInput}
                onChange={(e) => setMtcInput(e.target.value)}
                placeholder="Min Toxic"
                className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              />
            </div>
          </div>
        )}
      </div>

      {/* Clinical Scenario Impact & Therapeutic Window Readout */}
      {mode === "single" && result && (result.baseline_comparison || result.therapeutic_window) && (
        <div className="bg-[#0d1424] border border-amber-500/35 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          {result.baseline_comparison && (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200 font-semibold">
                {result.baseline_comparison.scenario_tags.join(" · ")}
              </span>
              <span className="text-slate-200 tabular-nums">
                AUC Fold-Change:{" "}
                <strong
                  className={
                    result.baseline_comparison.auc_fold_change >= 2.0
                      ? "text-rose-300"
                      : result.baseline_comparison.auc_fold_change <= 0.5
                      ? "text-amber-300"
                      : "text-cyan-300"
                  }
                >
                  {result.baseline_comparison.auc_fold_change}x
                </strong>
              </span>
              <span className="text-slate-200 tabular-nums">
                Cmax Fold-Change:{" "}
                <strong className="text-cyan-300">
                  {result.baseline_comparison.cmax_fold_change}x
                </strong>
              </span>
            </div>
          )}

          {result.therapeutic_window && (
            <div className="flex flex-wrap items-center gap-3 text-slate-200 tabular-nums">
              <InfoTooltip term="therapeutic_window">
                <span>
                  Time in Window:{" "}
                  <strong className="text-emerald-300">
                    {result.therapeutic_window.hours_in_window}h ({result.therapeutic_window.pct_in_window}%)
                  </strong>
                </span>
              </InfoTooltip>
              {result.therapeutic_window.hours_above_mtc > 0 && (
                <span className="text-rose-300 font-semibold">
                  Above MTC: {result.therapeutic_window.hours_above_mtc}h
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Decision & Provenance Strip (Single Human PBPK Mode) */}
      {mode === "single" && result && (
        <WorkbenchDecisionStrip
          verdict={
            result.nca.bioavailability_pct >= 50 && result.nca.extraction_ratio < 0.6
              ? "go"
              : result.nca.bioavailability_pct >= 20
              ? "caution"
              : "stop"
          }
          verdictLabel={
            result.nca.bioavailability_pct >= 50
              ? "Good Oral Exposure"
              : result.nca.bioavailability_pct >= 20
              ? "Moderate Exposure"
              : "Low Exposure / High ER"
          }
          summary={`${nameInput || activeName} (${result.route.toUpperCase()} ${result.dose_mg} mg) — First-pass hepatic ER ${(result.nca.extraction_ratio * 100).toFixed(1)}%`}
          metrics={[
            { label: "F%", value: `${result.nca.bioavailability_pct}%`, tone: result.nca.bioavailability_pct >= 50 ? "emerald" : "amber" },
            { label: "Cmax", value: `${result.nca.cmax_ng_ml} ng/mL`, tone: "cyan" },
            { label: "t½", value: `${result.nca.half_life_hr ?? "—"} h`, tone: "slate" },
            { label: "Vss", value: `${result.nca.vss_l_kg} L/kg`, tone: "slate" },
          ]}
          provenance={{
            kind: "insilico",
            label: "IN SILICO · PBPK ODE",
            detail: "Rodgers & Rowland 8-compartment human PBPK seeded by ADMET-AI priors",
          }}
        />
      )}

      {/* NCA Metrics Strip (Single Mode) */}
      {mode === "single" && result && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
          {[
            { label: "Cmax", val: `${result.nca.cmax_ng_ml} ng/mL`, sub: `${result.nca.cmax_uM} uM`, term: "cmax" },
            { label: "Tmax", val: `${result.nca.tmax_hr} hr`, sub: result.route.toUpperCase(), term: "tmax" },
            { label: "AUC (0-inf)", val: `${result.nca.auc_0_inf_ng_hr_ml}`, sub: "ng·hr/mL", term: "auc_inf" },
            { label: "Half-Life (t1/2)", val: `${result.nca.half_life_hr ?? "—"} hr`, sub: "Terminal", term: "half_life" },
            { label: "Vss", val: `${result.nca.vss_l_kg} L/kg`, sub: "Rodgers-Rowland", term: "vss" },
            { label: "Total CL", val: `${result.nca.cl_ml_min_kg}`, sub: "mL/min/kg", term: "total_cl" },
            { label: "Hepatic ER", val: `${(result.nca.extraction_ratio * 100).toFixed(1)}%`, sub: `CLh ${result.nca.cl_hepatic_l_hr} L/h`, term: "hepatic_er" },
            { label: "Bioavailability F%", val: `${result.nca.bioavailability_pct}%`, sub: `fup ${result.inputs_used.fup}`, term: "bioavailability" },
          ].map((k) => (
            <div key={k.label} className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400">
                <InfoTooltip term={k.term}>{k.label}</InfoTooltip>
              </div>
              <div className="text-sm font-bold text-slate-100 tabular-nums">{k.val}</div>
              <div className="text-[10px] text-slate-500">{k.sub}</div>
            </div>
          ))}
        </div>
      )}

      {/* Learning Mode PK Intuition */}
      {learningMode && mode === "single" && result && (
        <div className="bg-[#0d1424] border border-amber-500/35 border-l-4 border-l-amber-400 rounded-xl px-4 py-2.5 text-[11.5px] text-slate-300 leading-relaxed flex items-start gap-2.5">
          <Lightbulb className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <strong className="text-amber-200 uppercase text-[10px] tracking-wider mr-1.5">PK Intuition:</strong>
            Predicted oral bioavailability (<strong className="text-slate-100">F = {result.nca.bioavailability_pct}%</strong>) reflects gut absorption minus first-pass liver extraction ({(result.nca.extraction_ratio * 100).toFixed(1)}% ER).{" "}
            {result.nca.half_life_hr != null && (
              <>
                With terminal <strong className="text-slate-100">t1/2 ≈ {result.nca.half_life_hr}h</strong>, ~97% of the dose clears in ~{(result.nca.half_life_hr * 5).toFixed(1)}h (5 half-lives).{" "}
              </>
            )}
            {result.baseline_comparison && (
              <span className="text-amber-200">
                Active scenario ({result.baseline_comparison.scenario_tags.join(", ")}) shifts total exposure (AUC) by {result.baseline_comparison.auc_fold_change}x.
              </span>
            )}
          </div>
        </div>
      )}

      {/* Plasma & Organ Time-Concentration Chart */}
      {(mode === "single" ? result : overlayRes) && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-200">
              {mode === "single"
                ? `Whole-Body PBPK ${
                    concBasis === "unbound" ? `Unbound (Cu, fup ${result?.inputs_used?.fup ?? "—"})` : "Total"
                  } Profile (${result?.name})`
                : "Plasma Concentration Overlay Across Compounds"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {mode === "single" && (
                <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setConcBasis("total")}
                    className={`px-2 py-0.5 rounded ${concBasis === "total" ? "bg-emerald-500/25 text-emerald-200 font-semibold" : "text-slate-400"}`}
                  >
                    Total
                  </button>
                  <button
                    type="button"
                    onClick={() => setConcBasis("unbound")}
                    className={`px-2 py-0.5 rounded ${concBasis === "unbound" ? "bg-cyan-500/25 text-cyan-200 font-semibold" : "text-slate-400"}`}
                  >
                    Unbound (Cu)
                  </button>
                </div>
              )}
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setUnit("ng_ml")}
                  className={`px-2 py-0.5 rounded ${unit === "ng_ml" ? "bg-slate-700 text-slate-100" : "text-slate-400"}`}
                >
                  ng/mL
                </button>
                <button
                  type="button"
                  onClick={() => setUnit("uM")}
                  className={`px-2 py-0.5 rounded ${unit === "uM" ? "bg-slate-700 text-slate-100" : "text-slate-400"}`}
                >
                  <InfoTooltip term="units_um">uM</InfoTooltip>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLogScale((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                  logScale
                    ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                    : "bg-slate-900 border-slate-700 text-slate-300"
                }`}
              >
                <InfoTooltip term="log_scale">{logScale ? "Log Scale" : "Linear Scale"}</InfoTooltip>
              </button>
            </div>
          </div>

          {mode === "single" && (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {ORGAN_SERIES.map((org) => {
                const active = visibleCurves.includes(org.id);
                return (
                  <button
                    key={org.id}
                    type="button"
                    onClick={() => toggleCurve(org.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border transition ${
                      active
                        ? "bg-slate-800 border-slate-600 text-slate-100"
                        : "bg-slate-950 border-slate-800 text-slate-500"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: org.color }}
                    />
                    {org.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={mode === "single" ? singleChartData : overlayChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  type="number"
                  dataKey="time"
                  domain={[0, "dataMax"]}
                  ticks={pbpkXTicks}
                  stroke="#94a3b8"
                  fontSize={11}
                  tickFormatter={(v) => `${v}h`}
                />
                <YAxis
                  scale={logScale ? "log" : "auto"}
                  domain={logScale ? ["auto", "auto"] : [0, "auto"]}
                  allowDataOverflow={logScale}
                  stroke="#94a3b8"
                  fontSize={11}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0b1120",
                    borderColor: "#334155",
                    fontSize: "12px",
                  }}
                />
                <Legend />
                {mode === "single" &&
                  (() => {
                    const factor = unit === "uM" && result ? 1 / result.mw : 1;
                    const mecVal = result?.therapeutic_window?.mec_ng_ml;
                    const mtcVal = result?.therapeutic_window?.mtc_ng_ml;
                    const mecPlot = mecVal != null ? Number((mecVal * factor).toFixed(3)) : null;
                    const mtcPlot = mtcVal != null ? Number((mtcVal * factor).toFixed(3)) : null;
                    const showMec = mecPlot != null && (!logScale || mecPlot > 0);
                    const showMtc = mtcPlot != null && (!logScale || mtcPlot > 0);
                    return (
                      <>
                        {showMec && showMtc && mtcPlot! > mecPlot! && (
                          <ReferenceArea
                            y1={mecPlot!}
                            y2={mtcPlot!}
                            fill="#10b981"
                            fillOpacity={0.12}
                            ifOverflow="extendDomain"
                          />
                        )}
                        {showMec && (
                          <ReferenceLine
                            y={mecPlot!}
                            stroke="#f59e0b"
                            strokeDasharray="4 4"
                            label={{ value: "MEC", fill: "#fbbf24", fontSize: 10 }}
                          />
                        )}
                        {showMtc && (
                          <ReferenceLine
                            y={mtcPlot!}
                            stroke="#fb7185"
                            strokeDasharray="4 4"
                            label={{ value: "MTC", fill: "#fb7185", fontSize: 10 }}
                          />
                        )}
                      </>
                    );
                  })()}
                {mode === "single" && result?.baseline_comparison && (
                  <Line
                    type="monotone"
                    dataKey="baseline"
                    name="Baseline (Normal Fasted)"
                    stroke="#94a3b8"
                    strokeDasharray="5 4"
                    strokeWidth={1.8}
                    dot={false}
                  />
                )}
                {mode === "single"
                  ? ORGAN_SERIES.filter((o) => visibleCurves.includes(o.id)).map((org) => (
                      <Line
                        key={org.id}
                        type="monotone"
                        dataKey={org.id}
                        name={org.label}
                        stroke={org.color}
                        strokeWidth={org.id === "plasma" ? 2.5 : 1.75}
                        dot={false}
                      />
                    ))
                  : overlayRes?.series.map((s, si) => (
                      <Line
                        key={`${s.canonical_smiles}-${si}`}
                        type="monotone"
                        dataKey={`s${si}`}
                        name={`${s.name} (Cmax ${s.nca.cmax_ng_ml}, t1/2 ${s.nca.half_life_hr ?? "-"}h)`}
                        stroke={OVERLAY_COLORS[si % OVERLAY_COLORS.length]}
                        strokeWidth={2.2}
                        dot={false}
                      />
                    ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Rodgers-Rowland Tissue Kp Table (Single Mode) */}
      {mode === "single" && result && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <InfoTooltip term="rodgers_rowland" showIcon>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Rodgers &amp; Rowland Tissue Partitioning (Kp) &amp; Organ Exposure
            </h3>
          </InfoTooltip>
          <div className="overflow-x-auto border border-slate-800 rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3 py-2">Organ / Tissue</th>
                  <th className="px-3 py-2">Volume (L)</th>
                  <th className="px-3 py-2">Blood Flow (L/hr)</th>
                  <th className="px-3 py-2">
                    <InfoTooltip term="kp">Kp (Tissue:Plasma)</InfoTooltip>
                  </th>
                  <th className="px-3 py-2">
                    <InfoTooltip term="cmax">Organ Cmax (ng/mL)</InfoTooltip>
                  </th>
                  <th className="px-3 py-2">
                    <InfoTooltip term="auc_inf">AUC (ng·hr/mL)</InfoTooltip>
                  </th>
                  <th className="px-3 py-2">
                    <InfoTooltip term="auc_ratio">AUC Ratio</InfoTooltip>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 tabular-nums">
                {result.kp_table.map((row) => (
                  <tr key={row.tissue} className="hover:bg-slate-900/50">
                    <td className="px-3 py-2 font-medium text-slate-100">{row.tissue}</td>
                    <td className="px-3 py-2 text-slate-300">{row.volume_l}</td>
                    <td className="px-3 py-2 text-slate-300">{row.blood_flow_l_hr}</td>
                    <td className="px-3 py-2 font-mono text-amber-300">{row.kp}</td>
                    <td className="px-3 py-2 text-slate-200">{row.cmax_ng_ml}</td>
                    <td className="px-3 py-2 text-slate-300">{row.auc_ng_hr_ml}</td>
                    <td className="px-3 py-2 text-cyan-300">{row.tissue_to_plasma_auc}x</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
