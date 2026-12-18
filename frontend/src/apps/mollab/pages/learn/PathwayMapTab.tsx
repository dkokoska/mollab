import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  FlaskConical,
  GitBranch,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { NON_PROTEIN_MOA_TYPES, PATHWAY_MOA_MAP } from "../../pathwayData";
import type {
  NonProteinMoaEntry,
  PathwayCategory,
  PathwayMoaEntry,
  PharmaTherapeuticArea,
} from "../../pathwayData";
import type { LabActionSpec } from "../../learnData";
import type { DomainProfileId } from "../../types";
import type { LearnAudience } from "./PlatformMapTab";

interface Props {
  audience: LearnAudience;
  domainProfile: DomainProfileId;
  onLaunchAction: (action: LabActionSpec) => void;
}

type CategoryFilter = "all" | PathwayCategory;
type SortMode = "field_use" | "moa_code";

const CATEGORY_ORDER: Record<PathwayCategory, number> = {
  herbicide: 0,
  fungicide: 1,
  insecticide: 2,
  pharma: 3,
};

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

const NON_PROTEIN_ACCENTS: Record<NonProteinMoaEntry["accent"], string> = {
  emerald: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
  amber: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  rose: "bg-rose-500/15 border-rose-500/40 text-rose-200",
  violet: "bg-violet-500/15 border-violet-500/40 text-violet-200",
};

