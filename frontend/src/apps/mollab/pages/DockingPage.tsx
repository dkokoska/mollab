import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Beaker,
  Bot,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Crosshair,
  Download,
  FileUp,
  Ghost,
  Layers,
  Lightbulb,
  Maximize2,
  Minimize2,
  Play,
  Radar,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { mollabApi } from "../api";
import { DockingInteractionMap2D } from "../components/DockingInteractionMap2D";
import { InfoTooltip } from "../components/InfoTooltip";
import { PmiTriangleChart } from "../components/PmiTriangleChart";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { Viewer3D } from "../components/Viewer3D";
import { WorkbenchDecisionStrip } from "../components/WorkbenchDecisionStrip";
import { DockingBatchComparePanel } from "./docking/DockingBatchComparePanel";
import { KinomeSignalingPanel } from "./docking/KinomeSignalingPanel";
import { PharmacophorePanel } from "./docking/PharmacophorePanel";
import { PocketFinderPanel } from "./docking/PocketFinderPanel";
import { PoseStabilityPanel } from "./docking/PoseStabilityPanel";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  CofoldingJobResponse,
  CofoldingPrepareResponse,
  CofoldingSelectivityPairPreset,
  CofoldingSelectivityPairResponse,
  ConformersResponse,
  DockingResistanceScanResponse,
  DockingResponse,
  DockingTargetItem,
  DomainProfileId,
  GpuEnginesStatusResponse,
  PharmacophoreExtractResponse,
  PharmacophoreFeatureItem,
  PharmacophoreHitItem,
  PharmacophoreScreenResponse,
  PocketDetectResponse,
  PoseStabilityResponse,
  ResistanceSiteItem,
  SelectivityPanelResponse,
} from "../types";

const TSR_RISK_BADGE: Record<string, string> = {
  High: "bg-rose-500/15 border-rose-500/45 text-rose-200",
  Moderate: "bg-amber-500/15 border-amber-500/45 text-amber-200",
  Catalytic: "bg-cyan-500/15 border-cyan-500/45 text-cyan-200",
  Low: "bg-slate-800 border-slate-700 text-slate-300",
};

function normalizeResidueKey(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/^[A-Z]:/, "")
    .replace(/[^A-Z0-9]/g, "");
}

function findMatchingTsrSite(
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

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile?: DomainProfileId;
  learningMode?: boolean;
  workingSet?: { name: string; smiles: string }[];
  initialMode?: "docking" | "batch" | "pockets" | "pharmacophore" | "stability" | "tsr" | "selectivity" | "cofolding" | "kinome" | null;
  onClearInitialMode?: () => void;
  onChangeActive: (smiles: string, name: string) => void;
  onOpenInTranslation?: (smiles: string, name: string) => void;
  onExplainInAgent?: (prompt: string, smiles?: string, name?: string) => void;
}

type DockingAudience = "dual" | "plain" | "chemist";
const DOCK_AUDIENCE_KEY = "mollab_docking_audience_v1";

function loadDockAudience(): DockingAudience {
  try {
    const v = window.localStorage.getItem(DOCK_AUDIENCE_KEY);
    if (v === "plain" || v === "chemist" || v === "dual") return v;
  } catch {
    // ignore storage errors
  }
  return "dual";
}

