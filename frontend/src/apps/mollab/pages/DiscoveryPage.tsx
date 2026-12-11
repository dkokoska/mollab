import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bookmark,
  Brain,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FileUp,
  FlaskConical,
  GitCompare,
  Layers,
  LayoutGrid,
  Lightbulb,
  Plus,
  Radar,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
} from "lucide-react";
import { DOMAIN_PROFILES, EXAMPLE_AGRO_ACTIVES, mollabApi } from "../api";
import { InfoTooltip } from "../components/InfoTooltip";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  DiscoveryRunSummary,
  Doc2MolExtractionSummary,
  DomainProfileId,
  MoaGroupItem,
  ProjectRecord,
  QsarActivityCliffsResponse,
  QsarModelSummary,
  WideNetScreenHit,
  WideNetScreenResponse,
} from "../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile: DomainProfileId;
  learningMode?: boolean;
  onChangeDomainProfile?: (profile: DomainProfileId) => void;
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  incomingHandOff?: { qsarExtractionId?: number; excludeExtractionId?: number } | null;
  onClearIncomingHandOff?: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenInLeadLab: (smiles: string, name: string) => void;
  onSendHitsToCompare: (items: { name: string; smiles: string }[]) => void;
  onLibraryChanged: () => void;
}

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
  onChangeDomainProfile: _onChangeDomainProfile,
  projects,
  activeProjectId,
  incomingHandOff,
  onClearIncomingHandOff,
  onOpenProfiler,
  onOpenInLeadLab,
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [libraryFile, setLibraryFile] = useState<File | null>(null);
  const [rawSmilesText, setRawSmilesText] = useState("");
  const [publicQuery, setPublicQuery] = useState("");
  const [bricsSeedsText, setBricsSeedsText] = useState("");
  const [bricsMax, setBricsMax] = useState(40);

  // Funnel Scoring, Ecotox & Scaffold Controls
  const [referenceSmiles, setReferenceSmiles] = useState(activeSmiles);
  const [use3dUsrcat, setUse3dUsrcat] = useState(true);
  const [rewardScaffoldHops, setRewardScaffoldHops] = useState(false);
  const [selectedQsarId, setSelectedQsarId] = useState<number | "">("");
  const [excludeDoc2molIds, setExcludeDoc2molIds] = useState<number[]>([]);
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

  // Local QSAR Trainer Drawer
  const [showQsarForm, setShowQsarForm] = useState(false);
  const [qsarName, setQsarName] = useState("");
  const [qsarTarget, setQsarTarget] = useState("");
  const [qsarDoc2molIds, setQsarDoc2molIds] = useState<number[]>([]);
  const [qsarProjectId, setQsarProjectId] = useState<number | "">("");
  const [qsarLabeledText, setQsarLabeledText] = useState("");
  const [qsarBusy, setQsarBusy] = useState(false);
  const [qsarErr, setQsarErr] = useState<string | null>(null);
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
  const qsarElapsed = useElapsedSeconds(qsarBusy);

  useEffect(() => {
    try {
      localStorage.setItem("mollab_discovery_view_v1", hitsViewMode);
    } catch {
      // non-fatal
    }
  }, [hitsViewMode]);

  const refreshMetadata = useCallback(async () => {
    const [rRuns, rQsar, rDoc, rMoa] = await Promise.allSettled([
      mollabApi.listDiscoveryRuns(30),
      mollabApi.listQsarModels(),
      mollabApi.listDoc2MolExtractions(30),
      mollabApi.listMoaGroups(),
    ]);
    if (rRuns.status === "fulfilled") {
      setRuns(rRuns.value);
      if (!screenRes && rRuns.value.length > 0) {
        mollabApi
          .getDiscoveryRun(rRuns.value[0].id)
          .then((loaded) => {
            setScreenRes(loaded);
            setShowFunnelConfig(false);
          })
          .catch(() => {});
      }
    }
    if (rQsar.status === "fulfilled") setQsarModels(rQsar.value);
    if (rDoc.status === "fulfilled") setDoc2molRuns(rDoc.value);
    if (rMoa.status === "fulfilled") setMoaGroups(rMoa.value);
  }, [screenRes]);

  useEffect(() => {
    void refreshMetadata();
  }, [refreshMetadata]);

  useEffect(() => {
    if (activeProjectId != null && activeProjectId !== "" && qsarProjectId === "") {
      setQsarProjectId(activeProjectId);
    }
  }, [activeProjectId, qsarProjectId]);

  useEffect(() => {
    if (!incomingHandOff) return;
    if (incomingHandOff.qsarExtractionId) {
      const id = incomingHandOff.qsarExtractionId;
      setShowQsarForm(true);
      setQsarDoc2molIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
    if (incomingHandOff.excludeExtractionId) {
      const id = incomingHandOff.excludeExtractionId;
      setShowFunnelConfig(true);
      setFilterPatentOverlaps(true);
      setExcludeDoc2molIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
    onClearIncomingHandOff?.();
  }, [incomingHandOff, onClearIncomingHandOff]);

  useEffect(() => {
    if (activeSmiles) {
      setReferenceSmiles(activeSmiles);
    }
  }, [activeSmiles]);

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
      const res = await mollabApi.runWideNetScreen({
        file: libraryFile,
        runName: runName.trim() || undefined,
        domainProfile,
        includeStarterLibrary: includeStarter,
        includeLocalAgroPool,
        moaGroupCode,
        rawSmilesText: rawSmilesText.trim(),
        publicQuery: publicQuery.trim(),
        publicLimit: 60,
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
        setQsarCliffsData(null);
        setQsarCliffsErr(null);
      }
      await refreshMetadata();
    } catch {
      // non-fatal
    }
  };

  const handleTrainQsar = async () => {
    if (!qsarName.trim()) {
      setQsarErr("Enter a name for the QSAR model.");
      return;
    }
    setQsarBusy(true);
    setQsarErr(null);
    try {
      const created = await mollabApi.trainQsarModel({
        name: qsarName.trim(),
        target_name: qsarTarget.trim(),
        domain_profile: domainProfile,
        doc2mol_extraction_ids: qsarDoc2molIds,
        project_id: qsarProjectId === "" ? null : Number(qsarProjectId),
        labeled_text: qsarLabeledText.trim(),
      });
      setQsarModels((prev) => [created, ...prev]);
      setSelectedQsarId(created.id);
      setShowQsarForm(false);
      setQsarName("");
      setQsarTarget("");
      setQsarLabeledText("");
    } catch (e) {
      setQsarErr(e instanceof Error ? e.message : "QSAR training failed");
    } finally {
      setQsarBusy(false);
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

  const handleSaveHits = async (hitsToSave: WideNetScreenHit[]) => {
    if (!screenRes || hitsToSave.length === 0) return;
    setSavingHits(true);
    setSaveMsg(null);
    try {
      const proj = await mollabApi.createProject({
        name: `${screenRes.run_name.slice(0, 38)} (${new Date().toISOString().slice(11, 16)})`,
        target_name: domainProfile,
        description: `Wide-Net ${screenRes.domain_profile} hits (${hitsToSave.length} compounds)`,
      });
      let count = 0;
      for (const h of hitsToSave.slice(0, 30)) {
        await mollabApi.saveCompound({
          project_id: proj.id,
          name: h.name.slice(0, 48),
          smiles: h.canonical_smiles,
          notes: `Score=${h.composite_score} · ${h.source}${h.moa_code ? ` · ${h.moa_code}` : ""}${h.agro ? ` · ${h.agro.mobility_class}` : ""}`,
          tags: [domainProfile, "wide-net", ...(h.moa_code ? [h.moa_code] : [])],
          include_admet: true,
        });
        count++;
      }
      onLibraryChanged();
      setSaveMsg(`Saved ${count} hits to Library project '${proj.name}'.`);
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

  return (
    <div className="space-y-4 text-xs">
      {/* COMPACT TOP SWITCHER BAR: CAMPAIGNS + LOCAL QSAR + SETUP TOGGLE */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
            {/* Campaign Switcher */}
            <div className="flex items-center gap-1.5 min-w-0 flex-1 basis-[260px] max-w-md">
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 uppercase tracking-wider shrink-0">
                <Radar className="w-3.5 h-3.5 text-emerald-400" />
                <span>Campaign ({runs.length})</span>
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

            {/* Local QSAR Switcher */}
            <div className="flex items-center gap-1.5 min-w-0 flex-1 basis-[250px] max-w-md">
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 uppercase tracking-wider shrink-0">
                <Brain className="w-3.5 h-3.5 text-violet-400" />
                <span>QSAR ({qsarModels.length})</span>
              </div>
              <select
                value={selectedQsarId}
                onChange={(e) => {
                  setSelectedQsarId(e.target.value ? Number(e.target.value) : "");
                  setQsarCliffsData(null);
                  setQsarCliffsErr(null);
                }}
                className="flex-1 min-w-0 w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-violet-200 text-[11.5px]"
              >
                <option value="">No Local QSAR Model</option>
                {qsarModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (n={m.n_train}
                    {m.r2_cv != null ? `, R²=${m.r2_cv}` : ""})
                  </option>
                ))}
              </select>
              {selectedQsarId !== "" && (
                <button
                  type="button"
                  title="Delete selected QSAR model"
                  onClick={() => void handleDeleteQsarModel(Number(selectedQsarId))}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowQsarForm((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold text-[11px] shrink-0 transition ${
                  showQsarForm
                    ? "bg-violet-500/25 border-violet-500/60 text-violet-100"
                    : "bg-violet-500/15 hover:bg-violet-500/25 border-violet-500/40 text-violet-200"
                }`}
              >
                {showQsarForm ? <ChevronDown className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                Train QSAR
              </button>
            </div>
          </div>

          {/* Right-side Funnel Setup Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-emerald-500/35 text-emerald-200 font-semibold text-[11px]">
              {DOMAIN_PROFILES.find((p) => p.id === domainProfile)?.label ?? domainProfile}
            </span>
            {screenRes && (
              <button
                type="button"
                onClick={() => setShowFunnelConfig((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold text-[11px] transition ${
                  showFunnelConfig
                    ? "bg-slate-800 border-slate-600 text-slate-100"
                    : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                {showFunnelConfig ? "Hide Config" : "Configure Screen"}
              </button>
            )}
            {screenRes && !showFunnelConfig && (
              <button
                type="button"
                onClick={() => setShowFunnelConfig(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px]"
              >
                <Plus className="w-3.5 h-3.5" />
                New Screen
              </button>
            )}
          </div>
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

        {/* COLLAPSIBLE INLINE QSAR TRAINER */}
        {showQsarForm && (
          <div className="bg-slate-900/75 border border-violet-500/35 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-violet-200 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <Brain className="w-3.5 h-3.5 text-violet-400" />
                Train Local Series QSAR Regressor (Ridge + RandomForest + Conformal 90% CI)
              </div>
              <button
                type="button"
                onClick={() => setShowQsarForm(false)}
                className="text-[11px] text-slate-400 hover:text-slate-200 underline"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={qsarName}
                    onChange={(e) => setQsarName(e.target.value)}
                    placeholder="Model name (e.g. HPPD Triketone QSAR)"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  />
                  <input
                    type="text"
                    value={qsarTarget}
                    onChange={(e) => setQsarTarget(e.target.value)}
                    placeholder="Target (e.g. HPPD / SDHI / COX-2)"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                  />
                </div>
                {doc2molRuns.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10.5px] text-slate-400">From Doc2Mol Patents/Papers:</div>
                    <div className="max-h-24 overflow-y-auto space-y-1 bg-slate-950/60 border border-slate-800 rounded p-2">
                      {doc2molRuns.map((d) => (
                        <label key={d.id} className="flex items-center gap-1.5 text-[10.5px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={qsarDoc2molIds.includes(d.id)}
                            onChange={() => toggleDoc2molId(d.id, qsarDoc2molIds, setQsarDoc2molIds)}
                            className="rounded border-slate-700 bg-slate-950"
                          />
                          <span className="truncate">{d.document_title}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="md:col-span-7 space-y-2">
                {projects.length > 0 && (
                  <select
                    value={qsarProjectId}
                    onChange={(e) => setQsarProjectId(e.target.value ? Number(e.target.value) : "")}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                  >
                    <option value="">Optional: Library Project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
                <textarea
                  rows={3}
                  value={qsarLabeledText}
                  onChange={(e) => setQsarLabeledText(e.target.value)}
                  placeholder={"Optional rows (>=6 total SMILES, pChEMBL):\nO=C(O)COc1ccc(Cl)cc1Cl, 6.4\n..."}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {qsarErr ? <div className="text-[10.5px] text-rose-300">{qsarErr}</div> : <span />}
                  <button
                    type="button"
                    disabled={qsarBusy}
                    onClick={() => void handleTrainQsar()}
                    className="px-4 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
                  >
                    {qsarBusy
                      ? `Fitting Ridge + RF Ensemble... (${formatElapsed(qsarElapsed)})`
                      : "Train Local QSAR"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MAIN WIDE-NET DISCOVERY FUNNEL */}
      <section className="space-y-4">
        {(showFunnelConfig || !screenRes) && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radar className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-100">
                Wide-Net Hit Discovery Funnel
              </h2>
              <InfoTooltip term="admet_physchem" showIcon>
                <span className="text-[11px] text-slate-400">
                  Ingest SDF/CSV/ChEMBL + BRICS scaffold hops &rarr; Patent Novelty &amp; Tice/Ro5 Filter &rarr; 3D USRCAT + Local QSAR + GPU ADMET-AI
                </span>
              </InfoTooltip>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-emerald-500/35 text-emerald-200 font-semibold text-[11px]">
                {DOMAIN_PROFILES.find((p) => p.id === domainProfile)?.label ?? domainProfile}
              </span>
            </div>
          </div>

          {isAgro && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2.5 space-y-2">
              {moaGroups.length > 0 ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span className="font-semibold text-emerald-300 mr-1">
                        MoA Catalog ({moaGroups.length} groups):
                      </span>
                      {(["ALL", "HRAC", "FRAC", "IRAC"] as const).map((sys) => (
                        <button
                          key={sys}
                          type="button"
                          onClick={() => setMoaSystemFilter(sys)}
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
                        const grp = moaGroups.find((g) => g.code_display === code);
                        if (grp) {
                          setPublicQuery(grp.chembl_query);
                          if (grp.sample_actives[0]?.canonical_smiles) {
                            setReferenceSmiles(grp.sample_actives[0].canonical_smiles);
                          }
                        }
                      }}
                      className="flex-1 min-w-[240px] max-w-md px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 text-[11px]"
                    >
                      <option value="">Select HRAC / FRAC / IRAC Target Group...</option>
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
                              if (!sel) {
                                setPublicQuery(moa.query);
                                if (moa.smiles) setReferenceSmiles(moa.smiles);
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

          {/* 3-Column Funnel Config */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* Col 1: Candidate Libraries */}
            <div className="lg:col-span-4 bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2">
              <div className="font-semibold text-cyan-300 uppercase text-[10.5px] tracking-wider">
                1. Wide-Net Sources
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStarter}
                  onChange={(e) => setIncludeStarter(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Include Built-in Agro &amp; Natural-Product Pool (30 scaffolds)</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] text-cyan-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeLocalAgroPool}
                  onChange={(e) => setIncludeLocalAgroPool(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Include Local mollab.db Agro Pool (MoA / ApisTox / EFSA)</span>
              </label>
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border border-dashed border-slate-700 hover:border-cyan-500/60 rounded-lg px-2.5 py-2 cursor-pointer flex items-center gap-2 text-[11px] text-slate-300"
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
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 placeholder:text-slate-500"
              />
              <textarea
                rows={2}
                value={rawSmilesText}
                onChange={(e) => setRawSmilesText(e.target.value)}
                placeholder="Optional extra SMILES lines (SMILES [name])..."
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-slate-200"
              />
            </div>

            {/* Col 2: BRICS Scaffold Hopping & 3D Shape Reference */}
            <div className="lg:col-span-4 bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-300 uppercase text-[10.5px] tracking-wider">
                  2. BRICS Hops &amp; 3D Shape
                </span>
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
                  className="text-[10px] text-emerald-300 hover:underline"
                >
                  Fill {isAgro ? "Agro" : "Active"} Seeds
                </button>
              </div>
              <textarea
                rows={2}
                value={bricsSeedsText}
                onChange={(e) => setBricsSeedsText(e.target.value)}
                placeholder="BRICS seed SMILES (recombines fragments into novel cores)..."
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
              />
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400">Max Hops:</span>
                <input
                  type="number"
                  min={5}
                  max={150}
                  value={bricsMax}
                  onChange={(e) => setBricsMax(Number(e.target.value) || 40)}
                  className="w-16 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                />
              </div>
              <input
                type="text"
                value={referenceSmiles}
                onChange={(e) => setReferenceSmiles(e.target.value)}
                placeholder="3D USRCAT / 2D Reference Active SMILES"
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-cyan-200"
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

            {/* Col 3: Patent White-Space + QSAR + GPU ADMET */}
            <div className="lg:col-span-4 bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2">
              <div className="font-semibold text-violet-300 uppercase text-[10.5px] tracking-wider flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" />
                3. Patent Filter &amp; Tier-2 GPU
              </div>
              {doc2molRuns.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] text-slate-400">Flag/Exclude Known Patent Space (Doc2Mol):</div>
                  <div className="max-h-16 overflow-y-auto space-y-0.5 bg-slate-950/60 border border-slate-800 rounded p-1.5">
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
                  <span>Drop Tanimoto &gt;</span>
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0.25}
                  max={0.95}
                  value={patentCutoff}
                  onChange={(e) => setPatentCutoff(Number(e.target.value) || 0.55)}
                  className="w-16 px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-amber-200"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedQsarId}
                  onChange={(e) => {
                    setSelectedQsarId(e.target.value ? Number(e.target.value) : "");
                    setQsarCliffsData(null);
                    setQsarCliffsErr(null);
                  }}
                  className="flex-1 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-violet-200"
                >
                  <option value="">No Local QSAR Model</option>
                  {qsarModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (n={m.n_train})
                    </option>
                  ))}
                </select>
                {selectedQsarId !== "" && (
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
                    className="px-2 py-1.5 rounded bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 text-[10.5px] font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    {qsarCliffsLoading ? "Mining..." : "MMP Cliffs"}
                  </button>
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
              <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictAlertSuites}
                  onChange={(e) => setStrictAlertSuites(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Include Strict NIH &amp; ChEMBL Filter Suites</span>
              </label>
            </div>
          </div>

          {/* Launch Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="text"
              value={runName}
              onChange={(e) => setRunName(e.target.value)}
              placeholder={`Campaign name (e.g. ${isAgro ? "Pre-emergent Herbicide Hop Screen" : "Wide-Net Scaffold Screen"})`}
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Top hits:</span>
              <input
                type="number"
                min={5}
                max={80}
                value={topN}
                onChange={(e) => setTopN(Number(e.target.value) || 30)}
                className="w-14 px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              />
            </div>
            <button
              type="button"
              disabled={screening}
              onClick={() => void handleRunFunnel()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {screening
                ? `Screening Funnel... (${formatElapsed(screenElapsed)})`
                : "Run Wide-Net Screen"}
            </button>
          </div>

          {screenErr && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
              {screenErr}
            </div>
          )}
        </div>
        )}

        {!(showFunnelConfig || !screenRes) && screenErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {screenErr}
          </div>
        )}

        {/* SCREENING RESULTS & FUNNEL TELEMETRY */}
        {screenRes && (
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-100">{screenRes.run_name}</h3>
                <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                  <span>Mode: <strong className="text-emerald-300">{screenRes.domain_profile}</strong></span>
                  {screenRes.summary.admet_device && (
                    <span className="inline-flex items-center gap-1 text-cyan-300">
                      <Cpu className="w-3 h-3" /> {screenRes.summary.admet_device}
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
                    <Bookmark className="w-3.5 h-3.5" />
                    {savingHits
                      ? "Saving..."
                      : selectedHitObjects.length > 0
                      ? `Save Selected (${selectedHitObjects.length})`
                      : "Save Top 20 to Library"}
                  </button>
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
                      <th className="w-[84px] px-2 py-2.5 sticky right-0 z-10 bg-slate-900 border-l border-slate-800">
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
                                className="w-20 h-14 rounded-md bg-white p-0.5 border border-slate-700 overflow-hidden shrink-0 [&>svg]:w-full [&>svg]:h-full"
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
                                className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                              >
                                <FlaskConical className="w-3 h-3" />
                                Profile
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenInLeadLab(h.canonical_smiles, h.name)}
                                className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10px]"
                              >
                                <Activity className="w-3 h-3" />
                                Evolve
                              </button>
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
                          className="w-full h-28 rounded-lg bg-white p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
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
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10.5px] font-semibold"
                        >
                          <FlaskConical className="w-3 h-3" />
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInLeadLab(h.canonical_smiles, h.name)}
                          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10.5px] font-semibold"
                        >
                          <Activity className="w-3 h-3" />
                          Evolve
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
