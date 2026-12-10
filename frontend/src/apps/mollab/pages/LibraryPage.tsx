import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Box,
  Database,
  Download,
  FlaskConical,
  FolderPlus,
  GitCompare,
  Network,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../api";
import { InfoTooltip } from "../components/InfoTooltip";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  AlertScreenResponse,
  CompoundRecord,
  CustomAlertRecord,
  MemorySearchResponse,
  MemoryStatusResponse,
  ProjectRecord,
  ReadAcrossResponse,
} from "../types";

interface Props {
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  onProjectsChanged: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenPbpk: (smiles: string, name: string) => void;
  onOpenDocking: (smiles: string, name: string) => void;
  onSendProjectToCompare: (items: { name: string; smiles: string }[]) => void;
}

export const LibraryPage: React.FC<Props> = ({
  projects,
  activeProjectId,
  onProjectsChanged,
  onOpenProfiler,
  onOpenPbpk,
  onOpenDocking,
  onSendProjectToCompare,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<number | "all">(
    typeof activeProjectId === "number" ? activeProjectId : "all"
  );
  const [query, setQuery] = useState("");
  const [compounds, setCompounds] = useState<CompoundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [newProjName, setNewProjName] = useState("");
  const [newProjTarget, setNewProjTarget] = useState("");
  const [showNewProj, setShowNewProj] = useState(false);

  const [editingNotesId, setEditingNotesId] = useState<number | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [editingMetaId, setEditingMetaId] = useState<number | null>(null);
  const [tagsDraft, setTagsDraft] = useState("");
  const [expIc50Draft, setExpIc50Draft] = useState("");
  const [expSolDraft, setExpSolDraft] = useState("");
  const [expClDraft, setExpClDraft] = useState("");

  const [targetInspectName, setTargetInspectName] = useState<string | null>(null);
  const [targetRa, setTargetRa] = useState<ReadAcrossResponse | null>(null);
  const [targetLoading, setTargetLoading] = useState(false);
  const [targetErr, setTargetErr] = useState<string | null>(null);

  const [memMode, setMemMode] = useState(false);
  const [memQuery, setMemQuery] = useState("");
  const [memStatus, setMemStatus] = useState<MemoryStatusResponse | null>(null);
  const [memRes, setMemRes] = useState<MemorySearchResponse | null>(null);
  const [memLoading, setMemLoading] = useState(false);
  const [memSyncLoading, setMemSyncLoading] = useState(false);
  const memElapsed = useElapsedSeconds(memLoading);
  const memSyncElapsed = useElapsedSeconds(memSyncLoading);
  const targetElapsed = useElapsedSeconds(targetLoading);

  // Library vs Custom SMARTS Alerts sub-tab
  const [subView, setSubView] = useState<"library" | "alerts">("library");
  const [customAlerts, setCustomAlerts] = useState<CustomAlertRecord[]>([]);
  const [alertName, setAlertName] = useState("");
  const [alertSmarts, setAlertSmarts] = useState("");
  const [alertSeverity, setAlertSeverity] = useState<"high" | "medium" | "info">("medium");
  const [alertDomain, setAlertDomain] = useState<"all" | "pharma" | "agro">("all");
  const [alertRemediation, setAlertRemediation] = useState("");
  const [testSmiles, setTestSmiles] = useState("CN1C=NC2=C1C(=O)N(C(=O)N2C)C");
  const [testScreenRes, setTestScreenRes] = useState<AlertScreenResponse | null>(null);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertErr, setAlertErr] = useState<string | null>(null);

  const loadCustomAlerts = useCallback(async () => {
    try {
      const list = await mollabApi.listCustomAlerts();
      setCustomAlerts(list);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    if (subView === "alerts") {
      void loadCustomAlerts();
    }
  }, [subView, loadCustomAlerts]);

  const handleTestSmarts = async () => {
    if (!testSmiles.trim()) return;
    setAlertBusy(true);
    setAlertErr(null);
    try {
      const res = await mollabApi.screenAlerts({
        smiles: testSmiles.trim(),
        domain_profile: alertDomain === "pharma" ? "pharma" : "agro_herbicide",
        test_smarts: alertSmarts.trim() || undefined,
      });
      setTestScreenRes(res);
    } catch (e) {
      setAlertErr(e instanceof Error ? e.message : "SMARTS test failed");
    } finally {
      setAlertBusy(false);
    }
  };

  const handleCreateCustomAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlertBusy(true);
    setAlertErr(null);
    try {
      await mollabApi.createCustomAlert({
        name: alertName.trim(),
        smarts: alertSmarts.trim(),
        severity: alertSeverity,
        domain: alertDomain,
        remediation: alertRemediation.trim(),
      });
      setAlertName("");
      setAlertSmarts("");
      setAlertRemediation("");
      await loadCustomAlerts();
    } catch (e2) {
      setAlertErr(e2 instanceof Error ? e2.message : "Could not save custom SMARTS alert");
    } finally {
      setAlertBusy(false);
    }
  };

  const listSeqRef = useRef(0);
  const targetSeqRef = useRef(0);

  const loadCompounds = useCallback(
    async (searchText = query) => {
      const seq = ++listSeqRef.current;
      setLoading(true);
      setErr(null);
      try {
        const list = await mollabApi.listCompounds(
          selectedProjectId === "all" ? null : Number(selectedProjectId),
          searchText
        );
        if (seq === listSeqRef.current) {
          setCompounds(list);
        }
      } catch (e) {
        if (seq === listSeqRef.current) {
          setErr(e instanceof Error ? e.message : "Failed to load compound library");
        }
      } finally {
        if (seq === listSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [selectedProjectId, query]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCompounds(query);
    }, query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [selectedProjectId, query, loadCompounds]);

  useEffect(() => {
    mollabApi.getMemoryStatus().then(setMemStatus).catch(() => {});
  }, [compounds.length]);

  const handleSyncMemory = async () => {
    setMemSyncLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.reindexMemory(false);
      setMemStatus(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Semantic Lab Memory indexing failed");
    } finally {
      setMemSyncLoading(false);
    }
  };

  const handleSearchMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = memQuery.trim();
    if (!q) return;
    setMemLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.searchMemory({ query: q, limit: 9, auto_index: true });
      setMemRes(res);
      mollabApi.getMemoryStatus().then(setMemStatus).catch(() => {});
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Semantic search failed");
    } finally {
      setMemLoading(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const created = await mollabApi.createProject({
        name: newProjName,
        target_name: newProjTarget,
      });
      setNewProjName("");
      setNewProjTarget("");
      setShowNewProj(false);
      onProjectsChanged();
      setSelectedProjectId(created.id);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not create project");
    }
  };

  const handleDeleteProject = async (pid: number) => {
    setErr(null);
    try {
      await mollabApi.deleteProject(pid);
      onProjectsChanged();
      setSelectedProjectId("all");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not delete project");
    }
  };

  const handleDeleteCompound = async (id: number) => {
    setErr(null);
    try {
      await mollabApi.deleteCompound(id);
      onProjectsChanged();
      await loadCompounds();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to delete compound");
    }
  };

  const handleSaveNotes = async (id: number) => {
    setErr(null);
    try {
      await mollabApi.updateCompound(id, { notes: notesDraft });
      setEditingNotesId(null);
      await loadCompounds();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update notes");
    }
  };

  const handleSaveMeta = async (id: number) => {
    setErr(null);
    const cleanTags = tagsDraft
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
    const experimental: Record<string, any> = {};
    if (expIc50Draft.trim()) experimental.ic50_nm = expIc50Draft.trim();
    if (expSolDraft.trim()) experimental.sol_um = expSolDraft.trim();
    if (expClDraft.trim()) experimental.clint = expClDraft.trim();
    try {
      await mollabApi.updateCompound(id, { tags: cleanTags, experimental });
      setEditingMetaId(null);
      await loadCompounds();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save compound tags/assays");
    }
  };

  const handleInspectTargets = async (c: CompoundRecord) => {
    const seq = ++targetSeqRef.current;
    setTargetInspectName(c.name);
    setTargetLoading(true);
    setTargetErr(null);
    setTargetRa(null);
    try {
      const res = await mollabApi.readAcross({
        smiles: c.canonical_smiles,
        min_similarity: 0.45,
        limit: 6,
        include_chembl: true,
      });
      if (seq === targetSeqRef.current) {
        setTargetRa(res);
      }
    } catch (e) {
      if (seq === targetSeqRef.current) {
        setTargetRa(null);
        setTargetErr(e instanceof Error ? e.message : "ChEMBL target lookup failed");
      }
    } finally {
      if (seq === targetSeqRef.current) {
        setTargetLoading(false);
      }
    }
  };

  const handleDownloadCsv = () => {
    const csvEscape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "Name",
      "Project",
      "Canonical_SMILES",
      "InChIKey",
      "Formula",
      "MW",
      "cLogP",
      "TPSA",
      "QED",
      "SA_Score",
      "PAINS_Count",
      "Tags",
      "Notes",
    ];
    const lines = [
      headers.join(","),
      ...compounds.map((c) =>
        [
          csvEscape(c.name),
          csvEscape(c.project_name),
          csvEscape(c.canonical_smiles),
          csvEscape(c.inchikey),
          csvEscape(c.formula),
          c.mw ?? "",
          c.clogp ?? "",
          c.tpsa ?? "",
          c.qed ?? "",
          c.sa_score ?? "",
          c.pains_count ?? 0,
          csvEscape((c.tags || []).join("; ")),
          csvEscape(c.notes || ""),
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mollab_library.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const csvUrl =
    selectedProjectId === "all"
      ? "/api/mollab/compounds/export.csv"
      : `/api/mollab/compounds/export.csv?project_id=${selectedProjectId}`;

  return (
    <div className="space-y-5">
      {/* Sub-view Switcher: Saved Compounds vs Custom SMARTS Alerts */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5 text-xs">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setSubView("library")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition ${
              subView === "library"
                ? "bg-emerald-500/20 text-emerald-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Compound Library &amp; Semantic Memory
          </button>
          <button
            type="button"
            onClick={() => setSubView("alerts")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition ${
              subView === "alerts"
                ? "bg-rose-500/20 text-rose-200"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Custom Structural Alerts (SMARTS)
          </button>
        </div>
        <span className="text-[11px] text-slate-400">
          Custom SMARTS rules run automatically in Profiler, Hit Discovery &amp; MedChem Agent
        </span>
      </div>

      {subView === "alerts" ? (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleCreateCustomAlert}
              className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3"
            >
              <div className="font-semibold text-rose-300 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                Create Custom SMARTS Rule
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  value={alertName}
                  onChange={(e) => setAlertName(e.target.value)}
                  placeholder="Rule Name (e.g. Polyfluoroalkyl PFAS >= C2)"
                  className="sm:col-span-6 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
                <select
                  value={alertSeverity}
                  onChange={(e) => setAlertSeverity(e.target.value as any)}
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-200"
                >
                  <option value="high">High (Blocker)</option>
                  <option value="medium">Medium (Caution)</option>
                  <option value="info">Info (Monitor)</option>
                </select>
                <select
                  value={alertDomain}
                  onChange={(e) => setAlertDomain(e.target.value as any)}
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-200"
                >
                  <option value="all">Domain: All</option>
                  <option value="pharma">Pharma Only</option>
                  <option value="agro">Agro Only</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={alertSmarts}
                onChange={(e) => setAlertSmarts(e.target.value)}
                placeholder="RDKit SMARTS pattern (e.g. [CX4](F)(F)[CX4](F)(F) or [c][N+](=O)[O-])"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200"
              />
              <input
                type="text"
                value={alertRemediation}
                onChange={(e) => setAlertRemediation(e.target.value)}
                placeholder="Optional remediation / bioisostere note..."
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={testSmiles}
                  onChange={(e) => setTestSmiles(e.target.value)}
                  placeholder="Test SMILES for live substructure preview..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-cyan-200"
                />
                <button
                  type="button"
                  disabled={alertBusy}
                  onClick={() => void handleTestSmarts()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 font-semibold"
                >
                  Test SMARTS Live
                </button>
                <button
                  type="submit"
                  disabled={alertBusy}
                  className="px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold"
                >
                  Save Rule
                </button>
              </div>
              {alertErr && (
                <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                  {alertErr}
                </div>
              )}
            </form>

            {/* Live SMARTS Test Preview */}
            <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-cyan-300 uppercase text-[11px] tracking-wider">
                  Live SMARTS Substructure Preview
                </span>
                {testScreenRes && (
                  <span className="text-[11px] text-slate-300">
                    Draft matches:{" "}
                    <strong className={testScreenRes.test_smarts_match_count > 0 ? "text-rose-300" : "text-emerald-300"}>
                      {testScreenRes.test_smarts_match_count}
                    </strong>{" "}
                    · Total alerts: <strong>{testScreenRes.alerts.length}</strong>
                  </span>
                )}
              </div>
              {testScreenRes ? (
                <div
                  className="rounded-lg bg-white p-2 border border-slate-700 flex items-center justify-center [&>svg]:max-h-44"
                  dangerouslySetInnerHTML={{
                    __html: testScreenRes.test_smarts_svg || testScreenRes.svg_alerts,
                  }}
                />
              ) : (
                <div className="h-44 rounded-lg bg-slate-900/50 border border-slate-800 flex items-center justify-center text-slate-500 text-center p-4">
                  Enter a SMARTS pattern + Test SMILES and click <strong>Test SMARTS Live</strong> to verify atom matching.
                </div>
              )}
            </div>
          </div>

          {/* Saved Custom Alerts Table */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="font-semibold text-slate-200 uppercase text-[11px] tracking-wider">
              Saved Custom SMARTS Rules ({customAlerts.length})
            </div>
            {customAlerts.length === 0 ? (
              <div className="text-slate-500 py-6 text-center">
                No custom SMARTS alerts yet. Built-in PAINS, Brenk, ICH M7, Reactive/DILI, and Agro/PFAS suites are already active.
              </div>
            ) : (
              <div className="space-y-1.5">
                {customAlerts.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2"
                  >
                    <div className="space-y-0.5 min-w-[240px]">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-100">{rule.name}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] uppercase text-amber-200">
                          {rule.severity}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-cyan-200">
                          {rule.domain}
                        </span>
                      </div>
                      <div className="font-mono text-[10.5px] text-emerald-300">{rule.smarts}</div>
                      {rule.remediation && (
                        <div className="text-[10.5px] text-slate-400">Fix: {rule.remediation}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void mollabApi
                            .updateCustomAlert(rule.id, { enabled: !rule.enabled })
                            .then(loadCustomAlerts)
                        }
                        className={`px-2.5 py-1 rounded text-[10.5px] font-semibold border ${
                          rule.enabled
                            ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                            : "bg-slate-800 border-slate-700 text-slate-400"
                        }`}
                      >
                        {rule.enabled ? "Enabled" : "Disabled"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void mollabApi.deleteCustomAlert(rule.id).then(loadCustomAlerts)}
                        className="p-1.5 rounded bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
      {/* Project Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300 mr-1">
              <Database className="w-4 h-4 text-emerald-400" />
              Projects:
            </span>
            <button
              type="button"
              onClick={() => setSelectedProjectId("all")}
              className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                selectedProjectId === "all"
                  ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                  : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
              }`}
            >
              All ({projects.reduce((acc, p) => acc + p.compound_count, 0)})
            </button>
            {projects.map((p) => (
              <div key={p.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedProjectId(p.id)}
                  className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                    selectedProjectId === p.id
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {p.name} ({p.compound_count})
                </button>
                {projects.length > 1 && selectedProjectId === p.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteProject(p.id)}
                    title={`Delete ${p.name}`}
                    className="p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewProj((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
            >
              <FolderPlus className="w-3.5 h-3.5 text-emerald-400" />
              New Project
            </button>
            {compounds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSendProjectToCompare(
                      compounds.slice(0, 50).map((c) => ({
                        name: c.name,
                        smiles: c.canonical_smiles,
                      }))
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  Compare All
                </button>
                {IS_STANDALONE ? (
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                ) : (
                  <a
                    href={csvUrl}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </a>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setErr(null);
                    try {
                      await mollabApi.downloadSdf(
                        compounds.slice(0, 50).map((c) => ({
                          name: c.name,
                          smiles: c.canonical_smiles,
                        }))
                      );
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : "3D SDF export failed");
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  3D SDF
                </button>
              </>
            )}
          </div>
        </div>

        {showNewProj && (
          <form onSubmit={handleCreateProject} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
            <input
              type="text"
              required
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Project / Series name"
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <input
              type="text"
              value={newProjTarget}
              onChange={(e) => setNewProjTarget(e.target.value)}
              placeholder="Target (e.g. KRAS G12D, EGFR)"
              className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
            >
              Create Project
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter saved compounds by name, SMILES, or notes..."
              className="w-full sm:w-96 pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {memStatus && (
              <span className="text-[11px] text-slate-400">
                Memory Index: <strong className="text-violet-300">{memStatus.indexed_compounds}/{memStatus.total_compounds}</strong> cmpds · {memStatus.indexed_reports}/{memStatus.total_reports} dossiers
              </span>
            )}
            <button
              type="button"
              disabled={memSyncLoading}
              onClick={() => void handleSyncMemory()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${memSyncLoading ? "animate-spin" : ""}`} />
              {memSyncLoading ? `Indexing... (${formatElapsed(memSyncElapsed)})` : "Sync Memory"}
            </button>
            <button
              type="button"
              onClick={() => setMemMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold ${
                memMode
                  ? "bg-violet-500/20 border-violet-500/45 text-violet-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-violet-300"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Semantic Search (embedding-2)
            </button>
          </div>
        </div>

        {memMode && (
          <form onSubmit={handleSearchMemory} className="pt-2 border-t border-slate-800 flex flex-wrap gap-2">
            <input
              type="text"
              value={memQuery}
              onChange={(e) => setMemQuery(e.target.value)}
              placeholder="Ask semantic memory (e.g. 'high BBB penetration low hERG oral NSAID' or paste SMILES)..."
              className="flex-1 min-w-[260px] px-3 py-1.5 rounded-lg bg-slate-900 border border-violet-500/40 text-slate-100"
            />
            <button
              type="submit"
              disabled={memLoading}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {memLoading ? `Searching Vectors... (${formatElapsed(memElapsed)})` : "Semantic Recall"}
            </button>
          </form>
        )}

        {memMode && memRes && (
          <div className="bg-slate-900/60 border border-violet-500/35 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-violet-200">
                Top Semantic Recall Hits ({memRes.hits.length} / {memRes.total_indexed} indexed · {memRes.model} {memRes.dimensions}d)
              </span>
              <button
                type="button"
                onClick={() => setMemRes(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                Clear
              </button>
            </div>
            {memRes.hits.length === 0 ? (
              <div className="text-slate-400 text-xs">No indexed items yet — save compounds or click Sync Memory first.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {memRes.hits.map((h) => (
                  <div
                    key={`${h.entity_type}-${h.entity_id}`}
                    className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100 truncate">{h.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 font-mono text-[10px] shrink-0">
                        {(h.similarity * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 line-clamp-2">{h.snippet}</div>
                    {h.canonical_smiles && (
                      <div className="flex gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => onOpenProfiler(h.canonical_smiles, h.title)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                        >
                          Open Profiler
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {err}
          </div>
        )}
      </div>

      {/* ChEMBL Target & Nearest Analog Inspector Drawer */}
      {targetInspectName && (
        <div className="bg-[#0d1424] border border-cyan-500/40 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-cyan-200">
              <Network className="w-4 h-4" />
              <span>ChEMBL Targets &amp; Closest Known Bioactives for {targetInspectName}</span>
            </div>
            <button
              type="button"
              onClick={() => setTargetInspectName(null)}
              className="px-2 py-1 rounded bg-slate-800 text-slate-300"
            >
              Close
            </button>
          </div>
          {targetLoading ? (
            <div className="text-slate-400 py-4">
              Querying ChEMBL structural neighbors &amp; experimental assays... ({formatElapsed(targetElapsed)})
            </div>
          ) : targetErr ? (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
              {targetErr}
            </div>
          ) : targetRa && targetRa.analogs.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {targetRa.analogs.map((a, idx) => (
                <div key={`${a.source}-${a.external_id}-${idx}`} className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-100 truncate">{a.name}</span>
                    <InfoTooltip term="tanimoto">
                      <span className="font-mono text-[10px] text-emerald-300">
                        {(a.morgan_tanimoto * 100).toFixed(0)}% sim
                      </span>
                    </InfoTooltip>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {a.external_id} {a.max_phase != null ? `· Phase ${a.max_phase}` : ""}
                  </div>
                  {a.activities.slice(0, 3).map((act, idx) => (
                    <div key={idx} className="text-[10px] text-slate-300 truncate">
                      {act.pchembl_value != null ? (
                        <InfoTooltip term="pchembl">
                          <span className="text-cyan-300 font-semibold">
                            pChEMBL {act.pchembl_value.toFixed(1)}
                          </span>
                        </InfoTooltip>
                      ) : (
                        <span className="text-cyan-300 font-semibold">
                          {act.standard_type} {act.standard_value ?? ""}
                          {act.standard_units ?? ""}
                        </span>
                      )}{" "}
                      — {act.target_name}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-slate-400">No close ChEMBL experimental bioactives found above threshold.</div>
          )}
        </div>
      )}

      {/* Compound Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {compounds.map((c) => {
          const pbpk = c.pbpk_summary || {};
          return (
            <div
              key={c.id}
              className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between gap-3 text-xs"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100 truncate">{c.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {c.project_name} · {c.formula}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCompound(c.id)}
                    title="Delete compound"
                    className="p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {c.svg && (
                  <div
                    className="rounded-lg bg-white p-1.5 border border-slate-700 flex items-center justify-center overflow-hidden [&>svg]:max-h-36"
                    dangerouslySetInnerHTML={{ __html: c.svg }}
                  />
                )}

                <div className="flex flex-wrap gap-1.5 text-[10px] tabular-nums">
                  <InfoTooltip term="mw">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      MW {c.mw}
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="clogp">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      cLogP {c.clogp}
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="tpsa">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      TPSA {c.tpsa}
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="qed">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300">
                      QED {c.qed}
                    </span>
                  </InfoTooltip>
                  {pbpk.bioavailability_pct != null && (
                    <InfoTooltip term="bioavailability">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300">
                        F {pbpk.bioavailability_pct}%
                      </span>
                    </InfoTooltip>
                  )}
                </div>

                {(c.tags.length > 0 ||
                  c.experimental?.ic50_nm ||
                  c.experimental?.sol_um ||
                  c.experimental?.clint) && (
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {c.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200"
                      >
                        #{tag}
                      </span>
                    ))}
                    {c.experimental?.ic50_nm && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200">
                        IC50{" "}
                        {/[a-zA-Z]/.test(String(c.experimental.ic50_nm))
                          ? c.experimental.ic50_nm
                          : `${c.experimental.ic50_nm} nM`}
                      </span>
                    )}
                    {c.experimental?.sol_um && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200">
                        Sol{" "}
                        {/[a-zA-Z]/.test(String(c.experimental.sol_um))
                          ? c.experimental.sol_um
                          : `${c.experimental.sol_um} uM`}
                      </span>
                    )}
                    {c.experimental?.clint && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                        CLint {c.experimental.clint}
                      </span>
                    )}
                  </div>
                )}

                {editingMetaId === c.id ? (
                  <div className="bg-slate-900/90 border border-slate-700 rounded-lg p-2 space-y-1.5 text-[11px]">
                    <input
                      type="text"
                      value={tagsDraft}
                      onChange={(e) => setTagsDraft(e.target.value)}
                      placeholder="Tags (comma-separated, e.g. lead, oral)"
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      <input
                        type="text"
                        value={expIc50Draft}
                        onChange={(e) => setExpIc50Draft(e.target.value)}
                        placeholder="IC50 nM"
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                      <input
                        type="text"
                        value={expSolDraft}
                        onChange={(e) => setExpSolDraft(e.target.value)}
                        placeholder="Sol uM"
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                      <input
                        type="text"
                        value={expClDraft}
                        onChange={(e) => setExpClDraft(e.target.value)}
                        placeholder="CLint"
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingMetaId(null)}
                        className="px-2 py-0.5 rounded bg-slate-800 text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveMeta(c.id)}
                        className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMetaId(c.id);
                      setTagsDraft(c.tags.join(", "));
                      setExpIc50Draft(String(c.experimental?.ic50_nm ?? ""));
                      setExpSolDraft(String(c.experimental?.sol_um ?? ""));
                      setExpClDraft(String(c.experimental?.clint ?? ""));
                    }}
                    className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 hover:text-cyan-300"
                  >
                    <Tag className="w-3 h-3" />
                    {c.tags.length > 0 ||
                    c.experimental?.ic50_nm ||
                    c.experimental?.sol_um ||
                    c.experimental?.clint
                      ? "Edit tags & lab assays"
                      : "+ Add tags / lab assay values"}
                  </button>
                )}

                {editingNotesId === c.id ? (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 text-[11px]"
                      placeholder="SAR notes..."
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveNotes(c.id)}
                      className="px-2 py-1 rounded bg-emerald-500 text-slate-950 font-semibold text-[11px]"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNotesId(c.id);
                      setNotesDraft(c.notes || "");
                    }}
                    className="w-full text-left text-[11px] text-slate-400 hover:text-slate-200 truncate"
                  >
                    {c.notes ? c.notes : "+ Add lab / SAR notes..."}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenProfiler(c.canonical_smiles, c.name)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold"
                >
                  <FlaskConical className="w-3 h-3" />
                  Profile
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPbpk(c.canonical_smiles, c.name)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                >
                  <Activity className="w-3 h-3" />
                  PBPK
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDocking(c.canonical_smiles, c.name)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[11px] font-semibold"
                >
                  <Box className="w-3 h-3" />
                  3D
                </button>
                <button
                  type="button"
                  onClick={() => void handleInspectTargets(c)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px]"
                >
                  <Network className="w-3 h-3" />
                  ChEMBL
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {!loading && compounds.length === 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
          No compounds saved in this project yet. Profile any SMILES and click Save to store it in <code className="text-slate-300">mollab.db</code>.
        </div>
      )}
        </>
      )}
    </div>
  );
};
