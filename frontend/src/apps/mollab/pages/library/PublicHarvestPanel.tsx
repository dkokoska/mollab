import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Box,
  CheckSquare,
  Database,
  Download,
  FlaskConical,
  GitCompare,
  Globe,
  RefreshCw,
  Search,
  Sparkles,
  Square,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type {
  ProjectRecord,
  PublicHarvestItem,
  PublicHarvestPresetItem,
  PublicHarvestResponse,
} from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenPbpk: (smiles: string, name: string) => void;
  onOpenDocking: (smiles: string, name: string) => void;
  onSendToCompare: (items: { name: string; smiles: string }[]) => void;
  onOpenLibraryProject?: (projectId: number) => void;
  onOpenDatasetsTab?: () => void;
  onImported: (opts: {
    savedProject?: boolean;
    projectId?: number | null;
    projectName?: string | null;
    savedDataset?: boolean;
    datasetName?: string | null;
  }) => void;
}

const CATEGORY_TABS: { id: "all" | "agro" | "pharma" | "diversity"; label: string }[] = [
  { id: "all", label: "All Presets" },
  { id: "agro", label: "Agro & Bioherbicides" },
  { id: "pharma", label: "Pharma & Clinical" },
  { id: "diversity", label: "Natural Products & Fragments" },
];

const CATEGORY_BADGE: Record<string, string> = {
  agro: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
  pharma: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
  diversity: "bg-violet-500/15 border-violet-500/35 text-violet-200",
};

