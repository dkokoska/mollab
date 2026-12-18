import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Compass,
  FlaskConical,
  LayoutGrid,
  PlayCircle,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { PLATFORM_CAPABILITY_STAGES } from "../../learnData";
import type { LabActionSpec, PlatformCapabilityStage } from "../../learnData";
import type { DomainProfileId } from "../../types";

export type LearnAudience = "dual" | "plain" | "chemist";
type MapFilter = "all" | "new" | "agro" | "pharma";

interface Props {
  audience: LearnAudience;
  domainProfile: DomainProfileId;
  focusStageId?: string | null;
  onClearFocusStage?: () => void;
  onLaunchAction: (action: LabActionSpec) => void;
  onOpenLab: (labId: string) => void;
  onStartWalkthrough?: () => void;
}

const ACCENT_STYLES: Record<
  PlatformCapabilityStage["accent"],
  { pill: string; border: string; num: string; hover: string }
> = {
  emerald: {
    pill: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
    border: "border-emerald-500/25",
    num: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    hover: "hover:border-emerald-500/45",
  },
  cyan: {
    pill: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
    border: "border-cyan-500/25",
    num: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
    hover: "hover:border-cyan-500/45",
  },
  teal: {
    pill: "bg-teal-500/15 border-teal-500/35 text-teal-200",
    border: "border-teal-500/25",
    num: "bg-teal-500/20 text-teal-300 border-teal-500/40",
    hover: "hover:border-teal-500/45",
  },
  amber: {
    pill: "bg-amber-500/15 border-amber-500/35 text-amber-200",
    border: "border-amber-500/25",
    num: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    hover: "hover:border-amber-500/45",
  },
  violet: {
    pill: "bg-violet-500/15 border-violet-500/35 text-violet-200",
    border: "border-violet-500/25",
    num: "bg-violet-500/20 text-violet-300 border-violet-500/40",
    hover: "hover:border-violet-500/45",
  },
  indigo: {
    pill: "bg-indigo-500/15 border-indigo-500/35 text-indigo-200",
    border: "border-indigo-500/25",
    num: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
    hover: "hover:border-indigo-500/45",
  },
};

const BADGE_STYLES: Record<"New" | "Promoted" | "Upgraded", string> = {
  New: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  Promoted: "bg-violet-500/15 border-violet-500/40 text-violet-200",
  Upgraded: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
};

