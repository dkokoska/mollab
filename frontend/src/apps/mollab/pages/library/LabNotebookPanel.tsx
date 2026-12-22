import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookMarked,
  Bot,
  Box,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  FlaskConical,
  Layers,
  Orbit,
  Pin,
  Plus,
  Printer,
  Scale,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Waves,
  X,
  Zap,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../../api";
import { AgentMarkdown } from "../../components/AgentMarkdown";
import { exportEntriesToMarkdown, openPrintableNotebookReport } from "./notebookExport";
import type {
  NotebookEntryRecord,
  NotebookMetricItem,
  NotebookMoleculeAttachment,
  NotebookStatus,
  ProjectRecord,
} from "../../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  activeProjectId?: number | "";
  projects?: ProjectRecord[];
  workingSet?: { name: string; smiles: string }[];
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenDocking?: (smiles: string, name: string) => void;
  onOpenTranslation?: (smiles: string, name: string) => void;
  onOpenSpectra?: (smiles: string, name: string) => void;
  onOpenPhysOrg?: (smiles: string, name: string) => void;
  onOpenReactions?: (smiles: string, name: string) => void;
  onOpenBench?: (smiles: string, name: string) => void;
  onExplainInAgent?: (prompt: string, smiles?: string, name?: string) => void;
}

const STATUS_META: Record<
  NotebookStatus,
  { label: string; shortLabel: string; style: string; dot: string }
> = {
  draft: {
    label: "Draft",
    shortLabel: "Draft",
    style: "bg-slate-800/80 border-slate-700 text-slate-300",
    dot: "bg-slate-400",
  },
  active_hypothesis: {
    label: "Active Hypothesis",
    shortLabel: "Hypothesis",
    style: "bg-cyan-500/15 border-cyan-500/40 text-cyan-200",
    dot: "bg-cyan-400",
  },
  validated: {
    label: "Validated",
    shortLabel: "Validated",
    style: "bg-emerald-500/15 border-emerald-500/40 text-emerald-200",
    dot: "bg-emerald-400",
  },
  refuted: {
    label: "Refuted",
    shortLabel: "Refuted",
    style: "bg-rose-500/15 border-rose-500/40 text-rose-200",
    dot: "bg-rose-400",
  },
  decision: {
    label: "Decision",
    shortLabel: "Decision",
    style: "bg-amber-500/15 border-amber-500/45 text-amber-200",
    dot: "bg-amber-400",
  },
};

const CATEGORY_META: Record<string, { label: string; style: string }> = {
  agent_answer: {
    label: "Agent Brief",
    style: "bg-emerald-500/10 border-emerald-500/35 text-emerald-300",
  },
  lab_note: {
    label: "Lab Note",
    style: "bg-sky-500/10 border-sky-500/35 text-sky-300",
  },
  hypothesis: {
    label: "Hypothesis",
    style: "bg-violet-500/10 border-violet-500/35 text-violet-300",
  },
};

const METRIC_TONE_CLASS: Record<string, string> = {
  emerald: "border-emerald-500/35 bg-emerald-950/25 text-emerald-200",
  amber: "border-amber-500/35 bg-amber-950/25 text-amber-200",
  rose: "border-rose-500/35 bg-rose-950/25 text-rose-200",
  cyan: "border-cyan-500/35 bg-cyan-950/25 text-cyan-200",
  slate: "border-slate-700 bg-slate-900/80 text-slate-100",
};

interface NoteTemplate {
  id: string;
  label: string;
  category: "lab_note" | "hypothesis" | "agent_answer";
  status: NotebookStatus;
  titlePrefix: string;
  tags: string[];
  body: string;
}