export const PublicHarvestPanel: React.FC<Props> = ({
  projects,
  activeProjectId,
  onOpenProfiler,
  onOpenPbpk,
  onOpenDocking,
  onSendToCompare,
  onOpenLibraryProject,
  onOpenDatasetsTab,
  onImported,
}) => {
  const [presets, setPresets] = useState<PublicHarvestPresetItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<"all" | "agro" | "pharma" | "diversity">("all");
  const [customQuery, setCustomQuery] = useState("");
  const [sourceMode, setSourceMode] = useState<"auto" | "chembl" | "pubchem">("auto");
  const [limit, setLimit] = useState<number>(24);
  const [minMw, setMinMw] = useState<string>("");
  const [maxMw, setMaxMw] = useState<string>("");

  const [harvestBusy, setHarvestBusy] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [harvestRes, setHarvestRes] = useState<PublicHarvestResponse | null>(null);
  const [harvestErr, setHarvestErr] = useState<string | null>(null);
  const harvestElapsed = useElapsedSeconds(harvestBusy);

  const [selectedSmiles, setSelectedSmiles] = useState<Record<string, boolean>>({});
  const [importTarget, setImportTarget] = useState<"project" | "custom_dataset" | "both">("project");
  const [targetProjectId, setTargetProjectId] = useState<number | "">(
    typeof activeProjectId === "number" ? activeProjectId : projects[0]?.id ?? ""
  );
  const [newProjectName, setNewProjectName] = useState("");
  const [datasetName, setDatasetName] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [lastImportResult, setLastImportResult] = useState<{
    projectId?: number | null;
    projectName?: string | null;
    datasetId?: number | null;
    datasetName?: string | null;
  } | null>(null);

  useEffect(() => {
    if (typeof activeProjectId === "number") {
      setTargetProjectId(activeProjectId);
    } else if (!targetProjectId && projects.length > 0) {
      setTargetProjectId(projects[0].id);
    }
  }, [activeProjectId, projects, targetProjectId]);

  useEffect(() => {
    let cancelled = false;
    mollabApi
      .listPublicHarvestPresets()
      .then((res) => {
        if (!cancelled && Array.isArray(res.presets)) {
          setPresets(res.presets);
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredPresets = useMemo(
    () =>
      categoryFilter === "all"
        ? presets
        : presets.filter((p) => p.category === categoryFilter),
    [presets, categoryFilter]
  );

  const runHarvest = async (opts: {
    presetId?: string | null;
    query?: string;
    offset?: number;
    forceRefresh?: boolean;
  }) => {
    if (IS_STANDALONE) return;
    setHarvestBusy(true);
    setHarvestErr(null);
    setImportNotice(null);
    setActivePresetId(opts.presetId ?? null);
    try {
      const parsedMin = minMw.trim() ? Number(minMw) : null;
      const parsedMax = maxMw.trim() ? Number(maxMw) : null;
      const res = await mollabApi.runPublicHarvest({
        preset_id: opts.presetId ?? null,
        query: opts.query ?? customQuery.trim(),
        source: sourceMode,
        limit,
        min_mw: parsedMin != null && Number.isFinite(parsedMin) ? parsedMin : null,
        max_mw: parsedMax != null && Number.isFinite(parsedMax) ? parsedMax : null,
        offset: opts.offset ?? 0,
        force_refresh: Boolean(opts.forceRefresh),
      });
      setHarvestRes(res);
      setDatasetName(res.label.replace(/^Custom Harvest:\s*/i, "").trim());
      const nextSel: Record<string, boolean> = {};
      for (const it of res.items) {
        nextSel[it.canonical_smiles] = !it.already_in_library;
      }
      setSelectedSmiles(nextSel);
    } catch (err) {
      setHarvestErr(err instanceof Error ? err.message : "Public harvest request failed.");
    } finally {
      setHarvestBusy(false);
    }
  };

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customQuery.trim()) return;
    void runHarvest({ presetId: null, query: customQuery.trim(), offset: 0 });
  };

  const items: PublicHarvestItem[] = harvestRes?.items || [];
  const selectedItems = useMemo(
    () => items.filter((it) => selectedSmiles[it.canonical_smiles]),
    [items, selectedSmiles]
  );

  const handleToggleItem = (canon: string) => {
    setSelectedSmiles((prev) => ({ ...prev, [canon]: !prev[canon] }));
  };

  const handleSelectAll = () => {
    const next: Record<string, boolean> = {};
    for (const it of items) next[it.canonical_smiles] = true;
    setSelectedSmiles(next);
  };

  const handleSelectNewOnly = () => {
    const next: Record<string, boolean> = {};
    for (const it of items) next[it.canonical_smiles] = !it.already_in_library;
    setSelectedSmiles(next);
  };

  const handleClearSelection = () => {
    setSelectedSmiles({});
  };

  const handleImportSelected = async () => {
    if (selectedItems.length === 0 || IS_STANDALONE) return;
    setImportBusy(true);
    setHarvestErr(null);
    setImportNotice(null);
    setLastImportResult(null);
    try {
      const presetObj = harvestRes?.preset_id
        ? presets.find((p) => p.id === harvestRes.preset_id)
        : undefined;
      const res = await mollabApi.importPublicHarvest({
        target: importTarget,
        project_id:
          importTarget !== "custom_dataset" && !newProjectName.trim() && targetProjectId !== ""
            ? Number(targetProjectId)
            : null,
        new_project_name: newProjectName.trim(),
        dataset_name: datasetName.trim() || harvestRes?.label || "Public Harvest Pool",
        tags: presetObj?.tags || [],
        items: selectedItems.map((it) => ({
          name: it.name,
          smiles: it.canonical_smiles,
          source: it.source,
          external_id: it.external_id,
        })),
      });

      const savedCanons = new Set(res.saved_compounds.map((s) => s.canonical_smiles));
      if (savedCanons.size > 0 && harvestRes) {
        setHarvestRes({
          ...harvestRes,
          items: harvestRes.items.map((it) =>
            savedCanons.has(it.canonical_smiles) ? { ...it, already_in_library: true } : it
          ),
        });
      }

      const parts: string[] = [];
      if (res.compounds_saved > 0) {
        parts.push(`Saved ${res.compounds_saved} molecule${res.compounds_saved === 1 ? "" : "s"} to "${res.project_name || "Project"}"`);
      }
      if (res.dataset_name) {
        parts.push(`Indexed "${res.dataset_name}" in Datasets`);
      }
      if (res.compounds_skipped > 0) {
        parts.push(`${res.compounds_skipped} skipped`);
      }
      setImportNotice(parts.join(" · ") || "Import completed.");
      setLastImportResult({
        projectId: res.project_id,
        projectName: res.project_name,
        datasetId: res.dataset_id,
        datasetName: res.dataset_name,
      });
      setNewProjectName("");
      onImported({
        savedProject: res.compounds_saved > 0,
        projectId: res.project_id,
        projectName: res.project_name,
        savedDataset: Boolean(res.dataset_id),
        datasetName: res.dataset_name,
      });
    } catch (err) {
      setHarvestErr(err instanceof Error ? err.message : "Failed to import selected molecules.");
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {IS_STANDALONE && (
        <div className="bg-amber-950/30 border border-amber-500/35 text-amber-200 rounded-xl px-4 py-3">
          Live ChEMBL &amp; PubChem harvesting requires a live MolLab backend server. Use Library &amp; Memory or Wide-Net Discovery in portable mode.
        </div>
      )}

      {/* Curated Starter Preset Harvesters */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-cyan-400" />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                Curated ChEMBL &amp; PubChem Starter Harvesters
              </h3>
              <p className="text-[11px] text-slate-400">
                Pull real experimental structures on demand, preview RDKit descriptors &amp; 2D depictions, then save into a Project or Screening Pool.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] transition ${
                  categoryFilter === tab.id
                    ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200 font-semibold"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {filteredPresets.map((p) => {
            const isRunningThis = harvestBusy && activePresetId === p.id;
            const isLast = !harvestBusy && harvestRes?.preset_id === p.id;
            return (
              <div
                key={p.id}
                className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                  isLast
                    ? "bg-cyan-950/25 border-cyan-500/45"
                    : "bg-slate-900/60 border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-100 leading-snug">{p.label}</span>
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold uppercase ${
                        CATEGORY_BADGE[p.category] || "bg-slate-800 border-slate-700 text-slate-300"
                      }`}
                    >
                      {p.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{p.description}</p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                  <span className="text-[10px] text-slate-500">{p.source_hint}</span>
                  <button
                    type="button"
                    disabled={harvestBusy || IS_STANDALONE}
                    onClick={() => void runHarvest({ presetId: p.id, query: "", offset: 0 })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px] disabled:opacity-50 transition"
                  >
                    <Download className="w-3 h-3" />
                    {isRunningThis ? `Fetching (${formatElapsed(harvestElapsed)})...` : "Harvest"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Keyword / Target Harvester */}
      <form
        onSubmit={handleSubmitCustom}
        className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3"
      >
        <div className="flex items-center gap-1.5 font-semibold text-emerald-300 uppercase text-[11px] tracking-wider">
          <Search className="w-3.5 h-3.5" />
          Custom ChEMBL / PubChem Keyword &amp; Target Harvest
        </div>
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2">
          <input
            type="text"
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="Target, scaffold, or class (e.g. 'acetolactate synthase', 'triazole', 'macrocycle', 'coumarin')..."
            className="w-full md:flex-1 md:min-w-[200px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
          />
          <select
            value={sourceMode}
            onChange={(e) => setSourceMode(e.target.value as "auto" | "chembl" | "pubchem")}
            className="w-full md:w-44 shrink-0 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          >
            <option value="auto">Auto (ChEMBL + PubChem)</option>
            <option value="chembl">ChEMBL Only</option>
            <option value="pubchem">PubChem Only</option>
          </select>
          <input
            type="number"
            min={0}
            max={3000}
            value={minMw}
            onChange={(e) => setMinMw(e.target.value)}
            placeholder="Min MW"
            className="w-24 shrink-0 px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          />
          <input
            type="number"
            min={0}
            max={3000}
            value={maxMw}
            onChange={(e) => setMaxMw(e.target.value)}
            placeholder="Max MW"
            className="w-24 shrink-0 px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          />
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="w-16 shrink-0 px-2 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          >
            <option value={12}>12</option>
            <option value={24}>24</option>
            <option value={40}>40</option>
          </select>
          <button
            type="submit"
            disabled={harvestBusy || IS_STANDALONE || !customQuery.trim()}
            className="w-full md:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold whitespace-nowrap disabled:opacity-50 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {harvestBusy && !activePresetId ? `Fetching (${formatElapsed(harvestElapsed)})...` : "Harvest Live"}
          </button>
        </div>
      </form>

      {harvestErr && (
        <div className="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-2.5">
          {harvestErr}
        </div>
      )}
      {importNotice && (
        <div className="bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span>{importNotice}</span>
          <div className="flex flex-wrap items-center gap-2">
            {lastImportResult?.projectId != null && onOpenLibraryProject && (
              <button
                type="button"
                onClick={() => onOpenLibraryProject(lastImportResult.projectId!)}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-100 text-[11px] font-semibold transition"
              >
                Open &ldquo;{lastImportResult.projectName || "Project"}&rdquo; in Library &rarr;
              </button>
            )}
            {lastImportResult?.datasetId != null && onOpenDatasetsTab && (
              <button
                type="button"
                onClick={onOpenDatasetsTab}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-100 text-[11px] font-semibold transition"
              >
                View in Datasets &rarr;
              </button>
            )}
          </div>
        </div>
      )}

      {/* Harvest Results & Bulk Import Bar */}
      {harvestRes && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-100 text-sm">{harvestRes.label}</span>
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px] font-semibold">
                  {harvestRes.total_returned} molecules · {harvestRes.source_summary}
                </span>
                {harvestRes.cached && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px]">
                    Cached SQLite Hit
                  </span>
                )}
              </div>
              {harvestRes.warnings.length > 0 && (
                <div className="text-[11px] text-amber-300">{harvestRes.warnings.join(" ")}</div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={harvestBusy}
                onClick={() =>
                  void runHarvest({
                    presetId: harvestRes.preset_id,
                    query: harvestRes.query_used,
                    offset: harvestRes.offset,
                    forceRefresh: true,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
              >
                <RefreshCw className={`w-3 h-3 ${harvestBusy ? "animate-spin" : ""}`} />
                Refresh
              </button>
              {harvestRes.total_returned > 0 && (
                <button
                  type="button"
                  disabled={harvestBusy}
                  onClick={() =>
                    void runHarvest({
                      presetId: harvestRes.preset_id,
                      query: harvestRes.query_used,
                      offset: harvestRes.next_offset,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold"
                >
                  Fetch Next Batch (offset {harvestRes.next_offset})
                </button>
              )}
            </div>
          </div>

          {items.length > 0 && (
            <>
              {/* Bulk Save / Compare Bar */}
              <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                  >
                    Select All ({items.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectNewOnly}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-200 text-[11px]"
                  >
                    New Only ({items.filter((i) => !i.already_in_library).length})
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 text-[11px]"
                  >
                    Clear
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={importTarget}
                    onChange={(e) =>
                      setImportTarget(e.target.value as "project" | "custom_dataset" | "both")
                    }
                    className="px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200"
                  >
                    <option value="project">Save to Project</option>
                    <option value="custom_dataset">Save as Screening Dataset</option>
                    <option value="both">Save to Project + Dataset</option>
                  </select>

                  {importTarget !== "custom_dataset" && (
                    <>
                      <select
                        value={targetProjectId}
                        disabled={Boolean(newProjectName.trim())}
                        onChange={(e) =>
                          setTargetProjectId(e.target.value ? Number(e.target.value) : "")
                        }
                        className="px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 disabled:opacity-50"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newProjectName}
                        onChange={(e) => setNewProjectName(e.target.value)}
                        placeholder="Or new project name..."
                        className="w-40 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </>
                  )}

                  {importTarget !== "project" && (
                    <input
                      type="text"
                      value={datasetName}
                      onChange={(e) => setDatasetName(e.target.value)}
                      placeholder="Dataset pool name..."
                      className="w-44 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                    />
                  )}

                  <button
                    type="button"
                    disabled={importBusy || selectedItems.length === 0}
                    onClick={() => void handleImportSelected()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
                  >
                    <Database className="w-3.5 h-3.5" />
                    {importBusy ? "Saving..." : `Save Selected (${selectedItems.length})`}
                  </button>

                  <button
                    type="button"
                    disabled={selectedItems.length === 0}
                    onClick={() =>
                      onSendToCompare(
                        selectedItems.map((it) => ({
                          name: it.name,
                          smiles: it.canonical_smiles,
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-cyan-200 font-semibold disabled:opacity-50"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    Send to Compare
                  </button>
                </div>
              </div>

              {/* Harvested Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {items.map((it) => {
                  const checked = Boolean(selectedSmiles[it.canonical_smiles]);
                  return (
                    <div
                      key={it.canonical_smiles}
                      className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                        checked
                          ? "bg-slate-900/90 border-emerald-500/45"
                          : "bg-slate-900/45 border-slate-800"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleItem(it.canonical_smiles)}
                            className="flex items-start gap-2 text-left min-w-0"
                          >
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                            )}
                            <span className="font-semibold text-slate-100 truncate">{it.name}</span>
                          </button>
                          <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                            {it.already_in_library && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[9.5px] font-semibold">
                                In Library
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[9.5px]">
                              {it.external_id || it.source}
                            </span>
                            {it.max_phase != null && it.max_phase > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[9.5px]">
                                Ph {it.max_phase}
                              </span>
                            )}
                          </div>
                        </div>

                        <SafeSvg
                          className="rounded-lg mol-svg-dark border border-slate-800/80 p-1.5 flex items-center justify-center [&>svg]:max-h-28"
                          svg={it.svg}
                        />

                        <div className="grid grid-cols-4 gap-1 text-center text-[10.5px] bg-slate-950/60 border border-slate-800/80 rounded-lg py-1.5 px-1">
                          <div>
                            <div className="text-slate-500 text-[9.5px]">MW</div>
                            <div className="text-slate-200 font-semibold">{it.mw}</div>
                          </div>
                          <div>
                            <div className="text-slate-500 text-[9.5px]">cLogP</div>
                            <div className="text-slate-200 font-semibold">{it.clogp}</div>
                          </div>
                          <div>
                            <div className="text-slate-500 text-[9.5px]">TPSA</div>
                            <div className="text-slate-200 font-semibold">{it.tpsa}</div>
                          </div>
                          <div>
                            <div className="text-slate-500 text-[9.5px]">QED</div>
                            <div className="text-slate-200 font-semibold">{it.qed}</div>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/70">
                        <button
                          type="button"
                          onClick={() => onOpenProfiler(it.canonical_smiles, it.name)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold"
                        >
                          <FlaskConical className="w-3 h-3" /> Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDocking(it.canonical_smiles, it.name)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 text-[10.5px]"
                        >
                          <Box className="w-3 h-3" /> 3D Dock
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPbpk(it.canonical_smiles, it.name)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[10.5px]"
                        >
                          <Activity className="w-3 h-3" /> In Planta
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
