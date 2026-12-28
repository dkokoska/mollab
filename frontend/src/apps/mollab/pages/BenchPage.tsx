import React, { useEffect, useState } from "react";
import { Activity, Beaker, Droplets, FlaskConical, Grid3X3, LineChart as LineChartIcon, Scale, Sliders, Sprout, Waves, Zap } from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { IS_STANDALONE, mollabApi } from "../api";
import { WatchReadStrip } from "../components/WatchReadStrip";
import { WATCH_READ_BY_TOPIC } from "../watchReadData";
import type {
  BenchPresetsResponse,
  DomainProfileId,
  PbpkMeasuredOverrideHandoff,
  StoichiometryHandoff,
  WetlabAssayPresetsResponse,
} from "../types";
import { useAudienceMode } from "../useAudienceMode";
import { AdmeAssaysTab } from "./bench/AdmeAssaysTab";
import { CalibrationTab } from "./bench/CalibrationTab";
import { EnvFateAssaysTab } from "./bench/EnvFateAssaysTab";
import { FormulationTab } from "./bench/FormulationTab";
import { KineticsTab } from "./bench/KineticsTab";
import { PlatePotencyTab } from "./bench/PlatePotencyTab";
import { RecipeTab } from "./bench/RecipeTab";
import { TitrationTab } from "./bench/TitrationTab";
import { TlcPlateTab } from "./bench/TlcPlateTab";

type BenchTabId =
  | "titration"
  | "calibration"
  | "kinetics"
  | "recipes"
  | "formulation"
  | "adme"
  | "plate_potency"
  | "env_fate"
  | "tlc";
type AudienceMode = "dual" | "plain" | "chemist";

const BENCH_AUDIENCE_KEY = "mollab_bench_audience_v1";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  domainProfile?: DomainProfileId;
  requestedSubTab?: {
    tab: BenchTabId;
    plateSubMode?: "plate_qc" | "paired_dr" | "enzymology" | "dsf" | "synergy";
    recipeMode?: "stock" | "stoich";
    stoichHandoff?: StoichiometryHandoff;
    seq: number;
  } | null;
  onOpenFieldLab?: () => void;
  onSendToPbpk?: (handoff: Omit<PbpkMeasuredOverrideHandoff, "seq">) => void;
  onAnchorEnvFate?: (smiles: string, name: string) => void;
  onChangeActive: (smiles: string, name: string) => void;
  onOpenInProfiler: (smiles: string, name: string) => void;
  onOpenInSpectra: (smiles: string, name: string) => void;
  onOpenInReactions: (smiles: string, name: string) => void;
  onLibraryChanged?: () => void;
}

