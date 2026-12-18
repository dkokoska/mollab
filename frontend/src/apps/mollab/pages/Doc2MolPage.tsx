import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  FlaskConical,
  GitCompare,
  Layers,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  ScanLine,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import {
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
import { mollabApi } from "../api";
import { InfoTooltip } from "../components/InfoTooltip";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  Doc2MolCompound,
  Doc2MolExtractJobStatus,
  Doc2MolExtractResponse,
  Doc2MolExtractionSummary,
  Doc2MolSarAnalyticsResponse,
  Doc2MolUnparsedItem,
} from "../types";

interface Props {
  extractRes: Doc2MolExtractResponse | null;
  onExtractResChange: (res: Doc2MolExtractResponse | null) => void;
  incomingUrl?: string | null;
  onClearIncomingUrl?: () => void;
  activeProjectId?: number | "";
  onSendToDiscovery?: (opts: { qsarExtractionId?: number; excludeExtractionId?: number }) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onSendSeriesToCompare: (items: { name: string; smiles: string }[]) => void;
  onOpenStructureOcr?: (file?: File | null) => void;
  onLibraryChanged: () => void;
}

const CUSTOM_TOOLTIP = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: Doc2MolCompound }>;
}) => {
  if (!active || !payload || !payload.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-slate-950/95 border border-slate-700 rounded-lg p-2.5 text-[11px] text-slate-200 shadow-xl space-y-0.5 max-w-[230px]">
      <div className="font-bold text-emerald-300 truncate">
        {d.compound_id}: {d.name}
      </div>
      {d.assay_value && (
        <div className="text-cyan-300">
          {d.assay_type} {d.assay_value} {d.assay_units}
        </div>
      )}
      <div>
        pChEMBL: <strong>{d.pchembl_est ?? "—"}</strong> · cLogP: <strong>{d.clogp}</strong> · LLE:{" "}
        <strong className="text-emerald-300">{d.lle ?? "—"}</strong>
      </div>
      {(d.herg_prob != null || d.dili_prob != null) && (
        <div className="text-[10px] text-slate-400">
          hERG: {d.herg_prob != null ? d.herg_prob.toFixed(2) : "—"} · DILI:{" "}
          {d.dili_prob != null ? d.dili_prob.toFixed(2) : "—"}
        </div>
      )}
    </div>
  );
};

