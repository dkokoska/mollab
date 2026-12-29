import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  FlaskConical,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
  XCircle,
} from "lucide-react";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type {
  ActiveLearningBatchResponse,
  ProjectRecord,
  QsarAuditDatasetResponse,
  QsarModelSummary,
} from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  audience: "dual" | "plain" | "chemist";
  onSendCleanedCsv: (csv: string, name: string) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
}

const SAMPLE_SAR_CSV = `name,smiles,pIC50
"2,4-D",O=C(O)COc1ccc(Cl)cc1Cl,6.8
"2,4-D Na salt",O=C([O-])COc1ccc(Cl)cc1Cl.[Na+],6.7
MCPA,Cc1cc(Cl)ccc1OCC(=O)O,6.4
"2,4-D dup",Clc1ccc(OCC(=O)O)c(Cl)c1,5.1
L-Alanine,C[C@H](N)C(=O)O,4.2
D-Alanine,C[C@@H](N)C(=O)O,4.9
BadRow,NOT_A_SMILES,5.0
Triclopyr,O=C(O)COc1nc(Cl)c(Cl)cc1Cl,6.2
Fluroxypyr,Nc1c(Cl)c(F)nc(OCC(=O)O)c1Cl,7.1`;

const SAMPLE_CANDIDATES = `Mesotrione-analog-1,CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(Cl)c1
Mesotrione-analog-2,CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c(C(F)(F)F)c1
Isoxaflutole-like,CS(=O)(=O)c1ccc(C(=O)c2cnoc2C2CC2)c(C(F)(F)F)c1
2,4-D ethyl ester,CCOC(=O)COc1ccc(Cl)cc1Cl
4-CPA,O=C(O)COc1ccc(Cl)cc1
Dicamba,COc1c(Cl)ccc(Cl)c1C(=O)O
Fluroxypyr,Nc1c(Cl)c(F)nc(OCC(=O)O)c1Cl
Clopyralid,O=C(O)c1nc(Cl)ccc1Cl`;

