import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Box,
  Brain,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FileUp,
  FlaskConical,
  FolderOpen,
  GitCompare,
  Layers,
  LayoutGrid,
  Lightbulb,
  Plus,
  Radar,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Table2,
  Trash2,
} from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { EXAMPLE_AGRO_ACTIVES, EXAMPLE_DRUGS, IS_STANDALONE, mollabApi } from "../api";
import { InfoTooltip } from "../components/InfoTooltip";
import { QsarInspectorPanel } from "../components/QsarInspectorPanel";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { DiscoveryResultsPanel } from "./discovery/DiscoveryResultsPanel";
import {
  DiscoveryBuilderBlueprint,
  type BlueprintGateItem,
  type BlueprintRankingItem,
  type BlueprintSourceItem,
} from "./discovery/DiscoveryBuilderBlueprint";
import { useAudienceMode } from "../useAudienceMode";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  CustomDatasetRecord,
  DiscoveryRunSummary,
  Doc2MolExtractionSummary,
  DomainProfileId,
  MoaGroupItem,
  ProjectRecord,
  QsarActivityCliffsResponse,
  QsarModelSummary,
  WideNetScreenHit,
  WideNetScreenResponse,
  WorkingSetItem,
} from "../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile: DomainProfileId;
  learningMode?: boolean;
  workingSet?: WorkingSetItem[];
  onChangeDomainProfile?: (profile: DomainProfileId) => void;
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  incomingHandOff?: { qsarExtractionId?: number; excludeExtractionId?: number } | null;
  onClearIncomingHandOff?: () => void;
  onOpenQsarStudio?: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenInLeadLab: (smiles: string, name: string) => void;
  onOpenDocking?: (smiles: string, name: string) => void;
  onOpenInPlanta?: (smiles: string, name: string) => void;
  onBatchDockHits?: (items: { name: string; smiles: string }[]) => void;
  onSendHitsToCompare: (items: { name: string; smiles: string }[]) => void;
  onLibraryChanged: () => void;
}

type DiscoveryAudience = "dual" | "plain" | "chemist";
const DISCOVERY_AUDIENCE_KEY = "mollab_discovery_audience_v1";

function loadDiscoveryAudience(): DiscoveryAudience {
  try {
    const v = window.localStorage.getItem(DISCOVERY_AUDIENCE_KEY);
    if (v === "plain" || v === "chemist" || v === "dual") return v;
  } catch {
    // ignore storage errors
  }
  return "dual";
}

type AgroMissionPreset = "tsr_hop" | "reg_safe" | "in_planta" | "diversity" | "qsar_series";
type PharmaMissionPreset = "oral_leads" | "cns_bbb" | "oncology_bro5" | "clean_admet" | "qsar_series";
type MissionPresetId = AgroMissionPreset | PharmaMissionPreset;

const MISSION_PRESET_INFO: Record<AgroMissionPreset, { label: string; plain: string }> = {
  tsr_hop: {
    label: "TSR Scaffold Hop",
    plain: "Hunts new core scaffolds that keep 3D target shape to bypass resistance & competitor patents.",
  },
  reg_safe: {
    label: "EU / EPA Reg-Safe",
    plain: "Pre-filters out groundwater leachers (PMT/vPvM), EU banned moieties, TFA risks, and bee/aquatic hazards.",
  },
  in_planta: {
    label: "In Planta Foliar-Ready",
    plain: "Prioritizes foliar-friendly agro candidates combining 3D fit with leaf-entry & regulatory safety.",
  },
  diversity: {
    label: "Broad Diversity Hunt",
    plain: "Sweeps across curated agro & external pools while capping duplicates per chemical scaffold.",
  },
  qsar_series: {
    label: "QSAR-Guided Series",
    plain: "Scores new analogs against your trained local QSAR potency/property model.",
  },
};

const PHARMA_MISSION_PRESET_INFO: Record<PharmaMissionPreset, { label: string; plain: string }> = {
  oral_leads: {
    label: "Oral Lead-Like",
    plain: "Prioritizes drug-like oral scaffolds with clean alerts, 3D shape similarity, and ADMET-AI triage.",
  },
  cns_bbb: {
    label: "CNS / BBB-Penetrant",
    plain: "Tunes discovery toward CNS-friendly 3D scaffolds with scaffold diversity and strict alert pruning.",
  },
  oncology_bro5: {
    label: "Oncology / bRo5",
    plain: "Explores broader beyond-Rule-of-5 kinase & PPI scaffolds using 3D USRCAT hopping and ADMET-AI scoring.",
  },
  clean_admet: {
    label: "Clean ADMET / Low hERG",
    plain: "Applies strict medicinal-chemistry alert suites and ADMET-AI safety scoring to suppress toxic liabilities.",
  },
  qsar_series: {
    label: "QSAR-Guided Series",
    plain: "Scores new analogs against your trained local QSAR potency/property model.",
  },
};

const PHARMA_TARGET_PRESETS = [
  {
    code: "3LN1",
    target: "COX-2",
    smiles: "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1",
    tip: "Side-pocket sulfonamide selectivity over COX-1 (Val523 vs Ile523) reduces GI ulcer risk.",
  },
  {
    code: "1IEP",
    target: "BCR-ABL1",
    smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
    tip: "Type-II DFG-out hinge + back-pocket binding; watch gatekeeper T315I resistance.",
  },
  {
    code: "1M17",
    target: "EGFR",
    smiles: "C#Cc1cccc(Nc2ncnc3cc(OCCOC)c(OCCOC)cc23)c1",
    tip: "Quinazoline hinge binder; clinical T790M gatekeeper drives 3rd-gen covalent/allosteric hops.",
  },
  {
    code: "4EY7",
    target: "hAChE",
    smiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2",
    tip: "Dual CAS/PAS gorge binder; keep CNS MPO ≥ 4 and avoid hERG basic-amine liability.",
  },
  {
    code: "4LXZ",
    target: "HDAC2",
    smiles: "O=C(CCCCCCC(=O)Nc1ccccc1)NO",
    tip: "Zn²⁺-chelating hydroxamate ZBG + aromatic cap; monitor AMES mutagenicity & PK clearance.",
  },
];

const AGRO_MOA_PRESETS = [
  {
    code: "HRAC 27",
    target: "HPPD",
    query: "HPPD",
    smiles: EXAMPLE_AGRO_ACTIVES[0]?.smiles || "",
    tsrTip: "Fe(II) triad His226/His308 + Phe381/Phe424 clamp; metabolic CYP resistance is the main field risk.",
  },
  {
    code: "HRAC 2",
    target: "ALS",
    query: "ALS",
    smiles: "",
    tsrTip: "Pro197Ser/Thr & Trp574Leu confer broad sulfonylurea TSR; favor scaffold hops clearing Pro197.",
  },
  {
    code: "HRAC 14",
    target: "PPO",
    query: "PPO",
    smiles: "",
    tsrTip: "Arg98/128 salt-bridge, Delta-Gly210, & Gly399Ala drive Amaranthus PPO resistance.",
  },
  {
    code: "HRAC 9",
    target: "EPSPS",
    query: "EPSPS",
    smiles: "",
    tsrTip: "Thr102Ile + Pro106Ser (TIPS) shifts active-site loop against phosphonate mimics.",
  },
  {
    code: "FRAC 7",
    target: "SDHI",
    query: "SDHI",
    smiles: EXAMPLE_AGRO_ACTIVES[3]?.smiles || "",
    tsrTip: "SdhB His272Tyr/Arg & Pro225Phe modulate Complex II carboxamide Q-site cross-resistance.",
  },
];