export const Doc2MolPage: React.FC<Props> = ({
  extractRes,
  onExtractResChange: setExtractRes,
  incomingUrl,
  onClearIncomingUrl,
  activeProjectId: _activeProjectId,
  onSendToDiscovery,
  onOpenProfiler,
  onSendSeriesToCompare,
  onOpenStructureOcr,
  onLibraryChanged,
}) => {
  // Extraction History Rail
  const [history, setHistory] = useState<Doc2MolExtractionSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Document / Patent Ingest
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [patentNumber, setPatentNumber] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [rawText, setRawText] = useState("");
  const [contextHint, setContextHint] = useState("");
  const [useDeepReasoning, setUseDeepReasoning] = useState(true);
  const [showIngestForm, setShowIngestForm] = useState(true);
  const hadIncomingUrlRef = useRef(Boolean(incomingUrl));
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractJob, setExtractJob] = useState<Doc2MolExtractJobStatus | null>(null);
  const [extractErr, setExtractErr] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  // Series Save & Exports
  const [savingSeries, setSavingSeries] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [exportingFmt, setExportingFmt] = useState<string | null>(null);

  // SAR Analytics
  const [analytics, setAnalytics] = useState<Doc2MolSarAnalyticsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsErr, setAnalyticsErr] = useState<string | null>(null);
  const extractElapsedSec = useElapsedSeconds(extractLoading);
  const analyticsElapsedSec = useElapsedSeconds(analyticsLoading);

  // Markush Core & R-group Attachment
  const [coreSmilesInput, setCoreSmilesInput] = useState("");
  const [coreSaving, setCoreSaving] = useState(false);
  const [showRGroupForm, setShowRGroupForm] = useState(false);
  const [newCid, setNewCid] = useState("");
  const [newName, setNewName] = useState("");
  const [newRSmiles, setNewRSmiles] = useState("");
  const [newRLabel, setNewRLabel] = useState("");
  const [newAssayType, setNewAssayType] = useState("IC50");
  const [newAssayVal, setNewAssayVal] = useState("");
  const [newAssayUnits, setNewAssayUnits] = useState("nM");
  const [repairErr, setRepairErr] = useState<string | null>(null);
  const [repairBusy, setRepairBusy] = useState(false);

  // Inline Compound Row Editor
  const [editingCanon, setEditingCanon] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    compound_id: "",
    name: "",
    smiles: "",
    r_group_label: "",
    assay_type: "",
    assay_value: "",
    assay_units: "",
  });

  // Unparsed Entry Quick Repair State keyed by index
  const [unparsedInputs, setUnparsedInputs] = useState<Record<number, string>>({});
  const [retryingIdx, setRetryingIdx] = useState<number | null>(null);
  const [batchRetrying, setBatchRetrying] = useState(false);

  // Curated Compounds Filter & Table/Card Grid View
  const [compoundFilter, setCompoundFilter] = useState("");
  const [compoundsViewMode, setCompoundsViewMode] = useState<"table" | "grid">(() => {
    try {
      return localStorage.getItem("mollab_doc2mol_view_v1") === "grid" ? "grid" : "table";
    } catch {
      return "table";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("mollab_doc2mol_view_v1", compoundsViewMode);
    } catch {
      // non-fatal
    }
  }, [compoundsViewMode]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const list = await mollabApi.listDoc2MolExtractions(40);
      setHistory(list);
      return list;
    } catch {
      return [];
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHistory().then((list) => {
      if (!extractRes && list.length > 0) {
        void mollabApi
          .getDoc2MolExtraction(list[0].id)
          .then((loaded) => {
            setExtractRes(loaded);
            if (!hadIncomingUrlRef.current) {
              setShowIngestForm(false);
            }
          })
          .catch(() => {});
      }
    });
  }, [refreshHistory, extractRes, setExtractRes]);

  useEffect(() => {
    if (!incomingUrl) return;
    hadIncomingUrlRef.current = true;
    setSourceUrl(incomingUrl);
    setPatentNumber("");
    setShowIngestForm(true);
    setExtractErr(null);
    onClearIncomingUrl?.();
  }, [incomingUrl, onClearIncomingUrl]);

  useEffect(() => {
    setCoreSmilesInput(extractRes?.markush_core_smiles || "");
    setEditingCanon(null);
    setRepairErr(null);
    setAnalyticsErr(null);
    if (!extractRes || analytics?.extraction_id !== extractRes.id) {
      setAnalytics(null);
    }
  }, [extractRes, analytics?.extraction_id]);

  const handleLoadExtraction = async (id: number) => {
    setExtractErr(null);
    setSaveMsg(null);
    try {
      const res = await mollabApi.getDoc2MolExtraction(id);
      setExtractRes(res);
      setShowIngestForm(false);
      setCompoundFilter("");
    } catch (e) {
      setExtractErr(e instanceof Error ? e.message : "Could not load saved extraction.");
    }
  };

  const handleDeleteExtraction = async (id: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      await mollabApi.deleteDoc2MolExtraction(id);
      const list = await refreshHistory();
      if (extractRes?.id === id) {
        if (list.length > 0) {
          const next = await mollabApi.getDoc2MolExtraction(list[0].id);
          setExtractRes(next);
          setShowIngestForm(false);
          setCompoundFilter("");
        } else {
          setExtractRes(null);
          setShowIngestForm(true);
        }
      }
    } catch {
      // non-fatal
    }
  };

  const handleExtractSar = async () => {
    if (!selectedFile && !rawText.trim() && !sourceUrl.trim() && !patentNumber.trim()) {
      setExtractErr("Upload a PDF/image file, enter a patent number or URL, or paste SAR text first.");
      return;
    }
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setExtractLoading(true);
    setExtractErr(null);
    setExtractJob(null);
    setSaveMsg(null);
    try {
      const started = await mollabApi.startSarDocumentExtract({
        file: selectedFile,
        rawText: rawText.trim(),
        sourceUrl: sourceUrl.trim(),
        patentNumber: patentNumber.trim(),
        contextHint: contextHint.trim(),
        useDeepReasoning,
      });
      if (!mountedRef.current) return;
      setExtractJob(started);

      const finishWithResult = async (res: Doc2MolExtractResponse) => {
        setExtractRes(res);
        setAnalytics(null);
        setShowIngestForm(false);
        setCompoundFilter("");
        await refreshHistory();
        if (mountedRef.current) {
          setExtractLoading(false);
        }
      };

      if (started.status === "completed" && started.result) {
        await finishWithResult(started.result);
        return;
      }
      if (started.status === "failed") {
        setExtractErr(started.error || "SAR extraction failed");
        setExtractLoading(false);
        return;
      }

      const pollOnce = async () => {
        if (!mountedRef.current) return;
        try {
          const snap = await mollabApi.getSarExtractJob(started.job_id);
          if (!mountedRef.current) return;
          setExtractJob(snap);
          if (snap.status === "completed" && snap.result) {
            await finishWithResult(snap.result);
            return;
          }
          if (snap.status === "failed") {
            setExtractErr(snap.error || "SAR extraction failed");
            setExtractLoading(false);
            return;
          }
          pollTimerRef.current = window.setTimeout(() => {
            void pollOnce();
          }, 650);
        } catch (e) {
          if (!mountedRef.current) return;
          setExtractErr(e instanceof Error ? e.message : "Lost extraction job status");
          setExtractLoading(false);
        }
      };
      pollTimerRef.current = window.setTimeout(() => {
        void pollOnce();
      }, 650);
    } catch (e) {
      if (mountedRef.current) {
        setExtractErr(e instanceof Error ? e.message : "SAR extraction failed");
        setExtractLoading(false);
      }
    }
  };

  const handleRunAnalytics = async (forceAdmet = false) => {
    if (!extractRes?.id) return;
    setAnalyticsLoading(true);
    setAnalyticsErr(null);
    try {
      const res = await mollabApi.analyzeDoc2MolExtraction(extractRes.id, forceAdmet);
      setAnalytics(res);
      setExtractRes({
        ...extractRes,
        compounds: res.compounds,
      });
    } catch (e) {
      setAnalyticsErr(e instanceof Error ? e.message : "SAR analytics failed");
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const handleExport = async (format: "sdf" | "csv", include3d = false) => {
    if (!extractRes?.id) return;
    const tag = `${format}${include3d ? "-3d" : ""}`;
    setExportingFmt(tag);
    try {
      await mollabApi.downloadDoc2MolExport(extractRes.id, format, include3d, extractRes.document_title);
    } catch (e) {
      setExtractErr(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExportingFmt(null);
    }
  };

  const handleSaveExtractedSeries = async () => {
    if (!extractRes || extractRes.compounds.length === 0) return;
    setSavingSeries(true);
    setSaveMsg(null);
    try {
      const baseTitle = (extractRes.target_name || extractRes.document_title || "Extracted SAR").slice(0, 40);
      const projName = `${baseTitle} (${new Date().toISOString().slice(11, 16)})`;
      const proj = await mollabApi.createProject({
        name: projName,
        target_name: extractRes.target_name || "",
        description: extractRes.assay_summary || extractRes.document_title,
      });

      let savedCount = 0;
      for (const cmpd of extractRes.compounds.slice(0, 30)) {
        const exp: Record<string, any> = {};
        if (cmpd.assay_value) {
          exp.ic50_nm = `${cmpd.assay_value}${cmpd.assay_units ? " " + cmpd.assay_units : ""}`;
        }
        await mollabApi.saveCompound({
          project_id: proj.id,
          name: `${cmpd.compound_id}: ${cmpd.name}`.slice(0, 48),
          smiles: cmpd.canonical_smiles,
          notes: [cmpd.r_group_label, cmpd.notes].filter(Boolean).join(" · "),
          tags: extractRes.source_type
            ? [extractRes.source_type.split(" ")[0].toLowerCase()].filter(Boolean)
            : [],
          experimental: Object.keys(exp).length > 0 ? exp : undefined,
          include_admet: true,
        });
        savedCount++;
      }
      onLibraryChanged();
      setSaveMsg(`Saved ${savedCount} compounds into new Library project '${proj.name}'.`);
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : "Could not save series to Library.");
    } finally {
      setSavingSeries(false);
    }
  };

  const handleSaveCore = async () => {
    if (!extractRes?.id) return;
    setCoreSaving(true);
    setRepairErr(null);
    try {
      const updated = await mollabApi.repairDoc2MolExtraction(extractRes.id, {
        action: "update_core",
        markush_core_smiles: coreSmilesInput.trim(),
      });
      setExtractRes(updated);
      await refreshHistory();
    } catch (e) {
      setRepairErr(e instanceof Error ? e.message : "Could not update Markush core.");
    } finally {
      setCoreSaving(false);
    }
  };

  const handleAttachRGroup = async () => {
    if (!extractRes?.id) return;
    if (!newRSmiles.trim()) {
      setRepairErr("Enter an R-group SMILES substituent (e.g. c1ccc(F)cc1 or CF3).");
      return;
    }
    setRepairBusy(true);
    setRepairErr(null);
    try {
      const updated = await mollabApi.repairDoc2MolExtraction(extractRes.id, {
        action: "attach_markush",
        compound_id: newCid.trim() || `Analogue-${extractRes.compounds.length + 1}`,
        name: newName.trim() || newCid.trim() || `Analogue-${extractRes.compounds.length + 1}`,
        markush_core_smiles: coreSmilesInput.trim() || extractRes.markush_core_smiles,
        r_group_smiles: newRSmiles.trim(),
        r_group_label: newRLabel.trim() || `R=${newRSmiles.trim()}`,
        assay_type: newAssayType.trim(),
        assay_value: newAssayVal.trim(),
        assay_units: newAssayUnits.trim(),
      });
      setExtractRes(updated);
      setNewCid("");
      setNewName("");
      setNewRSmiles("");
      setNewRLabel("");
      setNewAssayVal("");
      setShowRGroupForm(false);
      await refreshHistory();
    } catch (e) {
      setRepairErr(e instanceof Error ? e.message : "Markush R-group attachment failed.");
    } finally {
      setRepairBusy(false);
    }
  };

  const startEditRow = (c: Doc2MolCompound) => {
    setEditingCanon(c.canonical_smiles);
    setEditForm({
      compound_id: c.compound_id,
      name: c.name,
      smiles: c.canonical_smiles,
      r_group_label: c.r_group_label,
      assay_type: c.assay_type,
      assay_value: c.assay_value,
      assay_units: c.assay_units,
    });
    setRepairErr(null);
  };

  const handleSaveRowEdit = async () => {
    if (!extractRes?.id || !editingCanon) return;
    setRepairBusy(true);
    setRepairErr(null);
    try {
      const updated = await mollabApi.repairDoc2MolExtraction(extractRes.id, {
        action: "upsert",
        replace_canonical_smiles: editingCanon,
        compound_id: editForm.compound_id,
        name: editForm.name,
        smiles: editForm.smiles,
        r_group_label: editForm.r_group_label,
        assay_type: editForm.assay_type,
        assay_value: editForm.assay_value,
        assay_units: editForm.assay_units,
      });
      setExtractRes(updated);
      setEditingCanon(null);
      await refreshHistory();
    } catch (e) {
      setRepairErr(e instanceof Error ? e.message : "Could not save compound edit.");
    } finally {
      setRepairBusy(false);
    }
  };

  const handleRemoveCompound = async (canon: string) => {
    if (!extractRes?.id) return;
    setRepairErr(null);
    try {
      const updated = await mollabApi.repairDoc2MolExtraction(extractRes.id, {
        action: "remove_compound",
        replace_canonical_smiles: canon,
      });
      setExtractRes(updated);
      await refreshHistory();
    } catch (e) {
      setRepairErr(e instanceof Error ? e.message : "Could not remove compound.");
    }
  };

  const handleRepairUnparsed = async (idx: number, item: Doc2MolUnparsedItem, fallbackName = false) => {
    if (!extractRes?.id) return;
    const rawCandidate = (unparsedInputs[idx] ?? "").trim();
    const fix = rawCandidate || (fallbackName ? (item.name || item.raw_smiles || "").trim() : (item.raw_smiles || "").trim());
    if (!fix) {
      setRepairErr("Enter a corrected SMILES or compound name to repair.");
      return;
    }
    if (fallbackName) setRetryingIdx(idx);
    setRepairBusy(true);
    setRepairErr(null);
    try {
      const updated = await mollabApi.repairDoc2MolExtraction(extractRes.id, {
        action: "upsert",
        compound_id: item.compound_id || `Repair-${idx + 1}`,
        name: item.name || item.compound_id || `Repair-${idx + 1}`,
        smiles: fix,
        r_group_label: item.r_group_label,
        assay_type: item.assay_type,
        assay_value: item.assay_value,
        assay_units: item.assay_units,
        notes: item.notes,
        unparsed_index: idx,
      });
      setExtractRes(updated);
      setUnparsedInputs((prev) => {
        const next = { ...prev };
        delete next[idx];
        return next;
      });
      await refreshHistory();
    } catch (e) {
      setRepairErr(e instanceof Error ? e.message : "Repair failed — check SMILES or compound name.");
    } finally {
      setRetryingIdx(null);
      setRepairBusy(false);
    }
  };

  const handleRetryAllUnparsed = async () => {
    if (!extractRes?.id || unparsedList.length === 0) return;
    setBatchRetrying(true);
    setRepairBusy(true);
    setRepairErr(null);
    let latestRes = extractRes;
    let recovered = 0;
    try {
      // Iterate backwards so removing repaired entries preserves lower indices
      for (let i = unparsedList.length - 1; i >= 0; i--) {
        const item = unparsedList[i];
        const fix = (unparsedInputs[i] ?? item.name ?? item.raw_smiles ?? "").trim();
        if (!fix) continue;
        setRetryingIdx(i);
        try {
          latestRes = await mollabApi.repairDoc2MolExtraction(extractRes.id, {
            action: "upsert",
            compound_id: item.compound_id || `Repair-${i + 1}`,
            name: item.name || item.compound_id || `Repair-${i + 1}`,
            smiles: fix,
            r_group_label: item.r_group_label,
            assay_type: item.assay_type,
            assay_value: item.assay_value,
            assay_units: item.assay_units,
            notes: item.notes,
            unparsed_index: i,
          });
          recovered += 1;
        } catch {
          // leave remaining unparsed rows for manual inspection
        }
      }
      setExtractRes(latestRes);
      setUnparsedInputs({});
      if (recovered === 0) {
        setRepairErr("Batch retry could not resolve remaining unparsed names automatically.");
      }
      await refreshHistory();
    } finally {
      setRetryingIdx(null);
      setBatchRetrying(false);
      setRepairBusy(false);
    }
  };

  const handleDismissUnparsed = async (idx: number) => {
    if (!extractRes?.id) return;
    try {
      const updated = await mollabApi.repairDoc2MolExtraction(extractRes.id, {
        action: "dismiss_unparsed",
        unparsed_index: idx,
      });
      setExtractRes(updated);
      await refreshHistory();
    } catch {
      // non-fatal
    }
  };

  const scatterPoints = (analytics?.compounds || extractRes?.compounds || []).filter(
    (c) => c.pchembl_est != null
  );

  const unparsedList: Doc2MolUnparsedItem[] =
    extractRes?.unparsed_items && extractRes.unparsed_items.length > 0
      ? extractRes.unparsed_items
      : (extractRes?.unparsed_entries || []).map((entry, idx) => ({
          compound_id: `Unparsed-${idx + 1}`,
          name: entry,
          raw_smiles: "",
          r_group_label: "",
          assay_type: "",
          assay_value: "",
          assay_units: "",
          notes: "",
          reason: entry,
        }));

  const filteredCompounds = useMemo(() => {
    const all = extractRes?.compounds ?? [];
    const q = compoundFilter.trim().toLowerCase();
    if (!q) return all;
    return all.filter((c) => {
      const hay = `${c.compound_id} ${c.name} ${c.r_group_label ?? ""} ${c.canonical_smiles} ${c.assay_type ?? ""} ${c.assay_value ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [extractRes?.compounds, compoundFilter]);

  return (
    <div className="space-y-4 text-xs">
      {/* COMPACT TOP SWITCHER BAR: SAVED EXTRACTIONS + NEW EXTRACTION TOGGLE */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 uppercase tracking-wider shrink-0">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              <span>Saved Extractions ({history.length})</span>
            </div>
            <select
              value={extractRes?.id ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                if (val) void handleLoadExtraction(Number(val));
              }}
              className="flex-1 min-w-[220px] max-w-2xl px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-[11.5px]"
            >
              {historyLoading && history.length === 0 ? (
                <option value="">Loading saved series...</option>
              ) : history.length === 0 ? (
                <option value="">No saved extractions yet</option>
              ) : (
                <>
                  {!extractRes?.id && <option value="">Select a saved extraction...</option>}
                  {history.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.document_title} — {h.validated_count} {h.validated_count === 1 ? "mol" : "mols"}
                      {h.target_name ? ` · ${h.target_name}` : ""}
                      {h.unparsed_count > 0 ? ` · ${h.unparsed_count} err` : ""}
                    </option>
                  ))}
                </>
              )}
            </select>
            {extractRes?.id && (
              <button
                type="button"
                title="Delete active extraction"
                onClick={(e) => void handleDeleteExtraction(extractRes.id!, e)}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {extractRes && (
              <button
                type="button"
                onClick={() => {
                  setShowIngestForm((v) => !v);
                  setExtractErr(null);
                }}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold text-[11px] border transition ${
                  showIngestForm
                    ? "bg-slate-800 border-slate-600 text-slate-100"
                    : "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/45 text-emerald-200"
                }`}
              >
                {showIngestForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                {showIngestForm ? "Hide Ingest" : "New Extraction"}
              </button>
            )}
          </div>
        </div>

        {/* Quick Recent Extraction Pills */}
        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Recent:
            </span>
            {history.slice(0, 6).map((h) => {
              const active = extractRes?.id === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => void handleLoadExtraction(h.id)}
                  title={`${h.document_title}${h.target_name ? ` · ${h.target_name}` : ""} (${h.validated_count} mols)`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] transition ${
                    active
                      ? "bg-emerald-500/20 border-emerald-500/55 text-emerald-100 font-semibold"
                      : "bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300"
                  }`}
                >
                  <span className="max-w-[220px] truncate">{h.document_title}</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-slate-950/80 text-emerald-300 font-mono text-[10px]">
                    {h.validated_count} {h.validated_count === 1 ? "mol" : "mols"}
                  </span>
                  {h.unparsed_count > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-rose-500/20 text-rose-300 font-mono text-[10px]">
                      {h.unparsed_count} err
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* MAIN DOC2MOL WORKSPACE */}
      <section className="space-y-4">
        {/* DOCUMENT / PATENT INGEST CARD (COLLAPSIBLE WHEN AN EXTRACTION IS LOADED) */}
        {(showIngestForm || !extractRes || extractLoading) && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileUp className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-100">
                Doc2Mol &amp; Patent SAR Extractor
              </h2>
              <InfoTooltip term="doc2mol" showIcon>
                <span className="text-[11px] text-slate-400">
                  PDF, patent number, URL, or Markush R-group table → RDKit + GPU ADMET + SAR
                </span>
              </InfoTooltip>
            </div>
            {onOpenStructureOcr && (
              <button
                type="button"
                onClick={() => onOpenStructureOcr(selectedFile && selectedFile.type.startsWith("image/") ? selectedFile : null)}
                title="Scan a 2D chemical drawing (MolScribe GPU / Vision) into SMILES or insert into the active Doc2Mol series"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold whitespace-nowrap"
              >
                <ScanLine className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                Scan 2D Structure Image (MolScribe / Vision)
              </button>
            )}
          </div>

          <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="lg:col-span-5 border-2 border-dashed border-slate-700 hover:border-emerald-500/60 bg-slate-900/50 rounded-xl p-4 flex flex-col items-center justify-center text-center gap-1.5 cursor-pointer transition"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                  <FileUp className="w-6 h-6 text-emerald-400" />
                  {selectedFile ? (
                    <>
                      <div className="font-semibold text-emerald-200 truncate max-w-full">
                        {selectedFile.name}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {(selectedFile.size / 1024).toFixed(1)} KB · Click to replace
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="font-semibold text-slate-200">
                        Upload Paper PDF, Patent Claim, or Table Screenshot
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Supports PDF, PNG, JPG, WEBP up to 15 MB
                      </div>
                    </>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={patentNumber}
                      onChange={(e) => setPatentNumber(e.target.value)}
                      placeholder="Patent ID (e.g. US11234567B2, WO2024...)"
                      className="sm:col-span-5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-200 placeholder:text-slate-500"
                    />
                    <input
                      type="url"
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="Or Paper/Patent URL (Google Patents, bioRxiv...)"
                      className="sm:col-span-7 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-200 placeholder:text-slate-500"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    onPaste={(e) => {
                      if (!onOpenStructureOcr) return;
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      for (const item of Array.from(items)) {
                        if (item.type.startsWith("image/")) {
                          const blob = item.getAsFile();
                          if (blob) {
                            e.preventDefault();
                            onOpenStructureOcr(
                              new File([blob], `doc2mol-paste-${Date.now()}.png`, {
                                type: blob.type || "image/png",
                              })
                            );
                            break;
                          }
                        }
                      }
                    }}
                    placeholder="Or paste raw patent examples, IUPAC names, R-group text, experimental assay tables, or paste a structure screenshot..."
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={contextHint}
                      onChange={(e) => setContextHint(e.target.value)}
                      placeholder="Optional focus (e.g. 'Table 2 IC50s for EGFR T790M')"
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                    />
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-violet-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useDeepReasoning}
                        onChange={(e) => setUseDeepReasoning(e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950"
                      />
                      <span>Gemini 4 Carbon (High Thinking)</span>
                    </label>
                    <button
                      type="button"
                      disabled={extractLoading}
                      onClick={() => void handleExtractSar()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {extractLoading
                        ? `Extracting & Validating... (${formatElapsed(extractElapsedSec)})`
                        : "Extract & Validate SAR"}
                    </button>
                  </div>
                  {extractJob && (extractLoading || extractJob.status === "failed") && (
                    <div className="bg-slate-900/80 border border-slate-700/80 rounded-lg p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                          {extractJob.status === "failed" ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                          ) : (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                          )}
                          <span>{extractJob.message || "Processing document..."}</span>
                        </span>
                        <span className="text-[10.5px] font-mono text-slate-400">
                          Stage {extractJob.stage_index}/{extractJob.total_stages} · {formatElapsed(extractElapsedSec)}
                          {extractJob.compounds_found > 0
                            ? ` · ${extractJob.compounds_found} candidates · ${extractJob.validated_count} valid`
                            : ""}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {extractJob.stages.map((st) => {
                          const isDone = st.status === "done";
                          const isRun = st.status === "running";
                          const isErr = st.status === "error";
                          return (
                            <div
                              key={st.id}
                              className={`rounded-lg border px-2.5 py-2 space-y-0.5 text-[10.5px] ${
                                isErr
                                  ? "bg-rose-500/10 border-rose-500/40 text-rose-200"
                                  : isDone
                                  ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-200"
                                  : isRun
                                  ? "bg-cyan-500/10 border-cyan-500/45 text-cyan-100"
                                  : "bg-slate-950/60 border-slate-800 text-slate-500"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 font-semibold">
                                {isDone ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : isRun ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300 shrink-0" />
                                ) : isErr ? (
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                ) : (
                                  <span className="w-2 h-2 rounded-full bg-slate-700 shrink-0 ml-0.5 mr-1" />
                                )}
                                <span className="truncate">{st.label}</span>
                              </div>
                              {st.detail && (
                                <div className="text-[10px] opacity-80 truncate" title={st.detail}>
                                  {st.detail}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {extractErr && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                  {extractErr}
                </div>
              )}
          </div>
        </div>
        )}

        {!(showIngestForm || !extractRes || extractLoading) && extractErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {extractErr}
          </div>
        )}

        {/* ACTIVE EXTRACTED SERIES CURATION & ANALYTICS */}
        {extractRes && (
          <div className="space-y-4">
            {/* Series Header + Action Bar */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-100">{extractRes.document_title}</h3>
                    {extractRes.id && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] font-mono">
                        #{extractRes.id}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {extractRes.source_type}
                    {extractRes.model ? ` · ${extractRes.model}` : ""}
                    {extractRes.target_name ? ` · Target: ${extractRes.target_name}` : ""}
                    {extractRes.assay_summary ? ` · ${extractRes.assay_summary}` : ""}
                  </div>
                  {extractRes.source_ref && extractRes.source_ref.includes("http") && (
                    <a
                      href={extractRes.source_ref.match(/https?:\/\/\S+/)?.[0]?.replace(/\)$/, "") || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[10.5px] text-cyan-300 hover:underline"
                    >
                      <span>{extractRes.source_ref}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>

                {extractRes.compounds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {extractRes.id && (
                      <>
                        <button
                          type="button"
                          disabled={analyticsLoading}
                          onClick={() => void handleRunAnalytics(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
                        >
                          <Activity className="w-3.5 h-3.5" />
                          {analyticsLoading
                            ? `Analyzing... (${formatElapsed(analyticsElapsedSec)})`
                            : "GPU ADMET + SAR Analytics"}
                        </button>
                        <button
                          type="button"
                          disabled={exportingFmt !== null}
                          onClick={() => void handleExport("csv")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          {exportingFmt === "csv" ? "..." : "CSV"}
                        </button>
                        <button
                          type="button"
                          disabled={exportingFmt !== null}
                          onClick={() => void handleExport("sdf", false)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          {exportingFmt === "sdf" ? "..." : "SDF (2D)"}
                        </button>
                        <button
                          type="button"
                          disabled={exportingFmt !== null}
                          onClick={() => void handleExport("sdf", true)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          {exportingFmt === "sdf-3d" ? "..." : "SDF (3D)"}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onSendSeriesToCompare(
                          extractRes.compounds.map((c) => ({
                            name: c.assay_value
                              ? `${c.compound_id} (${c.assay_value}${c.assay_units})`
                              : c.compound_id,
                            smiles: c.canonical_smiles,
                          }))
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold"
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      Analog Matrix ({extractRes.compounds.length})
                    </button>
                    {extractRes.id && onSendToDiscovery && (
                      <>
                        <button
                          type="button"
                          onClick={() => onSendToDiscovery({ qsarExtractionId: extractRes.id ?? undefined })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold"
                        >
                          <Sparkles className="w-3 h-3" />
                          Train QSAR
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToDiscovery({ excludeExtractionId: extractRes.id ?? undefined })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold"
                        >
                          Exclude Patent Art
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={savingSeries}
                      onClick={() => void handleSaveExtractedSeries()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      {savingSeries ? "Saving..." : "Save Project"}
                    </button>
                  </div>
                )}
              </div>

              {saveMsg && <div className="text-emerald-300">{saveMsg}</div>}
              {analyticsErr && (
                <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                  {analyticsErr}
                </div>
              )}
              {repairErr && (
                <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                  {repairErr}
                </div>
              )}

              {/* MARKUSH CORE & R-GROUP BUILDER */}
              {extractRes.id && (
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
                      {extractRes.markush_core_svg && (
                        <div
                          className="w-28 h-16 rounded mol-svg-dark p-0.5 border border-slate-700 overflow-hidden shrink-0 [&>svg]:w-full [&>svg]:h-full"
                          dangerouslySetInnerHTML={{ __html: extractRes.markush_core_svg }}
                        />
                      )}
                      <div className="flex-1 min-w-[200px] space-y-1">
                        <div className="text-[10.5px] uppercase tracking-wider text-violet-300 font-semibold">
                          Markush Core Scaffold ([*:1] Attachment Vector)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <input
                            type="text"
                            value={coreSmilesInput}
                            onChange={(e) => setCoreSmilesInput(e.target.value)}
                            placeholder="Optional Markush core SMILES e.g. O=C(Nc1ccc([*:1])cc1)c1ccccc1"
                            className="flex-1 min-w-[200px] px-2.5 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-violet-200 text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={coreSaving}
                            onClick={() => void handleSaveCore()}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-[11px]"
                          >
                            {coreSaving ? "..." : "Save Core"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowRGroupForm((v) => !v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 font-semibold text-[11px]"
                          >
                            <Wrench className="w-3 h-3" />
                            Attach R-Group
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {showRGroupForm && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-slate-800">
                      <input
                        type="text"
                        value={newCid}
                        onChange={(e) => setNewCid(e.target.value)}
                        placeholder="ID (e.g. 12b)"
                        className="sm:col-span-2 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Name"
                        className="sm:col-span-2 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                      <input
                        type="text"
                        value={newRSmiles}
                        onChange={(e) => setNewRSmiles(e.target.value)}
                        placeholder="R-group SMILES (e.g. [*:1]F or CF3)"
                        className="sm:col-span-3 px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-emerald-200"
                      />
                      <input
                        type="text"
                        value={newRLabel}
                        onChange={(e) => setNewRLabel(e.target.value)}
                        placeholder="Label (R=4-F)"
                        className="sm:col-span-2 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                      />
                      <div className="sm:col-span-3 flex gap-1">
                        <input
                          type="text"
                          value={newAssayType}
                          onChange={(e) => setNewAssayType(e.target.value)}
                          className="w-14 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                        />
                        <input
                          type="text"
                          value={newAssayVal}
                          onChange={(e) => setNewAssayVal(e.target.value)}
                          placeholder="Val"
                          className="w-16 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                        />
                        <input
                          type="text"
                          value={newAssayUnits}
                          onChange={(e) => setNewAssayUnits(e.target.value)}
                          className="w-12 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                        />
                        <button
                          type="button"
                          disabled={repairBusy}
                          onClick={() => void handleAttachRGroup()}
                          className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* INSTANT SAR ANALYTICS (LLE PLOT + CLIFFS + MMPS) */}
              {(analytics || scatterPoints.length >= 2) && (
                <div className="border border-slate-800 rounded-xl bg-slate-950/50 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-violet-300 uppercase text-[11px] tracking-wider">
                      Series SAR Analytics · Potency vs. Lipophilicity (LLE)
                      {analytics?.admet_device ? ` · ${analytics.admet_device}` : ""}
                    </div>
                    {analytics?.summary && (
                      <div className="flex flex-wrap gap-2 text-[10.5px]">
                        {analytics.summary.best_pchembl != null && (
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200">
                            Best pChEMBL: <strong>{analytics.summary.best_pchembl}</strong>
                          </span>
                        )}
                        {analytics.summary.best_lle != null && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                            Best LLE: <strong>{analytics.summary.best_lle}</strong>
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200">
                          Ro5 Pass: <strong>{analytics.summary.lipinski_pass_pct}%</strong>
                        </span>
                        {analytics.admet_available && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                            Low hERG &amp; DILI: <strong>{analytics.summary.safe_admet_count}</strong>/
                            {analytics.summary.total_compounds}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                    {/* Scatter Plot: cLogP vs pChEMBL */}
                    <div className="lg:col-span-6 h-56 bg-slate-900/60 border border-slate-800 rounded-lg p-2">
                      {scatterPoints.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart margin={{ top: 10, right: 14, bottom: 16, left: -10 }}>
                            <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                            <XAxis
                              type="number"
                              dataKey="clogp"
                              name="cLogP"
                              stroke="#94a3b8"
                              tick={{ fontSize: 10 }}
                              label={{ value: "cLogP", position: "insideBottom", offset: -8, fill: "#94a3b8", fontSize: 10 }}
                            />
                            <YAxis
                              type="number"
                              dataKey="pchembl_est"
                              name="pChEMBL"
                              stroke="#94a3b8"
                              tick={{ fontSize: 10 }}
                              domain={["auto", "auto"]}
                              label={{ value: "pChEMBL", angle: -90, position: "insideLeft", offset: 18, fill: "#94a3b8", fontSize: 10 }}
                            />
                            <ReferenceLine x={3.5} stroke="#475569" strokeDasharray="4 4" />
                            <ReferenceLine y={6.0} stroke="#0ea5e9" strokeDasharray="4 4" />
                            <Tooltip content={<CUSTOM_TOOLTIP />} />
                            <Scatter name="Compounds" data={scatterPoints}>
                              {scatterPoints.map((pt, i) => {
                                const color =
                                  (pt.lle ?? 0) >= 4
                                    ? "#34d399"
                                    : (pt.herg_prob ?? 0) >= 0.5 || (pt.dili_prob ?? 0) >= 0.5
                                    ? "#fb7185"
                                    : "#38bdf8";
                                return <Cell key={`${pt.canonical_smiles}-${i}`} fill={color} />;
                              })}
                            </Scatter>
                          </ScatterChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center text-slate-500">
                          Add quantitative IC50/Ki/pChEMBL values to plot Potency vs. cLogP.
                        </div>
                      )}
                    </div>

                    {/* Activity Cliffs + MMPs */}
                    <div className="lg:col-span-6 grid grid-cols-1 gap-2 max-h-56 overflow-y-auto">
                      <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
                        <div className="text-[10.5px] font-semibold uppercase text-amber-300">
                          Activity Cliffs (Tanimoto &ge; 0.50, &Delta;pChEMBL &ge; 0.8)
                        </div>
                        {!analytics ? (
                          <div className="text-slate-500">
                            Click <strong>GPU ADMET + SAR Analytics</strong> to detect activity cliffs &amp; MMPs.
                          </div>
                        ) : analytics.activity_cliffs.length === 0 ? (
                          <div className="text-slate-500">No sharp activity cliffs detected in this series.</div>
                        ) : (
                          analytics.activity_cliffs.slice(0, 5).map((cl, i) => (
                            <div key={i} className="flex items-center justify-between gap-2 text-[11px] bg-slate-950/60 px-2 py-1 rounded">
                              <span className="truncate">
                                <strong className="text-slate-200">{cl.compound_a_id}</strong> ({cl.pchembl_a}) &rarr;{" "}
                                <strong className="text-emerald-300">{cl.compound_b_id}</strong> ({cl.pchembl_b})
                              </span>
                              <span className="shrink-0 text-amber-200 font-semibold">
                                &Delta;{cl.delta_pchembl} · Sim {cl.tanimoto}
                              </span>
                            </div>
                          ))
                        )}
                      </div>

                      {analytics && analytics.mmps.length > 0 && (
                        <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-2.5 space-y-1">
                          <div className="text-[10.5px] font-semibold uppercase text-cyan-300">
                            Matched Molecular Pairs ({analytics.mmps.length})
                          </div>
                          {analytics.mmps.slice(0, 4).map((m, i) => (
                            <div key={i} className="flex items-center justify-between gap-2 text-[10.5px] text-slate-300">
                              <span className="font-mono text-cyan-200 truncate">{m.transform}</span>
                              <span className="shrink-0 text-slate-400">
                                &Delta;cLogP {m.mean_delta_clogp >= 0 ? "+" : ""}
                                {m.mean_delta_clogp} · &Delta;QED {m.mean_delta_qed >= 0 ? "+" : ""}
                                {m.mean_delta_qed}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* CURATED COMPOUNDS LIST: FILTER + TABLE / CARD GRID */}
              {extractRes.compounds.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="relative flex-1 min-w-[220px] max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={compoundFilter}
                        onChange={(e) => setCompoundFilter(e.target.value)}
                        placeholder="Filter by ID, name, R-group, SMILES..."
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-400">
                        Showing <strong className="text-slate-200">{filteredCompounds.length}</strong> /{" "}
                        {extractRes.compounds.length}
                      </span>
                      <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5">
                        <button
                          type="button"
                          onClick={() => setCompoundsViewMode("table")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-semibold transition ${
                            compoundsViewMode === "table"
                              ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                              : "text-slate-400 hover:text-slate-200 border border-transparent"
                          }`}
                        >
                          <Table2 className="w-3.5 h-3.5" />
                          Table
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompoundsViewMode("grid")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-semibold transition ${
                            compoundsViewMode === "grid"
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

                  {compoundsViewMode === "table" ? (
                    <div className="overflow-x-auto max-h-[68vh] overflow-y-auto border border-slate-800 rounded-lg">
                      <table className="w-full text-xs text-left">
                        <thead className="sticky top-0 z-10 bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                          <tr>
                            <th className="w-[120px] px-2.5 py-2.5">Structure</th>
                            <th className="min-w-[220px] max-w-[300px] px-2.5 py-2.5">ID / Name / SMILES</th>
                            <th className="min-w-[155px] px-2.5 py-2.5">Bioassay / pChEMBL / LLE</th>
                            <th className="min-w-[140px] px-2.5 py-2.5">MW / cLogP / TPSA</th>
                            <th className="min-w-[185px] px-2.5 py-2.5">QED / SA / ADMET</th>
                            <th className="w-[140px] px-2.5 py-2.5">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 tabular-nums">
                          {filteredCompounds.map((c) => {
                            const isEditing = editingCanon === c.canonical_smiles;
                            if (isEditing) {
                              return (
                                <tr key={`edit-${c.canonical_smiles}`} className="bg-slate-900/90">
                                  <td className="px-2.5 py-2 align-top">
                                    <div
                                      className="w-24 h-16 rounded-md mol-svg-dark p-1 border border-slate-700 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
                                      dangerouslySetInnerHTML={{ __html: c.svg }}
                                    />
                                  </td>
                                  <td colSpan={4} className="px-2.5 py-2 space-y-1.5 align-top">
                                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                                      <input
                                        type="text"
                                        value={editForm.compound_id}
                                        onChange={(e) => setEditForm({ ...editForm, compound_id: e.target.value })}
                                        placeholder="ID"
                                        className="sm:col-span-2 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                                      />
                                      <input
                                        type="text"
                                        value={editForm.name}
                                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                                        placeholder="Name"
                                        className="sm:col-span-3 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                                      />
                                      <input
                                        type="text"
                                        value={editForm.r_group_label}
                                        onChange={(e) => setEditForm({ ...editForm, r_group_label: e.target.value })}
                                        placeholder="R-group"
                                        className="sm:col-span-2 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-violet-200"
                                      />
                                      <input
                                        type="text"
                                        value={editForm.assay_type}
                                        onChange={(e) => setEditForm({ ...editForm, assay_type: e.target.value })}
                                        placeholder="Type"
                                        className="sm:col-span-1 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                                      />
                                      <input
                                        type="text"
                                        value={editForm.assay_value}
                                        onChange={(e) => setEditForm({ ...editForm, assay_value: e.target.value })}
                                        placeholder="Value"
                                        className="sm:col-span-2 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-cyan-200"
                                      />
                                      <input
                                        type="text"
                                        value={editForm.assay_units}
                                        onChange={(e) => setEditForm({ ...editForm, assay_units: e.target.value })}
                                        placeholder="Units"
                                        className="sm:col-span-2 px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                                      />
                                    </div>
                                    <input
                                      type="text"
                                      value={editForm.smiles}
                                      onChange={(e) => setEditForm({ ...editForm, smiles: e.target.value })}
                                      placeholder="SMILES or compound name"
                                      className="w-full px-2 py-1 rounded bg-slate-950 border border-emerald-500/40 font-mono text-emerald-200 text-[11px]"
                                    />
                                  </td>
                                  <td className="px-2.5 py-2 align-top">
                                    <div className="flex gap-1">
                                      <button
                                        type="button"
                                        disabled={repairBusy}
                                        onClick={() => void handleSaveRowEdit()}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500 text-slate-950 font-semibold text-[10.5px]"
                                      >
                                        <Check className="w-3 h-3" />
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingCanon(null)}
                                        className="p-1 rounded bg-slate-800 text-slate-300"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <tr key={`${c.compound_id}-${c.canonical_smiles}`} className="hover:bg-slate-900/50">
                                <td className="px-2.5 py-2 align-top">
                                  <div
                                    className="w-24 h-16 rounded-md mol-svg-dark p-1 border border-slate-700 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
                                    dangerouslySetInnerHTML={{ __html: c.svg }}
                                  />
                                </td>
                                <td className="px-2.5 py-2.5 align-top min-w-[220px] max-w-[300px]">
                                  <div className="font-semibold text-slate-100 truncate" title={`${c.compound_id}: ${c.name}`}>
                                    {c.compound_id}: {c.name}
                                  </div>
                                  {c.r_group_label && (
                                    <div className="text-[10px] text-violet-300">{c.r_group_label}</div>
                                  )}
                                  <div className="text-[10px] text-slate-500 font-mono truncate" title={c.canonical_smiles}>
                                    {c.canonical_smiles}
                                  </div>
                                </td>
                                <td className="px-2.5 py-2.5 align-top">
                                  {c.assay_value ? (
                                    <div className="font-semibold text-cyan-200">
                                      {c.assay_type} {c.assay_value} {c.assay_units}
                                    </div>
                                  ) : (
                                    <div className="text-slate-500">—</div>
                                  )}
                                  {(c.pchembl_est != null || c.lle != null) && (
                                    <div className="text-[10px] text-emerald-300">
                                      {c.pchembl_est != null ? `pChEMBL ${c.pchembl_est}` : ""}
                                      {c.lle != null ? ` · LLE ${c.lle}` : ""}
                                    </div>
                                  )}
                                </td>
                                <td className="px-2.5 py-2.5 align-top text-slate-300">
                                  {c.mw} / {c.clogp} / {c.tpsa}
                                </td>
                                <td className="px-2.5 py-2.5 align-top">
                                  <div className="text-emerald-300">
                                    {c.qed} / {c.sa_score} · {c.lipinski_pass ? "Ro5 Pass" : "Ro5 Warn"} ({c.alerts_count} {c.alerts_count === 1 ? "alert" : "alerts"})
                                  </div>
                                  {(c.herg_prob != null || c.dili_prob != null) && (
                                    <div className="text-[10px] text-slate-300 mt-0.5">
                                      <span className={(c.herg_prob ?? 0) >= 0.5 ? "text-rose-300" : "text-emerald-300"}>
                                        hERG {c.herg_prob != null ? c.herg_prob.toFixed(2) : "—"}
                                      </span>{" "}
                                      ·{" "}
                                      <span className={(c.dili_prob ?? 0) >= 0.5 ? "text-rose-300" : "text-emerald-300"}>
                                        DILI {c.dili_prob != null ? c.dili_prob.toFixed(2) : "—"}
                                      </span>
                                    </div>
                                  )}
                                </td>
                                <td className="px-2.5 py-2.5 align-top">
                                  <div className="flex flex-wrap gap-1">
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfiler(c.canonical_smiles, c.name)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                                    >
                                      <FlaskConical className="w-3 h-3" />
                                      Profile
                                    </button>
                                    {extractRes.id && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => startEditRow(c)}
                                          title="Edit structure or assay inline"
                                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                                        >
                                          <Pencil className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleRemoveCompound(c.canonical_smiles)}
                                          title="Remove compound"
                                          className="p-1 rounded bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </>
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
                      {filteredCompounds.map((c) => {
                        const isEditing = editingCanon === c.canonical_smiles;
                        if (isEditing) {
                          return (
                            <div
                              key={`edit-card-${c.canonical_smiles}`}
                              className="rounded-xl border border-emerald-500/50 bg-slate-900/90 p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-emerald-300 text-[11px]">
                                  Edit Compound
                                </span>
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    disabled={repairBusy}
                                    onClick={() => void handleSaveRowEdit()}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500 text-slate-950 font-semibold text-[10.5px]"
                                  >
                                    <Check className="w-3 h-3" />
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCanon(null)}
                                    className="p-1 rounded bg-slate-800 text-slate-300"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="text"
                                  value={editForm.compound_id}
                                  onChange={(e) => setEditForm({ ...editForm, compound_id: e.target.value })}
                                  placeholder="ID"
                                  className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                                />
                                <input
                                  type="text"
                                  value={editForm.r_group_label}
                                  onChange={(e) => setEditForm({ ...editForm, r_group_label: e.target.value })}
                                  placeholder="R-group"
                                  className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-violet-200"
                                />
                              </div>
                              <input
                                type="text"
                                value={editForm.name}
                                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                                placeholder="Name"
                                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                              />
                              <div className="grid grid-cols-3 gap-1">
                                <input
                                  type="text"
                                  value={editForm.assay_type}
                                  onChange={(e) => setEditForm({ ...editForm, assay_type: e.target.value })}
                                  placeholder="Type"
                                  className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                                />
                                <input
                                  type="text"
                                  value={editForm.assay_value}
                                  onChange={(e) => setEditForm({ ...editForm, assay_value: e.target.value })}
                                  placeholder="Value"
                                  className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-cyan-200"
                                />
                                <input
                                  type="text"
                                  value={editForm.assay_units}
                                  onChange={(e) => setEditForm({ ...editForm, assay_units: e.target.value })}
                                  placeholder="Units"
                                  className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                                />
                              </div>
                              <input
                                type="text"
                                value={editForm.smiles}
                                onChange={(e) => setEditForm({ ...editForm, smiles: e.target.value })}
                                placeholder="SMILES or compound name"
                                className="w-full px-2 py-1 rounded bg-slate-950 border border-emerald-500/40 font-mono text-emerald-200 text-[10.5px]"
                              />
                            </div>
                          );
                        }

                        return (
                          <div
                            key={`${c.compound_id}-${c.canonical_smiles}`}
                            className="rounded-xl border border-slate-800 bg-slate-900/65 hover:border-slate-700 p-3 flex flex-col justify-between gap-2.5 transition"
                          >
                            <div className="space-y-2">
                              {/* Top Bar */}
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-bold text-slate-100 font-mono text-[11px] truncate">
                                    {c.compound_id}
                                  </span>
                                  {c.r_group_label && (
                                    <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200 text-[9.5px] truncate">
                                      {c.r_group_label}
                                    </span>
                                  )}
                                </div>
                                {c.assay_value ? (
                                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 font-semibold text-[10px] shrink-0">
                                    {c.assay_type} {c.assay_value} {c.assay_units}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-500">—</span>
                                )}
                              </div>

                              {/* Structure Box */}
                              <div
                                className="w-full h-28 rounded-lg mol-svg-dark p-1.5 border border-slate-700 overflow-hidden flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                                dangerouslySetInnerHTML={{ __html: c.svg }}
                              />

                              {/* Name & SMILES */}
                              <div>
                                <div className="font-semibold text-slate-100 truncate" title={c.name}>
                                  {c.name}
                                </div>
                                <div className="text-[10px] text-slate-500 font-mono truncate" title={c.canonical_smiles}>
                                  {c.canonical_smiles}
                                </div>
                              </div>

                              {/* Metrics */}
                              <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg px-2 py-1.5 space-y-1 text-[10.5px]">
                                <div className="flex items-center justify-between gap-2 text-slate-300">
                                  <span>MW {c.mw} · cLogP {c.clogp}</span>
                                  <span>TPSA {c.tpsa}</span>
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                                  {(c.pchembl_est != null || c.lle != null) ? (
                                    <span className="text-emerald-300 font-semibold">
                                      {c.pchembl_est != null ? `pChEMBL ${c.pchembl_est}` : ""}
                                      {c.lle != null ? ` · LLE ${c.lle}` : ""}
                                    </span>
                                  ) : (
                                    <span className="text-emerald-300">
                                      QED {c.qed} · SA {c.sa_score}
                                    </span>
                                  )}
                                  <span className={c.lipinski_pass ? "text-slate-400" : "text-amber-300"}>
                                    {c.lipinski_pass ? "Ro5 Pass" : "Ro5 Warn"} · {c.alerts_count} {c.alerts_count === 1 ? "alert" : "alerts"}
                                  </span>
                                </div>
                                {(c.herg_prob != null || c.dili_prob != null) && (
                                  <div className="text-[10px] text-slate-300">
                                    <span className={(c.herg_prob ?? 0) >= 0.5 ? "text-rose-300" : "text-emerald-300"}>
                                      hERG {c.herg_prob != null ? c.herg_prob.toFixed(2) : "—"}
                                    </span>{" "}
                                    ·{" "}
                                    <span className={(c.dili_prob ?? 0) >= 0.5 ? "text-rose-300" : "text-emerald-300"}>
                                      DILI {c.dili_prob != null ? c.dili_prob.toFixed(2) : "—"}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/80">
                              <button
                                type="button"
                                onClick={() => onOpenProfiler(c.canonical_smiles, c.name)}
                                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10.5px] font-semibold"
                              >
                                <FlaskConical className="w-3 h-3" />
                                Profile
                              </button>
                              {extractRes.id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditRow(c)}
                                    title="Edit structure or assay inline"
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoveCompound(c.canonical_smiles)}
                                    title="Remove compound"
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* INTERACTIVE UNPARSED ENTRIES REPAIR */}
              {unparsedList.length > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/35 rounded-lg p-3 text-[11px] text-amber-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold">
                      Unparsed Entries Requiring Inline Repair ({unparsedList.length})
                    </div>
                    {extractRes.id && unparsedList.length > 1 && (
                      <button
                        type="button"
                        disabled={repairBusy}
                        onClick={() => void handleRetryAllUnparsed()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-100 text-[10.5px] font-semibold disabled:opacity-50"
                      >
                        <RotateCw className={`w-3 h-3 ${batchRetrying ? "animate-spin" : ""}`} />
                        {batchRetrying ? "Retrying Lookups..." : "Retry All Unparsed"}
                      </button>
                    )}
                  </div>
                  {unparsedList.map((u, i) => (
                    <div
                      key={`${u.compound_id}-${i}`}
                      className="flex flex-wrap items-center gap-2 bg-slate-950/60 border border-amber-500/20 rounded-lg p-2"
                    >
                      <div className="flex-1 min-w-[200px]">
                        <div className="font-semibold text-amber-100">
                          {u.compound_id}
                          {u.name && u.name !== u.compound_id ? ` (${u.name})` : ""}
                          {u.assay_value ? ` · ${u.assay_type} ${u.assay_value} ${u.assay_units}` : ""}
                        </div>
                        <div className="text-[10px] text-amber-300/80 truncate">{u.reason}</div>
                      </div>
                      {extractRes.id && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={unparsedInputs[i] ?? u.raw_smiles ?? ""}
                            onChange={(e) =>
                              setUnparsedInputs((prev) => ({ ...prev, [i]: e.target.value }))
                            }
                            placeholder="Corrected SMILES or Drug/IUPAC Name"
                            className="w-56 px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-emerald-200 text-[10.5px]"
                          />
                          <button
                            type="button"
                            disabled={repairBusy}
                            onClick={() => void handleRepairUnparsed(i, u, true)}
                            title="Retry automated PubChem / ChEMBL name lookup for this row"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 text-[10.5px] font-semibold disabled:opacity-50"
                          >
                            <RotateCw className={`w-3 h-3 ${retryingIdx === i ? "animate-spin" : ""}`} />
                            Retry Lookup
                          </button>
                          <button
                            type="button"
                            disabled={repairBusy}
                            onClick={() => void handleRepairUnparsed(i, u, false)}
                            className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[10.5px]"
                          >
                            Repair &amp; Add
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDismissUnparsed(i)}
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                            title="Dismiss"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
