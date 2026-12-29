import React, { Suspense, lazy, useEffect, useState } from "react";
import {
  BookMarked,
  BookOpen,
  Brain,
  Clock,
  Database,
  ExternalLink,
  FileUp,
  FlaskConical,
  Globe,
  Newspaper,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { mollabApi } from "../api";
import { AgentMarkdown } from "../components/AgentMarkdown";
import { InfoTooltip } from "../components/InfoTooltip";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { ChemistryPulseTab } from "./literature/ChemistryPulseTab";
import { formatElapsed as formatDuration, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  DeepResearchJobResponse,
  Doc2MolExtractResponse,
  DomainProfileId,
  LiteratureDossierResponse,
  LiteratureRerankItem,
  MemorySearchHit,
  MemorySearchResponse,
} from "../types";
import { SafeSvg } from "../components/SafeSvg";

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

export interface LiteratureHandoff {
  tab: "dossier" | "deep";
  query: string;
  smiles: string;
  name: string;
  autoRun?: boolean;
  seq: number;
}

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile?: DomainProfileId;
  dossierRes: LiteratureDossierResponse | null;
  onDossierResChange: (res: LiteratureDossierResponse | null) => void;
  onExtractInDoc2Mol?: (url: string) => void;
  incomingHandoff?: LiteratureHandoff | null;
  onClearIncomingHandoff?: () => void;
  onOpenProfiler?: (smiles: string, name: string) => void;
  onOpenNotebook?: () => void;
  initialSubTab?: "pulse" | "dossier" | "doc2mol" | "deep";
  doc2molProps?: Doc2MolEmbedProps;
}

interface ResearchPreset {
  label: string;
  query: string;
}

const AGRO_LIT_PRESETS: ResearchPreset[] = [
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
];

const PHARMA_LIT_PRESETS: ResearchPreset[] = [
  {
    label: "CYP3A4 DDI & hERG Liabilities",
    query: '"CYP3A4 drug-drug interaction" OR "hERG QT prolongation" small molecule medicinal chemistry',
  },
  {
    label: "CNS / BBB & P-gp Efflux",
    query: "blood-brain barrier permeability P-gp efflux CNS MPO small molecule",
  },
  {
    label: "Kinase Mutant Resistance",
    query: "kinase inhibitor gatekeeper mutation resistance EGFR T790M OR C797S OR BCR-ABL T315I",
  },
  {
    label: "PROTAC & bRo5 Oral Bioavailability",
    query: "PROTAC beyond rule of 5 oral bioavailability permeability chameleonicity",
  },
];

const AGRO_DEEP_PRESETS: ResearchPreset[] = [
  {
    label: "HPPD Resistance & Safener Landscape",
    query: "HPPD inhibitor herbicide resistance mechanisms, safener induction of CYP/GST, and recent patent landscape",
  },
  {
    label: "SDHI Fungicide Mutant SAR & Patents",
    query: "SDHI fungicide resistance mutations, carboxamide SAR trends, cross-resistance profiles, and competitive patent landscape",
  },
  {
    label: "Soil Persistence & Bee Ecotox Mitigation",
    query: "agrochemical soil DT50 persistence reduction, groundwater leaching risk, and pollinator/bee ecotoxicity mitigation strategies",
  },
];

const PHARMA_DEEP_PRESETS: ResearchPreset[] = [
  {
    label: "KRAS G12C/D Resistance & Patent Landscape",
    query: "KRAS G12C and G12D covalent vs non-covalent inhibitor resistance mechanisms, clinical efficacy, and patent landscape",
  },
  {
    label: "Oral PROTAC Permeability & Linker SAR",
    query: "oral PROTAC beyond rule of 5 permeability, chameleonicity, linker SAR optimization, and clinical PK challenges",
  },
  {
    label: "Selective CNS Kinase / BBB Design Trends",
    query: "CNS-penetrant selective kinase inhibitor design, P-gp efflux minimization, CNS MPO optimization, and recent patents",
  },
];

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

