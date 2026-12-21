import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Box,
  ExternalLink,
  Info,
  Loader2,
  Play,
  RefreshCw,
} from "lucide-react";
import { mollabApi } from "../../api";
import { SaveToNotebookButton } from "../../components/SaveToNotebookButton";
import { formatElapsed, useElapsedSeconds } from "../../useElapsedSeconds";
import type {
  KinomeKinasePreset,
  KinomeKinaseResponse,
  KinomePresetsResponse,
  KinomeProteinResponse,
  KinomeSubstratePreset,
} from "../../types";

interface Props {
  audience: "dual" | "plain" | "chemist";
  onDockKinase?: (pdbId: string, smiles: string, name: string) => void;
  onExplainInAgent?: (prompt: string) => void;
}

const TIER_BADGE: Record<string, string> = {
  "very high": "bg-emerald-500/20 border-emerald-500/50 text-emerald-200",
  high: "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  medium: "bg-amber-500/20 border-amber-500/45 text-amber-200",
  low: "bg-slate-800 border-slate-700 text-slate-300",
  "very low": "bg-rose-500/15 border-rose-500/40 text-rose-200",
};

const TIER_ORDER = ["very high", "high", "medium", "low", "very low"] as const;

export const KinomeSignalingPanel: React.FC<Props> = ({
  audience,
  onDockKinase,
  onExplainInAgent,
}) => {
  const [queryMode, setQueryMode] = useState<"kinase" | "protein">("kinase");
  const [presets, setPresets] = useState<KinomePresetsResponse | null>(null);

  const [accession, setAccession] = useState("P24941");
  const [siteInput, setSiteInput] = useState("");
  const [minTier, setMinTier] = useState("low");
  const [excludeCis, setExcludeCis] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kinaseRes, setKinaseRes] = useState<KinomeKinaseResponse | null>(null);
  const [proteinRes, setProteinRes] = useState<KinomeProteinResponse | null>(null);

  const elapsed = useElapsedSeconds(loading);

  useEffect(() => {
    mollabApi
      .listKinomePresets()
      .then(setPresets)
      .catch(() => {
        // non-fatal; presets simply stay hidden if unreachable
      });
  }, []);

  const runKinaseQuery = async (accOverride?: string, force = false) => {
    const cleanAcc = (accOverride ?? accession).trim();
    if (!cleanAcc) return;
    if (accOverride) setAccession(accOverride);
    setQueryMode("kinase");
    setLoading(true);
    setError(null);
    try {
      const res = await mollabApi.queryKinomeKinase({
        accession: cleanAcc,
        min_tier: minTier,
        exclude_cis: excludeCis,
        top_k: 30,
        force,
      });
      setKinaseRes(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "AlphaFold Kinome query failed.");
    } finally {
      setLoading(false);
    }
  };

  const runProteinQuery = async (
    accOverride?: string,
    siteOverride?: string,
    force = false
  ) => {
    const cleanAcc = (accOverride ?? accession).trim();
    const cleanSite = (siteOverride !== undefined ? siteOverride : siteInput).trim();
    if (!cleanAcc) return;
    if (accOverride) setAccession(accOverride);
    if (siteOverride !== undefined) setSiteInput(siteOverride);
    setQueryMode("protein");
    setLoading(true);
    setError(null);
    try {
      const res = await mollabApi.queryKinomeProtein({
        accession: cleanAcc,
        site: cleanSite || null,
        min_tier: minTier,
        top_k: 10,
        max_sites: 40,
        force,
      });
      setProteinRes(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "AlphaFold Kinome protein query failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSelectKinasePreset = (k: KinomeKinasePreset) => {
    setAccession(k.uniprot_id);
    setSiteInput("");
    setQueryMode("kinase");
    void runKinaseQuery(k.uniprot_id, false);
  };

  const handleSelectSubstratePreset = (s: KinomeSubstratePreset) => {
    const firstSite = s.example_sites[0] || "";
    setAccession(s.uniprot_id);
    setSiteInput(firstSite);
    setQueryMode("protein");
    void runProteinQuery(s.uniprot_id, firstSite, false);
  };

  const termsUrl =
    kinaseRes?.terms_url ||
    proteinRes?.terms_url ||
    presets?.terms_url ||
    "https://alphafold.ebi.ac.uk/terms";

  const activeKinaseMatch = kinaseRes
    ? presets?.kinases.find((k) => k.uniprot_id === kinaseRes.kinase_uniprot)
    : null;

  return (
    <div className="space-y-4">
      {/* Header & Mode Switch */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
              <Activity className="w-4 h-4 text-cyan-400" />
              AlphaFold Kinome Signaling Explorer
            </span>
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold">
              Ser/Thr Only (pSer/pThr)
            </span>
            <a
              href={termsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/35 text-amber-200 hover:text-amber-100 text-[10px] font-semibold"
              title="AlphaFold Kinome predictions are licensed under CC BY-NC 4.0 (non-commercial use only)"
            >
              CC BY-NC 4.0
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setQueryMode("kinase");
                setError(null);
              }}
              className={`px-3 py-1 rounded-md transition ${
                queryMode === "kinase"
                  ? "bg-cyan-500/25 text-cyan-200 border border-cyan-500/45"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              Kinase → Substrates
            </button>
            <button
              type="button"
              onClick={() => {
                setQueryMode("protein");
                setError(null);
              }}
              className={`px-3 py-1 rounded-md transition ${
                queryMode === "protein"
                  ? "bg-emerald-500/25 text-emerald-200 border border-emerald-500/45"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              Protein / Site → Upstream Kinases
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          {queryMode === "kinase"
            ? "Pick a druggable Ser/Thr kinase (or enter any UniProt ID) to inspect its top predicted downstream pSer/pThr substrates and target-engagement biomarkers. Zero local GPU/VRAM required."
            : "Inspect any substrate protein or 1-indexed pSer/pThr site (e.g. MAPT S396, SUPT5H T775) to rank upstream Ser/Thr kinases with calibrated ETD@10 confidence tiers. Tyrosine (pTyr) sites are explicitly excluded."}
        </p>

        {/* Preset Chips */}
        {queryMode === "kinase" && presets && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Druggable Kinases:
            </span>
            {presets.kinases.map((k) => (
              <button
                key={k.uniprot_id}
                type="button"
                disabled={loading}
                onClick={() => handleSelectKinasePreset(k)}
                title={`${k.name} (${k.group}/${k.family} · ${k.therapeutic_area}) — ${k.note}`}
                className={`px-2.5 py-1 rounded-md text-[11px] border transition-colors whitespace-nowrap disabled:opacity-50 ${
                  accession.toUpperCase() === k.uniprot_id
                    ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-100"
                    : "bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200"
                }`}
              >
                <span className="font-semibold">{k.gene}</span>{" "}
                <span className="font-mono text-[10px] text-slate-400">{k.uniprot_id}</span>
              </button>
            ))}
          </div>
        )}

        {queryMode === "protein" && presets && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
              Benchmark Substrates:
            </span>
            {presets.substrates.map((s) => (
              <button
                key={s.uniprot_id}
                type="button"
                disabled={loading}
                onClick={() => handleSelectSubstratePreset(s)}
                title={`${s.name} (${s.biology}) — ${s.note}`}
                className={`px-2.5 py-1 rounded-md text-[11px] border transition-colors whitespace-nowrap disabled:opacity-50 ${
                  accession.toUpperCase() === s.uniprot_id
                    ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-100"
                    : "bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200"
                }`}
              >
                <span className="font-semibold">{s.gene}</span>{" "}
                <span className="font-mono text-[10px] text-slate-400">
                  {s.uniprot_id}
                  {s.example_sites[0] ? ` ${s.example_sites[0]}` : ""}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex flex-wrap items-end gap-2.5 pt-1">
          <div className="space-y-1 min-w-[190px] flex-1 max-w-[260px]">
            <label className="text-[10.5px] font-medium text-slate-400">
              {queryMode === "kinase" ? "Kinase UniProt ID or Gene" : "Substrate UniProt ID or Gene"}
            </label>
            <input
              type="text"
              value={accession}
              onChange={(e) => setAccession(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (queryMode === "kinase") void runKinaseQuery();
                  else void runProteinQuery();
                }
              }}
              placeholder={queryMode === "kinase" ? "P24941 or CDK2" : "P10636 or MAPT"}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-100"
            />
          </div>

          {queryMode === "protein" && (
            <div className="space-y-1 w-36">
              <label className="text-[10.5px] font-medium text-slate-400">
                1-idx S/T Site (opt.)
              </label>
              <input
                type="text"
                value={siteInput}
                onChange={(e) => setSiteInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void runProteinQuery();
                }}
                placeholder="S396 or blank"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200"
              />
            </div>
          )}

          <div className="space-y-1 w-40">
            <label className="text-[10.5px] font-medium text-slate-400">
              Min Confidence Tier
            </label>
            <select
              value={minTier}
              onChange={(e) => setMinTier(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              <option value="very low">Very Low (all)</option>
              <option value="low">Low+</option>
              <option value="medium">Medium+</option>
              <option value="high">High+</option>
              <option value="very high">Very High only</option>
            </select>
          </div>

          {queryMode === "kinase" && (
            <label className="inline-flex items-center gap-1.5 pb-2 px-1 text-[11px] text-slate-300 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={excludeCis}
                onChange={(e) => setExcludeCis(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900 text-cyan-500"
              />
              Exclude cis-auto
            </label>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                if (queryMode === "kinase") void runKinaseQuery();
                else void runProteinQuery();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold whitespace-nowrap disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              {loading ? `Querying... (${formatElapsed(elapsed)})` : "Query AlphaFold Kinome"}
            </button>
            {(kinaseRes || proteinRes) && (
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  if (queryMode === "kinase") void runKinaseQuery(accession, true);
                  else void runProteinQuery(accession, siteInput, true);
                }}
                title="Bypass 24h SQLite cache and refresh from AlphaFold DB"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Empty prompt */}
      {!loading &&
        ((queryMode === "kinase" && !kinaseRes) ||
          (queryMode === "protein" && !proteinRes)) && (
          <div className="bg-[#0d1424] border border-dashed border-slate-700/80 rounded-xl p-6 text-center space-y-2 text-xs text-slate-400">
            <Activity className="w-6 h-6 text-cyan-400/70 mx-auto" />
            <p className="text-slate-200 font-semibold">
              {queryMode === "kinase"
                ? "Select a druggable Ser/Thr kinase preset or click Query AlphaFold Kinome"
                : "Select a benchmark substrate preset or enter a UniProt ID & optional S/T site"}
            </p>
            <p className="max-w-xl mx-auto">
              Uses EMBL-EBI&apos;s public AlphaFold Kinome REST API (cached 24h in SQLite) to map
              kinase-substrate signaling cascades with calibrated ETD@10 confidence tiers.
            </p>
          </div>
        )}

      {/* Kinase → Substrates Result View */}
      {queryMode === "kinase" && kinaseRes && (
        <div className="space-y-3">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-slate-100">
                    {kinaseRes.kinase_gene}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-cyan-200">
                    {kinaseRes.kinase_uniprot}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10.5px]">
                    {kinaseRes.kinase_group} / {kinaseRes.kinase_family}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 text-[10px] capitalize">
                    {kinaseRes.organism}
                  </span>
                  {kinaseRes.cached && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[10px]">
                      SQLite Cached
                    </span>
                  )}
                  {kinaseRes.offline_fallback && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px]">
                      Offline Snapshot
                    </span>
                  )}
                </div>
                {kinaseRes.kinase_description && (
                  <p className="text-[11px] text-slate-400">{kinaseRes.kinase_description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {kinaseRes.docking_pdb_id &&
                  kinaseRes.docking_inhibitor_smiles &&
                  onDockKinase && (
                    <button
                      type="button"
                      onClick={() =>
                        onDockKinase(
                          kinaseRes.docking_pdb_id!,
                          kinaseRes.docking_inhibitor_smiles!,
                          kinaseRes.docking_inhibitor_name || `${kinaseRes.kinase_gene} inhibitor`
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold whitespace-nowrap"
                    >
                      <Box className="w-3.5 h-3.5 shrink-0" />
                      Dock {kinaseRes.docking_inhibitor_name || "Inhibitor"} ({kinaseRes.docking_pdb_id})
                    </button>
                  )}
                <SaveToNotebookButton
                  entryKey={`kinome:k:${kinaseRes.kinase_uniprot}:${kinaseRes.min_tier || "all"}:${kinaseRes.exclude_cis ? 1 : 0}`}
                  buildPayload={() => ({
                    title: `AlphaFold Kinome: ${kinaseRes.kinase_gene} (${kinaseRes.kinase_uniprot}) Substrates`,
                    category: "Docking",
                    status: "active_hypothesis",
                    active_smiles: activeKinaseMatch?.ref_inhibitor_smiles || "",
                    active_name: activeKinaseMatch?.ref_inhibitor_name || kinaseRes.kinase_gene,
                    content: `${kinaseRes.plain_summary}\n\n${kinaseRes.chemist_summary}\n\nTop predicted pSer/pThr substrates:\n${kinaseRes.substrates
                      .slice(0, 8)
                      .map(
                        (s) =>
                          `- ${s.substrate_accession} ${s.site_1idx}: P=${s.prob.toFixed(3)}, ETD@10=${s.etd10.toFixed(2)} (${s.confidence_tier})${s.substrate_description ? ` — ${s.substrate_description}` : ""}`
                      )
                      .join("\n")}\n\nAttribution: ${kinaseRes.license_notice}`,
                    tags: ["alphafold-kinome", "ser-thr", kinaseRes.kinase_gene.toLowerCase()],
                    metrics: kinaseRes.substrates[0]
                      ? [
                          { label: "Top Site", value: `${kinaseRes.substrates[0].substrate_accession} ${kinaseRes.substrates[0].site_1idx}` },
                          { label: "Top P(k,s)", value: kinaseRes.substrates[0].prob.toFixed(3) },
                          { label: "Top ETD@10", value: kinaseRes.substrates[0].etd10.toFixed(2) },
                        ]
                      : [],
                  })}
                />
                {onExplainInAgent && (
                  <button
                    type="button"
                    onClick={() =>
                      onExplainInAgent(
                        `Analyze the AlphaFold Kinome downstream pSer/pThr substrates for ${kinaseRes.kinase_gene} (${kinaseRes.kinase_uniprot}) and suggest which phosphosites make the best pharmacodynamic target-engagement biomarkers when inhibiting this kinase.`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 text-[11px] font-semibold whitespace-nowrap"
                  >
                    <Bot className="w-3.5 h-3.5 shrink-0" />
                    Ask Agent
                  </button>
                )}
              </div>
            </div>

            {/* Dual-Audience Summary */}
            <div className="space-y-1.5 bg-slate-950/70 border border-slate-800 rounded-lg p-3">
              {(audience === "dual" || audience === "plain") && (
                <p className="text-[11.5px] text-slate-200 leading-relaxed">
                  <span className="text-emerald-300 font-semibold mr-1">Plain English:</span>
                  {kinaseRes.plain_summary}
                </p>
              )}
              {(audience === "dual" || audience === "chemist") && (
                <p className="text-[11px] font-mono text-cyan-200/90 leading-relaxed">
                  <span className="text-cyan-400 font-sans font-semibold mr-1">Chemist Detail:</span>
                  {kinaseRes.chemist_summary}
                </p>
              )}
            </div>

            {kinaseRes.warnings.map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-200 text-[11px]"
              >
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                <span>{w}</span>
              </div>
            ))}
          </div>

          {/* Substrate Hits Table */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-950/90 text-[10.5px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3 sticky left-0 bg-slate-950/95">Substrate</th>
                    <th className="py-2.5 px-3">Site</th>
                    <th className="py-2.5 px-3">P(k,s)</th>
                    <th className="py-2.5 px-3">ETD@10 &amp; Tier</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {kinaseRes.substrates.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 px-3 text-center text-slate-400">
                        No predicted pSer/pThr substrates passed the current filters. Try lowering Min Confidence Tier.
                      </td>
                    </tr>
                  ) : (
                    kinaseRes.substrates.map((hit, idx) => (
                      <tr
                        key={`${hit.substrate_accession}-${hit.site_1idx}-${idx}`}
                        className="hover:bg-slate-900/55 transition-colors"
                      >
                        <td className="py-2 px-3 sticky left-0 bg-[#0d1424] font-mono text-slate-100 whitespace-nowrap">
                          {hit.substrate_accession}
                          {hit.is_cis_autophosphorylation && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9px] font-sans text-slate-300">
                              cis-auto
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-emerald-300 whitespace-nowrap">
                          {hit.site_1idx}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap min-w-[120px]">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-slate-100 w-11">
                              {hit.prob.toFixed(3)}
                            </span>
                            <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden max-w-[70px]">
                              <div
                                className="h-full rounded-full bg-cyan-400"
                                style={{ width: `${Math.max(4, Math.min(100, hit.prob * 100))}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className="font-mono text-slate-200 mr-2">
                            {hit.etd10.toFixed(2)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${
                              TIER_BADGE[hit.confidence_tier] || TIER_BADGE.low
                            }`}
                          >
                            {hit.confidence_tier}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-300 max-w-[360px] break-words">
                          {hit.substrate_description || "—"}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              void runProteinQuery(hit.substrate_accession, hit.site_1idx, false)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/45 text-emerald-200 text-[10.5px] font-semibold whitespace-nowrap"
                          >
                            <span>Inspect Site</span>
                            <ArrowRight className="w-3 h-3 shrink-0" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Protein / Site → Upstream Kinases Result View */}
      {queryMode === "protein" && proteinRes && (
        <div className="space-y-3">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-slate-100 font-mono">
                    {proteinRes.uniprot_id}
                    {proteinRes.queried_site ? ` · ${proteinRes.queried_site}` : ""}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 text-[10px] capitalize">
                    {proteinRes.organism}
                  </span>
                  {proteinRes.cached && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[10px]">
                      SQLite Cached
                    </span>
                  )}
                  {proteinRes.offline_fallback && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px]">
                      Offline Snapshot
                    </span>
                  )}
                </div>
                {proteinRes.substrate_description && (
                  <p className="text-[11px] text-slate-400">{proteinRes.substrate_description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <SaveToNotebookButton
                  entryKey={`kinome:p:${proteinRes.uniprot_id}:${proteinRes.queried_site || "all"}`}
                  buildPayload={() => ({
                    title: `AlphaFold Kinome: ${proteinRes.uniprot_id}${proteinRes.queried_site ? ` ${proteinRes.queried_site}` : ""} Upstream Kinases`,
                    category: "Docking",
                    status: "active_hypothesis",
                    content: `${proteinRes.plain_summary}\n\n${proteinRes.chemist_summary}\n\nTop site predictions:\n${proteinRes.sites
                      .slice(0, 6)
                      .map((s) => {
                        const k1 = s.top_kinases[0];
                        return `- ${s.site_1idx} (ETD@10=${s.etd10.toFixed(2)}, ${s.confidence_tier}): top1 ${k1 ? `${k1.kinase_gene} P=${k1.prob.toFixed(3)}` : "n/a"}`;
                      })
                      .join("\n")}\n\nAttribution: ${proteinRes.license_notice}`,
                    tags: ["alphafold-kinome", "upstream-kinase", proteinRes.uniprot_id.toLowerCase()],
                  })}
                />
                {onExplainInAgent && (
                  <button
                    type="button"
                    onClick={() =>
                      onExplainInAgent(
                        `Explain the AlphaFold Kinome upstream Ser/Thr kinase predictions for ${proteinRes.uniprot_id}${proteinRes.queried_site ? ` site ${proteinRes.queried_site}` : ""}, including ETD@10 confidence and top-1 vs top-2 separation.`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 text-[11px] font-semibold whitespace-nowrap"
                  >
                    <Bot className="w-3.5 h-3.5 shrink-0" />
                    Ask Agent
                  </button>
                )}
              </div>
            </div>

            {/* Dual-Audience Summary */}
            <div className="space-y-1.5 bg-slate-950/70 border border-slate-800 rounded-lg p-3">
              {(audience === "dual" || audience === "plain") && (
                <p className="text-[11.5px] text-slate-200 leading-relaxed">
                  <span className="text-emerald-300 font-semibold mr-1">Plain English:</span>
                  {proteinRes.plain_summary}
                </p>
              )}
              {(audience === "dual" || audience === "chemist") && (
                <p className="text-[11px] font-mono text-cyan-200/90 leading-relaxed">
                  <span className="text-cyan-400 font-sans font-semibold mr-1">Chemist Detail:</span>
                  {proteinRes.chemist_summary}
                </p>
              )}
            </div>

            {/* Tier Counts Strip */}
            <div className="flex flex-wrap items-center gap-1.5">
              {TIER_ORDER.map((t) => {
                const count = proteinRes.tier_counts[t] || 0;
                return (
                  <span
                    key={t}
                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${
                      count > 0 ? TIER_BADGE[t] : "bg-slate-950 border-slate-800 text-slate-500"
                    }`}
                  >
                    {t}: {count}
                  </span>
                );
              })}
            </div>

            {proteinRes.warnings.map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-200 text-[11px]"
              >
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                <span>{w}</span>
              </div>
            ))}
          </div>

          {/* Site Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {proteinRes.sites.map((site) => (
              <div
                key={site.site_1idx}
                className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-emerald-300">
                      {site.site_1idx}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      ETD@10: {site.etd10.toFixed(2)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${
                        TIER_BADGE[site.confidence_tier] || TIER_BADGE.low
                      }`}
                    >
                      {site.confidence_tier}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    {site.separation != null && (
                      <span
                        className={`font-mono px-1.5 py-0.5 rounded border ${
                          site.ambiguous_flag
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                            : "bg-slate-900 border-slate-700 text-slate-300"
                        }`}
                      >
                        Δ(p1−p2)={site.separation.toFixed(3)}
                      </span>
                    )}
                    {site.abstention_flag && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-200 font-semibold">
                        Uncertain / Abstain
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  {site.top_kinases.slice(0, 6).map((k) => (
                    <div
                      key={`${site.site_1idx}-${k.kinase_uniprot}`}
                      className="flex items-center gap-2 text-[11px]"
                    >
                      <span className="w-4 text-slate-500 font-mono">#{k.rank_1idx}</span>
                      <button
                        type="button"
                        onClick={() => void runKinaseQuery(k.kinase_uniprot, false)}
                        className="font-semibold text-cyan-300 hover:text-cyan-200 w-20 text-left truncate"
                        title={`Explore downstream substrates of ${k.kinase_gene} (${k.kinase_uniprot})`}
                      >
                        {k.kinase_gene}
                      </button>
                      <span className="text-[10px] text-slate-500 w-24 truncate">
                        {k.kinase_group}/{k.kinase_family}
                      </span>
                      <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{ width: `${Math.max(4, Math.min(100, k.prob * 100))}%` }}
                        />
                      </div>
                      <span className="font-mono text-slate-200 w-12 text-right">
                        {k.prob.toFixed(3)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Attribution Footer */}
      <div className="px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800/80 text-[10.5px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-slate-300">AlphaFold Kinome</strong> (Google DeepMind / EMBL-EBI) ·{" "}
          <span className="text-amber-300/90 font-semibold">CC BY-NC 4.0</span> non-commercial use ·
          Ser/Thr (<code className="text-slate-300">pSer/pThr</code>) only — excludes{" "}
          <code className="text-slate-300">pTyr</code> &amp; mutant sequences.
        </span>
        <a
          href={termsUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 whitespace-nowrap"
        >
          Terms &amp; Calibration
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </div>
  );
};