export const PathwayMapTab: React.FC<Props> = ({
  audience,
  domainProfile,
  onLaunchAction,
}) => {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [pharmaArea, setPharmaArea] = useState<"all" | PharmaTherapeuticArea>("all");
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("field_use");
  const [showCommonStrip, setShowCommonStrip] = useState(true);
  const [showNonProtein, setShowNonProtein] = useState(true);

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

  const commonGroups = useMemo(() => {
    const byCat = (cat: PathwayCategory) =>
      PATHWAY_MOA_MAP.filter((e) => e.category === cat && e.fieldRank != null).sort(
        (a, b) => (a.fieldRank ?? 99) - (b.fieldRank ?? 99)
      );
    return [
      {
        category: "herbicide" as const,
        title: "Herbicides · HRAC",
        dotClass: "bg-emerald-400",
        chipActiveClass: "bg-emerald-500/20 border-emerald-400/60 text-emerald-100",
        items: byCat("herbicide"),
      },
      {
        category: "fungicide" as const,
        title: "Fungicides · FRAC (\"Big Three\")",
        dotClass: "bg-amber-400",
        chipActiveClass: "bg-amber-500/20 border-amber-400/60 text-amber-100",
        items: byCat("fungicide"),
      },
      {
        category: "insecticide" as const,
        title: "Insecticides · IRAC",
        dotClass: "bg-rose-400",
        chipActiveClass: "bg-rose-500/20 border-rose-400/60 text-rose-100",
        items: byCat("insecticide"),
      },
      {
        category: "pharma" as const,
        title: "Pharma Clinical Benchmarks",
        dotClass: "bg-cyan-400",
        chipActiveClass: "bg-cyan-500/20 border-cyan-400/60 text-cyan-100",
        items: byCat("pharma"),
      },
    ];
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = PATHWAY_MOA_MAP.filter((entry) => {
      if (category !== "all" && entry.category !== category) return false;
      if (category === "pharma" && pharmaArea !== "all" && entry.therapeuticArea !== pharmaArea) {
        return false;
      }
      if (!q) return true;
      const hay = [
        entry.moaCode,
        entry.therapeuticArea ?? "",
        entry.targetName,
        entry.proteinType,
        entry.pdbId ?? "",
        entry.organelleOrSite,
        entry.symptomBadge,
        entry.globalUsageBadge ?? "",
        entry.fieldUseNote ?? "",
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
    return [...matched].sort((a, b) => {
      const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
      if (catDiff !== 0) return catDiff;
      if (sortMode === "field_use") {
        return (a.fieldRank ?? 99) - (b.fieldRank ?? 99);
      }
      return a.moaCode.localeCompare(b.moaCode, undefined, { numeric: true });
    });
  }, [category, pharmaArea, search, sortMode]);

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
                { id: "pharma", label: `Pharma Benchmarks (${counts.pharma})` },
              ] as const
            ).map((f) => {
              const active = category === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setCategory(f.id);
                    if (f.id !== "pharma") setPharmaArea("all");
                  }}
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

          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px] justify-end">
            <div className="inline-flex items-center rounded-lg bg-[#0a101e] border border-slate-800 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSortMode("field_use")}
                className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition ${
                  sortMode === "field_use"
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/35"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
                title="Order by real-world global farm usage & resistance priority"
              >
                Field Use
              </button>
              <button
                type="button"
                onClick={() => setSortMode("moa_code")}
                className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition ${
                  sortMode === "moa_code"
                    ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/35"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
                title="Order numerically by HRAC / FRAC / IRAC code"
              >
                MoA Code
              </button>
            </div>
            <div className="relative flex-1 min-w-[190px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search HRAC 27, bleaching, HPPD, 6J63, kdr..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#0a101e] border border-slate-800 focus:border-emerald-500/50 focus:outline-none text-[11.5px] text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
              {filtered.length}/{PATHWAY_MOA_MAP.length}
            </span>
          </div>
        </div>

        {category === "pharma" && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-cyan-300 mr-1">
              Therapeutic Focus:
            </span>
            {(
              [
                "all",
                "Oncology",
                "CNS",
                "Cardiometabolic",
                "Anti-Infective",
                "Inflammation",
                "Immunology",
                "Safety / ADME",
              ] as const
            ).map((area) => (
              <button
                key={area}
                type="button"
                onClick={() => setPharmaArea(area)}
                className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition ${
                  pharmaArea === area
                    ? "bg-cyan-500/20 border-cyan-400/55 text-cyan-100"
                    : "bg-[#0a101e] border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {area === "all" ? "All Areas" : area}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Most Common Field MoAs Strip */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <TrendingUp className="w-3.5 h-3.5 text-amber-300" />
              Most Common Field MoAs (Global Acreage &amp; Resistance)
            </div>
            <p className="text-[11px] text-slate-400">
              Ranked by real-world global farm usage — click any chip to jump straight to its pathway card.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCommonStrip((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0a101e] hover:bg-slate-900 border border-slate-800 text-[10.5px] font-semibold text-slate-300 transition shrink-0"
          >
            {showCommonStrip ? (
              <>
                Hide
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Show Top MoAs
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>

        {showCommonStrip && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
              {commonGroups.map((group) => (
                <div
                  key={group.category}
                  className="rounded-lg bg-[#0a101e] border border-slate-800/90 p-2.5 space-y-2"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                    <span className={`w-2 h-2 rounded-full ${group.dotClass}`} />
                    {group.title}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {group.items.map((item) => {
                      const selected =
                        search.trim().toLowerCase() === item.moaCode.toLowerCase();
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (selected) {
                              setSearch("");
                              setCategory("all");
                            } else {
                              setCategory(item.category);
                              setSearch(item.moaCode);
                            }
                          }}
                          title={`${item.moaCode} · ${item.targetName} — ${item.globalUsageBadge ?? ""}`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10.5px] transition ${
                            selected
                              ? group.chipActiveClass
                              : "bg-[#0d1424] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-slate-100"
                          }`}
                        >
                          <span className="font-mono font-bold text-slate-400">
                            #{item.fieldRank}
                          </span>
                          <span className="font-mono font-semibold">{item.moaCode}</span>
                          <span className="text-slate-400">· {item.exampleName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-cyan-950/15 border border-cyan-500/20 px-3 py-2">
              <div className="text-[11px] text-slate-300">
                <span className="font-bold text-cyan-200">Best 33k Wide-Net Screening Targets:</span>{" "}
                <span className="font-mono text-slate-200">HRAC 2, HRAC 14, HRAC 27, FRAC 7, FRAC 3</span>{" "}
                <span className="text-slate-400">
                  — drug-like heterocycles &amp; amides with strong commercial scaffold diversity.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onLaunchAction({
                    label: "Open Wide-Net Screening",
                    type: "discovery",
                    domain: "agro_herbicide",
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10.5px] font-semibold transition shrink-0"
              >
                <Compass className="w-3 h-3" />
                Open Wide-Net Screening
              </button>
            </div>
          </>
        )}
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
                        {entry.therapeuticArea && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/12 border border-cyan-500/30 text-[10px] font-semibold text-cyan-200">
                            {entry.therapeuticArea}
                          </span>
                        )}
                        {entry.fieldRank != null && entry.globalUsageBadge && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/12 border border-amber-500/35 text-[10px] font-semibold text-amber-200">
                            #{entry.fieldRank} · {entry.globalUsageBadge}
                          </span>
                        )}
                        {entry.wideNetSweetSpot && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-[10px] font-semibold text-cyan-200">
                            Wide-Net Target
                          </span>
                        )}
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
                      {entry.fieldUseNote && (
                        <p className="text-[10.5px] text-slate-300 leading-relaxed pt-1 border-t border-slate-800/70">
                          <span className="font-semibold text-amber-200">Field use:</span>{" "}
                          {entry.fieldUseNote}
                        </p>
                      )}
                    </div>
                  )}

                  {audience === "chemist" && entry.fieldUseNote && (
                    <div className="rounded-lg bg-slate-900/50 border border-slate-800/80 px-3 py-1.5 text-[10.5px] text-slate-300 leading-relaxed">
                      <span className="font-semibold text-amber-200">Field use:</span>{" "}
                      {entry.fieldUseNote}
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
                    {entry.category !== "pharma" && (
                      <button
                        type="button"
                        onClick={() =>
                          onLaunchAction({
                            label: `Screen in Wide-Net`,
                            type: "discovery",
                            domain: entry.exampleDomain,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/30 text-cyan-200 text-[10.5px] font-semibold transition"
                      >
                        <Compass className="w-3 h-3" />
                        Wide-Net
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Non-Protein MoA Types Educational Section */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1 max-w-4xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-100">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
                Does a MoA Always Use a Protein? — 4 Non-Protein MoA Types
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700/80 text-[10px] font-medium text-slate-300">
                ~10–15% of field chemistry
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Roughly 85–90% of modern MoAs bind a specific protein pocket (dockable in 3D above). These 4 real-world classes act without a single protein pocket—so you evaluate them with Profiler, In Planta PK, and Safety instead of Docking.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNonProtein((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0a101e] hover:bg-slate-900 border border-slate-800 text-[10.5px] font-semibold text-slate-300 transition shrink-0"
          >
            {showNonProtein ? (
              <>
                Hide
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Show 4 Types
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>

        {showNonProtein && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
            {NON_PROTEIN_MOA_TYPES.map((np) => (
              <div
                key={np.id}
                className="rounded-xl bg-[#0a101e] border border-slate-800/90 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-bold font-mono ${NON_PROTEIN_ACCENTS[np.accent]}`}
                        >
                          {np.codeTag}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/80 text-[10px] font-semibold text-slate-300">
                          {np.resistanceBadge}
                        </span>
                      </div>
                      <h4 className="text-[12.5px] font-bold text-slate-100">{np.title}</h4>
                    </div>
                  </div>

                  <div className="text-[10.5px] text-slate-300">
                    <span className="text-slate-500 font-semibold">Examples:</span> {np.examples}
                  </div>

                  {(audience === "dual" || audience === "plain") && (
                    <div className="rounded-lg bg-slate-900/65 border border-slate-800/80 px-2.5 py-2 space-y-0.5">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
                        In Plain English
                      </div>
                      <p className="text-[11px] text-slate-200 leading-relaxed">{np.plainSummary}</p>
                    </div>
                  )}

                  {(audience === "dual" || audience === "chemist") && (
                    <div className="rounded-lg bg-cyan-950/15 border border-cyan-500/20 px-2.5 py-2 space-y-0.5">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-300 inline-flex items-center gap-1">
                        <FlaskConical className="w-3 h-3" />
                        Chemist Mechanism
                      </div>
                      <p className="text-[10.5px] font-mono text-slate-300 leading-relaxed">
                        {np.chemistDetail}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <span className="text-[10.5px] text-amber-200/90 leading-snug flex-1 min-w-[200px]">
                    <strong className="text-amber-200">MolLab workflow:</strong> {np.mollabGuidance}
                  </span>
                  {np.exampleSmiles && np.exampleName && (
                    <button
                      type="button"
                      onClick={() =>
                        onLaunchAction({
                          label: `Profile ${np.exampleName}`,
                          type: "profiler",
                          smiles: np.exampleSmiles,
                          name: np.exampleName,
                          domain: np.exampleDomain,
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-[10.5px] font-semibold transition shrink-0"
                    >
                      Profile {np.exampleName}
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
