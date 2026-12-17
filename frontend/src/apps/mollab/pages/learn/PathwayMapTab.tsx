import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  Box,
  FlaskConical,
  GitBranch,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { PATHWAY_MOA_MAP } from "../../pathwayData";
import type { PathwayCategory, PathwayMoaEntry } from "../../pathwayData";
import type { LabActionSpec } from "../../learnData";
import type { DomainProfileId } from "../../types";
import type { LearnAudience } from "./PlatformMapTab";

interface Props {
  audience: LearnAudience;
  domainProfile: DomainProfileId;
  onLaunchAction: (action: LabActionSpec) => void;
}

type CategoryFilter = "all" | PathwayCategory;

const CATEGORY_BADGES: Record<PathwayCategory, { label: string; badgeClass: string }> = {
  herbicide: {
    label: "Herbicides · HRAC",
    badgeClass: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  },
  fungicide: {
    label: "Fungicides · FRAC",
    badgeClass: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  },
  insecticide: {
    label: "Insecticides · IRAC",
    badgeClass: "bg-rose-500/15 border-rose-500/40 text-rose-200",
  },
  pharma: {
    label: "Pharma Benchmarks",
    badgeClass: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
  },
};

const RESISTANCE_TONES: Record<PathwayMoaEntry["resistanceTone"], string> = {
  rose: "bg-rose-500/15 border-rose-500/35 text-rose-200",
  amber: "bg-amber-500/15 border-amber-500/35 text-amber-200",
  emerald: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
};