export const PlatformMapTab: React.FC<Props> = ({
  audience,
  domainProfile,
  focusStageId,
  onClearFocusStage,
  onLaunchAction,
  onOpenLab,
  onStartWalkthrough,
}) => {
  const [filter, setFilter] = useState<MapFilter>("all");
  const [search, setSearch] = useState("");

  const totalCount = useMemo(
    () => PLATFORM_CAPABILITY_STAGES.reduce((acc, s) => acc + s.items.length, 0),
    []
  );

  const newCount = useMemo(
    () =>
      PLATFORM_CAPABILITY_STAGES.reduce(
        (acc, s) => acc + s.items.filter((it) => Boolean(it.badge)).length,
        0
      ),
    []
  );

  const filteredStages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PLATFORM_CAPABILITY_STAGES.map((stage) => {
      const items = stage.items.filter((item) => {
        if (filter === "new" && !item.badge) return false;
        if (filter === "agro" && !item.domains.includes("agro")) return false;
        if (filter === "pharma" && !item.domains.includes("pharma")) return false;
        if (q) {
          const hay = [
            stage.title,
            item.title,
            item.plainQuestion,
            item.plainOutcome,
            item.chemistEngine,
            ...item.highlights,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return { ...stage, items };
    }).filter((s) => s.items.length > 0);
  }, [filter, search]);

  const visibleCount = useMemo(
    () => filteredStages.reduce((acc, s) => acc + s.items.length, 0),
    [filteredStages]
  );

  const scrollToStage = (stageId: string) => {
    const el = document.getElementById(`cap_${stageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  useEffect(() => {
    if (!focusStageId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`cap_${focusStageId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      onClearFocusStage?.();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focusStageId, onClearFocusStage]);

  const activeLensHint =
    domainProfile === "pharma_cns"
      ? "Pharma CNS / BBB Lens active"
      : domainProfile === "pharma_oncology"
      ? "Pharma Oncology / bRo5 Lens active"
      : domainProfile === "pharma"
      ? "Pharma Oral Lens active"
      : domainProfile === "agro_fungicide"
      ? "Fungicide Lens active"
      : domainProfile === "agro_insecticide"
      ? "Insecticide Lens active"
      : "Herbicide Lens active";

  return (
    <div className="space-y-4">
      {/* Compact Hero Strip + Quick-Jump + Filters */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-100">
                <LayoutGrid className="w-3.5 h-3.5 text-cyan-300" />
                MolLab Capability Atlas — {PLATFORM_CAPABILITY_STAGES.length} Stages at a Glance
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700/80 text-[10px] font-medium text-slate-300">
                {activeLensHint}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              See what question each workbench answers, inspect the underlying chemistry engine, and jump straight into any tool or guided lab.
            </p>
          </div>
          {onStartWalkthrough && (
            <button
              type="button"
              onClick={onStartWalkthrough}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-500/35 text-cyan-200 text-[11px] font-semibold transition shrink-0"
            >
              <PlayCircle className="w-3.5 h-3.5 text-cyan-300" />
              Guided Tour Video
            </button>
          )}
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All Capabilities (${totalCount})` },
                { id: "new", label: `What's New (${newCount})` },
                { id: "agro", label: "Crop / Agro" },
                { id: "pharma", label: "Pharma / MedChem" },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition inline-flex items-center gap-1 ${
                    active
                      ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                      : "bg-[#0a101e] border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  {f.id === "new" && <Sparkles className="w-3 h-3 text-emerald-300" />}
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md justify-end">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by question, method, or workbench..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0a101e] border border-slate-800 focus:border-cyan-500/50 focus:outline-none text-[11.5px] text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
              {visibleCount}/{totalCount}
            </span>
          </div>
        </div>

        {/* 6-Stage Quick-Jump Strip */}
        {filteredStages.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Jump to stage:
            </span>
            {filteredStages.map((s) => {
              const st = ACCENT_STYLES[s.accent];
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollToStage(s.id)}
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition hover:brightness-110 ${st.pill}`}
                >
                  {s.stepNum} · {s.title.split("·")[0].trim()}
                </button>
              );
            })}
          </div>
        )}
      </div>

        {/* Filtered Empty State */}
      {filteredStages.length === 0 ? (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center space-y-2.5">
          <div className="text-sm font-semibold text-slate-200">
            No MolLab capabilities matched your filter.
          </div>
          <p className="text-xs text-slate-400">
            Try clearing the search box or switching back to All Capabilities.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter("all");
              setSearch("");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredStages.map((stage) => {
            const st = ACCENT_STYLES[stage.accent];
            return (
              <section
                key={stage.id}
                id={`cap_${stage.id}`}
                className="bg-[#0d1424] border border-slate-800/90 rounded-xl p-4 space-y-3 scroll-mt-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center text-[11px] font-bold font-mono shrink-0 ${st.num}`}
                    >
                      {stage.stepNum}
                    </span>
                    <div>
                      <h2 className="text-[13px] font-bold text-slate-100 leading-tight">
                        {stage.title}
                      </h2>
                      <p className="text-[11px] text-slate-400">{stage.subtitle}</p>
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono text-slate-500">
                    {stage.items.length} {stage.items.length === 1 ? "module" : "modules"}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {stage.items.map((item) => {
                    const domainLabel =
                      item.domains.length === 2
                        ? "Agro & Pharma"
                        : item.domains[0] === "agro"
                        ? "Agro Only"
                        : "Pharma";
                    return (
                      <div
                        key={item.id}
                        className={`bg-[#09101f] border border-slate-800/90 ${st.hover} rounded-xl p-3.5 flex flex-col justify-between gap-3 transition`}
                      >
                        <div className="space-y-2.5">
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-[12.5px] font-bold text-slate-100 leading-snug">
                              {item.title}
                            </h3>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.badge && (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider ${BADGE_STYLES[item.badge]}`}
                                >
                                  {item.badge}
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/80 text-[9.5px] font-medium text-slate-400">
                                {domainLabel}
                              </span>
                            </div>
                          </div>

                          {/* Plain English Block */}
                          {(audience === "dual" || audience === "plain") && (
                            <div className="rounded-lg bg-slate-900/65 border border-slate-800/80 px-2.5 py-2 space-y-1">
                              <div className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
                                In Plain English
                              </div>
                              <div className="text-[11.5px] font-semibold text-slate-100 leading-snug">
                                &ldquo;{item.plainQuestion}&rdquo;
                              </div>
                              <p className="text-[11px] text-slate-300 leading-relaxed">
                                {item.plainOutcome}
                              </p>
                            </div>
                          )}

                          {/* Chemist Engine Block */}
                          {(audience === "dual" || audience === "chemist") && (
                            <div className="rounded-lg bg-cyan-950/15 border border-cyan-500/20 px-2.5 py-2 space-y-1.5">
                              <div className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1">
                                <FlaskConical className="w-3 h-3" />
                                Chemist Engine &amp; Method
                              </div>
                              <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                                {item.chemistEngine}
                              </p>
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {item.highlights.map((h) => (
                                  <span
                                    key={h}
                                    className="px-1.5 py-0.5 rounded bg-[#0d1424] border border-slate-700/70 text-[10px] text-slate-300"
                                  >
                                    {h}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Actions Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                          <button
                            type="button"
                            onClick={() => onLaunchAction(item.openAction)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold transition"
                          >
                            <span>{item.openAction.label}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          {item.relatedLabId && (
                            <button
                              type="button"
                              onClick={() => onOpenLab(item.relatedLabId!)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 text-[10.5px] font-medium transition"
                            >
                              <Compass className="w-3 h-3 text-amber-300" />
                              Try Lab
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
