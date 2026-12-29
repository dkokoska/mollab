import type { DomainProfileId, ResistanceSiteItem } from "../../types";

export const TSR_RISK_BADGE: Record<string, string> = {
  High: "bg-rose-500/15 border-rose-500/45 text-rose-200",
  Moderate: "bg-amber-500/15 border-amber-500/45 text-amber-200",
  Catalytic: "bg-cyan-500/15 border-cyan-500/45 text-cyan-200",
  Low: "bg-slate-800 border-slate-700 text-slate-300",
};

export function normalizeResidueKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/^[A-Z]:/, "")
    .replace(/[^A-Z0-9]/g, "");
}

export function findMatchingTsrSite(
  residue: string,
  sites?: ResistanceSiteItem[]
): ResistanceSiteItem | undefined {
  if (!sites || sites.length === 0) return undefined;
  const norm = normalizeResidueKey(residue);
  return sites.find((s) => {
    const key = normalizeResidueKey(s.residue);
    return key.length >= 4 && (norm.includes(key) || key.includes(norm));
  });
}

export type DockingAudience = "dual" | "plain" | "chemist";
export const DOCK_AUDIENCE_KEY = "mollab_docking_audience_v1";

export function loadDockAudience(): DockingAudience {
  try {
    const v = window.localStorage.getItem(DOCK_AUDIENCE_KEY);
    if (v === "plain" || v === "chemist" || v === "dual") return v;
  } catch {
    // ignore storage errors
  }
  return "dual";
}

export const AGRO_DOCKING_PRESETS: {
  label: string;
  name: string;
  smiles: string;
  pdbId: string;
}[] = [
  {
    label: "Mesotrione → HPPD Fe²⁺ (6J63)",
    name: "Mesotrione",
    smiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
    pdbId: "6J63",
  },
  {
    label: "2,4-D → TIR1 Auxin (2P1Q)",
    name: "2,4-D",
    smiles: "O=C(O)COc1ccc(Cl)cc1Cl",
    pdbId: "2P1Q",
  },
  {
    label: "Chlorimuron-ethyl → ALS (1YBH)",
    name: "Chlorimuron-ethyl",
    smiles: "CCOC(=O)c1ccccc1S(=O)(=O)NC(=O)Nc1nc(Cl)cc(OC)n1",
    pdbId: "1YBH",
  },
  {
    label: "Fluxapyroxad → SDHI (5N56)",
    name: "Fluxapyroxad",
    smiles: "Cn1cc(C(=O)Nc2ccccc2-c2cc(F)c(F)c(F)c2)c(C(F)F)n1",
    pdbId: "5N56",
  },
];

export const PHARMA_DOCKING_PRESETS: {
  label: string;
  name: string;
  smiles: string;
  pdbId: string;
}[] = [
  {
    label: "Celecoxib → COX-2 (3LN1)",
    name: "Celecoxib",
    smiles: "Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1",
    pdbId: "3LN1",
  },
  {
    label: "Imatinib → BCR-ABL1 (1IEP)",
    name: "Imatinib",
    smiles: "Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1",
    pdbId: "1IEP",
  },
  {
    label: "Erlotinib → EGFR (1M17)",
    name: "Erlotinib",
    smiles: "C#Cc1cccc(Nc2ncnc3cc(OCCOC)c(OCCOC)cc23)c1",
    pdbId: "1M17",
  },
  {
    label: "Donepezil → hAChE (4EY7)",
    name: "Donepezil",
    smiles: "COc1cc2c(cc1OC)C(=O)C(CC1CCN(Cc3ccccc3)CC1)C2",
    pdbId: "4EY7",
  },
  {
    label: "Roscovitine → CDK2 (1HCK)",
    name: "Roscovitine",
    smiles: "CC(C)n1cnc2c(NCc3ccccc3)nc(N[C@@H](CC)CO)nc21",
    pdbId: "1HCK",
  },
];

export const INTER_BADGE: Record<string, string> = {
  "Metal Anchor": "bg-amber-500/25 border-amber-400/60 text-amber-100",
  "H-Bond": "bg-amber-500/20 border-amber-500/45 text-amber-200",
  "Salt Bridge": "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200",
  Hydrophobic: "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  Clash: "bg-rose-500/20 border-rose-500/45 text-rose-200",
};

export function defaultPdbForDomain(dp: DomainProfileId | string): string {
  if (dp === "pharma_cns") return "4EY7";
  if (dp === "pharma_oncology") return "1IEP";
  if (dp.startsWith("pharma")) return "3LN1";
  return "6J63";
}