export const DiscoveryPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile,
  learningMode = false,
  workingSet = [],
  onChangeDomainProfile,
  projects,
  activeProjectId,
  incomingHandOff,
  onClearIncomingHandOff,
  onOpenQsarStudio,
  onOpenProfiler,
  onOpenInLeadLab,
  onOpenDocking,
  onOpenInPlanta,
  onBatchDockHits,
  onSendHitsToCompare,
  onLibraryChanged,
}) => {
  // History & Models
  const [runs, setRuns] = useState<DiscoveryRunSummary[]>([]);
  const [qsarModels, setQsarModels] = useState<QsarModelSummary[]>([]);
  const [doc2molRuns, setDoc2molRuns] = useState<Doc2MolExtractionSummary[]>([]);
  const [screenRes, setScreenRes] = useState<WideNetScreenResponse | null>(null);

  // Funnel Sources
  const [runName, setRunName] = useState("");
  const [includeStarter, setIncludeStarter] = useState(true);
  const [includeLocalAgroPool, setIncludeLocalAgroPool] = useState(false);
  const [includeActiveProject, setIncludeActiveProject] = useState(false);
  const [includeWorkingSet, setIncludeWorkingSet] = useState(false);
  const [customDatasets, setCustomDatasets] = useState<CustomDatasetRecord[]>([]);
  const [selectedCustomDatasetIds, setSelectedCustomDatasetIds] = useState<number[]>([]);
  const [customDatasetLimit, setCustomDatasetLimit] = useState(150);
  const [customMwMin, setCustomMwMin] = useState("");
  const [customMwMax, setCustomMwMax] = useState("");
  const [customClogpMin, setCustomClogpMin] = useState("");
  const [customClogpMax, setCustomClogpMax] = useState("");
  const [customTpsaMax, setCustomTpsaMax] = useState("");
  const [requiredSmarts, setRequiredSmarts] = useState("");
  const [customAlertActiveCount, setCustomAlertActiveCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [libraryFile, setLibraryFile] = useState<File | null>(null);
  const [rawSmilesText, setRawSmilesText] = useState("");
  const [publicQuery, setPublicQuery] = useState("");
  const [bricsSeedsText, setBricsSeedsText] = useState("");
  const [bricsMax, setBricsMax] = useState(40);

  // Funnel Scoring, Ecotox & Scaffold Controls
  const [referenceSmiles, setReferenceSmiles] = useState("");
  const [use3dUsrcat, setUse3dUsrcat] = useState(true);
  const [rewardScaffoldHops, setRewardScaffoldHops] = useState(false);
  const [selectedQsarId, setSelectedQsarId] = useState<number | "">("");
  const [excludeDoc2molIds, setExcludeDoc2molIds] = useState<number[]>([]);
  const [includeChemblHarvest, setIncludeChemblHarvest] = useState(false);
  const [excludeSmilesText, setExcludeSmilesText] = useState("");
  const [filterPatentOverlaps, setFilterPatentOverlaps] = useState(false);
  const [patentCutoff, setPatentCutoff] = useState(0.55);
  const [pruneHighAlerts, setPruneHighAlerts] = useState(false);
  const [pruneEcotoxHazards, setPruneEcotoxHazards] = useState(false);
  const [prunePmtVpvm, setPrunePmtVpvm] = useState(false);
  const [pruneTfaTriazole, setPruneTfaTriazole] = useState(false);
  const [pruneEuNonApprovable, setPruneEuNonApprovable] = useState(false);
  const [pruneInPlantaBottlenecks, setPruneInPlantaBottlenecks] = useState(false);
  const [pruneHighHerg, setPruneHighHerg] = useState(false);
  const [pruneHighDiliAmes, setPruneHighDiliAmes] = useState(false);
  const [requireCnsMpo4, setRequireCnsMpo4] = useState(false);
  const [pruneEmaEraRisk, setPruneEmaEraRisk] = useState(false);
  const [rankingMode, setRankingMode] = useState<"composite" | "active_learning">("composite");
  const [alStrategy, setAlStrategy] = useState<"exploit" | "balanced" | "explore">("balanced");
  const [maxPerScaffold, setMaxPerScaffold] = useState(0);
  const [strictAlertSuites, setStrictAlertSuites] = useState(false);
  const [runAdmet, setRunAdmet] = useState(true);
  const [enrichCtxTopHits, setEnrichCtxTopHits] = useState(false);
  const [topN, setTopN] = useState(30);
  const [audience, setAudience] = useAudienceMode();
  const [activeMissionPreset, setActiveMissionPreset] = useState<MissionPresetId | null>(null);
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);

  // MoA Catalog & Results Triage Controls
  const [moaGroups, setMoaGroups] = useState<MoaGroupItem[]>([]);
  const [moaSystemFilter, setMoaSystemFilter] = useState<"ALL" | "HRAC" | "FRAC" | "IRAC">("ALL");
  const [moaGroupCode, setMoaGroupCode] = useState("");
  const [selectedHitSmiles, setSelectedHitSmiles] = useState<string[]>([]);
  const [hideHighHazardHits, setHideHighHazardHits] = useState(false);
  const [novelMoaOnly, setNovelMoaOnly] = useState(false);
  const [hitFilterText, setHitFilterText] = useState("");

  const [screening, setScreening] = useState(false);
  const [screenErr, setScreenErr] = useState<string | null>(null);
  const [savingHits, setSavingHits] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // QSAR Inspector & Activity Cliffs State (creation/benchmark moved to Library -> QSAR Studio)
  const [showQsarInspector, setShowQsarInspector] = useState(false);
  const [qsarCliffsData, setQsarCliffsData] = useState<QsarActivityCliffsResponse | null>(null);
  const [qsarCliffsLoading, setQsarCliffsLoading] = useState(false);
  const [qsarCliffsErr, setQsarCliffsErr] = useState<string | null>(null);
  const [selectedMoaCode, setSelectedMoaCode] = useState<string>("");
  const [showFunnelConfig, setShowFunnelConfig] = useState(true);
  const [hitsViewMode, setHitsViewMode] = useState<"table" | "grid" | "pareto">(() => {
    try {
      const saved = localStorage.getItem("mollab_discovery_view_v1");
      if (saved === "grid" || saved === "pareto") return saved;
      return "table";
    } catch {
      return "table";
    }
  });
  const screenElapsed = useElapsedSeconds(screening);

  useEffect(() => {
    try {
      localStorage.setItem("mollab_discovery_view_v1", hitsViewMode);
    } catch {
      // non-fatal
    }
  }, [hitsViewMode]);

  const refreshMetadata = useCallback(async () => {
    const [rRuns, rQsar, rDoc, rMoa, rCustomDs, rAlerts] = await Promise.allSettled([
      mollabApi.listDiscoveryRuns(30),
      mollabApi.listQsarModels(),
      mollabApi.listDoc2MolExtractions(30),
      mollabApi.listMoaGroups(),
      mollabApi.listCustomDatasets(),
      mollabApi.listCustomAlerts(),
    ]);
    if (rRuns.status === "fulfilled") {
      setRuns(rRuns.value);
    }
    if (rQsar.status === "fulfilled") setQsarModels(rQsar.value);
    if (rDoc.status === "fulfilled") setDoc2molRuns(rDoc.value);
    if (rMoa.status === "fulfilled") setMoaGroups(rMoa.value);
    if (rCustomDs.status === "fulfilled") setCustomDatasets(rCustomDs.value.datasets);
    if (rAlerts.status === "fulfilled") {
      setCustomAlertActiveCount(rAlerts.value.filter((a) => a.enabled).length);
    }
  }, []);

  useEffect(() => {
    void refreshMetadata();
  }, [refreshMetadata]);

  useEffect(() => {
    if (!incomingHandOff) return;
    if (incomingHandOff.excludeExtractionId) {
      const id = incomingHandOff.excludeExtractionId;
      setShowFunnelConfig(true);
      setFilterPatentOverlaps(true);
      setExcludeDoc2molIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
    onClearIncomingHandOff?.();
  }, [incomingHandOff, onClearIncomingHandOff]);

  const shortDatasetLabel = (name: string) => {
    const base = name.split("(")[0].trim() || name.trim();
    return base.length > 24 ? `${base.slice(0, 22).trim()}…` : base;
  };

  const handleRunFunnel = async () => {
    setScreening(true);
    setScreenErr(null);
    setSaveMsg(null);
    try {
      const seeds = bricsSeedsText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const exclSmiles = excludeSmilesText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const selectedCustomObjs = customDatasets.filter((d) =>
        selectedCustomDatasetIds.includes(d.id)
      );
      const trimmedRef = referenceSmiles.trim();
      const trimmedMoa = moaGroupCode.trim();
      const matchesActive = Boolean(activeSmiles && trimmedRef === activeSmiles.trim());

      const anchorLabel = trimmedMoa
        ? trimmedMoa
        : matchesActive
        ? activeName || "Active"
        : trimmedRef
        ? "Custom Ref"
        : selectedCustomObjs.length === 1
        ? shortDatasetLabel(selectedCustomObjs[0].name)
        : selectedCustomObjs.length > 1
        ? `${selectedCustomObjs.length} Libraries`
        : isAgro
        ? "Broad Agro"
        : "Broad Pharma";

      const presetLabelMap: Record<MissionPresetId, string> = {
        tsr_hop: "TSR Hop",
        reg_safe: "Reg-Safe",
        in_planta: "Foliar-Ready",
        diversity: "Diversity",
        oral_leads: "Oral Lead-Like",
        cns_bbb: "CNS/BBB",
        oncology_bro5: "Oncology bRo5",
        clean_admet: "Clean ADMET",
        qsar_series: "QSAR",
      };
      const presetSuffix = activeMissionPreset
        ? presetLabelMap[activeMissionPreset]
        : trimmedMoa && selectedCustomObjs.length === 1
        ? shortDatasetLabel(selectedCustomObjs[0].name)
        : isAgro
        ? "Agro"
        : "Pharma";

      const effRunName =
        runName.trim() ||
        (anchorLabel === presetSuffix
          ? `${anchorLabel} Screen`
          : `${anchorLabel} · ${presetSuffix} Screen`);
      const numOrNull = (s: string): number | null => {
        const t = s.trim();
        if (!t) return null;
        const n = Number(t);
        return Number.isFinite(n) ? n : null;
      };
      const res = await mollabApi.runWideNetScreen({
        file: libraryFile,
        runName: effRunName,
        domainProfile,
        includeStarterLibrary: includeStarter,
        includeLocalAgroPool: isAgro ? includeLocalAgroPool : false,
        sourceProjectId: includeActiveProject && activeProject ? activeProject.id : null,
        workingSetItems: includeWorkingSet && workingSet.length > 0 ? workingSet.map((w) => ({ name: w.name, smiles: w.smiles })) : undefined,
        customDatasetIds: selectedCustomDatasetIds,
        customDatasetLimit,
        customMwMin: numOrNull(customMwMin),
        customMwMax: numOrNull(customMwMax),
        customClogpMin: numOrNull(customClogpMin),
        customClogpMax: numOrNull(customClogpMax),
        customTpsaMax: numOrNull(customTpsaMax),
        requiredSmarts: requiredSmarts.trim(),
        moaGroupCode,
        rawSmilesText: rawSmilesText.trim(),
        publicQuery: publicQuery.trim(),
        publicLimit: 60,
        skipMoaPublicHarvest: !includeChemblHarvest && !publicQuery.trim(),
        bricsSeedSmiles: seeds,
        bricsMaxGenerated: bricsMax,
        referenceSmiles: referenceSmiles.trim(),
        use3dUsrcat,
        excludeDoc2molIds,
        excludeSmiles: exclSmiles,
        filterPatentOverlaps,
        patentTanimotoCutoff: patentCutoff,
        qsarModelId: selectedQsarId === "" ? null : Number(selectedQsarId),
        runAdmet,
        topN,
        alertSuites: strictAlertSuites
          ? ["pains", "brenk", "ich_m7", "reactive_dili", "agro_ecotox", "custom", "nih", "chembl"]
          : undefined,
        pruneHighAlerts,
        pruneEcotoxHazards: isAgro ? pruneEcotoxHazards : false,
        prunePmtVpvm: isAgro ? prunePmtVpvm : false,
        pruneTfaTriazole: isAgro ? pruneTfaTriazole : false,
        pruneEuNonApprovable: isAgro ? pruneEuNonApprovable : false,
        pruneInPlantaBottlenecks: isAgro ? pruneInPlantaBottlenecks : false,
        pruneHighHerg: !isAgro ? pruneHighHerg : false,
        pruneHighDiliAmes: !isAgro ? pruneHighDiliAmes : false,
        requireCnsMpo4: !isAgro ? requireCnsMpo4 : false,
        pruneEmaEraRisk: !isAgro ? pruneEmaEraRisk : false,
        rankingMode,
        alStrategy,
        enrichCtxTopHits: IS_STANDALONE ? false : enrichCtxTopHits,
        ctxTopN: 15,
        maxPerScaffold,
        rewardScaffoldHops,
      });
      setScreenRes(res);
      setSelectedHitSmiles([]);
      setShowFunnelConfig(false);
      await refreshMetadata();
    } catch (e) {
      setScreenErr(e instanceof Error ? e.message : "Wide-net discovery screen failed");
    } finally {
      setScreening(false);
    }
  };

  const handleLoadRun = async (id: number) => {
    setScreenErr(null);
    try {
      const res = await mollabApi.getDiscoveryRun(id);
      setScreenRes(res);
      setSelectedHitSmiles([]);
      setShowFunnelConfig(false);
    } catch (e) {
      setScreenErr(e instanceof Error ? e.message : "Could not load screening campaign");
    }
  };

  const handleDeleteRun = async (id: number) => {
    try {
      await mollabApi.deleteDiscoveryRun(id);
      const remaining = runs.filter((r) => r.id !== id);
      setRuns(remaining);
      if (screenRes?.id === id) {
        if (remaining.length > 0) {
          await handleLoadRun(remaining[0].id);
        } else {
          setScreenRes(null);
          setShowFunnelConfig(true);
        }
      }
    } catch {
      // non-fatal
    }
  };

  const handleDeleteQsarModel = async (id: number) => {
    try {
      await mollabApi.deleteQsarModel(id);
      if (selectedQsarId === id) {
        setSelectedQsarId("");
        setShowQsarInspector(false);
        setQsarCliffsData(null);
        setQsarCliffsErr(null);
      }
      await refreshMetadata();
    } catch {
      // non-fatal
    }
  };

  const filteredMoaGroups = useMemo(() => {
    return moaGroups.filter((g) => moaSystemFilter === "ALL" || g.system === moaSystemFilter);
  }, [moaGroups, moaSystemFilter]);

  const activeMoaGroup = useMemo(() => {
    return moaGroups.find((g) => g.code_display === moaGroupCode) ?? null;
  }, [moaGroups, moaGroupCode]);

  const visibleHits = useMemo(() => {
    const all = screenRes?.hits ?? [];
    const q = hitFilterText.trim().toLowerCase();
    return all.filter((h) => {
      if (hideHighHazardHits) {
        const isHighHaz =
          (h.high_alerts_count ?? 0) > 0 ||
          h.bee_tox_risk === "High" ||
          h.aquatic_ecotox_level === "High" ||
          Boolean(h.regulatory_flag && /non-approved|banned|pop/i.test(h.regulatory_flag));
        if (isHighHaz) return false;
      }
      if (novelMoaOnly && !h.novel_moa_flag) return false;
      if (q) {
        const hay = `${h.name} ${h.source} ${h.moa_code ?? ""} ${h.scaffold_cluster ?? ""} ${h.canonical_smiles}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [screenRes?.hits, hideHighHazardHits, novelMoaOnly, hitFilterText]);

  const selectedHitObjects = useMemo(() => {
    const all = screenRes?.hits ?? [];
    if (selectedHitSmiles.length === 0) return [];
    const set = new Set(selectedHitSmiles);
    return all.filter((h) => set.has(h.canonical_smiles));
  }, [screenRes?.hits, selectedHitSmiles]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const handleSaveHits = async (hitsToSave: WideNetScreenHit[]) => {
    if (!screenRes || hitsToSave.length === 0) return;
    setSavingHits(true);
    setSaveMsg(null);
    try {
      let targetProjectId: number;
      let targetProjectName: string;
      if (activeProject) {
        targetProjectId = activeProject.id;
        targetProjectName = activeProject.name;
      } else {
        const proj = await mollabApi.createProject({
          name: `${screenRes.run_name.slice(0, 38)} (${new Date().toISOString().slice(11, 16)})`,
          target_name: domainProfile,
          description: `Wide-Net ${screenRes.domain_profile} hits (${hitsToSave.length} compounds)`,
        });
        targetProjectId = proj.id;
        targetProjectName = proj.name;
      }
      let count = 0;
      for (const h of hitsToSave.slice(0, 30)) {
        await mollabApi.saveCompound({
          project_id: targetProjectId,
          name: h.name.slice(0, 48),
          smiles: h.canonical_smiles,
          notes: `Score=${h.composite_score} · ${h.source}${h.moa_code ? ` · ${h.moa_code}` : ""}${h.agro ? ` · ${h.agro.mobility_class}` : ""}`,
          tags: [domainProfile, "wide-net", ...(h.moa_code ? [h.moa_code] : [])],
          include_admet: true,
        });
        count++;
      }
      onLibraryChanged();
      setSaveMsg(`Saved ${count} hits to Project '${targetProjectName}'.`);
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : "Could not save hits.");
    } finally {
      setSavingHits(false);
    }
  };

  const handleDownloadCsv = (rowsToExport: WideNetScreenHit[]) => {
    if (rowsToExport.length === 0) return;
    const headers = [
      "Rank",
      "Name",
      "Source",
      "SMILES",
      "Composite_Score",
      "Domain_Score",
      "Core_Cluster",
      "MoA_Code",
      "MoA_Nearest_Active",
      "MoA_Sim",
      "Novel_MoA",
      "Bee_Risk",
      "EPA_Aq_Risk",
      "Min_Aq_mg_L",
      "EU_Reg_Flag",
      "DTXSID",
      "MW",
      "cLogP",
      "TPSA",
      "QED",
      "SA_Score",
      "3D_USRCAT",
      "Pred_pChEMBL",
    ];
    const lines = [headers.join(",")];
    for (const h of rowsToExport) {
      lines.push(
        [
          h.rank,
          `"${h.name.replace(/"/g, '""')}"`,
          `"${h.source.replace(/"/g, '""')}"`,
          `"${h.canonical_smiles}"`,
          h.composite_score,
          h.domain_score,
          `"${h.scaffold_cluster ?? ""}"`,
          `"${h.moa_code ?? ""}"`,
          `"${(h.moa_nearest_active ?? "").replace(/"/g, '""')}"`,
          h.moa_similarity ?? "",
          h.novel_moa_flag ? "true" : "false",
          `"${h.bee_tox_risk ?? ""}"`,
          `"${h.aquatic_ecotox_level ?? ""}"`,
          h.min_aquatic_mg_l ?? "",
          `"${(h.regulatory_flag ?? "").replace(/"/g, '""')}"`,
          `"${h.dtxsid ?? ""}"`,
          h.mw,
          h.clogp,
          h.tpsa,
          h.qed,
          h.sa_score,
          h.usrcat_sim ?? "",
          h.predicted_pchembl ?? "",
        ].join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mollab_discovery_hits.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleDoc2molId = (id: number, list: number[], setList: (next: number[]) => void) => {
    if (list.includes(id)) {
      setList(list.filter((x) => x !== id));
    } else {
      setList([...list, id]);
    }
  };

  const isAgro = domainProfile.startsWith("agro_");
  const prevIsAgroRef = useRef(isAgro);

  useEffect(() => {
    if (prevIsAgroRef.current !== isAgro) {
      prevIsAgroRef.current = isAgro;
      setActiveMissionPreset(null);
      setSelectedMoaCode("");
      setMoaGroupCode("");
      setPruneInPlantaBottlenecks(false);
      setPrunePmtVpvm(false);
      setPruneTfaTriazole(false);
      setPruneEuNonApprovable(false);
      setPruneEcotoxHazards(false);
      setPruneHighHerg(false);
      setPruneHighDiliAmes(false);
      setRequireCnsMpo4(false);
      setPruneEmaEraRisk(false);
      if (!isAgro) setIncludeLocalAgroPool(false);
    }
  }, [isAgro]);

  const applyMissionPreset = (preset: MissionPresetId) => {
    setActiveMissionPreset(preset);
    const domainSeeds = isAgro
      ? EXAMPLE_AGRO_ACTIVES.filter((a) => a.domainProfile === domainProfile)
          .slice(0, 3)
          .map((a) => a.smiles)
      : EXAMPLE_DRUGS.slice(0, 3).map((d) => d.smiles);
    const seedList = activeSmiles ? [activeSmiles, ...domainSeeds.filter((s) => s !== activeSmiles)] : domainSeeds;

    if (preset === "oral_leads") {
      setIncludeStarter(true);
      setIncludeLocalAgroPool(false);
      setBricsSeedsText(seedList.slice(0, 3).join("\n"));
      if (activeSmiles) setReferenceSmiles(activeSmiles);
      setUse3dUsrcat(true);
      setRewardScaffoldHops(false);
      setPruneHighAlerts(true);
      setStrictAlertSuites(false);
      setRunAdmet(true);
      setMaxPerScaffold(3);
      return;
    }

    if (preset === "cns_bbb") {
      setIncludeStarter(true);
      setIncludeLocalAgroPool(false);
      setBricsSeedsText(seedList.slice(0, 3).join("\n"));
      if (activeSmiles) setReferenceSmiles(activeSmiles);
      setUse3dUsrcat(true);
      setRewardScaffoldHops(true);
      setPruneHighAlerts(true);
      setStrictAlertSuites(true);
      setRequireCnsMpo4(true);
      setRunAdmet(true);
      setMaxPerScaffold(2);
      return;
    }

    if (preset === "oncology_bro5") {
      setIncludeStarter(true);
      setIncludeLocalAgroPool(false);
      setBricsSeedsText(seedList.slice(0, 3).join("\n"));
      if (activeSmiles) setReferenceSmiles(activeSmiles);
      setUse3dUsrcat(true);
      setRewardScaffoldHops(true);
      setPruneHighAlerts(false);
      setStrictAlertSuites(false);
      setRunAdmet(true);
      setMaxPerScaffold(2);
      return;
    }

    if (preset === "clean_admet") {
      setIncludeStarter(true);
      setIncludeLocalAgroPool(false);
      setPruneHighAlerts(true);
      setStrictAlertSuites(true);
      setPruneHighHerg(true);
      setPruneHighDiliAmes(true);
      setPruneEmaEraRisk(true);
      setRunAdmet(true);
      setMaxPerScaffold(3);
      return;
    }

    if (preset === "tsr_hop") {
      setIncludeStarter(true);
      setBricsSeedsText(seedList.slice(0, 3).join("\n"));
      if (activeSmiles) setReferenceSmiles(activeSmiles);
      setUse3dUsrcat(true);
      setRewardScaffoldHops(true);
      setRunAdmet(true);
      setMaxPerScaffold(2);
      if (doc2molRuns.length > 0) {
        setExcludeDoc2molIds((prev) => (prev.length > 0 ? prev : [doc2molRuns[0].id]));
        setFilterPatentOverlaps(true);
      }
      return;
    }

    if (preset === "reg_safe") {
      setIncludeStarter(true);
      setPruneHighAlerts(true);
      setPruneEcotoxHazards(true);
      setPrunePmtVpvm(true);
      setPruneTfaTriazole(true);
      setPruneEuNonApprovable(true);
      setRunAdmet(true);
      setMaxPerScaffold(3);
      return;
    }

    if (preset === "in_planta") {
      setIncludeStarter(true);
      setIncludeLocalAgroPool(true);
      setBricsSeedsText(seedList.slice(0, 3).join("\n"));
      if (activeSmiles) setReferenceSmiles(activeSmiles);
      setUse3dUsrcat(true);
      setRunAdmet(true);
      setPruneHighAlerts(true);
      setPruneEcotoxHazards(true);
      setPrunePmtVpvm(true);
      setPruneInPlantaBottlenecks(true);
      setMaxPerScaffold(3);
      return;
    }

    if (preset === "diversity") {
      setIncludeStarter(true);
      setIncludeLocalAgroPool(true);
      if (customDatasets.length > 0 && selectedCustomDatasetIds.length === 0) {
        setSelectedCustomDatasetIds([customDatasets[0].id]);
      }
      setMaxPerScaffold(2);
      setPruneHighAlerts(true);
      setRunAdmet(true);
      return;
    }

    // qsar_series
    setIncludeStarter(true);
    setBricsSeedsText(seedList.slice(0, 3).join("\n"));
    if (qsarModels.length > 0) {
      if (selectedQsarId === "") setSelectedQsarId(qsarModels[0].id);
      setRankingMode("active_learning");
      setAlStrategy("balanced");
    }
    setRunAdmet(true);
    setPruneHighAlerts(true);
    setMaxPerScaffold(0);
  };

  const resetFunnelDraft = () => {
    setActiveMissionPreset(null);
    setIncludeStarter(true);
    setIncludeLocalAgroPool(false);
    setIncludeActiveProject(false);
    setIncludeWorkingSet(false);
    setSelectedCustomDatasetIds([]);
    setCustomMwMin("");
    setCustomMwMax("");
    setCustomClogpMin("");
    setCustomClogpMax("");
    setCustomTpsaMax("");
    setRequiredSmarts("");
    setBricsSeedsText("");
    setPublicQuery("");
    setIncludeChemblHarvest(false);
    setRawSmilesText("");
    setExcludeDoc2molIds([]);
    setFilterPatentOverlaps(false);
    setPruneHighAlerts(false);
    setPruneEcotoxHazards(false);
    setPrunePmtVpvm(false);
    setPruneTfaTriazole(false);
    setPruneEuNonApprovable(false);
    setPruneInPlantaBottlenecks(false);
    setPruneHighHerg(false);
    setPruneHighDiliAmes(false);
    setRequireCnsMpo4(false);
    setPruneEmaEraRisk(false);
    setRankingMode("composite");
    setAlStrategy("balanced");
    setStrictAlertSuites(false);
    setMaxPerScaffold(0);
    setUse3dUsrcat(true);
    setRewardScaffoldHops(false);
    setRunAdmet(true);
    setMoaGroupCode("");
    setSelectedMoaCode("");
    setReferenceSmiles("");
  };

  const bricsCount = bricsSeedsText.trim() ? bricsMax : 0;
  const rawCount = rawSmilesText.trim()
    ? rawSmilesText
        .trim()
        .split(/\r?\n/)
        .filter((l) => l.trim()).length
    : 0;
  const estimatedCandidates =
    (includeStarter ? 30 : 0) +
    (isAgro && includeLocalAgroPool ? 250 : 0) +
    (includeActiveProject && activeProject ? activeProject.compound_count : 0) +
    (includeWorkingSet ? workingSet.length : 0) +
    selectedCustomDatasetIds.length * customDatasetLimit +
    bricsCount +
    rawCount +
    (libraryFile ? 50 : 0) +
    (publicQuery.trim() ? 60 : 0);

  const activeGatesCount = [
    Boolean(requiredSmarts.trim()),
    filterPatentOverlaps || excludeDoc2molIds.length > 0,
    pruneHighAlerts,
    isAgro && pruneEcotoxHazards,
    isAgro && prunePmtVpvm,
    isAgro && pruneTfaTriazole,
    isAgro && pruneEuNonApprovable,
    isAgro && pruneInPlantaBottlenecks,
    !isAgro && pruneHighHerg,
    !isAgro && pruneHighDiliAmes,
    !isAgro && requireCnsMpo4,
    !isAgro && pruneEmaEraRisk,
    strictAlertSuites,
  ].filter(Boolean).length;

  const selectedQsarObj =
    selectedQsarId !== "" ? qsarModels.find((m) => m.id === Number(selectedQsarId)) : undefined;

  const validDoc2molRuns = useMemo(
    () => doc2molRuns.filter((d) => (d.validated_count ?? 0) > 0),
    [doc2molRuns]
  );
  const hiddenDoc2molCount = doc2molRuns.length - validDoc2molRuns.length;

  const DOMAIN_DISPLAY_LABELS: Record<DomainProfileId, string> = {
    agro_herbicide: "Crop · Herbicide",
    agro_fungicide: "Crop · Fungicide",
    agro_insecticide: "Crop · Insecticide",
    pharma: "Pharma · Oral Drugs",
    pharma_cns: "Pharma · CNS / Brain",
    pharma_oncology: "Pharma · Oncology / Kinase",
  };
  const domainLabel = DOMAIN_DISPLAY_LABELS[domainProfile] ?? domainProfile;

  const blueprintSources: BlueprintSourceItem[] = [];
  if (includeStarter) {
    blueprintSources.push({
      id: "starter",
      label: isAgro ? "Agro Starter Pool" : "Pharma Starter Pool",
      detail: isAgro ? "30" : "30 Oral/CNS/Onc/AMR",
      onRemove: () => setIncludeStarter(false),
    });
  }
  if (isAgro && includeLocalAgroPool) {
    blueprintSources.push({
      id: "local_agro",
      label: "Local Agro Pool",
      detail: "~250 MoA/ApisTox/EFSA",
      onRemove: () => setIncludeLocalAgroPool(false),
    });
  }
  if (includeActiveProject && activeProject) {
    blueprintSources.push({
      id: "active_project",
      label: `Project: ${activeProject.name}`,
      detail: `${activeProject.compound_count}`,
      onRemove: () => setIncludeActiveProject(false),
    });
  }
  if (includeWorkingSet && workingSet.length > 0) {
    blueprintSources.push({
      id: "working_set",
      label: "Working Set",
      detail: `${workingSet.length}`,
      onRemove: () => setIncludeWorkingSet(false),
    });
  }
  for (const dsId of selectedCustomDatasetIds) {
    const ds = customDatasets.find((d) => d.id === dsId);
    if (!ds) continue;
    const filters = [
      customMwMin || customMwMax ? `MW ${customMwMin || "0"}–${customMwMax || "∞"}` : "",
      customClogpMin || customClogpMax ? `LogP ${customClogpMin || "-∞"}–${customClogpMax || "∞"}` : "",
      customTpsaMax ? `TPSA≤${customTpsaMax}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    blueprintSources.push({
      id: `ds_${dsId}`,
      label: shortDatasetLabel(ds.name),
      detail: filters ? `cap ${customDatasetLimit} · ${filters}` : `cap ${customDatasetLimit}`,
      onRemove: () => setSelectedCustomDatasetIds((prev) => prev.filter((id) => id !== dsId)),
    });
  }
  if (bricsSeedsText.trim()) {
    blueprintSources.push({
      id: "brics",
      label: "BRICS Scaffold Hops",
      detail: `up to ${bricsMax}`,
      onRemove: () => setBricsSeedsText(""),
    });
  }
  if (libraryFile) {
    blueprintSources.push({
      id: "file",
      label: `File: ${libraryFile.name}`,
      onRemove: () => setLibraryFile(null),
    });
  }
  if (publicQuery.trim()) {
    blueprintSources.push({
      id: "chembl",
      label: `ChEMBL: "${publicQuery.trim()}"`,
      detail: "up to 60",
      onRemove: () => setPublicQuery(""),
    });
  }
  if (rawSmilesText.trim()) {
    blueprintSources.push({
      id: "raw_smiles",
      label: "Pasted SMILES",
      detail: `${rawCount}`,
      onRemove: () => setRawSmilesText(""),
    });
  }
  if (moaGroupCode.trim()) {
    blueprintSources.push({
      id: "moa_grp",
      label: `MoA Target: ${moaGroupCode.trim()}`,
      onRemove: () => {
        setMoaGroupCode("");
        setSelectedMoaCode("");
      },
    });
  }

  const blueprintGates: BlueprintGateItem[] = [];
  if (requiredSmarts.trim()) {
    blueprintGates.push({
      id: "req_smarts",
      label: `Must match SMARTS: ${requiredSmarts.trim()}`,
      tone: "cyan",
      onRemove: () => setRequiredSmarts(""),
    });
  }
  if (filterPatentOverlaps || excludeDoc2molIds.length > 0) {
    blueprintGates.push({
      id: "fto",
      label: `Drop Patent Overlaps > ${patentCutoff} (${excludeDoc2molIds.length} doc${excludeDoc2molIds.length === 1 ? "" : "s"})`,
      tone: "amber",
      onRemove: () => {
        setFilterPatentOverlaps(false);
        setExcludeDoc2molIds([]);
      },
    });
  }
  if (pruneHighAlerts) {
    blueprintGates.push({
      id: "high_alerts",
      label: "No High-Severity Alerts",
      tone: "rose",
      onRemove: () => setPruneHighAlerts(false),
    });
  }
  if (strictAlertSuites) {
    blueprintGates.push({
      id: "strict_suites",
      label: "Strict NIH + ChEMBL Suites",
      tone: "rose",
      onRemove: () => setStrictAlertSuites(false),
    });
  }
  if (isAgro) {
    if (pruneEcotoxHazards) {
      blueprintGates.push({ id: "ecotox", label: "No High Bee / Aquatic / EU Ban", tone: "amber", onRemove: () => setPruneEcotoxHazards(false) });
    }
    if (prunePmtVpvm) {
      blueprintGates.push({ id: "pmt", label: "No CLP PMT / vPvM", tone: "emerald", onRemove: () => setPrunePmtVpvm(false) });
    }
    if (pruneTfaTriazole) {
      blueprintGates.push({ id: "tfa", label: "No -CF3 / Triazole Precursors", tone: "emerald", onRemove: () => setPruneTfaTriazole(false) });
    }
    if (pruneEuNonApprovable) {
      blueprintGates.push({ id: "eu_na", label: "No EU Not Approvable", tone: "emerald", onRemove: () => setPruneEuNonApprovable(false) });
    }
    if (pruneInPlantaBottlenecks) {
      blueprintGates.push({ id: "in_planta", label: "No Severe In Planta Bottlenecks", tone: "cyan", onRemove: () => setPruneInPlantaBottlenecks(false) });
    }
  } else {
    if (pruneHighHerg) {
      blueprintGates.push({ id: "herg", label: "hERG ≤ 0.50", tone: "rose", onRemove: () => setPruneHighHerg(false) });
    }
    if (pruneHighDiliAmes) {
      blueprintGates.push({ id: "dili_ames", label: "DILI / AMES ≤ 0.50", tone: "amber", onRemove: () => setPruneHighDiliAmes(false) });
    }
    if (requireCnsMpo4) {
      blueprintGates.push({ id: "cns_mpo", label: "CNS MPO ≥ 4.0", tone: "cyan", onRemove: () => setRequireCnsMpo4(false) });
    }
    if (pruneEmaEraRisk) {
      blueprintGates.push({ id: "ema_era", label: "No EMA ERA PBT / Aquatic Risk", tone: "emerald", onRemove: () => setPruneEmaEraRisk(false) });
    }
  }

  const blueprintRanking: BlueprintRankingItem[] = [
    {
      id: "anchor",
      label: moaGroupCode.trim()
        ? `Anchor: ${moaGroupCode.trim()} ensemble`
        : referenceSmiles.trim()
        ? activeSmiles && referenceSmiles.trim() === activeSmiles.trim()
          ? `Anchor: ${activeName || "Active"}`
          : "Anchor: Custom SMILES"
        : "Anchor: Broad (no single ref)",
      tone: referenceSmiles.trim() || moaGroupCode.trim() ? "cyan" : "slate",
    },
    {
      id: "mode",
      label:
        rankingMode === "active_learning" && selectedQsarObj
          ? `Active Learning · ${alStrategy}`
          : "Composite MPO Ranking",
      tone: rankingMode === "active_learning" && selectedQsarObj ? "violet" : "emerald",
    },
    {
      id: "shape",
      label: use3dUsrcat
        ? rewardScaffoldHops
          ? "3D Shape + Hop-Boost"
          : "3D Shape (USRCAT)"
        : "2D Similarity",
      tone: "cyan",
    },
  ];
  if (selectedQsarObj) {
    blueprintRanking.push({
      id: "qsar",
      label: `QSAR: ${selectedQsarObj.name}`,
      tone: "violet",
    });
  }
  if (runAdmet) {
    blueprintRanking.push({ id: "admet", label: "GPU ADMET-AI", tone: "cyan" });
  }
  if (enrichCtxTopHits && !IS_STANDALONE) {
    blueprintRanking.push({ id: "epa_ctx", label: "Top-15 EPA CTX", tone: "emerald" });
  }
  blueprintRanking.push({
    id: "div",
    label: maxPerScaffold > 0 ? `Max ${maxPerScaffold} per core` : "No scaffold cap",
    tone: "slate",
  });
  blueprintRanking.push({ id: "topn", label: `Top ${topN} hits`, tone: "emerald" });

  const blueprintRawParams: Record<string, string | number | boolean | null> = {
    domain_profile: domainProfile,
    include_starter_library: includeStarter,
    include_local_agro_pool: isAgro ? includeLocalAgroPool : false,
    source_project_id: includeActiveProject && activeProject ? activeProject.id : null,
    working_set_count: includeWorkingSet ? workingSet.length : null,
    custom_dataset_ids: selectedCustomDatasetIds.join(",") || null,
    custom_dataset_limit: selectedCustomDatasetIds.length > 0 ? customDatasetLimit : null,
    custom_mw_min: customMwMin || null,
    custom_mw_max: customMwMax || null,
    custom_clogp_min: customClogpMin || null,
    custom_clogp_max: customClogpMax || null,
    custom_tpsa_max: customTpsaMax || null,
    required_smarts: requiredSmarts.trim() || null,
    brics_max_generated: bricsSeedsText.trim() ? bricsMax : null,
    public_query: publicQuery.trim() || null,
    reference_smiles: referenceSmiles.trim() ? referenceSmiles.trim().slice(0, 24) : null,
    moa_group_code: moaGroupCode.trim() || null,
    use_3d_usrcat: use3dUsrcat,
    reward_scaffold_hops: rewardScaffoldHops,
    filter_patent_overlaps: filterPatentOverlaps,
    patent_tanimoto_cutoff: filterPatentOverlaps ? patentCutoff : null,
    exclude_doc2mol_ids: excludeDoc2molIds.join(",") || null,
    prune_high_alerts: pruneHighAlerts,
    prune_ecotox_hazards: isAgro ? pruneEcotoxHazards : false,
    prune_pmt_vpvm: isAgro ? prunePmtVpvm : false,
    prune_tfa_triazole: isAgro ? pruneTfaTriazole : false,
    prune_eu_non_approvable: isAgro ? pruneEuNonApprovable : false,
    prune_in_planta_bottlenecks: isAgro ? pruneInPlantaBottlenecks : false,
    prune_high_herg: !isAgro ? pruneHighHerg : false,
    prune_high_dili_ames: !isAgro ? pruneHighDiliAmes : false,
    require_cns_mpo_4: !isAgro ? requireCnsMpo4 : false,
    prune_ema_era_risk: !isAgro ? pruneEmaEraRisk : false,
    qsar_model_id: selectedQsarId === "" ? null : Number(selectedQsarId),
    ranking_mode: rankingMode,
    al_strategy: rankingMode === "active_learning" ? alStrategy : null,
    run_admet: runAdmet,
    enrich_ctx_top_hits: enrichCtxTopHits && !IS_STANDALONE,
    max_per_scaffold: maxPerScaffold > 0 ? maxPerScaffold : null,
    top_n: topN,
  };

  const hasAdvancedSourceValues = Boolean(
    libraryFile || publicQuery.trim() || rawSmilesText.trim()
  );

  return (
    <div className="space-y-4 text-xs">
      {/* Alpha Navigation Tabs + Dual-Audience Toggle */}
      <PageTabBar
        ariaLabel="Wide-net hit discovery views"
        activeId={showFunnelConfig ? "screen" : "results"}
        onChange={(id) => {
          if (id === "screen") {
            setShowFunnelConfig(true);
          } else {
            setShowFunnelConfig(false);
            if (!screenRes && runs.length > 0) {
              void handleLoadRun(runs[0].id);
            }
          }
        }}
        tabs={[
          {
            id: "screen",
            label: "Screen Builder",
            icon: <Radar className="w-3.5 h-3.5" />,
          },
          {
            id: "results",
            label: "Campaign Results",
            icon: <Layers className="w-3.5 h-3.5" />,
            badge: screenRes?.hits?.length ?? (runs.length > 0 ? runs.length : null),
            dot: screenRes || runs.length > 0 ? "emerald" : null,
          },
        ]}
        rightSlot={
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-[#0d1424] border border-slate-800 p-0.5 text-[11px] mb-1">
            {(
              [
                { id: "dual", label: "Dual View" },
                { id: "plain", label: "Plain English" },
                { id: "chemist", label: "Chemist Detail" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setAudience(m.id)}
                className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                  audience === m.id
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        }
      />

      {/* MAIN WIDE-NET DISCOVERY FUNNEL */}
      <section className="space-y-4">
        {showFunnelConfig && (
        <div
          data-tour="discovery-funnel"
          className={`bg-[#0d1424] rounded-xl p-4 space-y-3.5 border transition-colors ${
            isAgro ? "border-emerald-500/30" : "border-violet-500/35"
          }`}
        >
          <div
            className={`-mx-4 -mt-4 px-4 py-3 rounded-t-xl border-b flex flex-wrap items-center justify-between gap-2 transition-colors ${
              isAgro
                ? "bg-gradient-to-r from-emerald-500/15 via-slate-900/80 to-cyan-500/10 border-emerald-500/25"
                : "bg-gradient-to-r from-violet-500/18 via-slate-900/80 to-cyan-500/10 border-violet-500/30"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`p-1.5 rounded-lg border shrink-0 ${
                  isAgro
                    ? "bg-emerald-500/15 border-emerald-400/40"
                    : "bg-violet-500/15 border-violet-400/40"
                }`}
              >
                <Radar className={`w-4 h-4 ${isAgro ? "text-emerald-300" : "text-violet-300"}`} />
              </span>
              <h2 className="text-[15px] font-bold tracking-tight text-white">
                Wide-Net Hit Discovery Funnel
              </h2>
              <InfoTooltip term="admet_physchem" showIcon>
                <span className="text-[11px] text-slate-400">
                  {audience === "plain"
                    ? "Generates & screens candidate molecules through safety, patent, and 3D shape gates."
                    : "Ingest pools + BRICS hops -> Patent/SMARTS/Safety Gates -> 3D USRCAT + QSAR / Active Learning + GPU ADMET-AI"}
                </span>
              </InfoTooltip>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAdvancedControls((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold text-[11px] transition ${
                  showAdvancedControls
                    ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-100"
                    : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {showAdvancedControls ? "Simple View" : "Advanced Controls"}
              </button>
              {(screenRes || runs.length > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setShowFunnelConfig(false);
                    if (!screenRes && runs.length > 0) {
                      void handleLoadRun(runs[0].id);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold text-[11px] transition"
                >
                  <Layers className="w-3.5 h-3.5 text-emerald-400" />
                  View Results
                </button>
              )}
            </div>
          </div>

          {/* Prominent Crop Protection / Human Pharma Track Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-900/65 border border-slate-800 rounded-xl px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex rounded-lg bg-slate-950 border border-slate-700 p-0.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => {
                    if (!isAgro) onChangeDomainProfile?.("agro_herbicide");
                  }}
                  className={`px-3 py-1.5 rounded-md font-bold transition ${
                    isAgro
                      ? "bg-emerald-500/25 text-emerald-100 border border-emerald-400/60 shadow-sm"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  Crop Protection
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isAgro) onChangeDomainProfile?.("pharma");
                  }}
                  className={`px-3 py-1.5 rounded-md font-bold transition ${
                    !isAgro
                      ? "bg-violet-500/25 text-violet-100 border border-violet-400/60 shadow-sm"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  Human Pharma
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                {(isAgro
                  ? [
                      { id: "agro_herbicide" as DomainProfileId, label: "Herbicide" },
                      { id: "agro_fungicide" as DomainProfileId, label: "Fungicide" },
                      { id: "agro_insecticide" as DomainProfileId, label: "Insecticide" },
                    ]
                  : [
                      { id: "pharma" as DomainProfileId, label: "Oral Drugs" },
                      { id: "pharma_cns" as DomainProfileId, label: "CNS / Brain" },
                      { id: "pharma_oncology" as DomainProfileId, label: "Oncology / Kinase" },
                    ]
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onChangeDomainProfile?.(sub.id)}
                    className={`px-2.5 py-1 rounded-full border font-semibold transition ${
                      domainProfile === sub.id
                        ? isAgro
                          ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-200"
                          : "bg-violet-500/20 border-violet-400/55 text-violet-200"
                        : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>
            {audience !== "chemist" && (
              <span className="text-[10.5px] text-slate-400">
                Switch between Crop Protection &amp; Human Pharma anytime — pools, targets &amp; safety gates adapt automatically.
              </span>
            )}
          </div>

          {/* 1-Click Chemist Mission Presets */}
          <div className="bg-slate-900/55 border border-slate-800 rounded-lg px-3 py-2 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 mr-1">
                  Mission Presets:
                </span>
                {(isAgro
                  ? (["tsr_hop", "reg_safe", "in_planta", "diversity", "qsar_series"] as MissionPresetId[])
                  : (["oral_leads", "cns_bbb", "oncology_bro5", "clean_admet", "qsar_series"] as MissionPresetId[])
                ).map((presetId) => {
                  const meta = isAgro
                    ? MISSION_PRESET_INFO[presetId as AgroMissionPreset]
                    : PHARMA_MISSION_PRESET_INFO[presetId as PharmaMissionPreset];
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => applyMissionPreset(presetId)}
                      title={meta.plain}
                      className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold transition ${
                        activeMissionPreset === presetId
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-100"
                          : "bg-slate-950/80 hover:bg-slate-800 border-slate-700 text-slate-300"
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={resetFunnelDraft}
                className="text-[10.5px] text-slate-400 hover:text-slate-200 underline-offset-2 hover:underline"
              >
                Reset Defaults
              </button>
            </div>
            {audience !== "chemist" && activeMissionPreset && (() => {
              const activeMeta = isAgro
                ? MISSION_PRESET_INFO[activeMissionPreset as AgroMissionPreset]
                : PHARMA_MISSION_PRESET_INFO[activeMissionPreset as PharmaMissionPreset];
              return activeMeta ? (
                <div className="text-[11px] text-emerald-200/90">
                  <strong>{activeMeta.label}:</strong> {activeMeta.plain}
                </div>
              ) : null;
            })()}
          </div>

          {!isAgro && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-cyan-300 mr-1">Pharma Target Focus:</span>
                  {PHARMA_TARGET_PRESETS.map((tgt) => {
                    const sel = selectedMoaCode === tgt.code;
                    return (
                      <button
                        key={tgt.code}
                        type="button"
                        onClick={() => {
                          setSelectedMoaCode(sel ? "" : tgt.code);
                          setReferenceSmiles(sel ? "" : tgt.smiles);
                        }}
                        className={`px-2 py-0.5 rounded border transition font-medium ${
                          sel
                            ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-200"
                            : "bg-slate-950 border-slate-800 text-slate-300 hover:border-cyan-500/40"
                        }`}
                      >
                        {tgt.target} · {tgt.code}
                      </button>
                    );
                  })}
                </div>
              </div>
              {selectedMoaCode && (
                <div className="text-[10.5px] text-cyan-200/90">
                  <strong>
                    {PHARMA_TARGET_PRESETS.find((t) => t.code === selectedMoaCode)?.target} (
                    {selectedMoaCode}) Context:
                  </strong>{" "}
                  {PHARMA_TARGET_PRESETS.find((t) => t.code === selectedMoaCode)?.tip}
                </div>
              )}
            </div>
          )}

          {isAgro && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2.5 space-y-2">
              {moaGroups.length > 0 ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span className="font-semibold text-emerald-300 mr-1">
                        MoA Catalog ({filteredMoaGroups.length}{" "}
                        {moaSystemFilter === "ALL" ? "groups" : `${moaSystemFilter} groups`}):
                      </span>
                      {(["ALL", "HRAC", "FRAC", "IRAC"] as const).map((sys) => (
                        <button
                          key={sys}
                          type="button"
                          onClick={() => {
                            setMoaSystemFilter(sys);
                            if (sys !== "ALL" && activeMoaGroup && activeMoaGroup.system !== sys) {
                              setMoaGroupCode("");
                              setReferenceSmiles("");
                            }
                          }}
                          className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                            moaSystemFilter === sys
                              ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                              : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {sys}
                        </button>
                      ))}
                    </div>
                    <select
                      value={moaGroupCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        setMoaGroupCode(code);
                        if (!code) {
                          setReferenceSmiles("");
                          return;
                        }
                        const grp = moaGroups.find((g) => g.code_display === code);
                        setReferenceSmiles(grp?.sample_actives[0]?.canonical_smiles ?? "");
                      }}
                      className="flex-1 min-w-[240px] max-w-md px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 text-[11px]"
                    >
                      <option value="">
                        {moaSystemFilter === "ALL"
                          ? `Select HRAC / FRAC / IRAC Target Group (${filteredMoaGroups.length})...`
                          : `Select ${moaSystemFilter} Target Group (${filteredMoaGroups.length})...`}
                      </option>
                      {filteredMoaGroups.map((g) => (
                        <option key={g.code_display} value={g.code_display}>
                          {g.code_display} — {g.moa_label.slice(0, 55)} ({g.linked_count}/{g.active_count} SMILES)
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeMoaGroup && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-2 space-y-1.5 text-[10.5px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-slate-200">
                          <strong className="text-emerald-300">{activeMoaGroup.code_display}:</strong>{" "}
                          {activeMoaGroup.moa_label}
                        </div>
                        {activeMoaGroup.resistance_risk && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[9.5px] font-semibold">
                            Risk: {activeMoaGroup.resistance_risk}
                          </span>
                        )}
                      </div>
                      {activeMoaGroup.tsr_note && (
                        <div className="text-amber-200/90">
                          <strong>TSR Context:</strong> {activeMoaGroup.tsr_note}
                        </div>
                      )}
                      {activeMoaGroup.sample_actives.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const smis = activeMoaGroup.sample_actives.map((s) => s.canonical_smiles);
                              setBricsSeedsText(smis.slice(0, 5).join("\n"));
                              if (smis[0] && !referenceSmiles) setReferenceSmiles(smis[0]);
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold"
                          >
                            Fill BRICS Seeds ({Math.min(5, activeMoaGroup.sample_actives.length)})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const smis = activeMoaGroup.sample_actives.map((s) => s.canonical_smiles);
                              setExcludeSmilesText(smis.join("\n"));
                              setFilterPatentOverlaps(true);
                            }}
                            className="px-2 py-0.5 rounded bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[10px] font-semibold"
                          >
                            Exclude Known Group Actives
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-emerald-300 mr-1">Crop MoA Focus:</span>
                      {AGRO_MOA_PRESETS.map((moa) => {
                        const sel = selectedMoaCode === moa.code;
                        return (
                          <button
                            key={moa.code}
                            type="button"
                            onClick={() => {
                              setSelectedMoaCode(sel ? "" : moa.code);
                              setMoaGroupCode(sel ? "" : moa.code);
                              if (sel) {
                                setReferenceSmiles("");
                              } else if (moa.smiles) {
                                setReferenceSmiles(moa.smiles);
                              }
                            }}
                            className={`px-2 py-0.5 rounded border transition font-medium ${
                              sel
                                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                                : "bg-slate-950 border-slate-800 text-slate-300 hover:border-emerald-500/40"
                            }`}
                          >
                            {moa.code} · {moa.target}
                          </button>
                        );
                      })}
                    </div>
                    {!IS_STANDALONE && (
                      <a href="#/settings" className="text-[10px] text-cyan-300 hover:underline">
                        Sync full HRAC/FRAC/IRAC in Settings
                      </a>
                    )}
                  </div>
                  {selectedMoaCode && (
                    <div className="text-[10.5px] text-amber-200/90">
                      <strong>{selectedMoaCode} TSR Context:</strong>{" "}
                      {AGRO_MOA_PRESETS.find((m) => m.code === selectedMoaCode)?.tsrTip}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Balanced 3-Stage Screening Funnel: Chemical Space -> Elimination Gates -> Scoring & Diversity */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Stage 1: Chemical Space (Inputs & BRICS Hops) */}
            <div className="lg:col-span-4 bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2.5">
              <div>
                <div className="font-semibold text-cyan-300 uppercase text-[10.5px] tracking-wider">
                  1. Chemical Space (Inputs &amp; Hops)
                </div>
                {audience !== "chemist" && (
                  <p className="text-[10.5px] text-slate-400 mt-0.5">
                    Where candidate molecules &amp; BRICS scaffold variations come from.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeStarter || (isAgro && includeLocalAgroPool)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setIncludeStarter(true);
                      } else {
                        setIncludeStarter(false);
                        setIncludeLocalAgroPool(false);
                      }
                    }}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>{isAgro ? "Built-in & Local Agro Pool" : "Built-in Pharma Starter Pool"}</span>
                </label>
                {isAgro ? (
                  <div
                    title="30 built-in Agro & NP scaffolds + up to 250 balanced MoA / ApisTox / EFSA actives"
                    className="inline-flex items-center rounded-md border border-slate-700 bg-slate-950 p-0.5 text-[10px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIncludeStarter(true);
                        setIncludeLocalAgroPool(false);
                      }}
                      className={`px-2 py-0.5 rounded font-semibold transition ${
                        includeStarter && !includeLocalAgroPool
                          ? "bg-emerald-500/20 text-emerald-200"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      30 Quick
                    </button>
                    <button
                      type="button"
                      disabled={IS_STANDALONE}
                      onClick={() => {
                        setIncludeStarter(true);
                        setIncludeLocalAgroPool(true);
                      }}
                      className={`px-2 py-0.5 rounded font-semibold transition disabled:opacity-40 ${
                        includeLocalAgroPool
                          ? "bg-cyan-500/20 text-cyan-200"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      280 Full (MoA + ApisTox + NP)
                    </button>
                  </div>
                ) : (
                  <span className="px-2 py-0.5 rounded-md border border-violet-500/35 bg-violet-500/15 text-violet-200 text-[10px] font-semibold">
                    30 Oral / CNS / Onc / AMR
                  </span>
                )}
              </div>
              {workingSet.length > 0 && (
                <label className="flex items-center gap-2 text-[11px] text-violet-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeWorkingSet}
                    onChange={(e) => setIncludeWorkingSet(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Include Working Set ({workingSet.length} compounds)</span>
                </label>
              )}
              {activeProject && activeProject.compound_count > 0 && (
                <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeActiveProject}
                    onChange={(e) => setIncludeActiveProject(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>
                    Include Active Project: &ldquo;{activeProject.name}&rdquo; ({activeProject.compound_count} saved)
                  </span>
                </label>
              )}
              {customDatasets.length > 0 && (
                <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-cyan-300 font-semibold uppercase tracking-wider">
                    <span>External / Custom Pools ({customDatasets.length})</span>
                    {showAdvancedControls && (
                      <span className="flex items-center gap-1 font-normal normal-case text-slate-400">
                        Cap:
                        <input
                          type="number"
                          min={10}
                          max={500}
                          value={customDatasetLimit}
                          onChange={(e) => setCustomDatasetLimit(Number(e.target.value) || 150)}
                          className="w-14 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-[10px]"
                        />
                      </span>
                    )}
                  </div>
                  <div className="max-h-24 overflow-y-auto space-y-1">
                    {customDatasets.map((ds) => (
                      <label
                        key={ds.id}
                        className="flex items-center gap-1.5 text-[10.5px] text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedCustomDatasetIds.includes(ds.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedCustomDatasetIds((prev) => Array.from(new Set([...prev, ds.id])));
                            } else {
                              setSelectedCustomDatasetIds((prev) => prev.filter((id) => id !== ds.id));
                            }
                          }}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span className="truncate flex-1">{ds.name}</span>
                        <span className="text-[9.5px] font-mono text-emerald-300 shrink-0">
                          {ds.row_count.toLocaleString()}
                          {ds.doi ? ` · ${ds.doi.replace("10.5281/zenodo.", "zen:")}` : ""}
                        </span>
                      </label>
                    ))}
                  </div>
                  {selectedCustomDatasetIds.length > 0 && (
                    <div className="pt-1.5 mt-1 border-t border-slate-800/80 space-y-1 text-[10px]">
                      <div className="flex items-center justify-between gap-2 text-cyan-200 font-semibold">
                        <span>Pre-Filter (MW / cLogP / TPSA)</span>
                        <span className="flex items-center gap-1 font-normal text-slate-400">
                          Limit
                          <input
                            type="number"
                            min={10}
                            max={500}
                            value={customDatasetLimit}
                            onChange={(e) => setCustomDatasetLimit(Math.min(500, Math.max(10, Number(e.target.value) || 150)))}
                            className="w-12 px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[10px]"
                          />
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        <input type="number" placeholder="MW ≥" value={customMwMin} onChange={(e) => setCustomMwMin(e.target.value)} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono text-[10px]" />
                        <input type="number" placeholder="MW ≤" value={customMwMax} onChange={(e) => setCustomMwMax(e.target.value)} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono text-[10px]" />
                        <input type="number" step="0.5" placeholder="LogP ≥" value={customClogpMin} onChange={(e) => setCustomClogpMin(e.target.value)} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono text-[10px]" />
                        <input type="number" step="0.5" placeholder="LogP ≤" value={customClogpMax} onChange={(e) => setCustomClogpMax(e.target.value)} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono text-[10px]" />
                        <input type="number" placeholder="TPSA ≤" value={customTpsaMax} onChange={(e) => setCustomTpsaMax(e.target.value)} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono text-[10px]" />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Required Core / Warhead SMARTS Include Filter */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-cyan-300 uppercase tracking-wider">
                    Required Core / Warhead SMARTS
                  </span>
                  {requiredSmarts.trim() && (
                    <button
                      type="button"
                      onClick={() => setRequiredSmarts("")}
                      className="text-slate-400 hover:text-slate-200 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={requiredSmarts}
                  onChange={(e) => setRequiredSmarts(e.target.value)}
                  placeholder="Optional SMARTS filter (e.g. S(=O)(=O)N)..."
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-cyan-200 placeholder:text-slate-500"
                />
                <div className="flex flex-wrap gap-1">
                  {(isAgro
                    ? [
                        { label: "Triketone", smarts: "C(=O)C1C(=O)CCCC1=O" },
                        { label: "Sulfonylurea", smarts: "NC(=O)NS(=O)(=O)" },
                        { label: "Carboxamide", smarts: "C(=O)Nc1ccccc1" },
                        { label: "Aryl Acid", smarts: "c[O,C]CC(=O)O" },
                      ]
                    : [
                        { label: "Sulfonamide", smarts: "S(=O)(=O)N" },
                        { label: "Anilinopyrimidine", smarts: "c1nccnc1N" },
                        { label: "Hydroxamate", smarts: "C(=O)NO" },
                        { label: "Piperazine", smarts: "N1CCNCC1" },
                      ]
                  ).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setRequiredSmarts((prev) => (prev === p.smarts ? "" : p.smarts))}
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] transition ${
                        requiredSmarts === p.smarts
                          ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-100 font-semibold"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {moaGroupCode && (
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeChemblHarvest}
                    onChange={(e) => setIncludeChemblHarvest(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>
                    Also Harvest Live ChEMBL Actives{" "}
                    <span className="text-slate-500 text-[10px]">
                      (off = screen only checked pools)
                    </span>
                  </span>
                </label>
              )}

              {/* BRICS Scaffold Hops moved directly into Chemical Space */}
              <div className="bg-slate-950/60 border border-emerald-500/25 rounded-lg p-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold text-emerald-300 uppercase tracking-wider">
                    BRICS Scaffold Hops
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    {activeSmiles && (
                      <button
                        type="button"
                        onClick={() =>
                          setBricsSeedsText((prev) => {
                            const cur = prev.trim() ? prev.trim().split(/\r?\n/) : [];
                            return cur.includes(activeSmiles) ? prev : [activeSmiles, ...cur].join("\n");
                          })
                        }
                        className="text-cyan-300 hover:underline"
                      >
                        + Active
                      </button>
                    )}
                    {workingSet.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setBricsSeedsText(workingSet.slice(0, 6).map((w) => w.smiles).join("\n"))
                        }
                        className="text-violet-300 hover:underline"
                      >
                        + Compare Tray
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const seeds = EXAMPLE_AGRO_ACTIVES.filter((a) =>
                          isAgro ? a.domainProfile === domainProfile : true
                        )
                          .slice(0, 3)
                          .map((a) => a.smiles);
                        if (!seeds.includes(activeSmiles) && activeSmiles) seeds.unshift(activeSmiles);
                        setBricsSeedsText(seeds.join("\n"));
                        if (!referenceSmiles) setReferenceSmiles(seeds[0] || activeSmiles);
                      }}
                      className="text-emerald-300 hover:underline"
                    >
                      Fill {isAgro ? "Agro" : "Active"} Seeds
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={bricsSeedsText}
                  onChange={(e) => setBricsSeedsText(e.target.value)}
                  placeholder="BRICS seed SMILES (recombines fragments into novel cores)..."
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
                />
                {(showAdvancedControls || bricsSeedsText.trim().length > 0) && (
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="text-slate-400">Max BRICS Hops Generated:</span>
                    <input
                      type="number"
                      min={5}
                      max={150}
                      value={bricsMax}
                      onChange={(e) => setBricsMax(Number(e.target.value) || 40)}
                      className="w-16 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                )}
              </div>

              {(showAdvancedControls || hasAdvancedSourceValues) ? (
                <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border border-dashed border-slate-700 hover:border-cyan-500/60 rounded-lg px-2.5 py-1.5 cursor-pointer flex items-center gap-2 text-[11px] text-slate-300"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".sdf,.csv,.tsv,.smi,.txt"
                      onChange={(e) => setLibraryFile(e.target.files?.[0] ?? null)}
                      className="hidden"
                    />
                    <FileUp className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span className="truncate">
                      {libraryFile ? `${libraryFile.name} (${(libraryFile.size / 1024).toFixed(1)} KB)` : "Upload .SDF / .CSV / .SMI library"}
                    </span>
                  </div>
                  <input
                    type="text"
                    value={publicQuery}
                    onChange={(e) => setPublicQuery(e.target.value)}
                    placeholder="ChEMBL Harvest (e.g. HPPD, SDHI, triazole)"
                    className="w-full px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 placeholder:text-slate-500"
                  />
                  <textarea
                    rows={2}
                    value={rawSmilesText}
                    onChange={(e) => setRawSmilesText(e.target.value)}
                    placeholder="Optional extra SMILES lines (SMILES [name])..."
                    className="w-full px-2.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-slate-200"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAdvancedControls(true)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950/60 hover:bg-slate-800/70 border border-dashed border-slate-700 text-[10.5px] text-slate-400 hover:text-cyan-200 text-left transition"
                >
                  + Upload .SDF/.CSV, ChEMBL Harvest, or Extra SMILES...
                </button>
              )}
            </div>

            {/* Stage 2: Elimination Gates (FTO Patent Filter + Safety & Reg Gates) */}
            <div className="lg:col-span-4 bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-300 uppercase text-[10.5px] tracking-wider inline-flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    2. Elimination Gates (FTO &amp; Safety)
                  </span>
                {isAgro ? (
                  <button
                    type="button"
                    onClick={() => {
                      const nextAll = !(
                        pruneHighAlerts &&
                        pruneEcotoxHazards &&
                        prunePmtVpvm &&
                        pruneTfaTriazole &&
                        pruneEuNonApprovable &&
                        pruneInPlantaBottlenecks
                      );
                      setPruneHighAlerts(nextAll);
                      setPruneEcotoxHazards(nextAll);
                      setPrunePmtVpvm(nextAll);
                      setPruneTfaTriazole(nextAll);
                      setPruneEuNonApprovable(nextAll);
                      setPruneInPlantaBottlenecks(nextAll);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
                  >
                    All Reg-Safe
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const nextAll = !(pruneHighAlerts && pruneHighHerg && pruneHighDiliAmes && pruneEmaEraRisk);
                      setPruneHighAlerts(nextAll);
                      setPruneHighHerg(nextAll);
                      setPruneHighDiliAmes(nextAll);
                      setPruneEmaEraRisk(nextAll);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
                  >
                    All Clean Pharma
                  </button>
                )}
              </div>
              {audience !== "chemist" && (
                <p className="text-[10.5px] text-slate-400 mt-0.5">
                  Safety, patent freedom-to-operate, &amp; regulatory knock-outs.
                </p>
              )}
            </div>

              {customAlertActiveCount > 0 && (
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/35 text-[10px] text-cyan-200 font-semibold">
                  <span>Custom SMARTS: {customAlertActiveCount} active</span>
                </div>
              )}

              {validDoc2molRuns.length > 0 && (
                <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                    <span>Freedom-to-Operate (Doc2Mol Patents)</span>
                    {hiddenDoc2molCount > 0 && (
                      <span className="font-normal normal-case text-slate-500">
                        {hiddenDoc2molCount} empty hidden
                      </span>
                    )}
                  </div>
                  <div className="max-h-20 overflow-y-auto space-y-0.5">
                    {validDoc2molRuns.map((d) => (
                      <label key={d.id} className="flex items-center justify-between gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={excludeDoc2molIds.includes(d.id)}
                            onChange={() => toggleDoc2molId(d.id, excludeDoc2molIds, setExcludeDoc2molIds)}
                            className="rounded border-slate-700 bg-slate-950 shrink-0"
                          />
                          <span className="truncate">{d.document_title}</span>
                        </span>
                        <span className="font-mono text-[9.5px] text-cyan-300 shrink-0">
                          {d.validated_count} mols
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filterPatentOverlaps}
                    onChange={(e) => setFilterPatentOverlaps(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>
                    {filterPatentOverlaps || showAdvancedControls
                      ? "Drop Patent Overlaps >"
                      : `Drop Patent Overlaps (Tanimoto > ${patentCutoff})`}
                  </span>
                </label>
                {(filterPatentOverlaps || showAdvancedControls) && (
                  <input
                    type="number"
                    step={0.05}
                    min={0.25}
                    max={0.95}
                    value={patentCutoff}
                    onChange={(e) => setPatentCutoff(Number(e.target.value) || 0.55)}
                    className="w-16 px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-200"
                  />
                )}
              </div>

              <div className="pt-1.5 border-t border-slate-800/80 space-y-1.5">
                <label className="flex items-center gap-2 text-[11px] text-rose-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pruneHighAlerts}
                    onChange={(e) => setPruneHighAlerts(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Prune High-Severity Alerts (ICH M7 / PFAS / OP)</span>
                </label>
                {isAgro ? (
                  <>
                    <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pruneEcotoxHazards}
                        onChange={(e) => setPruneEcotoxHazards(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Prune High Bee / EPA Aquatic / EU Banned Actives</span>
                    </label>
                    <div className="grid grid-cols-1 gap-1 pl-2 border-l-2 border-emerald-500/35 text-[10.5px]">
                      <label className="flex items-center gap-1.5 text-emerald-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prunePmtVpvm}
                          onChange={(e) => setPrunePmtVpvm(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span>Reg Gate: Drop CLP PMT / vPvM</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-emerald-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pruneTfaTriazole}
                          onChange={(e) => setPruneTfaTriazole(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span>Reg Gate: Drop -CF3 / Triazole Precursors</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-emerald-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pruneEuNonApprovable}
                          onChange={(e) => setPruneEuNonApprovable(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span>Reg Gate: Drop EU Not Approvable</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-cyan-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pruneInPlantaBottlenecks}
                          onChange={(e) => setPruneInPlantaBottlenecks(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span>Prune Severe In Planta Bottlenecks</span>
                      </label>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 pl-2 border-l-2 border-violet-500/40 text-[10.5px]">
                    <label className="flex items-center gap-1.5 text-rose-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pruneHighHerg}
                        onChange={(e) => setPruneHighHerg(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Prune High hERG Cardiotoxicity (&gt;0.50)</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pruneHighDiliAmes}
                        onChange={(e) => setPruneHighDiliAmes(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Prune High DILI / AMES (&gt;0.50)</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-cyan-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requireCnsMpo4}
                        onChange={(e) => setRequireCnsMpo4(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Require CNS MPO &ge; 4.0</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-emerald-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pruneEmaEraRisk}
                        onChange={(e) => setPruneEmaEraRisk(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Prune EMA ERA PBT / Aquatic Risk</span>
                    </label>
                  </div>
                )}
                {(showAdvancedControls || strictAlertSuites) && (
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={strictAlertSuites}
                      onChange={(e) => setStrictAlertSuites(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950"
                    />
                    <span>Include Strict NIH &amp; ChEMBL Filter Suites</span>
                  </label>
                )}
              </div>
            </div>

            {/* Stage 3: Scoring & Diversity (3D Shape + QSAR + GPU ADMET + Diversity Cap) */}
            <div className="lg:col-span-4 bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2.5">
              <div>
                <div className="font-semibold text-violet-300 uppercase text-[10.5px] tracking-wider flex items-center gap-1">
                  <Brain className="w-3.5 h-3.5" />
                  3. Scoring &amp; Diversity (Ranking)
                </div>
                {audience !== "chemist" && (
                  <p className="text-[10.5px] text-slate-400 mt-0.5">
                    Ranks survivors by 3D shape match, QSAR models &amp; chemical diversity.
                  </p>
                )}
              </div>

              <div className="bg-slate-950/60 border border-cyan-500/25 rounded-lg p-2 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                  <span className="font-semibold text-cyan-300 uppercase tracking-wider">
                    3D Shape &amp; 2D Reference Active
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${
                        moaGroupCode.trim()
                          ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-200"
                          : referenceSmiles.trim()
                          ? "bg-cyan-500/15 border-cyan-500/35 text-cyan-200"
                          : "bg-slate-900 border-slate-700 text-slate-400"
                      }`}
                    >
                      {moaGroupCode.trim()
                        ? `MoA: ${moaGroupCode.trim()}`
                        : activeSmiles && referenceSmiles.trim() === activeSmiles.trim()
                        ? `Ref: ${activeName || "Active"}`
                        : referenceSmiles.trim()
                        ? "Custom Ref"
                        : "Broad (No Single Ref)"}
                    </span>
                    {activeSmiles && referenceSmiles.trim() !== activeSmiles.trim() && (
                      <button
                        type="button"
                        onClick={() => setReferenceSmiles(activeSmiles)}
                        className="text-cyan-300 hover:underline font-medium"
                      >
                        Use {activeName || "Active"}
                      </button>
                    )}
                    {referenceSmiles.trim() && (
                      <button
                        type="button"
                        onClick={() => setReferenceSmiles("")}
                        className="text-slate-400 hover:text-slate-200 hover:underline font-medium"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={referenceSmiles}
                  onChange={(e) => setReferenceSmiles(e.target.value)}
                  placeholder="3D USRCAT / 2D Reference Active SMILES"
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-cyan-200"
                />
                <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={use3dUsrcat}
                    onChange={(e) => setUse3dUsrcat(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Score 3D USRCAT Shape (Ref + MoA Ensemble)</span>
                </label>
                <label className="flex items-center gap-2 text-[11px] text-emerald-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rewardScaffoldHops}
                    onChange={(e) => setRewardScaffoldHops(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Boost 3D-Match / 2D Scaffold-Hops (TSR Breakers)</span>
                </label>
              </div>

              <div className="bg-slate-950/60 border border-violet-500/25 rounded-lg p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-violet-300 uppercase tracking-wider">
                    <Brain className="w-3 h-3 text-violet-400" />
                    <span>Local QSAR Scoring ({qsarModels.length})</span>
                  </div>
                  {onOpenQsarStudio && (
                    <button
                      type="button"
                      onClick={onOpenQsarStudio}
                      className="inline-flex items-center gap-1 text-[10px] text-violet-300 hover:text-violet-200 hover:underline font-semibold"
                    >
                      QSAR Studio &rarr;
                    </button>
                  )}
                </div>
                <select
                  value={selectedQsarId}
                  onChange={(e) => {
                    const nextVal = e.target.value ? Number(e.target.value) : "";
                    setSelectedQsarId(nextVal);
                    setQsarCliffsData(null);
                    setQsarCliffsErr(null);
                    if (nextVal === "") {
                      setShowQsarInspector(false);
                    }
                  }}
                  className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-violet-200 text-[11px]"
                >
                  <option value="">No Local QSAR Model</option>
                  {qsarModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (n={m.n_train}
                      {m.task_type === "classification"
                        ? m.roc_auc_cv != null
                          ? `, ROC-AUC=${m.roc_auc_cv}`
                          : ""
                        : m.r2_cv != null
                        ? `, R²=${m.r2_cv}`
                        : ""}
                      {m.r2_scaffold_cv != null && m.task_type !== "classification"
                        ? ` · Scaf=${m.r2_scaffold_cv}`
                        : ""}
                      {m.featurizer_key && m.featurizer_key !== "morgan_physchem" ? ` · ${m.featurizer_key}` : ""})
                    </option>
                  ))}
                </select>
                {selectedQsarId !== "" && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowQsarInspector((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10.5px] font-semibold transition ${
                        showQsarInspector
                          ? "bg-cyan-500/25 border-cyan-500/60 text-cyan-100"
                          : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-cyan-200"
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Inspect &amp; Predict
                    </button>
                    <button
                      type="button"
                      disabled={qsarCliffsLoading}
                      onClick={async () => {
                        setQsarCliffsLoading(true);
                        setQsarCliffsErr(null);
                        try {
                          const res = await mollabApi.getQsarActivityCliffs(Number(selectedQsarId));
                          setQsarCliffsData(res);
                        } catch (err) {
                          setQsarCliffsErr(err instanceof Error ? err.message : "Could not analyze MMP cliffs");
                        } finally {
                          setQsarCliffsLoading(false);
                        }
                      }}
                      className="px-2 py-1 rounded bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 text-[10.5px] font-semibold whitespace-nowrap disabled:opacity-50"
                    >
                      {qsarCliffsLoading ? "Mining..." : "MMP Cliffs"}
                    </button>
                    <button
                      type="button"
                      title="Delete selected QSAR model"
                      onClick={() => void handleDeleteQsarModel(Number(selectedQsarId))}
                      className="ml-auto p-1 rounded bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
              {qsarCliffsErr && (
                <div className="text-[10.5px] text-rose-300">{qsarCliffsErr}</div>
              )}
              {qsarCliffsData && (
                <div className="bg-slate-950/80 border border-violet-500/35 rounded-lg p-2 space-y-1.5 text-[10.5px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-violet-200">
                      R-Group Activity-Cliff Guidance ({qsarCliffsData.model_name})
                    </span>
                    <button
                      type="button"
                      onClick={() => setQsarCliffsData(null)}
                      className="text-slate-400 hover:text-white text-[10px]"
                    >
                      Close
                    </button>
                  </div>
                  {qsarCliffsData.transforms.length > 0 ? (
                    <div className="space-y-1 max-h-28 overflow-y-auto">
                      {qsarCliffsData.transforms.slice(0, 5).map((tr) => (
                        <div key={tr.transform} className="flex items-center justify-between gap-2 text-slate-300">
                          <span className="font-mono truncate">{tr.transform}</span>
                          <span className="text-emerald-300 font-mono shrink-0">
                            +{tr.mean_delta_pchembl} pChEMBL ({tr.pair_count})
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-slate-400">No shared 1-cut MMP cores mined yet in this training set.</div>
                  )}
                </div>
              )}

              <div className="bg-slate-950/60 border border-emerald-500/20 rounded-lg p-2 space-y-1.5">
                <div className="text-[10px] font-semibold text-emerald-300 uppercase tracking-wider">
                  Ranking Mode
                </div>
                <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setRankingMode("composite")}
                    className={`px-2 py-1 rounded border font-semibold transition ${
                      rankingMode === "composite"
                        ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-100"
                        : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Composite MPO
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankingMode("active_learning")}
                    className={`px-2 py-1 rounded border font-semibold transition ${
                      rankingMode === "active_learning"
                        ? "bg-violet-500/25 border-violet-500/55 text-violet-100"
                        : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Active Learning
                  </button>
                </div>
                {rankingMode === "active_learning" && (
                  <div className="space-y-1 pt-0.5">
                    {selectedQsarId === "" ? (
                      <div className="text-[10px] text-amber-300">
                        Select a Local QSAR model above to rank by MaxMin-UCB uncertainty + diversity.
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-1 text-[10px]">
                        {(["exploit", "balanced", "explore"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setAlStrategy(st)}
                            className={`px-1.5 py-0.5 rounded border font-semibold capitalize transition ${
                              alStrategy === st
                                ? st === "exploit"
                                  ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                                  : st === "explore"
                                  ? "bg-violet-500/25 border-violet-500/50 text-violet-200"
                                  : "bg-cyan-500/20 border-cyan-500/50 text-cyan-200"
                                : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runAdmet}
                  onChange={(e) => setRunAdmet(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Run GPU ADMET-AI on Tier-2 Survivors</span>
              </label>

              <label
                className={`flex items-center gap-2 text-[11px] ${
                  IS_STANDALONE ? "text-slate-500 cursor-not-allowed" : "text-slate-200 cursor-pointer"
                }`}
                title={
                  IS_STANDALONE
                    ? "Live EPA CompTox / CTX API enrichment requires the local MolLab server"
                    : "Queries live/cached EPA CTX API (ToxCast, Cancer/Genetox, PFAS lists) for top 15 hits"
                }
              >
                <input
                  type="checkbox"
                  disabled={IS_STANDALONE}
                  checked={enrichCtxTopHits && !IS_STANDALONE}
                  onChange={(e) => setEnrichCtxTopHits(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Enrich top-15 survivors via EPA CTX</span>
              </label>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-300">Murcko Scaffold Cap:</span>
                <select
                  value={maxPerScaffold}
                  onChange={(e) => setMaxPerScaffold(Number(e.target.value))}
                  className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                >
                  <option value={0}>Unlimited</option>
                  <option value={3}>Max 3 / Core</option>
                  <option value={2}>Max 2 / Core</option>
                  <option value={1}>1 / Core (Diverse)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Live Discovery Builder Blueprint */}
          <DiscoveryBuilderBlueprint
            isAgro={isAgro}
            domainLabel={domainLabel}
            audience={audience}
            estimatedCandidates={estimatedCandidates}
            topN={topN}
            sources={blueprintSources}
            gates={blueprintGates}
            ranking={blueprintRanking}
            rawParams={blueprintRawParams}
          />

          {/* COLLAPSIBLE QSAR INSPECTOR & INSTANT PREDICTOR */}
          {showQsarInspector && selectedQsarId !== "" && (
            <QsarInspectorPanel
              modelId={Number(selectedQsarId)}
              activeSmiles={activeSmiles}
              activeName={activeName}
              onOpenProfiler={onOpenProfiler}
              onClose={() => setShowQsarInspector(false)}
            />
          )}

          {/* Launch Bar */}
          <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="discovery-campaign-name"
                className="text-[11px] font-bold uppercase tracking-wide text-cyan-200"
              >
                Campaign Name
              </label>
              <span className="text-[10.5px] text-slate-400">
                Optional — auto-named from lens &amp; anchor if left blank
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="discovery-campaign-name"
                type="text"
                value={runName}
                onChange={(e) => setRunName(e.target.value)}
                placeholder={`e.g. ${isAgro ? "Pre-emergent Herbicide Hop Screen" : "Wide-Net Scaffold Screen"}`}
                className="flex-1 min-w-[240px] px-3 py-2 rounded-lg bg-slate-900 border border-cyan-500/45 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/40 text-xs text-white placeholder:text-slate-400"
              />
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300 shrink-0">
                <span>Top hits:</span>
                <input
                  type="number"
                  min={5}
                  max={80}
                  value={topN}
                  onChange={(e) => setTopN(Number(e.target.value) || 30)}
                  className="w-14 px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
              <button
                type="button"
                disabled={screening}
                onClick={() => void handleRunFunnel()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {screening
                  ? `Screening Funnel... (${formatElapsed(screenElapsed)})`
                  : "Run Wide-Net Screen"}
              </button>
            </div>
          </div>

          {screenErr && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
              {screenErr}
            </div>
          )}
        </div>
        )}

        {!showFunnelConfig && screenErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {screenErr}
          </div>
        )}

        {!showFunnelConfig && (
          <DiscoveryResultsPanel
            runs={runs}
            screenRes={screenRes}
            visibleHits={visibleHits}
            selectedHitObjects={selectedHitObjects}
            selectedHitSmiles={selectedHitSmiles}
            setSelectedHitSmiles={setSelectedHitSmiles}
            hitsViewMode={hitsViewMode}
            setHitsViewMode={setHitsViewMode}
            hitFilterText={hitFilterText}
            setHitFilterText={setHitFilterText}
            hideHighHazardHits={hideHighHazardHits}
            setHideHighHazardHits={setHideHighHazardHits}
            novelMoaOnly={novelMoaOnly}
            setNovelMoaOnly={setNovelMoaOnly}
            learningMode={learningMode}
            domainProfile={domainProfile}
            activeSmiles={activeSmiles}
            activeName={activeName}
            activeProject={activeProject}
            isAgro={isAgro}
            savingHits={savingHits}
            saveMsg={saveMsg}
            setScreenErr={setScreenErr}
            onShowFunnelConfig={() => setShowFunnelConfig(true)}
            onLoadRun={(id) => void handleLoadRun(id)}
            onDeleteRun={(id) => void handleDeleteRun(id)}
            onSaveHits={(hitsToSave) => void handleSaveHits(hitsToSave)}
            onDownloadCsv={handleDownloadCsv}
            onSendHitsToCompare={onSendHitsToCompare}
            onBatchDockHits={onBatchDockHits}
            onOpenProfiler={onOpenProfiler}
            onOpenInLeadLab={onOpenInLeadLab}
            onOpenDocking={onOpenDocking}
            onOpenInPlanta={onOpenInPlanta}
          />
        )}
      </section>
    </div>
  );
};