function formatEntityLabel(entityType: string): { label: string; className: string } {
  switch (entityType) {
    case "compound":
      return {
        label: "Compound",
        className: "bg-emerald-500/15 border-emerald-500/35 text-emerald-200",
      };
    case "notebook_entry":
      return {
        label: "Lab Note",
        className: "bg-amber-500/15 border-amber-500/35 text-amber-200",
      };
    case "deep_research":
      return {
        label: "Deep Research",
        className: "bg-violet-500/15 border-violet-500/35 text-violet-200",
      };
    case "doc2mol":
    case "patent_extract":
      return {
        label: "Patent Extract",
        className: "bg-cyan-500/15 border-cyan-500/35 text-cyan-200",
      };
    default:
      return {
        label: entityType.replace(/_/g, " ") || "Record",
        className: "bg-slate-800 border-slate-700 text-slate-200",
      };
  }
}

interface MemoryPanelProps {
  res: MemorySearchResponse | null;
  err: string | null;
  onDismiss: () => void;
  onOpenProfiler?: (smiles: string, name: string) => void;
  onOpenNotebook?: () => void;
}

const WorkspaceMemoryMatchPanel: React.FC<MemoryPanelProps> = ({
  res,
  err,
  onDismiss,
  onOpenProfiler,
  onOpenNotebook,
}) => {
  if (!res && !err) return null;

  if (err) {
    return (
      <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl p-3.5 text-xs flex items-start justify-between gap-3">
        <div className="space-y-1 text-amber-100">
          <div className="font-semibold flex items-center gap-1.5 text-amber-200">
            <Brain className="w-3.5 h-3.5 shrink-0" />
            <span>Semantic Library Match Unavailable</span>
          </div>
          <p className="text-[11px] text-amber-100/85 leading-relaxed">{err}</p>
          <p className="text-[10.5px] text-amber-200/75">
            Tip: Enable local Ollama <code className="font-mono">embeddinggemma-biomed</code> (run{" "}
            <code className="font-mono">ollama pull embeddinggemma-biomed</code>) or configure a Gemini API key in Settings → AI &amp; LLM.
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss memory match error"
          className="p-1 rounded hover:bg-amber-500/20 text-amber-200 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (!res) return null;

  const providerLabel = res.provider === "ollama" ? "Local Ollama" : "Gemini";

  return (
    <div className="bg-[#0d1424] border border-cyan-500/35 rounded-xl p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-200">
            <Brain className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            Matched Workspace Memory ({res.hits.length})
          </span>
          <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] text-slate-300 font-mono">
            {providerLabel} · {res.model}
          </span>
          <span className="text-[10.5px] text-slate-400">
            {res.total_indexed} indexed items
          </span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300"
        >
          <X className="w-3 h-3" />
          Dismiss
        </button>
      </div>

      {res.hits.length === 0 ? (
        <div className="text-slate-400 text-[11px] py-3 text-center">
          No related library compounds or lab notes matched this brief yet. Save compounds to your Library or notes to your Lab Notebook and re-run.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {res.hits.map((hit: MemorySearchHit) => {
            const badge = formatEntityLabel(hit.entity_type);
            const simPct = Math.round((hit.similarity || 0) * 100);
            return (
              <div
                key={`${hit.entity_type}:${hit.entity_id}`}
                className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 flex gap-3 items-start"
              >
                {hit.svg && (
                  <SafeSvg
                    className="mol-svg-dark w-20 h-16 shrink-0 bg-[#0b1426] rounded-lg p-1.5 border border-slate-800 flex items-center justify-center overflow-hidden [&_svg]:w-full [&_svg]:h-full"
                    svg={hit.svg}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold uppercase tracking-wide ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-[10.5px] font-mono text-cyan-300">
                      {simPct}% match
                    </span>
                  </div>
                  <div className="font-semibold text-slate-100 truncate" title={hit.title}>
                    {hit.title}
                  </div>
                  {hit.snippet && (
                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                      {hit.snippet}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {hit.canonical_smiles && onOpenProfiler && (
                      <button
                        type="button"
                        onClick={() => onOpenProfiler(hit.canonical_smiles, hit.title)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold text-[10px] whitespace-nowrap shrink-0"
                      >
                        <FlaskConical className="w-3 h-3 shrink-0" />
                        Open in Profiler
                      </button>
                    )}
                    {hit.entity_type === "notebook_entry" && onOpenNotebook && (
                      <button
                        type="button"
                        onClick={onOpenNotebook}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold text-[10px] whitespace-nowrap shrink-0"
                      >
                        <BookMarked className="w-3 h-3 shrink-0" />
                        Open Notebook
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

export const LiteraturePage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  dossierRes,
  onDossierResChange: setDossierRes,
  onExtractInDoc2Mol,
  incomingHandoff,
  onClearIncomingHandoff,
  onOpenProfiler,
  onOpenNotebook,
  initialSubTab,
  doc2molProps,
}) => {
  const [tab, setTab] = useState<"pulse" | "dossier" | "doc2mol" | "deep">(initialSubTab ?? "pulse");
  const isAgro = domainProfile.startsWith("agro_");
  const litPresets = isAgro ? AGRO_LIT_PRESETS : PHARMA_LIT_PRESETS;
  const deepPresets = isAgro ? AGRO_DEEP_PRESETS : PHARMA_DEEP_PRESETS;
  const effectiveOpenProfiler = onOpenProfiler ?? doc2molProps?.onOpenProfiler;

  useEffect(() => {
    if (initialSubTab) {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Literature Search state (target/topic-first by default)
  const [queryInput, setQueryInput] = useState(dossierRes?.query || "");
  const [crossRefActive, setCrossRefActive] = useState(false);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierErr, setDossierErr] = useState<string | null>(null);
  const [dossierMemoryLoading, setDossierMemoryLoading] = useState(false);
  const [dossierMemoryRes, setDossierMemoryRes] = useState<MemorySearchResponse | null>(null);
  const [dossierMemoryErr, setDossierMemoryErr] = useState<string | null>(null);
  const [rerankFocus, setRerankFocus] = useState("");
  const [rerankLoading, setRerankLoading] = useState(false);
  const [rerankScores, setRerankScores] = useState<Record<string, number>>({});
  const [rerankMeta, setRerankMeta] = useState<{
    query: string;
    provider: string;
    model: string;
  } | null>(null);
  const [rerankSortActive, setRerankSortActive] = useState(false);
  const [rerankErr, setRerankErr] = useState<string | null>(null);

  // Deep Research Agent state (target/topic-first by default)
  const [drQuery, setDrQuery] = useState("");
  const [drMode, setDrMode] = useState<"standard" | "max">("standard");
  const [drCrossRef, setDrCrossRef] = useState(false);
  const [drJobs, setDrJobs] = useState<DeepResearchJobResponse[]>([]);
  const [selectedDrJob, setSelectedDrJob] = useState<DeepResearchJobResponse | null>(null);
  const [drLoading, setDrLoading] = useState(false);
  const [drErr, setDrErr] = useState<string | null>(null);
  const [drMemoryLoading, setDrMemoryLoading] = useState(false);
  const [drMemoryRes, setDrMemoryRes] = useState<MemorySearchResponse | null>(null);
  const [drMemoryErr, setDrMemoryErr] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const dossierElapsed = useElapsedSeconds(dossierLoading);
  const drElapsed = useElapsedSeconds(drLoading);

  const runningDrJob = drJobs.find((j) => !["completed", "failed", "cancelled"].includes(j.status));

  useEffect(() => {
    if (dossierRes?.query) {
      setQueryInput(dossierRes.query);
    }
  }, [dossierRes?.query]);

  useEffect(() => {
    setDrMemoryRes(null);
    setDrMemoryErr(null);
  }, [selectedDrJob?.id]);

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

  const handleBuildDossier = async (
    force = false,
    overrideQuery?: string,
    overrideSmiles?: string | null
  ) => {
    const q = (overrideQuery ?? queryInput).trim();
    if (!q) return;
    setDossierLoading(true);
    setDossierErr(null);
    setDossierMemoryRes(null);
    setDossierMemoryErr(null);
    setRerankScores({});
    setRerankMeta(null);
    setRerankSortActive(false);
    setRerankErr(null);
    try {
      const resolvedSmiles =
        overrideSmiles !== undefined
          ? overrideSmiles || undefined
          : crossRefActive
          ? activeSmiles || undefined
          : undefined;
      const res = await mollabApi.buildLiteratureDossier({
        query: q,
        smiles: resolvedSmiles,
        force,
      });
      setDossierRes(res);
    } catch (e) {
      setDossierErr(e instanceof Error ? e.message : "Literature search failed");
    } finally {
      setDossierLoading(false);
    }
  };

  useEffect(() => {
    if (!incomingHandoff) return;
    setTab(incomingHandoff.tab);
    if (incomingHandoff.tab === "dossier") {
      setQueryInput(incomingHandoff.query);
      setCrossRefActive(true);
      setDossierMemoryRes(null);
      setDossierMemoryErr(null);
      if (incomingHandoff.autoRun) {
        void handleBuildDossier(false, incomingHandoff.query, incomingHandoff.smiles);
      }
    } else if (incomingHandoff.tab === "deep") {
      setDrQuery(incomingHandoff.query);
      setDrCrossRef(true);
    }
    onClearIncomingHandoff?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingHandoff?.seq]);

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
        smiles: drCrossRef && activeSmiles ? activeSmiles : undefined,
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

  const handleMatchDossierMemory = async () => {
    if (!dossierRes) return;
    const semanticQuery = [
      dossierRes.query,
      dossierRes.executive_brief,
      dossierRes.mechanism_and_indications,
      ...(dossierRes.known_class_liabilities || []).slice(0, 4),
    ]
      .filter(Boolean)
      .join(" — ")
      .slice(0, 1400);
    if (!semanticQuery.trim()) return;
    setDossierMemoryLoading(true);
    setDossierMemoryErr(null);
    try {
      const res = await mollabApi.searchMemory({
        query: semanticQuery,
        limit: 6,
        auto_index: true,
        mode: "semantic",
      });
      setDossierMemoryRes(res);
    } catch (e) {
      setDossierMemoryErr(
        e instanceof Error ? e.message : "Could not search workspace semantic memory."
      );
      setDossierMemoryRes(null);
    } finally {
      setDossierMemoryLoading(false);
    }
  };

  const handleMatchDrMemory = async () => {
    if (!selectedDrJob) return;
    const semanticQuery = [
      selectedDrJob.query,
      (selectedDrJob.report_markdown || "").slice(0, 1200),
    ]
      .filter(Boolean)
      .join(" — ");
    if (!semanticQuery.trim()) return;
    setDrMemoryLoading(true);
    setDrMemoryErr(null);
    try {
      const res = await mollabApi.searchMemory({
        query: semanticQuery,
        limit: 6,
        auto_index: true,
        mode: "semantic",
      });
      setDrMemoryRes(res);
    } catch (e) {
      setDrMemoryErr(
        e instanceof Error ? e.message : "Could not search workspace semantic memory."
      );
      setDrMemoryRes(null);
    } finally {
      setDrMemoryLoading(false);
    }
  };

  const handleRerankPapers = async () => {
    if (!dossierRes) return;
    const allPapers: LiteratureRerankItem[] = [
      ...(dossierRes.pubmed_papers || []),
      ...(dossierRes.openalex_works || []),
    ].map((p) => ({
      paper_id: p.paper_id,
      title: p.title,
      venue: p.venue || "",
      authors: p.authors || "",
      year: String(p.year || ""),
    }));
    if (allPapers.length === 0) return;
    const q = rerankFocus.trim() || dossierRes.query;
    setRerankLoading(true);
    setRerankErr(null);
    try {
      const res = await mollabApi.rerankLiterature({
        query: q,
        papers: allPapers,
      });
      const scoreMap: Record<string, number> = {};
      for (const s of res.scores || []) {
        scoreMap[s.paper_id] = s.semantic_score;
      }
      setRerankScores(scoreMap);
      setRerankMeta({
        query: res.query,
        provider: res.provider,
        model: res.model,
      });
      setRerankSortActive(true);
    } catch (e) {
      setRerankErr(
        e instanceof Error ? e.message : "Could not rerank literature papers."
      );
    } finally {
      setRerankLoading(false);
    }
  };

  const displayedPubmed =
    dossierRes && rerankSortActive && rerankMeta
      ? [...dossierRes.pubmed_papers].sort(
          (a, b) => (rerankScores[b.paper_id] ?? -1) - (rerankScores[a.paper_id] ?? -1)
        )
      : dossierRes?.pubmed_papers || [];

  const displayedOpenAlex =
    dossierRes && rerankSortActive && rerankMeta
      ? [...dossierRes.openalex_works].sort(
          (a, b) => (rerankScores[b.paper_id] ?? -1) - (rerankScores[a.paper_id] ?? -1)
        )
      : dossierRes?.openalex_works || [];

  const renderBioFitBadge = (paperId: string) => {
    const score = rerankScores[paperId];
    if (score == null) return null;
    const pct = Math.round(score * 100);
    const tone =
      score >= 0.7
        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
        : score >= 0.5
        ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
        : "bg-slate-800 border-slate-700 text-slate-300";
    return (
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-mono font-semibold whitespace-nowrap shrink-0 ${tone}`}
      >
        {pct}% bio-fit
      </span>
    );
  };

  const buildActiveMoleculeDeepPrompt = () => {
    const label = activeName || activeSmiles;
    return isAgro
      ? `${label} herbicide/agrochemical mode of action, plant phloem/xylem SAR, environmental fate, and patent landscape`
      : `${label} SAR, selectivity liabilities, CYP metabolism, and competitive patent landscape`;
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
            label: "Literature Search",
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
                Target-first PubMed + OpenAlex search &amp; patent SAR extraction
              </span>
            </InfoTooltip>
          )
        }
      />

      {tab === "pulse" ? (
        <ChemistryPulseTab
          onOpenProfiler={effectiveOpenProfiler}
          onExtractInDoc2Mol={(url) => {
            onExtractInDoc2Mol?.(url);
            setTab("doc2mol");
          }}
          onBuildDossier={(q, smi) => {
            setQueryInput(q);
            setCrossRefActive(Boolean(smi));
            setTab("dossier");
            void handleBuildDossier(false, q, smi ?? null);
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
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleBuildDossier(
                      Boolean(
                        dossierRes &&
                          dossierRes.query.trim().toLowerCase() === queryInput.trim().toLowerCase()
                      )
                    );
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <div className="relative flex-1 min-w-[240px]">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={queryInput}
                      onChange={(e) => setQueryInput(e.target.value)}
                      placeholder={
                        isAgro
                          ? "Search target, pathway, resistance mechanism, or active (e.g. HPPD resistance, SDHI SAR, Mesotrione)..."
                          : "Search target, pathway, liability, or drug (e.g. KRAS G12D, EGFR T790M, Ibuprofen)..."
                      }
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={dossierLoading || !queryInput.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    {dossierLoading
                      ? `Querying PubMed & OpenAlex... (${formatDuration(dossierElapsed)})`
                      : "Build Literature Brief"}
                  </button>
                </form>

                {/* Scope Context Bar */}
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Scope:
                  </span>
                  <div
                    role="group"
                    aria-label="Literature search scope"
                    className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setCrossRefActive(false)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition whitespace-nowrap ${
                        !crossRefActive
                          ? "bg-cyan-500/20 border border-cyan-500/45 text-cyan-200"
                          : "border border-transparent text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      Target / Topic Only
                    </button>
                    {activeSmiles && (
                      <button
                        type="button"
                        onClick={() => setCrossRefActive(true)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition whitespace-nowrap ${
                          crossRefActive
                            ? "bg-emerald-500/20 border border-emerald-500/45 text-emerald-200"
                            : "border border-transparent text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        + Cross-Ref Active ({activeName || "Candidate"})
                      </button>
                    )}
                  </div>
                  {activeName && (
                    <button
                      type="button"
                      onClick={() => {
                        setQueryInput(activeName);
                        if (activeSmiles) setCrossRefActive(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-200 font-medium transition whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      Use {activeName} as Query
                    </button>
                  )}
                </div>

                {/* Domain-Aware Quick Research Presets */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    {isAgro ? "Agro Presets:" : "Pharma Presets:"}
                  </span>
                  {litPresets.map((preset) => (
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

                {dossierErr && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                    {dossierErr}
                  </div>
                )}
              </div>
            )}
            {tab === "deep" && (
              <div className="space-y-2.5 pt-1">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleLaunchDeepResearch();
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    value={drQuery}
                    onChange={(e) => setDrQuery(e.target.value)}
                    placeholder={
                      isAgro
                        ? "Autonomous Deep Research brief (e.g. 'HPPD herbicide resistance mechanisms, safener CYP induction & patent landscape')..."
                        : "Autonomous Deep Research brief (e.g. 'KRAS G12C/D covalent vs non-covalent patent landscape & resistance mechanisms')..."
                    }
                    className="flex-1 min-w-[260px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500/60"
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
                    type="submit"
                    disabled={drLoading || !drQuery.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" />
                    {drLoading
                      ? `Launching Agent... (${formatDuration(drElapsed)})`
                      : "Launch Deep Research"}
                  </button>
                </form>

                {/* Scope Context Bar + Timing Pill */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Scope:
                    </span>
                    <div
                      role="group"
                      aria-label="Deep research scope"
                      className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => setDrCrossRef(false)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition whitespace-nowrap ${
                          !drCrossRef
                            ? "bg-violet-500/20 border border-violet-500/45 text-violet-200"
                            : "border border-transparent text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        Target / Topic Only
                      </button>
                      {activeSmiles && (
                        <button
                          type="button"
                          onClick={() => setDrCrossRef(true)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition whitespace-nowrap ${
                            drCrossRef
                              ? "bg-emerald-500/20 border border-emerald-500/45 text-emerald-200"
                              : "border border-transparent text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          + Cross-Ref Active ({activeName || "Candidate"})
                        </button>
                      )}
                    </div>
                    {activeName && (
                      <button
                        type="button"
                        onClick={() => {
                          setDrQuery(buildActiveMoleculeDeepPrompt());
                          if (activeSmiles) setDrCrossRef(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-200 font-medium transition whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3 h-3 shrink-0" />
                        Use {activeName} as Query
                      </button>
                    )}
                  </div>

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

                {/* Domain-Aware Starter Briefs (pre-fill only, never auto-fire) */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    {isAgro ? "Agro Templates:" : "Pharma Templates:"}
                  </span>
                  {deepPresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setDrQuery(preset.query)}
                      className="px-2 py-0.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-violet-200 transition"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {drErr && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                    {drErr}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* LITERATURE SEARCH RESULTS */}
          {tab === "dossier" && dossierRes && (
            <div className="space-y-4">
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h3 className="text-sm font-bold text-slate-100">
                      Translational Literature Brief: {dossierRes.query}
                    </h3>
                    {dossierRes.cached && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300">
                        Cached
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={dossierMemoryLoading}
                      onClick={() => void handleMatchDossierMemory()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold text-[11px] disabled:opacity-50 whitespace-nowrap shrink-0"
                      title="Embed this literature brief and find related compounds or lab notes in your workspace"
                    >
                      <Database className="w-3.5 h-3.5 shrink-0" />
                      {dossierMemoryLoading ? "Matching..." : "Match Against My Library"}
                    </button>
                    <SaveToNotebookButton
                      entryKey={`lit-dossier:${dossierRes.query}:${dossierRes.canonical_smiles || "topic"}`}
                      className="whitespace-nowrap shrink-0"
                      buildPayload={() => {
                        const sections = [
                          dossierRes.executive_brief
                            ? `### Executive Brief\n${dossierRes.executive_brief}`
                            : "",
                          dossierRes.mechanism_and_indications
                            ? `### Mechanism & Indications\n${dossierRes.mechanism_and_indications}`
                            : "",
                          dossierRes.candidate_cross_check
                            ? `### Active Candidate ADMET Cross-Check\n${dossierRes.candidate_cross_check}`
                            : "",
                          dossierRes.known_class_liabilities.length > 0
                            ? `### Known Class Liabilities\n${dossierRes.known_class_liabilities.map((l) => `- ${l}`).join("\n")}`
                            : "",
                          dossierRes.clinical_precedent_highlights.length > 0
                            ? `### Clinical / Field Precedent Highlights\n${dossierRes.clinical_precedent_highlights.map((h) => `- ${h}`).join("\n")}`
                            : "",
                          dossierRes.pubmed_papers.length > 0
                            ? `### Top PubMed References\n${dossierRes.pubmed_papers
                                .slice(0, 6)
                                .map((p) => `- [${p.title}](${p.url}) — ${p.authors} (${p.year})`)
                                .join("\n")}`
                            : "",
                          dossierRes.openalex_works.length > 0
                            ? `### Top OpenAlex References\n${dossierRes.openalex_works
                                .slice(0, 6)
                                .map((w) => `- [${w.title}](${w.url}) — ${w.authors} (${w.year})`)
                                .join("\n")}`
                            : "",
                        ].filter(Boolean);
                        const hasCandidate = Boolean(dossierRes.canonical_smiles);
                        return {
                          title: `Literature Brief: ${dossierRes.query}`,
                          content: sections.join("\n\n"),
                          category: "lab_note",
                          status: "draft",
                          active_smiles: hasCandidate ? dossierRes.canonical_smiles || undefined : undefined,
                          active_name: hasCandidate ? activeName || dossierRes.query : undefined,
                          tags: ["literature-search", isAgro ? "agro" : "pharma"],
                          molecules: hasCandidate
                            ? [
                                {
                                  name: activeName || dossierRes.query,
                                  smiles: dossierRes.canonical_smiles as string,
                                },
                              ]
                            : [],
                        };
                      }}
                    />
                  </div>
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

              <WorkspaceMemoryMatchPanel
                res={dossierMemoryRes}
                err={dossierMemoryErr}
                onDismiss={() => {
                  setDossierMemoryRes(null);
                  setDossierMemoryErr(null);
                }}
                onOpenProfiler={effectiveOpenProfiler}
                onOpenNotebook={onOpenNotebook}
              />

              {dossierRes.pubmed_papers.length + dossierRes.openalex_works.length > 0 && (
                <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-2 text-xs">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRerankPapers();
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <div className="relative flex-1 min-w-[240px]">
                      <Brain className="w-3.5 h-3.5 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={rerankFocus}
                        onChange={(e) => setRerankFocus(e.target.value)}
                        placeholder={`Optional focus angle (defaults to "${dossierRes.query}") — e.g. CYP metabolism, selectivity, resistance...`}
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 text-[11.5px] focus:outline-none focus:border-cyan-500/60"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={rerankLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/45 text-cyan-200 font-semibold text-[11px] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Brain className="w-3.5 h-3.5 shrink-0" />
                      {rerankLoading ? "Reranking..." : "Biomed Rerank Papers"}
                    </button>
                  </form>

                  {rerankMeta && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] font-mono text-cyan-200">
                          {rerankMeta.provider === "ollama" ? "Local Ollama" : "Gemini"} · {rerankMeta.model}
                        </span>
                        <span className="text-[10.5px] text-slate-400 truncate max-w-md" title={rerankMeta.query}>
                          Focus: <strong className="text-slate-200">{rerankMeta.query}</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5">
                          <button
                            type="button"
                            onClick={() => setRerankSortActive(true)}
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium whitespace-nowrap ${
                              rerankSortActive
                                ? "bg-cyan-500/20 border border-cyan-500/45 text-cyan-200"
                                : "border border-transparent text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            Biomed Ranked
                          </button>
                          <button
                            type="button"
                            onClick={() => setRerankSortActive(false)}
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium whitespace-nowrap ${
                              !rerankSortActive
                                ? "bg-slate-800 border border-slate-700 text-slate-100"
                                : "border border-transparent text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            Original Order
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRerankScores({});
                            setRerankMeta(null);
                            setRerankSortActive(false);
                            setRerankErr(null);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300"
                        >
                          <X className="w-3 h-3" />
                          Clear
                        </button>
                      </div>
                    </div>
                  )}

                  {rerankErr && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-100 text-[11px]">
                      <strong className="text-amber-200">Semantic reranking unavailable:</strong> {rerankErr}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                {/* PubMed Papers */}
                <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                    NCBI PubMed ({dossierRes.pubmed_papers.length})
                  </h4>
                  {displayedPubmed.length === 0 ? (
                    <div className="text-slate-500">No PubMed matches found.</div>
                  ) : (
                    displayedPubmed.map((p) => (
                      <div
                        key={p.paper_id}
                        className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={p.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-slate-100 hover:text-cyan-300 inline-flex items-start gap-1 min-w-0"
                          >
                            <span>{p.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                          </a>
                          {renderBioFitBadge(p.paper_id)}
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400">
                          <span>
                            {p.authors} · {p.venue} ({p.year}) ·{" "}
                            <span className="text-cyan-300">{p.paper_id}</span>
                          </span>
                          {onExtractInDoc2Mol && p.url && (
                            <button
                              type="button"
                              onClick={() => {
                                onExtractInDoc2Mol(p.url);
                                setTab("doc2mol");
                              }}
                              className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold text-[10px] whitespace-nowrap shrink-0"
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
                  {displayedOpenAlex.length === 0 ? (
                    <div className="text-slate-500">No OpenAlex matches found.</div>
                  ) : (
                    displayedOpenAlex.map((w) => (
                      <div
                        key={w.paper_id}
                        className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={w.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-slate-100 hover:text-emerald-300 inline-flex items-start gap-1 min-w-0"
                          >
                            <span>{w.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                          </a>
                          {renderBioFitBadge(w.paper_id)}
                        </div>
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
                                className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] whitespace-nowrap shrink-0"
                              >
                                Open-Access PDF
                              </a>
                            )}
                            {onExtractInDoc2Mol && (w.oa_pdf_url || w.url) && (
                              <button
                                type="button"
                                onClick={() => {
                                  onExtractInDoc2Mol(w.oa_pdf_url || w.url);
                                  setTab("doc2mol");
                                }}
                                className="px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold text-[10px] whitespace-nowrap shrink-0"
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
                      <div className="min-w-0">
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
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {selectedDrJob.report_markdown && (
                          <>
                            <button
                              type="button"
                              disabled={drMemoryLoading}
                              onClick={() => void handleMatchDrMemory()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold text-[11px] disabled:opacity-50 whitespace-nowrap shrink-0"
                              title="Embed this Deep Research report and find related compounds or lab notes in your workspace"
                            >
                              <Database className="w-3.5 h-3.5 shrink-0" />
                              {drMemoryLoading ? "Matching..." : "Match Against My Library"}
                            </button>
                            <SaveToNotebookButton
                              entryKey={`deep-research:${selectedDrJob.id}`}
                              className="whitespace-nowrap shrink-0"
                              buildPayload={() => {
                                const citationsMd =
                                  selectedDrJob.citations.length > 0
                                    ? `\n\n### Cited Sources\n${selectedDrJob.citations
                                        .map((c) => `- [${c.title}](${c.uri})`)
                                        .join("\n")}`
                                    : "";
                                return {
                                  title: `Deep Research: ${selectedDrJob.query}`,
                                  content: [
                                    `**Query:** ${selectedDrJob.query}`,
                                    `**Agent Mode:** ${selectedDrJob.agent}`,
                                    "",
                                    selectedDrJob.report_markdown || "",
                                  ].join("\n") + citationsMd,
                                  category: "lab_note",
                                  status: "draft",
                                  tags: ["deep-research", "literature"],
                                };
                              }}
                            />
                          </>
                        )}
                        {!["completed", "failed", "cancelled"].includes(selectedDrJob.status) && (
                          <button
                            type="button"
                            onClick={() => void handlePollNow(selectedDrJob.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 border border-violet-500/40 text-violet-200 font-semibold whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="w-3 h-3 animate-spin" />
                            Poll Now
                          </button>
                        )}
                      </div>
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

                    <WorkspaceMemoryMatchPanel
                      res={drMemoryRes}
                      err={drMemoryErr}
                      onDismiss={() => {
                        setDrMemoryRes(null);
                        setDrMemoryErr(null);
                      }}
                      onOpenProfiler={effectiveOpenProfiler}
                      onOpenNotebook={onOpenNotebook}
                    />

                    {selectedDrJob.citations.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-800 pt-2">
                        <div className="text-[10.5px] font-semibold uppercase text-slate-400">
                          Cited Sources ({selectedDrJob.citations.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedDrJob.citations.map((c, idx) => (
                            <div
                              key={idx}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10.5px] max-w-full"
                            >
                              <a
                                href={c.uri}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 max-w-[240px] truncate"
                                title={c.title}
                              >
                                <span className="truncate">{c.title}</span>
                                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              </a>
                              {onExtractInDoc2Mol && c.uri && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onExtractInDoc2Mol(c.uri);
                                    setTab("doc2mol");
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold text-[9.5px] whitespace-nowrap shrink-0"
                                >
                                  Extract SAR &rarr;
                                </button>
                              )}
                            </div>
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
