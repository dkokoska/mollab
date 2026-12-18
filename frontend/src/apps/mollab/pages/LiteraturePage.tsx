import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  BookOpen,
  Clock,
  ExternalLink,
  FileUp,
  Globe,
  Newspaper,
  RefreshCw,
  Search,
} from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { mollabApi } from "../api";
import { AgentMarkdown } from "../components/AgentMarkdown";
import { InfoTooltip } from "../components/InfoTooltip";
import { ChemistryPulseTab } from "./literature/ChemistryPulseTab";
import { formatElapsed as formatDuration, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  DeepResearchJobResponse,
  Doc2MolExtractResponse,
  DomainProfileId,
  LiteratureDossierResponse,
} from "../types";

const Doc2MolPage = lazy(() =>
  import("./Doc2MolPage").then((m) => ({ default: m.Doc2MolPage }))
);

interface Doc2MolEmbedProps {
  extractRes: Doc2MolExtractResponse | null;
  onExtractResChange: (res: Doc2MolExtractResponse | null) => void;
  incomingUrl?: string | null;
  onClearIncomingUrl?: () => void;
  activeProjectId?: number | "";
  onSendToDiscovery: (opts: {
    excludeExtractionId?: number;
    seedSmiles?: string[];
    qsarExtractionId?: number;
  }) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onSendSeriesToCompare: (items: { name: string; smiles: string }[]) => void;
  onOpenStructureOcr?: (file?: File | null) => void;
  onLibraryChanged: () => void;
}

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile?: DomainProfileId;
  dossierRes: LiteratureDossierResponse | null;
  onDossierResChange: (res: LiteratureDossierResponse | null) => void;
  onExtractInDoc2Mol?: (url: string) => void;
  initialSubTab?: "pulse" | "dossier" | "doc2mol" | "deep";
  doc2molProps?: Doc2MolEmbedProps;
}

