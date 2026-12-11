import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Bot,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  ExternalLink,
  Flame,
  FlaskConical,
  GitCompare,
  Lightbulb,
  MoreHorizontal,
  Network,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { DOMAIN_PROFILES, EXAMPLE_DRUGS, IS_STANDALONE, mollabApi } from "../api";
import { AdmetScorecard } from "../components/AdmetScorecard";
import { BoiledEggChart } from "../components/BoiledEggChart";
import { InfoTooltip } from "../components/InfoTooltip";
import { MoleculeSketcher } from "../components/MoleculeSketcher";
import { PhLogDCurve } from "../components/PhLogDCurve";
import { Viewer3D } from "../components/Viewer3D";
import { openPrintableDossier } from "../dossierPrint";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  AdmetEndpointItem,
  CellGemmaPerturbationResponse,
  CompoundProfileResponse,
  ConformersResponse,
  CropHazardDatasetsResponse,
  DomainProfileId,
  EnvFateAssessmentResponse,
  ExplainResponse,
  GhsHazardResponse,
  GpuEnginesStatusResponse,
  MedChemCopilotResponse,
  MetabolitesResponse,
  MoaDeepResponse,
  ProjectRecord,
  ReadAcrossResponse,
  TargetSelectivityResponse,
  TxGemmaConsensusResponse,
} from "../types";

interface Props {
  activeSmiles: string;
  activeName: string;
  domainProfile?: DomainProfileId;
  learningMode?: boolean;
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  onChangeProjectId?: (id: number | "") => void;
  onChangeActive: (smiles: string, name: string) => void;
  onOpenInPbpk: (smiles: string, name: string) => void;
  onOpenInDocking: (smiles: string, name: string) => void;
  onOpenInLeadLab: (smiles: string, name: string) => void;
  onOpenInAgent: (smiles: string, name: string) => void;
  onExplainInAgent?: (prompt: string, smiles?: string, name?: string) => void;
  onAddToCompare: (smiles: string, name: string) => void;
  onOpenPbpkOverlay: (compounds: { name: string; smiles: string }[]) => void;
  onLibraryChanged: () => void;
}

const ADMET_CATS = [
  "All",
  "Absorption",
  "Distribution",
  "Metabolism",
  "Excretion",
  "Toxicity",
  "Physicochemical",
] as const;

const STATUS_BADGE: Record<string, string> = {
  favorable: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300",
  moderate: "bg-amber-500/15 border-amber-500/40 text-amber-200",
  caution: "bg-rose-500/15 border-rose-500/40 text-rose-300",
  info: "bg-slate-800 border-slate-700 text-slate-300",
};

const ADMET_CAT_TERM: Record<string, string> = {
  Absorption: "admet_absorption",
  Distribution: "admet_distribution",
  Metabolism: "admet_metabolism",
  Excretion: "admet_excretion",
  Toxicity: "admet_toxicity",
  Physicochemical: "admet_physchem",
};

const CONF_BADGE: Record<string, string> = {
  High: "bg-emerald-500/20 border-emerald-500/45 text-emerald-200",
  Moderate: "bg-amber-500/20 border-amber-500/45 text-amber-200",
  Low: "bg-rose-500/20 border-rose-500/45 text-rose-200",
};

