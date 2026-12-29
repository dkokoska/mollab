import type { DomainProfileId, WorkingSetItem } from "./types";

export const COMPOUND_TABS = new Set([
  "mollab_spectra",
  "mollab_physorg",
  "mollab_reactions",
  "mollab_bench",
  "mollab_profiler",
  "mollab_docking",
  "mollab_pbpk",
  "mollab_compare",
  "mollab_leadlab",
  "mollab_agent",
]);

export const TOP_PILL_BASE =
  "inline-flex items-center gap-1 h-8 px-2 rounded-lg border text-[11px] font-medium leading-none transition whitespace-nowrap";
export const TOP_PILL_IDLE =
  "bg-slate-900/90 hover:bg-slate-800/90 border-slate-700/80 hover:border-slate-600 text-slate-200 hover:text-white";
export const TOP_PILL_ACTIVE = "bg-slate-800 border-cyan-500/55 text-white";
export const TOP_CONTEXT_IDLE =
  "bg-transparent hover:bg-slate-800/75 border-transparent hover:border-slate-700/70 text-slate-300 hover:text-white";

export const LENS_DESCRIPTIONS: Record<DomainProfileId, string> = {
  agro_herbicide: "Weed control · Plant cuticle/phloem uptake, bee & soil fate",
  agro_fungicide: "Fungal control · Foliar/xylem delivery, aquatic & soil fate",
  agro_insecticide: "Pest control · Pollinator/bee safety, aquatic & neuro cut-offs",
  pharma: "Human medicine · Oral Lipinski rules, BBB & liver/heart PBPK",
  pharma_cns: "CNS / BBB · Pfizer CNS MPO, low P-gp efflux & AChE/MAO-B docking",
  pharma_oncology: "Oncology / bRo5 · Kinase/HDAC/PARP space & clinical mutant resistance",
};

export const WORKSPACE_SECTION_LABELS: Record<string, string> = {
  mollab_home: "Workspace Home",
  mollab_learn: "Learning Center",
  mollab_literature: "Literature & Patents",
  mollab_discovery: "Wide-Net Hit Discovery",
  mollab_qsar: "QSAR & ML Models",
  mollab_library: "Library & Datasets",
  mollab_notebook: "Lab Notebook",
};

export const WORKSPACE_STORAGE_KEY = "mollab_workspace_v1";

export interface PersistedWorkspaceState {
  activeSmiles?: string;
  activeName?: string;
  domainProfile?: DomainProfileId;
  domainProfileExplicit?: boolean;
  activeProjectId?: number | "";
  recentCompounds?: { name: string; smiles: string }[];
  workingSet?: WorkingSetItem[];
}

export function loadWorkspaceState(): PersistedWorkspaceState {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
