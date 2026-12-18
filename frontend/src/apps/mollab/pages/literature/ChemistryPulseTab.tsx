import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Atom,
  BookOpen,
  ExternalLink,
  FileUp,
  Newspaper,
  RefreshCw,
  Search,
  Sparkles,
  WifiOff,
  XCircle,
} from "lucide-react";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { useElapsedSeconds } from "../../useElapsedSeconds";
import type { ChemistryPulseItem, ChemistryPulseResponse } from "../../types";

interface Props {
  onOpenProfiler?: (smiles: string, name: string) => void;
  onExtractInDoc2Mol?: (url: string) => void;
  onBuildDossier?: (query: string, smiles?: string) => void;
}

const CATEGORY_BADGE_CLASS: Record<string, string> = {
  industry: "bg-sky-500/15 border-sky-500/35 text-sky-200",
  pharma: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
  agro: "bg-lime-500/15 border-lime-500/35 text-lime-200",
  process_edu: "bg-violet-500/15 border-violet-500/35 text-violet-200",
};

const CATEGORY_LABELS: Record<string, string> = {
  all: "All Feeds",
  industry: "Industry & Blogs",
  pharma: "Pharma & MedChem",
  agro: "Agro & Crop",
  process_edu: "Process & Cheminformatics",
};