export const ProfilerPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  learningMode = false,
  projects,
  activeProjectId = "",
  onChangeProjectId: _onChangeProjectId,
  onChangeActive,
  onOpenInPbpk,
  onOpenInDocking,
  onOpenInLeadLab,
  onOpenInAgent,
  onExplainInAgent,
  onAddToCompare,
  onOpenPbpkOverlay,
  onLibraryChanged,
}) => {
  const [smilesInput, setSmilesInput] = useState(activeSmiles);
  const [nameInput, setNameInput] = useState(activeName);
  const [lookupInput, setLookupInput] = useState("");
  const [highlightAlerts, setHighlightAlerts] = useState(true);
  const [strictAlerts, setStrictAlerts] = useState(false);
  const [selectedAlertIdx, setSelectedAlertIdx] = useState<number | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<number | "">(
    activeProjectId || (projects[0]?.id ?? "")
  );
  const [sectionTab, setSectionTab] = useState<
    "hazards" | "fate" | "metabolism" | "admet" | "readacross" | "copilot"
  >("hazards");
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [showAllDescriptors, setShowAllDescriptors] = useState(false);
  const [showPermeationPanel, setShowPermeationPanel] = useState(true);
  const [showStudiesPanel, setShowStudiesPanel] = useState(true);
  const [showHazardAnalogs, setShowHazardAnalogs] = useState(true);
  const [metabSubView, setMetabSubView] = useState<"all" | "env" | "human">("all");
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  const [profile, setProfile] = useState<CompoundProfileResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const [admetCat, setAdmetCat] = useState<string>("All");
  const [admetFilter, setAdmetFilter] = useState<string>("all"); // all | flagged

  const [raData, setRaData] = useState<ReadAcrossResponse | null>(null);
  const [raLoading, setRaLoading] = useState(false);
  const [raErr, setRaErr] = useState<string | null>(null);

  const [aiData, setAiData] = useState<MedChemCopilotResponse | null>(null);
  const [aiObjective, setAiObjective] = useState(
    () =>
      DOMAIN_PROFILES.find((d) => d.id === domainProfile)?.defaultObjective ??
      "Improve oral bioavailability, solubility, and hERG/DILI safety margin while maintaining drug-likeness"
  );
  const [aiDeepReasoning, setAiDeepReasoning] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);

  const [gpuStatus, setGpuStatus] = useState<GpuEnginesStatusResponse | null>(null);
  const [txData, setTxData] = useState<TxGemmaConsensusResponse | null>(null);
  const [txAllowLlm, setTxAllowLlm] = useState(true);
  const [txLoading, setTxLoading] = useState(false);
  const [txErr, setTxErr] = useState<string | null>(null);

  const [cellLine, setCellLine] = useState("HepG2");
  const [cellDose, setCellDose] = useState(10);
  const [cellAllowLlm, setCellAllowLlm] = useState(true);
  const [cellData, setCellData] = useState<CellGemmaPerturbationResponse | null>(null);
  const [cellLoading, setCellLoading] = useState(false);
  const [cellErr, setCellErr] = useState<string | null>(null);

  const [structureView, setStructureView] = useState<"2d" | "explain" | "sketch" | "3d">("2d");
  const [explainMode, setExplainMode] = useState<"clogp" | "tpsa" | "alerts" | "admet">("clogp");
  const [explainEndpoint, setExplainEndpoint] = useState("hERG");
  const [explainData, setExplainData] = useState<ExplainResponse | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainErr, setExplainErr] = useState<string | null>(null);

  const [confData, setConfData] = useState<ConformersResponse | null>(null);
  const [confLoading, setConfLoading] = useState(false);
  const [confErr, setConfErr] = useState<string | null>(null);
  const [selectedConfIdx, setSelectedConfIdx] = useState(0);

  const [metabData, setMetabData] = useState<MetabolitesResponse | null>(null);
  const [metabLoading, setMetabLoading] = useState(false);
  const [metabErr, setMetabErr] = useState<string | null>(null);
  const [ghsData, setGhsData] = useState<GhsHazardResponse | null>(null);
  const [ghsLoading, setGhsLoading] = useState(false);
  const [hazardDs, setHazardDs] = useState<CropHazardDatasetsResponse | null>(null);
  const [hazardDsLoading, setHazardDsLoading] = useState(false);
  const [moaDeepData, setMoaDeepData] = useState<MoaDeepResponse | null>(null);
  const [moaDeepLoading, setMoaDeepLoading] = useState(false);
  const [moaDeepErr, setMoaDeepErr] = useState<string | null>(null);
  const [moaSelectData, setMoaSelectData] = useState<TargetSelectivityResponse | null>(null);
  const [moaSelectLoading, setMoaSelectLoading] = useState(false);
  const [moaSelectErr, setMoaSelectErr] = useState<string | null>(null);
  const [envFateData, setEnvFateData] = useState<EnvFateAssessmentResponse | null>(null);
  const [envFateLoading, setEnvFateLoading] = useState(false);
  const [envFateErr, setEnvFateErr] = useState<string | null>(null);
  const [envRateGHa, setEnvRateGHa] = useState<number>(100);
  const [envUsePattern, setEnvUsePattern] = useState<"foliar_spray" | "soil_incorporated" | "seed_treatment">("foliar_spray");
  const [envSoilPh, setEnvSoilPh] = useState<number>(6.5);
  const [envBufferM, setEnvBufferM] = useState<number>(5);
  const [envNumApps, setEnvNumApps] = useState<number>(1);
  const [envDegradateFilter, setEnvDegradateFilter] = useState<"all" | "hydrolysis" | "microbial" | "photolysis" | "traps">("all");
  const profileSeqRef = useRef(0);
  const tabsSectionRef = useRef<HTMLDivElement | null>(null);
  const profileElapsed = useElapsedSeconds(loading);
  const raElapsed = useElapsedSeconds(raLoading);
  const aiElapsed = useElapsedSeconds(aiLoading);
  const txElapsed = useElapsedSeconds(txLoading);
  const cellElapsed = useElapsedSeconds(cellLoading);
  const explainElapsed = useElapsedSeconds(explainLoading);
  const confElapsed = useElapsedSeconds(confLoading);
  const metabElapsed = useElapsedSeconds(metabLoading);

  useEffect(() => {
    if (activeProjectId !== "" && activeProjectId !== selectedProjectId) {
      setSelectedProjectId(activeProjectId);
    } else if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [activeProjectId, projects, selectedProjectId]);

  useEffect(() => {
    const match = DOMAIN_PROFILES.find((d) => d.id === domainProfile);
    if (!match) return;
    setAiObjective((prev) => {
      const fallbackPharma =
        "Improve oral bioavailability, solubility, and hERG/DILI safety margin while maintaining drug-likeness";
      const isDefault =
        prev === fallbackPharma || DOMAIN_PROFILES.some((d) => d.defaultObjective === prev);
      return isDefault ? match.defaultObjective : prev;
    });
  }, [domainProfile]);

  useEffect(() => {
    mollabApi
      .getGpuEnginesStatus()
      .then(setGpuStatus)
      .catch(() => {
        // non-fatal
      });
  }, []);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onDocClick = (ev: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(ev.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [actionsMenuOpen]);

  const runProfile = useCallback(
    async (smi: string, nm?: string, forceAdmet = false) => {
      const cleanSmi = smi.trim();
      if (!cleanSmi) return;
      const seq = ++profileSeqRef.current;
      setLoading(true);
      setErr(null);
      setSaveMsg(null);
      setSelectedAlertIdx(null);
      setRaData(null);
      setRaLoading(false);
      setRaErr(null);
      setAiData(null);
      setAiLoading(false);
      setAiErr(null);
      setExplainData(null);
      setExplainErr(null);
      setConfData(null);
      setConfErr(null);
      setMetabData(null);
      setMetabLoading(false);
      setMetabErr(null);
      setTxData(null);
      setTxErr(null);
      setCellData(null);
      setCellErr(null);
      setGhsData(null);
      setGhsLoading(true);
      setHazardDs(null);
      setHazardDsLoading(true);
      setMoaDeepData(null);
      setMoaDeepErr(null);
      setMoaDeepLoading(false);
      setMoaSelectData(null);
      setMoaSelectErr(null);
      setMoaSelectLoading(false);
      setEnvFateData(null);
      setEnvFateErr(null);
      setEnvFateLoading(true);
      try {
        const res = await mollabApi.profileCompound({
          smiles: cleanSmi,
          name: nm?.trim() || undefined,
          include_admet: true,
          force_admet: forceAdmet,
          domain_profile: domainProfile,
          alert_suites: strictAlerts
            ? ["pains", "brenk", "ich_m7", "reactive_dili", "agro_ecotox", "custom", "nih", "chembl"]
            : undefined,
        });
        if (seq !== profileSeqRef.current) return;
        setProfile(res);
        setSmilesInput(res.canonical_smiles);
        setNameInput(res.name);
        onChangeActive(res.canonical_smiles, res.name);

        // Hydrate live PubChem GHS hazard classifications asynchronously without blocking profile render
        mollabApi
          .getGhsHazards(res.canonical_smiles, forceAdmet)
          .then((ghs) => {
            if (seq === profileSeqRef.current) setGhsData(ghs);
          })
          .catch(() => {
            // non-fatal
          })
          .finally(() => {
            if (seq === profileSeqRef.current) setGhsLoading(false);
          });

        // Hydrate local ApisTox bee-tox & EFSA/EU watchlist read-across
        mollabApi
          .getCropHazardDatasets(res.canonical_smiles, 5)
          .then((dsRes) => {
            if (seq === profileSeqRef.current) setHazardDs(dsRes);
          })
          .catch(() => {
            // non-fatal
          })
          .finally(() => {
            if (seq === profileSeqRef.current) setHazardDsLoading(false);
          });

        // Hydrate Phase 1 Environmental Fate, Degradate Tree, Tier-1 RQ & EU/US/BR Scorecard
        mollabApi
          .assessEnvironmentalFate({
            smiles: res.canonical_smiles,
            application_rate_g_ha: envRateGHa,
            use_pattern: envUsePattern,
            soil_ph: envSoilPh,
            num_applications: envNumApps,
            buffer_zone_m: envBufferM,
            domain_profile: domainProfile,
            include_admet: true,
          })
          .then((efRes) => {
            if (seq === profileSeqRef.current) setEnvFateData(efRes);
          })
          .catch((e) => {
            if (seq === profileSeqRef.current) {
              setEnvFateErr(e instanceof Error ? e.message : "Environmental fate screening unavailable");
            }
          })
          .finally(() => {
            if (seq === profileSeqRef.current) setEnvFateLoading(false);
          });

        // Restore previously computed Read-Across / Copilot / Metabolites / TxGemma / CellGemma results from cache
        mollabApi
          .getCachedPanels(res.canonical_smiles)
          .then((cached) => {
            if (seq !== profileSeqRef.current) return;
            if (cached.read_across) setRaData(cached.read_across);
            if (cached.copilot) setAiData(cached.copilot);
            if (cached.metabolites) setMetabData(cached.metabolites);
            if (cached.txgemma) setTxData(cached.txgemma);
            if (cached.cellgemma) {
              setCellData(cached.cellgemma);
              if (cached.cellgemma.cell_line) setCellLine(cached.cellgemma.cell_line);
              if (cached.cellgemma.dose_um) setCellDose(cached.cellgemma.dose_um);
            }
            if (cached.env_fate) {
              setEnvFateData((prev) => prev ?? cached.env_fate ?? null);
            }
            if (cached.moa_deep) {
              setMoaDeepData((prev) => prev ?? cached.moa_deep ?? null);
            }
          })
          .catch(() => {
            // non-fatal
          });
      } catch (e) {
        if (seq === profileSeqRef.current) {
          setErr(e instanceof Error ? e.message : "Failed to profile SMILES");
          setGhsLoading(false);
          setHazardDsLoading(false);
        }
      } finally {
        if (seq === profileSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [onChangeActive, domainProfile, strictAlerts]
  );

  useEffect(() => {
    setSmilesInput(activeSmiles);
    setNameInput(activeName);
    if (!profile || profile.canonical_smiles !== activeSmiles) {
      void runProfile(activeSmiles, activeName, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles, activeName]);

  const handleResolveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupInput.trim();
    if (!q) return;
    setResolving(true);
    setErr(null);
    try {
      const resolved = await mollabApi.resolveName(q);
      setSmilesInput(resolved.canonical_smiles);
      setNameInput(resolved.name);
      await runProfile(resolved.canonical_smiles, resolved.name, false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not resolve compound name");
    } finally {
      setResolving(false);
    }
  };

  const handleSaveToLibrary = async () => {
    if (!profile) return;
    setSaveMsg(null);
    try {
      const saved = await mollabApi.saveCompound({
        project_id: selectedProjectId === "" ? null : Number(selectedProjectId),
        name: profile.name,
        smiles: profile.canonical_smiles,
        include_admet: true,
      });
      setSaveMsg(`Saved '${saved.name}' to ${saved.project_name || "Library"}.`);
      onLibraryChanged();
    } catch (e) {
      setSaveMsg(e instanceof Error ? e.message : "Save failed");
    }
  };

  const handleRunReadAcross = async (force = false) => {
    if (!profile) return;
    const reqSeq = profileSeqRef.current;
    setRaLoading(true);
    setRaErr(null);
    try {
      const res = await mollabApi.readAcross({
        smiles: profile.canonical_smiles,
        min_similarity: 0.45,
        limit: 8,
        include_chembl: true,
        force,
      });
      if (reqSeq === profileSeqRef.current) {
        setRaData(res);
      }
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setRaErr(e instanceof Error ? e.message : "Read-Across lookup failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) {
        setRaLoading(false);
      }
    }
  };

  const handleRunCopilot = async (force = false) => {
    if (!profile) return;
    const reqSeq = profileSeqRef.current;
    setAiLoading(true);
    setAiErr(null);
    try {
      const res = await mollabApi.optimizeWithAi({
        smiles: profile.canonical_smiles,
        objective: aiObjective,
        use_deep_reasoning: aiDeepReasoning,
        force,
      });
      if (reqSeq === profileSeqRef.current) {
        setAiData(res);
      }
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setAiErr(e instanceof Error ? e.message : "Gemini MedChem Copilot failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) {
        setAiLoading(false);
      }
    }
  };

  const handleRunTxConsensus = async (force = false) => {
    if (!profile) return;
    setTxLoading(true);
    setTxErr(null);
    try {
      const res = await mollabApi.runTxGemmaConsensus({
        smiles: profile.canonical_smiles,
        allow_gemini_second_opinion: txAllowLlm,
        force,
      });
      setTxData(res);
      mollabApi.getGpuEnginesStatus().then(setGpuStatus).catch(() => {});
    } catch (e) {
      setTxErr(e instanceof Error ? e.message : "TxGemma consensus evaluation failed");
    } finally {
      setTxLoading(false);
    }
  };

  const handleRunCellGemma = async (force = false) => {
    if (!profile) return;
    setCellLoading(true);
    setCellErr(null);
    try {
      const res = await mollabApi.runCellGemmaPerturbation({
        smiles: profile.canonical_smiles,
        cell_line: cellLine,
        dose_um: cellDose,
        allow_gemini_estimate: cellAllowLlm,
        force,
      });
      setCellData(res);
      mollabApi.getGpuEnginesStatus().then(setGpuStatus).catch(() => {});
    } catch (e) {
      setCellErr(e instanceof Error ? e.message : "CellGemma perturbation failed");
    } finally {
      setCellLoading(false);
    }
  };

  const handleUnloadGpuModels = async () => {
    try {
      await mollabApi.unloadGpuModels();
      const updated = await mollabApi.getGpuEnginesStatus();
      setGpuStatus(updated);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!profile || structureView !== "explain") return;
    let cancelled = false;
    setExplainLoading(true);
    setExplainErr(null);
    mollabApi
      .explainCompound({
        smiles: profile.canonical_smiles,
        mode: explainMode,
        endpoint: explainEndpoint,
      })
      .then((res) => {
        if (!cancelled) setExplainData(res);
      })
      .catch((e) => {
        if (!cancelled) setExplainErr(e instanceof Error ? e.message : "Explainability failed");
      })
      .finally(() => {
        if (!cancelled) setExplainLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile, structureView, explainMode, explainEndpoint]);

  useEffect(() => {
    if (!profile || structureView !== "3d") return;
    if (confData && confData.canonical_smiles === profile.canonical_smiles) return;
    let cancelled = false;
    setConfLoading(true);
    setConfErr(null);
    mollabApi
      .generateConformers({ smiles: profile.canonical_smiles, num_confs: 6 })
      .then((res) => {
        if (!cancelled) {
          setConfData(res);
          setSelectedConfIdx(0);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setConfErr(e instanceof Error ? e.message : "Could not generate 3D conformers.");
        }
      })
      .finally(() => {
        if (!cancelled) setConfLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile, structureView, confData]);

  const handleRunMetabolites = async (force = false) => {
    if (!profile) return;
    const reqSeq = profileSeqRef.current;
    setMetabLoading(true);
    setMetabErr(null);
    try {
      const res = await mollabApi.predictMetabolites({
        smiles: profile.canonical_smiles,
        include_admet: true,
        max_metabolites: 8,
        force,
      });
      if (reqSeq === profileSeqRef.current) {
        setMetabData(res);
      }
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setMetabErr(e instanceof Error ? e.message : "Metabolite prediction failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) {
        setMetabLoading(false);
      }
    }
  };

  const handleRunEnvFate = async (
    overrides?: Partial<{
      rate: number;
      usePattern: "foliar_spray" | "soil_incorporated" | "seed_treatment";
      soilPh: number;
      bufferM: number;
      numApps: number;
      force: boolean;
    }>
  ) => {
    if (!profile) return;
    const reqSeq = profileSeqRef.current;
    const rate = overrides?.rate ?? envRateGHa;
    const usePat = overrides?.usePattern ?? envUsePattern;
    const ph = overrides?.soilPh ?? envSoilPh;
    const buf = overrides?.bufferM ?? envBufferM;
    const apps = overrides?.numApps ?? envNumApps;
    setEnvFateLoading(true);
    setEnvFateErr(null);
    try {
      const res = await mollabApi.assessEnvironmentalFate({
        smiles: profile.canonical_smiles,
        application_rate_g_ha: rate,
        use_pattern: usePat,
        soil_ph: ph,
        num_applications: apps,
        buffer_zone_m: buf,
        domain_profile: domainProfile,
        include_admet: true,
        force: overrides?.force ?? false,
      });
      if (reqSeq === profileSeqRef.current) {
        setEnvFateData(res);
      }
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setEnvFateErr(e instanceof Error ? e.message : "Environmental fate assessment failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) {
        setEnvFateLoading(false);
      }
    }
  };

  const handleRunMoaDeep = async (force = false) => {
    if (!profile) return;
    const reqSeq = profileSeqRef.current;
    setMoaDeepLoading(true);
    setMoaDeepErr(null);
    try {
      const res = await mollabApi.predictMoaDeep({
        smiles: profile.canonical_smiles,
        top_k: 5,
        include_3d: true,
        force,
      });
      if (reqSeq === profileSeqRef.current) {
        setMoaDeepData(res);
      }
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setMoaDeepErr(e instanceof Error ? e.message : "Deep ML/3D MoA prediction failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) {
        setMoaDeepLoading(false);
      }
    }
  };

  const handleRunMoaSelectivity = async (force = false) => {
    if (!profile) return;
    const reqSeq = profileSeqRef.current;
    setMoaSelectLoading(true);
    setMoaSelectErr(null);
    const moaHint =
      moaDeepData?.top_k_ml_predictions?.[0]?.code_display ||
      hazardDs?.moa_prediction?.predicted_code ||
      undefined;
    try {
      const res = await mollabApi.lookupMoaSelectivity({
        smiles: profile.canonical_smiles,
        moa_code: moaHint && !moaHint.toLowerCase().includes("novel") ? moaHint : undefined,
        force,
      });
      if (reqSeq === profileSeqRef.current) {
        setMoaSelectData(res);
      }
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setMoaSelectErr(e instanceof Error ? e.message : "ChEMBL selectivity lookup failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) {
        setMoaSelectLoading(false);
      }
    }
  };

  const filteredEndpoints: AdmetEndpointItem[] = useMemo(() => {
    const eps = profile?.admet?.endpoints ?? [];
    return eps.filter((ep) => {
      if (admetCat !== "All" && ep.category !== admetCat) return false;
      if (admetFilter === "flagged" && ep.status !== "caution" && ep.status !== "moderate") {
        return false;
      }
      return true;
    });
  }, [profile?.admet?.endpoints, admetCat, admetFilter]);

  const d = profile?.descriptors;
  const isAgroMode = domainProfile.startsWith("agro_");

  const jumpToTab = useCallback(
    (tab: "hazards" | "fate" | "metabolism" | "admet" | "readacross" | "copilot") => {
      setSectionTab(tab);
      tabsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    []
  );

  const triageSummary = useMemo(() => {
    if (!profile) return null;
    const highAlertCount = profile.alerts.filter((a) => a.severity === "high").length;
    const totalAlerts = profile.alerts.length;
    const cutoffCount = profile.agro?.cutoff_flags?.length ?? 0;
    const highCutoff = profile.agro?.hazard_summary === "High";
    const euFlagged = Boolean(hazardDs?.efsa_regulatory.banned_or_flagged_proximity);
    const beeRisk = hazardDs?.bee_toxicity.risk_level ?? "Not Synced";
    const beeProb = hazardDs?.bee_toxicity.ml_toxic_prob;
    const aqRisk = hazardDs?.epa_ecotox?.aquatic_risk_level ?? "Not Synced";
    const minAqMgL = hazardDs?.epa_ecotox?.exact_match?.min_aquatic_mg_l ?? null;
    const edRisk = profile.agro?.endocrine_risk_level ?? "Unknown";
    const pmtStatus = envFateData?.pmt_status ?? profile.agro?.pmt_status ?? "Pass";
    const gusScore = envFateData?.exposure?.gus_at_ph ?? profile.agro?.gus_score ?? null;
    const trapCount = envFateData?.degradate_trap_count ?? 0;
    const ghsDanger = Boolean(ghsData?.found && ghsData.signal_word === "Danger");
    const ghsWarning = Boolean(ghsData?.found && ghsData.signal_word === "Warning");

    const pmtHigh = pmtStatus === "vPvM" || pmtStatus === "PMT" || pmtStatus.includes("TFA");
    const pmtMod = !pmtHigh && pmtStatus !== "Pass";

    const hasHigh =
      euFlagged ||
      highAlertCount > 0 ||
      (cutoffCount > 0 && highCutoff) ||
      beeRisk === "High" ||
      aqRisk.includes("High") ||
      edRisk === "High" ||
      pmtHigh ||
      ghsDanger;

    const hasModerate =
      !hasHigh &&
      (totalAlerts > 0 ||
        cutoffCount > 0 ||
        beeRisk === "Moderate" ||
        aqRisk.includes("Moderate") ||
        edRisk === "Moderate" ||
        pmtMod ||
        trapCount > 0 ||
        (gusScore != null && gusScore > 2.8) ||
        ghsWarning);

    const overallVerdict = hasHigh ? "High Concern" : hasModerate ? "Caution" : "Clean";
    const badgeCount =
      totalAlerts +
      cutoffCount +
      (euFlagged ? 1 : 0) +
      (beeRisk === "High" || beeRisk === "Moderate" ? 1 : 0) +
      (aqRisk.includes("High") || aqRisk.includes("Moderate") ? 1 : 0) +
      (edRisk === "High" || edRisk === "Moderate" ? 1 : 0) +
      (pmtStatus !== "Pass" ? 1 : 0);

    return {
      highAlertCount,
      totalAlerts,
      cutoffCount,
      highCutoff,
      euFlagged,
      beeRisk,
      beeProb,
      aqRisk,
      minAqMgL,
      edRisk,
      pmtStatus,
      gusScore,
      trapCount,
      ghsDanger,
      ghsWarning,
      overallVerdict,
      badgeCount,
    };
  }, [profile, hazardDs, ghsData, envFateData]);

  return (
    <div className="space-y-5">
      {/* Input & Lookup Controls */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 text-xs">
          <form onSubmit={handleResolveName} className="lg:col-span-4 flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Lookup drug name, CID, or CHEMBL ID..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              disabled={resolving}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 font-semibold shrink-0 disabled:opacity-50"
            >
              {resolving ? "..." : "Resolve"}
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runProfile(smilesInput, nameInput, false);
            }}
            className="lg:col-span-8 flex flex-wrap gap-2"
          >
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Name"
              className="w-48 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <input
              type="text"
              value={smilesInput}
              onChange={(e) => setSmilesInput(e.target.value)}
              placeholder="Enter SMILES (e.g. CN1C=NC2=C1C(=O)N(C(=O)N2C)C)"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200 placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              {loading ? `Predicting... (${formatElapsed(profileElapsed)})` : "Profile SMILES"}
            </button>
          </form>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {!domainProfile.startsWith("agro_") ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500 mr-1">Examples:</span>
              {EXAMPLE_DRUGS.map((ex) => (
                <button
                  key={ex.name}
                  type="button"
                  onClick={() => void runProfile(ex.smiles, ex.name, false)}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 text-slate-300 transition"
                  title={ex.tag}
                >
                  {ex.name}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-emerald-300/80">
              Agrochemical mode active — switch seeds from the header bar or paste any structure above.
            </div>
          )}

          {profile && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveToLibrary()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-semibold"
              >
                <Bookmark className="w-3.5 h-3.5" />
                Save
              </button>
              <button
                type="button"
                onClick={() => onOpenInPbpk(profile.canonical_smiles, profile.name)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold"
              >
                <Activity className="w-3.5 h-3.5" />
                Simulate PBPK
              </button>
              <button
                type="button"
                onClick={() => onOpenInDocking(profile.canonical_smiles, profile.name)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 font-semibold"
              >
                <Box className="w-3.5 h-3.5" />
                3D Dock
              </button>
              <div className="relative" ref={actionsMenuRef}>
                <button
                  type="button"
                  onClick={() => setActionsMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium"
                  title="Lead Lab, Agent, Compare, SDF & Dossier"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                  More
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {actionsMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-[#0d1424] border border-slate-700 shadow-2xl py-1 z-30 text-[11px]">
                    {!IS_STANDALONE && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setActionsMenuOpen(false);
                            onOpenInLeadLab(profile.canonical_smiles, profile.name);
                          }}
                          className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-amber-200 hover:bg-slate-800/80"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Open in Lead Lab
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionsMenuOpen(false);
                            onOpenInAgent(profile.canonical_smiles, profile.name);
                          }}
                          className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-teal-200 hover:bg-slate-800/80"
                        >
                          <Bot className="w-3.5 h-3.5" />
                          Ask Agent
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        onAddToCompare(profile.canonical_smiles, profile.name);
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/80"
                    >
                      <GitCompare className="w-3.5 h-3.5 text-cyan-300" />
                      + Add to Compare
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setActionsMenuOpen(false);
                        try {
                          await mollabApi.downloadSdf([
                            { name: profile.name, smiles: profile.canonical_smiles },
                          ]);
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : "SDF export failed");
                        }
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/80"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                      Download 3D SDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        openPrintableDossier(profile, metabData, raData, aiData);
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/80"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-400" />
                      Print Dossier
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
            {err}
          </div>
        )}
        {saveMsg && <div className="text-xs text-emerald-300">{saveMsg}</div>}
      </div>

      {/* Hazard & Regulatory Triage Strip */}
      {profile && triageSummary && (
        <div
          className={`bg-[#0d1424] border rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            triageSummary.overallVerdict === "High Concern"
              ? "border-rose-500/45"
              : triageSummary.overallVerdict === "Caution"
              ? "border-amber-500/40"
              : "border-emerald-500/35"
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => jumpToTab("hazards")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-bold uppercase text-[10.5px] tracking-wide transition hover:brightness-110 ${
                triageSummary.overallVerdict === "High Concern"
                  ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                  : triageSummary.overallVerdict === "Caution"
                  ? "bg-amber-500/20 border-amber-500/50 text-amber-200"
                  : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
              }`}
              title="Jump to Hazards & Ecotox tab"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{triageSummary.overallVerdict}</span>
            </button>

            {(triageSummary.totalAlerts > 0 || triageSummary.overallVerdict !== "Clean") && (
              <button
                type="button"
                onClick={() => jumpToTab("hazards")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.highAlertCount > 0
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.totalAlerts > 0
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-emerald-300"
                }`}
              >
                {triageSummary.totalAlerts === 0
                  ? "0 Alerts"
                  : `${triageSummary.totalAlerts} Alert${triageSummary.totalAlerts > 1 ? "s" : ""}${
                      triageSummary.highAlertCount > 0 ? ` (${triageSummary.highAlertCount} High)` : ""
                    }`}
              </button>
            )}

            {(triageSummary.euFlagged || triageSummary.cutoffCount > 0) && (
              <button
                type="button"
                onClick={() => jumpToTab("hazards")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.euFlagged || (triageSummary.cutoffCount > 0 && triageSummary.highCutoff)
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : "bg-amber-500/15 border-amber-500/45 text-amber-200"
                }`}
              >
                {triageSummary.euFlagged
                  ? hazardDs?.efsa_regulatory.exact_match?.regulatory_status || "EU Watchlist"
                  : `${triageSummary.cutoffCount} EU Cut-Off${triageSummary.cutoffCount > 1 ? "s" : ""}`}
              </button>
            )}

            {hazardDs?.bee_toxicity.dataset_synced && (
              <button
                type="button"
                onClick={() => jumpToTab("hazards")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.beeRisk === "High"
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.beeRisk === "Moderate"
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-emerald-300"
                }`}
              >
                Bee {triageSummary.beeRisk}
                {triageSummary.beeProb != null ? ` (${Math.round(triageSummary.beeProb * 100)}%)` : ""}
              </button>
            )}

            {hazardDs?.epa_ecotox?.dataset_synced && (
              <button
                type="button"
                onClick={() => jumpToTab("hazards")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.aqRisk.includes("High")
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.aqRisk.includes("Moderate")
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : triageSummary.aqRisk.includes("Low")
                    ? "bg-slate-900 border-slate-800 text-emerald-300"
                    : "bg-slate-900 border-slate-800 text-slate-400"
                }`}
              >
                Aq {triageSummary.aqRisk.replace("Neighbor ", "~")}
                {triageSummary.minAqMgL != null
                  ? ` (${triageSummary.minAqMgL < 0.01 ? triageSummary.minAqMgL.toExponential(1) : triageSummary.minAqMgL.toFixed(2)} mg/L)`
                  : ""}
              </button>
            )}

            {triageSummary.edRisk !== "Unknown" && (
              <button
                type="button"
                onClick={() => jumpToTab("hazards")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.edRisk === "High"
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.edRisk === "Moderate"
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-300"
                }`}
              >
                ED {triageSummary.edRisk}
              </button>
            )}

            {profile.agro?.mammalian_safety_score != null && (
              <button
                type="button"
                onClick={() => jumpToTab("admet")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  profile.agro.mammalian_safety_score < 45
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : profile.agro.mammalian_safety_score < 65
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-emerald-300"
                }`}
              >
                Mam {Math.round(profile.agro.mammalian_safety_score)}/100
              </button>
            )}

            {triageSummary.pmtStatus !== "Pass" && (
              <button
                type="button"
                onClick={() => jumpToTab("fate")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.pmtStatus === "vPvM" ||
                  triageSummary.pmtStatus === "PMT" ||
                  triageSummary.pmtStatus.includes("TFA")
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : "bg-amber-500/15 border-amber-500/45 text-amber-200"
                }`}
                title="EU CLP Persistent/Mobile/Toxic — view Fate & Regulatory tab"
              >
                CLP {triageSummary.pmtStatus}
              </button>
            )}

            {triageSummary.gusScore != null && triageSummary.gusScore >= 1.8 && (
              <button
                type="button"
                onClick={() => jumpToTab("fate")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.gusScore > 2.8
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : "bg-amber-500/15 border-amber-500/45 text-amber-200"
                }`}
                title="Gustafson GUS — view Fate & Regulatory tab"
              >
                GUS {triageSummary.gusScore.toFixed(1)}
              </button>
            )}

            {triageSummary.trapCount > 0 && (
              <button
                type="button"
                onClick={() => jumpToTab("metabolism")}
                className="px-2 py-1 rounded-lg border text-[10.5px] font-semibold bg-rose-500/15 border-rose-500/45 text-rose-200 transition hover:brightness-110"
                title="Degradate Killer Traps detected — view Metabolism & Degradates tab"
              >
                {triageSummary.trapCount} Deg. Trap{triageSummary.trapCount > 1 ? "s" : ""}
              </button>
            )}

            {ghsData?.found ? (
              <button
                type="button"
                onClick={() => jumpToTab("hazards")}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  triageSummary.ghsDanger
                    ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                    : triageSummary.ghsWarning
                    ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-800 text-slate-200"
                }`}
              >
                GHS {ghsData.signal_word || `${ghsData.h_statements.length} H-codes`}
              </button>
            ) : (
              ghsLoading && <span className="text-[10.5px] text-slate-500 px-1">Checking GHS...</span>
            )}
            {hazardDs?.moa_prediction?.dataset_synced && hazardDs.moa_prediction.predicted_code && (
              <button
                type="button"
                onClick={() => jumpToTab("hazards")}
                title={hazardDs.moa_prediction.predicted_moa_label || "Predicted Mode of Action"}
                className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold transition hover:brightness-110 ${
                  hazardDs.moa_prediction.novel_moa_candidate
                    ? "bg-violet-500/15 border-violet-500/45 text-violet-200"
                    : "bg-slate-900 border-slate-800 text-cyan-200"
                }`}
              >
                {hazardDs.moa_prediction.novel_moa_candidate
                  ? "Novel MoA?"
                  : hazardDs.moa_prediction.predicted_code}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {hazardDs?.epa_ecotox?.dtxsid && hazardDs.epa_ecotox.comptox_url && (
              <a
                href={hazardDs.epa_ecotox.comptox_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10.5px] font-semibold"
              >
                <span>CompTox ({hazardDs.epa_ecotox.dtxsid})</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {hazardDs?.epa_ecotox?.genra_url && (
              <a
                href={hazardDs.epa_ecotox.genra_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[10.5px] font-semibold"
              >
                <span>EPA GenRA</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {ghsData?.source_url && (
              <a
                href={ghsData.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10.5px]"
              >
                <span>PubChem CID {ghsData.cid}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Main Profile Hero: Structure Canvas (5 cols) + Domain-Adaptive Profile (7 cols) */}
      {profile && d && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* 2D / Explain / Sketch / 3D Structure Canvas */}
          <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-100 truncate">{profile.name}</h2>
                <div className="text-[11px] text-slate-400">
                  {profile.formula} ·{" "}
                  <InfoTooltip term="inchikey">
                    <span>
                      InChIKey:{" "}
                      <span className="font-mono text-slate-300">{profile.inchikey.slice(0, 14)}</span>
                    </span>
                  </InfoTooltip>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[10px]">
                {[
                  { id: "2d", label: "2D" },
                  { id: "explain", label: "Explain" },
                  { id: "sketch", label: "2D Sketch" },
                  { id: "3d", label: "3D" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStructureView(tab.id as any)}
                    className={`px-2.5 py-1 rounded font-semibold transition ${
                      structureView === tab.id
                        ? "bg-emerald-500/20 text-emerald-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {structureView === "2d" && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nextStrict = !strictAlerts;
                      setStrictAlerts(nextStrict);
                      if (profile) {
                        void mollabApi
                          .profileCompound({
                            smiles: profile.canonical_smiles,
                            name: profile.name,
                            include_admet: false,
                            domain_profile: domainProfile,
                            alert_suites: nextStrict
                              ? ["pains", "brenk", "ich_m7", "reactive_dili", "agro_ecotox", "custom", "nih", "chembl"]
                              : undefined,
                          })
                          .then((updated) => {
                            setSelectedAlertIdx(null);
                            setProfile((prev) =>
                              prev
                                ? { ...updated, admet: prev.admet, agro: updated.agro ?? prev.agro }
                                : updated
                            );
                          })
                          .catch(() => {});
                      }
                    }}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                      strictAlerts
                        ? "bg-violet-500/20 border-violet-500/45 text-violet-200"
                        : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {strictAlerts ? "+NIH/ChEMBL On" : "+Strict Suites"}
                  </button>
                  {profile.alerts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAlertIdx(null);
                        setHighlightAlerts((v) => !v);
                      }}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                        highlightAlerts || selectedAlertIdx !== null
                          ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                          : "bg-slate-900 border-slate-700 text-slate-400"
                      }`}
                    >
                      {selectedAlertIdx !== null
                        ? "Reset Focus"
                        : highlightAlerts
                        ? "Alerts Highlighted"
                        : "Highlight Alerts"}
                    </button>
                  )}
                </div>
              )}
            </div>

            {structureView === "2d" && (
              <div className="space-y-1">
                {selectedAlertIdx !== null && profile.alerts[selectedAlertIdx] && (
                  <div className="flex items-center justify-between text-[10.5px] bg-rose-500/10 border border-rose-500/35 text-rose-200 px-2 py-1 rounded">
                    <span className="truncate">
                      Focused: <strong>{profile.alerts[selectedAlertIdx].catalog}</strong> —{" "}
                      {profile.alerts[selectedAlertIdx].description}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedAlertIdx(null)}
                      className="text-slate-300 hover:text-white underline ml-2 shrink-0"
                    >
                      Show All
                    </button>
                  </div>
                )}
                <div
                  className="rounded-lg bg-white p-2 flex items-center justify-center overflow-hidden border border-slate-700"
                  dangerouslySetInnerHTML={{
                    __html:
                      selectedAlertIdx !== null && profile.alerts[selectedAlertIdx]?.svg
                        ? (profile.alerts[selectedAlertIdx].svg as string)
                        : highlightAlerts && profile.alerts.length > 0
                        ? profile.svg_alerts
                        : profile.svg,
                  }}
                />
              </div>
            )}

            {structureView === "explain" && (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { id: "clogp", label: "LogP Map" },
                    { id: "tpsa", label: "TPSA Map" },
                    { id: "alerts", label: "Alerts" },
                    { id: "admet", label: "GPU Tox" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setExplainMode(m.id as any)}
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                        explainMode === m.id
                          ? "bg-cyan-500/20 border-cyan-500/45 text-cyan-200"
                          : "bg-slate-900 border-slate-800 text-slate-400"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                  {explainMode === "admet" && (
                    <select
                      value={explainEndpoint}
                      onChange={(e) => setExplainEndpoint(e.target.value)}
                      className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-amber-200"
                    >
                      <option value="hERG">hERG</option>
                      <option value="DILI">DILI</option>
                      <option value="AMES">AMES</option>
                      <option value="CYP3A4_Veith">CYP3A4</option>
                      <option value="ClinTox">ClinTox</option>
                      <option value="BBB_Martins">BBB</option>
                      <option value="HIA_Hou">HIA</option>
                    </select>
                  )}
                </div>

                {explainLoading ? (
                  <div className="h-[220px] rounded-lg bg-slate-900/70 border border-slate-800 flex items-center justify-center text-cyan-300">
                    Computing atom-level attribution... ({formatElapsed(explainElapsed)})
                  </div>
                ) : explainErr ? (
                  <div className="text-rose-300 text-[11px]">{explainErr}</div>
                ) : (
                  explainData && (
                    <div className="space-y-1.5">
                      <div
                        className="rounded-lg bg-white p-2 flex items-center justify-center overflow-hidden border border-slate-700"
                        dangerouslySetInnerHTML={{ __html: explainData.svg }}
                      />
                      <div className="text-[10px] text-slate-300">
                        <InfoTooltip term={explainMode === "admet" ? "gpu_occlusion" : "crippen_map"}>
                          <span>{explainData.summary}</span>
                        </InfoTooltip>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[9.5px]">
                        <span className="text-rose-300">{explainData.legend_positive}</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-cyan-300">{explainData.legend_negative}</span>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {structureView === "sketch" && (
              <MoleculeSketcher
                smiles={profile.canonical_smiles}
                onApply={(newSmi) => {
                  setStructureView("2d");
                  void runProfile(newSmi, `${profile.name}-edit`, false);
                }}
              />
            )}

            {structureView === "3d" && (
              <div className="space-y-2 text-xs">
                {confLoading ? (
                  <div className="h-[220px] rounded-lg bg-slate-900/70 border border-slate-800 flex items-center justify-center text-cyan-300">
                    Generating ETKDGv3 3D conformers... ({formatElapsed(confElapsed)})
                  </div>
                ) : confErr ? (
                  <div className="h-[220px] rounded-lg bg-rose-500/10 border border-rose-500/35 flex items-center justify-center p-3 text-center text-rose-300">
                    {confErr}
                  </div>
                ) : confData && confData.conformers.length > 0 ? (
                  <>
                    <Viewer3D
                      ligandMolblock={confData.conformers[selectedConfIdx]?.molblock}
                      height={220}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                      <div className="flex flex-wrap gap-1">
                        {confData.conformers.slice(0, 5).map((c, idx) => (
                          <button
                            key={c.conf_id}
                            type="button"
                            onClick={() => setSelectedConfIdx(idx)}
                            className={`px-1.5 py-0.5 rounded border font-mono ${
                              selectedConfIdx === idx
                                ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                                : "bg-slate-900 border-slate-800 text-slate-400"
                            }`}
                          >
                            #{c.rank}
                          </button>
                        ))}
                      </div>
                      <InfoTooltip term="pmi_shape">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
                          3D: {confData.shape_class} (Rg {confData.radius_of_gyration}Å)
                        </span>
                      </InfoTooltip>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenInDocking(profile.canonical_smiles, profile.name)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-500/45 text-violet-200 font-semibold text-xs"
                    >
                      <Box className="w-3.5 h-3.5" />
                      Open in 3D &amp; GPU Docking Studio
                    </button>
                  </>
                ) : null}
              </div>
            )}

            <div className="text-[10px] font-mono text-slate-400 break-all bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <InfoTooltip term="smiles">
                <span className="text-slate-500 mr-1.5 font-sans">SMILES:</span>
              </InfoTooltip>
              {profile.canonical_smiles}
            </div>
          </div>

          {/* Right Column (7 cols): Domain-Adaptive Core Profile */}
          {isAgroMode && profile.agro ? (
            <div className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
              {/* Crop Protection Envelope */}
              <div className="bg-emerald-500/8 border border-emerald-500/35 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-300 uppercase text-[11px] tracking-wider">
                    Crop Protection / Agrochemical Envelope
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950/70 border border-emerald-500/30 text-[10.5px] text-cyan-200 font-semibold">
                    {profile.agro.mobility_class}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[
                    { label: "Tice Herbicide", ok: profile.agro.tice_herbicide_pass, score: profile.agro.herbicide_score },
                    { label: "Tice Fungicide", ok: profile.agro.tice_fungicide_pass, score: profile.agro.fungicide_score },
                    { label: "Tice Insecticide", ok: profile.agro.tice_insecticide_pass, score: profile.agro.insecticide_score },
                  ].map((t) => (
                    <div
                      key={t.label}
                      className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-1 ${
                        t.ok
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                          : "bg-slate-900/70 border-slate-800 text-slate-400"
                      }`}
                    >
                      <span className="text-[10.5px] font-medium truncate">{t.label}</span>
                      <span className="font-bold tabular-nums">{t.score}/100</span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div
                    className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5"
                    title={
                      profile.agro.log_koc_ph5 != null && profile.agro.log_koc_ph75 != null
                        ? `Soil pH 5.0: ${profile.agro.log_koc_ph5} | pH 6.5: ${profile.agro.log_koc} | pH 7.5: ${profile.agro.log_koc_ph75}`
                        : "Estimated Soil log Koc"
                    }
                  >
                    <div className="text-[10px] text-slate-400">Soil Koc &amp; GUS</div>
                    <div className="font-semibold text-slate-100 tabular-nums">
                      {profile.agro.log_koc}{" "}
                      <span className="text-[10px] text-slate-400">
                        {profile.agro.gus_score != null ? `(GUS ${profile.agro.gus_score})` : `(${profile.agro.leaching_risk})`}
                      </span>
                    </div>
                  </div>
                  <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400">Soil DT50 &amp; CLP</div>
                    <div
                      className={`font-semibold tabular-nums ${
                        profile.agro.pmt_status && profile.agro.pmt_status !== "Pass"
                          ? "text-amber-200"
                          : "text-slate-100"
                      }`}
                    >
                      {profile.agro.soil_dt50_days != null ? `${profile.agro.soil_dt50_days}d` : `BCF ${profile.agro.log_bcf}`}{" "}
                      <span className="text-[10px] text-slate-400">
                        {profile.agro.pmt_status ? `(${profile.agro.pmt_status})` : `(${profile.agro.aquatic_bioaccum_risk})`}
                      </span>
                    </div>
                  </div>
                  <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400">Mammalian Safety</div>
                    <div
                      className={`font-semibold tabular-nums ${
                        profile.agro.mammalian_safety_score == null
                          ? "text-slate-400"
                          : profile.agro.mammalian_safety_score >= 65
                          ? "text-emerald-300"
                          : profile.agro.mammalian_safety_score >= 45
                          ? "text-amber-200"
                          : "text-rose-300"
                      }`}
                    >
                      {profile.agro.mammalian_safety_score != null ? `${profile.agro.mammalian_safety_score}/100` : "—"}
                    </div>
                  </div>
                  <div className="bg-slate-950/60 border border-slate-800 rounded-lg px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400">Endocrine (Tox21)</div>
                    <div
                      className={`font-semibold ${
                        profile.agro.endocrine_risk_level === "High"
                          ? "text-rose-300"
                          : profile.agro.endocrine_risk_level === "Moderate"
                          ? "text-amber-200"
                          : profile.agro.endocrine_risk_level === "Low"
                          ? "text-emerald-300"
                          : "text-slate-400"
                      }`}
                    >
                      {profile.agro.endocrine_risk_level || "Unknown"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Compact Physicochemical & Solubility Grid */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                      Physicochemical &amp; Solubility Profile
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAllDescriptors((v) => !v)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-cyan-300"
                    >
                      {showAllDescriptors ? (
                        <>
                          Compact (6) <ChevronUp className="w-3 h-3" />
                        </>
                      ) : (
                        <>
                          All 12 <ChevronDown className="w-3 h-3" />
                        </>
                      )}
                    </button>
                  </div>
                  <span className="text-[10.5px] text-slate-400">
                    {profile.solubility.solubility_class} ·{" "}
                    <span className="capitalize text-slate-200">{profile.ionization.ionization_type}</span>
                    {profile.ionization.dominant_pka != null ? ` (pKa ${profile.ionization.dominant_pka})` : ""}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-3 gap-2 text-xs">
                  {(showAllDescriptors
                    ? [
                        { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                        { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                        { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                        { label: "ESOL logS", val: `${profile.solubility.esol_logs} (${profile.solubility.esol_mg_ml} mg/mL)`, term: "esol" },
                        { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                        { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                        { label: "HBD / HBA", val: `${d.hbd} / ${d.hba}`, term: "hbd_hba" },
                        { label: "Rot Bonds", val: `${d.rotb}`, term: "rotb" },
                        { label: "Fsp3", val: `${d.fsp3}`, term: "fsp3" },
                        { label: "Rings (Ar)", val: `${d.rings} (${d.aromatic_rings})`, term: "rings" },
                        { label: "Charge", val: `${d.formal_charge}`, term: "charge" },
                        { label: "QED", val: `${d.qed}`, term: "qed" },
                      ]
                    : [
                        { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                        { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                        { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                        { label: "ESOL logS", val: `${profile.solubility.esol_logs} (${profile.solubility.esol_mg_ml} mg/mL)`, term: "esol" },
                        { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                        { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                      ]
                  ).map((m) => (
                    <div
                      key={m.label}
                      className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1.5"
                    >
                      <div className="text-[10px] text-slate-500">
                        <InfoTooltip term={m.term}>{m.label}</InfoTooltip>
                      </div>
                      <div className="font-semibold text-slate-100 tabular-nums truncate" title={m.val}>
                        {m.val}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Physicochemical & MedChem Metrics (Pharma mode) */}
              <div className="md:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                      Physicochemical &amp; MedChem Profile
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAllDescriptors((v) => !v)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] text-cyan-300"
                    >
                      {showAllDescriptors ? (
                        <>
                          Compact (6) <ChevronUp className="w-3 h-3" />
                        </>
                      ) : (
                        <>
                          All 12 <ChevronDown className="w-3 h-3" />
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    <InfoTooltip term="lipinski">
                      <span
                        className={`px-1.5 py-0.5 rounded border font-semibold ${
                          profile.rules.lipinski_pass
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                        }`}
                      >
                        Ro5 {4 - profile.rules.lipinski_violations}/4
                      </span>
                    </InfoTooltip>
                    <InfoTooltip term="veber">
                      <span
                        className={`px-1.5 py-0.5 rounded border font-semibold ${
                          profile.rules.veber_pass
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                        }`}
                      >
                        Veber
                      </span>
                    </InfoTooltip>
                    <InfoTooltip term="egan">
                      <span
                        className={`px-1.5 py-0.5 rounded border font-semibold ${
                          profile.rules.egan_pass
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                        }`}
                      >
                        Egan
                      </span>
                    </InfoTooltip>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  {(showAllDescriptors
                    ? [
                        { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                        { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                        { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                        { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                        { label: "QED", val: `${d.qed}`, term: "qed" },
                        { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                        { label: "HBD / HBA", val: `${d.hbd} / ${d.hba}`, term: "hbd_hba" },
                        { label: "Rot Bonds", val: `${d.rotb}`, term: "rotb" },
                        { label: "CNS MPO", val: `${d.cns_mpo} / 6`, term: "cns_mpo" },
                        { label: "Fsp3", val: `${d.fsp3}`, term: "fsp3" },
                        { label: "Rings (Ar)", val: `${d.rings} (${d.aromatic_rings})`, term: "rings" },
                        { label: "Charge", val: `${d.formal_charge}`, term: "charge" },
                      ]
                    : [
                        { label: "MW", val: `${d.mw} g/mol`, term: "mw" },
                        { label: "cLogP", val: `${d.clogp}`, term: "clogp" },
                        { label: "LogD7.4", val: `${d.logd_74}`, term: "logd_74" },
                        { label: "TPSA", val: `${d.tpsa} Å²`, term: "tpsa" },
                        { label: "QED", val: `${d.qed}`, term: "qed" },
                        { label: "SA Score", val: `${d.sa_score} / 10`, term: "sa_score" },
                      ]
                  ).map((m) => (
                    <div
                      key={m.label}
                      className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-2"
                    >
                      <div className="text-[10px] text-slate-500">
                        <InfoTooltip term={m.term}>{m.label}</InfoTooltip>
                      </div>
                      <div className="font-semibold text-slate-100 tabular-nums">{m.val}</div>
                    </div>
                  ))}
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <InfoTooltip term="esol">
                      <span className="text-slate-400">ESOL Solubility</span>
                    </InfoTooltip>
                    <span className="font-semibold text-cyan-300">
                      logS {profile.solubility.esol_logs} · {profile.solubility.esol_mg_ml} mg/mL ({profile.solubility.solubility_class})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <InfoTooltip term="ionization">
                      <span className="text-slate-400">Ionization (pH 7.4)</span>
                    </InfoTooltip>
                    <span className="text-slate-200 capitalize font-medium">
                      {profile.ionization.ionization_type}
                      {profile.ionization.dominant_pka != null
                        ? ` (est. pKa ${profile.ionization.dominant_pka})`
                        : ""}
                    </span>
                  </div>
                </div>
              </div>

              {/* BOILED-Egg Permeation Chart */}
              <div className="md:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs gap-1">
                  <InfoTooltip term="boiled_egg" showIcon>
                    <span className="font-semibold uppercase tracking-wider text-slate-300">
                      BOILED-Egg
                    </span>
                  </InfoTooltip>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                      profile.boiled_egg.bbb_in_yolk
                        ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                        : profile.boiled_egg.hia_in_egg
                        ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                        : "bg-rose-500/20 border-rose-500/45 text-rose-200"
                    }`}
                  >
                    {profile.boiled_egg.region}
                  </span>
                </div>

                <BoiledEggChart
                  points={[
                    {
                      name: profile.name,
                      tpsa: profile.boiled_egg.tpsa,
                      wlogp: profile.boiled_egg.wlogp,
                      region: profile.boiled_egg.region,
                    },
                  ]}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Global Learning Mode Plain-English Takeaway */}
      {learningMode && profile && d && (
        <div className="bg-[#0d1424] border border-amber-500/35 border-l-4 border-l-amber-400 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-1 flex-1 min-w-[260px]">
            <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-300">
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Learning Mode · Plain-English Takeaway</span>
            </div>
            <p className="text-[11.5px] text-slate-300 leading-relaxed">
              <strong className="text-slate-100">{profile.name}</strong> (MW {d.mw}, cLogP {d.clogp}, TPSA {d.tpsa} Å²) is{" "}
              {d.clogp < 1 ? "fairly polar" : d.clogp <= 3.5 ? "in the balanced lipophilicity sweet spot" : "quite lipophilic (watch aqueous solubility)"}.{" "}
              {domainProfile.startsWith("agro_") && profile.agro ? (
                <>
                  In plants, its profile sits in the <strong className="text-cyan-200">{profile.agro.mobility_class}</strong> envelope (soil GUS{" "}
                  <strong>{triageSummary?.gusScore != null ? triageSummary.gusScore.toFixed(2) : "—"}</strong>{" "}
                  {triageSummary?.gusScore != null && triageSummary.gusScore > 2.8
                    ? "→ potential groundwater leacher"
                    : triageSummary?.gusScore != null && triageSummary.gusScore >= 1.8
                    ? "→ transitional soil mobility"
                    : "→ low leaching risk"}
                  ).
                </>
              ) : (
                <>
                  Permation sits in <strong className="text-cyan-200">{profile.boiled_egg.region}</strong> with SA {d.sa_score}/10 (
                  {d.sa_score <= 4 ? "easy to synthesize" : "moderate–complex synthesis"}).
                </>
              )}{" "}
              {triageSummary && triageSummary.totalAlerts > 0
                ? `Flagged ${triageSummary.totalAlerts} structural alert${triageSummary.totalAlerts === 1 ? "" : "s"} — use the 2D Explain view to see which functional group triggers risk.`
                : "Clean against standard structural alert filters."}
            </p>
          </div>
          {!IS_STANDALONE && onExplainInAgent && (
            <button
              type="button"
              onClick={() =>
                onExplainInAgent(
                  `Explain ${profile.name} (${profile.canonical_smiles}) to me in plain English: walk through its key descriptors, ${
                    domainProfile.startsWith("agro_") ? "plant mobility, soil leaching/fate, MoA, and ecotox alerts" : "oral/BBB permeation, ADMET flags, and PK profile"
                  }, and highlight the biggest lesson from this structure.`,
                  profile.canonical_smiles,
                  profile.name
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold shrink-0"
            >
              <Bot className="w-3.5 h-3.5" />
              Ask Agent to Explain →
            </button>
          )}
        </div>
      )}

      {/* Sticky 6-Tab Deep-Dive Workspace */}
      {profile && (
        <div
          ref={tabsSectionRef}
          className="sticky top-9 z-20 bg-[#080d1a]/95 backdrop-blur-md border border-slate-800 rounded-xl px-2.5 py-2 shadow-lg flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-1 overflow-x-auto min-w-0">
            {[
              {
                id: "hazards" as const,
                label: "Hazards & Ecotox",
                badge:
                  triageSummary && triageSummary.badgeCount > 0
                    ? `${triageSummary.badgeCount}`
                    : "Clean",
                badgeTone:
                  triageSummary?.overallVerdict === "High Concern"
                    ? "text-rose-300 border-rose-500/45"
                    : triageSummary?.overallVerdict === "Caution"
                    ? "text-amber-200 border-amber-500/45"
                    : "text-emerald-300 border-emerald-500/40",
              },
              {
                id: "fate" as const,
                label: "Fate & Regulatory",
                badge: envFateData
                  ? envFateData.pmt_status !== "Pass"
                    ? envFateData.pmt_status.replace(" Risk (TFA Degradate)", "·TFA")
                    : `GUS ${envFateData.exposure.gus_at_ph}`
                  : null,
                badgeTone:
                  envFateData && envFateData.pmt_status !== "Pass"
                    ? "text-rose-300 border-rose-500/45"
                    : envFateData && envFateData.exposure.gus_at_ph > 2.8
                    ? "text-amber-200 border-amber-500/45"
                    : "text-cyan-300 border-slate-700",
              },
              {
                id: "metabolism" as const,
                label: "Metabolism & Degradates",
                badge: envFateData
                  ? envFateData.degradate_trap_count > 0
                    ? `${envFateData.degradate_trap_count} Trap${envFateData.degradate_trap_count > 1 ? "s" : ""}`
                    : `${envFateData.degradates.length}`
                  : metabData
                  ? `${metabData.metabolites.length}`
                  : null,
                badgeTone:
                  envFateData && envFateData.degradate_trap_count > 0
                    ? "text-rose-300 border-rose-500/45"
                    : "text-cyan-300 border-slate-700",
              },
              {
                id: "admet" as const,
                label: "ADMET & Permeation",
                badge: profile.admet?.endpoints.length ? `${profile.admet.endpoints.length}` : profile.boiled_egg.region,
                badgeTone: "text-cyan-300 border-slate-700",
              },
              {
                id: "readacross" as const,
                label: "Read-Across & GPU",
                badge: raData ? `${raData.analogs.length}` : txData || cellData ? "Ready" : null,
                badgeTone: "text-cyan-300 border-slate-700",
              },
              {
                id: "copilot" as const,
                label: "AI Copilot",
                badge: aiData ? `${aiData.proposals.length}` : null,
                badgeTone: "text-cyan-300 border-slate-700",
              },
            ].map((tab) => {
              const active = sectionTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 transition ${
                    active
                      ? "bg-emerald-500/20 border border-emerald-500/45 text-emerald-200"
                      : "border border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/70"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`px-1.5 py-0.2 rounded bg-slate-900/90 border text-[10px] font-mono ${tab.badgeTone}`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {triageSummary && (
            <div className="hidden xl:flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/80 border border-slate-800 text-[10.5px] shrink-0 max-w-[180px]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  triageSummary.overallVerdict === "High Concern"
                    ? "bg-rose-400"
                    : triageSummary.overallVerdict === "Caution"
                    ? "bg-amber-400"
                    : "bg-emerald-400"
                }`}
              />
              <span className="font-semibold text-slate-200 truncate" title={profile.name}>
                {profile.name}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Tab 1: Consolidated Hazards, Structural Alerts, GHS & Multi-Taxa Ecotox Workspace */}
      {profile && sectionTab === "hazards" && (
        <div className="space-y-4 text-xs">
          {/* Row 1: Structural Alerts | EU Cut-Offs, Tox21 Endocrine & PubChem GHS */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* Structural Alerts & Remediation */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Structural Alerts &amp; Liability Remediation
                  </h3>
                </div>
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                    profile.alerts.length === 0
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : profile.alerts.some((a) => a.severity === "high")
                      ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                      : "bg-amber-500/20 border-amber-500/45 text-amber-200"
                  }`}
                >
                  {profile.alerts.length === 0 ? "0 Alerts" : `${profile.alerts.length} Flagged`}
                </span>
              </div>

              {profile.alerts.length === 0 ? (
                <div className="bg-emerald-500/8 border border-emerald-500/30 rounded-lg p-3 flex items-center gap-2 text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Clean across active PAINS, Brenk, ICH M7, Reactive/DILI, and Agrochemical Ecotox SMARTS suites.
                    {!strictAlerts && " Toggle +Strict Suites above the 2D structure to include NIH & ChEMBL filters."}
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-[11px] text-slate-400">
                    Click any alert below to highlight offending atoms in the 2D structure above.
                  </div>
                  {profile.alerts.map((al, i) => {
                    const sev = al.severity || "medium";
                    const focused = selectedAlertIdx === i;
                    const cls =
                      sev === "high"
                        ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                        : sev === "info"
                        ? "bg-violet-500/12 border-violet-500/40 text-violet-200"
                        : "bg-amber-500/12 border-amber-500/40 text-amber-200";
                    return (
                      <div
                        key={`${al.catalog}-${al.description}-${i}`}
                        onClick={() => {
                          setStructureView("2d");
                          setSelectedAlertIdx(focused ? null : i);
                        }}
                        className={`cursor-pointer rounded-lg border px-3 py-2 space-y-1 transition ${cls} ${
                          focused ? "ring-1 ring-white/50" : "hover:brightness-110"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-bold uppercase text-[9.5px] px-1.5 py-0.5 rounded bg-slate-950/60">
                              {sev}
                            </span>
                            <span className="truncate font-medium">
                              <strong>{al.catalog}:</strong> {al.description}
                            </span>
                          </div>
                          {!IS_STANDALONE && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenInLeadLab(profile.canonical_smiles, profile.name);
                              }}
                              className="shrink-0 text-[10px] px-2 py-0.5 rounded bg-slate-950/75 hover:bg-slate-900 border border-slate-700 text-emerald-300 font-semibold"
                            >
                              Fix in Lead Lab
                            </button>
                          )}
                        </div>
                        {al.remediation && (
                          <div className="text-[10.5px] text-slate-300/90 pl-5">
                            Remediation: {al.remediation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* EU 1107/2009 Cut-Offs, Tox21 Endocrine & PubChem GHS */}
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    EU 1107/2009 Cut-Offs, Endocrine (Tox21) &amp; PubChem GHS
                  </h3>
                </div>
                {ghsData?.source_url && (
                  <a
                    href={ghsData.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                  >
                    <span>PubChem CID {ghsData.cid}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {/* EU 1107/2009 Cut-Off Flags */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold uppercase tracking-wider text-[10.5px] text-slate-300">
                    EU 1107/2009 Hazard Cut-Off Screen &amp; Tox21 Endocrine
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Endocrine: <strong className="text-slate-200">{profile.agro?.endocrine_risk_level || "Unknown"}</strong>
                    {profile.agro?.endocrine_flags?.length ? ` (${profile.agro.endocrine_flags.join(", ")})` : ""}
                  </span>
                </div>
                {profile.agro?.cutoff_flags && profile.agro.cutoff_flags.length > 0 ? (
                  <div className="space-y-1.5">
                    {profile.agro.cutoff_flags.map((cf, idx) => (
                      <div
                        key={`${cf.criterion}-${idx}`}
                        className={`rounded border px-2.5 py-1.5 text-[10.5px] flex items-start justify-between gap-2 ${
                          cf.severity === "high"
                            ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                            : "bg-amber-500/12 border-amber-500/40 text-amber-200"
                        }`}
                      >
                        <div>
                          <span className="font-bold">{cf.criterion}:</span>{" "}
                          <span className="text-slate-200">{cf.detail}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-emerald-300">
                    No PBT, vPvB, CMR, or Tox21 Endocrine Cut-Off flags triggered.
                  </div>
                )}
              </div>

              {/* PubChem GHS */}
              <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2">
                <div className="font-semibold uppercase tracking-wider text-[10.5px] text-slate-300">
                  PubChem GHS Classification
                </div>
                {ghsLoading && !ghsData ? (
                  <div className="text-[11px] text-slate-400">Checking PubChem GHS classification...</div>
                ) : ghsData?.found ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ghsData.signal_word && (
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                            ghsData.signal_word === "Danger"
                              ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                              : "bg-amber-500/20 border-amber-500/50 text-amber-200"
                          }`}
                        >
                          Signal: {ghsData.signal_word}
                        </span>
                      )}
                      {ghsData.pictograms.map((pic) => (
                        <span
                          key={pic}
                          className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-200"
                        >
                          {pic}
                        </span>
                      ))}
                    </div>
                    {ghsData.h_statements.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {ghsData.h_statements.slice(0, 12).map((st) => (
                          <span
                            key={st.code}
                            title={`${st.code} (${st.category}): ${st.text}`}
                            className={`px-2 py-0.5 rounded border font-mono text-[10px] cursor-help ${
                              st.severity === "high"
                                ? "bg-rose-500/15 border-rose-500/45 text-rose-200"
                                : st.severity === "medium"
                                ? "bg-amber-500/15 border-amber-500/45 text-amber-200"
                                : "bg-slate-950 border-slate-700 text-slate-300"
                            }`}
                          >
                            {st.code}
                          </span>
                        ))}
                        {ghsData.h_statements.length > 12 && (
                          <span
                            title={ghsData.h_statements
                              .slice(12)
                              .map((s) => `${s.code}: ${s.text}`)
                              .join("\n")}
                            className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-400 cursor-help"
                          >
                            +{ghsData.h_statements.length - 12} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400">
                    {ghsData?.error
                      ? `GHS lookup unavailable (${ghsData.error})`
                      : "Not listed in PubChem GHS (novel structure — screened via RDKit SMARTS & ADMET-AI Tox21)."}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: ApisTox Honeybee | EFSA OpenFoodTox & EU Watchlist */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Pollinator (ApisTox) &amp; EFSA OpenFoodTox / EU Regulatory Read-Across
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {hazardDsLoading && !hazardDs && (
                  <span className="text-[11px] text-slate-400">Scanning local hazard databases...</span>
                )}
                {hazardDs && (
                  <button
                    type="button"
                    onClick={() => setShowHazardAnalogs((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-cyan-300"
                  >
                    {showHazardAnalogs ? (
                      <>
                        Hide Analogs <ChevronUp className="w-3 h-3" />
                      </>
                    ) : (
                      <>
                        Show Analogs <ChevronDown className="w-3 h-3" />
                      </>
                    )}
                  </button>
                )}
                {hazardDs && (!hazardDs.bee_toxicity.dataset_synced || !hazardDs.epa_ecotox?.dataset_synced) && (
                  <span className="text-[11px] text-amber-300">
                    Local hazard database(s) pending sync — click Sync in{" "}
                    <a href="#/settings" className="underline text-cyan-300 hover:text-cyan-200">
                      Settings
                    </a>
                    .
                  </span>
                )}
              </div>
            </div>

            {hazardDs && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {/* ApisTox Honeybee Column */}
                  <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-amber-200 uppercase text-[10.5px] tracking-wider">
                        Honeybee (Apis mellifera) · ApisTox
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                            hazardDs.bee_toxicity.risk_level === "High"
                              ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                              : hazardDs.bee_toxicity.risk_level === "Moderate"
                              ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                              : hazardDs.bee_toxicity.risk_level === "Low"
                              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                              : "bg-slate-800 border-slate-700 text-slate-400"
                          }`}
                        >
                          {hazardDs.bee_toxicity.exact_match
                            ? `Exp: ${hazardDs.bee_toxicity.risk_level}`
                            : `Risk: ${hazardDs.bee_toxicity.risk_level}`}
                        </span>
                        {hazardDs.bee_toxicity.ml_toxic_prob != null && (
                          <span
                            title={
                              hazardDs.bee_toxicity.ml_cv_roc_auc != null
                                ? `Morgan LR+RF Ensemble (CV ROC-AUC ${hazardDs.bee_toxicity.ml_cv_roc_auc.toFixed(3)})`
                                : "Morgan LR+RF Ensemble"
                            }
                            className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-cyan-200 cursor-help"
                          >
                            ML {Math.round(hazardDs.bee_toxicity.ml_toxic_prob * 100)}%
                          </span>
                        )}
                      </div>
                    </div>

                    {hazardDs.bee_toxicity.exact_match && (
                      <div className="bg-slate-950/70 border border-slate-800 rounded px-2.5 py-2 text-[11px] space-y-0.5">
                        <div className="font-semibold text-slate-100">
                          Exact Record: {hazardDs.bee_toxicity.exact_match.name}{" "}
                          {hazardDs.bee_toxicity.exact_match.cas ? `(${hazardDs.bee_toxicity.exact_match.cas})` : ""}
                        </div>
                        <div className="text-[10.5px] text-slate-300">
                          {hazardDs.bee_toxicity.exact_match.ppdb_label} ·{" "}
                          {hazardDs.bee_toxicity.exact_match.toxicity_type || "Acute"} ·{" "}
                          {hazardDs.bee_toxicity.exact_match.agro_class}
                        </div>
                      </div>
                    )}

                    {hazardDs.bee_toxicity.neighbors.length > 0 ? (
                      showHazardAnalogs ? (
                        <div className="space-y-1">
                          <div className="text-[10px] text-slate-400 font-medium">
                            Nearest ApisTox Analogs ({hazardDs.bee_toxicity.dataset_count.toLocaleString()} indexed):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {hazardDs.bee_toxicity.neighbors.map((nb) => (
                              <button
                                key={`${nb.name}-${nb.canonical_smiles}`}
                                type="button"
                                onClick={() => void runProfile(nb.canonical_smiles, nb.name, false)}
                                title={`${nb.ppdb_label} (${nb.toxicity_type || "Acute"} · ${nb.agro_class})`}
                                className={`px-2 py-1 rounded border text-[10px] text-left transition hover:brightness-110 ${
                                  nb.epa_toxic || nb.ppdb_level === 2
                                    ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                                    : nb.ppdb_level === 1
                                    ? "bg-amber-500/12 border-amber-500/40 text-amber-200"
                                    : "bg-slate-950/70 border-slate-800 text-slate-300"
                                }`}
                              >
                                <span className="font-semibold">{nb.name}</span>{" "}
                                <span className="font-mono opacity-80">{(nb.tanimoto * 100).toFixed(0)}%</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-500">
                          {hazardDs.bee_toxicity.neighbors.length} ApisTox analog(s) collapsed.
                        </div>
                      )
                    ) : (
                      <div className="text-[10.5px] text-slate-400">
                        {hazardDs.bee_toxicity.dataset_synced
                          ? "No ApisTox analogs >= 0.25 Tanimoto similarity."
                          : "Sync ApisTox in Settings for experimental bee toxicity read-across & ML."}
                      </div>
                    )}
                  </div>

                  {/* EFSA OpenFoodTox & EU Regulatory Column */}
                  <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-cyan-200 uppercase text-[10.5px] tracking-wider">
                        EFSA OpenFoodTox &amp; EU Regulatory Watchlist
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {hazardDs.efsa_regulatory.dataset_count.toLocaleString()} indexed
                      </span>
                    </div>

                    {hazardDs.efsa_regulatory.banned_or_flagged_proximity && (
                      <div className="bg-rose-500/15 border border-rose-500/45 rounded px-2.5 py-2 text-[11px] text-rose-200 font-medium">
                        {hazardDs.efsa_regulatory.proximity_summary}
                      </div>
                    )}

                    {hazardDs.efsa_regulatory.exact_match && (
                      <div className="bg-slate-950/70 border border-slate-800 rounded p-2.5 text-[10.5px] space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-semibold text-slate-100">
                            {hazardDs.efsa_regulatory.exact_match.substance_name}
                          </span>
                          {hazardDs.efsa_regulatory.exact_match.genotoxicity && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9.5px] text-slate-200">
                              Genotox: {hazardDs.efsa_regulatory.exact_match.genotoxicity}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] text-slate-300">
                          {hazardDs.efsa_regulatory.exact_match.adi_text && (
                            <div>ADI: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.adi_text}</strong></div>
                          )}
                          {hazardDs.efsa_regulatory.exact_match.arfd_text && (
                            <div>ARfD: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.arfd_text}</strong></div>
                          )}
                          {hazardDs.efsa_regulatory.exact_match.aoel_text && (
                            <div>AOEL: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.aoel_text}</strong></div>
                          )}
                          {hazardDs.efsa_regulatory.exact_match.human_noael_text && (
                            <div className="col-span-2 truncate" title={hazardDs.efsa_regulatory.exact_match.human_noael_text}>
                              Human: <strong className="text-slate-100">{hazardDs.efsa_regulatory.exact_match.human_noael_text}</strong>
                            </div>
                          )}
                          {hazardDs.efsa_regulatory.exact_match.ecotox_water_text && (
                            <div className="col-span-2 truncate" title={hazardDs.efsa_regulatory.exact_match.ecotox_water_text}>
                              Water: <strong className="text-cyan-200">{hazardDs.efsa_regulatory.exact_match.ecotox_water_text}</strong>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {showHazardAnalogs && hazardDs.efsa_regulatory.neighbors.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] text-slate-400 font-medium">
                          Nearest EFSA / EU Regulatory Neighbors:
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {hazardDs.efsa_regulatory.neighbors.map((en) => {
                            const isBan = /non-approved|banned|substitution|pop/i.test(en.regulatory_status || "");
                            return (
                              <button
                                key={`${en.substance_name}-${en.canonical_smiles}`}
                                type="button"
                                onClick={() => void runProfile(en.canonical_smiles, en.substance_name, false)}
                                title={[
                                  en.regulatory_status,
                                  en.regulatory_reason,
                                  en.genotoxicity ? `Genotox: ${en.genotoxicity}` : "",
                                  en.adi_text ? `ADI: ${en.adi_text}` : "",
                                  en.ecotox_water_text ? `Water: ${en.ecotox_water_text}` : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                                className={`px-2 py-1 rounded border text-[10px] transition hover:brightness-110 ${
                                  isBan
                                    ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                                    : "bg-slate-950/70 border-slate-800 text-slate-300"
                                }`}
                              >
                                <span className="font-semibold">{en.substance_name}</span>{" "}
                                <span className="font-mono opacity-80">{(en.tanimoto * 100).toFixed(0)}%</span>
                                {isBan && <span className="ml-1 text-[9px] uppercase font-bold">({en.regulatory_status.split(" ")[0]})</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: Full-Width US EPA ECOTOX Multi-Taxa & CompTox/GenRA */}
                {hazardDs.epa_ecotox && (
                  <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-emerald-300 uppercase text-[10.5px] tracking-wider">
                          US EPA ECOTOX Multi-Taxa (Fish · Daphnia · Algae · Birds · Earthworms)
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {hazardDs.epa_ecotox.total_chemicals.toLocaleString()} chemicals ·{" "}
                          {hazardDs.epa_ecotox.structure_linked_count.toLocaleString()} SMILES-linked
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {hazardDs.epa_ecotox.dtxsid && hazardDs.epa_ecotox.comptox_url && (
                          <a
                            href={hazardDs.epa_ecotox.comptox_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 text-[10px] font-semibold"
                          >
                            <span>CompTox ({hazardDs.epa_ecotox.dtxsid})</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                        {hazardDs.epa_ecotox.genra_url && (
                          <a
                            href={hazardDs.epa_ecotox.genra_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/40 text-violet-200 hover:bg-violet-500/25 text-[10px] font-semibold"
                          >
                            <span>EPA GenRA</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                            hazardDs.epa_ecotox.aquatic_risk_level.includes("High")
                              ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                              : hazardDs.epa_ecotox.aquatic_risk_level.includes("Moderate")
                              ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                              : hazardDs.epa_ecotox.aquatic_risk_level.includes("Low")
                              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                              : "bg-slate-800 border-slate-700 text-slate-400"
                          }`}
                        >
                          Aquatic: {hazardDs.epa_ecotox.aquatic_risk_level}
                        </span>
                      </div>
                    </div>

                    {!hazardDs.epa_ecotox.dataset_synced ? (
                      <div className="text-[10.5px] text-slate-400">
                        EPA ECOTOX archive not synced yet — click <strong>Sync EPA ECOTOX</strong> in{" "}
                        <a href="#/settings" className="underline text-cyan-300 hover:text-cyan-200">
                          Settings
                        </a>{" "}
                        to ingest quarterly multi-taxa ecotoxicity &amp; DTXSID mappings into <code>mollab.db</code>.
                      </div>
                    ) : (
                      <>
                        {hazardDs.epa_ecotox.exact_match && (
                          <div className="bg-slate-950/70 border border-slate-800 rounded p-2.5 space-y-1.5 text-[10.5px]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-100">
                                Exact Match: {hazardDs.epa_ecotox.exact_match.chemical_name}
                                {hazardDs.epa_ecotox.exact_match.cas ? ` (${hazardDs.epa_ecotox.exact_match.cas})` : ""}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {hazardDs.epa_ecotox.exact_match.study_count.toLocaleString()} ECOTOX test records
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-[10px]">
                              <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                                <div className="text-slate-400">Fish (Acute)</div>
                                <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.fish_summary || "No numeric endpoint"}>
                                  {hazardDs.epa_ecotox.exact_match.fish_summary || "—"}
                                </div>
                              </div>
                              <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                                <div className="text-slate-400">Invert / Daphnia</div>
                                <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.invert_summary || "No numeric endpoint"}>
                                  {hazardDs.epa_ecotox.exact_match.invert_summary || "—"}
                                </div>
                              </div>
                              <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                                <div className="text-slate-400">Algae / Aquatic Plant</div>
                                <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.algae_summary || "No numeric endpoint"}>
                                  {hazardDs.epa_ecotox.exact_match.algae_summary || "—"}
                                </div>
                              </div>
                              <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                                <div className="text-slate-400">Avian / Bird</div>
                                <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.bird_summary || "No numeric endpoint"}>
                                  {hazardDs.epa_ecotox.exact_match.bird_summary || "—"}
                                </div>
                              </div>
                              <div className="p-1.5 rounded bg-slate-900/80 border border-slate-800">
                                <div className="text-slate-400">Earthworm / Soil</div>
                                <div className="font-semibold text-slate-100 truncate" title={hazardDs.epa_ecotox.exact_match.worm_summary || "No numeric endpoint"}>
                                  {hazardDs.epa_ecotox.exact_match.worm_summary || "—"}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {showHazardAnalogs && hazardDs.epa_ecotox.neighbors.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-[10px] text-slate-400 font-medium">
                              Nearest EPA ECOTOX Structural Analogs:
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {hazardDs.epa_ecotox.neighbors.map((nb) => {
                                const isHigh = nb.aquatic_hazard_level === "High";
                                const isMod = nb.aquatic_hazard_level === "Moderate";
                                return (
                                  <button
                                    key={`${nb.cas}-${nb.canonical_smiles}`}
                                    type="button"
                                    onClick={() => void runProfile(nb.canonical_smiles, nb.chemical_name, false)}
                                    title={[
                                      nb.dtxsid ? `DTXSID: ${nb.dtxsid}` : "",
                                      nb.min_aquatic_mg_l != null ? `Min Aquatic: ${nb.min_aquatic_mg_l} mg/L (${nb.aquatic_hazard_level})` : "",
                                      nb.fish_summary ? `Fish: ${nb.fish_summary}` : "",
                                      nb.invert_summary ? `Invert: ${nb.invert_summary}` : "",
                                      nb.algae_summary ? `Algae: ${nb.algae_summary}` : "",
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                    className={`px-2 py-1 rounded border text-[10px] transition hover:brightness-110 ${
                                      isHigh
                                        ? "bg-rose-500/12 border-rose-500/40 text-rose-200"
                                        : isMod
                                        ? "bg-amber-500/12 border-amber-500/40 text-amber-200"
                                        : "bg-slate-950/70 border-slate-800 text-slate-300"
                                    }`}
                                  >
                                    <span className="font-semibold">{nb.chemical_name}</span>{" "}
                                    <span className="font-mono opacity-80">{(nb.tanimoto * 100).toFixed(0)}%</span>
                                    {nb.min_aquatic_mg_l != null && (
                                      <span className="ml-1 font-mono text-[9px] opacity-90">
                                        (Aq {nb.min_aquatic_mg_l <= 0.01 ? nb.min_aquatic_mg_l.toExponential(1) : nb.min_aquatic_mg_l.toFixed(2)} mg/L)
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {hazardDs?.moa_prediction?.dataset_synced && (
              <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-violet-300 uppercase text-[10.5px] tracking-wider">
                      Mode of Action (HRAC / FRAC / IRAC)
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {hazardDs.moa_prediction.structure_linked_count.toLocaleString()} /{" "}
                      {hazardDs.moa_prediction.total_actives.toLocaleString()} SMILES-linked
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {hazardDs.moa_prediction.predicted_code && (
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                          hazardDs.moa_prediction.novel_moa_candidate
                            ? "bg-violet-500/20 border-violet-500/45 text-violet-200"
                            : "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                        }`}
                      >
                        {hazardDs.moa_prediction.predicted_code}
                      </span>
                    )}
                    {hazardDs.moa_prediction.resistance_risk && (
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                          hazardDs.moa_prediction.resistance_risk.includes("High")
                            ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                            : hazardDs.moa_prediction.resistance_risk.includes("Medium")
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                            : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        }`}
                      >
                        Resistance Risk: {hazardDs.moa_prediction.resistance_risk}
                      </span>
                    )}
                    {!IS_STANDALONE && (
                      <>
                        <button
                          type="button"
                          disabled={moaDeepLoading}
                          onClick={() => void handleRunMoaDeep(Boolean(moaDeepData))}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-violet-500/20 hover:bg-violet-500/30 border-violet-500/45 text-[10px] font-semibold text-violet-100 disabled:opacity-50"
                        >
                          <Sparkles className={`w-3 h-3 ${moaDeepLoading ? "animate-pulse" : ""}`} />
                          {moaDeepLoading ? "Analyzing ML + 3D..." : moaDeepData ? "Refresh ML + 3D" : "Deep MoA (ML + 3D)"}
                        </button>
                        <button
                          type="button"
                          disabled={moaSelectLoading}
                          onClick={() => void handleRunMoaSelectivity(Boolean(moaSelectData))}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/40 text-[10px] font-semibold text-cyan-100 disabled:opacity-50"
                        >
                          <GitCompare className={`w-3 h-3 ${moaSelectLoading ? "animate-spin" : ""}`} />
                          {moaSelectLoading ? "Querying ChEMBL..." : "Cross-Species Selectivity"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="text-[11px] text-slate-200">
                  {hazardDs.moa_prediction.predicted_moa_label}
                  {hazardDs.moa_prediction.predicted_chemical_class
                    ? ` · Class: ${hazardDs.moa_prediction.predicted_chemical_class}`
                    : ""}
                </div>
                {hazardDs.moa_prediction.neighbors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {hazardDs.moa_prediction.neighbors.map((mn) => (
                      <button
                        key={`${mn.code_display}-${mn.active_name}`}
                        type="button"
                        onClick={() => void runProfile(mn.canonical_smiles, mn.active_name, false)}
                        title={`${mn.code_display}: ${mn.moa_label}`}
                        className="px-2 py-1 rounded border bg-slate-950/70 border-slate-800 hover:border-cyan-500/45 text-[10px] text-slate-300 transition"
                      >
                        <span className="font-semibold text-cyan-200">{mn.code_display}</span>{" "}
                        <span>{mn.active_name}</span>{" "}
                        <span className="font-mono opacity-80">{(mn.tanimoto * 100).toFixed(0)}%</span>
                      </button>
                    ))}
                  </div>
                )}

                {moaDeepErr && (
                  <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
                    {moaDeepErr}
                  </div>
                )}

                {moaDeepData && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            moaDeepData.novelty_tier.includes("Novel-MoA")
                              ? "bg-fuchsia-500/20 border-fuchsia-500/45 text-fuchsia-200"
                              : moaDeepData.novelty_tier.includes("Scaffold-Hop")
                              ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                              : "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                          }`}
                        >
                          {moaDeepData.novelty_tier}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-slate-200">
                          OOD Score: {moaDeepData.ood_novel_moa_score}/100
                        </span>
                        {moaDeepData.best_usrcat_sim != null && (
                          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10px] text-cyan-200">
                            Max 3D USRCAT: {moaDeepData.best_usrcat_sim}
                          </span>
                        )}
                      </div>
                      {moaDeepData.ml_available && (
                        <span className="text-[10px] text-slate-400 font-mono">
                          ML Ensemble ({moaDeepData.ml_classes_count} classes · CV Acc{" "}
                          {moaDeepData.ml_cv_accuracy != null ? `${(moaDeepData.ml_cv_accuracy * 100).toFixed(1)}%` : "—"} · F1{" "}
                          {moaDeepData.ml_cv_macro_f1 ?? "—"})
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800 rounded px-2.5 py-1.5">
                      {moaDeepData.interpretation}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {moaDeepData.top_k_ml_predictions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Multi-Class ML MoA Probabilities
                          </div>
                          {moaDeepData.top_k_ml_predictions.slice(0, 4).map((mp) => (
                            <div key={mp.code_display} className="space-y-0.5">
                              <div className="flex items-center justify-between text-[10.5px]">
                                <span className="font-semibold text-slate-200 truncate">
                                  {mp.code_display} — <span className="text-slate-400 font-normal">{mp.moa_label}</span>
                                </span>
                                <span className="font-mono text-violet-200 shrink-0 ml-2">
                                  {(mp.probability * 100).toFixed(1)}%
                                </span>
                              </div>
                              <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                                <div
                                  className="h-full bg-violet-400"
                                  style={{ width: `${Math.min(100, Math.max(3, mp.probability * 100))}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {moaDeepData.pharmacophore_3d_matches.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            3D USRCAT &amp; Gobbi Pharmacophore Hits
                          </div>
                          <div className="space-y-1">
                            {moaDeepData.pharmacophore_3d_matches.slice(0, 4).map((m3) => (
                              <button
                                key={`${m3.code_display}-${m3.active_name}`}
                                type="button"
                                onClick={() => void runProfile(m3.canonical_smiles, m3.active_name, false)}
                                className="w-full text-left px-2 py-1 rounded border bg-slate-950/70 border-slate-800 hover:border-cyan-500/45 flex items-center justify-between gap-2 text-[10.5px]"
                              >
                                <span className="truncate text-slate-200">
                                  <span className="font-semibold text-cyan-200">{m3.code_display}</span> {m3.active_name}
                                  {m3.scaffold_hop && (
                                    <span className="ml-1.5 px-1 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-200 text-[9px] font-bold">
                                      3D Hop
                                    </span>
                                  )}
                                </span>
                                <span className="font-mono text-slate-300 shrink-0">
                                  3D {(m3.usrcat_sim * 100).toFixed(0)}% · 2D {(m3.tanimoto_2d * 100).toFixed(0)}%
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {moaSelectErr && (
                  <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
                    {moaSelectErr}
                  </div>
                )}

                {moaSelectData && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[10.5px] font-semibold text-cyan-200">
                        ChEMBL Cross-Species Target Selectivity: {moaSelectData.target_family}
                      </div>
                      <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] font-semibold text-emerald-200">
                        {moaSelectData.selectivity_band}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-400">{moaSelectData.safety_context}</div>
                    {moaSelectData.species_rows.length > 0 ? (
                      <div className="overflow-x-auto border border-slate-800 rounded-lg">
                        <table className="w-full text-[10.5px] text-left">
                          <thead className="bg-slate-950 text-slate-400 uppercase text-[9.5px]">
                            <tr>
                              <th className="px-2 py-1">Group</th>
                              <th className="px-2 py-1">Organism</th>
                              <th className="px-2 py-1">Target ID</th>
                              <th className="px-2 py-1">Median IC50/Ki</th>
                              <th className="px-2 py-1">Scope</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800">
                            {moaSelectData.species_rows.map((sr) => (
                              <tr key={sr.target_chembl_id}>
                                <td className="px-2 py-1 font-semibold text-slate-200">{sr.species_group}</td>
                                <td className="px-2 py-1 italic text-slate-300">{sr.organism}</td>
                                <td className="px-2 py-1 font-mono text-cyan-300">{sr.target_chembl_id}</td>
                                <td className="px-2 py-1 font-mono text-emerald-200">
                                  {sr.median_ic50_nm.toLocaleString()} nM ({sr.assay_count})
                                </td>
                                <td className="px-2 py-1 text-slate-400">
                                  {sr.best_analog_name ? `Analog: ${sr.best_analog_name}` : sr.data_scope}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="text-[10.5px] text-slate-400">
                        {moaSelectData.warnings.join(" · ") || "No cross-species IC50 records returned for this target query."}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Environmental Fate, Tier-1 Exposure RQ & Multi-Jurisdiction Regulatory */}
      {profile && sectionTab === "fate" && (
        <div className="space-y-4 text-xs">
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Environmental Fate (PMT/GUS), Tier-1 Exposure RQ &amp; EU / US / Brazil Scorecard
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {envFateLoading && (
                  <span className="text-[11px] text-cyan-300">Simulating environmental fate...</span>
                )}
                {envFateData && (
                  <button
                    type="button"
                    onClick={() => jumpToTab("metabolism")}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-cyan-300 font-medium"
                  >
                    Degradate Tree ({envFateData.degradates.length}) →
                  </button>
                )}
                <button
                  type="button"
                  disabled={envFateLoading}
                  onClick={() => void handleRunEnvFate({ force: true })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-200 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${envFateLoading ? "animate-spin" : ""}`} />
                  Re-run Screen
                </button>
              </div>
            </div>

            {envFateErr && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
                {envFateErr}
              </div>
            )}

            {envFateData && (
              <>
                {/* Strip 1: Persistence, pH-aware Sorption, GUS & CLP PMT/PBT */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-slate-400">Soil Aerobic DT50</div>
                    <div className="text-sm font-bold text-slate-100 tabular-nums">
                      {envFateData.soil_dt50_days} days
                    </div>
                    <div className="text-[10px] text-slate-400">{envFateData.persistence_class}</div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-slate-400">pH-Aware log Koc</div>
                    <div className="text-sm font-bold text-slate-100 tabular-nums">
                      {envFateData.exposure.log_koc_at_ph}{" "}
                      <span className="text-[10px] font-normal text-slate-400">(pH {envFateData.exposure.soil_ph})</span>
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      pH5 {envFateData.log_koc_ph5} · pH7.5 {envFateData.log_koc_ph75}
                    </div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-slate-400">GUS Leaching Index</div>
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        envFateData.exposure.gus_at_ph > 2.8
                          ? "text-rose-300"
                          : envFateData.exposure.gus_at_ph >= 1.8
                          ? "text-amber-200"
                          : "text-emerald-300"
                      }`}
                    >
                      {envFateData.exposure.gus_at_ph}
                    </div>
                    <div className="text-[10px] text-slate-400">{envFateData.exposure.gus_class_at_ph}</div>
                  </div>
                  <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-slate-400">EU CLP PMT / vPvM</div>
                    <div
                      className={`text-sm font-bold ${
                        envFateData.pmt_status === "Pass"
                          ? "text-emerald-300"
                          : envFateData.pmt_status.includes("Watch")
                          ? "text-amber-200"
                          : "text-rose-300"
                      }`}
                    >
                      {envFateData.pmt_status}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {envFateData.tfa_precursor
                        ? "TFA / CF3 precursor flagged"
                        : envFateData.triazole_precursor
                        ? "1,2,4-Triazole precursor"
                        : `PBT: ${envFateData.pbt_status}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => jumpToTab("metabolism")}
                    className="text-left bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/40 rounded-lg p-2.5 transition"
                    title="Inspect full Environmental Degradate Tree"
                  >
                    <div className="text-[10px] text-slate-400">Degradate Traps →</div>
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        envFateData.degradate_trap_count > 0 ? "text-rose-300" : "text-emerald-300"
                      }`}
                    >
                      {envFateData.degradate_trap_count} / {envFateData.degradates.length}
                    </div>
                    <div className="text-[10px] text-cyan-300">View Gen-1/2 tree</div>
                  </button>
                </div>

                {/* Strip 2: Interactive Tier-1 Exposure & Risk Quotient Simulator */}
                <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-cyan-200 uppercase text-[10.5px] tracking-wider">
                      Tier-1 Exposure &amp; Risk Quotient (TER / RQ / Operator % AOEL) Simulator
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {[10, 50, 100, 500, 1000].map((rPreset) => (
                        <button
                          key={rPreset}
                          type="button"
                          onClick={() => {
                            setEnvRateGHa(rPreset);
                            void handleRunEnvFate({ rate: rPreset });
                          }}
                          className={`px-2 py-0.5 rounded border font-mono transition ${
                            envRateGHa === rPreset
                              ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                              : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600"
                          }`}
                        >
                          {rPreset} g/ha
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Rate (g a.i./ha)</span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        step={10}
                        value={envRateGHa}
                        onChange={(e) => setEnvRateGHa(Math.max(1, Number(e.target.value) || 100))}
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Use Pattern</span>
                      <select
                        value={envUsePattern}
                        onChange={(e) => {
                          const next = e.target.value as "foliar_spray" | "soil_incorporated" | "seed_treatment";
                          setEnvUsePattern(next);
                          void handleRunEnvFate({ usePattern: next });
                        }}
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      >
                        <option value="foliar_spray">Foliar Spray</option>
                        <option value="soil_incorporated">Soil Incorporated</option>
                        <option value="seed_treatment">Seed Treatment</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Soil pH</span>
                      <select
                        value={envSoilPh}
                        onChange={(e) => {
                          const nextPh = Number(e.target.value);
                          setEnvSoilPh(nextPh);
                          void handleRunEnvFate({ soilPh: nextPh });
                        }}
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                      >
                        <option value={5.0}>5.0 (Acidic)</option>
                        <option value={6.5}>6.5 (Neutral)</option>
                        <option value={7.5}>7.5 (Alkaline)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">No-Spray Buffer (m)</span>
                      <select
                        value={envBufferM}
                        onChange={(e) => {
                          const nextBuf = Number(e.target.value);
                          setEnvBufferM(nextBuf);
                          void handleRunEnvFate({ bufferM: nextBuf });
                        }}
                        className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                      >
                        <option value={0}>0 m (No Buffer)</option>
                        <option value={5}>5 m Buffer</option>
                        <option value={15}>15 m Vegetative</option>
                        <option value={30}>30 m Buffer</option>
                      </select>
                    </label>
                    <div className="flex items-end gap-1.5">
                      <label className="space-y-1 flex-1">
                        <span className="text-[10px] text-slate-400">Apps/Yr</span>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={envNumApps}
                          onChange={(e) => setEnvNumApps(Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
                          className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleRunEnvFate()}
                        disabled={envFateLoading}
                        className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
                      >
                        Apply
                      </button>
                    </div>
                  </div>

                  {/* Exposure PECs & Risk Gauges */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 font-medium">Aquatic Surface Water Risk</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                            envFateData.exposure.aquatic_status === "High Risk"
                              ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                              : envFateData.exposure.aquatic_status === "Mitigation Needed"
                              ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                              : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          }`}
                        >
                          {envFateData.exposure.aquatic_status}
                        </span>
                      </div>
                      <div className="text-slate-100 font-semibold tabular-nums">
                        TER {envFateData.exposure.aquatic_ter} · RQ {envFateData.exposure.aquatic_rq}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        PECsw {envFateData.exposure.pec_surface_water_ug_l} ug/L vs EC50{" "}
                        {envFateData.exposure.aquatic_ec50_mg_l} mg/L ({envFateData.exposure.aquatic_endpoint_source})
                      </div>
                    </div>

                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 font-medium">Pollinator / Honeybee Risk</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                            envFateData.exposure.bee_status === "High Risk"
                              ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                              : envFateData.exposure.bee_status === "Caution"
                              ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                              : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          }`}
                        >
                          {envFateData.exposure.bee_status}
                        </span>
                      </div>
                      <div className="text-slate-100 font-semibold tabular-nums">
                        EFSA HQ {envFateData.exposure.bee_hq_efsa} · BeeREX RQ {envFateData.exposure.bee_rq_beerex}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        LD50 anchor {envFateData.exposure.bee_ld50_ug_bee} ug/bee ({envFateData.exposure.bee_endpoint_source})
                      </div>
                    </div>

                    <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-400 font-medium">Operator Margin (AOEL)</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase ${
                            envFateData.exposure.operator_status === "Exceeds AOEL"
                              ? "bg-rose-500/20 border-rose-500/45 text-rose-200"
                              : envFateData.exposure.operator_status.includes("Marginal")
                              ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                              : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          }`}
                        >
                          {envFateData.exposure.operator_status}
                        </span>
                      </div>
                      <div className="text-slate-100 font-semibold tabular-nums">
                        {envFateData.exposure.operator_pct_aoel}% AOEL · MoS {envFateData.exposure.operator_mos}x
                      </div>
                      <div className="text-[10px] text-slate-400">
                        PECsoil {envFateData.exposure.pec_soil_mg_kg} mg/kg · PECgw{" "}
                        {envFateData.exposure.pec_groundwater_ug_l} ug/L · Dermal {envFateData.exposure.dermal_absorption_pct}%
                      </div>
                    </div>
                  </div>
                </div>

                {/* Strip 3: Multi-Jurisdiction Regulatory Scorecard & Study Triggers */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  {envFateData.jurisdictions.map((jv) => {
                    const isBad = /cut-off|high|prohibition/i.test(jv.verdict);
                    const isMid = /mitigat|restricted|cfs/i.test(jv.verdict);
                    return (
                      <div
                        key={jv.jurisdiction}
                        className={`rounded-lg border p-3 space-y-2 ${
                          isBad
                            ? "bg-rose-500/8 border-rose-500/35"
                            : isMid
                            ? "bg-amber-500/8 border-amber-500/35"
                            : "bg-emerald-500/8 border-emerald-500/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-100 text-xs">{jv.jurisdiction}</div>
                            <div className="text-[10px] text-slate-400">{jv.framework}</div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                              isBad
                                ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                                : isMid
                                ? "bg-amber-500/20 border-amber-500/50 text-amber-200"
                                : "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                            }`}
                          >
                            {jv.verdict}
                          </span>
                        </div>
                        <div className="text-[10.5px] text-slate-200">{jv.summary}</div>
                        <ul className="space-y-0.5 text-[10px] text-slate-300 list-disc pl-4">
                          {jv.triggers.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>

                {(envFateData.higher_tier_studies.length > 0 || envFateData.recommended_mitigations.length > 0) && (
                  <div className="bg-slate-900/50 border border-slate-800 rounded-lg p-3 space-y-2.5 text-[10.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-wider text-slate-300 text-[10.5px]">
                        Higher-Tier Study Impacts ({envFateData.higher_tier_studies.length}) &amp; Mitigation Playbook
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowStudiesPanel((v) => !v)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-[10px] text-cyan-300"
                      >
                        {showStudiesPanel ? (
                          <>
                            Collapse <ChevronUp className="w-3 h-3" />
                          </>
                        ) : (
                          <>
                            Expand <ChevronDown className="w-3 h-3" />
                          </>
                        )}
                      </button>
                    </div>
                    {showStudiesPanel && (
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        {envFateData.higher_tier_studies.length > 0 && (
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-3 space-y-1.5">
                            <div className="font-semibold uppercase tracking-wider text-amber-200 text-[10px]">
                              Triggered Higher-Tier Regulatory Studies
                            </div>
                            <div className="space-y-1.5">
                              {envFateData.higher_tier_studies.map((st, idx) => (
                                <div key={idx} className="bg-slate-900/70 border border-slate-800 rounded px-2.5 py-1.5">
                                  <div className="font-semibold text-slate-100">{st.study}</div>
                                  <div className="text-slate-400">
                                    {st.trigger} — <span className="text-amber-200">{st.impact}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {envFateData.recommended_mitigations.length > 0 && (
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-3 space-y-1.5">
                            <div className="font-semibold uppercase tracking-wider text-emerald-300 text-[10px]">
                              Design &amp; Label Mitigation Playbook
                            </div>
                            <ul className="space-y-1 text-slate-200 list-disc pl-4">
                              {envFateData.recommended_mitigations.map((m, idx) => (
                                <li key={idx}>{m}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Unified Metabolism & Environmental Degradates */}
      {profile && sectionTab === "metabolism" && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d1424] border border-slate-800 rounded-xl px-4 py-2.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Biotransformation Workspace (Environmental Degradates &amp; Human CYP Soft-Spots)
              </h3>
              <p className="text-[11px] text-slate-400">
                Screen soil/water/photolysis degradates alongside human liver CYP450/esterase metabolites
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
              {(
                [
                  ["all", "Show Both"],
                  ["env", `Environmental Degradates (${envFateData?.degradates.length ?? 0})`],
                  ["human", `Human Phase I CYP (${metabData?.metabolites.length ?? 0})`],
                ] as const
              ).map(([mk, mlbl]) => (
                <button
                  key={mk}
                  type="button"
                  onClick={() => setMetabSubView(mk)}
                  className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                    metabSubView === mk
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {mlbl}
                </button>
              ))}
            </div>
          </div>

          {metabSubView !== "human" && (
            <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              {envFateErr && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300">
                  {envFateErr}
                </div>
              )}
              {envFateLoading && !envFateData ? (
                <div className="text-[11px] text-cyan-300">Generating environmental degradate tree...</div>
              ) : envFateData ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold uppercase tracking-wider text-[10.5px] text-slate-200">
                        Environmental Degradate &amp; Groundwater Metabolite Tree (Gen-1 / Gen-2)
                      </span>
                      <span className="ml-2 text-[10px] text-slate-400">
                        Click any degradate structure to open its full Profiler view.
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      {(
                        [
                          ["all", `All (${envFateData.degradates.length})`],
                          ["traps", `Killer Traps (${envFateData.degradate_trap_count})`],
                          ["hydrolysis", "Hydrolysis"],
                          ["microbial", "Soil Microbial"],
                          ["photolysis", "Photolysis / TFA"],
                        ] as const
                      ).map(([fk, flbl]) => (
                        <button
                          key={fk}
                          type="button"
                          onClick={() => setEnvDegradateFilter(fk)}
                          className={`px-2 py-0.5 rounded border transition ${
                            envDegradateFilter === fk
                              ? fk === "traps"
                                ? "bg-rose-500/20 border-rose-500/45 text-rose-200 font-semibold"
                                : "bg-cyan-500/20 border-cyan-500/45 text-cyan-200 font-semibold"
                              : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          {flbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const shownDegs = envFateData.degradates.filter((dg) => {
                      if (envDegradateFilter === "all") return true;
                      if (envDegradateFilter === "traps") return dg.worse_than_parent;
                      return dg.pathway_category === envDegradateFilter;
                    });
                    if (shownDegs.length === 0) {
                      return (
                        <div className="text-[11px] text-slate-400 bg-slate-900/50 border border-slate-800 rounded-lg p-3">
                          No environmental degradates matched this filter.
                        </div>
                      );
                    }
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {shownDegs.map((dg) => (
                          <div
                            key={`${dg.generation}-${dg.pathway_id}-${dg.canonical_smiles}`}
                            className={`rounded-lg border p-3 space-y-2 transition ${
                              dg.worse_than_parent
                                ? "bg-rose-500/8 border-rose-500/40"
                                : "bg-slate-900/60 border-slate-800"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[9.5px] text-cyan-300">
                                    Gen-{dg.generation}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9.5px] uppercase text-slate-300">
                                    {dg.pathway_category}
                                  </span>
                                  {dg.worse_than_parent && (
                                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-[9.5px] font-bold text-rose-200">
                                      Killer Trap
                                    </span>
                                  )}
                                  {dg.groundwater_relevant && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-[9.5px] font-semibold text-amber-200">
                                      GW Relevant
                                    </span>
                                  )}
                                </div>
                                <div className="font-semibold text-slate-100 text-[11px] truncate mt-1" title={dg.name}>
                                  {dg.name}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {dg.parent_pathway !== "Parent" ? `Via ${dg.parent_pathway} → ` : ""}
                                  {dg.pathway_label}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void runProfile(dg.canonical_smiles, dg.name, false)}
                                className="shrink-0 px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] text-emerald-300 font-semibold"
                              >
                                Profile
                              </button>
                            </div>

                            <div
                              onClick={() => void runProfile(dg.canonical_smiles, dg.name, false)}
                              className="cursor-pointer bg-white rounded-md p-1.5 h-24 flex items-center justify-center overflow-hidden [&>svg]:max-h-full [&>svg]:max-w-full"
                              dangerouslySetInnerHTML={{ __html: dg.svg }}
                            />

                            <div className="grid grid-cols-4 gap-1 text-[10px] text-center">
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">DT50</div>
                                <div className="font-semibold text-slate-200">{dg.soil_dt50_days}d</div>
                              </div>
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">log Koc</div>
                                <div className="font-semibold text-slate-200">{dg.log_koc}</div>
                              </div>
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">GUS</div>
                                <div className={`font-semibold ${dg.gus_score > 2.8 ? "text-rose-300" : "text-slate-200"}`}>
                                  {dg.gus_score}
                                </div>
                              </div>
                              <div className="bg-slate-950/60 border border-slate-800 rounded py-1">
                                <div className="text-slate-500">AMES</div>
                                <div
                                  className={`font-semibold ${
                                    dg.ames_prob != null && dg.ames_prob >= 0.5 ? "text-rose-300" : "text-slate-200"
                                  }`}
                                >
                                  {dg.ames_prob != null ? dg.ames_prob.toFixed(2) : dg.alerts_count > 0 ? `${dg.alerts_count} al.` : "Clean"}
                                </div>
                              </div>
                            </div>

                            {dg.trap_reasons.length > 0 && (
                              <div className="text-[10px] text-rose-200 bg-rose-500/10 border border-rose-500/30 rounded px-2 py-1">
                                {dg.trap_reasons.join(" · ")}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              ) : null}
            </div>
          )}

          {metabSubView !== "env" && (
            <div className="bg-[#0d1424] border border-amber-500/25 rounded-xl p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-amber-400" />
                    <InfoTooltip term="som_metabolism" showIcon>
                      <h3 className="text-sm font-semibold text-slate-100">
                        Human Phase I Metabolic Soft-Spots &amp; Putative Metabolite Explorer
                      </h3>
                    </InfoTooltip>
                    {metabData?.cached && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-medium">
                        Cached
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Identifies CYP450/esterase transformation sites, screens reactive metabolite alerts, and scores metabolites on GPU ADMET-AI
                  </p>
                </div>
                <button
                  type="button"
                  disabled={metabLoading}
                  onClick={() => void handleRunMetabolites(Boolean(metabData))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/45 text-amber-200 text-xs font-semibold disabled:opacity-50"
                >
                  <Flame className="w-3.5 h-3.5" />
                  {metabLoading
                    ? `Predicting Metabolites... (${formatElapsed(metabElapsed)})`
                    : metabData
                    ? "Re-run Metabolites"
                    : "Predict Metabolites"}
                </button>
              </div>

              {metabErr && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
                  {metabErr}
                </div>
              )}

              {metabData && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-3 space-y-2 text-xs">
                    <div className="text-[11px] font-semibold text-slate-300">
                      Parent Soft Spots ({metabData.soft_spot_count} atoms)
                    </div>
                    <div
                      className="rounded-lg bg-white p-2 border border-slate-700 overflow-hidden"
                      dangerouslySetInnerHTML={{ __html: metabData.parent_som_svg }}
                    />
                    <div className="text-[10px] text-slate-400">
                      Red = high-lability N/O-dealkylation, benzylic or ester site · Amber = moderate aromatic/aliphatic oxidation
                    </div>
                  </div>

                  <div className="lg:col-span-9">
                    {metabData.metabolites.length === 0 ? (
                      <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                        No common Phase I soft-spot transformations generated ≥5 heavy-atom metabolites.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {metabData.metabolites.map((m) => (
                          <div
                            key={`${m.pathway}-${m.canonical_smiles}`}
                            className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2 text-xs"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-1">
                                <div>
                                  <div className="font-semibold text-amber-200 leading-tight">
                                    {m.pathway}
                                  </div>
                                  <div className="text-[10px] text-slate-400">{m.enzyme}</div>
                                </div>
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${
                                    m.lability === "High"
                                      ? "bg-rose-500/20 border-rose-500/40 text-rose-200"
                                      : "bg-amber-500/20 border-amber-500/40 text-amber-200"
                                  }`}
                                >
                                  {m.lability}
                                </span>
                              </div>

                              {(m.reactive_alert || (m.high_alerts_count ?? 0) > 0) && (
                                <div className="flex flex-wrap gap-1">
                                  <InfoTooltip term="reactive_metabolite">
                                    <span
                                      title={
                                        m.alert_tags && m.alert_tags.length > 0
                                          ? `Metabolite alerts: ${m.alert_tags.join("; ")}`
                                          : "Reactive metabolite structural risk"
                                      }
                                      className="inline-block px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-rose-200 text-[9.5px] font-semibold cursor-help"
                                    >
                                      {(m.high_alerts_count ?? 0) > 0
                                        ? `${m.high_alerts_count} High Alert Metabolite`
                                        : "Reactive Metabolite Risk"}
                                    </span>
                                  </InfoTooltip>
                                </div>
                              )}

                              <div
                                className="rounded-lg bg-white p-1 border border-slate-700 overflow-hidden"
                                dangerouslySetInnerHTML={{ __html: m.svg }}
                              />

                              <div className="flex flex-wrap gap-1 text-[10px] tabular-nums">
                                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                  ΔlogP {m.delta_clogp > 0 ? `+${m.delta_clogp}` : m.delta_clogp}
                                </span>
                                {m.dili_prob != null && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded ${
                                      m.dili_prob >= 0.6
                                        ? "bg-rose-500/20 text-rose-200"
                                        : "bg-slate-800 text-slate-300"
                                    }`}
                                  >
                                    DILI {m.dili_prob.toFixed(2)}
                                  </span>
                                )}
                                {m.herg_prob != null && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                    hERG {m.herg_prob.toFixed(2)}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  void runProfile(m.canonical_smiles, `${profile.name} (${m.pathway})`, false)
                                }
                                className="flex-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-medium"
                              >
                                Profile
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onAddToCompare(m.canonical_smiles, `${profile.name}-${m.pathway}`)
                                }
                                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-medium"
                              >
                                + Compare
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Read-Across (GenRA / Experimental Neighbor Consensus) */}
      {profile && sectionTab === "readacross" && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Network className="w-4 h-4 text-cyan-400" />
                <InfoTooltip term="read_across" showIcon>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Experimental Read-Across (ChEMBL + Library Source Analogs)
                  </h3>
                </InfoTooltip>
                {raData && (
                  <>
                    <InfoTooltip term="applicability_confidence">
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                          CONF_BADGE[raData.applicability_confidence] ?? CONF_BADGE.Low
                        }`}
                      >
                        {raData.applicability_confidence} Confidence
                      </span>
                    </InfoTooltip>
                    {raData.cached && (
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-medium">
                        Cached
                      </span>
                    )}
                  </>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Nearest experimental neighbors with Maximum Common Substructure (MCS) diffs, concordance checks, and similarity-weighted estimates
              </p>
            </div>

            <button
              type="button"
              disabled={raLoading}
              onClick={() => void handleRunReadAcross(Boolean(raData))}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 text-xs font-semibold disabled:opacity-50"
            >
              <Network className="w-3.5 h-3.5" />
              {raLoading
                ? `Searching ChEMBL & Library... (${formatElapsed(raElapsed)})`
                : raData
                ? "Refresh Read-Across"
                : "Run Read-Across"}
            </button>
          </div>

          {raErr && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
              {raErr}
            </div>
          )}

          {raData && (
            <div className="space-y-4">
              <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>{raData.confidence_reason}</span>
              </div>

              {raData.consensus.length > 0 && (
                <div className="overflow-x-auto border border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-3 py-2">Read-Across Endpoint</th>
                        <th className="px-3 py-2">Source</th>
                        <th className="px-3 py-2">N</th>
                        <th className="px-3 py-2">
                          <InfoTooltip term="similarity_weighted">Similarity-Weighted</InfoTooltip>
                        </th>
                        <th className="px-3 py-2">Analog Range</th>
                        <th className="px-3 py-2">ADMET-AI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {raData.consensus.map((c, idx) => (
                        <tr key={idx} className="hover:bg-slate-900/40">
                          <td className="px-3 py-2 font-medium text-slate-200">{c.metric}</td>
                          <td className="px-3 py-2 text-slate-400">{c.source}</td>
                          <td className="px-3 py-2 tabular-nums text-slate-300">{c.n_analogs}</td>
                          <td className="px-3 py-2 font-semibold text-cyan-200">{c.weighted_estimate}</td>
                          <td className="px-3 py-2 text-slate-400">{c.range_summary}</td>
                          <td className="px-3 py-2 font-mono text-emerald-300">
                            {c.admet_ai_value || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {raData.analogs.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {raData.analogs.map((an) => (
                    <div
                      key={`${an.source}-${an.external_id}`}
                      className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-100 truncate">{an.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {an.source} · {an.external_id}
                            {an.max_phase != null ? ` · Phase ${an.max_phase}` : ""}
                          </div>
                        </div>
                        <InfoTooltip term="tanimoto">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 font-mono text-[10px] font-bold shrink-0">
                            {(an.morgan_tanimoto * 100).toFixed(0)}%
                          </span>
                        </InfoTooltip>
                      </div>

                      <div className="space-y-1">
                        <div
                          className="rounded-lg bg-white p-1.5 border border-slate-700 overflow-hidden"
                          dangerouslySetInnerHTML={{ __html: an.mcs_diff_svg }}
                        />
                        <div className="text-[9.5px] text-slate-400">
                          <InfoTooltip term="mcs_diff">
                            <span>MCS {an.mcs_atom_count} atoms (green shared / amber diff)</span>
                          </InfoTooltip>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          ΔMW {an.delta_mw > 0 ? `+${an.delta_mw}` : an.delta_mw}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          ΔlogP {an.delta_clogp > 0 ? `+${an.delta_clogp}` : an.delta_clogp}
                        </span>
                        <InfoTooltip term="ion_concordance">
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              an.ionization_match
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-amber-500/15 text-amber-200"
                            }`}
                          >
                            {an.ionization_match ? "Ion Match" : "Ion Diff"}
                          </span>
                        </InfoTooltip>
                      </div>

                      {an.activities.length > 0 && (
                        <div className="space-y-1 border-t border-slate-800 pt-1.5">
                          {an.activities.slice(0, 2).map((act, idx) => (
                            <div key={idx} className="text-[10px] text-slate-300 truncate">
                              {act.pchembl_value != null ? (
                                <InfoTooltip term="pchembl">
                                  <span className="text-cyan-300 font-semibold">
                                    pChEMBL {act.pchembl_value.toFixed(1)}
                                  </span>
                                </InfoTooltip>
                              ) : (
                                <span className="text-cyan-300 font-semibold">
                                  {act.standard_type} {act.standard_value ?? ""}
                                  {act.standard_units ?? ""}
                                </span>
                              )}{" "}
                              · {act.target_name}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => void runProfile(an.canonical_smiles, an.name, false)}
                          className="flex-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-medium"
                        >
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddToCompare(an.canonical_smiles, an.name)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-medium"
                        >
                          + Compare
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Local GPU Bio-Models Hub: TxGemma Consensus ADMET & CellGemma Perturbation */}
      {profile && sectionTab === "readacross" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-xs">
          {/* TxGemma Consensus ADMET */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    TxGemma Consensus ADMET
                  </h3>
                  {gpuStatus && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                        gpuStatus.engines.find((e) => e.id === "txgemma")?.ready
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                          : "bg-slate-800 border-slate-700 text-slate-300"
                      }`}
                    >
                      {gpuStatus.engines.find((e) => e.id === "txgemma")?.ready
                        ? "Local GPU Ready"
                        : "Local Weights Not Cached"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Cross-checks ADMET-AI GNN predictions against Therapeutics Data Commons (TDC) binary tasks
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {gpuStatus?.loaded_hf_model_id && !IS_STANDALONE && (
                  <button
                    type="button"
                    onClick={() => void handleUnloadGpuModels()}
                    title={`Release ${gpuStatus.loaded_hf_model_id} from GPU VRAM`}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-amber-300 font-medium"
                  >
                    Free VRAM
                  </button>
                )}
                <button
                  type="button"
                  disabled={txLoading}
                  onClick={() => void handleRunTxConsensus(Boolean(txData))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-200 font-semibold disabled:opacity-50"
                >
                  <Activity className="w-3.5 h-3.5" />
                  {txLoading
                    ? `Evaluating... (${formatElapsed(txElapsed)})`
                    : txData
                    ? "Refresh Consensus"
                    : "Run TxGemma Check"}
                </button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={txAllowLlm}
                onChange={(e) => setTxAllowLlm(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>
                Allow Gemini 4 Carbon TDC Second Opinion when local TxGemma weights are not installed (clearly labeled)
              </span>
            </label>

            {txErr && (
              <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {txErr}
              </div>
            )}

            {txData && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2 text-[11px]">
                  <span className="text-slate-300">
                    Engine: <strong className="text-cyan-200">{txData.engine_used}</strong>
                  </span>
                  {txData.agreement_pct != null && (
                    <span className="font-bold text-emerald-300">
                      Consensus Agreement: {txData.agreement_pct}%
                    </span>
                  )}
                </div>

                {!txData.local_txgemma_ready && (
                  <div className="text-[10.5px] bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-400 font-mono">
                    Setup local GPU TxGemma: <span className="text-slate-200">{txData.setup_command}</span>
                  </div>
                )}

                {txData.warnings && txData.warnings.length > 0 && (
                  <div className="p-2 rounded bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                    {txData.warnings.join(" ")}
                  </div>
                )}

                <div className="overflow-x-auto border border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-2.5 py-2">TDC Task</th>
                        <th className="px-2.5 py-2">ADMET-AI</th>
                        <th className="px-2.5 py-2">2nd Opinion</th>
                        <th className="px-2.5 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 tabular-nums">
                      {txData.comparisons.map((c) => (
                        <tr key={c.key} title={c.rationale} className="hover:bg-slate-900/50">
                          <td className="px-2.5 py-2">
                            <div className="font-medium text-slate-100">{c.label}</div>
                            <div className="text-[10px] text-slate-500">{c.rationale}</div>
                          </td>
                          <td className="px-2.5 py-2 font-mono text-slate-200">
                            {c.admet_ai_prob != null ? c.admet_ai_prob.toFixed(2) : "—"}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-cyan-200">
                            {c.secondary_prob != null ? `${c.secondary_prob.toFixed(2)} (${c.secondary_label})` : "—"}
                          </td>
                          <td className="px-2.5 py-2">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                c.agreement === "Agree"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : c.agreement === "Discordant"
                                  ? "bg-rose-500/20 text-rose-300"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {c.agreement}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* CellGemma Cellular Perturbation */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    CellGemma Cellular Perturbation
                  </h3>
                  {gpuStatus && (
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                        gpuStatus.engines.find((e) => e.id === "cellgemma")?.ready
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                          : "bg-slate-800 border-slate-700 text-slate-300"
                      }`}
                    >
                      {gpuStatus.engines.find((e) => e.id === "cellgemma")?.ready
                        ? "Local GPU Ready"
                        : "Local Weights Not Cached"}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Predicts cell-line transcriptional stress pathways (Nrf2, UPR, p53, mitochondrial, AhR) &amp; marker genes
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {gpuStatus?.loaded_hf_model_id && !IS_STANDALONE && (
                  <button
                    type="button"
                    onClick={() => void handleUnloadGpuModels()}
                    title={`Release ${gpuStatus.loaded_hf_model_id} from GPU VRAM`}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-amber-300 font-medium"
                  >
                    Free VRAM
                  </button>
                )}
                <button
                  type="button"
                  disabled={cellLoading}
                  onClick={() => void handleRunCellGemma(Boolean(cellData))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/45 text-cyan-200 font-semibold disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {cellLoading ? `Simulating... (${formatElapsed(cellElapsed)})` : "Predict Response"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <select
                value={cellLine}
                onChange={(e) => setCellLine(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
              >
                {["HepG2", "A549", "MCF7", "Primary Hepatocytes", "iPSC Cardiomyocytes"].map((cl) => (
                  <option key={cl} value={cl}>
                    {cl}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-slate-300">
                <span>Dose (µM):</span>
                <input
                  type="number"
                  min={0.1}
                  max={500}
                  step={1}
                  value={cellDose}
                  onChange={(e) => setCellDose(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cellAllowLlm}
                  onChange={(e) => setCellAllowLlm(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950"
                />
                <span>Gemini 4 Carbon Estimate if local weights absent</span>
              </label>
            </div>

            {cellErr && (
              <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                {cellErr}
              </div>
            )}

            {cellData && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2 text-[11px]">
                  <span className="text-slate-300">
                    Engine: <strong className="text-cyan-200">{cellData.engine_used}</strong>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold ${
                      cellData.cytotoxicity_risk === "Low"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : cellData.cytotoxicity_risk === "Elevated"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-amber-500/20 text-amber-200"
                    }`}
                  >
                    Cytotoxicity: {cellData.cytotoxicity_risk}
                  </span>
                </div>

                {!cellData.local_cellgemma_ready && cellData.setup_command && (
                  <div className="text-[10.5px] bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-400 font-mono">
                    Setup local GPU CellGemma: <span className="text-slate-200">{cellData.setup_command}</span>
                  </div>
                )}

                {cellData.warnings && cellData.warnings.length > 0 && (
                  <div className="p-2 rounded bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200">
                    {cellData.warnings.join(" ")}
                  </div>
                )}

                <p className="text-slate-200 leading-relaxed">{cellData.summary}</p>

                {cellData.pathways.length > 0 && (
                  <div className="space-y-1.5">
                    {cellData.pathways.map((pw, idx) => (
                      <div
                        key={idx}
                        className="bg-slate-900/60 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-100 truncate">{pw.pathway}</div>
                          <div className="text-[10px] text-slate-400 truncate">{pw.mechanism}</div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[10px] shrink-0">
                          {pw.direction} ({pw.score > 0 ? `+${pw.score}` : pw.score})
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {(cellData.upregulated_genes.length > 0 || cellData.downregulated_genes.length > 0) && (
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {cellData.upregulated_genes.map((g) => (
                      <span key={`up-${g}`} className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono">
                        ↑ {g}
                      </span>
                    ))}
                    {cellData.downregulated_genes.map((g) => (
                      <span key={`dn-${g}`} className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-300 font-mono">
                        ↓ {g}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

        </div>
      )}

      {/* Gemini MedChem Copilot */}
      {profile && sectionTab === "copilot" && (
        <div className="bg-[#0d1424] border border-violet-500/30 rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" />
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Gemini MedChem Optimization Copilot
                  </h3>
                  {aiData?.cached && (
                    <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] text-slate-300 font-medium">
                      Cached
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Generates RDKit-validated R-group &amp; bioisostere modifications tuned to your parent ADME/PBPK profile
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={aiObjective}
                onChange={(e) => setAiObjective(e.target.value)}
                className="flex-1 min-w-[260px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                placeholder="Optimization goal (e.g. lower hERG & cLogP while preserving CNS MPO)"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleRunCopilot(Boolean(aiData))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiLoading
                  ? `Designing Analogs... (${formatElapsed(aiElapsed)})`
                  : aiData
                  ? "Regenerate Ideas"
                  : "Suggest Analogs"}
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-[11px] text-violet-200 cursor-pointer">
              <input
                type="checkbox"
                checked={aiDeepReasoning}
                onChange={(e) => setAiDeepReasoning(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950"
              />
              <span>Escalate to Gemini 4 Carbon (High Thinking)</span>
            </label>
          </div>

          {aiErr && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-2.5">
              {aiErr}
            </div>
          )}

          {aiData && (
            <div className="space-y-3">
              <p className="text-xs text-slate-200 leading-relaxed">{aiData.executive_summary}</p>
              {aiData.key_liabilities.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {aiData.key_liabilities.map((liab, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200"
                    >
                      {liab}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {aiData.proposals.map((prop, idx) => (
                  <div
                    key={`${prop.canonical_smiles}-${idx}`}
                    className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5 text-xs"
                  >
                    <div className="space-y-2">
                      <div>
                        <div className="font-semibold text-violet-200">{prop.name}</div>
                        <div className="text-[10px] text-slate-400">{prop.modification}</div>
                      </div>
                      <div
                        className="rounded-lg bg-white p-1.5 border border-slate-700 overflow-hidden"
                        dangerouslySetInnerHTML={{ __html: prop.svg }}
                      />
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <InfoTooltip term="clogp">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            ΔcLogP {prop.delta_clogp > 0 ? `+${prop.delta_clogp}` : prop.delta_clogp}
                          </span>
                        </InfoTooltip>
                        <InfoTooltip term="tpsa">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            ΔTPSA {prop.delta_tpsa > 0 ? `+${prop.delta_tpsa}` : prop.delta_tpsa}
                          </span>
                        </InfoTooltip>
                        <InfoTooltip term="qed">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300">
                            QED {prop.qed}
                          </span>
                        </InfoTooltip>
                      </div>
                      {(prop.herg_prob != null || prop.dili_prob != null || prop.pbpk_bioavail_pct != null) && (
                        <div className="flex flex-wrap gap-1 text-[10px] tabular-nums">
                          {prop.herg_prob != null && (
                            <span
                              className={`px-1.5 py-0.5 rounded ${
                                (prop.delta_herg ?? 0) < -0.02
                                  ? "bg-emerald-500/20 text-emerald-200"
                                  : (prop.delta_herg ?? 0) > 0.02
                                  ? "bg-rose-500/20 text-rose-200"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              hERG {prop.herg_prob.toFixed(2)}
                              {prop.delta_herg != null
                                ? ` (${prop.delta_herg > 0 ? "+" : ""}${prop.delta_herg.toFixed(2)})`
                                : ""}
                            </span>
                          )}
                          {prop.dili_prob != null && (
                            <span
                              className={`px-1.5 py-0.5 rounded ${
                                (prop.delta_dili ?? 0) < -0.02
                                  ? "bg-emerald-500/20 text-emerald-200"
                                  : (prop.delta_dili ?? 0) > 0.02
                                  ? "bg-rose-500/20 text-rose-200"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              DILI {prop.dili_prob.toFixed(2)}
                              {prop.delta_dili != null
                                ? ` (${prop.delta_dili > 0 ? "+" : ""}${prop.delta_dili.toFixed(2)})`
                                : ""}
                            </span>
                          )}
                          {prop.pbpk_bioavail_pct != null && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200">
                              F {prop.pbpk_bioavail_pct}%
                              {prop.delta_bioavail_pct != null
                                ? ` (${prop.delta_bioavail_pct > 0 ? "+" : ""}${prop.delta_bioavail_pct}%)`
                                : ""}
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] text-slate-300 leading-snug">{prop.rationale}</p>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => void runProfile(prop.canonical_smiles, prop.name, false)}
                        className="flex-1 px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold"
                      >
                        Profile
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPbpkOverlay([
                            { name: profile.name, smiles: profile.canonical_smiles },
                            { name: prop.name, smiles: prop.canonical_smiles },
                          ])
                        }
                        className="flex-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-[10px] font-semibold"
                      >
                        PBPK vs Parent
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: ADMET-AI Deep Learning + BOILED-Egg Permeation & pH-LogD Explorer */}
      {profile?.admet && sectionTab === "admet" && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                ADMET-AI Deep Learning Predictions ({profile.admet.endpoints.length} Endpoints)
              </h3>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] text-emerald-200 font-semibold">
                {profile.admet.device}
                {profile.admet.cached
                  ? " · Cached"
                  : profile.admet.runtime_ms != null
                  ? ` · ${(profile.admet.runtime_ms / 1000).toFixed(2)}s`
                  : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setAdmetFilter((f) => (f === "all" ? "flagged" : "all"))}
                className={`px-2.5 py-1 rounded-lg border font-medium ${
                  admetFilter === "flagged"
                    ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                    : "bg-slate-900 border-slate-700 text-slate-300"
                }`}
              >
                {admetFilter === "flagged" ? "Showing Flagged Only" : "Show Flagged Only"}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void runProfile(profile.canonical_smiles, profile.name, true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                Re-run GPU
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs">
            {ADMET_CATS.map((cat) => {
              const termKey = ADMET_CAT_TERM[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAdmetCat(cat)}
                  className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                    admetCat === cat
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {termKey ? <InfoTooltip term={termKey}>{cat}</InfoTooltip> : cat}
                </button>
              );
            })}
          </div>

          {profile.admet.error ? (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/35 rounded-lg p-3">
              {profile.admet.error}
            </div>
          ) : (
            <div className="space-y-3.5">
              <AdmetScorecard profile={profile} />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {filteredEndpoints.map((ep) => (
                <div
                  key={ep.key}
                  className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <InfoTooltip
                      title={ep.label}
                      summary={ep.description}
                      why={`Category: ${ep.category}. Status '${ep.status}' indicates relative ADMET desirability.`}
                    >
                      <span className="font-medium text-slate-200 leading-tight">{ep.label}</span>
                    </InfoTooltip>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase shrink-0 ${
                        STATUS_BADGE[ep.status] ?? STATUS_BADGE.info
                      }`}
                    >
                      {ep.status}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between text-xs tabular-nums">
                    <span className="font-mono font-bold text-slate-100">
                      {ep.value.toFixed(ep.units === "prob" ? 3 : 2)}
                      <span className="text-[10px] font-normal text-slate-500 ml-1">{ep.units}</span>
                    </span>
                    {ep.drugbank_percentile != null && (
                      <InfoTooltip term="drugbank_percentile">
                        <span className="text-[10px] text-cyan-300">
                          DrugBank p{ep.drugbank_percentile.toFixed(0)}
                        </span>
                      </InfoTooltip>
                    )}
                  </div>
                  {ep.drugbank_percentile != null && (
                    <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-cyan-500/80"
                        style={{ width: `${Math.min(100, Math.max(0, ep.drugbank_percentile))}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Merged BOILED-Egg Permeation & Physiological pH-LogD Explorer inside ADMET tab */}
      {profile && d && sectionTab === "admet" && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <InfoTooltip term="boiled_egg" showIcon>
                <span className="font-semibold uppercase tracking-wider text-slate-200">
                  BOILED-Egg Permeation, Oral Rules &amp; Physiological pH-LogD Curve
                </span>
              </InfoTooltip>
              <span
                className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                  profile.boiled_egg.bbb_in_yolk
                    ? "bg-amber-500/20 border-amber-500/45 text-amber-200"
                    : profile.boiled_egg.hia_in_egg
                    ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                    : "bg-rose-500/20 border-rose-500/45 text-rose-200"
                }`}
              >
                {profile.boiled_egg.region}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPermeationPanel((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] text-cyan-300"
            >
              {showPermeationPanel ? (
                <>
                  Collapse <ChevronUp className="w-3 h-3" />
                </>
              ) : (
                <>
                  Expand <ChevronDown className="w-3 h-3" />
                </>
              )}
            </button>
          </div>

          {showPermeationPanel && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 bg-slate-900/50 border border-slate-800 rounded-xl p-3 space-y-3">
                <BoiledEggChart
                  points={[
                    {
                      name: profile.name,
                      tpsa: profile.boiled_egg.tpsa,
                      wlogp: profile.boiled_egg.wlogp,
                      region: profile.boiled_egg.region,
                    },
                  ]}
                />
                <div className="flex flex-wrap gap-1.5 text-[10px] pt-1 border-t border-slate-800">
                  <InfoTooltip term="lipinski">
                    <span
                      className={`px-2 py-0.5 rounded border font-semibold ${
                        profile.rules.lipinski_pass
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                      }`}
                    >
                      Lipinski ({4 - profile.rules.lipinski_violations}/4)
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="veber">
                    <span
                      className={`px-2 py-0.5 rounded border font-semibold ${
                        profile.rules.veber_pass
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                      }`}
                    >
                      Veber {profile.rules.veber_pass ? "Pass" : "Fail"}
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="egan">
                    <span
                      className={`px-2 py-0.5 rounded border font-semibold ${
                        profile.rules.egan_pass
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                          : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                      }`}
                    >
                      Egan {profile.rules.egan_pass ? "Pass" : "Fail"}
                    </span>
                  </InfoTooltip>
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                    CNS MPO: <strong className="text-slate-100">{d.cns_mpo}/6</strong>
                  </span>
                </div>
              </div>

              <div className="lg:col-span-7">
                <PhLogDCurve
                  clogp={d.clogp}
                  acidicPka={profile.ionization.acidic_pka}
                  basicPka={profile.ionization.basic_pka}
                  ionizationType={profile.ionization.ionization_type}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