function formatLocalTime(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatElapsed(startIso?: string, nowMs = Date.now(), endIso?: string): string {
  if (!startIso) return "";
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : nowMs;
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "";
  const totalSec = Math.floor((end - start) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export const LiteraturePage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  dossierRes,
  onDossierResChange: setDossierRes,
  onExtractInDoc2Mol,
  initialSubTab,
  doc2molProps,
}) => {
  const [tab, setTab] = useState<"pulse" | "dossier" | "doc2mol" | "deep">(initialSubTab ?? "pulse");

  useEffect(() => {
    if (initialSubTab) {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Literature Dossier state
  const [queryInput, setQueryInput] = useState(dossierRes?.query || activeName || "Ibuprofen");
  const [crossRefActive, setCrossRefActive] = useState(true);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierErr, setDossierErr] = useState<string | null>(null);

  // Deep Research Agent state
  const [drQuery, setDrQuery] = useState("");
  const [drMode, setDrMode] = useState<"standard" | "max">("standard");
  const [drCrossRef, setDrCrossRef] = useState(true);
  const [drJobs, setDrJobs] = useState<DeepResearchJobResponse[]>([]);
  const [selectedDrJob, setSelectedDrJob] = useState<DeepResearchJobResponse | null>(null);
  const [drLoading, setDrLoading] = useState(false);
  const [drErr, setDrErr] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const dossierElapsed = useElapsedSeconds(dossierLoading);
  const drElapsed = useElapsedSeconds(drLoading);

  const runningDrJob = drJobs.find((j) => !["completed", "failed", "cancelled"].includes(j.status));

  useEffect(() => {
    if (activeName) {
      setQueryInput(activeName);
      setDrQuery((prev) =>
        prev
          ? prev
          : domainProfile.startsWith("agro_")
          ? `${activeName} herbicide/agrochemical mode of action, plant phloem/xylem SAR, environmental fate, and patent landscape`
          : `${activeName} SAR, selectivity liabilities, CYP metabolism, and competitive patent landscape`
      );
    }
  }, [activeName, domainProfile]);

  useEffect(() => {
    if (dossierRes?.query) {
      setQueryInput(dossierRes.query);
    }
  }, [dossierRes?.query]);

  useEffect(() => {
    if (tab !== "deep") return;
    mollabApi
      .listDeepResearchJobs()
      .then((jobs) => {
        setDrJobs(jobs);
        if (!selectedDrJob && jobs.length > 0) {
          setSelectedDrJob(jobs[0]);
        }
      })
      .catch(() => {
        // non-fatal
      });
  }, [tab, selectedDrJob]);

  useEffect(() => {
    if (tab !== "deep" || !runningDrJob) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [tab, runningDrJob]);

  useEffect(() => {
    if (tab !== "deep" || !selectedDrJob) return;
    if (["completed", "failed", "cancelled"].includes(selectedDrJob.status)) return;
    const timer = setInterval(() => {
      mollabApi
        .pollDeepResearchJob(selectedDrJob.id)
        .then((updated) => {
          setSelectedDrJob(updated);
          setDrJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
        })
        .catch(() => {
          // retry next tick
        });
    }, 6000);
    return () => clearInterval(timer);
  }, [tab, selectedDrJob]);

  const handleLaunchDeepResearch = async () => {
    const q = drQuery.trim();
    if (!q) {
      setDrErr("Enter a research topic first.");
      return;
    }
    setDrLoading(true);
    setDrErr(null);
    try {
      const job = await mollabApi.startDeepResearch({
        query: q,
        smiles: drCrossRef ? activeSmiles : undefined,
        mode: drMode,
      });
      setSelectedDrJob(job);
      setDrJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
    } catch (e) {
      setDrErr(e instanceof Error ? e.message : "Could not start Deep Research job.");
    } finally {
      setDrLoading(false);
    }
  };

  const handlePollNow = async (jobId: number) => {
    try {
      const updated = await mollabApi.pollDeepResearchJob(jobId);
      setSelectedDrJob(updated);
      setDrJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    } catch (e) {
      setDrErr(e instanceof Error ? e.message : "Polling failed");
    }
  };

  const handleBuildDossier = async (force = false, overrideQuery?: string, overrideSmiles?: string) => {
    const q = (overrideQuery ?? queryInput).trim();
    if (!q) return;
    setDossierLoading(true);
    setDossierErr(null);
    try {
      const resolvedSmiles = overrideSmiles ?? (crossRefActive ? activeSmiles : undefined);
      const res = await mollabApi.buildLiteratureDossier({
        query: q,
        smiles: resolvedSmiles,
        force,
      });
      setDossierRes(res);
    } catch (e) {
      setDossierErr(e instanceof Error ? e.message : "Literature dossier lookup failed");
    } finally {
      setDossierLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Alpha-style Top Page Tabs */}
      <PageTabBar
        ariaLabel="Literature and patent research"
        activeId={tab}
        onChange={setTab}
        tabs={[
          {
            id: "pulse",
            label: "Chemistry Pulse",
            icon: <Newspaper className="w-3.5 h-3.5" />,
          },
          {
            id: "dossier",
            label: "Target Dossier",
            icon: <BookOpen className="w-3.5 h-3.5" />,
            badge: dossierRes
              ? (dossierRes.pubmed_papers?.length ?? 0) + (dossierRes.openalex_works?.length ?? 0)
              : null,
          },
          ...(doc2molProps
            ? [
                {
                  id: "doc2mol" as const,
                  label: "Patents & Doc2Mol",
                  icon: <FileUp className="w-3.5 h-3.5" />,
                  badge: doc2molProps.extractRes?.validated_count ?? null,
                },
              ]
            : []),
          {
            id: "deep",
            label: "Deep Research",
            icon: <Globe className="w-3.5 h-3.5" />,
            badge: drJobs.length > 0 ? drJobs.length : null,
            dot: runningDrJob ? "amber" : null,
          },
        ]}
        rightSlot={
          tab === "pulse" ? (
            <InfoTooltip term="chemistry_pulse" showIcon>
              <span className="text-[11px] text-slate-400">
                Curated journals &amp; chem-news with 1-click molecule profiling
              </span>
            </InfoTooltip>
          ) : (
            <InfoTooltip term="literature_dossier" showIcon>
              <span className="text-[11px] text-slate-400">
                PubMed + OpenAlex citations &amp; patent/document SAR extraction
              </span>
            </InfoTooltip>
          )
        }
      />

      {tab === "pulse" ? (
        <ChemistryPulseTab
          onOpenProfiler={doc2molProps?.onOpenProfiler}
          onExtractInDoc2Mol={(url) => {
            onExtractInDoc2Mol?.(url);
            setTab("doc2mol");
          }}
          onBuildDossier={(q, smi) => {
            setQueryInput(q);
            setTab("dossier");
            void handleBuildDossier(false, q, smi);
          }}
        />
      ) : tab === "doc2mol" && doc2molProps ? (
        <Suspense
          fallback={
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
              Loading Patents &amp; Doc2Mol...
            </div>
          }
        >
          <Doc2MolPage {...doc2molProps} />
        </Suspense>
      ) : (
      <>
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        {tab === "dossier" && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Search drug, scaffold, or target (e.g. Ibuprofen, EGFR kinase, KRAS G12D)..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
              </div>
              <button
                type="button"
                disabled={dossierLoading}
                onClick={() =>
                  void handleBuildDossier(
                    Boolean(
                      dossierRes &&
                        dossierRes.query.trim().toLowerCase() === queryInput.trim().toLowerCase()
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50"
              >
                <BookOpen className="w-3.5 h-3.5" />
                {dossierLoading
                  ? `Querying PubMed & OpenAlex... (${formatDuration(dossierElapsed)})`
                  : "Build Literature Dossier"}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                Quick Research Presets:
              </span>
              {[
                {
                  label: "In Vitro → In Planta Translation",
                  query: '"in vitro" "in planta" herbicide translocation OR vacuole OR cuticle OR metabolism',
                },
                {
                  label: "Pro-Herbicide Esters",
                  query: "proherbicide ester hydrolysis carboxylesterase foliar penetration",
                },
                {
                  label: "Plant NTSR Detox (CYP/GST/UGT)",
                  query: "non-target-site resistance herbicide CYP81A GST UGT metabolism",
                },
                {
                  label: "Chloroplast & Vacuolar Ion Trapping",
                  query: "herbicide weak acid phloem chloroplast vacuole ion trapping Kleier Trapp",
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setQueryInput(preset.query)}
                  className="px-2 py-0.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 transition"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={crossRefActive}
                onChange={(e) => setCrossRefActive(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>
                Cross-reference active compound (<strong className="text-emerald-300">{activeName}</strong>) ADMET flags against clinical literature
              </span>
            </label>

            {dossierErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {dossierErr}
              </div>
            )}
          </div>
        )}
        {tab === "deep" && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={drQuery}
                onChange={(e) => setDrQuery(e.target.value)}
                placeholder="Autonomous Deep Research brief (e.g. 'KRAS G12C/D covalent vs non-covalent patent landscape & resistance mechanisms')..."
                className="flex-1 min-w-[260px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              />
              <select
                value={drMode}
                onChange={(e) => setDrMode(e.target.value as "standard" | "max")}
                className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-violet-200"
              >
                <option value="standard">Deep Research (Fast)</option>
                <option value="max">Deep Research Max (Thorough)</option>
              </select>
              <button
                type="button"
                disabled={drLoading}
                onClick={() => void handleLaunchDeepResearch()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
              >
                <Globe className="w-3.5 h-3.5" />
                {drLoading
                  ? `Launching Agent... (${formatDuration(drElapsed)})`
                  : "Launch Deep Research"}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={drCrossRef}
                  onChange={(e) => setDrCrossRef(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>
                  Include active candidate (<strong className="text-emerald-300">{activeName}</strong>) ADMET flags &amp; auto-index finished dossier into Semantic Lab Memory
                </span>
              </label>
              <span className="inline-flex items-center gap-1.5 text-[11px]">
                {runningDrJob ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/40 text-violet-200 font-medium">
                    <Clock className="w-3 h-3 text-violet-300" />
                    Started {formatLocalTime(runningDrJob.created_at)} ({formatElapsed(runningDrJob.created_at, nowMs)} elapsed) · Typically takes 10–15 minutes
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                    <Clock className="w-3 h-3 text-violet-300" />
                    Typically takes 10–15 minutes
                    {selectedDrJob?.created_at
                      ? ` · Last started ${formatLocalTime(selectedDrJob.created_at)}`
                      : ""}
                  </span>
                )}
              </span>
            </div>
            {drErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {drErr}
              </div>
            )}
          </div>
        )}
      </div>

      {/* LITERATURE DOSSIER RESULTS */}
      {tab === "dossier" && dossierRes && (
        <div className="space-y-4">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-100">
                Translational Literature Brief: {dossierRes.query}
              </h3>
              {dossierRes.cached && (
                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                  Cached
                </span>
              )}
            </div>

            {dossierRes.executive_brief && (
              <p className="text-slate-200 leading-relaxed">{dossierRes.executive_brief}</p>
            )}
            {dossierRes.mechanism_and_indications && (
              <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 text-slate-300">
                <strong className="text-cyan-300">Mechanism &amp; Indications: </strong>
                {dossierRes.mechanism_and_indications}
              </div>
            )}
            {dossierRes.candidate_cross_check && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-emerald-100">
                <strong className="text-emerald-300">Active Candidate ADMET Cross-Check: </strong>
                {dossierRes.candidate_cross_check}
              </div>
            )}

            {dossierRes.known_class_liabilities.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {dossierRes.known_class_liabilities.map((liab, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px]"
                  >
                    {liab}
                  </span>
                ))}
              </div>
            )}

            {dossierRes.clinical_precedent_highlights.length > 0 && (
              <ul className="list-disc list-inside space-y-1 text-slate-300">
                {dossierRes.clinical_precedent_highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            )}

            {dossierRes.warnings.length > 0 && (
              <div className="text-[11px] text-amber-300">{dossierRes.warnings.join(" | ")}</div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            {/* PubMed Papers */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                NCBI PubMed ({dossierRes.pubmed_papers.length})
              </h4>
              {dossierRes.pubmed_papers.length === 0 ? (
                <div className="text-slate-500">No PubMed matches found.</div>
              ) : (
                dossierRes.pubmed_papers.map((p) => (
                  <div
                    key={p.paper_id}
                    className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 space-y-1"
                  >
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-slate-100 hover:text-cyan-300 inline-flex items-start gap-1"
                    >
                      <span>{p.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                    </a>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
                      <span>
                        {p.authors} · {p.venue} ({p.year}) · <span className="text-cyan-300">{p.paper_id}</span>
                      </span>
                      {onExtractInDoc2Mol && p.url && (
                        <button
                          type="button"
                          onClick={() => onExtractInDoc2Mol(p.url)}
                          className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold text-[10px]"
                        >
                          Extract SAR &rarr;
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* OpenAlex Works */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                OpenAlex High-Impact Literature ({dossierRes.openalex_works.length})
              </h4>
              {dossierRes.openalex_works.length === 0 ? (
                <div className="text-slate-500">No OpenAlex matches found.</div>
              ) : (
                dossierRes.openalex_works.map((w) => (
                  <div
                    key={w.paper_id}
                    className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 space-y-1"
                  >
                    <a
                      href={w.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-slate-100 hover:text-emerald-300 inline-flex items-start gap-1"
                    >
                      <span>{w.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                    </a>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
                      <span>
                        {w.authors} · {w.venue} ({w.year})
                        {w.cited_by_count != null ? ` · ${w.cited_by_count} citations` : ""}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {w.oa_pdf_url && (
                          <a
                            href={w.oa_pdf_url}
                            target="_blank"
                            rel="noreferrer"
                            className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px]"
                          >
                            Open-Access PDF
                          </a>
                        )}
                        {onExtractInDoc2Mol && (w.oa_pdf_url || w.url) && (
                          <button
                            type="button"
                            onClick={() => onExtractInDoc2Mol(w.oa_pdf_url || w.url)}
                            className="px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold text-[10px]"
                          >
                            Extract SAR &rarr;
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* DEEP RESEARCH AGENT RESULTS */}
      {tab === "deep" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-4 bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-slate-200 uppercase text-[11px] tracking-wider">
                Research Jobs ({drJobs.length})
              </h3>
              <button
                type="button"
                onClick={() => void mollabApi.listDeepResearchJobs().then(setDrJobs).catch(() => {})}
                className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
            {drJobs.length === 0 ? (
              <div className="text-slate-500 py-4 text-center">
                No Deep Research jobs yet. Launch one above to run background multi-source literature &amp; patent synthesis.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[520px] overflow-y-auto">
                {drJobs.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setSelectedDrJob(j)}
                    className={`w-full text-left p-2.5 rounded-lg border transition ${
                      selectedDrJob?.id === j.id
                        ? "bg-violet-500/15 border-violet-500/50 text-slate-100"
                        : "bg-slate-900/70 border-slate-800 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <div className="font-semibold truncate">{j.query}</div>
                    <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                      <span
                        className={`px-1.5 py-0.5 rounded uppercase font-semibold ${
                          j.status === "completed"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : j.status === "failed"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-amber-500/20 text-amber-200"
                        }`}
                      >
                        {j.status}
                      </span>
                      <span>#{j.id} · {j.agent.includes("max") ? "Max" : "Standard"}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            {selectedDrJob ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-100">{selectedDrJob.query}</h3>
                    <div className="text-[10.5px] text-slate-400">
                      Agent: {selectedDrJob.agent} · Status:{" "}
                      <strong className="text-violet-300">{selectedDrJob.status}</strong>
                      {selectedDrJob.created_at && (
                        <>
                          {" "}· Started {formatLocalTime(selectedDrJob.created_at)}
                          {!["completed", "failed", "cancelled"].includes(selectedDrJob.status) &&
                            ` (${formatElapsed(selectedDrJob.created_at, nowMs)} elapsed)`}
                        </>
                      )}
                    </div>
                  </div>
                  {!["completed", "failed", "cancelled"].includes(selectedDrJob.status) && (
                    <button
                      type="button"
                      onClick={() => void handlePollNow(selectedDrJob.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-500/40 text-violet-200 font-semibold"
                    >
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      Poll Now
                    </button>
                  )}
                </div>

                {selectedDrJob.error && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                    {selectedDrJob.error}
                  </div>
                )}

                {selectedDrJob.thinking_summaries.length > 0 && (
                  <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-2.5 space-y-1">
                    <div className="text-[10px] font-semibold uppercase text-violet-300">
                      Agent Reasoning Steps
                    </div>
                    {selectedDrJob.thinking_summaries.map((t, idx) => (
                      <div key={idx} className="text-[11px] text-slate-400">
                        • {t}
                      </div>
                    ))}
                  </div>
                )}

                {selectedDrJob.report_markdown ? (
                  <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-4 max-h-[560px] overflow-y-auto">
                    <AgentMarkdown content={selectedDrJob.report_markdown} />
                  </div>
                ) : (
                  <div className="text-slate-400 py-8 text-center">
                    Deep Research agent is autonomously searching &amp; reading sources (typically takes 10–15 minutes). Auto-polling every 6 seconds...
                  </div>
                )}

                {selectedDrJob.citations.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-800 pt-2">
                    <div className="text-[10.5px] font-semibold uppercase text-slate-400">
                      Cited Sources ({selectedDrJob.citations.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedDrJob.citations.map((c, idx) => (
                        <a
                          key={idx}
                          href={c.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-cyan-300 text-[10.5px] max-w-xs truncate"
                        >
                          <span className="truncate">{c.title}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-slate-500 py-10 text-center">
                Select or launch a Deep Research job to view its cited report here.
              </div>
            )}
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