const AGRO_DOCKING_PRESETS: {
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

const PHARMA_DOCKING_PRESETS: {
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
];

const INTER_BADGE: Record<string, string> = {
  "Metal Anchor": "bg-amber-500/25 border-amber-400/60 text-amber-100",
  "H-Bond": "bg-amber-500/20 border-amber-500/45 text-amber-200",
  "Salt Bridge": "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200",
  Hydrophobic: "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  Clash: "bg-rose-500/20 border-rose-500/45 text-rose-200",
};

function defaultPdbForDomain(dp: DomainProfileId | string): string {
  if (dp === "pharma_cns") return "4EY7";
  if (dp === "pharma_oncology") return "1IEP";
  if (dp.startsWith("pharma")) return "3LN1";
  return "6J63";
}

export const DockingPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  learningMode = false,
  workingSet = [],
  initialMode = null,
  onClearInitialMode,
  onChangeActive,
  onOpenInTranslation,
  onExplainInAgent,
}) => {
  const [mode, setMode] = useState<
    "docking" | "batch" | "pockets" | "pharmacophore" | "stability" | "tsr" | "selectivity" | "cofolding" | "kinome"
  >(initialMode ?? "docking");
  const [mdRes, setMdRes] = useState<PoseStabilityResponse | null>(null);
  const [mdBaselineRes, setMdBaselineRes] = useState<PoseStabilityResponse | null>(null);
  const [mdAutoRunSig, setMdAutoRunSig] = useState(0);
  const [customPocketCenter, setCustomPocketCenter] = useState<{
    pdbId: string;
    pocketId: string;
    center: number[];
  } | null>(null);
  const [pocketRes, setPocketRes] = useState<PocketDetectResponse | null>(null);
  const [selectedPocketId, setSelectedPocketId] = useState<string | null>(null);
  const [pharmaExtractRes, setPharmaExtractRes] = useState<PharmacophoreExtractResponse | null>(null);
  const [pharmaFeatures, setPharmaFeatures] = useState<PharmacophoreFeatureItem[]>([]);
  const [pharmaScreenRes, setPharmaScreenRes] = useState<PharmacophoreScreenResponse | null>(null);
  const [selectedPharmaHit, setSelectedPharmaHit] = useState<PharmacophoreHitItem | null>(null);
  const [audience, setAudience] = useState<DockingAudience>(() => loadDockAudience());
  const [dockLens, setDockLens] = useState<"plif" | "conformers">("plif");
  const [plifView, setPlifView] = useState<"both" | "map2d" | "table">("both");
  const [setupExpanded, setSetupExpanded] = useState(false);
  const [expand3D, setExpand3D] = useState(false);
  const [expand2D, setExpand2D] = useState(false);
  const [smilesInput, setSmilesInput] = useState(activeSmiles);
  const [nameInput, setNameInput] = useState(activeName);

  const [targets, setTargets] = useState<DockingTargetItem[]>([]);
  const [targetFilter, setTargetFilter] = useState<"all" | "hrac" | "frac" | "irac" | "pharma">("all");
  const [selectedPdb, setSelectedPdb] = useState(() => defaultPdbForDomain(domainProfile));
  const [customPdb, setCustomPdb] = useState("");
  const [boxSize, setBoxSize] = useState(22);
  const [conformerCount, setConformerCount] = useState(12);
  const [showAdvDockParams, setShowAdvDockParams] = useState(false);

  // Co-Folding State (Boltz-2 / AlphaFold 3)
  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [cofoldEngine, setCofoldEngine] = useState<"boltz2" | "af3">("boltz2");
  const [cofoldSeq, setCofoldSeq] = useState("");
  const [cofoldPrep, setCofoldPrep] = useState<CofoldingPrepareResponse | null>(null);
  const [cofoldJobs, setCofoldJobs] = useState<CofoldingJobResponse[]>([]);
  const [activeCofoldJob, setActiveCofoldJob] = useState<CofoldingJobResponse | null>(null);
  const [cofoldLoading, setCofoldLoading] = useState(false);
  const [cofoldErr, setCofoldErr] = useState<string | null>(null);
  const [selectivityPairs, setSelectivityPairs] = useState<CofoldingSelectivityPairPreset[]>([]);
  const [selectedPairTarget, setSelectedPairTarget] = useState("6J63");
  const [pairRes, setPairRes] = useState<CofoldingSelectivityPairResponse | null>(null);
  const [pairLoading, setPairLoading] = useState(false);
  const [pairErr, setPairErr] = useState<string | null>(null);
  const cofoldFileRef = useRef<HTMLInputElement>(null);
  const [importIptm, setImportIptm] = useState("");
  const [importPlddt, setImportPlddt] = useState("");

  const [dockRes, setDockRes] = useState<DockingResponse | null>(null);
  const [selectedPoseIdx, setSelectedPoseIdx] = useState(0);
  const [poseSort, setPoseSort] = useState<"consensus" | "vina" | "cnn">("consensus");
  const [dockLoading, setDockLoading] = useState(false);
  const [dockErr, setDockErr] = useState<string | null>(null);

  const [selectRes, setSelectRes] = useState<SelectivityPanelResponse | null>(null);
  const [selectLoading, setSelectLoading] = useState(false);
  const [selectErr, setSelectErr] = useState<string | null>(null);

  const [tsrRes, setTsrRes] = useState<DockingResistanceScanResponse | null>(null);
  const [tsrLoading, setTsrLoading] = useState(false);
  const [tsrErr, setTsrErr] = useState<string | null>(null);

  const [confRes, setConfRes] = useState<ConformersResponse | null>(null);
  const [selectedConfIdx, setSelectedConfIdx] = useState(0);
  const [confLoading, setConfLoading] = useState(false);
  const [confErr, setConfErr] = useState<string | null>(null);
  const dockElapsed = useElapsedSeconds(dockLoading);
  const selectElapsed = useElapsedSeconds(selectLoading);
  const tsrElapsed = useElapsedSeconds(tsrLoading);
  const cofoldElapsed = useElapsedSeconds(cofoldLoading);
  const confElapsed = useElapsedSeconds(confLoading);

  const [showCartoon, setShowCartoon] = useState(true);
  const [showSurface, setShowSurface] = useState(true);
  const [showPocketSticks, setShowPocketSticks] = useState(true);
  const [showHbonds, setShowHbonds] = useState(true);
  const [showNativeGhost, setShowNativeGhost] = useState(true);

  const confSeqRef = useRef(0);
  const dockSeqRef = useRef(0);
  const selSeqRef = useRef(0);
  const syncedSmiRef = useRef<string | null>(null);
  const prevDomainRef = useRef(domainProfile);

  useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
      onClearInitialMode?.();
    }
  }, [initialMode, onClearInitialMode]);

  const isAgroDomain = domainProfile.startsWith("agro_");
  const orderedDockingPresets = isAgroDomain
    ? [...AGRO_DOCKING_PRESETS, ...PHARMA_DOCKING_PRESETS.slice(0, 1)]
    : [...PHARMA_DOCKING_PRESETS, ...AGRO_DOCKING_PRESETS.slice(0, 1)];
  const orderedSelectivityPairs = React.useMemo(() => {
    const primary = selectivityPairs.filter((p) =>
      isAgroDomain ? (p.domain ?? "agro") === "agro" : p.domain === "pharma"
    );
    const secondary = selectivityPairs.filter((p) =>
      isAgroDomain ? p.domain === "pharma" : (p.domain ?? "agro") === "agro"
    );
    return { primary, secondary };
  }, [selectivityPairs, isAgroDomain]);

  useEffect(() => {
    if (prevDomainRef.current !== domainProfile) {
      prevDomainRef.current = domainProfile;
      setSelectedPdb(defaultPdbForDomain(domainProfile));
      setCustomPdb("");
      const nextIsAgro = domainProfile.startsWith("agro_");
      const preferredDefault = nextIsAgro ? "6J63" : "3LN1";
      const match = selectivityPairs.find((p) => p.target_pdb_id === preferredDefault);
      if (match) {
        setSelectedPairTarget(match.target_pdb_id);
      } else {
        const firstForDomain = selectivityPairs.find((p) =>
          nextIsAgro ? (p.domain ?? "agro") === "agro" : p.domain === "pharma"
        );
        if (firstForDomain) setSelectedPairTarget(firstForDomain.target_pdb_id);
      }
    }
  }, [domainProfile, selectivityPairs]);

  useEffect(() => {
    setSmilesInput(activeSmiles);
    setNameInput(activeName);
    if (syncedSmiRef.current === activeSmiles) {
      syncedSmiRef.current = null;
      return;
    }
    setDockRes((prev) => (prev?.ligand_smiles === activeSmiles ? prev : null));
    setSelectRes((prev) => (prev?.ligand_smiles === activeSmiles ? prev : null));
    setTsrRes((prev) => (prev?.ligand_smiles === activeSmiles ? prev : null));
    setDockErr(null);
    setSelectErr(null);
    setTsrErr(null);
  }, [activeSmiles, activeName]);

  useEffect(() => {
    mollabApi
      .listDockingTargets()
      .then((list) => {
        setTargets(list);
        if (list.length > 0) {
          setSelectedPdb((prev) => prev || list[0].pdb_id);
        }
      })
      .catch(() => {
        // non-fatal
      });
    mollabApi.getGpuEnginesStatus().then(setGpuStatus).catch(() => {});
    mollabApi
      .listCofoldingJobs()
      .then((jobs) => {
        setCofoldJobs(jobs);
        const completed = jobs.find((j) => j.status === "completed" && j.complex_text);
        if (completed) setActiveCofoldJob(completed);
      })
      .catch(() => {});
    mollabApi
      .listCofoldingSelectivityPairs()
      .then((pairs) => {
        setSelectivityPairs(pairs);
        if (pairs.length > 0) {
          const preferred = domainProfile.startsWith("agro_") ? "6J63" : "3LN1";
          const match =
            pairs.find((p) => p.target_pdb_id === preferred) ||
            pairs.find((p) =>
              domainProfile.startsWith("agro_")
                ? (p.domain ?? "agro") === "agro"
                : p.domain === "pharma"
            ) ||
            pairs[0];
          setSelectedPairTarget(match.target_pdb_id);
        }
      })
      .catch(() => {});
  }, []);

  const loadConformers = useCallback(async (smi: string) => {
    const clean = smi.trim();
    if (!clean) return;
    const seq = ++confSeqRef.current;
    setConfLoading(true);
    setConfErr(null);
    try {
      const res = await mollabApi.generateConformers({ smiles: clean, num_confs: 8 });
      if (seq === confSeqRef.current) {
        setConfRes(res);
        setSelectedConfIdx(0);
      }
    } catch (e) {
      if (seq === confSeqRef.current) {
        setConfErr(e instanceof Error ? e.message : "Could not generate 3D conformers.");
      }
    } finally {
      if (seq === confSeqRef.current) {
        setConfLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadConformers(activeSmiles);
  }, [activeSmiles, loadConformers]);

  const effectivePdb = customPdb.trim().toUpperCase() || selectedPdb;
  const activeTarget = targets.find((t) => t.pdb_id === effectivePdb);

  const handleRunDocking = async (
    pdbOverride?: string,
    force = false,
    ligandOverride?: { smiles: string; name: string },
    centerOverride?: number[] | null
  ) => {
    const clean = (ligandOverride?.smiles ?? smilesInput).trim();
    const labelName = (ligandOverride?.name ?? nameInput).trim();
    if (!clean) return;
    const seq = ++dockSeqRef.current;
    const pdbToRun = (pdbOverride || effectivePdb).trim().toUpperCase();
    const activeCenter =
      centerOverride !== undefined
        ? centerOverride
        : customPocketCenter && customPocketCenter.pdbId === pdbToRun
        ? customPocketCenter.center
        : undefined;
    if (pdbOverride) {
      setSelectedPdb(pdbToRun);
      setCustomPdb("");
    }
    setMode("docking");
    setDockLoading(true);
    setDockErr(null);
    try {
      const res = await mollabApi.runDocking({
        smiles: clean,
        pdb_id: pdbToRun,
        num_poses: 5,
        conformer_count: conformerCount,
        box_size: boxSize,
        center: activeCenter ?? undefined,
        force,
      });
      if (seq !== dockSeqRef.current) return;
      setDockRes(res);
      const topConsIdx = res.poses.findIndex((p) => p.consensus_rank === 1);
      setSelectedPoseIdx(topConsIdx >= 0 ? topConsIdx : 0);
      setDockLens("plif");
      setSetupExpanded(false);
      syncedSmiRef.current = res.ligand_smiles;
      const changed = res.ligand_smiles !== activeSmiles;
      onChangeActive(res.ligand_smiles, labelName || res.ligand_smiles.slice(0, 24));
      if (!changed && (!confRes || confRes.canonical_smiles !== res.ligand_smiles)) {
        void loadConformers(res.ligand_smiles);
      }
    } catch (e) {
      if (seq === dockSeqRef.current) {
        setDockErr(e instanceof Error ? e.message : "Docking run failed.");
      }
    } finally {
      if (seq === dockSeqRef.current) {
        setDockLoading(false);
      }
    }
  };

  const handleRunSelectivity = async (force = false) => {
    const clean = smilesInput.trim();
    if (!clean) return;
    const seq = ++selSeqRef.current;
    setSelectLoading(true);
    setSelectErr(null);
    try {
      const res = await mollabApi.runSelectivityPanel({
        smiles: clean,
        conformer_count: Math.min(12, Math.max(4, conformerCount)),
        box_size: boxSize,
        force,
        domain_profile: domainProfile,
      });
      if (seq !== selSeqRef.current) return;
      setSelectRes(res);
      setMode("selectivity");
      syncedSmiRef.current = res.ligand_smiles;
      onChangeActive(res.ligand_smiles, nameInput.trim() || res.ligand_smiles.slice(0, 24));
    } catch (e) {
      if (seq === selSeqRef.current) {
        setSelectErr(e instanceof Error ? e.message : "Selectivity docking sweep failed.");
      }
    } finally {
      if (seq === selSeqRef.current) {
        setSelectLoading(false);
      }
    }
  };

  const handleRunTsrScan = async (force = false, pdbOverride?: string) => {
    const clean = smilesInput.trim();
    if (!clean) return;
    const targetPdb = (pdbOverride ?? effectivePdb).trim().toUpperCase();
    if (pdbOverride) {
      setSelectedPdb(targetPdb);
      setCustomPdb("");
    }
    setTsrLoading(true);
    setTsrErr(null);
    try {
      const res = await mollabApi.runDockingResistanceScan({
        smiles: clean,
        pdb_id: targetPdb,
        conformer_count: Math.min(12, Math.max(4, conformerCount)),
        box_size: boxSize,
        force,
      });
      setTsrRes(res);
      setMode("tsr");
    } catch (e) {
      setTsrErr(e instanceof Error ? e.message : "WT vs. Mutant TSR docking scan failed.");
    } finally {
      setTsrLoading(false);
    }
  };

  const filteredTargets = targets.filter((t) => {
    if (targetFilter === "all") return true;
    if (targetFilter === "pharma") return t.domain !== "agro";
    if (t.domain !== "agro") return false;
    const code = (t.moa_code || "").toUpperCase();
    if (targetFilter === "hrac") return code.startsWith("HRAC");
    if (targetFilter === "frac") return code.startsWith("FRAC");
    if (targetFilter === "irac") return code.startsWith("IRAC");
    return true;
  });

  const activePose = dockRes?.poses[selectedPoseIdx] ?? null;

  const handleDownloadPoseSdf = () => {
    if (!dockRes || !activePose) return;
    const sdf = `${activePose.molblock}>  <Target_PDB>\n${dockRes.pdb_id}\n\n>  <Vina_Affinity_kcal_mol>\n${activePose.affinity_kcal_mol}\n\n$$$$\n`;
    const blob = new Blob([sdf], { type: "chemical/x-mdl-sdfile" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${nameInput || "ligand"}_${dockRes.pdb_id}_pose${activePose.pose_rank}.sdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadTextFile = (content: string, filename: string, mime = "text/plain") => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrepareCofolding = async () => {
    setCofoldLoading(true);
    setCofoldErr(null);
    try {
      const prep = await mollabApi.prepareCofolding({
        pdb_id: cofoldSeq.trim() ? undefined : effectivePdb,
        protein_sequence: cofoldSeq.trim() || undefined,
        ligand_smiles: smilesInput.trim(),
        ligand_name: nameInput.trim(),
      });
      setCofoldPrep(prep);
    } catch (e) {
      setCofoldErr(e instanceof Error ? e.message : "Could not prepare co-folding inputs.");
    } finally {
      setCofoldLoading(false);
    }
  };

  const handleRunCofolding = async () => {
    setCofoldLoading(true);
    setCofoldErr(null);
    try {
      const job = await mollabApi.runCofolding({
        pdb_id: cofoldSeq.trim() ? undefined : effectivePdb,
        protein_sequence: cofoldSeq.trim() || undefined,
        ligand_smiles: smilesInput.trim(),
        ligand_name: nameInput.trim(),
        engine: cofoldEngine,
      });
      setCofoldJobs((prev) => [job, ...prev]);
      setActiveCofoldJob(job);
    } catch (e) {
      setCofoldErr(e instanceof Error ? e.message : "Co-folding run failed.");
    } finally {
      setCofoldLoading(false);
    }
  };

  const handleImportComplex = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCofoldLoading(true);
    setCofoldErr(null);
    try {
      const job = await mollabApi.importCofoldingResult({
        file,
        ligandSmiles: smilesInput.trim(),
        targetName: activeTarget?.name || effectivePdb,
        engine: cofoldEngine,
        pdbId: effectivePdb,
        ligandName: nameInput.trim(),
        iptm: importIptm ? Number(importIptm) : null,
        plddt: importPlddt ? Number(importPlddt) : null,
      });
      setCofoldJobs((prev) => [job, ...prev]);
      setActiveCofoldJob(job);
    } catch (err) {
      setCofoldErr(err instanceof Error ? err.message : "Complex import failed.");
    } finally {
      setCofoldLoading(false);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-4">
      <PageTabBar
        ariaLabel="Docking and co-folding modes"
        activeId={mode}
        onChange={setMode}
        wrap
        compact
        tabs={[
          {
            id: "docking",
            label: "Docking",
            title: "Single-ligand 3D Pocket Docking",
            icon: <Box className="w-3.5 h-3.5" />,
            badge: dockRes?.poses?.length ?? null,
          },
          {
            id: "batch",
            label: "Batch",
            title: "Batch Docking Comparison",
            icon: <Layers className="w-3.5 h-3.5" />,
          },
          {
            id: "pockets",
            label: "Pockets",
            title: "3D Binding Pocket Finder",
            icon: <Radar className="w-3.5 h-3.5" />,
            badge: pocketRes?.pockets?.length ?? null,
          },
          {
            id: "pharmacophore",
            label: "3D Ph4",
            title: "3D Pharmacophore Extraction & Screening",
            icon: <Crosshair className="w-3.5 h-3.5" />,
            badge: pharmaScreenRes
              ? pharmaScreenRes.hits.length
              : pharmaExtractRes
              ? pharmaExtractRes.features.length
              : null,
          },
          {
            id: "stability",
            label: "MD",
            title: "OpenMM Pose Stability Molecular Dynamics",
            icon: <Play className="w-3.5 h-3.5" />,
            badge: mdRes ? `${Math.round(mdRes.stability_score)}/100` : null,
            dot: mdRes
              ? mdRes.stability_score >= 70
                ? "emerald"
                : "amber"
              : null,
          },
          {
            id: "tsr",
            label: "TSR ΔΔG",
            title: "Target-Site Resistance Mutation ΔΔG",
            icon: <AlertTriangle className="w-3.5 h-3.5" />,
            badge: tsrRes ? `${tsrRes.tsr_resilience_score}/100` : null,
            dot: tsrRes ? (tsrRes.tsr_resilience_score >= 70 ? "emerald" : "amber") : null,
          },
          {
            id: "selectivity",
            label: "Selectivity",
            title: "Off-Target Selectivity Sweep",
            icon: <ShieldAlert className="w-3.5 h-3.5" />,
            badge: selectRes ? `${selectRes.results.length}` : null,
          },
          {
            id: "cofolding",
            label: "Co-Fold",
            title: "Co-Folding (Boltz-2 / AlphaFold 3)",
            icon: <Sparkles className="w-3.5 h-3.5" />,
            badge: cofoldJobs.length > 0 ? cofoldJobs.length : null,
          },
          {
            id: "kinome",
            label: "Kinome",
            title: isAgroDomain
              ? "AlphaFold Kinome Ser/Thr Signaling Explorer (Human & model organisms — AFDB CC BY-NC 4.0)"
              : "AlphaFold Kinome Ser/Thr Signaling Explorer (AFDB · CC BY-NC 4.0)",
            icon: <Activity className="w-3.5 h-3.5" />,
          },
        ]}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10.5px]"
              role="group"
              aria-label="Docking explanation mode"
            >
              {(
                [
                  { id: "dual", label: "Dual View" },
                  { id: "plain", label: "Plain English" },
                  { id: "chemist", label: "Chemist Detail" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setAudience(m.id);
                    try {
                      window.localStorage.setItem(DOCK_AUDIENCE_KEY, m.id);
                    } catch {
                      // ignore
                    }
                  }}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors ${
                    audience === m.id
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {mode === "docking" && dockRes && (
              <button
                type="button"
                disabled={dockLoading}
                onClick={() => void handleRunDocking(dockRes.pdb_id, true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
              >
                <RefreshCw className={`w-3 h-3 ${dockLoading ? "animate-spin" : ""}`} />
                Re-run GPU
              </button>
            )}
          </div>
        }
      />

      {/* Batch Analog Comparison Mode */}
      {mode === "batch" && (
        <DockingBatchComparePanel
          targets={targets}
          selectedPdb={selectedPdb}
          onChangePdb={setSelectedPdb}
          activeSmiles={smilesInput}
          activeName={nameInput}
          workingSet={workingSet}
          audience={audience}
          onInspectPose={(s, n, pdbId) => {
            setMode("docking");
            setSmilesInput(s);
            setNameInput(n);
            setSelectedPdb(pdbId);
            setTargetFilter("all");
            onChangeActive(s, n);
            void handleRunDocking(pdbId, false, { smiles: s, name: n });
          }}
        />
      )}

      {/* Pocket Finder Mode */}
      {mode === "pockets" && (
        <PocketFinderPanel
          targets={targets}
          selectedPdb={effectivePdb}
          activeSmiles={smilesInput}
          activeName={nameInput}
          audience={audience}
          res={pocketRes}
          onChangeRes={setPocketRes}
          selectedPocketId={selectedPocketId}
          onChangeSelectedPocketId={setSelectedPocketId}
          onDockInPocket={(pdbId, center, pocketId) => {
            setCustomPocketCenter({ pdbId, pocketId, center });
            setSelectedPdb(pdbId);
            setCustomPdb("");
            setTargetFilter("all");
            void handleRunDocking(pdbId, true, undefined, center);
          }}
        />
      )}

      {/* 3D Pharmacophore & Scaffold Hopper Mode */}
      {mode === "pharmacophore" && (
        <PharmacophorePanel
          activeSmiles={smilesInput}
          activeName={nameInput}
          dockedPoseMolblock={activePose?.molblock ?? null}
          dockedTargetLabel={dockRes ? `${dockRes.pdb_id} Pose #${activePose?.pose_rank ?? 1}` : null}
          workingSet={workingSet}
          audience={audience}
          extractRes={pharmaExtractRes}
          onChangeExtractRes={setPharmaExtractRes}
          features={pharmaFeatures}
          onChangeFeatures={setPharmaFeatures}
          screenRes={pharmaScreenRes}
          onChangeScreenRes={setPharmaScreenRes}
          selectedHit={selectedPharmaHit}
          onChangeSelectedHit={setSelectedPharmaHit}
          onSelectActive={(s, n) => {
            setSmilesInput(s);
            setNameInput(n);
            onChangeActive(s, n);
          }}
          onDockHit={(s, n) => {
            setSmilesInput(s);
            setNameInput(n);
            onChangeActive(s, n);
            void handleRunDocking(undefined, false, { smiles: s, name: n });
          }}
        />
      )}

      {/* Live GPU Pose-Stability MD Mode */}
      {mode === "stability" && (
        <PoseStabilityPanel
          targets={targets}
          selectedPdb={effectivePdb}
          onChangePdb={(pdb) => {
            setSelectedPdb(pdb);
            setCustomPdb("");
          }}
          activeSmiles={smilesInput}
          activeName={nameInput}
          dockedPoseMolblock={activePose?.molblock ?? null}
          dockedPoseLabel={dockRes ? `${dockRes.pdb_id} Pose #${activePose?.pose_rank ?? 1}` : null}
          audience={audience}
          res={mdRes}
          onChangeRes={setMdRes}
          baselineRes={mdBaselineRes}
          onChangeBaselineRes={setMdBaselineRes}
          autoRunSignal={mdAutoRunSig}
        />
      )}

      {/* AlphaFold Kinome Ser/Thr Signaling Explorer */}
      {mode === "kinome" && (
        <KinomeSignalingPanel
          audience={audience}
          onDockKinase={(pdbId, smiles, name) => {
            setSmilesInput(smiles);
            setNameInput(name);
            setCustomPdb(pdbId);
            setTargetFilter("all");
            onChangeActive(smiles, name);
            void handleRunDocking(pdbId, false, { smiles, name });
          }}
          onExplainInAgent={
            onExplainInAgent
              ? (prompt) => onExplainInAgent(prompt, smilesInput, nameInput)
              : undefined
          }
        />
      )}

      {/* Compact Docked Target Bar (auto-collapsed once a pose is loaded) */}
      {mode === "docking" && dockRes && !setupExpanded && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-mono font-bold">
              {dockRes.pdb_id}
            </span>
            {customPocketCenter && customPocketCenter.pdbId === dockRes.pdb_id && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold">
                Cavity {customPocketCenter.pocketId} [{customPocketCenter.center.join(", ")}]
                <button
                  type="button"
                  onClick={() => setCustomPocketCenter(null)}
                  className="ml-1 text-slate-300 hover:text-white"
                  title="Reset to default pocket center"
                >
                  ×
                </button>
              </span>
            )}
            <span className="font-semibold text-slate-100 truncate max-w-[260px]">
              {dockRes.target_name}
            </span>
            {activeTarget?.moa_code && (
              <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-semibold text-cyan-200">
                {activeTarget.moa_code}
              </span>
            )}
            <span className="text-slate-600">·</span>
            <span className="text-slate-300 truncate max-w-[220px]">
              Ligand: <strong className="text-white">{nameInput || dockRes.ligand_smiles}</strong>
            </span>
            <span className="text-[10.5px] font-mono text-slate-400">
              ({conformerCount} conf · {boxSize} Å)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSetupExpanded(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold"
            >
              <span>Change Target &amp; Presets</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={dockLoading}
              onClick={() => void handleRunDocking()}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px] disabled:opacity-50"
            >
              <Play className="w-3 h-3" />
              {dockLoading ? `Docking... (${formatElapsed(dockElapsed)})` : "Dock Target"}
            </button>
          </div>
          {dockErr && (
            <div className="w-full p-2 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300 text-[11px]">
              {dockErr}
            </div>
          )}
        </div>
      )}

      {/* Target & GPU Docking / Flexible Co-Folding Controls */}
      {mode !== "batch" &&
        mode !== "pockets" &&
        mode !== "pharmacophore" &&
        mode !== "stability" &&
        mode !== "tsr" &&
        mode !== "selectivity" &&
        mode !== "kinome" &&
        !(mode === "docking" && dockRes && !setupExpanded) && (
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        {/* 1-Click Presets */}
        {mode !== "cofolding" && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">
                Quick Benchmark Presets:
              </span>
              {orderedDockingPresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={dockLoading}
                  onClick={() => {
                    setSmilesInput(p.smiles);
                    setNameInput(p.name);
                    setTargetFilter("all");
                    void handleRunDocking(p.pdbId, false, { smiles: p.smiles, name: p.name });
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-200 transition-colors disabled:opacity-50"
                >
                  {p.label}
                </button>
              ))}
            </div>
            {mode === "docking" && dockRes && (
              <button
                type="button"
                onClick={() => setSetupExpanded(false)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold shrink-0"
              >
                <span>Hide Setup</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          {/* Row 1: Ligand Name + SMILES */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Ligand Name"
              className="lg:col-span-4 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <input
              type="text"
              value={smilesInput}
              onChange={(e) => setSmilesInput(e.target.value)}
              placeholder="SMILES"
              className="lg:col-span-8 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200"
            />
          </div>

          {/* Row 2: Target Filter Pills + PDB Selector + Custom PDB + Dock Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-950/60 border border-slate-800 rounded-lg p-1 shrink-0">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "hrac", label: "Herbicides" },
                  { id: "frac", label: "Fungicides" },
                  { id: "irac", label: "Insecticides" },
                  { id: "pharma", label: "Pharma" },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => {
                    setTargetFilter(tabItem.id);
                    const nextList = targets.filter((t) => {
                      if (tabItem.id === "all") return true;
                      if (tabItem.id === "pharma") return t.domain !== "agro";
                      return (t.moa_code || "").toUpperCase().startsWith(tabItem.id.toUpperCase());
                    });
                    if (nextList.length > 0 && !nextList.some((t) => t.pdb_id === selectedPdb)) {
                      setSelectedPdb(nextList[0].pdb_id);
                      setCustomPdb("");
                    }
                  }}
                  className={`px-2 py-1 rounded text-[10px] font-semibold border transition whitespace-nowrap ${
                    targetFilter === tabItem.id
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900 border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>
            <select
              value={selectedPdb}
              onChange={(e) => {
                setSelectedPdb(e.target.value);
                setCustomPdb("");
              }}
              className="flex-1 min-w-[230px] px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            >
              {filteredTargets.some((t) => t.domain === "agro") && (
                <optgroup label="Crop Protection · HRAC / FRAC / IRAC">
                  {filteredTargets
                    .filter((t) => t.domain === "agro")
                    .map((t) => (
                      <option key={t.pdb_id} value={t.pdb_id}>
                        {t.pdb_id} — {t.name}
                      </option>
                    ))}
                </optgroup>
              )}
              {filteredTargets.some((t) => t.domain !== "agro") && (
                <optgroup label="Pharma · Human Targets, Clinical Resistance &amp; Off-Targets">
                  {filteredTargets
                    .filter((t) => t.domain !== "agro")
                    .map((t) => (
                      <option key={t.pdb_id} value={t.pdb_id}>
                        {t.pdb_id} — {t.name}{t.therapeutic_area ? ` [${t.therapeutic_area}]` : ""}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
            <input
              type="text"
              maxLength={4}
              value={customPdb}
              onChange={(e) => setCustomPdb(e.target.value.toUpperCase())}
              placeholder="PDB ID (4COX)"
              className="w-32 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-cyan-200 uppercase text-center shrink-0"
            />
            {mode !== "cofolding" && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={dockLoading || selectLoading}
                  onClick={() => void handleRunDocking()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {dockLoading ? `Docking... (${formatElapsed(dockElapsed)})` : "Dock Target"}
                </button>
              </div>
            )}
          </div>
        </div>

        {mode !== "cofolding" ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <div>
                {activeTarget ? (
                  <span>
                    <strong className="text-slate-200">{activeTarget.family}:</strong> {activeTarget.description}
                  </span>
                ) : (
                  <span>Custom RCSB PDB target <code className="text-cyan-300">{effectivePdb}</code></span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowAdvDockParams((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-slate-300"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  {showAdvDockParams ? "Hide Method Params" : `Params (${conformerCount} conf · ${boxSize} Å)`}
                </button>
                {showAdvDockParams && (
                  <>
                    <label className="inline-flex items-center gap-1.5">
                      <span>Conformers:</span>
                      <input
                        type="number"
                        min={2}
                        max={24}
                        value={conformerCount}
                        onChange={(e) => setConformerCount(Number(e.target.value))}
                        className="w-14 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <span>Box (Å):</span>
                      <input
                        type="number"
                        min={14}
                        max={32}
                        value={boxSize}
                        onChange={(e) => setBoxSize(Number(e.target.value))}
                        className="w-14 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200"
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            {dockErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {dockErr}
              </div>
            )}
            {selectErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {selectErr}
              </div>
            )}
            {activeTarget && (activeTarget.moa_code || (activeTarget.resistance_sites?.length ?? 0) > 0) && (
              <div className="bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2 space-y-2 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeTarget.moa_code && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 font-bold">
                        {activeTarget.moa_code}
                      </span>
                    )}
                    {activeTarget.moa_group && (
                      <span className="text-slate-300">{activeTarget.moa_group}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeTarget.resistance_sites && activeTarget.resistance_sites.length > 0 && (
                      <>
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                          Known TSR Sites:
                        </span>
                        {activeTarget.resistance_sites.map((site) => (
                          <span
                            key={site.residue}
                            title={`${site.mutation} (${site.risk} TSR) — ${site.note}`}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono cursor-help ${
                              TSR_RISK_BADGE[site.risk] ?? TSR_RISK_BADGE.Moderate
                            }`}
                          >
                            <AlertTriangle className="w-2.5 h-2.5" />
                            {site.residue}
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => setMode("tsr")}
                          className="ml-1 inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-300 hover:text-amber-200"
                        >
                          <span>Open TSR ΔΔG tab</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {tsrErr && (
                  <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300 text-[11px]">
                    {tsrErr}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3 pt-1 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cofoldEngine}
                  onChange={(e) => setCofoldEngine(e.target.value as "boltz2" | "af3")}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-violet-200 font-semibold"
                >
                  <option value="boltz2">Boltz-2 (MIT · Commercial OK)</option>
                  <option value="af3">AlphaFold 3 (CC-BY-NC-SA 4.0 · Non-Commercial)</option>
                </select>
                {gpuStatus && (
                  <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-[10.5px] text-slate-300">
                    {cofoldEngine === "af3"
                      ? "AF3 JSON Export → AlphaFold Server + .cif Import"
                      : gpuStatus.boltz_installed
                      ? "Local GPU Boltz-2 CLI Ready"
                      : "Boltz-2 CLI Not Installed · YAML/AF3 Export + .cif/.pdb Import Ready"}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={cofoldLoading}
                  onClick={() => void handlePrepareCofolding()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Preview YAML &amp; AF3 JSON
                </button>
                <button
                  type="button"
                  disabled={cofoldLoading}
                  onClick={() => void handleRunCofolding()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {cofoldLoading
                    ? cofoldEngine === "af3"
                      ? "Preparing AF3 Job..."
                      : `Running Boltz-2... (${formatElapsed(cofoldElapsed)})`
                    : cofoldEngine === "af3"
                    ? "Create AF3 Export Job"
                    : gpuStatus?.boltz_installed
                    ? "Run Boltz-2 on Local GPU"
                    : "Save Prepared Job"}
                </button>
              </div>
            </div>

            <textarea
              rows={2}
              value={cofoldSeq}
              onChange={(e) => setCofoldSeq(e.target.value)}
              placeholder={`Optional custom protein FASTA sequence (leave blank to auto-extract sequence from ${effectivePdb})`}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-[11px] text-slate-200 placeholder:text-slate-500"
            />

            <div className="flex flex-wrap items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-lg p-2.5 text-[11px]">
              <input
                ref={cofoldFileRef}
                type="file"
                accept=".cif,.mmcif,.pdb"
                onChange={(e) => void handleImportComplex(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => cofoldFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold"
              >
                <FileUp className="w-3.5 h-3.5" />
                Import Co-Folded Complex (.cif / .pdb)
              </button>
              <input
                type="number"
                step={0.01}
                placeholder="ipTM (e.g. 0.88)"
                value={importIptm}
                onChange={(e) => setImportIptm(e.target.value)}
                className="w-28 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
              />
              <input
                type="number"
                step={0.1}
                placeholder="pLDDT (e.g. 89.4)"
                value={importPlddt}
                onChange={(e) => setImportPlddt(e.target.value)}
                className="w-28 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
              />
              <span className="text-slate-400">
                Renders predicted protein-ligand structure in 3Dmol.js &amp; computes 3D PLIF contacts.
              </span>
            </div>

            {cofoldErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {cofoldErr}
              </div>
            )}

            <div className="bg-slate-900/60 border border-indigo-500/35 rounded-lg p-3 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-indigo-200 uppercase text-[10.5px] tracking-wider">
                    Target vs. Off-Target Co-Fold Selectivity Validation (Boltz-2)
                  </span>
                  <div className="text-[10.5px] text-slate-400">
                    Runs or prepares paired Boltz-2 inputs for primary on-target vs. paralog/off-target homolog to measure ΔipTM selectivity margin.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedPairTarget}
                    onChange={(e) => setSelectedPairTarget(e.target.value)}
                    className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-indigo-100 text-[11px]"
                  >
                    {selectivityPairs.length > 0 ? (
                      <>
                        {orderedSelectivityPairs.primary.length > 0 && (
                          <optgroup label={isAgroDomain ? "Agro / Crop Protection Pairs" : "Pharma / MedChem Pairs"}>
                            {orderedSelectivityPairs.primary.map((p) => (
                              <option key={p.target_pdb_id} value={p.target_pdb_id}>
                                {p.target_pdb_id} ({p.target_label}) vs {p.offtarget_pdb_id} ({p.offtarget_label})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {orderedSelectivityPairs.secondary.length > 0 && (
                          <optgroup label={isAgroDomain ? "Pharma / MedChem Pairs" : "Agro / Crop Protection Pairs"}>
                            {orderedSelectivityPairs.secondary.map((p) => (
                              <option key={p.target_pdb_id} value={p.target_pdb_id}>
                                {p.target_pdb_id} ({p.target_label}) vs {p.offtarget_pdb_id} ({p.offtarget_label})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    ) : (
                      <option value={isAgroDomain ? "6J63" : "3LN1"}>
                        {isAgroDomain
                          ? "6J63 (Plant HPPD (HRAC 27)) vs 3ISQ (Human HPPD Homolog)"
                          : "3LN1 (COX-2) vs 1EQG (COX-1)"}
                      </option>
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={pairLoading}
                    onClick={async () => {
                      setPairLoading(true);
                      setPairErr(null);
                      try {
                        const res = await mollabApi.runCofoldingSelectivityPair({
                          ligand_smiles: smilesInput.trim(),
                          ligand_name: nameInput.trim(),
                          target_pdb_id: selectedPairTarget,
                          engine: cofoldEngine,
                        });
                        setPairRes(res);
                        setCofoldJobs((prev) => [res.target_job, res.offtarget_job, ...prev]);
                        if (res.target_job.complex_text) {
                          setActiveCofoldJob(res.target_job);
                        }
                      } catch (e) {
                        setPairErr(e instanceof Error ? e.message : "Selectivity pair co-folding failed.");
                      } finally {
                        setPairLoading(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-semibold disabled:opacity-50"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {pairLoading ? "Running Paired Co-Fold..." : "Run / Prepare Selectivity Pair"}
                  </button>
                </div>
              </div>
              {pairErr && (
                <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">{pairErr}</div>
              )}
              {pairRes && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                  <div className="p-2 rounded bg-slate-950/70 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Primary ({pairRes.target_pdb_id})</div>
                    <div className="font-semibold text-emerald-200">{pairRes.target_job.target_name}</div>
                    <div className="text-[10px] font-mono text-slate-300 mt-0.5">
                      ipTM: {pairRes.target_job.iptm ?? "—"} · pLDDT: {pairRes.target_job.plddt ?? "—"}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-slate-950/70 border border-slate-800">
                    <div className="text-[10px] text-slate-400">Off-Target ({pairRes.offtarget_pdb_id})</div>
                    <div className="font-semibold text-amber-200">{pairRes.offtarget_job.target_name}</div>
                    <div className="text-[10px] font-mono text-slate-300 mt-0.5">
                      ipTM: {pairRes.offtarget_job.iptm ?? "—"} · pLDDT: {pairRes.offtarget_job.plddt ?? "—"}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-slate-950/70 border border-indigo-500/35 flex flex-col justify-between">
                    <div className="text-[10px] text-slate-400">Selectivity Verdict</div>
                    <div className="font-bold text-indigo-200">{pairRes.selectivity_verdict}</div>
                    <div className="text-[10px] font-mono text-cyan-200">
                      {pairRes.delta_iptm != null ? `ΔipTM: ${pairRes.delta_iptm >= 0 ? "+" : ""}${pairRes.delta_iptm}` : "Download YAMLs in Prep/Jobs"}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {cofoldPrep && (
              <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 space-y-2 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">
                    Prepared Inputs: {cofoldPrep.target_name} ({cofoldPrep.sequence_length} aa) + {cofoldPrep.ligand_name}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => downloadTextFile(cofoldPrep.boltz_yaml, `${cofoldPrep.pdb_id || "target"}_boltz2.yaml`, "text/yaml")}
                      className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-semibold"
                    >
                      Download Boltz-2 YAML
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadTextFile(cofoldPrep.af3_json, `${cofoldPrep.pdb_id || "target"}_af3.json`, "application/json")}
                      className="px-2.5 py-1 rounded bg-violet-500/20 border border-violet-500/40 text-violet-200 font-semibold"
                    >
                      Download AF3 JSON
                    </button>
                  </div>
                </div>
                <pre className="p-2 rounded bg-slate-950 border border-slate-800 text-[10px] text-emerald-200 overflow-x-auto max-h-36">
                  {cofoldPrep.boltz_yaml}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Co-Folded 3D Complex & PLIF Viewer */}
      {mode === "cofolding" && activeCofoldJob && (
        <div className="bg-[#0d1424] border border-violet-500/35 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                {activeCofoldJob.target_name} · {activeCofoldJob.engine.toUpperCase()} ({activeCofoldJob.status})
              </h3>
              <div className="text-[10.5px] text-slate-400">
                {activeCofoldJob.license_notice}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {activeCofoldJob.iptm != null && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 font-mono">
                  ipTM {activeCofoldJob.iptm}
                </span>
              )}
              {activeCofoldJob.plddt != null && (
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-mono">
                  pLDDT {activeCofoldJob.plddt}
                </span>
              )}
            </div>
          </div>

          {activeCofoldJob.notes && (
            <div className="text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2">
              {activeCofoldJob.notes}
            </div>
          )}

          {activeCofoldJob.complex_text && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7">
                <Viewer3D
                  receptorPdb={activeCofoldJob.complex_text}
                  receptorFormat={activeCofoldJob.complex_format === "cif" ? "cif" : "pdb"}
                  pocketCenter={activeCofoldJob.pocket_center}
                  interactions={activeCofoldJob.plif}
                  height={380}
                  showCartoon={showCartoon}
                  showSurface={showSurface}
                  showPocketSticks={showPocketSticks}
                  showHbonds={showHbonds}
                />
              </div>
              <div className="lg:col-span-5 space-y-2">
                <h4 className="font-semibold uppercase text-[11px] text-slate-300">
                  Co-Folded Complex 3D PLIF ({activeCofoldJob.plif.length})
                </h4>
                <div className="overflow-x-auto max-h-[340px] overflow-y-auto border border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] sticky top-0">
                      <tr>
                        <th className="px-2 py-1.5">Residue</th>
                        <th className="px-2 py-1.5">Type</th>
                        <th className="px-2 py-1.5">Dist</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {activeCofoldJob.plif.map((inter, i) => (
                        <tr key={i}>
                          <td className="px-2 py-1.5 font-semibold text-slate-100">{inter.residue}</td>
                          <td className="px-2 py-1.5 text-cyan-200">{inter.interaction_type}</td>
                          <td className="px-2 py-1.5 text-slate-300">{inter.distance_angstrom} Å</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {cofoldJobs.length > 1 && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800">
              <span className="text-[10.5px] text-slate-400 mr-1">History:</span>
              {cofoldJobs.slice(0, 8).map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => setActiveCofoldJob(j)}
                  className={`px-2 py-0.5 rounded border text-[10.5px] ${
                    activeCofoldJob.id === j.id
                      ? "bg-violet-500/20 border-violet-400 text-violet-100"
                      : "bg-slate-900 border-slate-800 text-slate-400"
                  }`}
                >
                  #{j.id} {j.engine} ({j.status === "completed" ? "3D" : "prep"})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dual-Audience Pocket Primer & Active Docking Readout */}
      {mode === "docking" && !dockRes && (
        <div
          className={`grid gap-3 ${
            audience === "dual" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {(audience === "dual" || audience === "plain") && (
            <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3.5 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                In Plain English · What 3D Docking Tests
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                Think of docking as a <strong className="text-white">3D key-in-lock fit test</strong> against the weed or pest enzyme: does this molecule physically nestle into the active pocket, touch the right metal/catalytic anchor without bending unnaturally, and keep fitting even if a weed mutates that pocket?
              </p>
            </div>
          )}
          {(audience === "dual" || audience === "chemist") && (
            <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <Beaker className="w-3.5 h-3.5" />
                Chemist Readout · Scoring, Strain &amp; Reference Calibration
              </div>
              <p className="text-[11px] font-mono text-slate-200 leading-relaxed">
                ETKDGv3 conformer ensemble → rigid-receptor GPU Vina scoring → calibrated ΔG vs. co-crystal reference benchmark, estimated Ki, MMFF94 internal strain (flag &gt;5 kcal/mol), Fe²⁺/Heme coordination distance, and TSR mutant ΔΔG.
              </p>
            </div>
          )}
        </div>
      )}
      {mode === "docking" && dockRes && activePose && (() => {
        const aff = activePose.affinity_kcal_mol;
        const verdict = aff <= -8.5 ? "go" : aff <= -6.5 ? "caution" : "stop";
        const verdictLabel =
          aff <= -8.5 ? "Strong Binding Pose" : aff <= -6.5 ? "Moderate Affinity" : "Weak Pocket Fit";
        const kiVal = activePose.estimated_ki_nm;
        const kiLabel =
          kiVal != null ? (kiVal < 1000 ? `${kiVal.toFixed(0)} nM` : `${(kiVal / 1000).toFixed(2)} µM`) : "—";
        const deltaRef = dockRes.delta_vs_reference_kcal_mol;
        const poseKey = `${dockRes.pdb_id}:${dockRes.ligand_smiles}:${activePose.pose_rank}`;
        return (
          <div className="flex flex-col xl:flex-row xl:items-center gap-2.5">
            <div className="flex-1 min-w-0">
              <WorkbenchDecisionStrip
                verdict={verdict}
                verdictLabel={verdictLabel}
                summary={`${dockRes.pdb_id} · ${dockRes.target_name} pose #${activePose.pose_rank}${
                  deltaRef != null ? ` · Δ vs. Ref ${deltaRef > 0 ? `+${deltaRef}` : deltaRef} kcal/mol` : ""
                }`}
                metrics={[
                  {
                    label: "Affinity / Est. Ki",
                    value: `${aff.toFixed(2)} kcal · ~${kiLabel}`,
                    tone: aff <= -8.5 ? "emerald" : aff <= -6.5 ? "amber" : "rose",
                  },
                  {
                    label: "MMFF Strain",
                    value: `+${activePose.strain_kcal_mol} kcal`,
                    tone: activePose.strain_kcal_mol > 5 ? "rose" : activePose.strain_kcal_mol > 3 ? "amber" : "emerald",
                  },
                  activePose.metal_anchor_distance_a != null
                    ? {
                        label: `${dockRes.metal_present || "Metal"} Anchor`,
                        value: `${activePose.metal_anchor_distance_a} Å`,
                        tone: activePose.metal_anchor_distance_a <= 2.8 ? "emerald" : "amber",
                      }
                    : {
                        label: "Native Overlap",
                        value:
                          activePose.native_contact_overlap_pct != null
                            ? `${activePose.native_contact_overlap_pct}%`
                            : "—",
                        tone: (activePose.native_contact_overlap_pct ?? 0) >= 50 ? "emerald" : "slate",
                      },
                  { label: "H-Bonds / LE", value: `${activePose.hbond_count} HB · LE ${activePose.ligand_efficiency}`, tone: "cyan" },
                  ...(activePose.cnn_pose_score != null
                    ? [
                        {
                          label: "3D-CNN Pose",
                          value: `${Math.round(activePose.cnn_pose_score * 100)}% · pKd ${activePose.cnn_affinity_pkd ?? "—"}`,
                          tone: (activePose.cnn_pose_score >= 0.72
                            ? "emerald"
                            : activePose.cnn_pose_score >= 0.48
                            ? "amber"
                            : "rose") as "emerald" | "amber" | "rose",
                        },
                      ]
                    : []),
                ]}
                provenance={{
                  kind: "insilico",
                  label: "IN SILICO · 3D DOCK + CNN",
                  detail: `ETKDGv3 + PyTorch Vina + ${dockRes.cnn_engine || "Gnina-3D-CNN"} (${dockRes.device})`,
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {onExplainInAgent && (
                <button
                  type="button"
                  onClick={() =>
                    onExplainInAgent(
                      `Explain the 3D docking result for ${nameInput || dockRes.ligand_smiles} (${dockRes.ligand_smiles}) in ${dockRes.target_name} (${dockRes.pdb_id}): affinity ${aff} kcal/mol (est. Ki ~${kiLabel}), 3D-CNN pose confidence ${activePose.cnn_pose_score != null ? `${Math.round(activePose.cnn_pose_score * 100)}%` : "n/a"} (pKd ${activePose.cnn_affinity_pkd ?? "n/a"}, consensus ${activePose.consensus_score ?? "n/a"}/100), strain +${activePose.strain_kcal_mol} kcal/mol, metal anchor ${activePose.metal_anchor_status || "n/a"}, and top contacts ${activePose.interactions.slice(0, 5).map((i) => `${i.residue} ${i.interaction_type} (${i.distance_angstrom} Å)`).join(", ")}.`,
                      dockRes.ligand_smiles,
                      nameInput || dockRes.pdb_id
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold"
                >
                  <Bot className="w-3.5 h-3.5" />
                  Ask Agent
                </button>
              )}
              <SaveToNotebookButton
                entryKey={poseKey}
                label="Save Pose"
                savedLabel="Saved Note"
                className="py-2 rounded-xl"
                buildPayload={() => ({
                  title: `${nameInput || dockRes.ligand_smiles.slice(0, 20)} docked in ${dockRes.pdb_id} (${aff} kcal/mol)`,
                  category: "lab_note",
                  status: aff <= -8.5 && activePose.strain_kcal_mol <= 5 ? "validated" : "active_hypothesis",
                  active_smiles: dockRes.ligand_smiles,
                  active_name: nameInput || "",
                  tags: ["docking", dockRes.pdb_id, `est-Ki-${kiLabel}`],
                  molecules: [
                    {
                      smiles: dockRes.ligand_smiles,
                      name: nameInput || dockRes.ligand_smiles.slice(0, 24),
                      role: "Lead",
                    },
                  ],
                  metrics: [
                    { label: "Affinity / Est. Ki", value: `${aff.toFixed(2)} kcal (~${kiLabel})`, tone: aff <= -8.5 ? "emerald" : "amber" },
                    { label: "MMFF Strain", value: `+${activePose.strain_kcal_mol} kcal`, tone: activePose.strain_kcal_mol > 5 ? "rose" : "emerald" },
                    { label: "H-Bonds / LE", value: `${activePose.hbond_count} HB · LE ${activePose.ligand_efficiency}`, tone: "cyan" },
                    ...(activePose.cnn_pose_score != null
                      ? [{ label: "3D-CNN / Consensus", value: `${Math.round(activePose.cnn_pose_score * 100)}% · ${activePose.consensus_score ?? "—"}/100`, tone: activePose.cnn_pose_score >= 0.72 ? ("emerald" as const) : ("amber" as const) }]
                      : []),
                    ...(activePose.metal_anchor_distance_a != null
                      ? [{ label: "Metal Anchor", value: `${activePose.metal_anchor_distance_a} Å`, tone: activePose.metal_anchor_distance_a <= 2.8 ? "emerald" : "amber" }]
                      : []),
                  ],
                  content: `## 3D Docking Pose Summary — ${dockRes.target_name} (${dockRes.pdb_id})\n\n- **Affinity:** ${aff} kcal/mol (est. Ki ~${kiLabel}) | **LE:** ${activePose.ligand_efficiency} | **Strain:** +${activePose.strain_kcal_mol} kcal/mol\n- **3D-CNN Rescore:** Pose Confidence ${activePose.cnn_pose_score != null ? `${Math.round(activePose.cnn_pose_score * 100)}%` : "n/a"} (${activePose.cnn_verdict || "n/a"}) · pKd ${activePose.cnn_affinity_pkd ?? "n/a"} · Consensus ${activePose.consensus_score ?? "n/a"}/100\n- **Reference Benchmark:** ${dockRes.reference_benchmark_kcal_mol ?? "n/a"} kcal/mol\n- **Plain English:** ${dockRes.layperson_summary}\n- **Chemist Readout:** \`${dockRes.chemist_summary}\``,
                })}
              />
              <button
                type="button"
                onClick={() => {
                  setMdAutoRunSig((s) => s + 1);
                  setMode("stability");
                }}
                title="Simulate thermal pose stability with OpenMM GPU MD"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-[11px] font-semibold"
              >
                <Play className="w-3.5 h-3.5" />
                MD Movie
              </button>
              {onOpenInTranslation && (
                <button
                  type="button"
                  onClick={() => onOpenInTranslation(dockRes.ligand_smiles, nameInput || dockRes.ligand_smiles)}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                >
                  <span>In Vitro → Planta</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Split 3D Pocket Workbench (Hero 3D Pocket + 2-Lens Rail) */}
      {mode === "docking" && (dockRes || selectRes || tsrRes || confRes) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Sticky 3D Receptor-Ligand Pocket */}
          <div
            className={`${
              expand3D || expand2D ? "lg:col-span-12" : "lg:col-span-7 lg:sticky lg:top-4"
            } bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3`}
          >
            {dockRes && activePose ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      {dockRes.pdb_id} · {dockRes.target_name} — Pose #{activePose.pose_rank}
                    </h3>
                    <div className="text-[11px] text-slate-400">
                      Center ({dockRes.pocket_center.join(", ")}) · Box {dockRes.box_size} Å
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: "Cartoon", state: showCartoon, set: setShowCartoon },
                      { label: "Surface", state: showSurface, set: setShowSurface },
                      { label: "Pocket Sticks", state: showPocketSticks, set: setShowPocketSticks },
                      { label: "H-Bonds", state: showHbonds, set: setShowHbonds },
                    ].map((t) => (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() => t.set((v) => !v)}
                        className={`px-2 py-1 rounded border text-[10px] font-semibold ${
                          t.state
                            ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                            : "bg-slate-900 border-slate-700 text-slate-400"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                    {dockRes.native_ligand_pdb && (
                      <button
                        type="button"
                        onClick={() => setShowNativeGhost((v) => !v)}
                        title={`Overlay co-crystallized ${dockRes.native_ligand_resname || "reference"} ligand in translucent amber`}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold ${
                          showNativeGhost
                            ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                            : "bg-slate-900 border-slate-700 text-slate-400"
                        }`}
                      >
                        <Ghost className="w-3 h-3" />
                        Ref Ghost
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setExpand3D((v) => {
                          const next = !v;
                          if (next) setExpand2D(false);
                          return next;
                        });
                      }}
                      title={expand3D ? "Return to split 3D + 2D view" : "Expand 3D pocket full width"}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold ${
                        expand3D
                          ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                          : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
                      }`}
                    >
                      {expand3D ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                      {expand3D ? "Split View" : "Expand 3D"}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPoseSdf}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-semibold"
                    >
                      <Download className="w-3 h-3" />
                      Docked SDF
                    </button>
                  </div>
                </div>

                <Viewer3D
                  receptorPdb={dockRes.receptor_pdb}
                  ligandMolblock={activePose.molblock}
                  nativeLigandPdb={dockRes.native_ligand_pdb}
                  showNativeGhost={showNativeGhost}
                  pocketCenter={dockRes.pocket_center}
                  interactions={activePose.interactions}
                  height={expand3D ? 560 : 490}
                  cameraFocus="pocket"
                  showCartoon={showCartoon}
                  showSurface={showSurface}
                  showPocketSticks={showPocketSticks}
                  showHbonds={showHbonds}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                  <div className="inline-flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-0.5">
                    <span className="px-2 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Sort Poses:
                    </span>
                    {(
                      [
                        { id: "consensus", label: "Consensus" },
                        { id: "vina", label: "Vina ΔG" },
                        { id: "cnn", label: "3D-CNN" },
                      ] as const
                    ).map((sOpt) => (
                      <button
                        key={sOpt.id}
                        type="button"
                        onClick={() => setPoseSort(sOpt.id)}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold transition ${
                          poseSort === sOpt.id
                            ? "bg-emerald-500/20 border border-emerald-500/45 text-emerald-200"
                            : "border border-transparent text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {sOpt.label}
                      </button>
                    ))}
                  </div>
                  {dockRes.vina_cnn_agreement && (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-900 border border-cyan-500/35 text-[10.5px] text-cyan-200 font-medium">
                      {dockRes.vina_cnn_agreement}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {dockRes.poses
                    .map((p, idx) => ({ p, origIdx: idx }))
                    .sort((a, b) => {
                      if (poseSort === "consensus") {
                        return (b.p.consensus_score ?? -1) - (a.p.consensus_score ?? -1);
                      }
                      if (poseSort === "cnn") {
                        return (b.p.cnn_pose_score ?? -1) - (a.p.cnn_pose_score ?? -1);
                      }
                      return a.origIdx - b.origIdx;
                    })
                    .map(({ p, origIdx }) => (
                      <button
                        key={p.pose_rank}
                        type="button"
                        onClick={() => setSelectedPoseIdx(origIdx)}
                        className={`text-left rounded-lg border p-2.5 transition ${
                          selectedPoseIdx === origIdx
                            ? "bg-emerald-500/15 border-emerald-500/50"
                            : "bg-slate-900/70 border-slate-800 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-slate-400">Pose #{p.pose_rank}</span>
                          {p.consensus_rank === 1 && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-500/40 text-[9px] font-bold text-emerald-200">
                              ★ Cons #1
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-emerald-300 tabular-nums mt-0.5">
                          {p.affinity_kcal_mol} kcal
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          LE {p.ligand_efficiency} · {p.hbond_count} HB
                        </div>
                        {p.cnn_pose_score != null && (
                          <div className="text-[10px] font-mono text-cyan-300 mt-0.5">
                            CNN {Math.round(p.cnn_pose_score * 100)}% · pKd {p.cnn_affinity_pkd ?? "—"}
                          </div>
                        )}
                      </button>
                    ))}
                </div>
              </>
            ) : (
              <div className="h-[360px] flex flex-col items-center justify-center text-center gap-3 p-6 bg-slate-900/50 border border-dashed border-slate-800 rounded-xl">
                <Box className="w-8 h-8 text-cyan-400/80" />
                <div className="space-y-1 max-w-sm">
                  <div className="text-sm font-semibold text-slate-100">
                    3D Pocket Canvas ({effectivePdb})
                  </div>
                  <div className="text-xs text-slate-400">
                    Dock the active ligand into {activeTarget?.name || effectivePdb} to visualize receptor-ligand H-bonds, clash sites, and resistance hotspots alongside the lenses on the right.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={dockLoading}
                  onClick={() => void handleRunDocking(undefined, false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {dockLoading ? `Docking... (${formatElapsed(dockElapsed)})` : "Dock Pocket Now"}
                </button>
              </div>
            )}
          </div>

          {/* Right Analytical Lens Column */}
          <div
            className={`${
              expand3D || expand2D ? "lg:col-span-12" : "lg:col-span-5"
            } ${expand2D ? "order-first" : ""} space-y-3`}
          >
            {/* 2-Lens Pocket Bar */}
            <div className="bg-[#080d1a]/95 border border-slate-800 rounded-xl p-1.5 flex flex-wrap items-center gap-1 text-[11px]">
              {[
                { id: "plif" as const, label: "2D Map & Contacts", badge: activePose ? `${activePose.interactions.length}` : null },
                { id: "conformers" as const, label: "3D Conformers & PMI", badge: confRes ? `${confRes.conformers.length}` : null },
              ].map((lt) => (
                <button
                  key={lt.id}
                  type="button"
                  onClick={() => setDockLens(lt.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition ${
                    dockLens === lt.id
                      ? "bg-emerald-500/20 border border-emerald-500/45 text-emerald-200"
                      : "border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/70"
                  }`}
                >
                  <span>{lt.label}</span>
                  {lt.badge && (
                    <span className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-800 text-[9.5px] font-mono text-cyan-300">
                      {lt.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Lens 1: Contacts & PLIF */}
            {dockLens === "plif" && (
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                {dockRes && activePose ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2.5">
                        <div className="text-[10px] text-slate-400">
                          <InfoTooltip term="vina_affinity">Vina ΔG</InfoTooltip>
                        </div>
                        <div className="text-base font-bold text-emerald-300 tabular-nums">
                          {activePose.affinity_kcal_mol}
                        </div>
                        <div className="text-[10px] text-slate-500">kcal/mol</div>
                      </div>
                      <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2.5">
                        <div className="text-[10px] text-slate-400">
                          <InfoTooltip term="ligand_efficiency">Ligand Eff.</InfoTooltip>
                        </div>
                        <div className="text-base font-bold text-cyan-300 tabular-nums">
                          {activePose.ligand_efficiency}
                        </div>
                        <div className="text-[10px] text-slate-500">per heavy atom</div>
                      </div>
                      <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2.5">
                        <div className="text-[10px] text-slate-400">Conf. Strain</div>
                        <div className="text-base font-bold text-amber-200 tabular-nums">
                          +{activePose.strain_kcal_mol}
                        </div>
                        <div className="text-[10px] text-slate-500">kcal/mol vs min</div>
                      </div>
                    </div>

                    {activePose.cnn_pose_score != null && (
                      <div className="bg-slate-900/75 border border-cyan-500/30 rounded-lg p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                            <InfoTooltip term="cnn_pose_score" showIcon>
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                                3D-CNN Neural Rescore
                              </span>
                            </InfoTooltip>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                              activePose.cnn_pose_score >= 0.72
                                ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
                                : activePose.cnn_pose_score >= 0.48
                                ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                : "bg-rose-500/15 border-rose-500/45 text-rose-200"
                            }`}
                          >
                            {activePose.cnn_verdict}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div className="bg-slate-950/70 border border-slate-800 rounded p-2">
                            <div className="text-[9.5px] text-slate-400">Pose Confidence</div>
                            <div className="text-sm font-bold text-cyan-300 tabular-nums">
                              {Math.round(activePose.cnn_pose_score * 100)}%
                            </div>
                          </div>
                          <div className="bg-slate-950/70 border border-slate-800 rounded p-2">
                            <div className="text-[9.5px] text-slate-400">
                              <InfoTooltip term="cnn_affinity">CNN Affinity</InfoTooltip>
                            </div>
                            <div className="text-sm font-bold text-emerald-300 tabular-nums">
                              pKd {activePose.cnn_affinity_pkd ?? "—"}
                            </div>
                            <div className="text-[9px] text-slate-500">
                              {activePose.cnn_affinity_kcal != null ? `${activePose.cnn_affinity_kcal} kcal` : ""}
                            </div>
                          </div>
                          <div className="bg-slate-950/70 border border-slate-800 rounded p-2">
                            <div className="text-[9.5px] text-slate-400">
                              <InfoTooltip term="consensus_docking">Consensus Rank</InfoTooltip>
                            </div>
                            <div className="text-sm font-bold text-amber-200 tabular-nums">
                              {activePose.consensus_score ?? "—"}/100
                            </div>
                            <div className="text-[9px] text-slate-500">
                              #{activePose.consensus_rank ?? "—"} of {dockRes.poses.length}
                            </div>
                          </div>
                        </div>

                        {activePose.cnn_channels && (
                          <div className="space-y-1 pt-0.5">
                            {(
                              [
                                { key: "pocket_burial", label: "Pocket Burial", bar: "bg-cyan-400" },
                                { key: "hbond", label: "H-Bond Density", bar: "bg-amber-400" },
                                { key: "hydrophobic", label: "Hydrophobic Pack", bar: "bg-emerald-400" },
                                { key: "pi_stacking", label: "π-Stacking", bar: "bg-violet-400" },
                                { key: "halogen_bond", label: "Halogen Bond", bar: "bg-sky-400" },
                                { key: "metal_chelation", label: "Metal Chelation", bar: "bg-yellow-400" },
                                ...((activePose.cnn_channels.steric_clash ?? 0) > 0.1
                                  ? [{ key: "steric_clash", label: "Steric Clash Penalty", bar: "bg-rose-500" }]
                                  : []),
                              ] as const
                            ).map((ch) => {
                              const rawVal = Number(activePose.cnn_channels?.[ch.key] ?? 0);
                              const pct = Math.max(0, Math.min(100, rawVal));
                              return (
                                <div key={ch.key} className="grid grid-cols-12 items-center gap-2 text-[10px]">
                                  <span className="col-span-4 text-slate-300 truncate">{ch.label}</span>
                                  <div className="col-span-6 h-1.5 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                                    <div className={`h-full rounded-full ${ch.bar}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="col-span-2 text-right font-mono text-slate-300 tabular-nums">
                                    {Math.round(pct)}%
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        <div className="text-[10.5px] text-slate-400 leading-relaxed border-t border-slate-800/80 pt-1.5">
                          {(audience === "dual" || audience === "plain") && (
                            <div>
                              <strong className="text-slate-200">Neural Check:</strong>{" "}
                              {activePose.cnn_pose_score >= 0.72
                                ? "The 3D neural network confirms dense, clash-free pocket packing consistent with real co-crystal binding."
                                : activePose.cnn_pose_score >= 0.48
                                ? "Moderate 3D spatial complementarity; verify key anchor H-bonds or metal chelation in 3D view."
                                : "Low neural pose confidence warns this Vina score may come from superficial contact or steric strain."}
                            </div>
                          )}
                          {(audience === "dual" || audience === "chemist") && dockRes.cnn_engine && (
                            <div className="font-mono text-[10px] text-cyan-300/90 mt-0.5">
                              {dockRes.cnn_engine} · {dockRes.vina_cnn_agreement}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {learningMode && (
                      <div className="rounded-lg bg-slate-950/75 border border-amber-500/30 border-l-2 border-l-amber-400 px-3 py-2 text-[11px] text-slate-300 leading-relaxed flex items-start gap-2">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-amber-200">Binding Intuition:</strong>{" "}
                          {activePose.affinity_kcal_mol <= -9.0
                            ? "Strong pocket fit (≤ −9.0 kcal/mol, ~nM range)"
                            : activePose.affinity_kcal_mol <= -7.0
                            ? "Moderate/good pocket fit (−7 to −9 kcal/mol, ~µM range)"
                            : "Weak or exploratory fit (> −7.0 kcal/mol)"}
                          ; LE {activePose.ligand_efficiency} ({activePose.ligand_efficiency >= 0.3 ? "efficient atom economy ≥ 0.30" : "could be more compact"}). Keep conformational strain low (&lt; 3 kcal/mol).
                        </div>
                      </div>
                    )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <InfoTooltip term="plif" showIcon>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Ligand–Pocket Contacts ({activePose.interactions.length})
                </h4>
              </InfoTooltip>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5 text-[10px]">
                  {(
                    [
                      { id: "both", label: "2D Map + Table" },
                      { id: "map2d", label: "2D Map" },
                      { id: "table", label: "Table" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPlifView(opt.id)}
                      className={`px-2 py-0.5 rounded font-semibold ${
                        plifView === opt.id
                          ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                          : "text-slate-400 hover:text-slate-200 border border-transparent"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setExpand2D((v) => {
                      const next = !v;
                      if (next) setExpand3D(false);
                      return next;
                    });
                  }}
                  title={expand2D ? "Return to split 3D + 2D view" : "Expand 2D Map & Contacts panel full width"}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-semibold ${
                    expand2D
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
                  }`}
                >
                  {expand2D ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                  {expand2D ? "Split View" : "Wide View"}
                </button>
              </div>
            </div>

            {(() => {
              const tsrHits = activePose.interactions
                .map((inter) => ({
                  inter,
                  site: findMatchingTsrSite(inter.residue, activeTarget?.resistance_sites),
                }))
                .filter((x) => Boolean(x.site));
              if (tsrHits.length === 0) return null;
              const uniq = Array.from(new Set(tsrHits.map((x) => x.site!.residue)));
              return (
                <div className="bg-amber-500/10 border border-amber-500/35 rounded-lg px-2.5 py-1.5 text-[11px] text-amber-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>
                    Pose contacts known resistance hotspot{uniq.length > 1 ? "s" : ""}:{" "}
                    <strong className="font-mono text-amber-100">{uniq.join(", ")}</strong> — check Mutant ΔΔG lens.
                  </span>
                </div>
              );
            })()}

            {plifView !== "table" && (
              <DockingInteractionMap2D
                ligand2d={dockRes.ligand_2d}
                interactions={activePose.interactions}
                resistanceSites={activeTarget?.resistance_sites}
                ligandName={nameInput || dockRes.ligand_smiles}
                audience={audience}
                wide={expand2D || expand3D}
              />
            )}

            {plifView !== "map2d" && (activePose.interactions.length === 0 ? (
              <div className="text-xs text-slate-400 bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                No close H-bond, salt-bridge, or hydrophobic contacts detected within 4.5 Å for this pose.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto border border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] sticky top-0">
                    <tr>
                      <th className="px-2.5 py-2">Residue</th>
                      <th className="px-2.5 py-2">Type</th>
                      <th className="px-2.5 py-2">Contacts</th>
                      <th className="px-2.5 py-2">Dist</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 tabular-nums">
                    {activePose.interactions.map((inter, idx) => {
                      const tsrMatch = findMatchingTsrSite(inter.residue, activeTarget?.resistance_sites);
                      return (
                        <tr key={idx} className="hover:bg-slate-900/50">
                          <td className="px-2.5 py-2 font-semibold text-slate-100">
                            <div className="flex items-center gap-1.5">
                              <span>{inter.residue}</span>
                              {tsrMatch && (
                                <span
                                  title={`${tsrMatch.mutation} (${tsrMatch.risk}) — ${tsrMatch.note}`}
                                  className={`px-1 py-0.2 rounded border text-[9px] font-bold uppercase cursor-help ${
                                    TSR_RISK_BADGE[tsrMatch.risk] ?? TSR_RISK_BADGE.Moderate
                                  }`}
                                >
                                  TSR
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2.5 py-2">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                INTER_BADGE[inter.interaction_type] ?? "bg-slate-800 border-slate-700 text-slate-300"
                              }`}
                            >
                              {inter.interaction_type}
                            </span>
                          </td>
                          <td className="px-2.5 py-2 text-[11px] font-mono text-slate-300">
                            {inter.ligand_atom} ↔ {inter.receptor_atom}
                          </td>
                          <td className="px-2.5 py-2 text-cyan-300">{inter.distance_angstrom} Å</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
                  </>
                ) : (
                  <div className="text-xs text-slate-400 py-4 text-center">
                    Click <strong>Dock Pocket Now</strong> on the left to inspect binding energy, strain, and residue contacts.
                  </div>
                )}
              </div>
            )}

            {/* Lens 2: 3D Conformer Ensemble & PMI Shape */}
            {dockLens === "conformers" && (
              <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-cyan-400" />
                    <InfoTooltip term="etkdg_conformer" showIcon>
                      <h3 className="text-sm font-semibold text-slate-100">
                        3D Conformer Ensemble &amp; PMI Shape
                      </h3>
                    </InfoTooltip>
                  </div>
                  <button
                    type="button"
                    disabled={confLoading}
                    onClick={() => void loadConformers(smilesInput)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-cyan-200 font-medium"
                  >
                    {confLoading ? `Sampling... (${formatElapsed(confElapsed)})` : "Refresh 3D"}
                  </button>
                </div>

                {confErr && (
                  <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
                    {confErr}
                  </div>
                )}

                {confRes && (
                  <div className="space-y-3">
                    <Viewer3D
                      ligandMolblock={confRes.conformers[selectedConfIdx]?.molblock}
                      height={220}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {confRes.conformers.map((c, idx) => (
                        <button
                          key={c.conf_id}
                          type="button"
                          onClick={() => setSelectedConfIdx(idx)}
                          className={`px-2 py-1 rounded border text-[10px] font-mono ${
                            selectedConfIdx === idx
                              ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                              : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          #{c.rank} (+{c.rel_energy_kcal} kcal)
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                      <div className="space-y-1.5">
                        <InfoTooltip term="pmi_shape" showIcon>
                          <div className="text-xs font-semibold text-slate-300">PMI Shape Triangle</div>
                        </InfoTooltip>
                        <PmiTriangleChart
                          npr1={confRes.npr1}
                          npr2={confRes.npr2}
                          shapeClass={confRes.shape_class}
                          label={nameInput}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        {[
                          { label: "Shape Class", val: confRes.shape_class, term: "pmi_shape" },
                          { label: "Fsp3", val: String(confRes.fsp3), term: "fsp3" },
                          { label: "Rg", val: `${confRes.radius_of_gyration} Å` },
                          { label: "Volume", val: `${confRes.mol_volume_3d} Å³` },
                          { label: "Asphericity", val: String(confRes.asphericity) },
                          { label: "Rot Bonds", val: String(confRes.rotatable_bonds), term: "rotb" },
                        ].map((m) => (
                          <div
                            key={m.label}
                            className="bg-slate-900/70 border border-slate-800 rounded-lg px-2 py-1.5"
                          >
                            <div className="text-[9.5px] text-slate-400">
                              {m.term ? <InfoTooltip term={m.term}>{m.label}</InfoTooltip> : m.label}
                            </div>
                            <div className="font-bold text-slate-100 tabular-nums truncate">{m.val}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dual-Audience Narrative Brief (below the 3D Pocket & 2D Map hero) */}
      {mode === "docking" && dockRes && activePose && (dockRes.layperson_summary || dockRes.chemist_summary) && (
        <div
          className={`grid gap-3 ${
            audience === "dual" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {(audience === "dual" || audience === "plain") && dockRes.layperson_summary && (
            <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3.5 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                In Plain English · Pocket Fit Verdict
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{dockRes.layperson_summary}</p>
            </div>
          )}

          {(audience === "dual" || audience === "chemist") && dockRes.chemist_summary && (
            <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl p-3.5 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <Beaker className="w-3.5 h-3.5" />
                Chemist Readout · Scoring &amp; Strain Calibration
              </div>
              <p className="text-[11px] font-mono text-slate-200 leading-relaxed break-words">
                {dockRes.chemist_summary}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Full-Width Standalone TSR Resistance View when top tab 'tsr' is active */}
      {mode === "tsr" && (
        <div className="bg-[#0d1424] border border-amber-500/35 rounded-xl p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Target-Site Resistance (WT vs. Field Mutant ΔΔG) — {activeTarget?.name || effectivePdb}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {audience === "plain"
                  ? "Checks whether common weed genetic mutations in this enzyme pocket block the herbicide from binding."
                  : "Computes affinity shift (ΔΔG = Mutant − WT) and estimated fold-loss across annotated resistance alleles."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tsrRes && tsrRes.pdb_id === effectivePdb && (
                <SaveToNotebookButton
                  entryKey={`tsr-${tsrRes.pdb_id}-${tsrRes.wt_affinity_kcal_mol}-${smilesInput}`}
                  label="Save TSR Scan"
                  buildPayload={() => ({
                    title: `TSR Scan: ${nameInput || smilesInput.slice(0, 18)} on ${tsrRes.pdb_id} (${tsrRes.tsr_resilience_score}/100)`,
                    category: "lab_note",
                    status: tsrRes.wt_affinity_kcal_mol <= -6.0 && tsrRes.tsr_resilience_score >= 70 ? "validated" : "active_hypothesis",
                    active_smiles: smilesInput,
                    active_name: nameInput || "",
                    tags: ["tsr-resistance", tsrRes.pdb_id.toLowerCase()],
                    molecules: [
                      {
                        smiles: smilesInput,
                        name: nameInput || smilesInput.slice(0, 24),
                        role: "Lead",
                      },
                    ],
                    metrics: [
                      { label: "WT Affinity", value: `${tsrRes.wt_affinity_kcal_mol} kcal`, tone: tsrRes.wt_affinity_kcal_mol <= -7.0 ? "emerald" : "amber" },
                      { label: "TSR Resilience", value: `${tsrRes.tsr_resilience_score}/100`, tone: tsrRes.tsr_resilience_score >= 70 ? "emerald" : "amber" },
                      { label: "Mutants", value: `${tsrRes.mutants.length}`, tone: "cyan" },
                    ],
                    content: `## Target-Site Resistance Scan — ${tsrRes.target_name} (${tsrRes.pdb_id})\n\n- **Wild-Type Affinity:** ${tsrRes.wt_affinity_kcal_mol} kcal/mol\n- **Verdict:** ${tsrRes.summary_verdict} (TSR Resilience: ${tsrRes.tsr_resilience_score}/100)\n\n${tsrRes.mutants.map((m) => `- **${m.mutation}** (${m.residue}): ΔΔG ${m.delta_delta_g > 0 ? `+${m.delta_delta_g}` : m.delta_delta_g} kcal/mol (${m.estimated_fold_loss}x) — ${m.verdict}`).join("\n")}`,
                  })}
                />
              )}
              <button
                type="button"
                disabled={tsrLoading || dockLoading}
                onClick={() => void handleRunTsrScan(Boolean(tsrRes))}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-100 font-semibold disabled:opacity-50"
              >
                <Sparkles className={`w-3.5 h-3.5 ${tsrLoading ? "animate-pulse" : ""}`} />
                {tsrLoading ? `Scanning (${formatElapsed(tsrElapsed)})` : tsrRes ? "Re-run TSR Scan" : "Run TSR Scan"}
              </button>
            </div>
          </div>

          {/* Compact TSR Target Selector & Quick Picks */}
          <div className="bg-[#09101f] border border-slate-800 rounded-lg p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold shrink-0">
                Target Protein:
              </span>
              <select
                value={selectedPdb}
                onChange={(e) => {
                  setSelectedPdb(e.target.value);
                  setCustomPdb("");
                }}
                className="flex-1 min-w-[230px] px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 text-xs"
              >
                {[...targets]
                  .sort((a, b) => (b.resistance_sites?.length ?? 0) - (a.resistance_sites?.length ?? 0))
                  .map((t) => (
                    <option key={t.pdb_id} value={t.pdb_id}>
                      {t.pdb_id} — {t.name}
                      {(t.resistance_sites?.length ?? 0) > 0 ? ` (${t.resistance_sites!.length} TSR sites)` : ""}
                    </option>
                  ))}
              </select>
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { pdbId: "6J63", label: "6J63 · HPPD" },
                  { pdbId: "1YHY", label: "1YHY · ALS" },
                  { pdbId: "2P1N", label: "2P1N · TIR1" },
                  { pdbId: "1SEZ", label: "1SEZ · PPO" },
                  { pdbId: "1G6S", label: "1G6S · EPSPS" },
                  { pdbId: "1UYR", label: "1UYR · ACCase" },
                  { pdbId: "2FBW", label: "2FBW · SDHI" },
                  { pdbId: "1SQB", label: "1SQB · QoI" },
                  { pdbId: "4WMZ", label: "4WMZ · CYP51" },
                  { pdbId: "1IEP", label: "1IEP · ABL1" },
                  { pdbId: "1M17", label: "1M17 · EGFR" },
                  { pdbId: "2W9H", label: "2W9H · DHFR" },
                  { pdbId: "1HSG", label: "1HSG · HIV-PR" },
                ].map((q) => (
                  <button
                    key={q.pdbId}
                    type="button"
                    disabled={tsrLoading || dockLoading}
                    onClick={() => void handleRunTsrScan(false, q.pdbId)}
                    className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold transition disabled:opacity-50 ${
                      effectivePdb === q.pdbId
                        ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                        : "bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-300"
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>

            {activeTarget && (activeTarget.moa_code || (activeTarget.resistance_sites?.length ?? 0) > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  {activeTarget.moa_code && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 font-bold">
                      {activeTarget.moa_code}
                    </span>
                  )}
                  {activeTarget.moa_group && (
                    <span className="text-slate-300">{activeTarget.moa_group}</span>
                  )}
                </div>
                {activeTarget.resistance_sites && activeTarget.resistance_sites.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Known TSR Sites:
                    </span>
                    {activeTarget.resistance_sites.map((site) => (
                      <span
                        key={site.residue}
                        title={`${site.mutation} (${site.risk} TSR) — ${site.note}`}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono cursor-help ${
                          TSR_RISK_BADGE[site.risk] ?? TSR_RISK_BADGE.Moderate
                        }`}
                      >
                        <AlertTriangle className="w-2.5 h-2.5" />
                        {site.residue}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {tsrErr && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300 text-[11px]">
              {tsrErr}
            </div>
          )}
          {tsrRes && tsrRes.pdb_id === effectivePdb ? (() => {
            const weakWtBaseline = tsrRes.wt_affinity_kcal_mol > -6.0;
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3.5 py-2.5">
                  <span className="font-semibold text-amber-200">
                    Wild-Type Affinity: {tsrRes.wt_affinity_kcal_mol} kcal/mol
                  </span>
                  <span className="text-slate-300">{tsrRes.summary_verdict}</span>
                  <span
                    className={`px-2.5 py-0.5 rounded bg-slate-950 border font-mono font-semibold ${
                      weakWtBaseline
                        ? "border-amber-500/40 text-amber-200"
                        : "border-slate-700 text-emerald-200"
                    }`}
                  >
                    TSR Resilience: {tsrRes.tsr_resilience_score}/100{weakWtBaseline ? " · Weak WT" : ""}
                  </span>
                </div>
                {weakWtBaseline && (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/35 px-3.5 py-2.5 text-[11px] text-amber-100 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {audience !== "chemist" && (
                        <p className="leading-snug">
                          <strong>Weak Wild-Type fit ({tsrRes.wt_affinity_kcal_mol} kcal/mol):</strong>{" "}
                          {nameInput || "This molecule"} barely binds {activeTarget?.name || tsrRes.pdb_id} in the first place, so a small mutant shift does not prove resistance-breaking activity—check that your molecule matches this target&apos;s MoA (strong binders typically score ≤ −7.5 kcal/mol).
                        </p>
                      )}
                      {audience !== "plain" && (
                        <p className="font-mono text-[10.5px] text-amber-200/90 leading-snug">
                          Weak WT baseline ({tsrRes.wt_affinity_kcal_mol} kcal/mol &gt; −6.0 kcal/mol threshold): ΔΔG shifts on low-affinity non-cognate complexes are uninformative; confirm cognate target match (typical active ≤ −7.5 kcal/mol).
                        </p>
                      )}
                    </div>
                  </div>
                )}
              <div className="overflow-x-auto border border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Mutation</th>
                      <th className="px-3 py-2">Residue</th>
                      <th className="px-3 py-2">WT Contact</th>
                      <th className="px-3 py-2">ΔΔG (kcal/mol)</th>
                      <th className="px-3 py-2">Est. Fold Loss</th>
                      <th className="px-3 py-2">Verdict</th>
                      <th className="px-3 py-2">{activeTarget?.domain === "agro" ? "Agronomic Note" : "Clinical / Resistance Note"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {tsrRes.mutants.map((m) => (
                      <tr key={`${m.mutation}-${m.residue}`} className="hover:bg-slate-900/40">
                        <td className="px-3 py-2 font-mono font-semibold text-slate-100">{m.mutation}</td>
                        <td className="px-3 py-2 font-mono text-slate-300">{m.residue}</td>
                        <td className="px-3 py-2">{m.wt_contact_present ? "Yes" : "No"}</td>
                        <td
                          className={`px-3 py-2 font-mono font-bold ${
                            m.delta_delta_g <= 0.5
                              ? "text-emerald-300"
                              : m.delta_delta_g <= 1.5
                              ? "text-amber-300"
                              : "text-rose-300"
                          }`}
                        >
                          {m.delta_delta_g > 0 ? `+${m.delta_delta_g}` : m.delta_delta_g}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-300">{m.estimated_fold_loss}x</td>
                        <td className="px-3 py-2 font-semibold text-slate-200">{m.verdict}</td>
                        <td className="px-3 py-2 text-slate-400">{m.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            );
          })() : (
            <div className="py-8 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
              {(activeTarget?.resistance_sites?.length ?? 0) > 0
                ? "Click Run TSR Scan to measure binding stability against annotated field or clinical resistance mutants."
                : "Select a target with annotated resistance alleles above to run a mutant scan."}
            </div>
          )}
        </div>
      )}

      {/* Full-Width Standalone Selectivity Sweep View when top tab 'selectivity' is active */}
      {mode === "selectivity" && (
        <div className="bg-[#0d1424] border border-violet-500/35 rounded-xl p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Multi-Target On-Target vs. Off-Target Selectivity Sweep
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {domainProfile.startsWith("pharma")
                  ? `Docks ${nameInput || smilesInput} across domain-tailored clinical on-targets alongside human hERG & CYP3A4 safety off-targets. Click any row to open its 3D pocket pose.`
                  : `Docks ${nameInput || smilesInput} across on-target crop-protection sites alongside human hERG & CYP3A4 off-targets. Click any row to open its 3D pocket pose.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectRes && (
                <SaveToNotebookButton
                  entryKey={`sel-${smilesInput}-${selectRes.results.length}`}
                  label="Save Sweep"
                  buildPayload={() => {
                    const sorted = [...selectRes.results]
                      .filter((r) => r.best_affinity_kcal_mol != null)
                      .sort((a, b) => (a.best_affinity_kcal_mol ?? 0) - (b.best_affinity_kcal_mol ?? 0));
                    const topHit = sorted[0];
                    const offHits = sorted.filter((r) => r.is_off_target);
                    return {
                      title: `8-Target Selectivity Sweep: ${nameInput || smilesInput.slice(0, 20)}`,
                      category: "lab_note",
                      status: "active_hypothesis",
                      active_smiles: smilesInput,
                      active_name: nameInput || "",
                      tags: ["selectivity-sweep", "docking"],
                      molecules: [
                        {
                          smiles: smilesInput,
                          name: nameInput || smilesInput.slice(0, 24),
                          role: "Lead",
                        },
                      ],
                      metrics: [
                        ...(topHit ? [{ label: `Top (${topHit.pdb_id})`, value: `${topHit.best_affinity_kcal_mol} kcal`, tone: "emerald" }] : []),
                        ...offHits.slice(0, 2).map((o) => ({
                          label: `Off-Target (${o.pdb_id})`,
                          value: `${o.best_affinity_kcal_mol} kcal`,
                          tone: (o.best_affinity_kcal_mol ?? 0) <= -8.0 ? "rose" : "amber",
                        })),
                      ],
                      content: `## Multi-Target Selectivity Sweep — ${nameInput || smilesInput}\n\n${sorted.map((r) => `- **${r.pdb_id} · ${r.target_name}**${r.is_off_target ? " *(Off-Target)*" : ""}: ${r.best_affinity_kcal_mol} kcal/mol`).join("\n")}`,
                    };
                  }}
                />
              )}
              <button
                type="button"
                disabled={selectLoading}
                onClick={() => void handleRunSelectivity(Boolean(selectRes))}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-100 font-semibold disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${selectLoading ? "animate-spin" : ""}`} />
                {selectLoading ? `Sweeping (${formatElapsed(selectElapsed)})` : selectRes ? "Re-run Sweep" : "Run 8-Target Sweep"}
              </button>
            </div>
          </div>
          {selectErr && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300 text-[11px]">
              {selectErr}
            </div>
          )}
          {selectRes ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {selectRes.results.map((r) => {
                const aff = r.best_affinity_kcal_mol;
                const barPct = aff != null ? Math.min(100, Math.max(8, (-aff / 12.0) * 100)) : 0;
                return (
                  <button
                    key={r.pdb_id}
                    type="button"
                    disabled={aff == null || dockLoading}
                    onClick={() => void handleRunDocking(r.pdb_id, false)}
                    className="w-full text-left bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/45 rounded-lg px-3.5 py-2.5 space-y-1.5 transition disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-cyan-300">{r.pdb_id}</span>
                        {r.moa_code && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9px] font-bold text-emerald-200">
                            {r.moa_code}
                          </span>
                        )}
                        <span className="font-semibold text-slate-100 truncate">{r.target_name}</span>
                        {r.is_off_target && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-bold text-rose-200 uppercase">
                            Off-Target
                          </span>
                        )}
                      </div>
                      <span className={`font-bold tabular-nums ${aff != null && r.is_off_target && aff <= -7.0 ? "text-rose-300" : "text-emerald-300"}`}>
                        {aff != null ? `${aff.toFixed(2)} kcal` : "—"}
                      </span>
                    </div>
                    {aff != null && (
                      <div className="h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${
                            r.is_off_target && aff <= -7.0
                              ? "bg-rose-500"
                              : aff <= -7.5
                              ? "bg-emerald-400"
                              : "bg-cyan-400"
                          }`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    )}
                    {r.top_residues && r.top_residues.length > 0 && (
                      <div className="text-[10px] text-slate-400">
                        Key contacts: <span className="font-mono text-slate-300">{r.top_residues.join(", ")}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-8 text-center text-slate-400 border border-dashed border-slate-800 rounded-xl">
              Click <strong>Run 8-Target Sweep</strong> to compare on-target crop-protection affinity against hERG and CYP3A4 off-target liabilities.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