export const ChemistryPulseTab: React.FC<Props> = ({
  onOpenProfiler,
  onExtractInDoc2Mol,
  onBuildDossier,
}) => {
  const [category, setCategory] = useState<string>("all");
  const [sourceId, setSourceId] = useState<string>("");
  const [searchInput, setSearchInput] = useState<string>("");
  const [appliedQuery, setAppliedQuery] = useState<string>("");

  const [data, setData] = useState<ChemistryPulseResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);
  const didInitialLoadRef = useRef(false);
  const elapsed = useElapsedSeconds(loading);

  const loadPulse = useCallback(
    async (opts?: {
      nextCategory?: string;
      nextSourceId?: string;
      nextQuery?: string;
      force?: boolean;
    }) => {
      const cat = opts?.nextCategory ?? category;
      const sid = opts?.nextSourceId ?? sourceId;
      const q = opts?.nextQuery ?? appliedQuery;
      setLoading(true);
      setErr(null);
      try {
        const res = await mollabApi.getChemistryPulse({
          category: cat,
          source_id: sid,
          q,
          limit: 24,
          force: Boolean(opts?.force),
        });
        setData(res);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to load Chemistry Pulse feeds");
      } finally {
        setLoading(false);
      }
    },
    [category, sourceId, appliedQuery]
  );

  // Guarded initial load — never auto-retries on error
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void loadPulse();
  }, [loadPulse]);

  const handleCategoryChange = (nextCat: string) => {
    // Switching parent category clears stale child source filter
    setCategory(nextCat);
    setSourceId("");
    void loadPulse({ nextCategory: nextCat, nextSourceId: "" });
  };

  const handleSourceToggle = (nextSid: string) => {
    const resolved = sourceId === nextSid ? "" : nextSid;
    setSourceId(resolved);
    void loadPulse({ nextSourceId: resolved });
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    setAppliedQuery(trimmed);
    void loadPulse({ nextQuery: trimmed });
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setAppliedQuery("");
    void loadPulse({ nextQuery: "" });
  };

  const categories = useMemo(
    () =>
      data?.categories?.length
        ? data.categories
        : [
            { id: "all", label: "All Feeds" },
            { id: "industry", label: "Industry & Blogs" },
            { id: "pharma", label: "Pharma & MedChem" },
            { id: "agro", label: "Agro & Crop" },
            { id: "process_edu", label: "Process & Cheminformatics" },
          ],
    [data]
  );

  const visibleSources = useMemo(() => {
    const list = data?.sources ?? [];
    if (category === "all") return list;
    return list.filter((s) => s.category === category);
  }, [data, category]);

  const items: ChemistryPulseItem[] = data?.items ?? [];

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="p-4 rounded-xl bg-slate-900/75 border border-slate-800 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Newspaper className="w-4 h-4 text-sky-400" />
              <h3 className="text-sm font-bold text-slate-100">
                Chemistry Pulse — Live Journals, News & Chem-Blogs
              </h3>
              {data?.offline_fallback ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 border border-amber-500/35 text-amber-200">
                  <WifiOff className="w-3 h-3" />
                  Offline Curated Classics
                </span>
              ) : data ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                  <Sparkles className="w-3 h-3" />
                  {data.cache_hit ? "Cached Live Feeds" : "Fresh Live Feeds"} ({data.sources_succeeded}/
                  {data.sources_total} sources)
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Headlines & recent peer-reviewed papers from C&amp;EN, Derek Lowe&apos;s{" "}
              <em>In the Pipeline</em>, RSC Chemistry World, and ACS/Wiley/Springer journals via OpenAlex.
              Click any spotted molecule to jump straight into MolLab.
            </p>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadPulse({ force: true })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 disabled:opacity-50 border border-sky-500/45 text-xs font-semibold text-sky-100 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? `Refreshing (${elapsed}s)...` : "Refresh Feeds"}</span>
          </button>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategoryChange(cat.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? "bg-sky-600/25 border-sky-500/50 text-sky-100"
                    : "bg-slate-950/70 hover:bg-slate-800 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Source Chips + Keyword Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-1">
              Source:
            </span>
            <button
              type="button"
              onClick={() => {
                setSourceId("");
                void loadPulse({ nextSourceId: "" });
              }}
              className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                sourceId === ""
                  ? "bg-slate-700/80 border-slate-500 text-slate-100 font-semibold"
                  : "bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              All ({visibleSources.length})
            </button>
            {visibleSources.map((src) => {
              const active = sourceId === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  title={src.tagline}
                  onClick={() => handleSourceToggle(src.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] border transition-colors ${
                    active
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200 font-semibold"
                      : "bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {src.name}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Filter KRAS, PROTAC, fungicide..."
                className="pl-8 pr-7 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-500 w-56"
              />
              {(searchInput || appliedQuery) && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={handleClearSearch}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                >
                  <XCircle className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
            >
              Filter
            </button>
          </form>
        </div>
      </div>

      {/* Error State with explicit Retry */}
      {err && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-center justify-between gap-3">
          <div className="text-xs text-rose-200">
            <strong>Chemistry Pulse error:</strong> {err}
          </div>
          <button
            type="button"
            onClick={() => void loadPulse({ force: true })}
            className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-semibold text-rose-100 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Results Grid */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl bg-slate-900/60 border border-slate-800 animate-pulse p-4"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="p-8 rounded-xl bg-slate-900/60 border border-slate-800 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-200">
            No Chemistry Pulse articles matched the current filters.
          </p>
          <p className="text-xs text-slate-400">
            Clear your keyword or switch back to All Feeds to see recent highlights.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setSourceId("");
              setSearchInput("");
              setAppliedQuery("");
              void loadPulse({ nextCategory: "all", nextSourceId: "", nextQuery: "" });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/40 text-xs font-semibold text-sky-100"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((item) => {
            const catClass =
              CATEGORY_BADGE_CLASS[item.category] ?? "bg-slate-800 border-slate-700 text-slate-300";
            const leadMol = item.mentioned_molecules?.[0];
            return (
              <article
                key={item.id}
                className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 flex flex-col justify-between gap-3 transition-colors"
              >
                <div className="space-y-2">
                  {/* Meta Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-md border font-semibold ${catClass}`}>
                        {CATEGORY_LABELS[item.category] ?? item.category}
                      </span>
                      <span className="text-slate-300 font-medium">{item.source_name}</span>
                    </div>
                    <span className="text-slate-400 font-mono text-[10px]">
                      {item.published || "Recent"}
                    </span>
                  </div>

                  {/* Title */}
                  <h4 className="text-sm font-bold text-slate-100 leading-snug">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-sky-300 transition-colors inline-flex items-start gap-1"
                    >
                      <span>{item.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 mt-1 text-slate-500" />
                    </a>
                  </h4>

                  {/* Authors & DOI */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    {item.authors && <span>{item.authors}</span>}
                    {item.doi && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono text-[10px] text-slate-300">
                        DOI: {item.doi}
                      </span>
                    )}
                  </div>

                  {/* Summary */}
                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                    {item.summary}
                  </p>

                  {/* Mentioned Molecule Pills */}
                  {item.mentioned_molecules?.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {item.mentioned_molecules.map((mol) => (
                        <button
                          key={mol.name}
                          type="button"
                          onClick={() => onOpenProfiler?.(mol.smiles, mol.name)}
                          disabled={!onOpenProfiler}
                          title={`Open ${mol.name} in MolLab Molecule Profiler`}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] font-semibold text-emerald-200 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Atom className="w-3 h-3 shrink-0" />
                          <span>Profile {mol.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Workflow Hand-Off Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onExtractInDoc2Mol && (
                      <button
                        type="button"
                        onClick={() => onExtractInDoc2Mol(item.url)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-sky-500/15 border border-slate-700 hover:border-sky-500/40 text-[11px] font-semibold text-slate-200 hover:text-sky-200 whitespace-nowrap shrink-0"
                      >
                        <FileUp className="w-3.5 h-3.5 shrink-0" />
                        <span>Extract in Doc2Mol</span>
                      </button>
                    )}
                    {onBuildDossier && (
                      <button
                        type="button"
                        onClick={() => onBuildDossier(item.title, leadMol?.smiles)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-emerald-500/15 border border-slate-700 hover:border-emerald-500/40 text-[11px] font-semibold text-slate-200 hover:text-emerald-200 whitespace-nowrap shrink-0"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>Build Dossier</span>
                      </button>
                    )}
                  </div>

                  <SaveToNotebookButton
                    entryKey={`pulse:${item.id}`}
                    label="Save"
                    savedLabel="Saved"
                    buildPayload={() => ({
                      title: `Pulse: ${item.title}`,
                      content: [
                        `**Source:** ${item.source_name} (${item.published})`,
                        item.doi ? `**DOI:** ${item.doi}` : "",
                        `**URL:** ${item.url}`,
                        "",
                        item.summary,
                      ]
                        .filter(Boolean)
                        .join("\n"),
                      category: "lab_note",
                      status: "draft",
                      active_smiles: leadMol?.smiles,
                      active_name: leadMol?.name,
                      tags: ["chemistry-pulse", item.category, item.source_id],
                      molecules: (item.mentioned_molecules ?? []).map((m) => ({
                        name: m.name,
                        smiles: m.smiles,
                      })),
                    })}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
