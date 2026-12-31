import React from "react";
import { Database, DownloadCloud, Layers, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import type {
  CacheStatsResponse,
  CustomDatasetRecord,
  EpaCtxStatusResponse,
  HazardDatasetStatusItem,
} from "../../../apps/mollab/types";
import { formatElapsed } from "../../../apps/mollab/useElapsedSeconds";

interface Props {
  datasets: HazardDatasetStatusItem[];
  syncingDataset: string | null;
  syncElapsedSec: number;
  datasetMsg: string | null;
  onSyncDataset: (ds: "all" | "apistox" | "efsa" | "watchlist" | "ecotox" | "moa") => void;
  epaCtxStatus: EpaCtxStatusResponse | null;
  backfillingCtx: boolean;
  onBackfillEcotoxCtx: () => void;
  customDatasets: CustomDatasetRecord[];
  onNavigateHash?: (hash: string) => void;
  cacheStats: CacheStatsResponse | null;
  clearingCat: string | null;
  cacheMsg: string | null;
  onClearCache: (category: string) => void;
}

export const DataCacheTab: React.FC<Props> = ({
  datasets,
  syncingDataset,
  syncElapsedSec,
  datasetMsg,
  onSyncDataset,
  epaCtxStatus,
  backfillingCtx,
  onBackfillEcotoxCtx,
  customDatasets,
  onNavigateHash,
  cacheStats,
  clearingCat,
  cacheMsg,
  onClearCache,
}) => {
  const totalCustomMols = customDatasets.reduce((sum, d) => sum + (d.row_count || 0), 0);

  return (
    <div className="space-y-5 text-xs">
      {/* External & Custom Datasets Summary */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-slate-100">
              External &amp; Custom Dataset Registry ({customDatasets.length} installed ·{" "}
              {totalCustomMols.toLocaleString()} structures)
            </div>
            <div className="text-[11px] text-slate-400">
              Includes Zenodo connectors (such as ChemDiv 33k SMPI-nog), BYO CSV/TSV/SDF libraries, and distilled QSAR featurizers stored under gitignored{" "}
              <code className="text-slate-300">backend/mollab_data/custom_datasets/</code>.
            </div>
          </div>
        </div>
        {onNavigateHash && (
          <button
            type="button"
            onClick={() => onNavigateHash("#/mollab/library")}
            className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold text-xs shrink-0"
          >
            Open Library &amp; Custom Datasets
          </button>
        )}
      </div>

      {/* Crop-Protection Hazard Datasets (ApisTox, EFSA OpenFoodTox & US EPA ECOTOX) */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-200">
                Crop-Protection Hazard Datasets (ApisTox, EFSA OpenFoodTox &amp; US EPA ECOTOX)
              </h2>
              <p className="text-[11px] text-slate-400">
                Local SQLite + Morgan fingerprint read-across, CompTox/GenRA DTXSID links &amp; ML pollinator classifier stored in{" "}
                <code>mollab.db</code>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => onSyncDataset("apistox")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "apistox" ? `Syncing ApisTox (${formatElapsed(syncElapsedSec)})...` : "Sync ApisTox"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => onSyncDataset("efsa")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "efsa" ? `Syncing EFSA (${formatElapsed(syncElapsedSec)})...` : "Sync EFSA OpenFoodTox"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => onSyncDataset("ecotox")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "ecotox"
                ? `Syncing ECOTOX (${formatElapsed(syncElapsedSec)})...`
                : "Sync EPA ECOTOX (~137 MB)"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => onSyncDataset("moa")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-violet-300 text-xs font-semibold disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5" />
              {syncingDataset === "moa"
                ? `Syncing MoA (${formatElapsed(syncElapsedSec)})...`
                : "Sync HRAC / FRAC / IRAC MoA"}
            </button>
            <button
              type="button"
              disabled={syncingDataset !== null}
              onClick={() => onSyncDataset("all")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingDataset === "all" ? "animate-spin" : ""}`} />
              {syncingDataset === "all" ? `Syncing Core (${formatElapsed(syncElapsedSec)})...` : "Sync Core Datasets"}
            </button>
          </div>
        </div>

        {datasetMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300">
            {datasetMsg}
          </div>
        )}

        {/* EPA CompTox / CTX API Backfill Bar */}
        {epaCtxStatus && (
          <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-cyan-200">EPA CompTox / CTX API</span>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                    epaCtxStatus.configured
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-slate-800 border-slate-700 text-amber-200"
                  }`}
                >
                  {epaCtxStatus.configured ? "Key Configured" : "CTX_API_KEY Missing"}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                {epaCtxStatus.ecotox_smiles_linked.toLocaleString()} /{" "}
                {epaCtxStatus.ecotox_total.toLocaleString()} ECOTOX chemicals SMILES-linked ·{" "}
                {epaCtxStatus.ecotox_missing_smiles.toLocaleString()} DTXSIDs missing SMILES ·{" "}
                {epaCtxStatus.cached_profiles} cached CompTox profiles
              </div>
            </div>
            <button
              type="button"
              disabled={!epaCtxStatus.configured || backfillingCtx || syncingDataset !== null}
              onClick={onBackfillEcotoxCtx}
              title={
                epaCtxStatus.configured
                  ? "Batch-resolve missing ECOTOX DTXSIDs into SMILES and Morgan fingerprints"
                  : "Add CTX_API_KEY to /home/david/mollab/.env first"
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-semibold disabled:opacity-45"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${backfillingCtx ? "animate-spin" : ""}`} />
              {backfillingCtx
                ? `Backfilling ECOTOX (${formatElapsed(syncElapsedSec)})...`
                : "Backfill ECOTOX via CTX"}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {datasets.map((ds) => {
            const isReady = ds.status === "ready" && ds.row_count > 0;
            const meta = ds.metadata || {};
            return (
              <div key={ds.dataset_key} className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200 truncate" title={ds.label}>
                    {ds.label}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase shrink-0 ${
                      isReady
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : "bg-slate-800 border-slate-700 text-slate-400"
                    }`}
                  >
                    {isReady ? "Synced" : "Not Synced"}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 tabular-nums">
                  {ds.row_count.toLocaleString()} chemicals indexed
                  {meta.cv_roc_auc != null ? ` · Bee ML CV AUC ${Number(meta.cv_roc_auc).toFixed(3)}` : ""}
                  {meta.toxic_count != null ? ` (${meta.toxic_count} bee-toxic)` : ""}
                  {meta.structure_linked_count != null
                    ? ` · ${Number(meta.structure_linked_count).toLocaleString()} SMILES-linked`
                    : ""}
                  {meta.high_aquatic_count != null
                    ? ` (${Number(meta.high_aquatic_count).toLocaleString()} high aquatic)`
                    : ""}
                </div>
                <div className="text-[10px] text-slate-500 truncate" title={meta.archive ? String(meta.archive) : undefined}>
                  {ds.synced_at
                    ? `Updated ${ds.synced_at.slice(0, 16).replace("T", " ")} UTC${meta.archive ? ` · ${meta.archive}` : ""}`
                    : "Click Sync above to download into mollab.db"}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SQLite Persistence & Cache Manager */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-200">SQLite Store &amp; Cache Management</h2>
              {cacheStats && (
                <div className="text-[11px] text-slate-400">
                  <code className="text-slate-300">{cacheStats.db_path}</code> · {cacheStats.db_size_kb} KB ·{" "}
                  {cacheStats.total_cache_entries} cached entries
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={clearingCat !== null || (cacheStats?.total_cache_entries ?? 0) === 0}
            onClick={() => onClearCache("all")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-semibold disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {clearingCat === "all" ? "Clearing..." : "Clear All Cache"}
          </button>
        </div>

        {cacheMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-300">
            {cacheMsg}
          </div>
        )}

        {cacheStats && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-[11px]">
              {[
                ["Projects", cacheStats.table_counts.mollab_projects ?? 0],
                ["Compounds", cacheStats.table_counts.mollab_compounds ?? 0],
                ["Lab Notebook", cacheStats.table_counts.mollab_notebook_entries ?? 0],
                ["Agent Threads", cacheStats.table_counts.mollab_agent_threads ?? 0],
                ["Doc2Mol Runs", cacheStats.table_counts.mollab_doc2mol_extractions ?? 0],
                ["Discovery Runs", cacheStats.table_counts.mollab_discovery_runs ?? 0],
                ["QSAR Models", cacheStats.table_counts.mollab_qsar_models ?? 0],
                ["Custom Alerts", cacheStats.table_counts.mollab_custom_alerts ?? 0],
                ["Custom Datasets", cacheStats.table_counts.mollab_custom_datasets ?? customDatasets.length],
                ["ApisTox Bees", cacheStats.table_counts.mollab_apistox ?? 0],
                ["EFSA / EU Hazards", cacheStats.table_counts.mollab_efsa_hazards ?? 0],
                ["EPA ECOTOX", cacheStats.table_counts.mollab_ecotox ?? 0],
                ["HRAC/FRAC/IRAC MoA", cacheStats.table_counts.mollab_agro_moa ?? 0],
                ["IUCLID Dossiers", cacheStats.table_counts.mollab_iuclid_dossiers ?? 0],
                ["IUCLID Studies", cacheStats.table_counts.mollab_iuclid_studies ?? 0],
              ].map(([lbl, cnt]) => (
                <span key={String(lbl)} className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300">
                  {lbl}: <strong className="text-slate-100">{cnt}</strong>
                </span>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {cacheStats.categories.map((cat) => (
                <div
                  key={cat.category}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/70 border border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{cat.label}</div>
                    <div className="text-[10.5px] text-slate-400">{cat.count} entries</div>
                  </div>
                  <button
                    type="button"
                    disabled={cat.count === 0 || clearingCat !== null}
                    onClick={() => onClearCache(cat.category)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10.5px] text-slate-300 border border-slate-700 disabled:opacity-35"
                  >
                    {clearingCat === cat.category ? "..." : "Clear"}
                  </button>
                </div>
              ))}
            </div>

            {(cacheStats.disk_caches?.length ?? 0) > 0 && (
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                  Local Disk Caches &amp; Physics Binaries (backend/mollab_data/)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  {cacheStats.disk_caches?.map((dc) => (
                    <div
                      key={dc.id}
                      className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200 truncate">{dc.label}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${
                            dc.status === "Ready" || dc.status === "Active"
                              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                              : "bg-slate-800 border-slate-700 text-slate-400"
                          }`}
                        >
                          {dc.status}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-400">{dc.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
