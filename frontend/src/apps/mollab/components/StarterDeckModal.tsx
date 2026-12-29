import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Box,
  Dices,
  FlaskConical,
  GitCompare,
  Layers,
  Search,
  Shuffle,
  X,
} from "lucide-react";
import { mollabApi } from "../api";
import type { StarterDeckItem, StarterDeckResponse } from "../types";
import { SafeSvg } from "./SafeSvg";

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenMolecule: (
    smiles: string,
    name: string,
    targetTab: "profiler" | "docking" | "pbpk"
  ) => void;
  onAddToCompare: (item: { name: string; smiles: string }) => void;
}

const SOURCE_PILLS: { id: string; label: string; countKey: string }[] = [
  { id: "all", label: "All Pools", countKey: "total" },
  { id: "hrac", label: "HRAC", countKey: "hrac" },
  { id: "frac", label: "FRAC", countKey: "frac" },
  { id: "irac", label: "IRAC", countKey: "irac" },
  { id: "apistox", label: "ApisTox", countKey: "apistox" },
  { id: "ecotox", label: "ECOTOX", countKey: "ecotox" },
  { id: "custom", label: "ChemDiv / Custom", countKey: "custom" },
  { id: "library", label: "Saved Library", countKey: "library" },
];

const SOURCE_BADGE: Record<string, string> = {
  hrac: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
  frac: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
  irac: "bg-amber-500/15 border-amber-500/35 text-amber-200",
  apistox: "bg-yellow-500/15 border-yellow-500/35 text-yellow-200",
  ecotox: "bg-sky-500/15 border-sky-500/35 text-sky-200",
  custom: "bg-violet-500/15 border-violet-500/35 text-violet-200",
  library: "bg-teal-500/15 border-teal-500/35 text-teal-200",
};

export const StarterDeckModal: React.FC<Props> = ({
  open,
  onClose,
  onOpenMolecule,
  onAddToCompare,
}) => {
  const [source, setSource] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deck, setDeck] = useState<StarterDeckResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dealSeq, setDealSeq] = useState(0);

  const loadDeck = useCallback(
    async (opts: { src: string; q: string; randomize: boolean }) => {
      setLoading(true);
      setErr(null);
      try {
        const res = await mollabApi.browseStarterDeck({
          source: opts.src,
          q: opts.q,
          limit: 18,
          randomize: opts.randomize,
          include_svg: true,
        });
        setDeck(res);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Could not load local Starter Deck.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(
      () => {
        void loadDeck({ src: source, q: searchQuery, randomize: !searchQuery.trim() || dealSeq > 0 });
      },
      searchQuery ? 200 : 0
    );
    return () => window.clearTimeout(timer);
  }, [open, source, searchQuery, dealSeq, loadDeck]);

  const handleSurpriseDeal = async () => {
    try {
      const picked: StarterDeckItem = await mollabApi.getRandomStarter(source);
      onOpenMolecule(picked.canonical_smiles, picked.name, "profiler");
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not deal a random molecule.");
    }
  };

  if (!open) return null;

  const counts = deck?.pool_counts || {};
  const items = deck?.items || [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0b1120] border border-slate-700 shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 bg-[#0d1424] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Offline Starter Deck ({(deck?.total_available ?? 0).toLocaleString()} indexed locally)
              </h2>
              <p className="text-[11px] text-slate-400">
                Instant 0-network browsing &amp; random dealing across HRAC, FRAC, IRAC, ApisTox, ECOTOX, ChemDiv, and your Saved Library.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Starter Deck"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Filter Pills */}
        <div className="p-4 border-b border-slate-800 space-y-2.5 bg-slate-950/40">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by name, MoA class, hazard tag, or SMILES..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => setDealSeq((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold disabled:opacity-50 transition"
            >
              <Shuffle className="w-3.5 h-3.5 text-cyan-300" />
              Shuffle Hand
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSurpriseDeal()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50 transition"
            >
              <Dices className="w-3.5 h-3.5" />
              Surprise Me
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SOURCE_PILLS.map((pill) => {
              const cnt = counts[pill.countKey];
              const isActive = source === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setSource(pill.id)}
                  className={`px-2.5 py-1 rounded-full border text-[11px] transition ${
                    isActive
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200 font-semibold"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300"
                  }`}
                >
                  {pill.label}
                  {typeof cnt === "number" && (
                    <span className="ml-1 text-slate-400">({cnt.toLocaleString()})</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Deck Cards Grid */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {err && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
              {err}
            </div>
          )}

          {loading && items.length === 0 ? (
            <div className="py-12 text-center text-slate-400">Shuffling local chemistry deck...</div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              No local molecules matched your filter. Try clearing the search box or switching pools.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {items.map((item) => (
                <div
                  key={`${item.source}-${item.canonical_smiles}`}
                  className="bg-[#0d1424] border border-slate-800 hover:border-slate-700 rounded-xl p-3 flex flex-col justify-between gap-2 transition"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-100 truncate" title={item.name}>
                          {item.name}
                        </div>
                        <div className="text-[10.5px] text-slate-400 truncate" title={item.subtitle}>
                          {item.subtitle}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${
                          SOURCE_BADGE[item.source] || "bg-slate-800 border-slate-700 text-slate-300"
                        }`}
                      >
                        {item.source_label}
                      </span>
                    </div>

                    {item.svg && (
                      <SafeSvg
                        className="rounded-lg mol-svg-dark border border-slate-800/80 p-1.5 flex items-center justify-center [&>svg]:max-h-24"
                        svg={item.svg}
                      />
                    )}

                    <div className="flex items-center justify-between text-[10.5px] text-slate-400 px-0.5">
                      <span>{item.tag || "Local Pool"}</span>
                      {item.mw != null && item.clogp != null && (
                        <span>
                          MW {item.mw} · cLogP {item.clogp}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 pt-2 border-t border-slate-800/70">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMolecule(item.canonical_smiles, item.name, "profiler");
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold"
                    >
                      <FlaskConical className="w-3 h-3" /> Profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMolecule(item.canonical_smiles, item.name, "docking");
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 text-[10.5px]"
                    >
                      <Box className="w-3 h-3" /> Dock
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMolecule(item.canonical_smiles, item.name, "pbpk");
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[10.5px]"
                    >
                      <Activity className="w-3 h-3" /> Planta
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToCompare({ name: item.name, smiles: item.canonical_smiles })}
                      className="ml-auto inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10.5px]"
                    >
                      <GitCompare className="w-3 h-3" /> + Tray
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
