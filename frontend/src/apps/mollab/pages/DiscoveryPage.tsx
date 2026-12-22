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
  onChangeDomainProfile: _onChangeDomainProfile,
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
  const [customDatasets, setCustomDatasets] = useState<CustomDatasetRecord[]>([]);
  const [selectedCustomDatasetIds, setSelectedCustomDatasetIds] = useState<number[]>([]);
  const [customDatasetLimit, setCustomDatasetLimit] = useState(150);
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
  const [maxPerScaffold, setMaxPerScaffold] = useState(0);
  const [strictAlertSuites, setStrictAlertSuites] = useState(false);
  const [runAdmet, setRunAdmet] = useState(true);
  const [topN, setTopN] = useState(30);
  const [audience, setAudience] = useState<DiscoveryAudience>(() => loadDiscoveryAudience());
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
  const [hitsViewMode, setHitsViewMode] = useState<"table" | "grid">(() => {
    try {
      return localStorage.getItem("mollab_discovery_view_v1") === "grid" ? "grid" : "table";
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
    const [rRuns, rQsar, rDoc, rMoa, rCustomDs] = await Promise.allSettled([
      mollabApi.listDiscoveryRuns(30),
      mollabApi.listQsarModels(),
      mollabApi.listDoc2MolExtractions(30),
      mollabApi.listMoaGroups(),
      mollabApi.listCustomDatasets(),
    ]);
    if (rRuns.status === "fulfilled") {
      setRuns(rRuns.value);
    }
    if (rQsar.status === "fulfilled") setQsarModels(rQsar.value);
    if (rDoc.status === "fulfilled") setDoc2molRuns(rDoc.value);
    if (rMoa.status === "fulfilled") setMoaGroups(rMoa.value);
    if (rCustomDs.status === "fulfilled") setCustomDatasets(rCustomDs.value.datasets);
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
      const res = await mollabApi.runWideNetScreen({
        file: libraryFile,
        runName: effRunName,
        domainProfile,
        includeStarterLibrary: includeStarter,
        includeLocalAgroPool,
        sourceProjectId: includeActiveProject && activeProject ? activeProject.id : null,
        customDatasetIds: selectedCustomDatasetIds,
        customDatasetLimit,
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
        pruneEcotoxHazards,
        prunePmtVpvm,
        pruneTfaTriazole,
        pruneEuNonApprovable,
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
    if (qsarModels.length > 0 && selectedQsarId === "") {
      setSelectedQsarId(qsarModels[0].id);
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
    setSelectedCustomDatasetIds([]);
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
    (includeLocalAgroPool ? 250 : 0) +
    (includeActiveProject && activeProject ? activeProject.compound_count : 0) +
    selectedCustomDatasetIds.length * customDatasetLimit +
    bricsCount +
    rawCount +
    (libraryFile ? 50 : 0) +
    (publicQuery.trim() ? 60 : 0);

  const activeGatesCount = [
    filterPatentOverlaps || excludeDoc2molIds.length > 0,
    pruneHighAlerts,
    pruneEcotoxHazards,
    isAgro && prunePmtVpvm,
    isAgro && pruneTfaTriazole,
    isAgro && pruneEuNonApprovable,
    strictAlertSuites,
  ].filter(Boolean).length;

  const selectedQsarObj =
    selectedQsarId !== "" ? qsarModels.find((m) => m.id === Number(selectedQsarId)) : undefined;
  const scoringSummary = [
    use3dUsrcat ? (rewardScaffoldHops ? "3D USRCAT (Hop-Boost)" : "3D USRCAT") : "2D Similarity",
    selectedQsarObj ? `QSAR (${selectedQsarObj.name})` : null,
    runAdmet ? "GPU ADMET-AI" : null,
    maxPerScaffold > 0 ? `Max ${maxPerScaffold}/core` : null,
  ].filter((x): x is string => Boolean(x));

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
                onClick={() => {
                  setAudience(m.id);
                  try {
                    window.localStorage.setItem(DISCOVERY_AUDIENCE_KEY, m.id);
                  } catch {
                    // ignore
                  }
                }}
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
        <div data-tour="discovery-funnel" className="bg-[#0d1424] border border-cyan-500/25 rounded-xl p-4 space-y-3.5">
          <div className="-mx-4 -mt-4 px-4 py-3 rounded-t-xl bg-gradient-to-r from-cyan-500/15 via-slate-900/80 to-emerald-500/10 border-b border-cyan-500/25 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 shrink-0">
                <Radar className="w-4 h-4 text-cyan-300" />
              </span>
              <h2 className="text-[15px] font-bold tracking-tight text-white">
                Wide-Net Hit Discovery Funnel
              </h2>
              <InfoTooltip term="admet_physchem" showIcon>
                <span className="text-[11px] text-slate-400">
                  {audience === "plain"
                    ? "Generates & screens new candidate molecules through safety, patent, and 3D shape gates."
                    : "Ingest SDF/CSV/ChEMBL + BRICS scaffold hops -> Patent Novelty & Tice/Ro5 Filter -> 3D USRCAT + Local QSAR + GPU ADMET-AI"}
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
                    <a href="#/settings" className="text-[10px] text-cyan-300 hover:underline">
                      Sync full HRAC/FRAC/IRAC in Settings
                    </a>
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
                    checked={includeStarter || includeLocalAgroPool}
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
                  <span>Built-in &amp; Local Agro Pool</span>
                </label>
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
              </div>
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
                </div>
              )}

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
                {isAgro && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextAll = !(
                        pruneHighAlerts &&
                        pruneEcotoxHazards &&
                        prunePmtVpvm &&
                        pruneTfaTriazole &&
                        pruneEuNonApprovable
                      );
                      setPruneHighAlerts(nextAll);
                      setPruneEcotoxHazards(nextAll);
                      setPrunePmtVpvm(nextAll);
                      setPruneTfaTriazole(nextAll);
                      setPruneEuNonApprovable(nextAll);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
                  >
                    All Reg-Safe
                  </button>
                )}
              </div>
              {audience !== "chemist" && (
                <p className="text-[10.5px] text-slate-400 mt-0.5">
                  Safety, patent freedom-to-operate, &amp; regulatory knock-outs.
                </p>
              )}
            </div>

              {doc2molRuns.length > 0 && (
                <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2 space-y-1">
                  <div className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                    Freedom-to-Operate (Doc2Mol Patents)
                  </div>
                  <div className="max-h-20 overflow-y-auto space-y-0.5">
                    {doc2molRuns.map((d) => (
                      <label key={d.id} className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={excludeDoc2molIds.includes(d.id)}
                          onChange={() => toggleDoc2molId(d.id, excludeDoc2molIds, setExcludeDoc2molIds)}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                        <span className="truncate">{d.document_title}</span>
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
                <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pruneEcotoxHazards}
                    onChange={(e) => setPruneEcotoxHazards(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Prune High Bee / EPA Aquatic / EU Banned Actives</span>
                </label>
                {isAgro && (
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

              <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runAdmet}
                  onChange={(e) => setRunAdmet(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Run GPU ADMET-AI on Tier-2 Survivors</span>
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

          {/* Pre-Flight Funnel Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-950/75 border border-slate-800 text-[10.5px] text-slate-300">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-cyan-300">Pre-Flight:</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono">
                ~{estimatedCandidates} candidates
              </span>
              <span className="text-slate-500">&rarr;</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-200">
                {activeGatesCount} elimination gate{activeGatesCount === 1 ? "" : "s"}
              </span>
              <span className="text-slate-500">&rarr;</span>
              <span className="text-emerald-200 font-medium">
                {scoringSummary.join(" + ")}
              </span>
              <span className="text-slate-500">&rarr;</span>
              <span className="font-mono text-cyan-200">Top {topN}</span>
            </div>
          </div>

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

        {/* SAVED CAMPAIGNS SWITCHER BAR (CAMPAIGN RESULTS TAB ONLY) */}
        {!showFunnelConfig && (runs.length > 0 || screenRes) && (
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
                {/* Campaign Switcher */}
                <div className="flex items-center gap-1.5 min-w-0 flex-1 basis-[280px] max-w-lg">
                  <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 uppercase tracking-wider shrink-0">
                    <Radar className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Saved Campaigns ({runs.length})</span>
                  </div>
                  <select
                    value={screenRes?.id ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) void handleLoadRun(Number(val));
                    }}
                    className="flex-1 min-w-0 w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-[11.5px]"
                  >
                    {runs.length === 0 ? (
                      <option value="">No saved campaigns yet</option>
                    ) : (
                      <>
                        {!screenRes?.id && <option value="">Select a saved campaign...</option>}
                        {runs.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.run_name} — {r.returned_count} hits · {r.domain_profile}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                  {screenRes?.id != null && (
                    <button
                      type="button"
                      title="Delete active campaign"
                      onClick={() => {
                        if (screenRes?.id != null) void handleDeleteRun(screenRes.id);
                      }}
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Re-open Funnel Setup Controls when collapsed */}
              {screenRes && !showFunnelConfig && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowFunnelConfig(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px] transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                    Configure Screen
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFunnelConfig(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New Screen
                  </button>
                </div>
              )}
            </div>

            {/* Quick Recent Campaign Pills */}
            {runs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
                  Recent:
                </span>
                {runs.slice(0, 6).map((r) => {
                  const active = screenRes?.id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => void handleLoadRun(r.id)}
                      title={`${r.run_name} · ${r.domain_profile} (${r.input_count} -> ${r.returned_count} hits)`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] transition ${
                        active
                          ? "bg-emerald-500/20 border-emerald-500/55 text-emerald-100 font-semibold"
                          : "bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300"
                      }`}
                    >
                      <span className="max-w-[200px] truncate">{r.run_name}</span>
                      <span className="px-1.5 py-0.2 rounded-full bg-slate-950/80 text-emerald-300 font-mono text-[10px]">
                        {r.returned_count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* EMPTY / LOADING STATE (CAMPAIGN RESULTS TAB ONLY) */}
        {!showFunnelConfig && !screenRes && (
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center space-y-3">
            {runs.length > 0 ? (
              <p className="text-sm text-slate-300">Loading saved campaign results...</p>
            ) : (
              <>
                <p className="text-sm font-semibold text-slate-200">No campaigns run yet</p>
                <p className="text-xs text-slate-400">
                  Configure your screening funnel in Screen Builder and run your first wide-net screen.
                </p>
                <button
                  type="button"
                  onClick={() => setShowFunnelConfig(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
                >
                  <Radar className="w-3.5 h-3.5" />
                  Open Screen Builder
                </button>
              </>
            )}
          </div>
        )}

        {/* SCREENING RESULTS & FUNNEL TELEMETRY */}
        {!showFunnelConfig && screenRes && (() => {
          const sum = screenRes.summary ?? {};
          const rawSourceCounts = sum.source_counts;
          const isFallbackSourceCount = !rawSourceCounts || Object.keys(rawSourceCounts).length === 0;
          const sourceEntries: [string, number][] = !isFallbackSourceCount
            ? Object.entries(rawSourceCounts)
            : Object.entries(
                screenRes.hits.reduce<Record<string, number>>((acc, h) => {
                  const k = h.source || "Library";
                  acc[k] = (acc[k] || 0) + 1;
                  return acc;
                }, {})
              );
          const anchorChip = sum.moa_group_code
            ? `Target: ${sum.moa_group_code}${
                (sum.reference_count ?? 0) > 1 ? ` (${sum.reference_count}-seed ensemble)` : ""
              }`
            : screenRes.reference_smiles
            ? `Ref: ${
                activeSmiles && screenRes.reference_smiles === activeSmiles
                  ? activeName || "Active Molecule"
                  : "Custom SMILES"
              }`
            : "Anchor: Broad Library (No Single Ref)";
          const scoringChip = [
            sum.used_usrcat ? "3D USRCAT" : "2D Only",
            sum.reward_scaffold_hops ? "Hop-Boost" : null,
            sum.qsar_model_id != null ? `QSAR #${sum.qsar_model_id}` : null,
          ]
            .filter(Boolean)
            .join(" + ");

          return (
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="-mx-4 -mt-4 px-4 py-3 rounded-t-xl bg-gradient-to-r from-emerald-500/15 via-slate-900/80 to-transparent border-b border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[10px] font-semibold uppercase tracking-wider">
                    Viewing Campaign
                  </span>
                  <h3 className="text-[15px] font-bold tracking-tight text-white">{screenRes.run_name}</h3>
                </div>
                <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300">
                    Mode: <strong className="text-emerald-300">{screenRes.domain_profile}</strong>
                  </span>
                  <span
                    title={screenRes.reference_smiles ?? anchorChip}
                    className={`px-2 py-0.5 rounded border font-medium ${
                      sum.moa_group_code
                        ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-200"
                        : screenRes.reference_smiles
                        ? "bg-cyan-500/12 border-cyan-500/35 text-cyan-200"
                        : "bg-slate-900/90 border-slate-800 text-slate-300"
                    }`}
                  >
                    {anchorChip}
                  </span>
                  {sourceEntries.slice(0, 3).map(([src, cnt]) => (
                    <span
                      key={src}
                      title={`${src}: ${cnt}${isFallbackSourceCount ? " hits" : " inputs"}`}
                      className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300 max-w-[230px] truncate"
                    >
                      {src}: <strong className="text-slate-100">{cnt}</strong>
                      {isFallbackSourceCount ? " hits" : ""}
                    </span>
                  ))}
                  {sourceEntries.length > 3 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-400 text-[10px]">
                      +{sourceEntries.length - 3} pools
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-violet-200">
                    {scoringChip}
                  </span>
                  {sum.admet_device && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-cyan-300">
                      <Cpu className="w-3 h-3" /> {sum.admet_device}
                    </span>
                  )}
                </div>
              </div>

              {screenRes.hits.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 12);
                      onSendHitsToCompare(
                        target.map((h) => ({
                          name: `#${h.rank} ${h.name}`.slice(0, 28),
                          smiles: h.canonical_smiles,
                        }))
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    {selectedHitObjects.length > 0
                      ? `Compare Selected (${selectedHitObjects.length})`
                      : "Send Top 12 to Compare"}
                  </button>
                  {onBatchDockHits && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 10);
                        onBatchDockHits(
                          target.slice(0, 10).map((h) => ({
                            name: `#${h.rank} ${h.name}`.slice(0, 28),
                            smiles: h.canonical_smiles,
                          }))
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold"
                    >
                      <Box className="w-3.5 h-3.5" />
                      {selectedHitObjects.length > 0
                        ? `Batch Dock (${Math.min(10, selectedHitObjects.length)})`
                        : "Batch Dock Top 10"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingHits}
                    onClick={() =>
                      void handleSaveHits(
                        selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 20)
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {savingHits
                      ? "Saving..."
                      : selectedHitObjects.length > 0
                      ? `Save Selected (${selectedHitObjects.length})`
                      : `Save to ${activeProject ? activeProject.name : "Library"}`}
                  </button>
                  <SaveToNotebookButton
                    entryKey={`disc-${screenRes.id}-${screenRes.hits.length}`}
                    label="Save to Notebook"
                    className="py-1.5"
                    buildPayload={() => {
                      const topHits = visibleHits.slice(0, 5);
                      return {
                        title: `Wide-Net Campaign: ${screenRes.run_name} (${screenRes.hits.length} hits)`,
                        category: "lab_note",
                        status: "active_hypothesis",
                        active_smiles: topHits[0]?.canonical_smiles || activeSmiles,
                        active_name: topHits[0]?.name || activeName,
                        tags: ["wide-net", domainProfile],
                        molecules: topHits.map((h, idx) => ({
                          smiles: h.canonical_smiles,
                          name: `#${h.rank} ${h.name}`.slice(0, 32),
                          role: idx === 0 ? "Lead" : "Analog",
                        })),
                        metrics: [
                          { label: "Raw -> Returned", value: `${screenRes.summary.raw_input_count} -> ${screenRes.hits.length}`, tone: "cyan" },
                          ...(topHits[0]
                            ? [{ label: "Top Score", value: `${topHits[0].composite_score}`, tone: "emerald" }]
                            : []),
                          { label: "Tier-1 Survivors", value: `${screenRes.summary.tier1_survivor_count ?? screenRes.hits.length}`, tone: "amber" },
                        ],
                        content: `## Wide-Net Hit Discovery — ${screenRes.run_name}\n\n- **Funnel:** Raw ${screenRes.summary.raw_input_count ?? 0} -> Valid ${screenRes.summary.valid_unique_count ?? 0} -> Tier-1 Survivors ${screenRes.summary.tier1_survivor_count ?? screenRes.hits.length} -> Returned ${screenRes.hits.length}\n\n### Top Hits\n${topHits.map((h) => `- **#${h.rank} ${h.name}** (Score ${h.composite_score}${h.moa_code ? ` · ${h.moa_code}` : ""}) — \`${h.canonical_smiles}\``).join("\n")}`,
                      };
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadCsv(selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const target = selectedHitObjects.length > 0 ? selectedHitObjects : visibleHits.slice(0, 30);
                      try {
                        await mollabApi.downloadSdf(
                          target.map((h) => ({ name: h.name, smiles: h.canonical_smiles }))
                        );
                      } catch (e) {
                        setScreenErr(e instanceof Error ? e.message : "SDF export failed");
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    SDF
                  </button>
                </div>
              )}
            </div>

            {/* Funnel Strip */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
              <span className="text-slate-300">
                Raw Input: <strong>{screenRes.summary.raw_input_count}</strong>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-slate-300">
                Valid Unique: <strong>{screenRes.summary.valid_unique_count}</strong>
              </span>
              {(screenRes.summary.patent_filtered_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-amber-300">
                    Patent Pruned: <strong>-{screenRes.summary.patent_filtered_count}</strong>
                  </span>
                </>
              )}
              {(screenRes.summary.alerts_pruned_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-rose-300">
                    Alerts Pruned: <strong>-{screenRes.summary.alerts_pruned_count}</strong>
                  </span>
                </>
              )}
              {(screenRes.summary.ecotox_pruned_count ?? 0) > 0 && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
                  <span className="text-rose-300">
                    Ecotox Pruned: <strong>-{screenRes.summary.ecotox_pruned_count}</strong>
                  </span>
                </>
              )}
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-cyan-300">
                Tier-2 Scored: <strong>{screenRes.summary.tier2_scored_count}</strong>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-emerald-300 font-semibold">
                Ranked Hits: <strong>{screenRes.summary.returned_count}</strong>
              </span>
              {screenRes.summary.unique_scaffolds_count != null && (
                <span className="ml-auto px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-violet-200 font-semibold">
                  {screenRes.summary.unique_scaffolds_count} Murcko Cores
                </span>
              )}
            </div>

            {learningMode && (
              <div className="rounded-lg bg-slate-950/70 border border-amber-500/30 border-l-2 border-l-amber-400 px-3 py-2 text-[11px] text-slate-300 flex items-center gap-2">
                <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  <strong className="text-amber-200">Funnel Intuition:</strong> Tier-1 fast filters deduplicate &amp; prune hazards before Tier-2 scores 3D shape, QSAR 90% intervals, and OOD Novel-MoA; Murcko cores (<code className="text-slate-200">S1, S2…</code>) group related scaffolds so you can spot diverse hits.
                </span>
              </div>
            )}

            {/* Inline Results Filter Bar + View Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={hitFilterText}
                  onChange={(e) => setHitFilterText(e.target.value)}
                  placeholder="Filter hits by name, MoA, core (S1)..."
                  className="w-60 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
                />
                <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hideHighHazardHits}
                    onChange={(e) => setHideHighHazardHits(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Hide High Hazard</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-violet-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={novelMoaOnly}
                    onChange={(e) => setNovelMoaOnly(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Novel MoA Only</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-slate-400">
                  Showing <strong className="text-slate-200">{visibleHits.length}</strong> / {screenRes.hits.length}
                  {selectedHitSmiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedHitSmiles([])}
                      className="ml-2 text-cyan-300 hover:underline"
                    >
                      Clear Selection ({selectedHitSmiles.length})
                    </button>
                  )}
                </div>
                <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                  <button
                    type="button"
                    onClick={() => setHitsViewMode("table")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-semibold transition ${
                      hitsViewMode === "table"
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setHitsViewMode("grid")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-semibold transition ${
                      hitsViewMode === "grid"
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                        : "text-slate-400 hover:text-slate-200 border border-transparent"
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Cards
                  </button>
                </div>
              </div>
            </div>

            {saveMsg && <div className="text-emerald-300">{saveMsg}</div>}
            {screenRes.warnings.length > 0 && (
              <div className="text-[11px] text-amber-300">{screenRes.warnings.join(" | ")}</div>
            )}

            {hitsViewMode === "table" ? (
              <div className="overflow-x-auto max-h-[70vh] overflow-y-auto border border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="w-7 px-2 py-2.5">
                        <input
                          type="checkbox"
                          checked={
                            visibleHits.length > 0 &&
                            visibleHits.every((h) => selectedHitSmiles.includes(h.canonical_smiles))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedHitSmiles(visibleHits.map((h) => h.canonical_smiles));
                            } else {
                              setSelectedHitSmiles([]);
                            }
                          }}
                          className="rounded border-slate-700 bg-slate-950"
                        />
                      </th>
                      <th className="w-[118px] px-2 py-2.5">Rank &amp; Structure</th>
                      <th className="min-w-[140px] max-w-[185px] px-2 py-2.5">Hit / Source / SMILES</th>
                      <th className="min-w-[125px] px-2 py-2.5">Score &amp; QSAR</th>
                      <th className="min-w-[130px] px-2 py-2.5">MoA &amp; Scaffold</th>
                      <th className="min-w-[175px] px-2 py-2.5">
                        {screenRes.domain_profile.startsWith("agro_") ? "Mobility, Env & Safety" : "Physchem & Safety"}
                      </th>
                      <th className="w-[104px] min-w-[104px] px-2 py-2.5 sticky right-0 z-10 bg-slate-900 border-l border-slate-800 whitespace-nowrap">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 tabular-nums">
                    {visibleHits.map((h) => {
                      const isChecked = selectedHitSmiles.includes(h.canonical_smiles);
                      return (
                        <tr
                          key={`${h.rank}-${h.canonical_smiles}`}
                          className={`hover:bg-slate-900/50 ${isChecked ? "bg-cyan-500/8" : ""}`}
                        >
                          <td className="px-2 py-2.5 align-top">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setSelectedHitSmiles((prev) =>
                                  prev.includes(h.canonical_smiles)
                                    ? prev.filter((s) => s !== h.canonical_smiles)
                                    : [...prev, h.canonical_smiles]
                                )
                              }
                              className="rounded border-slate-700 bg-slate-950 mt-1"
                            />
                          </td>
                          <td className="px-2 py-2 align-top">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-emerald-300 w-6 shrink-0">#{h.rank}</span>
                              <div
                                className="w-20 h-14 rounded-md mol-svg-dark p-0.5 border border-slate-700 overflow-hidden shrink-0 [&>svg]:w-full [&>svg]:h-full"
                                dangerouslySetInnerHTML={{ __html: h.svg }}
                              />
                            </div>
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[140px] max-w-[185px]">
                            <div className="font-semibold text-slate-100 truncate" title={h.name}>
                              {h.name}
                            </div>
                            <div className="text-[10px] text-cyan-300 truncate">{h.source}</div>
                            <div className="text-[10px] text-slate-500 font-mono truncate" title={h.canonical_smiles}>
                              {h.canonical_smiles}
                            </div>
                            {h.alerts_count > 0 && (
                              <div
                                title={(h.alert_tags || []).join("\n")}
                                className={`text-[10px] font-semibold mt-0.5 ${
                                  (h.high_alerts_count ?? 0) > 0 ? "text-rose-300" : "text-amber-300"
                                }`}
                              >
                                {h.alerts_count} alert{h.alerts_count > 1 ? "s" : ""}
                                {(h.high_alerts_count ?? 0) > 0 ? ` (${h.high_alerts_count} high)` : ""}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[125px] space-y-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-sm font-bold text-emerald-300">{h.composite_score}</span>
                              <span className="text-[10px] text-slate-400">Dom {h.domain_score}</span>
                            </div>
                            {(h.usrcat_sim != null || h.tanimoto_2d != null) && (
                              <div className="text-[10.5px] text-slate-300">
                                {h.usrcat_sim != null ? `3D ${h.usrcat_sim}` : ""}
                                {h.usrcat_sim != null && h.tanimoto_2d != null ? " · " : ""}
                                {h.tanimoto_2d != null ? `2D ${h.tanimoto_2d}` : ""}
                              </div>
                            )}
                            <div className="text-[10px] text-amber-200">{h.patent_novelty_flag}</div>
                            {h.predicted_pchembl != null && (
                              <div className="space-y-0.5">
                                <div className="text-[10.5px] text-violet-300 font-semibold">
                                  Pred pChEMBL {h.predicted_pchembl}
                                  {h.qsar_ci_low != null && h.qsar_ci_high != null
                                    ? ` [${h.qsar_ci_low}–${h.qsar_ci_high}]`
                                    : h.qsar_uncertainty != null
                                    ? ` (±${h.qsar_uncertainty})`
                                    : ""}
                                </div>
                                {h.qsar_ad_status && (
                                  <span
                                    className={`inline-block px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                      h.qsar_ad_status === "In-Domain"
                                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                        : h.qsar_ad_status === "Borderline"
                                        ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                        : "bg-rose-500/15 border-rose-500/40 text-rose-200"
                                    }`}
                                  >
                                    AD: {h.qsar_ad_status}
                                    {h.qsar_train_sim != null ? ` (${Math.round(h.qsar_train_sim * 100)}%)` : ""}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[130px] space-y-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {h.scaffold_cluster && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[9.5px] text-slate-300">
                                  {h.scaffold_cluster}
                                </span>
                              )}
                              {h.novel_moa_flag ? (
                                <span
                                  title={
                                    h.moa_nearest_active
                                      ? `Closest MoA active: ${h.moa_nearest_active} (${((h.moa_similarity ?? 0) * 100).toFixed(0)}%)`
                                      : "Novel MoA candidate (<35% Tanimoto to HRAC/FRAC/IRAC)"
                                  }
                                  className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-500/45 text-violet-200 text-[9.5px] font-bold cursor-help"
                                >
                                  Novel MoA
                                </span>
                              ) : h.moa_code ? (
                                <span
                                  title={`${h.moa_label || ""} (nearest: ${h.moa_nearest_active || ""}, ${((h.moa_similarity ?? 0) * 100).toFixed(0)}%)`}
                                  className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[9.5px] font-semibold cursor-help"
                                >
                                  {h.moa_code}{" "}
                                  {h.moa_similarity != null ? `${Math.round(h.moa_similarity * 100)}%` : ""}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-500">—</span>
                              )}
                            </div>
                            {h.moa_resistance_risk && (
                              <div className="text-[9.5px] text-slate-400">
                                Res: {h.moa_resistance_risk}
                              </div>
                            )}
                            {(h.ml_moa_code || h.ood_novel_moa_score != null) && (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                {h.ml_moa_code && (
                                  <span
                                    title={`Multi-Class ML ensemble prediction (${((h.ml_moa_prob ?? 0) * 100).toFixed(0)}%)`}
                                    className="px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9px] text-indigo-200 font-mono"
                                  >
                                    ML {h.ml_moa_code} {h.ml_moa_prob != null ? `${Math.round(h.ml_moa_prob * 100)}%` : ""}
                                  </span>
                                )}
                                {h.ood_novel_moa_score != null && (
                                  <span
                                    title="Out-of-Distribution Novel-MoA Score (0-100)"
                                    className={`px-1 py-0.5 rounded border text-[9px] font-mono ${
                                      h.ood_novel_moa_score >= 65
                                        ? "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200"
                                        : "bg-slate-900 border-slate-700 text-slate-300"
                                    }`}
                                  >
                                    OOD {h.ood_novel_moa_score}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top min-w-[175px] space-y-1.5">
                            {screenRes.domain_profile.startsWith("agro_") && h.agro ? (
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                                  <span className="text-cyan-200 font-semibold">{h.agro.mobility_class}</span>
                                  {h.agro.mammalian_safety_score != null && (
                                    <span className="font-semibold text-emerald-300 whitespace-nowrap">
                                      Mam {h.agro.mammalian_safety_score}/100
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  Koc {h.agro.log_koc} ({h.agro.leaching_risk}) · BCF {h.agro.log_bcf}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="text-slate-200">
                                  MW {h.mw} · cLogP {h.clogp}
                                </div>
                                <div className="text-[10px] text-emerald-300">
                                  QED {h.qed} · SA {h.sa_score} · {h.lipinski_pass ? "Ro5" : "Ro5 Warn"}
                                </div>
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1">
                              {h.bee_tox_risk && h.bee_tox_risk !== "Not Synced" && (
                                <span
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                    h.bee_tox_risk === "High"
                                      ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                      : h.bee_tox_risk === "Moderate"
                                      ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                  }`}
                                >
                                  Bee {h.bee_tox_risk}
                                </span>
                              )}
                              {h.eu_verdict && (
                                <span
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                    h.eu_verdict.includes("Not Approvable")
                                      ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                      : h.eu_verdict.includes("Mitigation")
                                      ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                  }`}
                                >
                                  EU: {h.eu_verdict}
                                </span>
                              )}
                              {h.pmt_status && (
                                <span className="px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9px] text-slate-300">
                                  PMT: {h.pmt_status}
                                </span>
                              )}
                              {h.aquatic_ecotox_level && (
                                <span
                                  className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                    h.aquatic_ecotox_level.includes("High")
                                      ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                      : h.aquatic_ecotox_level.includes("Moderate")
                                      ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                      : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                  }`}
                                >
                                  Aq {h.aquatic_ecotox_level.replace("Neighbor ", "~")}
                                </span>
                              )}
                            </div>
                            {h.regulatory_flag && (
                              <div className="text-[9.5px] font-semibold text-rose-300 truncate max-w-[170px]" title={h.regulatory_flag}>
                                {h.regulatory_flag}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 align-top sticky right-0 z-10 bg-[#0d1424]/95 border-l border-slate-800/80">
                            <div className="flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenProfiler(h.canonical_smiles, h.name)}
                                className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] whitespace-nowrap"
                              >
                                <FlaskConical className="w-3 h-3 shrink-0" />
                                Profile
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenInLeadLab(h.canonical_smiles, h.name)}
                                className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10px] whitespace-nowrap"
                              >
                                <Activity className="w-3 h-3 shrink-0" />
                                Evolve
                              </button>
                              {onOpenDocking && (
                                <button
                                  type="button"
                                  onClick={() => onOpenDocking(h.canonical_smiles, h.name)}
                                  className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 text-[10px] whitespace-nowrap"
                                >
                                  <Box className="w-3 h-3 shrink-0" />
                                  Dock
                                </button>
                              )}
                              {isAgro && onOpenInPlanta && (
                                <button
                                  type="button"
                                  onClick={() => onOpenInPlanta(h.canonical_smiles, h.name)}
                                  className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[10px] whitespace-nowrap"
                                >
                                  <Sprout className="w-3 h-3 shrink-0" />
                                  In Planta
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {visibleHits.map((h) => {
                  const isChecked = selectedHitSmiles.includes(h.canonical_smiles);
                  return (
                    <div
                      key={`${h.rank}-${h.canonical_smiles}`}
                      className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                        isChecked
                          ? "bg-cyan-500/10 border-cyan-500/50"
                          : "bg-slate-900/65 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="space-y-2">
                        {/* Card Top Bar */}
                        <div className="flex items-center justify-between gap-1.5">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setSelectedHitSmiles((prev) =>
                                  prev.includes(h.canonical_smiles)
                                    ? prev.filter((s) => s !== h.canonical_smiles)
                                    : [...prev, h.canonical_smiles]
                                )
                              }
                              className="rounded border-slate-700 bg-slate-950"
                            />
                            <span className="font-bold text-emerald-300 text-xs">#{h.rank}</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            {h.novel_moa_flag ? (
                              <span className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-500/45 text-violet-200 text-[9.5px] font-bold">
                                Novel MoA
                              </span>
                            ) : h.moa_code ? (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[9.5px] font-semibold">
                                {h.moa_code}
                              </span>
                            ) : null}
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold font-mono text-[10.5px]">
                              {h.composite_score}
                            </span>
                          </div>
                        </div>

                        {/* Structure Canvas */}
                        <div
                          className="w-full h-28 rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                          dangerouslySetInnerHTML={{ __html: h.svg }}
                        />

                        {/* Title + Source + SMILES */}
                        <div>
                          <div className="font-semibold text-slate-100 truncate" title={h.name}>
                            {h.name}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="text-cyan-300 truncate">{h.source}</span>
                            {h.scaffold_cluster && (
                              <span className="font-mono text-slate-400 shrink-0">{h.scaffold_cluster}</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono truncate" title={h.canonical_smiles}>
                            {h.canonical_smiles}
                          </div>
                        </div>

                        {/* Metric Strip */}
                        <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg px-2 py-1.5 space-y-1 text-[10.5px]">
                          {screenRes.domain_profile.startsWith("agro_") && h.agro ? (
                            <div className="flex items-center justify-between gap-2 text-slate-300">
                              <span className="text-cyan-200 font-semibold truncate" title={h.agro.mobility_class}>
                                {h.agro.mobility_class}
                              </span>
                              <span className="text-slate-400 shrink-0">Koc {h.agro.log_koc}</span>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 text-slate-300">
                              <span>MW {h.mw} · cLogP {h.clogp}</span>
                              <span className="text-emerald-300">QED {h.qed}</span>
                            </div>
                          )}
                          {(h.predicted_pchembl != null || h.usrcat_sim != null) && (
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              {h.predicted_pchembl != null ? (
                                <span className="text-violet-300 font-semibold">
                                  pChEMBL {h.predicted_pchembl}
                                </span>
                              ) : (
                                <span className="text-slate-400">{h.patent_novelty_flag}</span>
                              )}
                              {h.usrcat_sim != null && (
                                <span className="text-slate-400">3D {h.usrcat_sim}</span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Badges */}
                        <div className="flex flex-wrap gap-1">
                          {h.alerts_count > 0 && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                (h.high_alerts_count ?? 0) > 0
                                  ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  : "bg-amber-500/15 border-amber-500/45 text-amber-200"
                              }`}
                            >
                              {h.alerts_count} alert{h.alerts_count > 1 ? "s" : ""}
                            </span>
                          )}
                          {h.ood_novel_moa_score != null && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-mono ${
                                h.ood_novel_moa_score >= 65
                                  ? "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200"
                                  : "bg-slate-950 border-slate-700 text-slate-300"
                              }`}
                            >
                              OOD {h.ood_novel_moa_score}
                            </span>
                          )}
                          {h.bee_tox_risk && h.bee_tox_risk !== "Not Synced" && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                h.bee_tox_risk === "High"
                                  ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                  : h.bee_tox_risk === "Moderate"
                                  ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                  : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                              }`}
                            >
                              Bee {h.bee_tox_risk}
                            </span>
                          )}
                          {h.eu_verdict && (
                            <span
                              className={`px-1 py-0.5 rounded border text-[9px] font-semibold ${
                                h.eu_verdict.includes("Not Approvable")
                                  ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                                  : h.eu_verdict.includes("Mitigation")
                                  ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                  : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                              }`}
                            >
                              EU: {h.eu_verdict}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => onOpenProfiler(h.canonical_smiles, h.name)}
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          <FlaskConical className="w-3 h-3 shrink-0" />
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInLeadLab(h.canonical_smiles, h.name)}
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          <Activity className="w-3 h-3 shrink-0" />
                          Evolve
                        </button>
                        {onOpenDocking && (
                          <button
                            type="button"
                            onClick={() => onOpenDocking(h.canonical_smiles, h.name)}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/35 text-violet-200 text-[10.5px] font-semibold whitespace-nowrap"
                          >
                            <Box className="w-3 h-3 shrink-0" />
                            Dock
                          </button>
                        )}
                        {isAgro && onOpenInPlanta && (
                          <button
                            type="button"
                            onClick={() => onOpenInPlanta(h.canonical_smiles, h.name)}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[10.5px] font-semibold whitespace-nowrap"
                          >
                            <Sprout className="w-3 h-3 shrink-0" />
                            In Planta
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          );
        })()}
      </section>
    </div>
  );
};
