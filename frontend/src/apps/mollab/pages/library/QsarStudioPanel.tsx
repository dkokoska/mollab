import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Brain,
  CheckCircle2,
  Compass,
  FileUp,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { QsarInspectorPanel } from "../../components/QsarInspectorPanel";
import type {
  CustomDatasetPreviewResponse,
  CustomDatasetRecord,
  Doc2MolExtractionSummary,
  DomainProfileId,
  FeaturizerBenchmarkResponse,
  FeaturizersStatusResponse,
  ProjectRecord,
  QsarModelSummary,
} from "../../types";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile: DomainProfileId;
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  audience?: "dual" | "plain" | "chemist";
  incomingDoc2MolId?: number | null;
  incomingPastedCsv?: { csv: string; name: string; seq: number } | null;
  onClearIncomingDoc2Mol?: () => void;
  onClearIncomingPastedCsv?: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenDiscovery?: () => void;
}

type SourceMode = "experimental" | "file" | "project" | "doc2mol" | "custom_dataset" | "paste";

const SOURCE_TABS: { id: SourceMode; label: string }[] = [
  { id: "experimental", label: "Experimental (IUCLID / OECD)" },
  { id: "file", label: "CSV / TSV / SDF" },
  { id: "project", label: "Library Project" },
  { id: "doc2mol", label: "Doc2Mol Patents" },
  { id: "custom_dataset", label: "Custom Dataset" },
  { id: "paste", label: "Paste SMILES" },
];