export const BenchPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  domainProfile = "agro_herbicide",
  requestedSubTab = null,
  onOpenFieldLab,
  onSendToPbpk,
  onAnchorEnvFate,
  onChangeActive,
  onOpenInProfiler,
  onOpenInSpectra,
  onOpenInReactions,
  onLibraryChanged,
}) => {
  const [subTab, setSubTab] = useState<BenchTabId>(requestedSubTab?.tab ?? "titration");
  useEffect(() => {
    if (requestedSubTab?.tab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);
  const [audience, setAudience] = useAudienceMode();
  const [presets, setPresets] = useState<BenchPresetsResponse>({
    titration: [],
    calibration: [],
    kinetics: [],
    buffers: [],
  });
  const [wetlabPresets, setWetlabPresets] = useState<WetlabAssayPresetsResponse>({
    adme: { microsomal: [], permeability: [], ppb: [] },
    plate_potency: { plate_qc: [], paired_dr: [], enzymology: [], dsf: [], synergy: [] },
    env_fate: { focus_dt50: [], freundlich_koc: [], hydrolysis_ph: [] },
  });

  useEffect(() => {
    mollabApi
      .getBenchPresets()
      .then((res) => setPresets(res))
      .catch(() => {});
    mollabApi
      .getWetlabAssayPresets()
      .then((res) => setWetlabPresets(res))
      .catch(() => {});
  }, []);

  const setAudienceSafe = (mode: AudienceMode) => {
    setAudience(mode);
  };

  return (
    <div className="space-y-4">
      {IS_STANDALONE && (
        <div className="px-3.5 py-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-[11px] text-cyan-100/90">
          <strong className="text-cyan-200">Browser Demo:</strong> Curated titration presets, buffer/equilibrium calculators, and assay labs run interactively in-browser. Arbitrary custom SMILES titration seeds require a self-hosted MolLab server.
        </div>
      )}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5 text-sky-400" />
            <h1 className="text-base font-bold text-white">Bench &amp; Equilibria Lab</h1>
            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-[10.5px] font-semibold text-sky-200">
              Wet-Lab Equilibria · Calibration · Kinetics
            </span>
          </div>
          <p className="text-[11.5px] text-slate-400">
            Live pH 0–14 microspecies morphing, ICH Q2(R1) LOD/LOQ calibration fitting, 4PL IC50 / Michaelis–Menten / Arrhenius kinetics, and MW-aware buffer &amp; serial dilution prep.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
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
                onClick={() => setAudienceSafe(opt.id)}
                className={`px-2.5 py-1 rounded-md font-semibold transition ${
                  audience === opt.id
                    ? "bg-sky-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onOpenInProfiler(activeSmiles, activeName)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Profile &amp; ADMET</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenInSpectra(activeSmiles, activeName)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
          >
            <Waves className="w-3.5 h-3.5" />
            <span>Spectra</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenInReactions(activeSmiles, activeName)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Reactions</span>
          </button>
        </div>
      </div>

      <WatchReadStrip
        title="Watch & Read: Henderson–Hasselbalch, Buffers & Enzyme Kinetics"
        items={WATCH_READ_BY_TOPIC.bench}
        defaultOpen={false}
      />

      <PageTabBar
        ariaLabel="Bench & Equilibria sections"
        activeId={subTab}
        onChange={(id) => setSubTab(id as BenchTabId)}
        wrap
        compact
        tabs={[
          {
            id: "titration",
            label: "Titration",
            title: "pH 0–14 Henderson–Hasselbalch microspecies abundance, LogD(pH), and compartment speciation",
            icon: <Sliders className="w-3.5 h-3.5" />,
            dot: "cyan",
          },
          {
            id: "calibration",
            label: "Calibration",
            title: "Weighted or unweighted OLS standard curves with ICH Q2(R1) LOD/LOQ",
            icon: <LineChartIcon className="w-3.5 h-3.5" />,
            dot: "emerald",
          },
          {
            id: "kinetics",
            label: "Kinetics",
            title: "4PL dose-response IC50, Michaelis–Menten saturation, and Arrhenius stability fitting",
            icon: <Activity className="w-3.5 h-3.5" />,
            dot: "amber",
          },
          {
            id: "recipes",
            label: "Recipes",
            title: "MW-aware serial dilution plate planner and Henderson–Hasselbalch lab buffers",
            icon: <Beaker className="w-3.5 h-3.5" />,
            dot: "rose",
          },
          {
            id: "formulation",
            label: "Formulation",
            title: "Salt selection (ΔpKa rule), Yalkowsky GSE pH-solubility, BCS Class I–IV, and Agro Spray-Tank adjuvants",
            icon: <Droplets className="w-3.5 h-3.5" />,
            dot: "cyan",
          },
          {
            id: "adme",
            label: "ADME Assays",
            title: "Microsomal t½ → CLint & Eh, Caco-2/MDCK-MDR1/PAMPA Papp & Efflux Ratio, and RED Plasma Protein Binding (fup)",
            icon: <Activity className="w-3.5 h-3.5" />,
            dot: "cyan",
          },
          {
            id: "plate_potency",
            label: "Plate & Potency",
            title: "96-Well Plate QC (Z'-factor & edge drift), Paired 4PL (SI / RF), Cheng–Prusoff Ki & Morrison, and DSF Thermal Shift (ΔTm)",
            icon: <Grid3X3 className="w-3.5 h-3.5" />,
            dot: "amber",
          },
          {
            id: "env_fate",
            label: "Env-Fate Assays",
            title: "OECD 307/308 FOCUS DT50 (SFO/FOMC/DFOP), OECD 106 Freundlich Koc, and OECD 111 pH 4/7/9 Hydrolysis",
            icon: <Sprout className="w-3.5 h-3.5" />,
            dot: "emerald",
          },
          {
            id: "tlc",
            label: "TLC Plate",
            title: "Virtual normal-phase silica TLC plate (Rf prediction, tailing risk, modifiers, ΔRf separation & stains)",
            icon: <FlaskConical className="w-3.5 h-3.5" />,
            dot: "cyan",
          },
        ]}
      />

      {subTab === "titration" && (
        <TitrationTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          audience={audience}
          presets={presets.titration}
          onChangeActive={onChangeActive}
          onLibraryChanged={onLibraryChanged}
        />
      )}

      {subTab === "calibration" && (
        <CalibrationTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          audience={audience}
          presets={presets.calibration}
        />
      )}

      {subTab === "kinetics" && (
        <KineticsTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          audience={audience}
          presets={presets.kinetics}
          onLibraryChanged={onLibraryChanged}
        />
      )}

      {subTab === "recipes" && (
        <RecipeTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          audience={audience}
          buffers={presets.buffers}
          requestedRecipeMode={
            requestedSubTab?.tab === "recipes" && requestedSubTab?.recipeMode
              ? { mode: requestedSubTab.recipeMode, handoff: requestedSubTab.stoichHandoff, seq: requestedSubTab.seq }
              : null
          }
        />
      )}

      {subTab === "formulation" && (
        <FormulationTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          onOpenFieldLab={onOpenFieldLab}
          audience={audience}
        />
      )}

      {subTab === "adme" && (
        <AdmeAssaysTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          audience={audience}
          presets={wetlabPresets.adme}
          onSendToPbpk={onSendToPbpk}
          onLibraryChanged={onLibraryChanged}
        />
      )}

      {subTab === "plate_potency" && (
        <PlatePotencyTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          audience={audience}
          presets={wetlabPresets.plate_potency}
          requestedSubMode={requestedSubTab?.tab === "plate_potency" && requestedSubTab?.plateSubMode ? { mode: requestedSubTab.plateSubMode, seq: requestedSubTab.seq } : null}
          onLibraryChanged={onLibraryChanged}
        />
      )}

      {subTab === "env_fate" && (
        <EnvFateAssaysTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          activeProjectId={activeProjectId}
          domainProfile={domainProfile}
          audience={audience}
          presets={wetlabPresets.env_fate}
          onAnchorEnvFate={onAnchorEnvFate}
          onOpenFieldLab={onOpenFieldLab}
          onLibraryChanged={onLibraryChanged}
        />
      )}

      {subTab === "tlc" && (
        <TlcPlateTab
          activeSmiles={activeSmiles}
          activeName={activeName}
          audience={audience}
        />
      )}
    </div>
  );
};
