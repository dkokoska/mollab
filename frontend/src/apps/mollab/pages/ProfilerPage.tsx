import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, Bookmark, BookOpen, Bot, Box, ChevronDown, Download, GitCompare, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Printer, RefreshCw, Sparkles } from "lucide-react";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { DOMAIN_PROFILES, IS_STANDALONE, mollabApi } from "../api";
import { SaveToNotebookButton } from "../components/SaveToNotebookButton";
import { WorkbenchDecisionStrip } from "../components/WorkbenchDecisionStrip";
import { openPrintableDossier } from "../dossierPrint";
import { useAudienceMode } from "../useAudienceMode";
import { useElapsedSeconds } from "../useElapsedSeconds";
import type {
  AdmetEndpointItem,
  CellGemmaPerturbationResponse,
  CompoundProfileResponse,
  ConformersResponse,
  CropHazardDatasetsResponse,
  DomainProfileId,
  EnvFateAssessmentResponse,
  EpaCtxProfileResponse,
  ExplainResponse,
  GhsHazardResponse,
  GpuEnginesStatusResponse,
  MedChemCopilotResponse,
  MetabolitesResponse,
  MoaDeepResponse,
  ProjectRecord,
  QsarModelSummary,
  QsarPredictionRow,
  QuantumProfileResponse,
  ReadAcrossResponse,
  TargetSelectivityResponse,
  TxGemmaConsensusResponse,
} from "../types";
import { CopilotOptimizeLens } from "./profiler/CopilotOptimizeLens";
import { EnvelopePhyschemLens } from "./profiler/EnvelopePhyschemLens";
import { FateMetabolismLens } from "./profiler/FateMetabolismLens";
import { MechanismAnalogsLens } from "./profiler/MechanismAnalogsLens";
import { MoleculeInspectorRail } from "./profiler/MoleculeInspectorRail";
import { ProfilerAudienceBrief } from "./profiler/ProfilerAudienceBrief";
import { QuantumElectronicsLens } from "./profiler/QuantumElectronicsLens";
import { SafetyEcotoxLens } from "./profiler/SafetyEcotoxLens";
import {
  looksLikeSmiles,
  normalizeSafetySubTab,
  type FateSubTab,
  type SafetySubTab,
  type StoryLensId,
  type TriageSummary,
} from "./profiler/shared";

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
  onOpenGisFieldMap?: (smiles: string, name: string) => void;
  onOpenInDocking: (smiles: string, name: string) => void;
  onOpenInLeadLab: (
    smiles: string,
    name: string,
    objectiveOverride?: string,
    sourceLabel?: string
  ) => void;
  onOpenInAgent: (smiles: string, name: string) => void;
  onOpenInLiterature?: (smiles: string, name: string, tab?: "dossier" | "deep") => void;
  onExplainInAgent?: (prompt: string, smiles?: string, name?: string) => void;
  onAddToCompare: (smiles: string, name: string) => void;
  onSendSeriesToCompare?: (items: { name: string; smiles: string }[]) => void;
  onOpenPbpkOverlay: (compounds: { name: string; smiles: string }[]) => void;
  onLibraryChanged: () => void;
  onOpenStructureOcr?: (file?: File | null) => void;
  requestedLens?: {
    lens: StoryLensId;
    safetySubTab?: SafetySubTab;
    fateSubTab?: FateSubTab;
    seq: number;
  } | null;
}

const BRIEF_COLLAPSED_STORAGE_KEY = "mollab_profiler_brief_collapsed_v2";

function loadBriefCollapsed(): boolean {
  try {
    const raw = window.localStorage.getItem(BRIEF_COLLAPSED_STORAGE_KEY);
    if (raw === null) return true;
    return raw === "1";
  } catch {
    return true;
  }
}

