import React, { useState } from "react";
import { Beaker, CheckCircle2, Droplets, Loader2, Trophy } from "lucide-react";
import { mollabApi } from "../../api";
import type {
  NmrImpuritiesResponse,
  NmrRankCandidatesResponse,
  QnmrPurityResponse,
} from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  activeSmiles: string;
  activeName: string;
  mode: "flagger" | "ranker";
  audience?: "dual" | "plain" | "chemist";
  onOpenProfiler?: (smiles: string, name: string) => void;
}

const SOLVENTS = ["CDCl3", "DMSO-d6", "CD3OD", "D2O", "Acetone-d6", "CD3CN", "C6D6"];

export const NmrLabToolsSubPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  mode,
  audience = "dual",
  onOpenProfiler,
}) => {
  // Flagger state
  const [solvent, setSolvent] = useState("CDCl3");
  const [nucleus, setNucleus] = useState<"1H" | "13C">("1H");
  const [peaksText, setPeaksText] = useState("7.26, 7.12, 6.84, 5.30, 4.65, 4.12, 2.05, 1.56, 1.26");
  const [flagRes, setFlagRes] = useState<NmrImpuritiesResponse | null>(null);
  const [flagBusy, setFlagBusy] = useState(false);

  // qNMR state
  const [analyteInt, setAnalyteInt] = useState(1.0);
  const [stdInt, setStdInt] = useState(1.05);
  const [analyteH, setAnalyteH] = useState(2);
  const [stdH, setStdH] = useState(2);
  const [analyteMw, setAnalyteMw] = useState(221.04);
  const [stdMw, setStdMw] = useState(116.07);
  const [analyteMass, setAnalyteMass] = useState(10.2);
  const [stdMass, setStdMass] = useState(5.1);
  const [stdPurity, setStdPurity] = useState(99.5);
  const [qRes, setQRes] = useState<QnmrPurityResponse | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);

  // Ranker state
  const [expHText, setExpHText] = useState("7.26, 7.40, 7.12, 6.80, 4.68, 1.56");
  const [expCText, setExpCText] = useState("172.0, 152.0, 130.0, 128.0, 125.0, 115.0, 65.5");
  const [candText, setCandText] = useState(
    `2,4-D (ortho/para),O=C(O)COc1ccc(Cl)cc1Cl\n2,6-D (di-ortho),O=C(O)COc1c(Cl)cccc1Cl\n4-CPA (mono-para),O=C(O)COc1ccc(Cl)cc1\nCaffeine,Cn1c(=O)c2c(ncn2C)n(C)c1=O`
  );
  const [rankRes, setRankRes] = useState<NmrRankCandidatesResponse | null>(null);
  const [rankBusy, setRankBusy] = useState(false);
  const [rankErr, setRankErr] = useState<string | null>(null);

  const parseNums = (s: string) =>
    s
      .split(/[\s,;]+/)
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isFinite(n));

  const runFlagger = async () => {
    setFlagBusy(true);
    try {
      const res = await mollabApi.flagNmrImpurities({
        peaks_ppm: parseNums(peaksText),
        solvent,
        nucleus,
      });
      setFlagRes(res);
    } finally {
      setFlagBusy(false);
    }
  };

  const runQnmr = async () => {
    setQErr(null);
    try {
      const res = await mollabApi.computeQnmrPurity({
        analyte_integral: analyteInt,
        std_integral: stdInt,
        analyte_protons: analyteH,
        std_protons: stdH,
        analyte_mw: analyteMw > 0 ? analyteMw : null,
        analyte_smiles: activeSmiles || null,
        std_mw: stdMw,
        analyte_mass_mg: analyteMass,
        std_mass_mg: stdMass,
        std_purity_pct: stdPurity,
      });
      setQRes(res);
    } catch (e) {
      setQErr(e instanceof Error ? e.message : "qNMR calculation failed.");
    }
  };

  const runRanker = async () => {
    setRankBusy(true);
    setRankErr(null);
    try {
      const candidates = candText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l, i) => {
          const p = l.split(/[,\t]/);
          return p.length >= 2 ? { name: p[0].trim(), smiles: p[1].trim() } : { name: `Candidate ${i + 1}`, smiles: p[0].trim() };
        });
      const res = await mollabApi.rankNmrCandidates({
        exp_h_ppm: parseNums(expHText),
        exp_c_ppm: parseNums(expCText),
        candidates,
        solvent,
      });
      setRankRes(res);
    } catch (e) {
      setRankErr(e instanceof Error ? e.message : "Candidate ranking failed.");
    } finally {
      setRankBusy(false);
    }
  };

  if (mode === "flagger") {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        {/* Residual Solvent Flagger */}
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                <Droplets className="w-4 h-4 text-cyan-400" />
                Residual Solvent &amp; Impurity Flagger
              </h3>
              <p className="text-[11px] text-slate-400">Matches observed shifts against Fulmer et al. (JOC 2010) tables.</p>
            </div>
            <button
              type="button"
              disabled={flagBusy}
              onClick={() => void runFlagger()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold"
            >
              {flagBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Flag Peaks
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={solvent}
              onChange={(e) => setSolvent(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100"
            >
              {SOLVENTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={nucleus}
              onChange={(e) => setNucleus(e.target.value as "1H" | "13C")}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100"
            >
              <option value="1H">¹H NMR (±0.06 ppm)</option>
              <option value="13C">¹³C NMR (±0.80 ppm)</option>
            </select>
          </div>

          <textarea
            rows={2}
            value={peaksText}
            onChange={(e) => setPeaksText(e.target.value)}
            placeholder="Comma- or space-separated ppm shifts"
            className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 font-mono text-[11px] text-slate-200"
          />

          {flagRes && (
            <div className="space-y-2">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] space-y-0.5">
                {(audience === "dual" || audience === "plain") && <div className="text-slate-200">{flagRes.plain_summary}</div>}
                {(audience === "dual" || audience === "chemist") && <div className="font-mono text-cyan-300">{flagRes.chemist_summary}</div>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {flagRes.flagged_peaks.map((fp, i) => (
                  <span
                    key={`${fp.observed_ppm}-${i}`}
                    className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 font-mono text-[10.5px]"
                  >
                    {fp.observed_ppm} ppm → {fp.impurity} ({fp.multiplicity})
                  </span>
                ))}
                {flagRes.clean_peaks.map((cp, i) => (
                  <span
                    key={`c-${cp}-${i}`}
                    className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-mono text-[10.5px]"
                  >
                    {cp} ppm ✓
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* qNMR Purity Calculator */}
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                <Beaker className="w-4 h-4 text-emerald-400" />
                Quantitative NMR (qNMR) Purity
              </h3>
              <p className="text-[11px] text-slate-400">
                Absolute % w/w potency against internal standard (e.g., maleic acid, MW 116.07).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runQnmr()}
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
            >
              Calculate
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10.5px]">
            {[
              { label: "Analyte Integral", val: analyteInt, set: setAnalyteInt },
              { label: "Std Integral", val: stdInt, set: setStdInt },
              { label: "Analyte #H", val: analyteH, set: setAnalyteH },
              { label: "Std #H", val: stdH, set: setStdH },
              { label: `Analyte MW (${activeName || "Da"})`, val: analyteMw, set: setAnalyteMw },
              { label: "Std MW (Da)", val: stdMw, set: setStdMw },
              { label: "Analyte Mass (mg)", val: analyteMass, set: setAnalyteMass },
              { label: "Std Mass (mg)", val: stdMass, set: setStdMass },
              { label: "Std Purity (%)", val: stdPurity, set: setStdPurity },
            ].map((f) => (
              <label key={f.label} className="space-y-0.5 block text-slate-400">
                <span>{f.label}</span>
                <input
                  type="number"
                  step="any"
                  value={f.val}
                  onChange={(e) => f.set(Number(e.target.value) || 0)}
                  className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-slate-100 font-mono"
                />
              </label>
            ))}
          </div>

          {qErr && <div className="text-rose-300 text-[11px]">{qErr}</div>}

          {qRes && (
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-lg font-black text-emerald-300 font-mono">{qRes.purity_pct.toFixed(1)}% w/w</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-950/70 border border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold">
                  {qRes.grade}
                </span>
              </div>
              {(audience === "dual" || audience === "plain") && <div className="text-[11px] text-slate-200">{qRes.plain_summary}</div>}
              {(audience === "dual" || audience === "chemist") && <div className="text-[10.5px] font-mono text-cyan-200">{qRes.chemist_summary}</div>}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Regioisomer / Candidate Ranker mode
  return (
    <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-400" />
            Which Regioisomer Fits My ¹H / ¹³C NMR Peaks?
          </h3>
          <p className="text-[11px] text-slate-400">
            Auto-masks residual solvent peaks, predicts ¹H &amp; ¹³C shifts for each candidate, and ranks by peak MAE &amp; signal count agreement.
          </p>
        </div>
        <button
          type="button"
          disabled={rankBusy}
          onClick={() => void runRanker()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
        >
          {rankBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          Rank Candidates
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        <label className="space-y-1 text-[10.5px] text-slate-400">
          <span>Solvent (for auto-masking)</span>
          <select
            value={solvent}
            onChange={(e) => setSolvent(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100"
          >
            {SOLVENTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-[10.5px] text-slate-400">
          <span>Experimental ¹H shifts (ppm)</span>
          <input
            type="text"
            value={expHText}
            onChange={(e) => setExpHText(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 font-mono text-slate-100"
          />
        </label>
        <label className="space-y-1 text-[10.5px] text-slate-400">
          <span>Experimental ¹³C shifts (ppm)</span>
          <input
            type="text"
            value={expCText}
            onChange={(e) => setExpCText(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 font-mono text-slate-100"
          />
        </label>
      </div>

      <textarea
        rows={4}
        value={candText}
        onChange={(e) => setCandText(e.target.value)}
        placeholder="One candidate per line: Name,SMILES"
        className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 font-mono text-[11px] text-slate-200"
      />

      {rankErr && <div className="text-rose-300 text-[11px]">{rankErr}</div>}

      {rankRes && (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] space-y-0.5">
            {(audience === "dual" || audience === "plain") && <div className="text-slate-200">{rankRes.plain_summary}</div>}
            {(audience === "dual" || audience === "chemist") && <div className="font-mono text-cyan-300">{rankRes.chemist_summary}</div>}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {rankRes.candidates.map((c) => (
              <div
                key={c.canonical_smiles}
                className={`rounded-xl border p-2.5 space-y-2 ${
                  c.rank === 1 ? "border-emerald-500/50 bg-emerald-500/5" : "border-slate-800 bg-slate-950/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-100 truncate">
                    #{c.rank} {c.name}
                  </span>
                  <span className="font-mono font-bold text-emerald-300 shrink-0">{c.match_score}/100</span>
                </div>
                {c.svg && (
                  <SafeSvg
                    className="mol-svg-dark rounded-lg border border-slate-800/80 p-1 cursor-pointer"
                    onClick={() => onOpenProfiler?.(c.canonical_smiles, c.name)}
                    svg={c.svg}
                  />
                )}
                <div className="text-[10px] font-mono text-slate-400">
                  ¹H MAE: {c.h_mae_ppm ?? "—"} ppm ({c.h_matched_pct}%) · ¹³C MAE: {c.c_mae_ppm ?? "—"} ppm
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