const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: "blank",
    label: "Blank Lab Note",
    category: "lab_note",
    status: "draft",
    titlePrefix: "Lab Note",
    tags: [],
    body: "## Observation\n\n\n## Interpretation\n\n\n## Next Steps\n- [ ] ",
  },
  {
    id: "sar_decision",
    label: "SAR Decision Brief",
    category: "hypothesis",
    status: "active_hypothesis",
    titlePrefix: "SAR Decision Brief",
    tags: ["sar", "design"],
    body: "## Design Hypothesis\n- **Target Liability / Opportunity:** \n- **Structural Change:** \n\n## Analog Comparison\n| Analog | Key Change | Expected Impact | Go / No-Go |\n|---|---|---|---|\n| Parent | Baseline | Reference | Benchmark |\n| Analog A | | | |\n\n## Decision & Synthesis Priority\n- [ ] Confirm ADMET / Safety gate in Profiler\n- [ ] Check synthetic accessibility",
  },
  {
    id: "docking_tsr",
    label: "Docking & TSR Analysis",
    category: "lab_note",
    status: "active_hypothesis",
    titlePrefix: "Pocket & TSR Pose Audit",
    tags: ["docking", "tsr"],
    body: "## Target Pocket & Binding Mode\n- **Receptor / PDB:** \n- **Metal / Catalytic Anchor:** \n- **Conformational Strain:** \n\n## Field Resistance (TSR ΔΔG) Check\n- **Critical Pocket Contacts:** \n- **Mutant Resilience Verdict:** \n\n## Action Items\n- [ ] Compare relaxed analog series in Batch Compare",
  },
  {
    id: "translation_audit",
    label: "In Vitro → Planta Audit",
    category: "hypothesis",
    status: "active_hypothesis",
    titlePrefix: "Enzyme-to-Plant Gap Audit",
    tags: ["translation", "biokinetics"],
    body: "## Gap Symptom\n- **Enzyme pIC50 vs. Whole-Plant pED50:** \n- **Primary Bottleneck:** \n\n## 6-Barrier Diagnosis\n1. Cuticle penetration / logKow balance:\n2. Subcellular trapping (vacuole vs. chloroplast stroma):\n3. Rapid CYP/GST metabolic detoxification:\n\n## Remediation Plan\n- [ ] Evaluate pro-ester / adjuvant / metabolic blocker",
  },
  {
    id: "qsar_wetlab",
    label: "QSAR & Wet-Lab Loop",
    category: "lab_note",
    status: "validated",
    titlePrefix: "QSAR Calibration & Residual Review",
    tags: ["qsar", "wet-lab"],
    body: "## Model Validation Snapshot\n- **Endpoint & Sample Size (n):** \n- **Random CV vs. Murcko Scaffold CV:** \n- **Top Feature Drivers:** \n\n## Residual Outliers & Domain Gaps\n- \n\n## Retraining Plan\n- [ ] Ingest next plate batch and verify applicability domain",
  },
  {
    id: "reaction_procedure",
    label: "Reaction Procedure & Mechanism",
    category: "lab_note",
    status: "active_hypothesis",
    titlePrefix: "Synthesis Procedure & Atom Economy",
    tags: ["reactions", "synthesis"],
    body: "## Reaction Scheme\n- **Nucleophile / Reactant A:** \n- **Electrophile / Reactant B:** \n- **Reagents & Conditions:** \n\n## Reactivity & Green Chemistry\n- **Atom Economy (%):** \n- **Fukui / Functional Group Notes:** \n- **Byproduct / Selectivity Watch:** \n\n## Workup & Purification\n- [ ] Confirm product structure in Spectra & save to Project Library",
  },
  {
    id: "analytical_confirm",
    label: "Analytical Spectra & Purity Confirmation",
    category: "lab_note",
    status: "validated",
    titlePrefix: "Spectral & HPLC Purity Confirmation",
    tags: ["spectra", "analytical", "qc"],
    body: "## Identity Verification\n- **Exact Mass & MS Envelope ([M+H]+ / M+2):** \n- **Diagnostic IR Stretches (cm⁻¹):** \n- **¹H / ¹³C NMR Confirmations:** \n\n## Chromatographic Purity\n- **HPLC / GC Method:** \n- **Major Peak Area % & Resolution (Rs):** \n\n## QC Sign-Off\n- [ ] Attach purity % & cosine match onto Library compound card",
  },
  {
    id: "bench_assay_fit",
    label: "Bench Calibration & Assay Fit",
    category: "lab_note",
    status: "validated",
    titlePrefix: "Bench Equilibria & Nonlinear Fit",
    tags: ["bench", "equilibria", "assay"],
    body: "## Assay Setup\n- **Assay Type (Titration / Calibration / 4PL IC50 / Kinetics):** \n- **Buffer & pH Conditions:** \n\n## Fitted Parameters\n- **R² / Goodness of Fit:** \n- **LOD / LOQ or Fitted IC50 / Km / pKa:** \n\n## Next Bench Run\n- [ ] Write verified endpoint back to Project Library experimental record",
  },
  {
    id: "kinome_signaling",
    label: "AlphaFold Kinome Signaling",
    category: "hypothesis",
    status: "active_hypothesis",
    titlePrefix: "Kinome Signaling & Biomarker Audit",
    tags: ["kinome", "biomarker", "ser-thr"],
    body: "## Target Ser/Thr Kinase\n- **Gene / UniProt ID:** \n- **Group / Family:** \n- **Scope Check:** Confirmed Ser/Thr (`pSer/pThr`) only — non-`pTyr` (CC BY-NC 4.0)\n\n## Candidate Downstream Biomarkers\n| Substrate | Site | P(k,s) | ETD@10 & Tier | cis-auto? |\n|---|---|---|---|---|\n| | | | | |\n\n## Abstention & Ambiguity Review\n- **Low / Very Low tier flags:** \n- **Δ(p1−p2) < 0.10 shared-regulation sites:** \n\n## Follow-Up\n- [ ] Dock reference inhibitor in matched crystal PDB pocket",
  },
  {
    id: "gis_field_trial",
    label: "GIS Field Trial Decision",
    category: "lab_note",
    status: "active_hypothesis",
    titlePrefix: "Multi-Site GIS Field Trial Audit",
    tags: ["gis", "field-trial", "leaching"],
    body: "## Trial Scope\n- **Active Compound:** \n- **Stations / Plots Evaluated:** 8 global benchmark stations / custom CSV or GeoJSON\n- **Buffer Strip Width (m):** 5 m\n\n## Go / Caution / Stop Breakdown\n| Site | Soil Texture / pH | Q10 DT50 (d) | Max Leaching Depth | Verdict |\n|---|---|---|---|---|\n| | | | | |\n\n## Key Drivers & Mitigation\n- **Cold-soil carryover / TFA breakthrough / slope runoff:** \n- [ ] Re-test with wider vegetative buffer strip or rate adjustment",
  },
  {
    id: "adme_bench_assay",
    label: "ADME Bench Assay & PBPK Handoff",
    category: "lab_note",
    status: "validated",
    titlePrefix: "ADME Bench Assay & PBPK Override",
    tags: ["bench", "adme", "pbpk"],
    body: "## Assay Conditions\n- **Assay (Microsomal CLint / Caco-2 / MDCK-MDR1 / PAMPA / RED fup):** \n- **Species / Protein Conc / Dilution Factor:** \n\n## Measured Parameters\n- **t½ / CLint (µL/min/mg) / Eh:** \n- **Papp A→B / Efflux Ratio / P-gp Flag:** \n- **RED fup / Recovery QC (%):** \n\n## Closed-Loop Handoff\n- [ ] Saved to Project Library experimental record\n- [ ] Pushed to Human 8-Organ PBPK overrides & compared vs. ADMET-AI priors",
  },
  {
    id: "oecd_env_fate_assay",
    label: "OECD Env-Fate Kinetics & Isotherm",
    category: "lab_note",
    status: "validated",
    titlePrefix: "OECD 307/106/111 Env-Fate Study",
    tags: ["bench", "oecd", "env-fate"],
    body: "## Study Guideline\n- **OECD Guideline (307 Soil DT50 / 106 Batch Koc / 111 Hydrolysis):** \n- **Soil OC % / Temp / pH Conditions:** \n\n## Fitted Endpoints\n- **Recommended FOCUS Model (SFO / FOMC / DFOP) & χ² Error %:** \n- **DT50 / DT90 (d):** \n- **Freundlich Kf / 1/n / log Koc (vs. RDKit Pred):** \n\n## Regulatory & GIS Follow-Up\n- [ ] Anchored into Profiler Soil/Water Fate\n- [ ] Stress-tested across 8 benchmark sites on GIS Field Trial Map",
  },
];

