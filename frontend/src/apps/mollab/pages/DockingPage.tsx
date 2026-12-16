import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Box, Cpu, Download, FileUp, Layers, Lightbulb, Play, RefreshCw, ShieldAlert, SlidersHorizontal, Sparkles } from "lucide-react";
import { mollabApi } from "../api";
import { InfoTooltip } from "../components/InfoTooltip";
import { PmiTriangleChart } from "../components/PmiTriangleChart";
import { Viewer3D } from "../components/Viewer3D";
import { WorkbenchDecisionStrip } from "../components/WorkbenchDecisionStrip";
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
  onChangeActive: (smiles: string, name: string) => void;
}

const INTER_BADGE: Record<string, string> = {
  "H-Bond": "bg-amber-500/20 border-amber-500/45 text-amber-200",
  "Salt Bridge": "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200",
  Hydrophobic: "bg-cyan-500/20 border-cyan-500/45 text-cyan-200",
  Clash: "bg-rose-500/20 border-rose-500/45 text-rose-200",
};

export const DockingPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  learningMode = false,
  onChangeActive,
}) => {
  const [mode, setMode] = useState<"docking" | "cofolding">("docking");
  const [dockLens, setDockLens] = useState<"plif" | "selectivity" | "tsr" | "conformers">("plif");
  const [smilesInput, setSmilesInput] = useState(activeSmiles);
  const [nameInput, setNameInput] = useState(activeName);

  const [targets, setTargets] = useState<DockingTargetItem[]>([]);
  const [targetFilter, setTargetFilter] = useState<"all" | "hrac" | "frac" | "irac" | "pharma">("all");
  const [selectedPdb, setSelectedPdb] = useState(() =>
    domainProfile.startsWith("agro_") ? "6J63" : "3LN1"
  );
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

  const confSeqRef = useRef(0);
  const dockSeqRef = useRef(0);
  const selSeqRef = useRef(0);
  const syncedSmiRef = useRef<string | null>(null);
  const prevDomainRef = useRef(domainProfile);

  useEffect(() => {
    if (prevDomainRef.current !== domainProfile) {
      prevDomainRef.current = domainProfile;
      setSelectedPdb(domainProfile.startsWith("agro_") ? "6J63" : "3LN1");
      setCustomPdb("");
    }
  }, [domainProfile]);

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
        if (pairs.length > 0) setSelectedPairTarget(pairs[0].target_pdb_id);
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

  const handleRunDocking = async (pdbOverride?: string, force = false) => {
    const clean = smilesInput.trim();
    if (!clean) return;
    const seq = ++dockSeqRef.current;
    const pdbToRun = (pdbOverride || effectivePdb).trim().toUpperCase();
    if (pdbOverride) {
      setSelectedPdb(pdbToRun);
      setCustomPdb("");
    }
    setDockLoading(true);
    setDockErr(null);
    try {
      const res = await mollabApi.runDocking({
        smiles: clean,
        pdb_id: pdbToRun,
        num_poses: 5,
        conformer_count: conformerCount,
        box_size: boxSize,
        force,
      });
      if (seq !== dockSeqRef.current) return;
      setDockRes(res);
      setSelectedPoseIdx(0);
      setDockLens("plif");
      syncedSmiRef.current = res.ligand_smiles;
      const changed = res.ligand_smiles !== activeSmiles;
      onChangeActive(res.ligand_smiles, nameInput.trim() || res.ligand_smiles.slice(0, 24));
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
      setDockLens("selectivity");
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

  const handleRunTsrScan = async (force = false) => {
    const clean = smilesInput.trim();
    if (!clean) return;
    setTsrLoading(true);
    setTsrErr(null);
    try {
      const res = await mollabApi.runDockingResistanceScan({
        smiles: clean,
        pdb_id: effectivePdb,
        conformer_count: Math.min(12, Math.max(4, conformerCount)),
        box_size: boxSize,
        force,
      });
      setTsrRes(res);
      setDockLens("tsr");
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
    <div className="space-y-5">
      {/* Target & GPU Docking / Flexible Co-Folding Controls */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode("docking")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition ${
                  mode === "docking"
                    ? "bg-emerald-500/20 text-emerald-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                Rigid Vina Docking
              </button>
              <button
                type="button"
                onClick={() => setMode("cofolding")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition ${
                  mode === "cofolding"
                    ? "bg-violet-500/20 text-violet-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Flexible Co-Folding (Boltz-2 / AF3)
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              {mode === "docking"
                ? "ETKDGv3 + PyTorch Vina scoring & 6-DOF Adam inside RCSB crystal pockets"
                : "Induced-fit protein-ligand co-folding prep, Boltz-2 / AF3 export & mmCIF/PDB 3D PLIF viewer"}
            </p>
          </div>

          {mode === "docking" && dockRes && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] text-emerald-200 font-semibold">
                <Cpu className="w-3 h-3" />
                {dockRes.device}
                {dockRes.cached ? " · Cached" : ` · ${(dockRes.runtime_ms / 1000).toFixed(2)}s`}
              </span>
              <button
                type="button"
                disabled={dockLoading}
                onClick={() => void handleRunDocking(dockRes.pdb_id, true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
              >
                <RefreshCw className={`w-3 h-3 ${dockLoading ? "animate-spin" : ""}`} />
                Re-run GPU
              </button>
            </div>
          )}
        </div>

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
                  { id: "pharma", label: "Human" },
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
                <optgroup label="Human / Mammalian &amp; Off-Targets">
                  {filteredTargets
                    .filter((t) => t.domain !== "agro")
                    .map((t) => (
                      <option key={t.pdb_id} value={t.pdb_id}>
                        {t.pdb_id} — {t.name}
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
              <button
                type="button"
                disabled={dockLoading || selectLoading}
                onClick={() => void handleRunSelectivity(false)}
                title="Dock across all 8 targets (including hERG & CYP3A4 off-targets)"
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold whitespace-nowrap disabled:opacity-50"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {selectLoading ? `Sweep... (${formatElapsed(selectElapsed)})` : "8-Target"}
              </button>
            </div>
          </div>
        </div>

        {mode === "docking" ? (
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
                          disabled={tsrLoading || dockLoading}
                          onClick={() => void handleRunTsrScan(Boolean(tsrRes))}
                          className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-100 text-[10.5px] font-semibold disabled:opacity-50"
                        >
                          <Sparkles className={`w-3 h-3 ${tsrLoading ? "animate-pulse" : ""}`} />
                          {tsrLoading
                            ? `Scanning TSR (${formatElapsed(tsrElapsed)})`
                            : tsrRes
                            ? "Re-run WT vs. Mutant TSR"
                            : "Run WT vs. Mutant TSR (ΔΔG)"}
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
                    {gpuStatus.boltz_installed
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
                  Prepare YAML &amp; AF3 JSON
                </button>
                <button
                  type="button"
                  disabled={cofoldLoading}
                  onClick={() => void handleRunCofolding()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {cofoldLoading
                    ? `Running Co-Fold... (${formatElapsed(cofoldElapsed)})`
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
                    Runs or prepares paired Boltz-2 inputs for primary agro target vs. mammalian homolog to measure ΔipTM margin.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedPairTarget}
                    onChange={(e) => setSelectedPairTarget(e.target.value)}
                    className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-indigo-100 text-[11px]"
                  >
                    {(selectivityPairs.length > 0
                      ? selectivityPairs
                      : [{ target_pdb_id: "6J63", target_label: "Plant HPPD (HRAC 27)", offtarget_pdb_id: "3ISQ", offtarget_label: "Human HPPD Homolog", moa_code: "HRAC 27" }]
                    ).map((p) => (
                      <option key={p.target_pdb_id} value={p.target_pdb_id}>
                        {p.target_pdb_id} ({p.target_label}) vs {p.offtarget_pdb_id} ({p.offtarget_label})
                      </option>
                    ))}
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

      {/* Decision & Provenance Strip */}
      {mode === "docking" && dockRes && activePose && (() => {
        const aff = activePose.affinity_kcal_mol;
        const verdict = aff <= -8.5 ? "go" : aff <= -6.5 ? "caution" : "stop";
        const verdictLabel =
          aff <= -8.5 ? "Strong Binding Pose" : aff <= -6.5 ? "Moderate Affinity" : "Weak Pocket Fit";
        return (
          <WorkbenchDecisionStrip
            verdict={verdict}
            verdictLabel={verdictLabel}
            summary={`${dockRes.pdb_id} · ${dockRes.target_name} pose #${activePose.pose_rank} (${dockRes.device})`}
            metrics={[
              {
                label: "Best Affinity",
                value: `${aff.toFixed(2)} kcal/mol`,
                tone: aff <= -8.5 ? "emerald" : aff <= -6.5 ? "amber" : "rose",
              },
              { label: "Target PDB", value: dockRes.pdb_id, tone: "cyan" },
              { label: "Poses", value: `${dockRes.poses.length}`, tone: "slate" },
              ...(tsrRes
                ? [
                    {
                      label: "TSR Max Shift",
                      value: `${Math.max(...tsrRes.mutants.map((m) => m.delta_delta_g), 0).toFixed(2)} kcal`,
                      tone: "amber" as const,
                    },
                  ]
                : []),
            ]}
            provenance={{
              kind: "insilico",
              label: "IN SILICO · 3D DOCK",
              detail: `ETKDGv3 + AutoDock Vina / GPU scoring on ${dockRes.device}`,
            }}
          />
        );
      })()}

      {/* Split 3D Pocket Workbench (Sticky Left 3D Pocket + Right 4-Lens Rail) */}
      {mode === "docking" && (dockRes || selectRes || tsrRes || confRes) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Sticky 3D Receptor-Ligand Pocket */}
          <div className="lg:col-span-6 xl:col-span-7 lg:sticky lg:top-4 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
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
                  pocketCenter={dockRes.pocket_center}
                  interactions={activePose.interactions}
                  height={420}
                  showCartoon={showCartoon}
                  showSurface={showSurface}
                  showPocketSticks={showPocketSticks}
                  showHbonds={showHbonds}
                />

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {dockRes.poses.map((p, idx) => (
                    <button
                      key={p.pose_rank}
                      type="button"
                      onClick={() => setSelectedPoseIdx(idx)}
                      className={`text-left rounded-lg border p-2.5 transition ${
                        selectedPoseIdx === idx
                          ? "bg-emerald-500/15 border-emerald-500/50"
                          : "bg-slate-900/70 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <div className="text-[10px] text-slate-400">Pose #{p.pose_rank}</div>
                      <div className="text-sm font-bold text-emerald-300 tabular-nums">
                        {p.affinity_kcal_mol} kcal
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        LE {p.ligand_efficiency} · {p.hbond_count} H-bonds
                      </div>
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
          <div className="lg:col-span-6 xl:col-span-5 space-y-3">
            {/* 4-Lens Pocket Bar */}
            <div className="bg-[#080d1a]/95 border border-slate-800 rounded-xl p-1.5 flex flex-wrap items-center gap-1 text-[11px]">
              {[
                { id: "plif" as const, label: "1 · Contacts & PLIF", badge: activePose ? `${activePose.interactions.length}` : null },
                { id: "selectivity" as const, label: "2 · 8-Target Selectivity", badge: selectRes ? `${selectRes.results.length}` : null },
                { id: "tsr" as const, label: "3 · Mutant ΔΔG (TSR)", badge: tsrRes ? `${tsrRes.tsr_resilience_score}/100` : null },
                { id: "conformers" as const, label: "4 · Conformers & PMI", badge: confRes ? `${confRes.conformers.length}` : null },
              ].map((lt) => (
                <button
                  key={lt.id}
                  type="button"
                  onClick={() => setDockLens(lt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold transition ${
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

                    <InfoTooltip term="plif" showIcon>
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        3D Protein-Ligand Interaction Fingerprint ({activePose.interactions.length})
                      </h4>
                    </InfoTooltip>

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

                    {activePose.interactions.length === 0 ? (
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
                    )}
                  </>
                ) : (
                  <div className="text-xs text-slate-400 py-4 text-center">
                    Click <strong>Dock Pocket Now</strong> on the left to inspect binding energy, strain, and residue contacts.
                  </div>
                )}
              </div>
            )}

            {/* Lens 2: 8-Target GPU Selectivity */}
            {dockLens === "selectivity" && (
              <div className="bg-[#0d1424] border border-violet-500/35 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <InfoTooltip term="selectivity_panel" showIcon>
                      <h3 className="text-sm font-semibold text-slate-100">
                        8-Target Selectivity &amp; Off-Target Sweep
                      </h3>
                    </InfoTooltip>
                    {selectRes && (
                      <p className="text-[11px] text-slate-400">
                        Click any row to swap its docked 3D complex on the left ({selectRes.device} · {(selectRes.runtime_ms / 1000).toFixed(2)}s)
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={selectLoading}
                    onClick={() => void handleRunSelectivity(Boolean(selectRes))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 text-[11px] font-semibold"
                  >
                    <RefreshCw className={`w-3 h-3 ${selectLoading ? "animate-spin" : ""}`} />
                    {selectRes ? "Re-run All" : "Run 8-Target Sweep"}
                  </button>
                </div>

                {selectRes ? (
                  <div className="space-y-2 max-h-[460px] overflow-y-auto pr-0.5">
                    {selectRes.results.map((r) => {
                      const aff = r.best_affinity_kcal_mol;
                      const barPct = aff != null ? Math.min(100, Math.max(8, (-aff / 12.0) * 100)) : 0;
                      return (
                        <button
                          key={r.pdb_id}
                          type="button"
                          disabled={aff == null || dockLoading}
                          onClick={() => void handleRunDocking(r.pdb_id, false)}
                          className="w-full text-left bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/45 rounded-lg px-3 py-2 space-y-1 transition disabled:opacity-50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono font-bold text-cyan-300">{r.pdb_id}</span>
                              {r.moa_code && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[9px] font-bold text-emerald-200 shrink-0">
                                  {r.moa_code}
                                </span>
                              )}
                              <span className="font-semibold text-slate-100 truncate">{r.target_name}</span>
                              {r.is_off_target && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-bold text-rose-200 uppercase shrink-0">
                                  Off-Target
                                </span>
                              )}
                            </div>
                            <span
                              className={`font-bold tabular-nums shrink-0 ${
                                aff != null && r.is_off_target && aff <= -7.0 ? "text-rose-300" : "text-emerald-300"
                              }`}
                            >
                              {aff != null ? `${aff.toFixed(2)} kcal` : "—"}
                            </span>
                          </div>
                          {aff != null ? (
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
                          ) : (
                            <div className="text-[10px] text-rose-300 truncate">{r.error}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 py-4 text-center">
                    Click <strong>Run 8-Target Sweep</strong> to compare on-target potency vs. hERG / CYP3A4 off-target affinity.
                  </div>
                )}
              </div>
            )}

            {/* Lens 3: Mutant ΔΔG Resistance (TSR) */}
            {dockLens === "tsr" && (
              <div className="bg-[#0d1424] border border-amber-500/30 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Target-Site Resistance (WT vs. Mutant ΔΔG)
                    </h3>
                    <div className="text-[11px] text-slate-400">
                      Evaluates mutation resilience across field resistance alleles for {effectivePdb}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={tsrLoading || dockLoading}
                    onClick={() => void handleRunTsrScan(Boolean(tsrRes))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-100 text-[11px] font-semibold disabled:opacity-50"
                  >
                    <Sparkles className={`w-3 h-3 ${tsrLoading ? "animate-pulse" : ""}`} />
                    {tsrLoading ? `Scanning (${formatElapsed(tsrElapsed)})` : tsrRes ? "Re-run TSR" : "Run TSR Scan"}
                  </button>
                </div>

                {tsrRes && tsrRes.pdb_id === effectivePdb ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
                      <span className="font-semibold text-amber-200">
                        WT {tsrRes.wt_affinity_kcal_mol} kcal/mol
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200">
                        Resilience: {tsrRes.tsr_resilience_score}/100
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">{tsrRes.summary_verdict}</div>
                    <div className="overflow-x-auto border border-slate-800 rounded-lg">
                      <table className="w-full text-[10.5px] text-left">
                        <thead className="bg-slate-950 text-slate-400 uppercase text-[9.5px]">
                          <tr>
                            <th className="px-2 py-1.5">Mutant</th>
                            <th className="px-2 py-1.5">WT Hit</th>
                            <th className="px-2 py-1.5">ΔΔG</th>
                            <th className="px-2 py-1.5">Fold</th>
                            <th className="px-2 py-1.5">Verdict</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          {tsrRes.mutants.map((m) => (
                            <tr key={`${m.mutation}-${m.residue}`}>
                              <td className="px-2 py-1.5 font-mono font-semibold text-slate-100">{m.mutation}</td>
                              <td className="px-2 py-1.5">
                                {m.wt_contact_present ? (
                                  <span className="text-amber-300 font-semibold">Yes</span>
                                ) : (
                                  <span className="text-slate-500">No</span>
                                )}
                              </td>
                              <td
                                className={`px-2 py-1.5 font-mono font-bold ${
                                  m.delta_delta_g <= 0.5
                                    ? "text-emerald-300"
                                    : m.delta_delta_g <= 1.5
                                    ? "text-amber-300"
                                    : "text-rose-300"
                                }`}
                              >
                                {m.delta_delta_g > 0 ? `+${m.delta_delta_g}` : m.delta_delta_g}
                              </td>
                              <td className="px-2 py-1.5 font-mono text-slate-300">{m.estimated_fold_loss}x</td>
                              <td className="px-2 py-1.5">
                                <span
                                  title={m.note}
                                  className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${
                                    m.verdict === "Resistance-Breaking"
                                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                                      : m.verdict === "Moderate Shift"
                                      ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                                      : m.verdict === "Resistance-Vulnerable"
                                      ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                                      : "bg-slate-900 border-slate-700 text-slate-400"
                                  }`}
                                >
                                  {m.verdict}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400 py-4 text-center">
                    {(activeTarget?.resistance_sites?.length ?? 0) > 0
                      ? "Click Run TSR Scan to measure mutant binding affinity shifts (ΔΔG)."
                      : "Select an agro/resistance target with annotated TSR alleles above to run a mutant scan."}
                  </div>
                )}
              </div>
            )}

            {/* Lens 4: 3D Conformer Ensemble & PMI Shape */}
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
    </div>
  );
};
