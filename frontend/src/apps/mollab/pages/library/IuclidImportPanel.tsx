import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  FileArchive,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import type { IuclidDossierSummary, IuclidStudyRecord } from "../../types";

interface Props {
  onOpenProfiler: (smiles: string, name: string) => void;
}

const KLIMISCH_COLORS: Record<number, string> = {
  1: "bg-emerald-500/20 border-emerald-500/45 text-emerald-200",
  2: "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  3: "bg-amber-500/20 border-amber-500/45 text-amber-200",
  4: "bg-slate-800 border-slate-700 text-slate-300",
};

export const IuclidImportPanel: React.FC<Props> = ({ onOpenProfiler }) => {
  const [dossiers, setDossiers] = useState<IuclidDossierSummary[]>([]);
  const [selectedDossierId, setSelectedDossierId] = useState<number | null>(null);
  const [studies, setStudies] = useState<IuclidStudyRecord[]>([]);
  const [expOnly, setExpOnly] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [smilesOverride, setSmilesOverride] = useState("");
  const [busy, setBusy] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const loadDossiers = useCallback(async () => {
    if (IS_STANDALONE) return;
    try {
      const list = await mollabApi.listIuclidDossiers();
      setDossiers(list);
      if (list.length > 0 && selectedDossierId == null) {
        setSelectedDossierId(list[0].id);
      }
    } catch {
      // non-fatal
    }
  }, [selectedDossierId]);

  const loadStudies = useCallback(async (dossierId: number | null, experimentalOnly: boolean) => {
    if (IS_STANDALONE || dossierId == null) {
      setStudies([]);
      return;
    }
    try {
      const rows = await mollabApi.listIuclidStudies({
        dossier_id: dossierId,
        experimental_only: experimentalOnly,
        limit: 300,
      });
      setStudies(rows);
    } catch {
      setStudies([]);
    }
  }, []);

  useEffect(() => {
    void loadDossiers();
  }, []);

  useEffect(() => {
    void loadStudies(selectedDossierId, expOnly);
  }, [selectedDossierId, expOnly, loadStudies]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setErr("Choose a IUCLID 6 (.i6z) dossier archive to import.");
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await mollabApi.importIuclidDossier(file, smilesOverride);
      setMsg(res.notes.join(" "));
      setFile(null);
      setSmilesOverride("");
      await loadDossiers();
      setSelectedDossierId(res.dossier.id);
      setStudies(res.studies);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "IUCLID .i6z import failed");
    } finally {
      setBusy(false);
    }
  };

  const handleImportSample = async () => {
    setSampleBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await mollabApi.importSampleIuclidDossier();
      setMsg(res.notes.join(" "));
      await loadDossiers();
      setSelectedDossierId(res.dossier.id);
      setStudies(res.studies);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Sample IUCLID import failed");
    } finally {
      setSampleBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    setErr(null);
    try {
      await mollabApi.deleteIuclidDossier(id);
      if (selectedDossierId === id) {
        setSelectedDossierId(null);
        setStudies([]);
      }
      await loadDossiers();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Failed to delete IUCLID dossier");
    }
  };

  const sampleDossier = dossiers.find((d) => d.is_sample) ?? null;

  return (
    <div className="space-y-4 text-xs">
      {IS_STANDALONE && (
        <div className="bg-amber-950/30 border border-amber-500/35 text-amber-200 rounded-xl px-4 py-3">
          IUCLID 6 (.i6z) archive parsing and local database storage require a live MolLab server.
        </div>
      )}

      {err && (
        <div className="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-2.5">
          {err}
        </div>
      )}

      {msg && (
        <div className="bg-emerald-950/30 border border-emerald-500/40 text-emerald-200 rounded-xl px-4 py-2.5 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Upload & Sample Import Card */}
      <form
        onSubmit={(e) => void handleUpload(e)}
        className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileArchive className="w-4 h-4 text-emerald-400" />
            <div>
              <div className="text-sm font-semibold text-slate-100">
                Ingest IUCLID 6 Dossier (.i6z)
              </div>
              <p className="text-[11px] text-slate-400">
                Pure-Python OECD Harmonised Template (OHT) XML parser — extracts Phys-Chem, Soil DT50/Koc, Ecotox, and Mammalian Tox studies with Klimisch 1–4 &amp; GLP provenance while skipping binary PDFs.
              </p>
            </div>
          </div>

          {sampleDossier ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/45 text-emerald-200 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                Sample 2,4-D Loaded ({sampleDossier.study_count} studies)
              </span>
              <button
                type="button"
                disabled={IS_STANDALONE || sampleBusy || busy}
                onClick={() => void handleImportSample()}
                title="Re-import built-in 2,4-D training dossier"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-semibold disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {sampleBusy ? "Reloading..." : "Reload Sample"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={IS_STANDALONE || sampleBusy || busy}
              onClick={() => void handleImportSample()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {sampleBusy ? "Loading Sample..." : "Load Sample 2,4-D .i6z Dossier"}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">
              IUCLID Archive (.i6z, max 50 MB)
            </label>
            <input
              type="file"
              accept=".i6z,.zip"
              disabled={IS_STANDALONE}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="w-full text-[11px] text-slate-300 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-700 file:bg-slate-900 file:text-slate-200 hover:file:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-[10.5px] text-slate-400 mb-1">
              Optional SMILES Override (if dossier omits SMILES)
            </label>
            <input
              type="text"
              value={smilesOverride}
              onChange={(e) => setSmilesOverride(e.target.value)}
              placeholder="Auto-detected from ReferenceSubstance or CAS"
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[11px]"
            />
          </div>

          <div>
              <button
                type="submit"
                disabled={IS_STANDALONE || busy || !file}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-45"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {busy
                    ? "Parsing OHT XML..."
                    : file
                    ? `Import ${file.name}`
                    : "Choose a .i6z File to Import"}
                </span>
              </button>
          </div>
        </div>
      </form>

      {/* Imported Dossiers List + Study Records */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="font-semibold text-slate-100 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-cyan-400" />
              Imported Dossiers ({dossiers.length})
            </div>
            <button
              type="button"
              onClick={() => void loadDossiers()}
              className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
              title="Refresh IUCLID dossiers"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>

          {dossiers.length === 0 ? (
            <div className="text-[11px] text-slate-400 py-4 text-center">
              No IUCLID dossiers imported yet. Upload a <code className="text-slate-300">.i6z</code> file or click{" "}
              <strong className="text-emerald-300">Load Sample 2,4-D .i6z Dossier</strong>.
            </div>
          ) : (
            <div className="space-y-2 max-h-[28rem] overflow-y-auto pr-1">
              {dossiers.map((d) => {
                const selected = selectedDossierId === d.id;
                return (
                  <div
                    key={d.id}
                    onClick={() => setSelectedDossierId(d.id)}
                    className={`cursor-pointer rounded-lg p-3 border transition space-y-1.5 ${
                      selected
                        ? "bg-emerald-500/10 border-emerald-500/45"
                        : "bg-slate-900/70 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 truncate">
                          {d.substance_name || d.filename}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {d.cas ? `CAS ${d.cas} · ` : ""}
                          {d.filename}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleDelete(d.id);
                        }}
                        className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                        title="Delete dossier"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-semibold">
                        {d.experimental_count} Experimental
                      </span>
                      {d.in_silico_count > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 font-semibold">
                          {d.in_silico_count} QSAR/Calc
                        </span>
                      )}
                      {d.is_sample && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
                          Sample
                        </span>
                      )}
                    </div>

                    {d.canonical_smiles && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-[10px] text-slate-400 truncate">
                          {d.inchikey || d.canonical_smiles}
                        </span>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onOpenProfiler(d.canonical_smiles, d.substance_name || d.filename);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold shrink-0"
                        >
                          <FlaskConical className="w-3 h-3" />
                          Open in Profiler
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Parsed OHT Study Records */}
        <div className="lg:col-span-2 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Parsed OHT Study Records ({studies.length})
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={expOnly}
                onChange={(e) => setExpOnly(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900"
              />
              Experimental Studies Only
            </label>
          </div>

          {studies.length === 0 ? (
            <div className="text-[11px] text-slate-400 py-8 text-center">
              Select an imported dossier on the left to inspect its OHT endpoint study records.
            </div>
          ) : (
            <div className="max-h-[28rem] overflow-y-auto border border-slate-800 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-900/90 text-[10px] text-slate-400 uppercase sticky top-0">
                  <tr>
                    <th className="px-2.5 py-2">Origin</th>
                    <th className="px-2.5 py-2">Section &amp; Endpoint</th>
                    <th className="px-2.5 py-2">Result</th>
                    <th className="px-2.5 py-2">Species / Duration</th>
                    <th className="px-2.5 py-2">Guideline &amp; Klimisch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-[11px]">
                  {studies.map((st) => {
                    const isExp = st.data_origin === "experimental_iuclid";
                    const kCls =
                      st.klimisch_score != null
                        ? KLIMISCH_COLORS[st.klimisch_score] || KLIMISCH_COLORS[4]
                        : KLIMISCH_COLORS[4];
                    return (
                      <tr key={st.id} className="hover:bg-slate-900/40">
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          {isExp ? (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 text-[9.5px] font-bold uppercase">
                              EXPERIMENTAL · IUCLID
                            </span>
                          ) : (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-200 text-[9.5px] font-bold uppercase">
                              CALC / QSAR · IUCLID
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold text-slate-100">{st.endpoint}</div>
                          <div className="text-[10px] text-slate-400">
                            {st.section} · <code className="text-slate-300">{st.oht_template}</code>
                          </div>
                        </td>
                        <td className="px-2.5 py-2 font-mono text-cyan-200 whitespace-nowrap">
                          {st.value_text} {st.unit}
                        </td>
                        <td className="px-2.5 py-2 text-slate-300">
                          {st.species || "—"}
                          {st.duration ? ` · ${st.duration}` : ""}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="text-slate-200">{st.guideline || "—"}</div>
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {st.klimisch_score != null && (
                              <span className={`px-1.5 py-0.2 rounded border text-[9.5px] font-semibold ${kCls}`}>
                                K{st.klimisch_score}
                              </span>
                            )}
                            {st.glp_compliant && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-[9.5px] text-slate-300">
                                GLP: {st.glp_compliant}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