export const LabNotebookPanel: React.FC<Props> = ({
  activeSmiles,
  activeName,
  activeProjectId,
  projects = [],
  workingSet = [],
  onOpenProfiler,
  onOpenDocking,
  onOpenTranslation,
  onOpenSpectra,
  onOpenPhysOrg,
  onOpenReactions,
  onOpenBench,
  onExplainInAgent,
}) => {
  const [entries, setEntries] = useState<NotebookEntryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Filters
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"keyword" | "semantic">("keyword");
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticScores, setSemanticScores] = useState<Record<number, number>>({});
  const [semanticMeta, setSemanticMeta] = useState<{
    provider: string;
    model: string;
    query: string;
    totalIndexed: number;
    matchCount: number;
  } | null>(null);
  const [semanticErr, setSemanticErr] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | NotebookStatus | "pinned">("all");
  const [projectFilter, setProjectFilter] = useState<number | "all">(() =>
    typeof activeProjectId === "number" ? activeProjectId : "all"
  );
  const prevActiveProjectRef = useRef<number | "" | undefined>(activeProjectId);

  useEffect(() => {
    if (prevActiveProjectRef.current === activeProjectId) return;
    prevActiveProjectRef.current = activeProjectId;
    setProjectFilter(typeof activeProjectId === "number" ? activeProjectId : "all");
  }, [activeProjectId]);

  // Selection & reader controls
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const newMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Inline editor state (runs inside right canvas — no modal!)
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftCategory, setDraftCategory] = useState<"lab_note" | "agent_answer" | "hypothesis">("lab_note");
  const [draftStatus, setDraftStatus] = useState<NotebookStatus>("draft");
  const [draftProjectId, setDraftProjectId] = useState<number | "">("");
  const [draftTags, setDraftTags] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftMolecules, setDraftMolecules] = useState<NotebookMoleculeAttachment[]>([]);
  const [draftMetrics, setDraftMetrics] = useState<NotebookMetricItem[]>([]);
  const [newMolSmiles, setNewMolSmiles] = useState("");
  const [newMolName, setNewMolName] = useState("");
  const [newMolRole, setNewMolRole] = useState<"Lead" | "Parent" | "Analog" | "Reference">("Analog");
  const [newMetricLabel, setNewMetricLabel] = useState("");
  const [newMetricValue, setNewMetricValue] = useState("");
  const [newMetricTone, setNewMetricTone] = useState<"emerald" | "amber" | "rose" | "cyan" | "slate">("cyan");
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!newMenuOpen && !exportMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (newMenuOpen && newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNewMenuOpen(false);
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [newMenuOpen, exportMenuOpen]);

  const projectNameById = useMemo(() => {
    const map: Record<number, string> = {};
    for (const p of projects) map[p.id] = p.name;
    return map;
  }, [projects]);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const list = await mollabApi.listNotebookEntries({
        q: searchMode === "keyword" ? query.trim() || undefined : undefined,
        status: statusFilter === "all" || statusFilter === "pinned" ? undefined : statusFilter,
        project_id: projectFilter === "all" ? undefined : projectFilter,
        pinned_only: statusFilter === "pinned",
        limit: 200,
      });
      setEntries(list);
      setSelectedId((prev) => {
        if (prev != null && list.some((x) => x.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load lab notebook entries");
    } finally {
      setLoading(false);
    }
  }, [query, searchMode, statusFilter, projectFilter]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const runSemanticNotebookSearch = async (customQuery?: string, displayLabel?: string) => {
    const q = (customQuery ?? query).trim();
    if (!q) {
      setSemanticErr("Enter a concept, target, liability, or question to search semantically.");
      return;
    }
    setSearchMode("semantic");
    if (displayLabel !== undefined) setQuery(displayLabel);
    setSemanticLoading(true);
    setSemanticErr(null);
    try {
      const res = await mollabApi.searchMemory({
        query: q,
        limit: 25,
        auto_index: true,
        mode: "semantic",
        entity_types: ["notebook_entry"],
        project_id: projectFilter === "all" ? null : projectFilter,
      });
      const scoreMap: Record<number, number> = {};
      let topId: number | null = null;
      for (const hit of res.hits || []) {
        const nid = Number(hit.entity_id);
        if (!Number.isNaN(nid)) {
          scoreMap[nid] = hit.similarity;
          if (topId === null) topId = nid;
        }
      }
      setSemanticScores(scoreMap);
      setSemanticMeta({
        provider: res.provider || "gemini",
        model: res.model,
        query: displayLabel ?? q,
        totalIndexed: res.total_indexed,
        matchCount: Object.keys(scoreMap).length,
      });
      if (topId !== null) {
        setIsEditing(false);
        setSelectedId(topId);
      }
    } catch (e) {
      setSemanticErr(
        e instanceof Error ? e.message : "Semantic notebook search failed."
      );
      setSemanticMeta(null);
      setSemanticScores({});
    } finally {
      setSemanticLoading(false);
    }
  };

  const clearSemanticSearch = () => {
    setSemanticScores({});
    setSemanticMeta(null);
    setSemanticErr(null);
  };

  const displayedEntries = useMemo(() => {
    if (searchMode === "semantic" && semanticMeta) {
      return [...entries]
        .filter((e) => semanticScores[e.id] != null)
        .sort((a, b) => (semanticScores[b.id] ?? 0) - (semanticScores[a.id] ?? 0));
    }
    return entries;
  }, [entries, searchMode, semanticMeta, semanticScores]);

  const selectedEntry = useMemo(
    () => displayedEntries.find((e) => e.id === selectedId) ?? displayedEntries[0] ?? null,
    [displayedEntries, selectedId]
  );

  const startNewEntry = (tpl: NoteTemplate = NOTE_TEMPLATES[0]) => {
    setNewMenuOpen(false);
    setEditingId(null);
    setDraftTitle(
      activeName
        ? `${activeName} — ${tpl.titlePrefix}`
        : tpl.titlePrefix
    );
    setDraftCategory(tpl.category);
    setDraftStatus(tpl.status);
    setDraftProjectId(
      projectFilter !== "all"
        ? projectFilter
        : typeof activeProjectId === "number"
        ? activeProjectId
        : ""
    );
    setDraftTags(tpl.tags.join(", "));
    setDraftContent(tpl.body);
    setDraftMolecules(
      activeSmiles.trim()
        ? [{ smiles: activeSmiles.trim(), name: activeName || activeSmiles.trim().slice(0, 24), role: "Lead" }]
        : []
    );
    setDraftMetrics([]);
    setPreviewMode(false);
    setIsEditing(true);
  };

  const startEditEntry = (entry: NotebookEntryRecord) => {
    setEditingId(entry.id);
    setDraftTitle(entry.title);
    setDraftCategory(
      entry.category === "agent_answer" || entry.category === "hypothesis"
        ? entry.category
        : "lab_note"
    );
    const st = (entry.status || "draft") as NotebookStatus;
    setDraftStatus(STATUS_META[st] ? st : "draft");
    setDraftProjectId(entry.project_id ?? "");
    setDraftTags(entry.tags.join(", "));
    setDraftContent(entry.content);
    setDraftMolecules(entry.molecules || []);
    setDraftMetrics(entry.metrics || []);
    setPreviewMode(false);
    setIsEditing(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() || !draftContent.trim() || saving) return;
    setSaving(true);
    setErr(null);
    const parsedTags = draftTags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanProjId = draftProjectId === "" ? null : Number(draftProjectId);
    const leadMol = draftMolecules[0];
    try {
      if (editingId != null) {
        const updated = await mollabApi.updateNotebookEntry(editingId, {
          title: draftTitle.trim(),
          content: draftContent.trim(),
          category: draftCategory,
          status: draftStatus,
          project_id: cleanProjId,
          tags: parsedTags,
          molecules: draftMolecules,
          metrics: draftMetrics,
          active_smiles: leadMol?.canonical_smiles || leadMol?.smiles || "",
          active_name: leadMol?.name || "",
        });
        setEntries((prev) => prev.map((x) => (x.id === editingId ? updated : x)));
        setSelectedId(updated.id);
      } else {
        const created = await mollabApi.createNotebookEntry({
          title: draftTitle.trim(),
          content: draftContent.trim(),
          category: draftCategory,
          status: draftStatus,
          project_id: cleanProjId,
          tags: parsedTags,
          molecules: draftMolecules,
          metrics: draftMetrics,
          active_smiles: leadMol?.canonical_smiles || leadMol?.smiles || "",
          active_name: leadMol?.name || "",
        });
        setEntries((prev) => [created, ...prev]);
        setSelectedId(created.id);
      }
      setIsEditing(false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not save notebook entry");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatusChange = async (entry: NotebookEntryRecord, nextStatus: NotebookStatus) => {
    try {
      const updated = await mollabApi.updateNotebookEntry(entry.id, { status: nextStatus });
      setEntries((prev) => prev.map((x) => (x.id === entry.id ? updated : x)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update status");
    }
  };

  const handleTogglePin = async (entry: NotebookEntryRecord) => {
    try {
      const updated = await mollabApi.updateNotebookEntry(entry.id, { pinned: !entry.pinned });
      setEntries((prev) =>
        prev
          .map((x) => (x.id === entry.id ? updated : x))
          .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update pin state");
    }
  };

  const handleDeleteEntry = async (entry: NotebookEntryRecord) => {
    try {
      await mollabApi.deleteNotebookEntry(entry.id);
      setEntries((prev) => {
        const next = prev.filter((x) => x.id !== entry.id);
        if (selectedId === entry.id) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
      if (editingId === entry.id) {
        setIsEditing(false);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not delete entry");
    }
  };

  const handleCopyMarkdown = (entry: NotebookEntryRecord) => {
    const md = `# ${entry.title}\n\n${entry.content}`;
    void navigator.clipboard?.writeText(md);
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1500);
  };

  const handleSynthesizeProjectBrief = () => {
    if (!onExplainInAgent || entries.length === 0) return;
    const sample = entries.slice(0, 10);
    const digest = sample
      .map((e, i) => {
        const mols = (e.molecules || []).map((m) => `${m.name || m.smiles} (${m.smiles})`).join(", ");
        const kpis = (e.metrics || []).map((k) => `${k.label}: ${k.value}`).join("; ");
        return `${i + 1}. [${STATUS_META[(e.status || "draft") as NotebookStatus]?.label || e.status}] ${e.title}${
          mols ? `\n   Molecules: ${mols}` : ""
        }${kpis ? `\n   Metrics: ${kpis}` : ""}\n   Summary: ${e.content.replace(/\s+/g, " ").slice(0, 260)}`;
      })
      .join("\n\n");
    const scopeLabel = projectFilter === "all" ? "Active Notebook Scope" : projectNameById[projectFilter] || "Selected Project";
    onExplainInAgent(
      `Synthesize these ${sample.length} Lab Notebook entries from "${scopeLabel}" into a concise computational chemistry executive decision brief: 1) Confirmed findings & validated hypotheses, 2) Key open risks/refuted paths, 3) Recommended next synthesis or simulation experiments.\n\n${digest}`,
      selectedEntry?.molecules?.[0]?.canonical_smiles || selectedEntry?.active_smiles || activeSmiles,
      selectedEntry?.molecules?.[0]?.name || selectedEntry?.active_name || activeName
    );
  };

  const addDraftMolecule = (smiles: string, name: string, role: "Lead" | "Parent" | "Analog" | "Reference") => {
    const s = smiles.trim();
    if (!s) return;
    setDraftMolecules((prev) => {
      if (prev.some((m) => (m.canonical_smiles || m.smiles) === s && (m.role || "Lead") === role)) {
        return prev;
      }
      return [...prev, { smiles: s, name: name.trim() || s.slice(0, 24), role }].slice(0, 8);
    });
  };

  const activeBookTitle =
    projectFilter === "all"
      ? "MolLab Computational Chemistry Lab Notebook"
      : `${projectNameById[projectFilter] || `Project #${projectFilter}`} — Lab Notebook`;

  return (
    <div className="space-y-3 text-xs">
      {/* Compact Workspace Filter & Action Toolbar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Search + Mode Toggle + Project Filter */}
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchMode === "semantic") {
                  void runSemanticNotebookSearch();
                }
              }}
              className="flex items-center gap-1.5 flex-1 min-w-[220px] max-w-xl"
            >
              <div className="relative flex-1 min-w-[160px]">
                {searchMode === "semantic" ? (
                  <Brain className="w-3.5 h-3.5 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                ) : (
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                )}
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    searchMode === "semantic"
                      ? "Semantic search by concept, mechanism, liability, or target (press Enter)..."
                      : "Search notes, SMILES, compound names, or tags..."
                  }
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
                />
              </div>
              {searchMode === "semantic" && (
                <button
                  type="submit"
                  disabled={semanticLoading || !query.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold text-[11px] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Brain className="w-3.5 h-3.5 shrink-0" />
                  <span>{semanticLoading ? "Searching..." : "Search"}</span>
                </button>
              )}
            </form>

            {!IS_STANDALONE && (
              <div
                role="group"
                aria-label="Notebook search mode"
                className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSearchMode("keyword");
                    clearSemanticSearch();
                  }}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-medium transition whitespace-nowrap ${
                    searchMode === "keyword"
                      ? "bg-amber-500/20 border border-amber-500/45 text-amber-200"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Keyword
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode("semantic")}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-medium transition whitespace-nowrap ${
                    searchMode === "semantic"
                      ? "bg-cyan-500/20 border border-cyan-500/45 text-cyan-200"
                      : "border border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Brain className="w-3 h-3 shrink-0" />
                  Biomed Semantic
                </button>
              </div>
            )}

            {projects.length > 0 && (
              <select
                value={projectFilter}
                onChange={(e) => {
                  const nextProj = e.target.value === "all" ? "all" : Number(e.target.value);
                  setProjectFilter(nextProj);
                  clearSemanticSearch();
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 text-[11px]"
              >
                <option value="all">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Right: Templates + Synthesize Brief + Export Book */}
          <div className="flex flex-wrap items-center gap-2">
            {onExplainInAgent && (
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={handleSynthesizeProjectBrief}
                title="Pre-fill Mini Agent Drawer with visible notes to synthesize a project brief"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-500/15 border border-slate-700 hover:border-emerald-500/45 text-emerald-200 text-[11px] font-semibold disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Synthesize Brief</span>
              </button>
            )}

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                disabled={entries.length === 0}
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5 text-cyan-300" />
                <span>Export Book</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 mt-1 w-52 rounded-xl bg-[#0d1424] border border-slate-700 shadow-xl py-1 z-30">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      exportEntriesToMarkdown(entries, activeBookTitle, projectNameById);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-slate-800/80 flex items-center gap-2 text-slate-200"
                  >
                    <FileText className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Markdown Book (.md)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      openPrintableNotebookReport(entries, activeBookTitle, projectNameById);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-slate-800/80 flex items-center gap-2 text-slate-200"
                  >
                    <Printer className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Print / PDF Lab Report</span>
                  </button>
                </div>
              )}
            </div>

            <div className="relative" ref={newMenuRef}>
              <div className="inline-flex rounded-lg overflow-hidden border border-amber-400/50">
                <button
                  type="button"
                  onClick={() => startNewEntry(NOTE_TEMPLATES[0])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Entry</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewMenuOpen((v) => !v)}
                  title="Choose a computational chemistry template"
                  className="px-1.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 border-l border-amber-600/40"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>
              {newMenuOpen && (
                <div className="absolute right-0 mt-1 w-56 rounded-xl bg-[#0d1424] border border-slate-700 shadow-xl py-1 z-30">
                  <div className="px-3 py-1 text-[9.5px] uppercase tracking-wider text-slate-500 font-semibold">
                    Chemistry Templates
                  </div>
                  {NOTE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => startNewEntry(tpl)}
                      className="w-full px-3 py-2 text-left hover:bg-slate-800/80 flex items-center justify-between gap-2 text-slate-200"
                    >
                      <span>{tpl.label}</span>
                      <span className="text-[9.5px] text-slate-400">
                        {STATUS_META[tpl.status].shortLabel}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "All Entries" },
                { id: "active_hypothesis", label: "Active Hypothesis" },
                { id: "validated", label: "Validated" },
                { id: "decision", label: "Decision" },
                { id: "draft", label: "Draft" },
                { id: "refuted", label: "Refuted" },
                { id: "pinned", label: "Pinned" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-medium transition-colors ${
                  statusFilter === f.id
                    ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="text-[10.5px] text-slate-500">
            {loading || semanticLoading
              ? "Loading..."
              : `${displayedEntries.length} ${displayedEntries.length === 1 ? "entry" : "entries"}`}
          </span>
        </div>

        {searchMode === "semantic" && semanticMeta && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-[11px]">
            <div className="flex flex-wrap items-center gap-2 text-cyan-100">
              <span className="px-2 py-0.5 rounded-full bg-slate-950 border border-slate-700 text-[10px] font-mono text-cyan-200">
                {semanticMeta.provider === "ollama" ? "Local Ollama" : "Gemini"} · {semanticMeta.model}
              </span>
              <span>
                Ranked <strong>{semanticMeta.matchCount}</strong> matching notes for{" "}
                <strong className="text-white">&ldquo;{semanticMeta.query}&rdquo;</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={clearSemanticSearch}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300"
            >
              <X className="w-3 h-3" />
              Clear
            </button>
          </div>
        )}

        {searchMode === "semantic" && semanticErr && (
          <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-100 text-[11px]">
            <strong className="text-amber-200">Biomed semantic search unavailable:</strong> {semanticErr}
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/40 text-rose-200">
            {err}
          </div>
        )}
      </div>

      {/* Split Master–Detail Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Entry Rail */}
        <div className="lg:col-span-4 space-y-2 max-h-[760px] overflow-y-auto pr-1">
          {!loading && displayedEntries.length === 0 ? (
            <div className="bg-[#0d1424] border border-dashed border-slate-800 rounded-xl p-6 text-center space-y-2">
              <BookMarked className="w-6 h-6 text-amber-400/70 mx-auto" />
              <div className="font-semibold text-slate-200">No entries match your filters</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Start a structured note from a chemistry template or capture findings from Profiler, Docking, Translation, Field Lab, QSAR, or Ask Agent.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {projectFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setProjectFilter("all")}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-semibold text-[11px]"
                  >
                    Show All Projects
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => startNewEntry(NOTE_TEMPLATES[1])}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold text-[11px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Start SAR Decision Brief
                </button>
              </div>
            </div>
          ) : (
            displayedEntries.map((entry) => {
              const isSelected = !isEditing && selectedEntry?.id === entry.id;
              const stKey = ((entry.status || "draft") in STATUS_META
                ? entry.status
                : "draft") as NotebookStatus;
              const st = STATUS_META[stKey];
              const leadMol = entry.molecules?.[0];
              const molCount = entry.molecules?.length ?? 0;

              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setSelectedId(entry.id);
                    setPromptOpen(false);
                  }}
                  className={`w-full text-left rounded-xl border p-2.5 transition flex gap-2.5 items-start ${
                    isSelected
                      ? "bg-emerald-950/20 border-emerald-500/50 shadow-sm"
                      : "bg-[#0d1424] border-slate-800 hover:border-slate-700"
                  }`}
                >
                  {/* Mini dark-canvas structure thumbnail */}
                  {leadMol?.svg ? (
                    <div
                      className="mol-svg-dark w-[58px] h-[42px] shrink-0 rounded-lg border border-slate-800 overflow-hidden flex items-center justify-center p-0.5"
                      dangerouslySetInnerHTML={{ __html: leadMol.svg }}
                    />
                  ) : (
                    <div className="w-[58px] h-[42px] shrink-0 rounded-lg border border-slate-800 bg-[#0b1426] flex items-center justify-center text-slate-600">
                      <BookMarked className="w-4 h-4" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-semibold text-slate-100 leading-snug line-clamp-2">
                        {entry.title}
                      </span>
                      {entry.pinned && (
                        <Pin className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[9.5px]">
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded border font-semibold ${st.style}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                        {st.shortLabel}
                      </span>
                      {searchMode === "semantic" && semanticScores[entry.id] != null && (
                        <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-mono font-semibold">
                          {Math.round(semanticScores[entry.id] * 100)}% bio
                        </span>
                      )}
                      {molCount > 1 && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-700 text-cyan-300 font-mono">
                          {molCount} mols
                        </span>
                      )}
                      {entry.metrics?.length > 0 && (
                        <span className="text-slate-400 font-mono truncate max-w-[110px]">
                          {entry.metrics[0].label}: {entry.metrics[0].value}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[9.5px] text-slate-500">
                      <span className="truncate">
                        {entry.project_id != null && projectNameById[entry.project_id]
                          ? projectNameById[entry.project_id]
                          : CATEGORY_META[entry.category]?.label || entry.category}
                      </span>
                      <span>{entry.updated_at.slice(0, 10)}</span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail Reading / Inline Authoring Canvas */}
        <div className="lg:col-span-8">
          {isEditing ? (
            <form
              onSubmit={handleSaveEntry}
              className="bg-[#0d1424] border border-amber-500/40 rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="font-bold text-sm text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-amber-400" />
                  <span>{editingId != null ? "Edit Notebook Entry" : "New Computational Lab Note"}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {editingId == null && (
                    <div className="flex flex-wrap items-center gap-1 mr-2">
                      {NOTE_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => startNewEntry(tpl)}
                          className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-slate-300"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px]"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-6 space-y-1">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Entry Title
                  </label>
                  <input
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="Concise experiment or decision title..."
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </div>
                <div className="md:col-span-3 space-y-1">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Scientific Status
                  </label>
                  <select
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value as NotebookStatus)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                  >
                    {Object.entries(STATUS_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3 space-y-1">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Category
                  </label>
                  <select
                    value={draftCategory}
                    onChange={(e) =>
                      setDraftCategory(e.target.value as "lab_note" | "agent_answer" | "hypothesis")
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                  >
                    <option value="lab_note">Lab Note</option>
                    <option value="hypothesis">Hypothesis</option>
                    <option value="agent_answer">Agent Brief</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-4 space-y-1">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Campaign / Project
                  </label>
                  <select
                    value={draftProjectId}
                    onChange={(e) =>
                      setDraftProjectId(e.target.value === "" ? "" : Number(e.target.value))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                  >
                    <option value="">Unassigned / General</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-8 space-y-1">
                  <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={draftTags}
                    onChange={(e) => setDraftTags(e.target.value)}
                    placeholder="hppd, sar, selectivity, pH-trapping..."
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </div>
              </div>

              {/* Linked Molecules Attachment Strip */}
              <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-cyan-300">
                    Linked Molecules ({draftMolecules.length}/8)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeSmiles.trim() && (
                      <button
                        type="button"
                        onClick={() => addDraftMolecule(activeSmiles, activeName, "Lead")}
                        className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold"
                      >
                        + Active ({activeName || "Molecule"})
                      </button>
                    )}
                    {workingSet.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          for (const w of workingSet.slice(0, 6)) {
                            addDraftMolecule(w.smiles, w.name, "Analog");
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10.5px] font-semibold"
                      >
                        <Layers className="w-3 h-3" />
                        + Compare Tray ({workingSet.length})
                      </button>
                    )}
                  </div>
                </div>

                {draftMolecules.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draftMolecules.map((m, idx) => (
                      <div
                        key={`${m.smiles}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10.5px]"
                      >
                        <select
                          value={m.role || "Lead"}
                          onChange={(e) =>
                            setDraftMolecules((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, role: e.target.value } : x))
                            )
                          }
                          className="bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-[10px] text-cyan-200"
                        >
                          <option value="Lead">Lead</option>
                          <option value="Parent">Parent</option>
                          <option value="Analog">Analog</option>
                          <option value="Reference">Reference</option>
                        </select>
                        <span className="font-semibold text-slate-100 max-w-[140px] truncate">
                          {m.name || m.smiles}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftMolecules((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-rose-300"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <select
                    value={newMolRole}
                    onChange={(e) =>
                      setNewMolRole(e.target.value as "Lead" | "Parent" | "Analog" | "Reference")
                    }
                    className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10.5px] text-slate-200"
                  >
                    <option value="Lead">Lead</option>
                    <option value="Parent">Parent</option>
                    <option value="Analog">Analog</option>
                    <option value="Reference">Reference</option>
                  </select>
                  <input
                    type="text"
                    value={newMolName}
                    onChange={(e) => setNewMolName(e.target.value)}
                    placeholder="Label (e.g. Analog 4b)"
                    className="w-36 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10.5px] text-slate-100"
                  />
                  <input
                    type="text"
                    value={newMolSmiles}
                    onChange={(e) => setNewMolSmiles(e.target.value)}
                    placeholder="Paste SMILES to attach + auto-compute RDKit snapshot..."
                    className="flex-1 min-w-[180px] px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      addDraftMolecule(newMolSmiles, newMolName, newMolRole);
                      setNewMolSmiles("");
                      setNewMolName("");
                    }}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10.5px] text-slate-100 font-semibold"
                  >
                    Attach
                  </button>
                </div>
              </div>

              {/* Key Metrics Snapshot Editor */}
              <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-amber-300">
                  Key Metrics Snapshot ({draftMetrics.length}/8)
                </div>
                {draftMetrics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draftMetrics.map((m, idx) => (
                      <span
                        key={`${m.label}-${idx}`}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10.5px] ${
                          METRIC_TONE_CLASS[m.tone || "slate"] || METRIC_TONE_CLASS.slate
                        }`}
                      >
                        <span className="opacity-75">{m.label}:</span>
                        <strong>{m.value}</strong>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftMetrics((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="hover:text-rose-300"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={newMetricLabel}
                    onChange={(e) => setNewMetricLabel(e.target.value)}
                    placeholder="Metric (e.g. Vina ΔG)"
                    className="w-36 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10.5px] text-slate-100"
                  />
                  <input
                    type="text"
                    value={newMetricValue}
                    onChange={(e) => setNewMetricValue(e.target.value)}
                    placeholder="Value (e.g. -9.4 kcal/mol)"
                    className="flex-1 min-w-[140px] px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10.5px] text-slate-100"
                  />
                  <select
                    value={newMetricTone}
                    onChange={(e) =>
                      setNewMetricTone(e.target.value as "emerald" | "amber" | "rose" | "cyan" | "slate")
                    }
                    className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-[10.5px] text-slate-200"
                  >
                    <option value="cyan">Cyan</option>
                    <option value="emerald">Green (Go)</option>
                    <option value="amber">Amber (Watch)</option>
                    <option value="rose">Rose (Risk)</option>
                    <option value="slate">Neutral</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newMetricLabel.trim() || !newMetricValue.trim()) return;
                      setDraftMetrics((prev) =>
                        [
                          ...prev,
                          {
                            label: newMetricLabel.trim(),
                            value: newMetricValue.trim(),
                            tone: newMetricTone,
                          },
                        ].slice(0, 8)
                      );
                      setNewMetricLabel("");
                      setNewMetricValue("");
                    }}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10.5px] text-slate-100 font-semibold"
                  >
                    + Add KPI
                  </button>
                </div>
              </div>

              {/* Write / Live Preview Markdown Editor */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Markdown Lab Entry
                  </label>
                  <button
                    type="button"
                    onClick={() => setPreviewMode((v) => !v)}
                    className="inline-flex items-center gap-1 text-[10.5px] text-cyan-300 hover:text-cyan-200 font-semibold"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {previewMode ? "Back to Write" : "Live Preview"}
                  </button>
                </div>
                {previewMode ? (
                  <div className="min-h-[260px] max-h-[460px] overflow-y-auto p-4 rounded-xl bg-slate-950 border border-slate-800">
                    <AgentMarkdown content={draftContent || "*Nothing drafted yet.*"} />
                  </div>
                ) : (
                  <textarea
                    required
                    rows={12}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    placeholder="Write structured computational observations, tables, SMILES comparisons, or next hypotheses..."
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 font-mono text-[11.5px] leading-relaxed"
                  />
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] disabled:opacity-50"
                >
                  {saving ? "Saving..." : editingId != null ? "Save Changes" : "Create Entry"}
                </button>
              </div>
            </form>
          ) : selectedEntry ? (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-5 space-y-4">
              {/* Document Header */}
              <div className="space-y-2.5 pb-3 border-b border-slate-800">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="text-base font-bold text-white leading-snug">
                    {selectedEntry.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!IS_STANDALONE && (
                      <button
                        type="button"
                        disabled={semanticLoading}
                        onClick={() =>
                          void runSemanticNotebookSearch(
                            `${selectedEntry.title}\n${selectedEntry.content.slice(0, 900)}`,
                            selectedEntry.title
                          )
                        }
                        title="Find semantically related Lab Notebook entries using your active biomedical embedding model"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <Brain className="w-3.5 h-3.5 shrink-0" />
                        <span>Find Similar</span>
                      </button>
                    )}
                    {onExplainInAgent && (
                      <button
                        type="button"
                        onClick={() => {
                          const leadMol = selectedEntry.molecules?.[0];
                          onExplainInAgent(
                            `Review this Lab Notebook entry ("${selectedEntry.title}") and suggest concrete next steps or risks:\n\n${selectedEntry.content.slice(0, 1400)}`,
                            leadMol?.canonical_smiles || selectedEntry.active_smiles || activeSmiles,
                            leadMol?.name || selectedEntry.active_name || activeName
                          );
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold"
                      >
                        <Bot className="w-3.5 h-3.5" />
                        Ask Agent
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEditEntry(selectedEntry)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(selectedEntry)}
                      title={selectedEntry.pinned ? "Unpin" : "Pin to top"}
                      className={`p-1.5 rounded-lg border ${
                        selectedEntry.pinned
                          ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
                          : "bg-slate-900 border-slate-700 text-slate-400 hover:text-amber-300"
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportEntriesToMarkdown([selectedEntry], selectedEntry.title, projectNameById)
                      }
                      title="Export entry as Markdown (.md)"
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openPrintableNotebookReport([selectedEntry], selectedEntry.title, projectNameById)
                      }
                      title="Print / Save PDF Lab Report"
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyMarkdown(selectedEntry)}
                      title="Copy Markdown"
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
                    >
                      {copiedId === selectedEntry.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteEntry(selectedEntry)}
                      title="Delete entry"
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline Status Switcher & Badges */}
                <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                  <select
                    aria-label="Scientific status"
                    value={
                      (selectedEntry.status || "draft") in STATUS_META
                        ? selectedEntry.status
                        : "draft"
                    }
                    onChange={(e) =>
                      void handleQuickStatusChange(selectedEntry, e.target.value as NotebookStatus)
                    }
                    className={`px-2 py-0.5 rounded-lg border font-semibold cursor-pointer ${
                      STATUS_META[((selectedEntry.status || "draft") in STATUS_META
                        ? selectedEntry.status
                        : "draft") as NotebookStatus].style
                    }`}
                  >
                    {Object.entries(STATUS_META).map(([k, v]) => (
                      <option key={k} value={k} className="bg-slate-950 text-slate-100">
                        {v.label}
                      </option>
                    ))}
                  </select>

                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      CATEGORY_META[selectedEntry.category]?.style ||
                      "bg-slate-800 border-slate-700 text-slate-300"
                    }`}
                  >
                    {CATEGORY_META[selectedEntry.category]?.label || selectedEntry.category}
                  </span>

                  {selectedEntry.project_id != null && projectNameById[selectedEntry.project_id] && (
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200">
                      {projectNameById[selectedEntry.project_id]}
                    </span>
                  )}

                  {selectedEntry.model && (
                    <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-400 font-mono">
                      {selectedEntry.model}
                    </span>
                  )}

                  <span className="text-slate-500 ml-auto">
                    Updated {selectedEntry.updated_at.slice(0, 16).replace("T", " ")} UTC
                  </span>
                </div>

                {selectedEntry.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <Tag className="w-3 h-3 text-slate-500" />
                    {selectedEntry.tags.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Key Metrics Snapshot Strip */}
              {selectedEntry.metrics && selectedEntry.metrics.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {selectedEntry.metrics.map((m, idx) => (
                    <div
                      key={`${m.label}-${idx}`}
                      className={`rounded-xl border px-3 py-2 ${
                        METRIC_TONE_CLASS[m.tone || "slate"] || METRIC_TONE_CLASS.slate
                      }`}
                    >
                      <div className="text-[9.5px] uppercase tracking-wider opacity-75">
                        {m.label}
                      </div>
                      <div className="text-xs font-bold tabular-nums mt-0.5 truncate" title={m.value}>
                        {m.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Linked Molecules Dark-Canvas Strip */}
              {selectedEntry.molecules && selectedEntry.molecules.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {selectedEntry.molecules.map((mol, idx) => {
                    const targetSmiles = mol.canonical_smiles || mol.smiles;
                    const targetName = mol.name || targetSmiles.slice(0, 20);
                    return (
                      <div
                        key={`${targetSmiles}-${idx}`}
                        className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[9.5px] font-semibold">
                            {mol.role || "Lead"}
                          </span>
                          <span className="font-semibold text-slate-100 truncate" title={targetName}>
                            {targetName}
                          </span>
                        </div>
                        {mol.svg && (
                          <div
                            className="mol-svg-dark h-[92px] rounded-lg border border-slate-800/80 overflow-hidden flex items-center justify-center p-1"
                            dangerouslySetInnerHTML={{ __html: mol.svg }}
                          />
                        )}
                        <div className="text-[10px] font-mono text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5">
                          {mol.mw != null && <span>MW {mol.mw}</span>}
                          {mol.clogp != null && <span>cLogP {mol.clogp}</span>}
                          {mol.tpsa != null && <span>TPSA {mol.tpsa}</span>}
                          {mol.qed != null && <span>QED {mol.qed}</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => onOpenProfiler(targetSmiles, targetName)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[10px] font-semibold"
                          >
                            <FlaskConical className="w-2.5 h-2.5" />
                            Profiler
                          </button>
                          {onOpenDocking && (
                            <button
                              type="button"
                              onClick={() => onOpenDocking(targetSmiles, targetName)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[10px] font-semibold"
                            >
                              <Box className="w-2.5 h-2.5" />
                              Dock
                            </button>
                          )}
                          {onOpenTranslation && (
                            <button
                              type="button"
                              onClick={() => onOpenTranslation(targetSmiles, targetName)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <span>Planta</span>
                              <ArrowRight className="w-2.5 h-2.5" />
                            </button>
                          )}
                          {onOpenSpectra && (
                            <button
                              type="button"
                              onClick={() => onOpenSpectra(targetSmiles, targetName)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-cyan-500/15 border border-slate-700 text-cyan-200 text-[10px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <Waves className="w-2.5 h-2.5 shrink-0" />
                              <span>Spectra</span>
                            </button>
                          )}
                          {onOpenPhysOrg && (
                            <button
                              type="button"
                              onClick={() => onOpenPhysOrg(targetSmiles, targetName)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-violet-500/15 border border-slate-700 text-violet-200 text-[10px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <Orbit className="w-2.5 h-2.5 shrink-0" />
                              <span>3D Lab</span>
                            </button>
                          )}
                          {onOpenReactions && (
                            <button
                              type="button"
                              onClick={() => onOpenReactions(targetSmiles, targetName)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-amber-500/15 border border-slate-700 text-amber-200 text-[10px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <Zap className="w-2.5 h-2.5 shrink-0" />
                              <span>React</span>
                            </button>
                          )}
                          {onOpenBench && (
                            <button
                              type="button"
                              onClick={() => onOpenBench(targetSmiles, targetName)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-sky-500/15 border border-slate-700 text-sky-200 text-[10px] font-semibold whitespace-nowrap shrink-0"
                            >
                              <Scale className="w-2.5 h-2.5 shrink-0" />
                              <span>Bench</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Original Agent Prompt */}
              {selectedEntry.prompt && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setPromptOpen((v) => !v)}
                    className="w-full px-3 py-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-400 hover:text-slate-200"
                  >
                    {promptOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    Original Question / Prompt
                  </button>
                  {promptOpen && (
                    <div className="px-3 pb-2.5 text-[11px] text-slate-300 border-t border-slate-800/70 pt-2">
                      {selectedEntry.prompt}
                    </div>
                  )}
                </div>
              )}

              {/* Markdown Body */}
              <div className="pt-1">
                <AgentMarkdown content={selectedEntry.content} />
              </div>
            </div>
          ) : (
            <div className="bg-[#0d1424] border border-dashed border-slate-800 rounded-xl p-10 text-center space-y-3">
              <BookMarked className="w-8 h-8 text-amber-400/70 mx-auto" />
              <div className="text-sm font-semibold text-slate-100">
                Select an entry on the left or start a new computational note
              </div>
              <p className="text-[11.5px] text-slate-400 max-w-md mx-auto leading-relaxed">
                Every entry can attach multiple molecules with auto-computed dark-canvas 2D snapshots, frozen KPI metrics, scientific hypothesis statuses, and export cleanly to Markdown or PDF.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {NOTE_TEMPLATES.slice(1, 5).map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => startNewEntry(tpl)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
