import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Bookmark,
  Brain,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileUp,
  FlaskConical,
  GitCompare,
  Layers,
  Plus,
  Radar,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { DOMAIN_PROFILES, EXAMPLE_AGRO_ACTIVES, mollabApi } from "../api";
import { InfoTooltip } from "../components/InfoTooltip";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  DiscoveryRunSummary,
  Doc2MolExtractionSummary,
  DomainProfileId,
  ProjectRecord,
  QsarModelSummary,
  WideNetScreenResponse,
} from "../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile: DomainProfileId;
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [libraryFile, setLibraryFile] = useState<File | null>(null);
  const [rawSmilesText, setRawSmilesText] = useState("");
  const [publicQuery, setPublicQuery] = useState("");
  const [bricsSeedsText, setBricsSeedsText] = useState("");
  const [bricsMax, setBricsMax] = useState(40);

  // Funnel Scoring & Patent Exclusion
  const [referenceSmiles, setReferenceSmiles] = useState(activeSmiles);
  const [use3dUsrcat, setUse3dUsrcat] = useState(true);
  const [selectedQsarId, setSelectedQsarId] = useState<number | "">("");
  const [excludeDoc2molIds, setExcludeDoc2molIds] = useState<number[]>([]);
  const [excludeSmilesText, setExcludeSmilesText] = useState("");
  const [filterPatentOverlaps, setFilterPatentOverlaps] = useState(false);
  const [patentCutoff, setPatentCutoff] = useState(0.55);
  const [pruneHighAlerts, setPruneHighAlerts] = useState(false);
  const [strictAlertSuites, setStrictAlertSuites] = useState(false);
  const [runAdmet, setRunAdmet] = useState(true);
  const [topN, setTopN] = useState(30);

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
  const [selectedMoaCode, setSelectedMoaCode] = useState<string>("");
  const screenElapsed = useElapsedSeconds(screening);
  const qsarElapsed = useElapsedSeconds(qsarBusy);

  const refreshMetadata = useCallback(async () => {
    const [rRuns, rQsar, rDoc] = await Promise.allSettled([
      mollabApi.listDiscoveryRuns(30),
      mollabApi.listQsarModels(),
      mollabApi.listDoc2MolExtractions(30),
    ]);
    if (rRuns.status === "fulfilled") {
      setRuns(rRuns.value);
      if (!screenRes && rRuns.value.length > 0) {
        mollabApi.getDiscoveryRun(rRuns.value[0].id).then(setScreenRes).catch(() => {});
      }
    }
    if (rQsar.status === "fulfilled") setQsarModels(rQsar.value);
    if (rDoc.status === "fulfilled") setDoc2molRuns(rDoc.value);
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
      });
      setScreenRes(res);
      await refreshMetadata();
    } catch (e) {
      setScreenErr(e instanceof Error ? e.message : "Wide-net discovery screen failed");
    } finally {
      setScreening(false);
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

  const handleSaveTopHits = async () => {
    if (!screenRes || screenRes.hits.length === 0) return;
    setSavingHits(true);
    setSaveMsg(null);
    try {
      const proj = await mollabApi.createProject({
        name: `${screenRes.run_name.slice(0, 38)} (${new Date().toISOString().slice(11, 16)})`,
        target_name: domainProfile,
        description: `Wide-Net ${screenRes.domain_profile} hits (${screenRes.hits.length} compounds)`,
      });
      let count = 0;
      for (const h of screenRes.hits.slice(0, 20)) {
        await mollabApi.saveCompound({
          project_id: proj.id,
          name: h.name.slice(0, 48),
          smiles: h.canonical_smiles,
          notes: `Score=${h.composite_score} · ${h.source}${h.agro ? ` · ${h.agro.mobility_class}` : ""}`,
          tags: [domainProfile, "wide-net"],
          include_admet: true,
        });
        count++;
      }
      onLibraryChanged();
      setSaveMsg(`Saved top ${count} hits to Library project '${proj.name}'.`);
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : "Could not save hits.");
    } finally {
      setSavingHits(false);
    }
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
      {/* LEFT RAIL: CAMPAIGN HISTORY + LOCAL QSAR MODELS */}
      <aside className="lg:col-span-3 space-y-4">
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="font-semibold text-slate-200 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
            <Radar className="w-3.5 h-3.5 text-emerald-400" />
            Screening Campaigns ({runs.length})
          </div>
          {runs.length === 0 ? (
            <div className="text-slate-500 py-3 text-center">
              Run a wide-net funnel on the right to save ranked hit lists here.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-0.5">
              {runs.map((r) => (
                <div
                  key={r.id}
                  onClick={() => void mollabApi.getDiscoveryRun(r.id).then(setScreenRes).catch(() => {})}
                  className={`group cursor-pointer p-2 rounded-lg border transition space-y-0.5 ${
                    screenRes?.id === r.id
                      ? "bg-emerald-500/15 border-emerald-500/50 text-slate-100"
                      : "bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <div className="font-semibold truncate">{r.run_name}</div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void mollabApi.deleteDiscoveryRun(r.id).then(refreshMetadata);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>{r.domain_profile}</span>
                    <span className="text-emerald-300 font-semibold">
                      {r.input_count} &rarr; {r.returned_count} hits
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* LOCAL SERIES QSAR MODELS */}
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-slate-200 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5 text-violet-400" />
              Local QSAR Models ({qsarModels.length})
            </div>
            <button
              type="button"
              onClick={() => setShowQsarForm((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 font-semibold text-[10px]"
            >
              {showQsarForm ? <ChevronDown className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
              Train
            </button>
          </div>

          {showQsarForm && (
            <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-2">
              <input
                type="text"
                value={qsarName}
                onChange={(e) => setQsarName(e.target.value)}
                placeholder="Model name (e.g. HPPD Triketone QSAR)"
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
              />
              <input
                type="text"
                value={qsarTarget}
                onChange={(e) => setQsarTarget(e.target.value)}
                placeholder="Target (e.g. HPPD / SDHI / COX-2)"
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
              />
              {doc2molRuns.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] text-slate-400">From Doc2Mol Patents/Papers:</div>
                  <div className="max-h-24 overflow-y-auto space-y-1">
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
              {projects.length > 0 && (
                <select
                  value={qsarProjectId}
                  onChange={(e) => setQsarProjectId(e.target.value ? Number(e.target.value) : "")}
                  className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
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
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
              />
              {qsarErr && <div className="text-[10.5px] text-rose-300">{qsarErr}</div>}
              <button
                type="button"
                disabled={qsarBusy}
                onClick={() => void handleTrainQsar()}
                className="w-full py-1.5 rounded bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold"
              >
                {qsarBusy
                  ? `Fitting Ridge + RF Ensemble... (${formatElapsed(qsarElapsed)})`
                  : "Train Local QSAR"}
              </button>
            </div>
          )}

          {qsarModels.length === 0 ? (
            <div className="text-slate-500 text-[11px]">
              Train a Ridge+RandomForest QSAR regressor from Doc2Mol extractions or bioassay rows.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[220px] overflow-y-auto">
              {qsarModels.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setSelectedQsarId(selectedQsarId === m.id ? "" : m.id)}
                  className={`group cursor-pointer p-2 rounded-lg border transition space-y-0.5 ${
                    selectedQsarId === m.id
                      ? "bg-violet-500/15 border-violet-500/50 text-slate-100"
                      : "bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <div className="font-semibold truncate">{m.name}</div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void mollabApi.deleteQsarModel(m.id).then(refreshMetadata);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    n={m.n_train}
                    {m.r2_cv != null ? ` · CV R²=${m.r2_cv}` : ""}
                    {m.rmse_cv != null ? ` · RMSE=${m.rmse_cv}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* MAIN WIDE-NET DISCOVERY FUNNEL */}
      <section className="lg:col-span-9 space-y-4">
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
            <div className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                <span className="font-semibold text-emerald-300 mr-1">Crop MoA Focus:</span>
                {AGRO_MOA_PRESETS.map((moa) => {
                  const sel = selectedMoaCode === moa.code;
                  return (
                    <button
                      key={moa.code}
                      type="button"
                      onClick={() => {
                        setSelectedMoaCode(sel ? "" : moa.code);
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
              {selectedMoaCode && (
                <div className="text-[10.5px] text-amber-200/90">
                  <strong>{selectedMoaCode} TSR Context:</strong>{" "}
                  {AGRO_MOA_PRESETS.find((m) => m.code === selectedMoaCode)?.tsrTip}
                </div>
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
                <span>Score 3D USRCAT Pharmacophore Shape vs Reference</span>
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
              <select
                value={selectedQsarId}
                onChange={(e) => setSelectedQsarId(e.target.value ? Number(e.target.value) : "")}
                className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-violet-200"
              >
                <option value="">No Local QSAR Model</option>
                {qsarModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} (n={m.n_train})
                  </option>
                ))}
              </select>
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
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSendHitsToCompare(
                        screenRes.hits.slice(0, 12).map((h) => ({
                          name: `#${h.rank} ${h.name}`.slice(0, 28),
                          smiles: h.canonical_smiles,
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    Send Top 12 to Analog Matrix
                  </button>
                  <button
                    type="button"
                    disabled={savingHits}
                    onClick={() => void handleSaveTopHits()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {savingHits ? "Saving..." : "Save Top 20 to Library"}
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
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-cyan-300">
                Tier-2 GPU/3D Scored: <strong>{screenRes.summary.tier2_scored_count}</strong>
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="text-emerald-300 font-semibold">
                Ranked Hits: <strong>{screenRes.summary.returned_count}</strong>
              </span>
            </div>

            {saveMsg && <div className="text-emerald-300">{saveMsg}</div>}
            {screenRes.warnings.length > 0 && (
              <div className="text-[11px] text-amber-300">{screenRes.warnings.join(" | ")}</div>
            )}

            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="px-2.5 py-2">Rank / Structure</th>
                    <th className="px-2.5 py-2">Hit / Source / SMILES</th>
                    <th className="px-2.5 py-2">Score</th>
                    <th className="px-2.5 py-2">
                      {screenRes.domain_profile.startsWith("agro_") ? "Plant Mobility & Tice / Env" : "Physchem & QED"}
                    </th>
                    <th className="px-2.5 py-2">3D USRCAT / Novelty / QSAR</th>
                    <th className="px-2.5 py-2">Mammalian Safety</th>
                    <th className="px-2.5 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 tabular-nums">
                  {screenRes.hits.map((h) => (
                    <tr key={`${h.rank}-${h.canonical_smiles}`} className="hover:bg-slate-900/50">
                      <td className="px-2.5 py-1.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-emerald-300 w-6">#{h.rank}</span>
                          <div
                            className="w-20 h-14 rounded bg-white p-0.5 border border-slate-700 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
                            dangerouslySetInnerHTML={{ __html: h.svg }}
                          />
                        </div>
                      </td>
                      <td className="px-2.5 py-2 max-w-[190px]">
                        <div className="font-semibold text-slate-100 truncate">{h.name}</div>
                        <div className="text-[10px] text-cyan-300">{h.source}</div>
                        <div className="text-[10px] text-slate-500 font-mono truncate">{h.canonical_smiles}</div>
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
                      <td className="px-2.5 py-2">
                        <div className="text-sm font-bold text-emerald-300">{h.composite_score}</div>
                        <div className="text-[10px] text-slate-400">Domain {h.domain_score}</div>
                      </td>
                      <td className="px-2.5 py-2">
                        {screenRes.domain_profile.startsWith("agro_") && h.agro ? (
                          <div className="space-y-0.5">
                            <div className="text-cyan-200 font-semibold">{h.agro.mobility_class}</div>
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
                      </td>
                      <td className="px-2.5 py-2 space-y-0.5">
                        {(h.usrcat_sim != null || h.tanimoto_2d != null) && (
                          <div className="text-[10.5px] text-slate-200">
                            {h.usrcat_sim != null ? `3D ${h.usrcat_sim}` : ""}{" "}
                            {h.tanimoto_2d != null ? `· 2D ${h.tanimoto_2d}` : ""}
                          </div>
                        )}
                        <div className="text-[10px] text-amber-200">{h.patent_novelty_flag}</div>
                        {h.predicted_pchembl != null && (
                          <div className="text-[10.5px] text-violet-300 font-semibold">
                            Pred pChEMBL {h.predicted_pchembl}
                            {h.qsar_uncertainty != null ? ` (±${h.qsar_uncertainty})` : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2">
                        {h.agro?.mammalian_safety_score != null ? (
                          <div>
                            <div className="font-semibold text-emerald-300">
                              {h.agro.mammalian_safety_score}/100 Safe
                            </div>
                            <div className="text-[10px] text-slate-400">
                              AMES {h.ames_prob ?? "—"} · hERG {h.herg_prob ?? "—"}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="flex flex-col gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenProfiler(h.canonical_smiles, h.name)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                          >
                            <FlaskConical className="w-3 h-3" />
                            Profile
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenInLeadLab(h.canonical_smiles, h.name)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10px]"
                          >
                            <Activity className="w-3 h-3" />
                            Evolve
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