export const QsarStudioPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile,
  projects,
  activeProjectId,
  audience = "dual",
  incomingDoc2MolId,
  incomingPastedCsv,
  onClearIncomingDoc2Mol,
  onClearIncomingPastedCsv,
  onOpenProfiler,
  onOpenDiscovery,
}) => {
  const [qsarModels, setQsarModels] = useState<QsarModelSummary[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<number | "">("");
  const [doc2molRuns, setDoc2molRuns] = useState<Doc2MolExtractionSummary[]>([]);
  const [customDatasets, setCustomDatasets] = useState<CustomDatasetRecord[]>([]);
  const [featurizersStatus, setFeaturizersStatus] = useState<FeaturizersStatusResponse | null>(null);
  const [pasteHandoffNote, setPasteHandoffNote] = useState<string | null>(null);

  // Step 1: Single Active Data Source
  const [sourceMode, setSourceMode] = useState<SourceMode>("experimental");
  const [expEndpoint, setExpEndpoint] = useState("log_kow");
  const [expMaxKlimisch, setExpMaxKlimisch] = useState<string>("2");
  const [expText, setExpText] = useState("");
  const [expMsg, setExpMsg] = useState<string | null>(null);
  const [expBusy, setExpBusy] = useState(false);

  const [rawFileText, setRawFileText] = useState("");
  const [rawFileName, setRawFileName] = useState("");
  const [filePreview, setFilePreview] = useState<CustomDatasetPreviewResponse | null>(null);
  const [smilesCol, setSmilesCol] = useState("");
  const [targetCol, setTargetCol] = useState("");
  const [nameCol, setNameCol] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [projectId, setProjectId] = useState<number | "">(activeProjectId || projects[0]?.id || "");
  const [doc2molIds, setDoc2molIds] = useState<number[]>([]);
  const [customDsId, setCustomDsId] = useState<number | "">("");
  const [pastedText, setPastedText] = useState("");

  // Step 2: Model Config & Unified Auto-Benchmark + Train
  const [modelName, setModelName] = useState("");
  const [targetName, setTargetName] = useState("");
  const [taskType, setTaskType] = useState<"auto" | "regression" | "classification">("auto");
  const [targetUnits, setTargetUnits] = useState("");
  const [direction, setDirection] = useState<"auto" | "higher" | "lower">("auto");
  const [autoBenchmark, setAutoBenchmark] = useState(true);
  const [splitMode, setSplitMode] = useState<"scaffold" | "random">("scaffold");
  const [featurizerKey, setFeaturizerKey] = useState("morgan_physchem");
  const [showAdvConfig, setShowAdvConfig] = useState(false);

  const [busy, setBusy] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [benchRes, setBenchRes] = useState<FeaturizerBenchmarkResponse | null>(null);
  const elapsedSec = useElapsedSeconds(busy);

  const autoPulledRef = useRef(false);

  const loadMetadata = useCallback(async () => {
    if (IS_STANDALONE) return;
    const [rM, rD, rC, rF] = await Promise.allSettled([
      mollabApi.listQsarModels(),
      mollabApi.listDoc2MolExtractions(30),
      mollabApi.listCustomDatasets(),
      mollabApi.listFeaturizers(),
    ]);
    if (rM.status === "fulfilled") {
      setQsarModels(rM.value);
      setSelectedModelId((prev) => (prev === "" && rM.value[0]?.id ? rM.value[0].id : prev));
    }
    if (rD.status === "fulfilled") setDoc2molRuns(rD.value);
    if (rC.status === "fulfilled") setCustomDatasets(rC.value.datasets);
    if (rF.status === "fulfilled") setFeaturizersStatus(rF.value);
  }, []);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (incomingDoc2MolId) {
      setSourceMode("doc2mol");
      setDoc2molIds((prev) => (prev.includes(incomingDoc2MolId) ? prev : [...prev, incomingDoc2MolId]));
      onClearIncomingDoc2Mol?.();
    }
  }, [incomingDoc2MolId, onClearIncomingDoc2Mol]);

  useEffect(() => {
    if (incomingPastedCsv?.csv) {
      setSourceMode("paste");
      setPastedText(incomingPastedCsv.csv);
      setModelName(incomingPastedCsv.name || "Compare Series pChEMBL QSAR");
      setTargetName("pChEMBL");
      setTargetUnits("pChEMBL");
      const nRows = incomingPastedCsv.csv.split(/\r?\n/).filter((l) => l.trim()).length;
      setPasteHandoffNote(
        `Pre-loaded ${nRows} labeled compound${nRows === 1 ? "" : "s"} from Analog Matrix into Paste SMILES.`
      );
      onClearIncomingPastedCsv?.();
    }
  }, [incomingPastedCsv, onClearIncomingPastedCsv]);

  const handleLoadExperimental = useCallback(
    async (epOverride?: string, klimischOverride?: string) => {
      if (IS_STANDALONE) return;
      const ep = epOverride ?? expEndpoint;
      const kl = klimischOverride ?? expMaxKlimisch;
      setExpBusy(true);
      setErr(null);
      try {
        const res = await mollabApi.extractExperimentalQsarDataset({
          endpoint_key: ep,
          max_klimisch: kl === "all" ? null : Number(kl),
          include_oecd: true,
          include_wetlab: true,
        });
        setExpText(res.labeled_text || "");
        if (res.row_count > 0) {
          setModelName(`${res.endpoint_label} QSAR`);
          setTargetName(res.endpoint_label);
          setTargetUnits(res.units || "");
          setExpMsg(
            `Loaded ${res.row_count} experimental rows (${res.iuclid_rows} IUCLID · ${res.oecd_rows} OECD DB · ${res.wetlab_rows} Wet-Lab).`
          );
        } else {
          setExpMsg(
            `0 rows found for ${res.endpoint_label}. Import .i6z dossiers or run Live OECD assessments first.`
          );
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to extract experimental training rows");
      } finally {
        setExpBusy(false);
      }
    },
    [expEndpoint, expMaxKlimisch]
  );

  useEffect(() => {
    if (!IS_STANDALONE && sourceMode === "experimental" && !autoPulledRef.current && !expText.trim()) {
      autoPulledRef.current = true;
      void handleLoadExperimental();
    }
  }, [sourceMode, expText, handleLoadExperimental]);

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setErr(null);
    try {
      const txt = await file.text();
      setRawFileText(txt);
      setRawFileName(file.name);
      if (!modelName.trim()) {
        setModelName(`${file.name.replace(/\.[^.]+$/, "")} QSAR`);
      }
      const prev = await mollabApi.previewCustomDataset({ file });
      setFilePreview(prev);
      setSmilesCol(prev.suggested_smiles_col || "");
      setNameCol(prev.suggested_name_col || "");
      setTargetCol(prev.suggested_target_col || "");
      if (!targetName.trim() && prev.suggested_target_col) {
        setTargetName(prev.suggested_target_col);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to inspect CSV/SDF file");
    }
  };

  const countLines = (txt: string) =>
    txt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => {
        if (!l) return false;
        const parts = l.replace(/\t/g, ",").split(",").map((s) => s.trim()).filter(Boolean);
        return parts.length >= 2 && !/^(smiles|canonical_smiles)$/i.test(parts[0]);
      }).length;

  const readyRowCount = useMemo(() => {
    if (sourceMode === "experimental") return countLines(expText);
    if (sourceMode === "paste") return countLines(pastedText);
    if (sourceMode === "file") return filePreview?.estimated_rows ?? 0;
    if (sourceMode === "project") {
      return projects.find((p) => p.id === Number(projectId))?.compound_count ?? 0;
    }
    if (sourceMode === "doc2mol") {
      return doc2molRuns
        .filter((d) => doc2molIds.includes(d.id))
        .reduce((s, d) => s + (d.validated_count || 0), 0);
    }
    if (sourceMode === "custom_dataset") {
      return customDatasets.find((d) => d.id === Number(customDsId))?.row_count ?? 0;
    }
    return 0;
  }, [sourceMode, expText, pastedText, filePreview, projects, projectId, doc2molRuns, doc2molIds, customDatasets, customDsId]);

  const handleBenchmarkAndTrain = async () => {
    if (!modelName.trim()) {
      setErr("Enter a model name.");
      return;
    }
    setBusy(true);
    setErr(null);
    setNotice(null);
    setBenchRes(null);

    try {
      let chosenFeat = featurizerKey;
      let benchNote = "";

      if (autoBenchmark && sourceMode !== "file") {
        setPhaseLabel("Benchmarking featurizers (CV)...");
        const featKeys = (featurizersStatus?.featurizers ?? [])
          .filter((f) => f.is_baseline || f.default_selected)
          .map((f) => f.key);
        const keysToRun =
          featKeys.length >= 2
            ? featKeys
            : ["morgan_physchem", "morgan_maccs_physchem", "rdkit_2d_rich", "morgan_pharm2d"];
        try {
          const bRes = await mollabApi.benchmarkFeaturizers({
            source_kind:
              sourceMode === "experimental" || sourceMode === "paste" ? "pasted" : sourceMode,
            custom_dataset_id: sourceMode === "custom_dataset" && customDsId !== "" ? Number(customDsId) : null,
            doc2mol_extraction_ids: sourceMode === "doc2mol" ? doc2molIds : undefined,
            project_id: sourceMode === "project" && projectId !== "" ? Number(projectId) : null,
            labeled_text:
              sourceMode === "experimental"
                ? expText.trim()
                : sourceMode === "paste"
                ? pastedText.trim()
                : "",
            featurizer_keys: keysToRun,
            split_mode: splitMode,
            n_splits: 5,
            task_type: taskType,
          });
          setBenchRes(bRes);
          if (bRes.recommended_key) {
            chosenFeat = bRes.recommended_key;
            setFeaturizerKey(chosenFeat);
            benchNote = `Auto-selected winning featurizer '${chosenFeat}' via ${splitMode} CV. `;
          }
        } catch (bErr) {
          benchNote = `Featurizer benchmark skipped (${
            bErr instanceof Error ? bErr.message : "dataset too small for 5-fold CV"
          }); trained directly with '${chosenFeat}'. `;
        }
      }

      setPhaseLabel(`Training QSAR ensemble (${chosenFeat})...`);
      const created = await mollabApi.trainQsarModel({
        name: modelName.trim(),
        target_name: targetName.trim(),
        domain_profile: domainProfile,
        featurizer_key: chosenFeat,
        task_type: taskType,
        target_units: targetUnits.trim(),
        higher_is_better: direction === "auto" ? null : direction === "higher",
        // Strictly send ONLY the active data source's fields
        labeled_text:
          sourceMode === "experimental"
            ? expText.trim()
            : sourceMode === "paste"
            ? pastedText.trim()
            : undefined,
        project_id: sourceMode === "project" && projectId !== "" ? Number(projectId) : null,
        custom_dataset_id:
          sourceMode === "custom_dataset" && customDsId !== "" ? Number(customDsId) : null,
        doc2mol_extraction_ids: sourceMode === "doc2mol" ? doc2molIds : [],
        raw_file_text: sourceMode === "file" ? rawFileText : undefined,
        raw_file_name: sourceMode === "file" ? rawFileName : undefined,
        smiles_col: sourceMode === "file" ? smilesCol : undefined,
        target_col: sourceMode === "file" ? targetCol : undefined,
        name_col: sourceMode === "file" ? nameCol : undefined,
      });

      setQsarModels((prev) => [created, ...prev]);
      setSelectedModelId(created.id);
      setNotice(`${benchNote}Trained & saved '${created.name}' (n=${created.n_train}).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "QSAR training failed");
    } finally {
      setBusy(false);
      setPhaseLabel("");
    }
  };

  const handleDeleteModel = async (id: number) => {
    setErr(null);
    try {
      await mollabApi.deleteQsarModel(id);
      const remaining = qsarModels.filter((m) => m.id !== id);
      setQsarModels(remaining);
      if (Number(selectedModelId) === id) {
        setSelectedModelId(remaining[0]?.id ?? "");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not delete QSAR model");
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {IS_STANDALONE && (
        <div className="bg-amber-950/30 border border-amber-500/35 text-amber-200 rounded-xl px-4 py-3">
          Training new QSAR models and benchmarking featurizers require a live MolLab server.
        </div>
      )}

      {err && (
        <div className="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-2.5">
          {err}
        </div>
      )}

      {notice && (
        <div className="bg-emerald-950/30 border border-emerald-500/40 text-emerald-200 rounded-xl px-4 py-2.5 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Saved QSAR Models */}
        <div className="lg:col-span-4 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold text-slate-100 flex items-center gap-1.5">
              <Brain className="w-4 h-4 text-violet-400" />
              Saved QSAR Models ({qsarModels.length})
            </div>
            {onOpenDiscovery && (
              <button
                type="button"
                onClick={onOpenDiscovery}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold"
              >
                <Compass className="w-3 h-3" />
                Use in Discovery &rarr;
              </button>
            )}
          </div>

          {qsarModels.length === 0 ? (
            <div className="text-[11px] text-slate-400 py-8 text-center">
              No QSAR models trained yet. Pick a data source on the right and click{" "}
              <strong className="text-violet-300">Benchmark &amp; Train Best QSAR</strong>.
            </div>
          ) : (
            <div className="space-y-2 max-h-[26rem] overflow-y-auto pr-1">
              {qsarModels.map((m) => {
                const selected = Number(selectedModelId) === m.id;
                const metric =
                  m.task_type === "classification"
                    ? m.roc_auc_cv != null
                      ? `AUC ${m.roc_auc_cv}`
                      : "Classifier"
                    : m.r2_cv != null
                    ? `R² ${m.r2_cv}`
                    : "Regression";
                return (
                  <div
                    key={m.id}
                    onClick={() => setSelectedModelId(m.id)}
                    className={`cursor-pointer rounded-lg p-3 border transition space-y-1 ${
                      selected
                        ? "bg-violet-500/15 border-violet-500/50"
                        : "bg-slate-900/70 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 truncate">{m.name}</div>
                        <div className="text-[10.5px] text-slate-400 truncate">
                          {m.target_name || "Endpoint"} · n={m.n_train}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleDeleteModel(m.id);
                        }}
                        className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                        title="Delete QSAR model"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-cyan-200 font-mono">
                        {metric}
                      </span>
                      {m.r2_scaffold_cv != null && m.task_type !== "classification" && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-emerald-200 font-mono">
                          Scaf {m.r2_scaffold_cv}
                        </span>
                      )}
                      {m.featurizer_key && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                          {m.featurizer_key}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: 2-Step Unified QSAR & Auto-Benchmark Builder */}
        <div className="lg:col-span-8 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" />
              2-Step QSAR Builder &amp; Auto-Featurizer Benchmark
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-950 border border-slate-700 font-mono text-[11px] text-emerald-300">
              {readyRowCount} training rows ready
            </span>
          </div>

          {/* Step 1: Pick ONE Data Source */}
          <div className="space-y-2.5">
            <div className="text-[10.5px] uppercase tracking-wider font-semibold text-slate-400">
              Step 1 · Choose One Data Source
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SOURCE_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSourceMode(t.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition ${
                    sourceMode === t.id
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-100"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {sourceMode === "experimental" && (
              <div className="bg-slate-950/70 border border-emerald-500/30 rounded-lg p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={expEndpoint}
                    onChange={(e) => {
                      const next = e.target.value;
                      setExpEndpoint(next);
                      void handleLoadExperimental(next, expMaxKlimisch);
                    }}
                    className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100"
                  >
                    <option value="log_kow">Log Kow (Partition Coeff.)</option>
                    <option value="water_solubility">Water Solubility (mg/L)</option>
                    <option value="soil_dt50">Soil DT50 (days)</option>
                    <option value="soil_koc">Soil log Koc</option>
                    <option value="aquatic_ec50">Aquatic EC50/LC50 (mg/L)</option>
                    <option value="bee_ld50">Honeybee LD50 (µg/bee)</option>
                    <option value="pka">Dissociation Constant (pKa)</option>
                  </select>
                  <select
                    value={expMaxKlimisch}
                    onChange={(e) => {
                      const next = e.target.value;
                      setExpMaxKlimisch(next);
                      void handleLoadExperimental(expEndpoint, next);
                    }}
                    className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-200"
                  >
                    <option value="2">Klimisch 1–2 Reliable Only</option>
                    <option value="all">All Experimental Studies</option>
                  </select>
                  <button
                    type="button"
                    disabled={expBusy || IS_STANDALONE}
                    onClick={() => void handleLoadExperimental()}
                    className="px-3 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                  >
                    {expBusy ? "Loading..." : "Refresh Experimental Rows"}
                  </button>
                </div>
                {expMsg && <div className="text-[11px] text-emerald-300">{expMsg}</div>}
                <textarea
                  rows={4}
                  value={expText}
                  onChange={(e) => setExpText(e.target.value)}
                  placeholder="Experimental SMILES, value, Name rows..."
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 font-mono text-[10.5px] text-emerald-200"
                />
              </div>
            )}

            {sourceMode === "file" && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.tsv,.txt,.smi,.sdf"
                    className="hidden"
                    onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-200 font-semibold"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    Choose CSV / TSV / SDF
                  </button>
                  {rawFileName && (
                    <span className="text-emerald-300 font-mono">
                      {rawFileName} ({filePreview?.estimated_rows ?? 0} rows)
                    </span>
                  )}
                </div>
                {filePreview && filePreview.columns.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={smilesCol}
                      onChange={(e) => setSmilesCol(e.target.value)}
                      className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-cyan-200"
                    >
                      <option value="">SMILES Col (Auto)</option>
                      {filePreview.columns.map((c) => (
                        <option key={c} value={c}>
                          SMILES: {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={targetCol}
                      onChange={(e) => setTargetCol(e.target.value)}
                      className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-emerald-200"
                    >
                      <option value="">Target Col (Auto)</option>
                      {filePreview.columns.map((c) => (
                        <option key={c} value={c}>
                          Target: {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={nameCol}
                      onChange={(e) => setNameCol(e.target.value)}
                      className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200"
                    >
                      <option value="">Name Col (Auto)</option>
                      {filePreview.columns.map((c) => (
                        <option key={c} value={c}>
                          Name: {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {sourceMode === "project" && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3">
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : "")}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-100"
                >
                  <option value="">Select Library Project with saved experimental values...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.compound_count} compounds)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {sourceMode === "doc2mol" && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 max-h-36 overflow-y-auto space-y-1">
                {doc2molRuns.length === 0 ? (
                  <div className="text-slate-400">No Doc2Mol patent/paper extractions saved yet.</div>
                ) : (
                  doc2molRuns.map((d) => (
                    <label key={d.id} className="flex items-center gap-2 text-[11px] text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={doc2molIds.includes(d.id)}
                        onChange={() =>
                          setDoc2molIds((prev) =>
                            prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                          )
                        }
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span className="truncate">
                        {d.document_title} ({d.validated_count} mols)
                      </span>
                    </label>
                  ))
                )}
              </div>
            )}

            {sourceMode === "custom_dataset" && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-3">
                <select
                  value={customDsId}
                  onChange={(e) => setCustomDsId(e.target.value ? Number(e.target.value) : "")}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-emerald-200"
                >
                  <option value="">Select Installed Labeled Custom Dataset...</option>
                  {customDatasets
                    .filter((d) => Boolean(d.target_col) || d.kind === "labeled_endpoint")
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.row_count} rows · {d.target_col || "target"})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {sourceMode === "paste" && (
              <div className="space-y-1.5">
                {pasteHandoffNote && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-[10.5px] text-emerald-200 flex items-center justify-between gap-2">
                    <span>{pasteHandoffNote}</span>
                    <button
                      type="button"
                      onClick={() => setPasteHandoffNote(null)}
                      className="text-emerald-300/80 hover:text-emerald-100 font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
                <textarea
                  rows={4}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder={"Paste >=6 lines of SMILES, target_value, optional_name:\nO=C(O)COc1ccc(Cl)cc1Cl, 2.81, 2,4-D"}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
                />
              </div>
            )}
          </div>

          {/* Step 2: Configure & Train (+ Auto-Benchmark) */}
          <div className="space-y-2.5 border-t border-slate-800 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10.5px] uppercase tracking-wider font-semibold text-slate-400">
                Step 2 · Configure Endpoint &amp; Train
              </span>
              <button
                type="button"
                onClick={() => setShowAdvConfig((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-300"
              >
                <SlidersHorizontal className="w-3 h-3" />
                {showAdvConfig ? "Hide Endpoint & Split Options" : "Endpoint & Split Options"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="Model name (e.g. Log Kow QSAR)"
                className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
              />
              <input
                type="text"
                value={targetName}
                onChange={(e) => setTargetName(e.target.value)}
                placeholder="Target (e.g. logKow, pIC50)"
                className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
              />
            </div>

            {showAdvConfig && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as "auto" | "regression" | "classification")}
                  className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                >
                  <option value="auto">Task: Auto</option>
                  <option value="regression">Regression</option>
                  <option value="classification">Binary (0/1)</option>
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={targetUnits}
                    onChange={(e) => setTargetUnits(e.target.value)}
                    placeholder="Units"
                    className="px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                  />
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value as "auto" | "higher" | "lower")}
                    className="px-1.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                  >
                    <option value="auto">Dir: Auto</option>
                    <option value="higher">Higher ↑</option>
                    <option value="lower">Lower ↓</option>
                  </select>
                </div>
                {sourceMode !== "file" && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoBenchmark}
                      onChange={(e) => setAutoBenchmark(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-950"
                    />
                    <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
                    Auto-benchmark featurizers
                  </label>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
              <div className="flex flex-wrap items-center gap-3">
                {autoBenchmark && sourceMode !== "file" ? (
                  <select
                    value={splitMode}
                    onChange={(e) => setSplitMode(e.target.value as "scaffold" | "random")}
                    className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                  >
                    <option value="scaffold">Murcko Scaffold CV</option>
                    <option value="random">Random K-Fold CV</option>
                  </select>
                ) : (
                  <select
                    value={featurizerKey}
                    onChange={(e) => setFeaturizerKey(e.target.value)}
                    className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                  >
                    {(featurizersStatus?.featurizers ?? [
                      { key: "morgan_physchem", label: "Morgan 2 + Physchem", dims: 1030 },
                    ]).map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label} ({f.dims}D)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <button
                type="button"
                disabled={IS_STANDALONE || busy || !modelName.trim()}
                onClick={() => void handleBenchmarkAndTrain()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-45"
              >
                <Brain className="w-3.5 h-3.5" />
                {busy
                  ? `${phaseLabel || "Training..."} (${formatElapsed(elapsedSec)})`
                  : autoBenchmark && sourceMode !== "file"
                  ? "Benchmark & Train Best QSAR"
                  : "Train Local QSAR"}
              </button>
            </div>
          </div>

          {/* Inline Featurizer Benchmark Comparison (when run) */}
          {benchRes && (
            <div className="bg-slate-950/75 border border-cyan-500/30 rounded-lg p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-cyan-200">
                  Featurizer CV Results · {benchRes.task_type} ({benchRes.n_samples} mols, {benchRes.n_scaffolds} scaffolds)
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-mono text-[10px]">
                  Trained Winner: {benchRes.recommended_key}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-1 pr-3">Featurizer</th>
                      <th className="py-1 pr-3">Dims</th>
                      <th className="py-1 pr-3">{benchRes.results[0]?.primary_metric_name || "Score"}</th>
                      <th className="py-1 pr-3">&Delta; Base</th>
                      <th className="py-1 pr-3">
                        {benchRes.task_type === "classification" ? "F1 / Acc" : "RMSE / ρ"}
                      </th>
                      <th className="py-1">Verdict</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchRes.results.map((r) => (
                      <tr key={r.featurizer_key} className="border-b border-slate-900 text-slate-200">
                        <td className="py-1 pr-3 font-medium">{r.label}</td>
                        <td className="py-1 pr-3 font-mono text-slate-400">{r.dims}</td>
                        <td className="py-1 pr-3 font-mono font-bold">{r.primary_score.toFixed(3)}</td>
                        <td className="py-1 pr-3 font-mono">
                          {r.delta_vs_baseline >= 0 ? `+${r.delta_vs_baseline.toFixed(3)}` : r.delta_vs_baseline.toFixed(3)}
                        </td>
                        <td className="py-1 pr-3 font-mono text-slate-300">
                          {benchRes.task_type === "classification"
                            ? `${r.f1_cv ?? "-"} / ${r.accuracy_cv ?? "-"}`
                            : `${r.rmse_cv ?? "-"} / ${r.spearman_r ?? "-"}`}
                        </td>
                        <td className="py-1">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px]">
                            {r.recommendation}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Model Inspector & Batch Predictor */}
      {selectedModelId !== "" && (
        <QsarInspectorPanel
          modelId={Number(selectedModelId)}
          activeSmiles={activeSmiles}
          activeName={activeName}
          audience={audience}
          onOpenProfiler={onOpenProfiler}
        />
      )}
    </div>
  );
};