export const ProfilerPage: React.FC<Props> = ({
  activeSmiles,
  activeName,
  domainProfile = "agro_herbicide",
  projects,
  activeProjectId = "",
  onChangeActive,
  onOpenInPbpk,
  onOpenGisFieldMap,
  onOpenInDocking,
  onOpenInLeadLab,
  onOpenInAgent,
  onOpenInLiterature,
  onExplainInAgent,
  onAddToCompare,
  onSendSeriesToCompare,
  onOpenPbpkOverlay,
  onLibraryChanged,
  onOpenStructureOcr,
  requestedLens,
}) => {
  const [omniboxInput, setOmniboxInput] = useState(activeSmiles);
  const [highlightAlerts, setHighlightAlerts] = useState(true);
  const [strictAlerts, setStrictAlerts] = useState(false);
  const [selectedAlertIdx, setSelectedAlertIdx] = useState<number | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<number | "">(
    activeProjectId || (projects[0]?.id ?? "")
  );

  // Split-workbench Story-Arc Lens navigation
  const [storyLens, setStoryLens] = useState<StoryLensId>("envelope");
  const [safetySubTab, setSafetySubTab] = useState<SafetySubTab>("alerts");
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!actionsMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [actionsMenuOpen]);
  const [fateSubTab, setFateSubTab] = useState<FateSubTab>(() =>
    domainProfile.startsWith("agro_") ? "fate" : "metabolism"
  );

  useEffect(() => {
    setFateSubTab(domainProfile.startsWith("agro_") ? "fate" : "metabolism");
  }, [domainProfile]);

  useEffect(() => {
    if (!requestedLens) return;
    setStoryLens(requestedLens.lens);
    const shouldCollapse = requestedLens.lens !== "envelope";
    setRailCollapsed(shouldCollapse);
    if (shouldCollapse) setRailExpanded(false);
    if (requestedLens.safetySubTab) {
      setSafetySubTab(normalizeSafetySubTab(requestedLens.safetySubTab));
    }
    if (requestedLens.fateSubTab) {
      setFateSubTab(requestedLens.fateSubTab);
    }
  }, [requestedLens]);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [railExpanded, setRailExpanded] = useState(false);
  const [briefCollapsed, setBriefCollapsed] = useState<boolean>(() => loadBriefCollapsed());
  const [audience] = useAudienceMode();

  const [showAllDescriptors, setShowAllDescriptors] = useState(false);
  const [showPermeationPanel, setShowPermeationPanel] = useState(true);
  const [showStudiesPanel, setShowStudiesPanel] = useState(true);
  const [showHazardAnalogs, setShowHazardAnalogs] = useState(true);
  const [metabSubView, setMetabSubView] = useState<"all" | "env" | "human">("all");

  const [profile, setProfile] = useState<CompoundProfileResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [resolveNotice, setResolveNotice] = useState<string | null>(null);

  const [admetCat, setAdmetCat] = useState<string>("All");
  const [admetFilter, setAdmetFilter] = useState<string>("all");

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

  const [structureView, setStructureView] = useState<"2d" | "explain" | "sketch" | "3d">(
    IS_STANDALONE ? "2d" : "sketch"
  );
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
  const [ctxData, setCtxData] = useState<EpaCtxProfileResponse | null>(null);
  const [ctxLoading, setCtxLoading] = useState(false);
  const [ctxErr, setCtxErr] = useState<string | null>(null);
  const [moaDeepData, setMoaDeepData] = useState<MoaDeepResponse | null>(null);
  const [moaDeepLoading, setMoaDeepLoading] = useState(false);
  const [moaDeepErr, setMoaDeepErr] = useState<string | null>(null);
  const [quantumData, setQuantumData] = useState<QuantumProfileResponse | null>(null);
  const [quantumLoading, setQuantumLoading] = useState(false);
  const [quantumErr, setQuantumErr] = useState<string | null>(null);
  const [quantumSolvent, setQuantumSolvent] = useState<"water" | "gas">("water");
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
  const [emaDailyDoseMg, setEmaDailyDoseMg] = useState<number>(100);
  const [emaFpen, setEmaFpen] = useState<number>(0.01);
  const [envNumApps, setEnvNumApps] = useState<number>(1);
  const [envUseAnchors, setEnvUseAnchors] = useState<boolean>(true);
  const [envDegradateFilter, setEnvDegradateFilter] = useState<"all" | "hydrolysis" | "microbial" | "photolysis" | "traps">("all");
  const [qsarModels, setQsarModels] = useState<QsarModelSummary[]>([]);
  const [selectedQsarId, setSelectedQsarId] = useState<number | "">("");
  const [qsarPred, setQsarPred] = useState<QsarPredictionRow | null>(null);
  const [qsarPredLoading, setQsarPredLoading] = useState(false);

  const profileSeqRef = useRef(0);
  const quantumSeqRef = useRef(0);
  const tabsSectionRef = useRef<HTMLDivElement | null>(null);
  const raElapsed = useElapsedSeconds(raLoading);
  const aiElapsed = useElapsedSeconds(aiLoading);
  const txElapsed = useElapsedSeconds(txLoading);
  const cellElapsed = useElapsedSeconds(cellLoading);
  const explainElapsed = useElapsedSeconds(explainLoading);
  const confElapsed = useElapsedSeconds(confLoading);
  const metabElapsed = useElapsedSeconds(metabLoading);
  const ctxElapsed = useElapsedSeconds(ctxLoading);

  useEffect(() => {
    if (activeProjectId !== "" && activeProjectId !== selectedProjectId) {
      setSelectedProjectId(activeProjectId);
    } else if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [activeProjectId, projects, selectedProjectId]);

  useEffect(() => {
    mollabApi
      .listQsarModels()
      .then(setQsarModels)
      .catch(() => {
        // non-fatal
      });
  }, []);

  useEffect(() => {
    if (selectedQsarId === "" || !profile?.canonical_smiles) {
      setQsarPred(null);
      return;
    }
    let active = true;
    setQsarPredLoading(true);
    void mollabApi
      .predictWithQsar(Number(selectedQsarId), {
        items: [{ name: profile.name, smiles: profile.canonical_smiles }],
        render_svg: false,
      })
      .then((res) => {
        if (active) setQsarPred(res.predictions[0] ?? null);
      })
      .catch(() => {
        if (active) setQsarPred(null);
      })
      .finally(() => {
        if (active) setQsarPredLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedQsarId, profile?.canonical_smiles, profile?.name]);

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

  const toggleBriefCollapsed = () => {
    setBriefCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(BRIEF_COLLAPSED_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const runProfile = useCallback(
    async (smi: string, nm?: string, forceAdmet = false, suppressErr = false): Promise<boolean> => {
      const cleanSmi = smi.trim();
      if (!cleanSmi) return false;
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
      setCtxData(null);
      setCtxLoading(false);
      setCtxErr(null);
      setMoaDeepData(null);
      setMoaDeepErr(null);
      setMoaDeepLoading(false);
      setQuantumData(null);
      setQuantumErr(null);
      setQuantumLoading(false);
      quantumSeqRef.current += 1;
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
        if (seq !== profileSeqRef.current) return true;
        setProfile(res);
        setOmniboxInput(res.canonical_smiles);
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

        // Hydrate Environmental Fate, Degradate Tree, Tier-1 RQ & EU/US/BR Scorecard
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
            use_experimental_anchors: envUseAnchors,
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
            if (cached.quantum) {
              setQuantumData((prev) => prev ?? cached.quantum ?? null);
              setQuantumSolvent(cached.quantum.solvent === "gas" ? "gas" : "water");
            }
            if (cached.epa_ctx) {
              setCtxData((prev) => prev ?? cached.epa_ctx ?? null);
            }
          })
          .catch(() => {
            // non-fatal
          });
        return true;
      } catch (e) {
        if (seq === profileSeqRef.current) {
          if (!suppressErr) {
            setErr(e instanceof Error ? e.message : "Failed to profile SMILES");
          }
          setGhsLoading(false);
          setHazardDsLoading(false);
          setEnvFateLoading(false);
        }
        return false;
      } finally {
        if (seq === profileSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [onChangeActive, domainProfile, strictAlerts, envRateGHa, envUsePattern, envSoilPh, envNumApps, envBufferM, envUseAnchors]
  );

  useEffect(() => {
    setOmniboxInput(activeSmiles);
    if (!profile || profile.canonical_smiles !== activeSmiles) {
      void runProfile(activeSmiles, activeName, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSmiles, activeName]);

  const handleOmniboxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = omniboxInput.trim();
    if (!q) return;
    setErr(null);
    setResolveNotice(null);

    if (IS_STANDALONE) {
      const preserved = q === profile?.canonical_smiles ? profile?.name : q === activeSmiles ? activeName : undefined;
      await runProfile(q, preserved, false);
      return;
    }

    if (looksLikeSmiles(q)) {
      const preserved = q === profile?.canonical_smiles ? profile?.name : q === activeSmiles ? activeName : undefined;
      const ok = await runProfile(q, preserved, false, true);
      if (ok) return;
      // Fallback: maybe user typed an unusual chemical identifier
      setResolving(true);
      try {
        const resolved = await mollabApi.resolveName(q);
        setOmniboxInput(resolved.canonical_smiles);
        setResolveNotice(`Resolved '${q}' via ${resolved.source}`);
        await runProfile(resolved.canonical_smiles, resolved.name, false);
      } catch (e2) {
        setErr(e2 instanceof Error ? e2.message : "Invalid SMILES or unresolved compound identifier");
      } finally {
        setResolving(false);
      }
      return;
    }

    // Query looks like a compound name, systematic IUPAC name, PubChem CID, or ChEMBL ID
    setResolving(true);
    try {
      const resolved = await mollabApi.resolveName(q);
      setOmniboxInput(resolved.canonical_smiles);
      setResolveNotice(`Resolved '${q}' via ${resolved.source}`);
      setResolving(false);
      await runProfile(resolved.canonical_smiles, resolved.name, false);
    } catch {
      setResolving(false);
      // Fallback: short valid SMILES without punctuation (e.g. "CCO", "c1ccccc1")
      await runProfile(q, q, false);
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
      if (reqSeq === profileSeqRef.current) setRaData(res);
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setRaErr(e instanceof Error ? e.message : "Read-Across lookup failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) setRaLoading(false);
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
      if (reqSeq === profileSeqRef.current) setAiData(res);
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setAiErr(e instanceof Error ? e.message : "Gemini MedChem Copilot failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) setAiLoading(false);
    }
  };

  const handleRunEpaCtx = async (force = false) => {
    if (!profile) return;
    setCtxLoading(true);
    setCtxErr(null);
    try {
      const res = await mollabApi.getEpaCtxProfile(profile.canonical_smiles, {
        dtxsid: hazardDs?.epa_ecotox?.dtxsid || undefined,
        force,
      });
      setCtxData(res);
    } catch (e) {
      setCtxErr(e instanceof Error ? e.message : "EPA CompTox / CTX lookup failed");
    } finally {
      setCtxLoading(false);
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
      if (reqSeq === profileSeqRef.current) setMetabData(res);
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setMetabErr(e instanceof Error ? e.message : "Metabolite prediction failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) setMetabLoading(false);
    }
  };

  const handleRunEnvFate = async (
    overrides?: Partial<{
      rate: number;
      usePattern: "foliar_spray" | "soil_incorporated" | "seed_treatment";
      soilPh: number;
      bufferM: number;
      numApps: number;
      useAnchors: boolean;
      dailyDoseMg: number;
      fPen: number;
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
    const anchors = overrides?.useAnchors ?? envUseAnchors;
    const dose = overrides?.dailyDoseMg ?? emaDailyDoseMg;
    const fpen = overrides?.fPen ?? emaFpen;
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
        use_experimental_anchors: anchors,
        daily_dose_mg: dose,
        f_pen: fpen,
        force: overrides?.force ?? false,
      });
      if (reqSeq === profileSeqRef.current) setEnvFateData(res);
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setEnvFateErr(e instanceof Error ? e.message : "Environmental fate assessment failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) setEnvFateLoading(false);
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
      if (reqSeq === profileSeqRef.current) setMoaDeepData(res);
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setMoaDeepErr(e instanceof Error ? e.message : "Deep ML/3D MoA prediction failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) setMoaDeepLoading(false);
    }
  };

  const handleRunQuantum = useCallback(
    async (force = false, solventOverride?: "water" | "gas") => {
      if (!profile) return;
      const effSolv = solventOverride ?? quantumSolvent;
      const reqSeq = profileSeqRef.current;
      const qSeq = ++quantumSeqRef.current;
      setQuantumLoading(true);
      setQuantumErr(null);
      try {
        const res = await mollabApi.computeQuantumProfile({
          smiles: profile.canonical_smiles,
          name: profile.name,
          solvent: effSolv,
          force,
        });
        if (reqSeq === profileSeqRef.current && qSeq === quantumSeqRef.current) {
          setQuantumData(res);
        }
      } catch (e) {
        if (reqSeq === profileSeqRef.current && qSeq === quantumSeqRef.current) {
          setQuantumErr(e instanceof Error ? e.message : "Quantum calculation failed");
        }
      } finally {
        if (reqSeq === profileSeqRef.current && qSeq === quantumSeqRef.current) {
          setQuantumLoading(false);
        }
      }
    },
    [profile, quantumSolvent]
  );

  const handleCancelQuantum = useCallback(() => {
    quantumSeqRef.current += 1;
    setQuantumLoading(false);
  }, []);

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
      if (reqSeq === profileSeqRef.current) setMoaSelectData(res);
    } catch (e) {
      if (reqSeq === profileSeqRef.current) {
        setMoaSelectErr(e instanceof Error ? e.message : "ChEMBL selectivity lookup failed");
      }
    } finally {
      if (reqSeq === profileSeqRef.current) setMoaSelectLoading(false);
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

  const handleChangeStoryLens = useCallback((nextLens: StoryLensId) => {
    setStoryLens(nextLens);
    const shouldCollapse = nextLens !== "envelope";
    setRailCollapsed(shouldCollapse);
    if (shouldCollapse) setRailExpanded(false);
  }, []);

  const jumpToLens = useCallback(
    (lens: StoryLensId, sub?: SafetySubTab | FateSubTab) => {
      setStoryLens(lens);
      const shouldCollapse = lens !== "envelope";
      setRailCollapsed(shouldCollapse);
      if (shouldCollapse) setRailExpanded(false);
      if (
        lens === "safety" &&
        sub &&
        sub !== "fate" &&
        sub !== "metabolism" &&
        sub !== "regulatory" &&
        sub !== "all"
      ) {
        setSafetySubTab(normalizeSafetySubTab(sub));
      } else if (
        lens === "fate_reg" &&
        (sub === "fate" || sub === "metabolism" || sub === "regulatory" || sub === "all")
      ) {
        setFateSubTab(sub);
      }
      tabsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    },
    []
  );

  const triageSummary: TriageSummary | null = useMemo(() => {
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

    const findEp = (key: string): number | null => {
      const hit = profile.admet?.endpoints?.find(
        (ep) => ep.key.toLowerCase() === key.toLowerCase()
      );
      return hit && typeof hit.value === "number" ? hit.value : null;
    };
    const hergProb = findEp("hERG");
    const diliProb = findEp("DILI");
    const amesProb = findEp("AMES");
    const cyp3a4Prob = findEp("CYP3A4_Veith");
    const cnsMpo = profile.descriptors.cns_mpo;
    const lipinskiPass = profile.rules.lipinski_pass;

    if (!isAgroMode) {
      const pharmaHigh =
        highAlertCount > 0 ||
        (hergProb != null && hergProb >= 0.65) ||
        (diliProb != null && diliProb >= 0.7) ||
        (amesProb != null && amesProb >= 0.7) ||
        ghsDanger;
      const pharmaMod =
        !pharmaHigh &&
        (totalAlerts > 0 ||
          (hergProb != null && hergProb >= 0.4) ||
          (diliProb != null && diliProb >= 0.45) ||
          (amesProb != null && amesProb >= 0.45) ||
          (cyp3a4Prob != null && cyp3a4Prob >= 0.65) ||
          (domainProfile === "pharma_cns" && cnsMpo < 4.0) ||
          (domainProfile === "pharma" && !lipinskiPass) ||
          ghsWarning);
      const overallVerdict: TriageSummary["overallVerdict"] = pharmaHigh
        ? "High Concern"
        : pharmaMod
        ? "Caution"
        : "Clean";
      const badgeCount =
        totalAlerts +
        (hergProb != null && hergProb >= 0.4 ? 1 : 0) +
        (diliProb != null && diliProb >= 0.45 ? 1 : 0) +
        (amesProb != null && amesProb >= 0.45 ? 1 : 0) +
        (cyp3a4Prob != null && cyp3a4Prob >= 0.65 ? 1 : 0);
      return {
        highAlertCount,
        totalAlerts,
        cutoffCount: 0,
        highCutoff: false,
        euFlagged: false,
        beeRisk: "Not Synced",
        beeProb: null,
        aqRisk: "Not Synced",
        minAqMgL: null,
        edRisk: "Unknown",
        pmtStatus: "Pass",
        gusScore: null,
        trapCount: 0,
        ghsDanger,
        ghsWarning,
        hergProb,
        diliProb,
        amesProb,
        cyp3a4Prob,
        cnsMpo,
        lipinskiPass,
        overallVerdict,
        badgeCount,
      };
    }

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

    const overallVerdict: TriageSummary["overallVerdict"] = hasHigh
      ? "High Concern"
      : hasModerate
      ? "Caution"
      : "Clean";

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
      hergProb,
      diliProb,
      amesProb,
      cyp3a4Prob,
      cnsMpo,
      lipinskiPass,
      overallVerdict,
      badgeCount,
    };
  }, [profile, hazardDs, ghsData, envFateData, isAgroMode, domainProfile]);

  return (
    <div className="space-y-3">
      {/* Compact inline notices only when active (replaces permanent ProfilerCommandBar row) */}
      {(resolveNotice || err || saveMsg) && (
        <div className="space-y-1.5 text-xs">
          {resolveNotice && (
            <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-cyan-200">
              {resolveNotice}
            </div>
          )}
          {err && (
            <div className="px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-200">
              {err}
            </div>
          )}
          {saveMsg && (
            <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-emerald-200">
              {saveMsg}
            </div>
          )}
        </div>
      )}

      {/* Full-Width Decision Strip + Sticky Alpha Tabs + Contextual Structure Rail */}
      {profile && d && (
        <div className="space-y-3">
          {/* Full-Width Decision & Provenance Strip */}
          {(() => {
            const v = triageSummary?.overallVerdict;
            const verdict =
              v === "High Concern" ? "stop" : v === "Caution" ? "caution" : "go";
            const verdictLabel = v || "Clean Profile";
            const hasExp =
              Boolean(envFateData?.measured_anchored) ||
              Boolean(hazardDs?.epa_ecotox?.exact_match) ||
              Boolean(hazardDs?.bee_toxicity?.exact_match);
            const scoreLabel =
              isAgroMode && profile.agro
                ? `${profile.agro.herbicide_score}/100`
                : `${d.qed}`;
            const dt50Val = envFateData?.soil_dt50_days ?? profile.agro?.soil_dt50_days;
            return (
              <div className="flex flex-col xl:flex-row xl:items-center gap-2">
                <div className="flex-1 min-w-0">
                  <WorkbenchDecisionStrip
                    verdict={verdict}
                    verdictLabel={verdictLabel}
                    summary={`${profile.name} (${d.mw} Da · cLogP ${d.clogp} · ${
                      isAgroMode && profile.agro
                        ? profile.agro.mobility_class.split(" (")[0]
                        : profile.boiled_egg.region
                    })`}
                    metrics={[
                      {
                        label: isAgroMode ? "Agro Fit" : "QED",
                        value: scoreLabel,
                        tone: isAgroMode && profile.agro && profile.agro.herbicide_score >= 60 ? "emerald" : "cyan",
                      },
                      {
                        label: "Alerts",
                        value: `${profile.alerts.length}`,
                        tone: profile.alerts.some((a) => a.severity === "high")
                          ? "rose"
                          : profile.alerts.length > 0
                          ? "amber"
                          : "emerald",
                      },
                      ...(isAgroMode && dt50Val != null
                        ? [
                            {
                              label: "Soil DT50",
                              value: `${dt50Val}d`,
                              tone: (dt50Val > 120 ? "rose" : dt50Val > 60 ? "amber" : "emerald") as "rose" | "amber" | "emerald",
                            },
                          ]
                        : [{ label: "LogD7.4", value: `${d.logd_74}`, tone: "cyan" as const }]),
                      {
                        label: isAgroMode ? "MoA" : "Lipinski",
                        value: isAgroMode
                          ? hazardDs?.moa_prediction?.predicted_code || "Unassigned"
                          : `${4 - profile.rules.lipinski_violations}/4`,
                        tone: "slate",
                      },
                    ]}
                    provenance={
                      hasExp
                        ? {
                            kind: "mixed",
                            label: "MEASURED + IN SILICO",
                            detail: "Anchored with IUCLID / OECD / Wet-Lab experimental measurements where available",
                          }
                        : {
                            kind: "insilico",
                            label: "IN SILICO · RDKIT / ADMET",
                            detail: "RDKit descriptors + GPU ADMET-AI + mechanistic environmental fate",
                          }
                    }
                    action={
                      v === "High Concern" || v === "Caution"
                        ? {
                            label: "Design around →",
                            tone: v === "High Concern" ? "amber" : "cyan",
                            onClick: () =>
                              onOpenInLeadLab(
                                profile.canonical_smiles,
                                profile.name,
                                `Address ${profile.name} key liabilities (${
                                  profile.alerts.map((a) => a.catalog).slice(0, 2).join(", ") ||
                                  envFateData?.pmt_status ||
                                  "safety/fate flags"
                                }) while retaining target activity and plant uptake.`,
                                "Profiler Decision Strip"
                              ),
                          }
                        : undefined
                    }
                    rightExtra={
                      <div className="relative" ref={actionsMenuRef}>
                        <button
                          type="button"
                          onClick={() => setActionsMenuOpen((o) => !o)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-[10.5px] font-medium whitespace-nowrap"
                          title="Save, Send to PBPK/Docking/Lead Lab, Literature, Re-run ADMET, or Export SDF"
                        >
                          <MoreHorizontal className="w-3 h-3" />
                          <span>Actions</span>
                          <ChevronDown className="w-2.5 h-2.5 opacity-70" />
                        </button>
                        {actionsMenuOpen && (
                          <div className="absolute right-0 mt-1.5 w-56 rounded-lg bg-[#0f1523] border border-slate-700/80 shadow-2xl py-1.5 z-40 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                void handleSaveToLibrary();
                              }}
                              className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-emerald-200 hover:bg-slate-800/70"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                              Save Compound to Library
                            </button>
                            {!IS_STANDALONE && onOpenInLiterature && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionsMenuOpen(false);
                                  onOpenInLiterature(profile.canonical_smiles, profile.name, "dossier");
                                }}
                                className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-sky-200 hover:bg-slate-800/70"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                Lit / Prior Art Search
                              </button>
                            )}
                            <div className="my-1 border-t border-slate-800" />
                            <div className="px-3 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                              Send To
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                onOpenInPbpk(profile.canonical_smiles, profile.name);
                              }}
                              className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/70"
                            >
                              <Activity className="w-3.5 h-3.5 text-cyan-400" />
                              PBPK &amp; Plant Biokinetics
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                onOpenInDocking(profile.canonical_smiles, profile.name);
                              }}
                              className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/70"
                            >
                              <Box className="w-3.5 h-3.5 text-violet-400" />
                              3D Pocket Docking
                            </button>
                            {!IS_STANDALONE && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionsMenuOpen(false);
                                    onOpenInLeadLab(profile.canonical_smiles, profile.name);
                                  }}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/70"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                                  Lead Lab Optimization
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActionsMenuOpen(false);
                                    onOpenInAgent(profile.canonical_smiles, profile.name);
                                  }}
                                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/70"
                                >
                                  <Bot className="w-3.5 h-3.5 text-emerald-400" />
                                  Ask Discovery Agent
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                onAddToCompare(profile.canonical_smiles, profile.name);
                              }}
                              className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-200 hover:bg-slate-800/70"
                            >
                              <GitCompare className="w-3.5 h-3.5 text-cyan-300" />
                              Pin to Analog Matrix
                            </button>
                            <div className="my-1 border-t border-slate-800" />
                            <button
                              type="button"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                void runProfile(profile.canonical_smiles, profile.name, true);
                              }}
                              className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-300 hover:bg-slate-800/70"
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
                              Re-run GPU ADMET-AI
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                void mollabApi.downloadSdf([{ name: profile.name, smiles: profile.canonical_smiles }]);
                              }}
                              className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-300 hover:bg-slate-800/70"
                            >
                              <Download className="w-3.5 h-3.5 text-slate-400" />
                              Export 3D SDF
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionsMenuOpen(false);
                                openPrintableDossier(profile, metabData, raData, aiData);
                              }}
                              className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-slate-300 hover:bg-slate-800/70"
                            >
                              <Printer className="w-3.5 h-3.5 text-slate-400" />
                              Print Compound Dossier
                            </button>
                          </div>
                        )}
                      </div>
                    }
                  />
                </div>
                <SaveToNotebookButton
                  entryKey={`profiler:${profile.canonical_smiles}:${verdictLabel}:${dt50Val ?? ""}`}
                  className="shrink-0 py-2 rounded-xl"
                  buildPayload={() => ({
                    title: `${profile.name} — Profiler Snapshot (${verdictLabel})`,
                    category: "lab_note",
                    status: v === "High Concern" ? "decision" : "validated",
                    project_id: typeof activeProjectId === "number" ? activeProjectId : null,
                    active_smiles: profile.canonical_smiles,
                    active_name: profile.name,
                    tags: ["profiler", isAgroMode ? "agro" : "pharma", verdictLabel.toLowerCase().replace(/\s+/g, "-")],
                    molecules: [
                      {
                        smiles: profile.canonical_smiles,
                        name: profile.name,
                        role: "Lead",
                      },
                    ],
                    metrics: [
                      {
                        label: isAgroMode ? "Agro Fit" : "QED",
                        value: scoreLabel,
                        tone: "emerald",
                      },
                      { label: "Alerts", value: `${profile.alerts.length}`, tone: profile.alerts.length > 0 ? "amber" : "emerald" },
                      isAgroMode && dt50Val != null
                        ? { label: "Soil DT50", value: `${dt50Val}d`, tone: dt50Val > 120 ? "rose" : "emerald" }
                        : { label: "LogD7.4", value: `${d.logd_74}`, tone: "cyan" },
                      { label: "MW / cLogP", value: `${d.mw} / ${d.clogp}`, tone: "slate" },
                    ],
                    content: `## Compound Profile Snapshot — ${profile.name}\n\n- **Formula:** \`${profile.formula}\` · **MW:** ${d.mw} Da · **cLogP:** ${d.clogp} · **TPSA:** ${d.tpsa} Å² · **QED:** ${d.qed}\n- **Overall Verdict:** ${verdictLabel}\n- **Structural Alerts (${profile.alerts.length}):** ${
                      profile.alerts.map((a) => `${a.catalog}: ${a.description}`).slice(0, 4).join("; ") || "None"
                    }\n- **Mobility / Distribution:** ${
                      isAgroMode && profile.agro ? profile.agro.mobility_class : profile.boiled_egg.region
                    }${envFateData?.pmt_status ? `\n- **Env Fate / PMT:** ${envFateData.pmt_status} (DT50 ${dt50Val ?? "?"}d)` : ""}`,
                  })}
                />
              </div>
            );
          })()}

          {/* Full-Width Single-Row Sticky Lens Tabs + Structure Rail Toggle */}
          <div
            ref={tabsSectionRef}
            className="sticky top-9 z-20 bg-[#090d16]/95 backdrop-blur-md pt-0.5"
          >
            <PageTabBar
              ariaLabel="Profiler analysis lenses"
              activeId={storyLens}
              onChange={handleChangeStoryLens}
              compact
              tabs={[
                {
                  id: "envelope",
                  label: "Overview",
                  title: "Crop Protection Envelope, Physicochemical Grid & BOILED-Egg / pH-LogD",
                  badge: isAgroMode && profile.agro ? `H ${profile.agro.herbicide_score}` : `QED ${d.qed}`,
                },
                {
                  id: "quantum",
                  label: "Quantum & ESP",
                  title: "GFN2-xTB / EHT Quantum Orbitals, 3D Electrostatic Surface & Fukui Hotspots",
                  badge: quantumData ? `${quantumData.gap_ev.toFixed(1)} eV` : null,
                },
                {
                  id: "mechanism",
                  label: "MoA & Analogs",
                  title: "HRAC/FRAC/IRAC Mode of Action, ML/3D Novelty & Experimental Read-Across",
                  badge: hazardDs?.moa_prediction?.predicted_code
                    ? hazardDs.moa_prediction.novel_moa_candidate
                      ? "Novel?"
                      : hazardDs.moa_prediction.predicted_code
                    : raData
                    ? raData.analogs.length
                    : null,
                  dot: hazardDs?.moa_prediction?.novel_moa_candidate ? "cyan" : null,
                },
                {
                  id: "safety",
                  label: "Safety & Alerts",
                  title: "Hazards & Ecotox, ADMET-AI & Bio-Models, IUCLID Evidence & OECD Toolbox",
                  badge:
                    triageSummary && triageSummary.badgeCount > 0
                      ? triageSummary.badgeCount
                      : profile.admet?.endpoints.length || "Clean",
                  dot:
                    triageSummary?.overallVerdict === "High Concern"
                      ? "rose"
                      : triageSummary?.overallVerdict === "Caution"
                      ? "amber"
                      : "emerald",
                },
                {
                  id: "fate_reg",
                  label: "Fate & Reg",
                  title: "Soil/Water Fate (PMT/GUS), Degradate Tree, CYP Soft-Spots & EU/EPA/ANVISA Scorecard",
                  badge: envFateData
                    ? envFateData.degradate_trap_count > 0
                      ? `${envFateData.degradate_trap_count} Trap${envFateData.degradate_trap_count > 1 ? "s" : ""}`
                      : envFateData.pmt_status !== "Pass"
                      ? envFateData.pmt_status.replace(" Risk (TFA Degradate)", "·TFA")
                      : `GUS ${envFateData.exposure.gus_at_ph}`
                    : null,
                  dot:
                    envFateData && (envFateData.pmt_status !== "Pass" || envFateData.degradate_trap_count > 0)
                      ? "rose"
                      : envFateData && envFateData.exposure.gus_at_ph > 2.8
                      ? "amber"
                      : null,
                },
                {
                  id: "copilot",
                  label: "Optimize",
                  title: "Gemini MedChem Optimization Copilot & Lead Lab / Docking / PBPK Bridges",
                  badge: aiData ? aiData.proposals.length : null,
                },
              ]}
              rightSlot={
                <button
                  type="button"
                  onClick={() =>
                    setRailCollapsed((prev) => {
                      const next = !prev;
                      if (next) setRailExpanded(false);
                      return next;
                    })
                  }
                  title={
                    railCollapsed
                      ? "Show 2D/3D structure sketcher & quick stats beside this workspace"
                      : "Hide structure panel for full-width view"
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/60 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white font-medium text-[11px] transition-colors whitespace-nowrap"
                >
                  {railCollapsed ? (
                    <>
                      <PanelLeftOpen className="w-3.5 h-3.5" />
                      <span>Structure</span>
                    </>
                  ) : (
                    <>
                      <PanelLeftClose className="w-3.5 h-3.5" />
                      <span>Hide</span>
                    </>
                  )}
                </button>
              }
            />
          </div>

          {/* Contextual Split (Overview or pinned Structure Drawer) vs. Full-Width Flow */}
          <div className={railCollapsed ? "space-y-4" : "grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"}>
            {!railCollapsed && (
              <MoleculeInspectorRail
                profile={profile}
                domainProfile={domainProfile}
                triageSummary={triageSummary}
                hazardDs={hazardDs}
                ghsData={ghsData}
                ghsLoading={ghsLoading}
                qsarModels={qsarModels}
                selectedQsarId={selectedQsarId}
                setSelectedQsarId={setSelectedQsarId}
                qsarPred={qsarPred}
                qsarPredLoading={qsarPredLoading}
                structureView={structureView}
                setStructureView={setStructureView}
                explainMode={explainMode}
                setExplainMode={setExplainMode}
                explainEndpoint={explainEndpoint}
                setExplainEndpoint={setExplainEndpoint}
                explainData={explainData}
                explainLoading={explainLoading}
                explainErr={explainErr}
                explainElapsed={explainElapsed}
                confData={confData}
                confLoading={confLoading}
                confErr={confErr}
                confElapsed={confElapsed}
                selectedConfIdx={selectedConfIdx}
                setSelectedConfIdx={setSelectedConfIdx}
                strictAlerts={strictAlerts}
                setStrictAlerts={setStrictAlerts}
                highlightAlerts={highlightAlerts}
                setHighlightAlerts={setHighlightAlerts}
                selectedAlertIdx={selectedAlertIdx}
                setSelectedAlertIdx={setSelectedAlertIdx}
                onUpdateProfileAlerts={(updated) =>
                  setProfile((prev) =>
                    prev ? { ...updated, admet: prev.admet, agro: updated.agro ?? prev.agro } : updated
                  )
                }
                onRunProfile={(s, n, force) => void runProfile(s, n, force)}
                onOpenInDocking={onOpenInDocking}
                onAddToCompare={onAddToCompare}
                onJumpToLens={jumpToLens}
                railCollapsed={railCollapsed}
                setRailCollapsed={setRailCollapsed}
                railExpanded={railExpanded}
                setRailExpanded={setRailExpanded}
              />
            )}

            <section
              data-tour="profiler-main"
              className={`${
                railCollapsed ? "w-full" : railExpanded ? "lg:col-span-12" : "lg:col-span-8"
              } space-y-4 min-w-0`}
            >
              <ProfilerAudienceBrief
                audience={audience}
                storyLens={storyLens}
                safetySubTab={safetySubTab}
                profile={profile}
                isAgroMode={isAgroMode}
                triageSummary={triageSummary}
                hazardDs={hazardDs}
                ghsData={ghsData}
                envFateData={envFateData}
                quantumData={quantumData}
                raData={raData}
                aiData={aiData}
                collapsed={briefCollapsed}
                onToggleCollapsed={toggleBriefCollapsed}
                onExplainInAgent={onExplainInAgent}
              />

            {/* Active Story-Arc Lens */}
            {storyLens === "envelope" && (
              <EnvelopePhyschemLens
                profile={profile}
                isAgroMode={isAgroMode}
                showAllDescriptors={showAllDescriptors}
                setShowAllDescriptors={setShowAllDescriptors}
                showPermeationPanel={showPermeationPanel}
                setShowPermeationPanel={setShowPermeationPanel}
                onOpenInLeadLab={onOpenInLeadLab}
              />
            )}

            {storyLens === "quantum" && (
              <QuantumElectronicsLens
                activeName={profile.name}
                activeSmiles={profile.canonical_smiles}
                audience={audience}
                solvent={quantumSolvent}
                onChangeSolvent={setQuantumSolvent}
                data={quantumData}
                loading={quantumLoading}
                err={quantumErr}
                onRun={(force, solv) => void handleRunQuantum(force, solv)}
                onCancel={handleCancelQuantum}
              />
            )}

            {storyLens === "mechanism" && (
              <MechanismAnalogsLens
                activeSmiles={profile.canonical_smiles}
                activeName={profile.name}
                hazardDs={hazardDs}
                moaDeepData={moaDeepData}
                moaDeepLoading={moaDeepLoading}
                moaDeepErr={moaDeepErr}
                moaSelectData={moaSelectData}
                moaSelectLoading={moaSelectLoading}
                moaSelectErr={moaSelectErr}
                onRunMoaDeep={(force) => void handleRunMoaDeep(force)}
                onRunMoaSelectivity={(force) => void handleRunMoaSelectivity(force)}
                raData={raData}
                raLoading={raLoading}
                raErr={raErr}
                raElapsed={raElapsed}
                onRunReadAcross={(force) => void handleRunReadAcross(force)}
                onRunProfile={(s, n, force) => void runProfile(s, n, force)}
                onAddToCompare={onAddToCompare}
              />
            )}

            {storyLens === "safety" && (
              <SafetyEcotoxLens
                profile={profile}
                audience={audience}
                safetySubTab={safetySubTab}
                setSafetySubTab={setSafetySubTab}
                strictAlerts={strictAlerts}
                selectedAlertIdx={selectedAlertIdx}
                onFocusAlert={(idx) => {
                  setStructureView("2d");
                  if (railCollapsed) setRailCollapsed(false);
                  setSelectedAlertIdx(idx);
                }}
                ghsData={ghsData}
                ghsLoading={ghsLoading}
                hazardDs={hazardDs}
                hazardDsLoading={hazardDsLoading}
                showHazardAnalogs={showHazardAnalogs}
                setShowHazardAnalogs={setShowHazardAnalogs}
                admetCat={admetCat}
                setAdmetCat={setAdmetCat}
                admetFilter={admetFilter}
                setAdmetFilter={setAdmetFilter}
                filteredEndpoints={filteredEndpoints}
                loading={loading}
                onRunProfile={(s, n, force) => void runProfile(s, n, force)}
                onOpenInLeadLab={onOpenInLeadLab}
                gpuStatus={gpuStatus}
                onUnloadGpuModels={() => void handleUnloadGpuModels()}
                txData={txData}
                txAllowLlm={txAllowLlm}
                setTxAllowLlm={setTxAllowLlm}
                txLoading={txLoading}
                txErr={txErr}
                txElapsed={txElapsed}
                onRunTxConsensus={(force) => void handleRunTxConsensus(force)}
                cellData={cellData}
                cellLine={cellLine}
                setCellLine={setCellLine}
                cellDose={cellDose}
                setCellDose={setCellDose}
                cellAllowLlm={cellAllowLlm}
                setCellAllowLlm={setCellAllowLlm}
                cellLoading={cellLoading}
                cellErr={cellErr}
                cellElapsed={cellElapsed}
                onRunCellGemma={(force) => void handleRunCellGemma(force)}
                ctxData={ctxData}
                ctxLoading={ctxLoading}
                ctxErr={ctxErr}
                ctxElapsed={ctxElapsed}
                onRunEpaCtx={(force) => void handleRunEpaCtx(force)}
              />
            )}

            {storyLens === "fate_reg" && (
              <FateMetabolismLens
                profile={profile}
                fateSubTab={fateSubTab}
                setFateSubTab={setFateSubTab}
                envFateData={envFateData}
                envFateLoading={envFateLoading}
                envFateErr={envFateErr}
                envRateGHa={envRateGHa}
                setEnvRateGHa={setEnvRateGHa}
                envUsePattern={envUsePattern}
                setEnvUsePattern={setEnvUsePattern}
                envSoilPh={envSoilPh}
                setEnvSoilPh={setEnvSoilPh}
                envBufferM={envBufferM}
                setEnvBufferM={setEnvBufferM}
                envNumApps={envNumApps}
                setEnvNumApps={setEnvNumApps}
                envUseAnchors={envUseAnchors}
                setEnvUseAnchors={setEnvUseAnchors}
                emaDailyDoseMg={emaDailyDoseMg}
                setEmaDailyDoseMg={setEmaDailyDoseMg}
                emaFpen={emaFpen}
                setEmaFpen={setEmaFpen}
                onRunEnvFate={(ov) => void handleRunEnvFate(ov)}
                showStudiesPanel={showStudiesPanel}
                setShowStudiesPanel={setShowStudiesPanel}
                metabSubView={metabSubView}
                setMetabSubView={setMetabSubView}
                envDegradateFilter={envDegradateFilter}
                setEnvDegradateFilter={setEnvDegradateFilter}
                metabData={metabData}
                metabLoading={metabLoading}
                metabErr={metabErr}
                metabElapsed={metabElapsed}
                onRunMetabolites={(force) => void handleRunMetabolites(force)}
                onRunProfile={(s, n, force) => void runProfile(s, n, force)}
                onAddToCompare={onAddToCompare}
                onSendSeriesToCompare={onSendSeriesToCompare}
                onOpenInLeadLab={onOpenInLeadLab}
                isAgroMode={isAgroMode}
                onOpenGisFieldMap={onOpenGisFieldMap}
              />
            )}

            {storyLens === "copilot" && (
              <CopilotOptimizeLens
                profile={profile}
                aiObjective={aiObjective}
                setAiObjective={setAiObjective}
                aiDeepReasoning={aiDeepReasoning}
                setAiDeepReasoning={setAiDeepReasoning}
                aiLoading={aiLoading}
                aiErr={aiErr}
                aiElapsed={aiElapsed}
                aiData={aiData}
                onRunCopilot={(force) => void handleRunCopilot(force)}
                onRunProfile={(s, n, force) => void runProfile(s, n, force)}
                onOpenPbpkOverlay={onOpenPbpkOverlay}
                onOpenInLeadLab={onOpenInLeadLab}
                onOpenInDocking={onOpenInDocking}
                onAddToCompare={onAddToCompare}
              />
            )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
