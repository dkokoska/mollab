import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FlaskConical,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { DOMAIN_PROFILES, IS_STANDALONE, mollabApi } from "../../api";
import type {
  AssayFeedbackImportResponse,
  DomainProfileId,
  ProjectRecord,
  QsarModelSummary,
} from "../../types";

interface Props {
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  onProjectsChanged: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
}

const SAMPLE_WETLAB_CSV = `name,smiles,ic50_nm,measured_logs,soil_dt50
HPPD-Lead-1,O=C1CCCC(=O)C1C(=O)c1ccc(Cl)cc1S(=O)(=O)C,18,-2.85,16.4
HPPD-Analog-2,O=C1CCCC(=O)C1C(=O)c1ccc(F)cc1S(=O)(=O)C,34,-2.40,21.0
HPPD-Analog-3,O=C1CCCC(=O)C1C(=O)c1ccc(OC)cc1S(=O)(=O)C,145,-2.65,12.8
HPPD-Analog-4,O=C1CCCC(=O)C1C(=O)c1ccc(C(F)(F)F)cc1S(=O)(=O)C,11,-3.95,48.5
HPPD-Analog-5,O=C1CCCC(=O)C1C(=O)c1cc(Cl)ccc1C(=O)O,820,-1.85,11.2
HPPD-Analog-6,COc1cc(C(=O)C2C(=O)CCCC2=O)ccc1S(=O)(=O)C,52,-2.52,18.0
HPPD-Analog-7,Cc1ccc(C(=O)C2C(=O)CCCC2=O)c(S(=O)(=O)C)c1,29,-2.78,24.5`;