export const PathwayMapTab: React.FC<Props> = ({
  audience,
  domainProfile,
  onLaunchAction,
}) => {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");

  const counts = useMemo(() => {
    const map: Record<CategoryFilter, number> = {
      all: PATHWAY_MOA_MAP.length,
      herbicide: 0,
      fungicide: 0,
      insecticide: 0,
      pharma: 0,
    };
    for (const item of PATHWAY_MOA_MAP) {
      map[item.category] += 1;
    }
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PATHWAY_MOA_MAP.filter((entry) => {
      if (category !== "all" && entry.category !== category) return false;
      if (!q) return true;
      const hay = [
        entry.moaCode,
        entry.targetName,
        entry.proteinType,
        entry.pdbId ?? "",
        entry.organelleOrSite,
        entry.symptomBadge,
        ...entry.cascadeSteps,
        entry.plainSummary,
        entry.chemistDetail,
        entry.resistanceWatch,
        entry.exampleName,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [category, search]);

  const activeLensHint =
    domainProfile === "pharma"
      ? "Pharma Lens active"
      : domainProfile === "agro_fungicide"
      ? "Fungicide Lens active"
      : domainProfile === "agro_insecticide"
      ? "Insecticide Lens active"
      : "Herbicide Lens active";

  return (
    <div className="space-y-4">
      {/* Control Header & Honest Scope Banner */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1 max-w-4xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
                <GitBranch className="w-3.5 h-3.5 text-emerald-300" />
                Pathway &amp; Symptom Reference Map — Target → Metabolism → Visual Outcome
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700/80 text-[10px] font-medium text-slate-300">
                {activeLensHint}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Reference biology map bridging MolLab&apos;s 3D targets &amp; MoA predictions to living-organism symptoms; intracellular metabolic flux still requires wet-lab / greenhouse confirmation.
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[10px] font-semibold text-amber-200 shrink-0">
            Reference Biology + Wet-Lab Bridge
          </span>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `All MoAs (${counts.all})` },
                { id: "herbicide", label: `Herbicides · HRAC (${counts.herbicide})` },
                { id: "fungicide", label: `Fungicides · FRAC (${counts.fungicide})` },
                { id: "insecticide", label: `Insecticides · IRAC (${counts.insecticide})` },
                { id: "pharma", label: `Pharma (${counts.pharma})` },
              ] as const
            ).map((f) => {
              const active = category === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCategory(f.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                    active
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-[#0a101e] border-slate-800 text-slate-300 hover:border-slate-700"
                  }`}
                >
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
                placeholder="Search HRAC 27, bleaching, HPPD, 6J63, Pro197, paralysis..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0a101e] border border-slate-800 focus:border-emerald-500/50 focus:outline-none text-[11.5px] text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
              {filtered.length}/{PATHWAY_MOA_MAP.length}
            </span>
          </div>
        </div>
      </div>

      {/* Empty State or Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center space-y-2.5">
          <div className="text-sm font-semibold text-slate-200">
            No Mode of Action pathways matched &ldquo;{search}&rdquo;.
          </div>
          <p className="text-xs text-slate-400">
            Try clearing the filter or searching by HRAC/FRAC/IRAC code, symptom (bleaching, epinasty, necrosis), or PDB ID.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setSearch("");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {filtered.map((entry) => {
            const catStyle = CATEGORY_BADGES[entry.category];
            const resTone = RESISTANCE_TONES[entry.resistanceTone];
            return (
              <div
                key={entry.id}
                className="bg-[#0d1424] border border-slate-800/90 hover:border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-3 transition"
              >
                <div className="space-y-3">
                  {/* Card Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold font-mono ${catStyle.badgeClass}`}
                        >
                          {entry.moaCode}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/80 text-[10px] font-semibold text-slate-300">
                          {entry.proteinType}
                        </span>
                        {entry.pdbId ? (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/35 text-[10px] font-mono font-bold text-cyan-200">
                            PDB {entry.pdbId}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-900/70 border border-slate-800 text-[10px] text-slate-500">
                            No curated PDB
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-slate-900/70 border border-slate-800 text-[10px] text-slate-400">
                          {entry.speedOfAction}
                        </span>
                      </div>
                      <h3 className="text-[13px] font-bold text-slate-100 leading-snug">
                        {entry.targetName}
                      </h3>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-500/15 border border-violet-500/35 text-[10.5px] font-semibold text-violet-200 shrink-0">
                      <Sparkles className="w-3 h-3 text-violet-300 shrink-0" />
                      {entry.symptomBadge}
                    </span>
                  </div>

                  {/* 3-Step Horizontal Cascade */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { label: "1. Target Hit", text: entry.cascadeSteps[0], accent: "border-cyan-500/25 text-cyan-300" },
                        { label: "2. Metabolic Breakdown", text: entry.cascadeSteps[1], accent: "border-amber-500/25 text-amber-300" },
                        { label: "3. Visible Symptom", text: entry.cascadeSteps[2], accent: "border-violet-500/25 text-violet-300" },
                      ] as const
                    ).map((step) => (
                      <div
                        key={step.label}
                        className={`rounded-lg bg-[#09101f] border ${step.accent.split(" ")[0]} p-2.5 space-y-1`}
                      >
                        <div className={`text-[9.5px] font-bold uppercase tracking-wider ${step.accent.split(" ")[1]}`}>
                          {step.label}
                        </div>
                        <p className="text-[10.5px] text-slate-200 leading-snug">{step.text}</p>
                      </div>
                    ))}
                  </div>

                  {/* Audience Detail Blocks */}
                  {(audience === "dual" || audience === "plain") && (
                    <div className="rounded-lg bg-slate-900/65 border border-slate-800/80 px-3 py-2 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
                          In Plain English
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Site: <span className="text-slate-300">{entry.organelleOrSite}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-200 leading-relaxed">{entry.plainSummary}</p>
                    </div>
                  )}

                  {(audience === "dual" || audience === "chemist") && (
                    <div className="rounded-lg bg-cyan-950/15 border border-cyan-500/20 px-3 py-2 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-300 inline-flex items-center gap-1">
                          <FlaskConical className="w-3 h-3" />
                          Chemist Mechanism &amp; Resistance Watch
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${resTone}`}
                        >
                          <ShieldAlert className="w-2.5 h-2.5 shrink-0" />
                          {entry.resistanceWatch}
                        </span>
                      </div>
                      <p className="text-[10.5px] font-mono text-slate-300 leading-relaxed">
                        {entry.chemistDetail}
                      </p>
                    </div>
                  )}
                </div>

                {/* Quick Launch Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80">
                  <div className="text-[10.5px] text-slate-400">
                    Reference: <span className="font-semibold text-slate-200">{entry.exampleName}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {entry.pdbId && (
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchAction({
                            label: `Dock ${entry.exampleName}`,
                            type: "docking",
                            smiles: entry.exampleSmiles,
                            name: entry.exampleName,
                            domain: entry.exampleDomain,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10.5px] font-semibold transition"
                      >
                        <Box className="w-3 h-3" />
                        Dock {entry.exampleName} ({entry.pdbId})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onLaunchAction({
                          label: `Profile ${entry.exampleName}`,
                          type: "profiler",
                          smiles: entry.exampleSmiles,
                          name: entry.exampleName,
                          domain: entry.exampleDomain,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-[10.5px] font-semibold transition"
                    >
                      Profile
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    {entry.category === "herbicide" && (
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchAction({
                            label: `In Planta PK`,
                            type: "pbpk_translation",
                            smiles: entry.exampleSmiles,
                            name: entry.exampleName,
                            domain: entry.exampleDomain,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-500/35 text-emerald-200 text-[10.5px] font-semibold transition"
                      >
                        <Activity className="w-3 h-3" />
                        In Planta PK
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
