import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Database, FlaskConical, RefreshCw, ShieldCheck } from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import type { CompoundExperimentalEvidenceResponse } from "../../types";

interface Props {
  smiles: string;
  name: string;
}

type OriginFilter = "all" | "experimental_only" | "iuclid" | "oecd" | "wetlab";

export const ExperimentalEvidencePanel: React.FC<Props> = ({ smiles }) => {
  const [data, setData] = useState<CompoundExperimentalEvidenceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [pullingOecd, setPullingOecd] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [originFilter, setOriginFilter] = useState<OriginFilter>("all");
  const [sectionFilter, setSectionFilter] = useState<string>("all");

  const loadEvidence = useCallback(
    async (includeLiveOecd: boolean) => {
      if (!smiles) return;
      if (includeLiveOecd) setPullingOecd(true);
      else setLoading(true);
      setErr(null);
      try {
        const res = await mollabApi.getExperimentalEvidence(smiles, undefined, includeLiveOecd);
        setData(res);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Could not load experimental evidence");
      } finally {
        setLoading(false);
        setPullingOecd(false);
      }
    },
    [smiles]
  );

  useEffect(() => {
    void loadEvidence(false);
  }, [loadEvidence]);

  const sections = useMemo(() => {
    const set = new Set<string>();
    for (const r of data?.records ?? []) {
      if (r.section) set.add(r.section);
    }
    return ["all", ...Array.from(set)];
  }, [data]);

  const filteredRecords = useMemo(() => {
    return (data?.records ?? []).filter((r) => {
      if (originFilter === "experimental_only" && !r.is_experimental) return false;
      if (originFilter === "iuclid" && r.source_kind !== "iuclid") return false;
      if (originFilter === "oecd" && r.source_kind !== "oecd") return false;
      if (originFilter === "wetlab" && r.source_kind !== "wetlab") return false;
      if (sectionFilter !== "all" && r.section !== sectionFilter) return false;
      return true;
    });
  }, [data, originFilter, sectionFilter]);

  const badgeStyle = (badge: string, isExp: boolean) => {
    const up = badge.toUpperCase();
    if (!isExp || up.includes("QSAR") || up.includes("CALC") || up.includes("IN SILICO")) {
      return "bg-amber-500/20 border-amber-500/45 text-amber-200";
    }
    if (up.includes("IUCLID")) {
      return "bg-emerald-500/20 border-emerald-500/45 text-emerald-200";
    }
    if (up.includes("WET-LAB")) {
      return "bg-indigo-500/20 border-indigo-500/45 text-indigo-200";
    }
    return "bg-teal-500/20 border-teal-500/45 text-teal-200";
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Summary Strip */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <div>
              <div className="text-sm font-semibold text-slate-100">
                Experimental Studies &amp; IUCLID Evidence Provenance
              </div>
              <p className="text-[11px] text-slate-400">
                Every record below is tagged explicitly as{" "}
                <span className="text-emerald-300 font-semibold">EXPERIMENTAL</span> vs.{" "}
                <span className="text-amber-300 font-semibold">IN SILICO / QSAR</span> across IUCLID (.i6z), OECD Toolbox 4.9 databases, and Wet-Lab plates.
              </p>
            </div>
          </div>

          {!IS_STANDALONE && (
            <button
              type="button"
              disabled={pullingOecd || loading}
              onClick={() => void loadEvidence(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/45 text-teal-100 font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pullingOecd ? "animate-spin" : ""}`} />
              {pullingOecd ? "Pulling OECD Experimental DB..." : "Pull Live OECD Experimental DB"}
            </button>
          )}
        </div>

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200">
            {err}
          </div>
        )}

        {data && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-semibold">
              Experimental Verified: {data.experimental_count}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
              IUCLID .i6z: <strong>{data.iuclid_count}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
              OECD Experimental DB: <strong>{data.oecd_experimental_count}</strong>
              {data.oecd_total_corpus_count > data.oecd_experimental_count
                ? ` (of ${data.oecd_total_corpus_count.toLocaleString()} total)`
                : ""}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
              Wet-Lab Plates: <strong>{data.wetlab_count}</strong>
            </span>
            {data.in_silico_dossier_count > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200">
                QSAR/Calc Inside Dossier: <strong>{data.in_silico_dossier_count}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Predicted vs. Measured Calibration Cards */}
      {data && data.predicted_vs_measured.length > 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="font-semibold text-slate-100 flex items-center gap-1.5">
            <FlaskConical className="w-4 h-4 text-cyan-400" />
            Predicted (In Silico) vs. Measured (Experimental) Calibration
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {data.predicted_vs_measured.map((item) => (
              <div
                key={item.property}
                className="bg-slate-900/75 border border-slate-800 rounded-lg p-3 space-y-1.5"
              >
                <div className="text-[11px] font-semibold text-slate-100">{item.property}</div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">In Silico:</span>
                  <span className="font-mono text-slate-200">{item.predicted_value}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-emerald-300 font-semibold">Measured:</span>
                  <span className="font-mono font-bold text-emerald-200">{item.measured_value}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 text-[9.5px]">
                  <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-semibold">
                    {item.evidence_badge}
                  </span>
                  {item.klimisch && <span className="text-slate-400">{item.klimisch}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full Evidence Table */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ["all", "All"],
                ["experimental_only", "Experimental Only"],
                ["iuclid", "IUCLID .i6z"],
                ["oecd", "OECD DB"],
                ["wetlab", "Wet-Lab"],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setOriginFilter(id)}
                className={`px-2 py-1 rounded text-[10.5px] font-semibold border transition ${
                  originFilter === id
                    ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {sections.length > 2 && (
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
            >
              {sections.map((s) => (
                <option key={s} value={s}>
                  {s === "all" ? "All OHT Sections" : s}
                </option>
              ))}
            </select>
          )}
        </div>

        {loading ? (
          <div className="p-6 text-center text-slate-400">Loading experimental evidence...</div>
        ) : filteredRecords.length === 0 ? (
          <div className="p-6 text-center text-slate-400 space-y-1.5">
            <Database className="w-5 h-5 text-slate-500 mx-auto" />
            <div>No experimental records cached for this compound yet.</div>
            <div className="text-[11px] text-slate-500">
              Click <strong className="text-teal-300">Pull Live OECD Experimental DB</strong> above or import a{" "}
              <code className="text-slate-300">.i6z</code> dossier under <strong>Library &rarr; IUCLID Dossiers (.i6z)</strong>.
            </div>
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-900/90 text-[10px] text-slate-400 uppercase sticky top-0">
                <tr>
                  <th className="px-3 py-2">Provenance</th>
                  <th className="px-3 py-2">Section &amp; Endpoint</th>
                  <th className="px-3 py-2">Value</th>
                  <th className="px-3 py-2">Species / Duration</th>
                  <th className="px-3 py-2">Guideline / Klimisch / GLP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-[11px]">
                {filteredRecords.map((r, idx) => (
                  <tr key={`${r.source_kind}-${idx}`} className="hover:bg-slate-900/40">
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`inline-flex px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${badgeStyle(
                          r.evidence_badge,
                          r.is_experimental
                        )}`}
                      >
                        {r.evidence_badge}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-100">{r.endpoint}</div>
                      <div className="text-[10px] text-slate-400">{r.section}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-cyan-200 whitespace-nowrap">
                      {r.value} {r.unit}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {r.species || "—"}
                      {r.duration ? ` · ${r.duration}` : ""}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      <div>{r.guideline || "—"}</div>
                      <div className="text-[10px] text-slate-400">
                        {[
                          r.klimisch ? `Reliability: ${r.klimisch}` : "",
                          r.glp ? `GLP: ${r.glp}` : "",
                          r.year ? `(${r.year})` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
