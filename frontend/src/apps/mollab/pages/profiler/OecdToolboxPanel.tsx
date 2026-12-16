import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FlaskConical,
  Play,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import type {
  OecdAssessResponse,
  OecdQsarApplyResponse,
  OecdQsarModelItem,
  OecdToolboxStatusResponse,
  OecdWorkflowRunResponse,
} from "../../types";

interface Props {
  smiles: string;
  name: string;
  onOpenProfiler: (smiles: string, name: string) => void;
}

const DOMAIN_TABS: { id: string; label: string }[] = [
  { id: "all", label: "All" },
  { id: "genotox_carc", label: "Genotox / Carc" },
  { id: "ecotox_aquatic", label: "Ecotox / Aquatic" },
  { id: "cramer_ttc", label: "Cramer / TTC" },
  { id: "reactivity_sens", label: "Reactivity / Sens" },
  { id: "endocrine_dart", label: "Endocrine / DART" },
  { id: "other", label: "Other" },
];

export const OecdToolboxPanel: React.FC<Props> = ({
  smiles,
  name,
  onOpenProfiler,
}) => {
  const [status, setStatus] = useState<OecdToolboxStatusResponse | null>(null);
  const [data, setData] = useState<OecdAssessResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [startingApi, setStartingApi] = useState(false);
  const [includeCalcs, setIncludeCalcs] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [domainFilter, setDomainFilter] = useState("all");
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [expSectionFilter, setExpSectionFilter] = useState("all");

  const [selectedWorkflowGuid, setSelectedWorkflowGuid] = useState("");
  const [wfBusy, setWfBusy] = useState(false);
  const [wfRes, setWfRes] = useState<OecdWorkflowRunResponse | null>(null);

  const [qsarModels, setQsarModels] = useState<OecdQsarModelItem[]>([]);
  const [selectedQsarGuid, setSelectedQsarGuid] = useState("");
  const [qsarBusy, setQsarBusy] = useState(false);
  const [qsarRes, setQsarRes] = useState<OecdQsarApplyResponse | null>(null);

  const fetchAll = useCallback(
    async (forceLive: boolean) => {
      if (IS_STANDALONE || !smiles) return;
      setLoading(true);
      setErr(null);
      try {
        const [st, res] = await Promise.all([
          mollabApi.getOecdStatus(),
          mollabApi.assessOecdToolbox({
            smiles,
            name,
            include_metabolism: true,
            include_experimental_data: true,
            include_calculators: includeCalcs,
            force: forceLive,
          }),
        ]);
        setStatus(st);
        setData(res);
        if (!selectedWorkflowGuid && st.workflows?.length) {
          setSelectedWorkflowGuid(st.workflows[0].guid);
        }
        if (st.reachable && qsarModels.length === 0) {
          mollabApi
            .listOecdQsarModels()
            .then((qr) => {
              const list = qr.models || [];
              setQsarModels(list);
              if (list.length > 0 && !selectedQsarGuid) {
                setSelectedQsarGuid(list[0].guid);
              }
            })
            .catch(() => {
              // non-fatal
            });
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "OECD QSAR Toolbox assessment failed");
      } finally {
        setLoading(false);
      }
    },
    [smiles, name, includeCalcs, selectedWorkflowGuid]
  );

  useEffect(() => {
    setWfRes(null);
    setQsarRes(null);
    void fetchAll(false);
  }, [smiles]);

  const handleApplyQsar = async () => {
    if (!selectedQsarGuid) return;
    setQsarBusy(true);
    setErr(null);
    try {
      const res = await mollabApi.applyOecdQsarModel({
        smiles,
        qsar_guid: selectedQsarGuid,
      });
      setQsarRes(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "OECD QSAR prediction failed");
    } finally {
      setQsarBusy(false);
    }
  };

  const handleStartWebApi = async () => {
    setStartingApi(true);
    setErr(null);
    try {
      const st = await mollabApi.startOecdWebApi(16384);
      setStatus(st);
      await fetchAll(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to start OECD WebAPI");
    } finally {
      setStartingApi(false);
    }
  };

  const handleRunWorkflow = async () => {
    if (!selectedWorkflowGuid) return;
    setWfBusy(true);
    setErr(null);
    try {
      const res = await mollabApi.runOecdWorkflow({
        smiles,
        workflow_guid: selectedWorkflowGuid,
      });
      setWfRes(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "OECD workflow failed");
    } finally {
      setWfBusy(false);
    }
  };

  const filteredProfilers = useMemo(() => {
    const list = data?.profilers ?? [];
    return list.filter((p) => {
      if (alertsOnly && !p.is_alert) return false;
      if (domainFilter !== "all" && p.domain !== domainFilter) return false;
      return true;
    });
  }, [data, domainFilter, alertsOnly]);

  const filteredExpRecords = useMemo(() => {
    const list = data?.experimental_data ?? [];
    if (expSectionFilter === "all") return list;
    return list.filter((r) => (r.section || "").toLowerCase().includes(expSectionFilter.toLowerCase()));
  }, [data, expSectionFilter]);

  if (IS_STANDALONE) {
    return (
      <div className="bg-amber-950/30 border border-amber-500/35 text-amber-200 rounded-xl px-4 py-3 text-xs">
        Live OECD QSAR Toolbox 4.9 WebAPI queries require the local MolLab server. Refer to the{" "}
        <strong>Alerts, Cut-Offs &amp; GHS</strong> tab for built-in offline structural alerts.
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Controls */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <div>
              <div className="text-sm font-semibold text-slate-100 flex flex-wrap items-center gap-2">
                <span>OECD QSAR Toolbox Regulatory Profilers</span>
                {data && (
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                      data.source === "live_webapi"
                        ? data.cached
                          ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                          : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                        : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                    }`}
                  >
                    {data.source === "live_webapi"
                      ? data.cached
                        ? `Cached Live OECD (${data.toolbox_version || "4.9"})`
                        : `Live WebAPI (${data.toolbox_version || "4.9"})`
                      : "Offline Open Cramer/Verhaar Fallback"}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {data?.cas ? `CAS ${data.cas} · ` : ""}
                {data?.registered_names?.[0] ? `${data.registered_names[0]} · ` : ""}
                Optional local WebAPI — results cache in <code className="text-slate-300">mollab.db</code> so Toolbox never needs to stay open.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCalcs}
                onChange={(e) => setIncludeCalcs(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900"
              />
              Include EPI Suite Calculators
            </label>

            {status?.installed && !status.reachable && (
              <button
                type="button"
                disabled={startingApi || loading}
                onClick={() => void handleStartWebApi()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {startingApi ? "Starting WebAPI..." : "Start WebAPI"}
              </button>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchAll(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-100 font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Profiling..." : "Run Live OECD Assessment"}
            </button>
          </div>
        </div>

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200">
            {err}
          </div>
        )}

        {data?.notes && data.notes.length > 0 && (
          <div className="text-[11px] text-slate-400 space-y-0.5">
            {data.notes.map((n, i) => (
              <div key={i}>&bull; {n}</div>
            ))}
          </div>
        )}
      </div>

      {/* Headline OECD Summary KPIs */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Cramer &amp; TTC</div>
            <div className="text-xs font-bold text-amber-200 mt-0.5">
              {data.headline.cramer_class || data.open_fallback.cramer_class}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              TTC {data.open_fallback.ttc_ug_kg_day} &mu;g/kg/d
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Verhaar Aquatic MoA</div>
            <div className="text-xs font-bold text-cyan-200 mt-0.5">
              {data.headline.verhaar_class || data.open_fallback.verhaar_class}
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">DNA Binding (OECD)</div>
            <div className="text-xs font-bold text-slate-100 mt-0.5">
              {data.headline.dna_binding || "—"}
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Protein Binding (OECD)</div>
            <div className="text-xs font-bold text-slate-100 mt-0.5">
              {data.headline.protein_binding || "—"}
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Mutagenicity (ISS Ames)</div>
            <div className="text-xs font-bold text-slate-100 mt-0.5">
              {data.headline.mutagenicity || "—"}
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] text-slate-400 uppercase">Biodegradation (BIOWIN 4)</div>
            <div className="text-xs font-bold text-emerald-200 mt-0.5">
              {data.headline.biodegradation || "—"}
            </div>
          </div>
        </div>
      )}

      {/* Open Fallback Rationale when Toolbox offline */}
      {data && data.source === "offline_fallback" && data.open_fallback.rationale.length > 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="font-semibold text-amber-200">Built-In Open Cramer &amp; Verhaar Rationale</div>
          {data.open_fallback.rationale.map((r, i) => (
            <div key={i} className="text-slate-300 text-[11px]">
              &bull; {r}
            </div>
          ))}
        </div>
      )}

      {/* Live / Cached 70-Profiler Matrix */}
      {data && data.profilers.length > 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {DOMAIN_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDomainFilter(t.id)}
                  className={`px-2 py-1 rounded text-[10.5px] font-semibold transition ${
                    domainFilter === t.id
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                      : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-200 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={alertsOnly}
                onChange={(e) => setAlertsOnly(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900"
              />
              Alerts / Non-Trivial Only ({data.active_alert_count}/{data.total_profilers})
            </label>
          </div>

          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-900/80 text-[10px] text-slate-400 uppercase sticky top-0">
                <tr>
                  <th className="px-3 py-2">OECD Profiler</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Categories / Findings</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredProfilers.map((p) => (
                  <tr key={p.profiler_guid} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2 font-medium text-slate-100">{p.profiler_name}</td>
                    <td className="px-3 py-2 text-[10.5px] text-slate-400">{p.profiler_type}</td>
                    <td className="px-3 py-2 text-slate-200">
                      {p.categories.length > 0 ? p.categories.join("; ") : "No alert found"}
                    </td>
                    <td className="px-3 py-2">
                      {p.is_alert ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/35 text-[10px] font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          Alert
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">
                          <CheckCircle2 className="w-3 h-3" />
                          Clear
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Simulated OECD Metabolites */}
      {data && data.metabolites.length > 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="font-semibold text-slate-200 flex items-center gap-1.5">
            <FlaskConical className="w-4 h-4 text-purple-300" />
            OECD Simulated Metabolites &amp; Degradates ({data.metabolites.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {data.metabolites.map((m) => (
              <div
                key={`${m.simulator}-${m.smiles}`}
                className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[10.5px] text-purple-300 font-semibold">{m.simulator}</div>
                  <div className="font-mono text-[10.5px] text-emerald-200 truncate" title={m.smiles}>
                    {m.smiles}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    MW {m.mw} &middot; cLogP {m.clogp} &middot; Alerts:{" "}
                    <span className={m.alert_count > 0 ? "text-rose-300 font-semibold" : "text-emerald-300"}>
                      {m.alert_count}
                    </span>
                    {m.top_alert ? ` (${m.top_alert})` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProfiler(m.smiles, `OECD Met (${m.simulator.split(" ")[0]})`)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 text-emerald-200 text-[10px] font-semibold shrink-0"
                >
                  Profile
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Experimental DB Data & EPI Suite Calculators */}
      {data && (data.experimental_data.length > 0 || data.calculators.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.experimental_data.length > 0 && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-emerald-300" />
                  <span>
                    OECD Experimental DB Hits ({filteredExpRecords.length} shown
                    {(data.experimental_total_count ?? 0) > data.experimental_data.length
                      ? ` / ${data.experimental_total_count?.toLocaleString()} total`
                      : ""}
                    )
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {[
                    ["all", "All"],
                    ["physical", "Phys-Chem"],
                    ["environmental", "Env Fate"],
                    ["ecotox", "Ecotox"],
                    ["human", "Human Health"],
                  ].map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setExpSectionFilter(id)}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border ${
                        expSectionFilter === id
                          ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-800 text-[11px]">
                {filteredExpRecords.map((r, i) => {
                  const isInSilico = r.data_origin === "in_silico_predicted";
                  return (
                    <div key={i} className="py-1.5 flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.2 rounded border text-[9px] font-bold uppercase ${
                              isInSilico
                                ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                                : "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                            }`}
                          >
                            {isInSilico ? "IN SILICO" : "EXPERIMENTAL"}
                          </span>
                          <span className="text-slate-100 font-medium truncate">{r.endpoint}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {r.database}
                          {r.species ? ` · ${r.species}` : ""}
                          {r.duration ? ` · ${r.duration}` : ""}
                          {r.guideline ? ` · ${r.guideline}` : ""}
                          {r.klimisch ? ` · K:${r.klimisch}` : ""}
                          {r.glp ? ` · GLP:${r.glp}` : ""}
                          {r.iuclid_id ? ` · ${r.iuclid_id.slice(0, 18)}` : ""}
                        </div>
                      </div>
                      <span className="font-mono text-cyan-300 shrink-0">
                        {r.value} {r.unit}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data.calculators.length > 0 && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="font-semibold text-slate-200">
                EPI Suite / OASIS Calculators ({data.calculators.length})
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-800 text-[11px]">
                {data.calculators.map((c, i) => (
                  <div key={i} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-slate-200 truncate">{c.calculator}</span>
                    <span className="font-mono text-amber-200 shrink-0">
                      {c.value} {c.units}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Automated Workflows & QPRF PDF Report */}
      {status?.reachable && status.workflows.length > 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-100">
                OECD Automated Workflows &amp; Official PDF Prediction Report (QPRF)
              </div>
              <div className="text-[10.5px] text-slate-400">
                Execute an OECD Toolbox automated assessment workflow or export its signed PDF report.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedWorkflowGuid}
                onChange={(e) => setSelectedWorkflowGuid(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 max-w-xs"
              >
                {status.workflows.map((w) => (
                  <option key={w.guid} value={w.guid}>
                    {w.caption}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={wfBusy || !selectedWorkflowGuid}
                onClick={() => void handleRunWorkflow()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {wfBusy ? "Running..." : "Run Workflow"}
              </button>
              {data?.chem_id && selectedWorkflowGuid && (
                <button
                  type="button"
                  onClick={() =>
                    void mollabApi.downloadOecdWorkflowReportPdf(
                      data.chem_id!,
                      selectedWorkflowGuid,
                      `MolLab export for ${name || smiles}`
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  QPRF PDF
                </button>
              )}
            </div>
          </div>

          {wfRes && (
            <pre className="bg-slate-950 border border-slate-800 rounded-lg p-3 text-[10.5px] font-mono text-emerald-200 overflow-x-auto max-h-48">
              {JSON.stringify(wfRes.result, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* Official OECD / EPISUITE / ECOSAR QSAR Models & QPRF/QMRF Reports */}
      {status?.reachable && qsarModels.length > 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-100">
                Official OECD / EPISUITE / ECOSAR QSAR Models ({qsarModels.length})
              </div>
              <div className="text-[10.5px] text-slate-400">
                Run regulatory QSARs, check Applicability Domain, and download official QPRF &amp; QMRF PDF reports.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedQsarGuid}
                onChange={(e) => setSelectedQsarGuid(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 max-w-xs"
              >
                {qsarModels.map((m) => (
                  <option key={m.guid} value={m.guid}>
                    {m.caption}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={qsarBusy || !selectedQsarGuid}
                onClick={() => void handleApplyQsar()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/40 text-violet-200 font-semibold disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {qsarBusy ? "Predicting..." : "Apply QSAR + AD"}
              </button>
              {qsarRes && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void mollabApi.downloadOecdQsarReportPdf(
                        qsarRes.chem_id,
                        qsarRes.qsar_guid,
                        `MolLab QPRF export for ${name || smiles}`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    QPRF PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void mollabApi.downloadOecdQmrfPdf(qsarRes.qsar_guid)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    QMRF PDF
                  </button>
                </>
              )}
            </div>
          </div>

          {qsarRes && (
            <div className="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-400">Applicability Domain:</span>
                <span
                  className={`px-2 py-0.5 rounded font-semibold border text-[10px] ${
                    qsarRes.domain_status.toLowerCase().includes("in domain")
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : qsarRes.domain_status.toLowerCase().includes("out")
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                      : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                  }`}
                >
                  {qsarRes.domain_status}
                </span>
              </div>
              <pre className="font-mono text-[10.5px] text-cyan-200 overflow-x-auto max-h-40">
                {JSON.stringify(qsarRes.prediction, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
