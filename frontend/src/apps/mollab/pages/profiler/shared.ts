export type StoryLensId = "envelope" | "quantum" | "mechanism" | "safety" | "fate_reg" | "copilot";
export type ProfilerAudienceMode = "dual" | "plain" | "chemist";
export type SafetyGroupTab = "alerts" | "ecotox" | "comptox" | "admet" | "evidence";
export type SafetySubTab =
  | SafetyGroupTab
  | "hazards"
  | "oecd"
  | "experimental"
  | "gpu_bio";
export type FateSubTab = "fate" | "metabolism" | "regulatory" | "all";

export function normalizeSafetySubTab(sub?: SafetySubTab): SafetyGroupTab {
  if (sub === "admet" || sub === "gpu_bio") return "admet";
  if (sub === "evidence" || sub === "oecd" || sub === "experimental") return "evidence";
  if (sub === "comptox") return "comptox";
  if (sub === "ecotox") return "ecotox";
  return "alerts";
}

export interface TriageSummary {
  highAlertCount: number;
  totalAlerts: number;
  cutoffCount: number;
  highCutoff: boolean;
  euFlagged: boolean;
  beeRisk: string;
  beeProb?: number | null;
  aqRisk: string;
  minAqMgL: number | null;
  edRisk: string;
  pmtStatus: string;
  gusScore: number | null;
  trapCount: number;
  ghsDanger: boolean;
  ghsWarning: boolean;
  hergProb?: number | null;
  diliProb?: number | null;
  amesProb?: number | null;
  cyp3a4Prob?: number | null;
  cnsMpo?: number | null;
  lipinskiPass?: boolean | null;
  overallVerdict: "High Concern" | "Caution" | "Clean";
  badgeCount: number;
}

export const ADMET_CATS = [
  "All",
  "Absorption",
  "Distribution",
  "Metabolism",
  "Excretion",
  "Toxicity",
  "Physicochemical",
] as const;

export const STATUS_BADGE: Record<string, string> = {
  favorable: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300",
  moderate: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  caution: "bg-rose-500/15 border-rose-500/40 text-rose-300",
  info: "bg-slate-800 border-slate-700 text-slate-300",
};

export const ADMET_CAT_TERM: Record<string, string> = {
  Absorption: "admet_absorption",
  Distribution: "admet_distribution",
  Metabolism: "admet_metabolism",
  Excretion: "admet_excretion",
  Toxicity: "admet_toxicity",
  Physicochemical: "admet_physchem",
};

export const CONF_BADGE: Record<string, string> = {
  High: "bg-emerald-500/20 border-emerald-500/45 text-emerald-200",
  Moderate: "bg-amber-500/20 border-amber-500/45 text-amber-200",
  Low: "bg-rose-500/20 border-rose-500/45 text-rose-200",
};

/**
 * Heuristic detector for whether an Omnibox query is a SMILES string vs a compound name / IUPAC / CID / ChEMBL ID.
 */
export function looksLikeSmiles(raw: string): boolean {
  const s = (raw || "").trim();
  if (!s) return false;
  if (/\s/.test(s) || s.includes(",")) return false;
  if (/^(cid\s*\d+|chembl\d+|dtxsid\d+|\d{2,7}-\d{2}-\d|\d+)$/i.test(s)) return false;
  if (/(?:^|\()\d+-[A-Za-z]{2,}/.test(s) || /^[NOS]-[A-Za-z]{3,}/.test(s)) return false;
  if (
    /(?:acid|amide|amine|phenol|benzene|pyridine|pyrazole|triazole|chloro|fluoro|bromo|methyl|ethyl|propyl|phenyl|oxy|yl)$/i.test(
      s
    )
  ) {
    return false;
  }
  if (/[=#()[\]@/%\\.]/.test(s) || /[BCNOPSFIbcnops]\d/.test(s)) return true;
  return /^[BCNOFPSIcbnops]+$/.test(s) && s.length >= 2;
}