export const WetLabAssayLoopPanel: React.FC<Props> = ({
  projects,
  activeProjectId,
  onProjectsChanged,
  onOpenProfiler,
}) => {
  const [projectId, setProjectId] = useState<number | "">(
    activeProjectId || projects[0]?.id || ""
  );
  const [qsarModels, setQsarModels] = useState<QsarModelSummary[]>([]);
  const [qsarModelId, setQsarModelId] = useState<number | "">("");
  const [rawCsv, setRawCsv] = useState("");
  const [autoRetrain, setAutoRetrain] = useState(true);
  const [retrainName, setRetrainName] = useState("");
  const [targetColOverride, setTargetColOverride] = useState("");
  const [domainProfile, setDomainProfile] = useState<DomainProfileId>("agro_herbicide");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<AssayFeedbackImportResponse | null>(null);

  useEffect(() => {
    if (activeProjectId) setProjectId(activeProjectId);
    else if (!projectId && projects[0]?.id) setProjectId(projects[0].id);
  }, [activeProjectId, projects]);

  const loadQsarModels = () => {
    if (IS_STANDALONE) return;
    mollabApi
      .listQsarModels()
      .then((list) => {
        setQsarModels(list || []);
        if (!qsarModelId && list?.length) {
          setQsarModelId(list[0].id);
        }
      })
      .catch(() => setQsarModels([]));
  };

  useEffect(() => {
    loadQsarModels();
  }, []);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawCsv(text);
    setErr(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawCsv.trim()) {
      setErr("Paste CSV/TSV assay data or load the sample plate first.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await mollabApi.importAssayFeedback({
        raw_csv_text: rawCsv,
        project_id: projectId ? Number(projectId) : null,
        qsar_model_id: qsarModelId ? Number(qsarModelId) : null,
        auto_retrain_qsar: autoRetrain,
        retrain_model_name: retrainName.trim(),
        target_col_override: targetColOverride.trim(),
        domain_profile: domainProfile,
      });
      setResult(res);
      onProjectsChanged();
      if (res.retrained_qsar_model) {
        loadQsarModels();
      }
    } catch (e2: unknown) {
      setErr(e2 instanceof Error ? e2.message : "Assay feedback ingestion failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {IS_STANDALONE && (
        <div className="bg-amber-950/30 border border-amber-500/35 text-amber-200 rounded-xl px-4 py-3">
          Wet-lab assay ingestion, residual audit, and QSAR retraining require a live MolLab server.
        </div>
      )}

      {err && (
        <div className="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-2.5">
          {err}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-amber-300 flex items-center gap-1.5">
              <FlaskConical className="w-4 h-4" />
              Wet-Lab Assay Loop (CSV Ingestion &rarr; Residual Audit &rarr; QSAR Retrain)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Closes the DMTA loop: merges experimental potency (`ic50_nm` / `pchembl`), solubility (`measured_logs`), and `soil_dt50` into the library, flags 90% CI model surprises, and calibrates a fresh project QSAR.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRawCsv(SAMPLE_WETLAB_CSV);
                setErr(null);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 font-semibold"
            >
              Load Sample Wet-Lab Plate
            </button>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-cyan-300" />
              Upload CSV/TSV
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleFilePick}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">Target Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : "")}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.compound_count ?? 0})
                </option>
              ))}
              {projects.length === 0 && <option value="">Default General Discovery</option>}
            </select>
          </div>

          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">
              Baseline QSAR for Residual Audit
            </label>
            <select
              value={qsarModelId}
              onChange={(e) => setQsarModelId(e.target.value ? Number(e.target.value) : "")}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              <option value="">ESOL Solubility Audit Only</option>
              {qsarModels.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.id} · {m.name} (n={m.n_train}
                  {m.r2_cv != null ? `, R²=${m.r2_cv.toFixed(2)}` : ""})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">
              Domain Profile (for Retrain)
            </label>
            <select
              value={domainProfile}
              onChange={(e) => setDomainProfile(e.target.value as DomainProfileId)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              {DOMAIN_PROFILES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">
              Optional Custom Target Column
            </label>
            <input
              type="text"
              value={targetColOverride}
              onChange={(e) => setTargetColOverride(e.target.value)}
              placeholder="Default: pchembl / ic50_nm"
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
        </div>

        <textarea
          value={rawCsv}
          onChange={(e) => setRawCsv(e.target.value)}
          rows={6}
          placeholder="Paste CSV or TSV with header row, e.g.:&#10;name,smiles,ic50_nm,measured_logs,soil_dt50&#10;Cmpd-1,CCO,45,-1.2,14.5"
          className="w-full font-mono text-[11px] bg-slate-950 border border-slate-800 rounded-lg p-3 text-slate-200 focus:outline-none focus:border-amber-500/60"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRetrain}
                onChange={(e) => setAutoRetrain(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900 text-amber-500"
              />
              Auto-Retrain Project QSAR (&ge; 6 labeled potency rows)
            </label>
            {autoRetrain && (
              <input
                type="text"
                value={retrainName}
                onChange={(e) => setRetrainName(e.target.value)}
                placeholder="New QSAR model name (optional)"
                className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 w-60"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={busy || IS_STANDALONE}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-500/45 text-amber-100 font-semibold disabled:opacity-50"
          >
            {busy ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            {busy ? "Ingesting & Auditing..." : "Ingest Assays & Audit Residuals"}
          </button>
        </div>
      </form>

      {result && (
        <div className="space-y-3">
          {result.warnings.length > 0 && (
            <div className="bg-amber-950/30 border border-amber-500/30 rounded-xl px-4 py-2.5 text-amber-200 space-y-0.5">
              {result.warnings.map((w, i) => (
                <div key={i}>&bull; {w}</div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Imported Rows</div>
              <div className="text-lg font-bold text-slate-100 mt-0.5">
                {result.imported_count}
              </div>
              <div className="text-[10px] text-slate-400">
                {result.created_count} new &middot; {result.updated_count} updated
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Potency RMSE</div>
              <div className="text-lg font-bold text-cyan-300 mt-0.5">
                {result.potency_rmse != null ? result.potency_rmse.toFixed(3) : "—"}
              </div>
              <div className="text-[10px] text-slate-400">
                MAE: {result.potency_mae != null ? result.potency_mae.toFixed(3) : "—"}
              </div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">LogS RMSE</div>
              <div className="text-lg font-bold text-emerald-300 mt-0.5">
                {result.logs_rmse != null ? result.logs_rmse.toFixed(3) : "—"}
              </div>
              <div className="text-[10px] text-slate-400">vs. ESOL predicted</div>
            </div>

            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase">Surprise Outliers</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  result.outlier_count > 0 ? "text-rose-300" : "text-emerald-300"
                }`}
              >
                {result.outlier_count}
              </div>
              <div className="text-[10px] text-slate-400">Outside 90% CI or |&Delta;| &ge; 0.75</div>
            </div>

            <div className="col-span-2 bg-[#0d1424] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400 uppercase flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-300" />
                Calibrated QSAR Status
              </div>
              {result.retrained_qsar_model ? (
                <div className="mt-0.5">
                  <div className="text-sm font-semibold text-emerald-300 truncate">
                    #{result.retrained_qsar_model.id} · {result.retrained_qsar_model.name}
                  </div>
                  <div className="text-[10.5px] text-slate-300">
                    n={result.retrained_qsar_model.n_train} &middot; CV R&sup2;={" "}
                    {result.retrained_qsar_model.r2_cv?.toFixed(2) ?? "—"} &middot; RMSE={" "}
                    {result.retrained_qsar_model.rmse_cv?.toFixed(2) ?? "—"}
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-slate-400 mt-1">
                  No new model trained in this batch.
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="font-semibold text-slate-200">
                Measured vs. Predicted Residual Audit ({result.rows.length})
              </span>
              <span className="text-[10.5px] text-slate-400">
                Click any molecule to inspect experimental vs. predicted gaps in Profiler
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-900/70 text-[10.5px] text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2">Compound</th>
                    <th className="px-3 py-2">DB</th>
                    <th className="px-3 py-2">Measured Pot.</th>
                    <th className="px-3 py-2">QSAR Pred (90% CI)</th>
                    <th className="px-3 py-2">Potency &Delta;</th>
                    <th className="px-3 py-2">Meas. LogS</th>
                    <th className="px-3 py-2">ESOL LogS</th>
                    <th className="px-3 py-2">LogS &Delta;</th>
                    <th className="px-3 py-2">Audit Flag</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {result.rows.map((r) => {
                    const bigPot = r.potency_residual != null && Math.abs(r.potency_residual) >= 0.75;
                    const bigLogs = r.logs_residual != null && Math.abs(r.logs_residual) >= 0.75;
                    const flagged = r.outside_ci90 || bigPot || bigLogs;
                    return (
                      <tr key={r.compound_id} className="hover:bg-slate-900/40">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-100">{r.name}</div>
                          <div className="font-mono text-[10px] text-slate-500 truncate max-w-[200px]">
                            {r.canonical_smiles}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              r.status === "created"
                                ? "bg-cyan-500/15 text-cyan-200"
                                : "bg-emerald-500/15 text-emerald-200"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-100">
                          {r.measured_potency != null ? r.measured_potency.toFixed(2) : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-300">
                          {r.predicted_qsar != null ? (
                            <>
                              {r.predicted_qsar.toFixed(2)}{" "}
                              {r.qsar_ci_low != null && r.qsar_ci_high != null && (
                                <span className="text-[10px] text-slate-500">
                                  [{r.qsar_ci_low.toFixed(2)}, {r.qsar_ci_high.toFixed(2)}]
                                </span>
                              )}
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono font-semibold ${
                            bigPot ? "text-rose-300" : "text-slate-200"
                          }`}
                        >
                          {r.potency_residual != null
                            ? `${r.potency_residual >= 0 ? "+" : ""}${r.potency_residual.toFixed(3)}`
                            : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-100">
                          {r.measured_logs != null ? r.measured_logs.toFixed(2) : "—"}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-400">
                          {r.esol_logs != null ? r.esol_logs.toFixed(2) : "—"}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono ${
                            bigLogs ? "text-amber-300 font-semibold" : "text-slate-300"
                          }`}
                        >
                          {r.logs_residual != null
                            ? `${r.logs_residual >= 0 ? "+" : ""}${r.logs_residual.toFixed(3)}`
                            : "—"}
                        </td>
                        <td className="px-3 py-2">
                          {flagged ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/35 text-[10px] font-semibold">
                              <AlertTriangle className="w-3 h-3" />
                              {r.outside_ci90 ? "Outside 90% CI" : "Residual Alert"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-200 text-[10px]">
                              <CheckCircle2 className="w-3 h-3" />
                              Within Envelope
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenProfiler(r.canonical_smiles, r.name)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold"
                          >
                            Open in Profiler
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
