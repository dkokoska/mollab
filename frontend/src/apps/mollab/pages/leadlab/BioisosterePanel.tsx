import React, { useMemo, useState } from "react";
import { Beaker, Check, Database, FlaskConical, GitCompare, Play, Wand2 } from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { InfoTooltip } from "../../components/InfoTooltip";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import type { BioisostereResponse, DomainProfileId } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

type AudienceMode = "dual" | "plain" | "chemist";

interface Props {
  smilesInput: string;
  nameInput: string;
  domainProfile: DomainProfileId;
  activeProjectId?: number | "";
  audience: AudienceMode;
  data: BioisostereResponse | null;
  loading: boolean;
  err: string | null;
  onGenerate: () => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenRetro: (smiles: string, name: string) => void;
  onAddToCompare: (smiles: string, name: string) => void;
  onSendToCompare?: (items: Array<{ name: string; smiles: string }>) => void;
  onLibraryChanged?: () => void;
}

export const BioisosterePanel: React.FC<Props> = ({
  smilesInput,
  nameInput,
  domainProfile,
  activeProjectId,
  audience,
  data,
  loading,
  err,
  onGenerate,
  onOpenProfiler,
  onOpenRetro,
  onAddToCompare,
  onSendToCompare,
  onLibraryChanged,
}) => {
  const isAgro = domainProfile.startsWith("agro_");
  const [catFilter, setCatFilter] = useState<string>("All");
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const categories = useMemo(() => {
    const uniq = Array.from(new Set((data?.variants ?? []).map((v) => v.category)));
    return ["All", ...uniq];
  }, [data]);

  const filteredVariants = useMemo(() => {
    const list = data?.variants ?? [];
    if (catFilter === "All") return list;
    return list.filter((v) => v.category === catFilter);
  }, [data, catFilter]);

  const handleSaveTopToProject = async () => {
    if (!data || !filteredVariants.length || saveBusy) return;
    if (!activeProjectId) {
      setSaveMsg("Select an active project in the top bar first.");
      return;
    }
    setSaveBusy(true);
    setSaveMsg(null);
    try {
      const top = filteredVariants.slice(0, 6);
      let okCount = 0;
      for (const v of top) {
        try {
          await mollabApi.saveCompound({
            project_id: Number(activeProjectId),
            name: `${data.parent?.name || nameInput} (${v.transform_label})`.slice(0, 80),
            smiles: v.canonical_smiles,
            tags: ["bioisostere", "lead-lab", v.category.toLowerCase().replace(/\s+/g, "-")],
            notes: `${v.rationale} | Tags: ${v.improvement_tags.join(", ")}`,
          });
          okCount++;
        } catch {
          // continue on duplicates
        }
      }
      setSaveMsg(`Saved ${okCount}/${top.length} bioisostere analogs to active project.`);
      onLibraryChanged?.();
    } finally {
      setSaveBusy(false);
    }
  };

  const fmtDelta = (val: number, dec = 2) => {
    const s = val.toFixed(dec);
    return val > 0 ? `+${s}` : s;
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-cyan-400" />
            <div>
              <InfoTooltip term="bioisostere_swaps" showIcon>
                <h3 className="text-sm font-semibold text-slate-100">
                  Instant Bioisostere &amp; Soft-Spot Swaps (Zero-LLM)
                </h3>
              </InfoTooltip>
              <p className="text-[11px] text-slate-400">
                Runs 27 curated RDKit SMARTS transformations in &lt; 1 second to benchmark ΔcLogP, ΔQED, ΔAgro, ΔGUS &amp; TFA/alert removal
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || !smilesInput.trim()}
            onClick={onGenerate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            {loading ? "Enumerating..." : data ? "Refresh Swaps" : "Generate Bioisostere Swaps"}
          </button>
        </div>

        {IS_STANDALONE && (
          <div className="text-[11px] text-amber-200 bg-amber-950/30 border border-amber-500/35 rounded-lg px-3 py-2">
            Live RDKit SMARTS bioisostere generation requires a local MolLab server.
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {err}
          </div>
        )}

        {data && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap gap-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-2.5 py-1 rounded-md border text-[10.5px] font-semibold ${
                    catFilter === cat
                      ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-100"
                      : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {cat}
                  {cat !== "All" && (
                    <span className="ml-1 opacity-70">
                      ({data.variants.filter((v) => v.category === cat).length})
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onSendToCompare && filteredVariants.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const parentItem = data.parent?.canonical_smiles
                      ? [{ name: `${data.parent.name || nameInput} (Parent)`, smiles: String(data.parent.canonical_smiles) }]
                      : [];
                    const picks = filteredVariants.slice(0, 11).map((v) => ({
                      name: v.transform_label,
                      smiles: v.canonical_smiles,
                    }));
                    onSendToCompare([...parentItem, ...picks]);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 text-[10.5px] font-semibold whitespace-nowrap"
                >
                  <GitCompare className="w-3 h-3" />
                  Send Top {Math.min(12, filteredVariants.length + 1)} → Compare / SAR
                </button>
              )}
              <button
                type="button"
                disabled={saveBusy || filteredVariants.length === 0}
                onClick={() => void handleSaveTopToProject()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10.5px] font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Database className="w-3 h-3 text-cyan-300" />
                {saveBusy ? "Saving..." : "Save Top 6 to Project"}
              </button>
              <SaveToNotebookButton
                entryKey={`bioisostere-${data.parent?.canonical_smiles || smilesInput}-${filteredVariants.length}`}
                buildPayload={() => ({
                  project_id: activeProjectId ? Number(activeProjectId) : null,
                  category: "lab_note",
                  title: `Bioisostere Swaps — ${data.parent?.name || nameInput} (${data.variants.length} analogs)`,
                  content: [
                    `### Bioisostere & Soft-Spot Swaps for ${data.parent?.name || nameInput}`,
                    data.plain_summary,
                    ...filteredVariants.slice(0, 8).map(
                      (v) =>
                        `- **${v.transform_label}** (${v.category}): ΔcLogP ${fmtDelta(v.delta_clogp)}, ΔQED ${fmtDelta(v.delta_qed)}, ΔAgro ${fmtDelta(v.delta_agro, 1)}, ΔGUS ${fmtDelta(v.delta_gus)} — ${v.rationale}`
                    ),
                  ].join("\n"),
                  active_smiles: String(data.parent?.canonical_smiles || smilesInput),
                  active_name: String(data.parent?.name || nameInput),
                  tags: ["bioisostere", "lead-lab", "dmta"],
                })}
              />
            </div>
          </div>
        )}

        {saveMsg && (
          <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300">
            <Check className="w-3.5 h-3.5" /> {saveMsg}
          </div>
        )}

        {data && audience !== "chemist" && (
          <div className="text-[11px] text-slate-300">{data.plain_summary}</div>
        )}
        {data && audience !== "plain" && (
          <div className="text-[10.5px] font-mono text-cyan-300/85">{data.chemist_detail}</div>
        )}
      </div>

      {data && filteredVariants.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredVariants.map((v, i) => (
            <div
              key={`${v.canonical_smiles}-${i}`}
              className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-cyan-200 truncate">{v.transform_label}</div>
                    <div className="text-[10px] text-slate-400">{v.category}</div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9.5px] font-mono text-slate-300 shrink-0">
                    #{i + 1}
                  </span>
                </div>

                <SafeSvg
                  className="mol-svg-dark rounded-lg border border-slate-800 p-1 flex items-center justify-center h-[126px] overflow-hidden [&_svg]:max-w-full [&_svg]:h-[118px]"
                  svg={v.svg}
                />

                {v.improvement_tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {v.improvement_tags.map((t) => (
                      <span
                        key={t}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[9.5px] font-semibold"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-1 text-[10px] font-mono tabular-nums">
                  <div className="px-1.5 py-1 rounded bg-slate-950/70 border border-slate-800/80">
                    <div className="text-[9px] text-slate-500 font-sans">ΔcLogP</div>
                    <div className={v.delta_clogp < 0 ? "text-emerald-300" : "text-slate-200"}>
                      {fmtDelta(v.delta_clogp)}
                    </div>
                  </div>
                  <div className="px-1.5 py-1 rounded bg-slate-950/70 border border-slate-800/80">
                    <div className="text-[9px] text-slate-500 font-sans">{isAgro ? "ΔAgro" : "ΔQED"}</div>
                    <div className={(isAgro ? v.delta_agro : v.delta_qed) >= 0 ? "text-emerald-300" : "text-rose-300"}>
                      {isAgro ? fmtDelta(v.delta_agro, 1) : fmtDelta(v.delta_qed)}
                    </div>
                  </div>
                  <div className="px-1.5 py-1 rounded bg-slate-950/70 border border-slate-800/80">
                    <div className="text-[9px] text-slate-500 font-sans">{isAgro ? "ΔGUS" : "ΔLogS"}</div>
                    <div className={(isAgro ? v.delta_gus <= 0 : v.delta_esol >= 0) ? "text-emerald-300" : "text-amber-200"}>
                      {isAgro ? fmtDelta(v.delta_gus) : fmtDelta(v.delta_esol)}
                    </div>
                  </div>
                </div>

                {audience !== "chemist" && (
                  <p className="text-[10.5px] text-slate-400 leading-snug">{v.rationale}</p>
                )}
              </div>

              <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/70">
                <button
                  type="button"
                  onClick={() => onOpenProfiler(v.canonical_smiles, v.transform_label)}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                >
                  <FlaskConical className="w-3 h-3" /> Profile
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRetro(v.canonical_smiles, v.transform_label)}
                  className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 text-[10px]"
                >
                  <Beaker className="w-3 h-3" /> Retro
                </button>
                <button
                  type="button"
                  onClick={() => onAddToCompare(v.canonical_smiles, v.transform_label)}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px]"
                  title="Add to Compare tray"
                >
                  <GitCompare className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