export const QsarActiveLearningTab: React.FC<Props> = ({
  projects,
  activeProjectId,
  audience,
  onSendCleanedCsv,
  onOpenProfiler,
}) => {
  // Hygiene Auditor state
  const [csvText, setCsvText] = useState(SAMPLE_SAR_CSV);
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditErr, setAuditErr] = useState<string | null>(null);
  const [auditRes, setAuditRes] = useState<QsarAuditDatasetResponse | null>(null);

  // Active Learning state
  const [models, setModels] = useState<QsarModelSummary[]>([]);
  const [modelId, setModelId] = useState<number | "">("");
  const [candText, setCandText] = useState(SAMPLE_CANDIDATES);
  const [batchSize, setBatchSize] = useState(5);
  const [exploreWeight, setExploreWeight] = useState(0.5);
  const [diversityWeight, setDiversityWeight] = useState(0.35);
  const [goal, setGoal] = useState<"maximize" | "minimize">("maximize");
  const [pickBusy, setPickBusy] = useState(false);
  const [pickErr, setPickErr] = useState<string | null>(null);
  const [pickRes, setPickRes] = useState<ActiveLearningBatchResponse | null>(null);

  useEffect(() => {
    void mollabApi
      .listQsarModels()
      .then((list) => {
        setModels(list);
        if (list.length > 0) setModelId((prev) => (prev === "" ? list[0].id : prev));
      })
      .catch(() => {
        setModels([]);
      });
  }, []);

  const handleLoadProjectCsv = async (pid: number) => {
    try {
      const cmps = await mollabApi.listCompounds(pid);
      if (!cmps.length) {
        setAuditErr("No compounds saved in this project yet.");
        return;
      }
      const lines = ["name,smiles,value"];
      cmps.forEach((c) => {
        const expVal =
          (c.experimental?.pIC50 as string | number | undefined) ??
          (c.experimental?.value as string | number | undefined) ??
          c.clogp ??
          "";
        lines.push(`"${c.name.replace(/"/g, '""')}",${c.canonical_smiles},${expVal}`);
      });
      setCsvText(lines.join("\n"));
      setAuditErr(null);
    } catch (e) {
      setAuditErr(e instanceof Error ? e.message : "Failed to load project compounds.");
    }
  };

  const handleRunAudit = async () => {
    if (!csvText.trim()) return;
    setAuditBusy(true);
    setAuditErr(null);
    try {
      const res = await mollabApi.auditQsarDataset({ csv_text: csvText });
      setAuditRes(res);
    } catch (e) {
      setAuditErr(e instanceof Error ? e.message : "Dataset audit failed.");
    } finally {
      setAuditBusy(false);
    }
  };

  const handleRunPicker = async () => {
    if (modelId === "") {
      setPickErr("Train or select a QSAR model first.");
      return;
    }
    const candidates = candText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const parts = line.split(/[,\t]/);
        if (parts.length >= 2) {
          return { name: parts[0].trim(), smiles: parts[1].trim() };
        }
        return { name: `Candidate ${i + 1}`, smiles: parts[0].trim() };
      });
    if (!candidates.length) {
      setPickErr("Enter at least one candidate SMILES.");
      return;
    }
    setPickBusy(true);
    setPickErr(null);
    try {
      const res = await mollabApi.pickActiveLearningBatch({
        model_id: Number(modelId),
        candidates,
        batch_size: batchSize,
        explore_weight: exploreWeight,
        diversity_weight: diversityWeight,
        goal,
      });
      setPickRes(res);
    } catch (e) {
      setPickErr(e instanceof Error ? e.message : "Active-learning selection failed.");
    } finally {
      setPickBusy(false);
    }
  };

  const gradeStyle = (g: string) =>
    g === "A"
      ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
      : g === "B"
      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-200"
      : g === "C"
      ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
      : "bg-rose-500/20 border-rose-500/40 text-rose-200";

  const statusIcon = (s: string) =>
    s === "pass" ? (
      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
    ) : s === "warn" ? (
      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
    ) : (
      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
    );

  return (
    <div className="space-y-5 text-xs">
      {/* Section 1: ChemLint-style Dataset Hygiene & Leakage Auditor */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Pre-Flight QSAR Dataset Hygiene &amp; Leakage Auditor
            </h2>
            <p className="text-[11px] text-slate-400">
              Catches invalid SMILES, salts, conflicting duplicate measurements, stereoisomer split leakage, scaffold concentration, activity cliffs &amp; PAINS before training.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {projects.length > 0 && (
              <button
                type="button"
                onClick={() => void handleLoadProjectCsv(Number(activeProjectId || projects[0].id))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/40 text-slate-200 font-medium"
              >
                <Upload className="w-3.5 h-3.5" />
                Load Active Project
              </button>
            )}
            <button
              type="button"
              disabled={auditBusy}
              onClick={() => void handleRunAudit()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50"
            >
              {auditBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              Run 8-Point Audit
            </button>
          </div>
        </div>

        <textarea
          rows={5}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="Paste CSV/TSV (name,smiles,target)"
          className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 font-mono text-[11px] text-slate-200"
        />

        {auditErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200 text-[11px]">
            {auditErr}
          </div>
        )}

        {auditRes && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center gap-3">
                <div className={`px-3 py-1 rounded-lg border text-sm font-black ${gradeStyle(auditRes.grade)}`}>
                  Grade {auditRes.grade}
                </div>
                <div className="space-y-0.5 text-[11px]">
                  {(audience === "dual" || audience === "plain") && (
                    <div className="text-slate-200">{auditRes.plain_summary}</div>
                  )}
                  {(audience === "dual" || audience === "chemist") && (
                    <div className="font-mono text-cyan-300">{auditRes.chemist_summary}</div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSendCleanedCsv(auditRes.cleaned_csv, `Cleaned QSAR Series (n=${auditRes.unique_clean_count})`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Send Cleaned CSV to QSAR Studio
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {auditRes.checks.map((c) => (
                <div key={c.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                      {statusIcon(c.status)}
                      <span>{c.label}</span>
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-cyan-300">{c.metric}</div>
                  <div className="text-[10.5px] text-slate-400 leading-snug">{c.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Section 2: BoFire-style Active Learning Next-Batch Picker */}
      <div className="bg-[#0d1424] border border-cyan-500/25 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Compass className="w-4 h-4 text-cyan-400" />
              Active-Learning Next-Batch Picker (Explore vs. Exploit)
            </h2>
            <p className="text-[11px] text-slate-400">
              Scores candidate analogs with your trained QSAR model using uncertainty + novelty + MaxMin Tanimoto diversity for the next DMTA cycle.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {pickRes && (
              <SaveToNotebookButton
                entryKey={`al_batch_${pickRes.model_id}_${pickRes.batch_size}`}
                buildPayload={() => ({
                  title: `DMTA Next Batch (${pickRes.batch_size} compounds) — ${pickRes.model_name}`,
                  entry_type: "hypothesis",
                  smiles: pickRes.batch[0]?.canonical_smiles || "",
                  content: `## Active-Learning Next DMTA Batch\n\n- **Model:** ${pickRes.model_name}\n- **Summary:** ${pickRes.plain_summary}\n\n${pickRes.batch
                    .map(
                      (b) =>
                        `${b.rank}. **${b.name}** (\`${b.selection_tag}\`) — Pred \`${b.predicted_value} ± ${b.uncertainty}\`, AD: ${b.qsar_ad_status}`
                    )
                    .join("\n")}`,
                })}
              />
            )}
            <button
              type="button"
              disabled={pickBusy || models.length === 0}
              onClick={() => void handleRunPicker()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold disabled:opacity-50"
            >
              {pickBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
              Pick Next Batch
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
          <div className="md:col-span-2 space-y-1">
            <label className="text-[10.5px] font-semibold text-slate-300 block">Trained QSAR Model</label>
            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value ? Number(e.target.value) : "")}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100"
            >
              {models.length === 0 && <option value="">No trained QSAR models found</option>}
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.id} · {m.name} (n={m.n_train})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10.5px] font-semibold text-slate-300 block">Goal</label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value as "maximize" | "minimize")}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-slate-100"
            >
              <option value="maximize">Maximize target</option>
              <option value="minimize">Minimize target</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10.5px] font-semibold text-slate-300 block">
              Explore ↔ Exploit: <span className="text-cyan-300 font-mono">β={exploreWeight.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={exploreWeight}
              onChange={(e) => setExploreWeight(Number(e.target.value))}
              className="w-full accent-cyan-400"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10.5px] font-semibold text-slate-300 block">Batch</label>
              <input
                type="number"
                min={1}
                max={20}
                value={batchSize}
                onChange={(e) => setBatchSize(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10.5px] font-semibold text-slate-300 block">Div λ</label>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={diversityWeight}
                onChange={(e) => setDiversityWeight(Math.max(0, Math.min(1, Number(e.target.value) || 0)))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2 py-1 text-slate-100"
              />
            </div>
          </div>
        </div>

        <textarea
          rows={4}
          value={candText}
          onChange={(e) => setCandText(e.target.value)}
          placeholder="One candidate per line: Name,SMILES"
          className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 font-mono text-[11px] text-slate-200"
        />

        {pickErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200 text-[11px]">
            {pickErr}
          </div>
        )}

        {pickRes && (
          <div className="space-y-3 pt-1">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-0.5 text-[11px]">
              {(audience === "dual" || audience === "plain") && <div className="text-slate-200">{pickRes.plain_summary}</div>}
              {(audience === "dual" || audience === "chemist") && (
                <div className="font-mono text-cyan-300">{pickRes.chemist_summary}</div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {pickRes.batch.map((item) => (
                <div
                  key={item.canonical_smiles}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-100 truncate">
                        #{item.rank} {item.name}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-400">
                        Pred {item.predicted_value} ± {item.uncertainty} · QED {item.qed}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap shrink-0 ${
                        item.selection_tag === "Exploit"
                          ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                          : item.selection_tag === "Explore"
                          ? "bg-amber-500/20 border-amber-500/40 text-amber-200"
                          : "bg-cyan-500/20 border-cyan-500/40 text-cyan-200"
                      }`}
                    >
                      {item.selection_tag}
                    </span>
                  </div>

                  {item.svg && (
                    <SafeSvg
                      className="mol-svg-dark rounded-lg border border-slate-800/80 p-1.5 flex items-center justify-center cursor-pointer hover:border-cyan-500/40 transition"
                      onClick={() => onOpenProfiler(item.canonical_smiles, item.name)}
                      svg={item.svg}
                    />
                  )}

                  <div className="text-[10.5px] text-slate-300 leading-snug">{item.rationale}</div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-1 border-t border-slate-800/70">
                    <span>AD: {item.qsar_ad_status}</span>
                    <span>maxSim: {item.max_batch_similarity}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
