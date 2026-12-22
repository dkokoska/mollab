import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Box,
  Database,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FlaskConical,
  FolderPlus,
  GitCompare,
  Globe,
  Layers,
  Network,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Waves,
  Zap,
  Orbit,
} from "lucide-react";
import { IS_STANDALONE, mollabApi } from "../api";
import { PageTabBar } from "../../../core/components/AlphaTabs";
import { InfoTooltip } from "../components/InfoTooltip";
import { IuclidImportPanel } from "./library/IuclidImportPanel";
import { PublicHarvestPanel } from "./library/PublicHarvestPanel";
import { formatElapsed, useElapsedSeconds } from "../useElapsedSeconds";
import type {
  AlertScreenResponse,
  CompoundRecord,
  CuratedCatalogItem,
  CustomAlertRecord,
  CustomDatasetPreviewResponse,
  CustomDatasetRecord,
  CustomDatasetSearchResponse,
  MemorySearchResponse,
  MemoryStatusResponse,
  ProjectRecord,
  ReadAcrossResponse,
  DomainProfileId,
  ZenodoInspectResponse,
} from "../types";

interface Props {
  projects: ProjectRecord[];
  activeProjectId?: number | "";
  projectSyncNonce?: number;
  domainProfile?: DomainProfileId;
  initialSubView?: "library" | "harvest" | "alerts" | "datasets" | "iuclid" | null;
  onClearIncomingTab?: () => void;
  onProjectsChanged: () => void;
  onSelectProjectId?: (projectId: number) => void;
  onOpenProfiler: (smiles: string, name: string) => void;
  onOpenPbpk: (smiles: string, name: string) => void;
  onOpenDocking: (smiles: string, name: string) => void;
  onOpenSpectra?: (smiles: string, name: string) => void;
  onOpenPhysOrg?: (smiles: string, name: string) => void;
  onOpenReactions?: (smiles: string, name: string) => void;
  onOpenBench?: (smiles: string, name: string) => void;
  onSendProjectToCompare: (items: { name: string; smiles: string }[]) => void;
}

interface SmartsStarterTemplate {
  label: string;
  name: string;
  smarts: string;
  severity: "high" | "medium" | "info";
  domain: "all" | "pharma" | "agro";
  remediation: string;
  testSmiles: string;
}

const SMARTS_STARTER_TEMPLATES: SmartsStarterTemplate[] = [
  {
    label: "Sulfonylurea (ALS)",
    name: "Sulfonylurea Soil Carryover Motif (ALS Herbicide)",
    smarts: "S(=O)(=O)[NX3H1]C(=O)[NX3H1]c",
    severity: "medium",
    domain: "agro",
    remediation:
      "Monitor alkaline-soil hydrolysis DT50 and rotational crop carryover; tune heterocyclic bridge pKa or evaluate imidazolinone/triketone isosteres.",
    testSmiles: "COc1nc(C)nc(NC(=O)NS(=O)(=O)c2ccccc2Cl)n1",
  },
  {
    label: "Triketone (HPPD)",
    name: "Triketone Enolizable Beta-Diketone (HPPD Chelator)",
    smarts: "O=C1[#6][#6][#6]C(=O)C1C(=O)",
    severity: "info",
    domain: "agro",
    remediation:
      "Core Fe(II) bidentate chelator (HRAC 27); watch chelating soil adsorption, acidic pKa (~3.1), and tyrosine-catabolism hepatotoxicity margins.",
    testSmiles: "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1",
  },
  {
    label: "Phenoxy Auxin (2,4-D)",
    name: "Phenoxyacetic Acid Auxin (HRAC 4 / Leaching Watch)",
    smarts: "cO[CH2]C(=O)[OX2H1,OX1-]",
    severity: "info",
    domain: "agro",
    remediation:
      "High anionic mobility at soil pH > 5 (low Koc, elevated GUS leaching); evaluate ester prodrug formulation or aryl-picolinate auxin scaffolds.",
    testSmiles: "O=C(O)COc1ccc(Cl)cc1Cl",
  },
  {
    label: "PFAS -OCF2- Ether",
    name: "Perfluoroether / Short-Chain Fluorotelomer (-OCF2-)",
    smarts: "[OX2][CX4](F)(F)[#6,F]",
    severity: "high",
    domain: "agro",
    remediation:
      "Subject to EU ECHA PFAS / persistent fluorinated degradate scrutiny; evaluate -OCHF2, -OCH3, -Cl, or -CN replacements.",
    testSmiles: "COc1ccc(OC(F)(F)F)cc1",
  },
  {
    label: "Acylhydrazone",
    name: "Aryl Acylhydrazone (Hydrolytic & Genotox Watch)",
    smarts: "[c]C(=O)[NX3H1][NX2]=[#6]",
    severity: "high",
    domain: "all",
    remediation:
      "Acid-labile C=N bond releases toxic arylhydrazide; replace with oxadiazole, pyrazole, or rigid reverse-amide bioisostere.",
    testSmiles: "O=C(N/N=C/c1ccccc1)c1ccc(Cl)cc1",
  },
  {
    label: "2-Aminothiazole",
    name: "2-Aminothiazole Core (CYP Bioactivation Risk)",
    smarts: "[NX3H2,NX3H1]c1nccs1",
    severity: "medium",
    domain: "pharma",
    remediation:
      "Known CYP ring-opening to reactive thiourea/epoxide metabolites; test 2-aminopyridine, 2-aminooxazole, or 5-substituted thiazole.",
    testSmiles: "Nc1ccc(S(=O)(=O)Nc2nccs2)cc1",
  },
  {
    label: "Aniline / Nitroaromatic",
    name: "Aniline / Nitroaromatic (AMES Mutagenicity Risk)",
    smarts: "[$([NX3H2,NX3H1][c]),$([c][N+](=O)[O-])]",
    severity: "high",
    domain: "pharma",
    remediation:
      "Classic ICH M7 / AMES bioactivation alert via nitroreductase or CYP N-hydroxylation; replace nitro with CN/CF3/SO2Me or shield/replace aniline with amino-pyridine.",
    testSmiles: "O=[N+]([O-])c1ccc(N)cc1",
  },
  {
    label: "Michael Acceptor",
    name: "Michael Acceptor (Covalent Reactivity Alert)",
    smarts: "[#6]=[#6]C(=O)[#6,#7,#8]",
    severity: "medium",
    domain: "pharma",
    remediation:
      "Electrophilic α,β-unsaturated carbonyl reacts with GSH/off-target cysteines; intentional only for targeted covalent inhibitors (verify kinome selectivity) — otherwise saturate or use nitrile/boronate warhead.",
    testSmiles: "C=CC(=O)Nc1ccccc1",
  },
];

export const LibraryPage: React.FC<Props> = ({
  projects,
  activeProjectId,
  projectSyncNonce,
  domainProfile = "agro_herbicide",
  initialSubView,
  onClearIncomingTab,
  onProjectsChanged,
  onSelectProjectId,
  onOpenProfiler,
  onOpenPbpk,
  onOpenDocking,
  onOpenSpectra,
  onOpenPhysOrg,
  onOpenReactions,
  onOpenBench,
  onSendProjectToCompare,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<number | "all">(
    typeof activeProjectId === "number" ? activeProjectId : "all"
  );
  useEffect(() => {
    setSelectedProjectId(typeof activeProjectId === "number" ? activeProjectId : "all");
  }, [activeProjectId, projectSyncNonce]);
  const [query, setQuery] = useState("");
  const [compounds, setCompounds] = useState<CompoundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [newProjName, setNewProjName] = useState("");
  const [newProjTarget, setNewProjTarget] = useState("");
  const [showNewProj, setShowNewProj] = useState(false);

  const [editingNotesId, setEditingNotesId] = useState<number | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [editingMetaId, setEditingMetaId] = useState<number | null>(null);
  const [tagsDraft, setTagsDraft] = useState("");
  const [expIc50Draft, setExpIc50Draft] = useState("");
  const [expSolDraft, setExpSolDraft] = useState("");
  const [expClDraft, setExpClDraft] = useState("");

  const [targetInspectName, setTargetInspectName] = useState<string | null>(null);
  const [targetRa, setTargetRa] = useState<ReadAcrossResponse | null>(null);
  const [targetLoading, setTargetLoading] = useState(false);
  const [targetErr, setTargetErr] = useState<string | null>(null);

  const [memMode, setMemMode] = useState(false);
  const [memSearchKind, setMemSearchKind] = useState<"semantic" | "scaffold_hop">("semantic");
  const [memQuery, setMemQuery] = useState("");
  const [memAnchorSmiles, setMemAnchorSmiles] = useState("");
  const [memStatus, setMemStatus] = useState<MemoryStatusResponse | null>(null);
  const [memRes, setMemRes] = useState<MemorySearchResponse | null>(null);
  const [memLoading, setMemLoading] = useState(false);
  const [memSyncLoading, setMemSyncLoading] = useState(false);
  const memElapsed = useElapsedSeconds(memLoading);
  const memSyncElapsed = useElapsedSeconds(memSyncLoading);
  const targetElapsed = useElapsedSeconds(targetLoading);

  // Library vs Public Harvest vs Custom SMARTS Alerts vs External & Custom Datasets vs IUCLID Data Hub tabs
  const [subView, setSubView] = useState<"library" | "harvest" | "alerts" | "datasets" | "iuclid">("library");

  useEffect(() => {
    if (!initialSubView) return;
    setSubView(initialSubView);
    onClearIncomingTab?.();
  }, [initialSubView, onClearIncomingTab]);
  const [customDatasets, setCustomDatasets] = useState<CustomDatasetRecord[]>([]);
  const [curatedCatalog, setCuratedCatalog] = useState<CuratedCatalogItem[]>([]);
  const [datasetsLoading, setDatasetsLoading] = useState(false);
  const [syncingCatalogKey, setSyncingCatalogKey] = useState<string | null>(null);
  const [dsErr, setDsErr] = useState<string | null>(null);
  const [dsMsg, setDsMsg] = useState<string | null>(null);

  const [dsFile, setDsFile] = useState<File | null>(null);
  const [dsRawText, setDsRawText] = useState("");
  const [dsPreview, setDsPreview] = useState<CustomDatasetPreviewResponse | null>(null);
  const [dsPreviewBusy, setDsPreviewBusy] = useState(false);
  const [dsImportBusy, setDsImportBusy] = useState(false);
  const [dsName, setDsName] = useState("");
  const [dsKind, setDsKind] = useState("auto");
  const [dsSmilesCol, setDsSmilesCol] = useState("");
  const [dsNameCol, setDsNameCol] = useState("");
  const [dsTargetCol, setDsTargetCol] = useState("");
  const [dsTargetUnits, setDsTargetUnits] = useState("");
  const [dsDoi, setDsDoi] = useState("");
  const [dsLicense, setDsLicense] = useState("");
  const [dsIncludeDescriptors, setDsIncludeDescriptors] = useState(true);
  const [dsMaxRows, setDsMaxRows] = useState(50000);

  const [zenodoInput, setZenodoInput] = useState("10.5281/zenodo.21103707");
  const [zenodoInfo, setZenodoInfo] = useState<ZenodoInspectResponse | null>(null);
  const [zenodoFilename, setZenodoFilename] = useState("");
  const [zenodoDatasetName, setZenodoDatasetName] = useState("");
  const [zenodoTargetCol, setZenodoTargetCol] = useState("");
  const [zenodoPaperDoi, setZenodoPaperDoi] = useState("");
  const [zenodoInspectBusy, setZenodoInspectBusy] = useState(false);
  const [zenodoImportBusy, setZenodoImportBusy] = useState(false);

  const [searchDsId, setSearchDsId] = useState<number | null>(null);
  const [searchQuerySmiles, setSearchQuerySmiles] = useState(
    "CS(=O)(=O)c1ccc(C(=O)C2C(=O)CCCC2=O)c([N+](=O)[O-])c1"
  );
  const [searchMode, setSearchMode] = useState<"hybrid" | "tanimoto" | "descriptor_space">("hybrid");
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchRes, setSearchRes] = useState<CustomDatasetSearchResponse | null>(null);

  const catalogSyncElapsed = useElapsedSeconds(syncingCatalogKey !== null);
  const dsImportElapsed = useElapsedSeconds(dsImportBusy || zenodoImportBusy);
  const [customAlerts, setCustomAlerts] = useState<CustomAlertRecord[]>([]);
  const [alertName, setAlertName] = useState("");
  const [alertSmarts, setAlertSmarts] = useState("");
  const [alertSeverity, setAlertSeverity] = useState<"high" | "medium" | "info">("medium");
  const [alertDomain, setAlertDomain] = useState<"all" | "pharma" | "agro">("all");
  const [alertRemediation, setAlertRemediation] = useState("");
  const [testSmiles, setTestSmiles] = useState("CN1C=NC2=C1C(=O)N(C(=O)N2C)C");
  const [testScreenRes, setTestScreenRes] = useState<AlertScreenResponse | null>(null);
  const [alertBusy, setAlertBusy] = useState(false);
  const [alertErr, setAlertErr] = useState<string | null>(null);

  const loadCustomAlerts = useCallback(async () => {
    try {
      const list = await mollabApi.listCustomAlerts();
      setCustomAlerts(list);
    } catch {
      // non-fatal
    }
  }, []);

  const loadCustomDatasets = useCallback(async () => {
    setDatasetsLoading(true);
    try {
      const res = await mollabApi.listCustomDatasets();
      setCustomDatasets(res.datasets);
      setCuratedCatalog(res.catalog);
    } catch {
      // non-fatal
    } finally {
      setDatasetsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomDatasets();
  }, [loadCustomDatasets]);

  useEffect(() => {
    if (subView === "alerts") {
      void loadCustomAlerts();
    } else if (subView === "datasets") {
      void loadCustomDatasets();
    }
  }, [subView, loadCustomAlerts, loadCustomDatasets]);

  const handleSyncCatalogDataset = async (catalogKey: string) => {
    setSyncingCatalogKey(catalogKey);
    setDsErr(null);
    setDsMsg(null);
    try {
      const synced = await mollabApi.syncCatalogDataset(catalogKey);
      setDsMsg(
        `Synced "${synced.name}" (${synced.row_count.toLocaleString()} structures, ${synced.descriptor_count} descriptors).`
      );
      await loadCustomDatasets();
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : "Catalog sync failed");
    } finally {
      setSyncingCatalogKey(null);
    }
  };

  const handlePreviewDataset = async () => {
    if (!dsFile && !dsRawText.trim()) {
      setDsErr("Upload a CSV/TSV/SDF/SMI file or paste rows first.");
      return;
    }
    setDsPreviewBusy(true);
    setDsErr(null);
    try {
      const prev = await mollabApi.previewCustomDataset({
        file: dsFile,
        rawText: dsRawText.trim(),
      });
      setDsPreview(prev);
      if (!dsName.trim()) {
        setDsName(prev.filename.replace(/\.[^.]+$/, ""));
      }
      setDsSmilesCol(prev.suggested_smiles_col);
      setDsNameCol(prev.suggested_name_col);
      setDsTargetCol(prev.suggested_target_col);
      setDsKind(prev.suggested_kind || "auto");
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : "Could not preview dataset");
    } finally {
      setDsPreviewBusy(false);
    }
  };

  const handleImportDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dsName.trim()) {
      setDsErr("Enter a dataset name.");
      return;
    }
    if (!dsFile && !dsRawText.trim()) {
      setDsErr("Upload a file or paste tabular/SMILES data.");
      return;
    }
    setDsImportBusy(true);
    setDsErr(null);
    setDsMsg(null);
    try {
      const created = await mollabApi.importCustomDataset({
        file: dsFile,
        rawText: dsRawText.trim(),
        name: dsName.trim(),
        kind: dsKind,
        doi: dsDoi.trim(),
        licenseStr: dsLicense.trim(),
        smilesCol: dsSmilesCol.trim(),
        nameCol: dsNameCol.trim(),
        targetCol: dsTargetCol.trim(),
        targetUnits: dsTargetUnits.trim(),
        includeDescriptors: dsIncludeDescriptors,
        maxRows: dsMaxRows,
      });
      setDsMsg(
        `Imported "${created.name}" (${created.row_count.toLocaleString()} structures, ${created.descriptor_count} descriptors).`
      );
      setDsFile(null);
      setDsRawText("");
      setDsPreview(null);
      setDsName("");
      await loadCustomDatasets();
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : "Dataset import failed");
    } finally {
      setDsImportBusy(false);
    }
  };

  const handleInspectZenodo = async () => {
    if (!zenodoInput.trim()) return;
    setZenodoInspectBusy(true);
    setDsErr(null);
    try {
      const info = await mollabApi.inspectZenodoRecord(zenodoInput.trim());
      setZenodoInfo(info);
      if (info.files.length > 0) {
        const preferred =
          info.files.find((f) => /\.(tgz|tar\.gz|csv|tsv|sdf|smi|txt|gz)$/i.test(f.filename)) ||
          info.files[0];
        setZenodoFilename(preferred.filename);
      }
      if (!zenodoDatasetName.trim()) {
        setZenodoDatasetName(info.title.slice(0, 80));
      }
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : "Could not inspect Zenodo record");
    } finally {
      setZenodoInspectBusy(false);
    }
  };

  const handleImportZenodo = async () => {
    if (!zenodoInput.trim()) return;
    setZenodoImportBusy(true);
    setDsErr(null);
    setDsMsg(null);
    try {
      const imported = await mollabApi.importZenodoDataset({
        record_or_doi: zenodoInput.trim(),
        filename: zenodoFilename.trim(),
        name: zenodoDatasetName.trim(),
        target_col: zenodoTargetCol.trim(),
        paper_doi: zenodoPaperDoi.trim(),
      });
      setDsMsg(
        `Ingested Zenodo dataset "${imported.name}" (${imported.row_count.toLocaleString()} molecules, ${imported.descriptor_count} descriptors).`
      );
      await loadCustomDatasets();
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : "Zenodo import failed");
    } finally {
      setZenodoImportBusy(false);
    }
  };

  const handleSearchDataset = async (datasetId: number) => {
    if (!searchQuerySmiles.trim()) return;
    setSearchBusy(true);
    setDsErr(null);
    try {
      const res = await mollabApi.searchCustomDataset(datasetId, {
        query_smiles: searchQuerySmiles.trim(),
        mode: searchMode,
        top_k: 16,
      });
      setSearchRes(res);
    } catch (e) {
      setDsErr(e instanceof Error ? e.message : "Dataset search failed");
    } finally {
      setSearchBusy(false);
    }
  };

  const handleTestSmarts = async (
    overrideSmiles?: string,
    overrideSmarts?: string,
    overrideDomain?: "all" | "pharma" | "agro"
  ) => {
    const smi = (overrideSmiles ?? testSmiles).trim();
    if (!smi) return;
    const pat = (overrideSmarts ?? alertSmarts).trim();
    const dom = overrideDomain ?? alertDomain;
    setAlertBusy(true);
    setAlertErr(null);
    try {
      const res = await mollabApi.screenAlerts({
        smiles: smi,
        domain_profile: dom === "pharma" ? "pharma" : "agro_herbicide",
        test_smarts: pat || undefined,
      });
      setTestScreenRes(res);
    } catch (e) {
      setAlertErr(e instanceof Error ? e.message : "SMARTS test failed");
    } finally {
      setAlertBusy(false);
    }
  };

  const handleApplySmartsTemplate = (tpl: SmartsStarterTemplate) => {
    setAlertName(tpl.name);
    setAlertSmarts(tpl.smarts);
    setAlertSeverity(tpl.severity);
    setAlertDomain(tpl.domain);
    setAlertRemediation(tpl.remediation);
    setTestSmiles(tpl.testSmiles);
    void handleTestSmarts(tpl.testSmiles, tpl.smarts, tpl.domain);
  };

  const handleCreateCustomAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlertBusy(true);
    setAlertErr(null);
    try {
      await mollabApi.createCustomAlert({
        name: alertName.trim(),
        smarts: alertSmarts.trim(),
        severity: alertSeverity,
        domain: alertDomain,
        remediation: alertRemediation.trim(),
      });
      setAlertName("");
      setAlertSmarts("");
      setAlertRemediation("");
      await loadCustomAlerts();
    } catch (e2) {
      setAlertErr(e2 instanceof Error ? e2.message : "Could not save custom SMARTS alert");
    } finally {
      setAlertBusy(false);
    }
  };

  const listSeqRef = useRef(0);
  const targetSeqRef = useRef(0);

  const loadCompounds = useCallback(
    async (searchText = query) => {
      const seq = ++listSeqRef.current;
      setLoading(true);
      setErr(null);
      try {
        const list = await mollabApi.listCompounds(
          selectedProjectId === "all" ? null : Number(selectedProjectId),
          searchText
        );
        if (seq === listSeqRef.current) {
          setCompounds(list);
        }
      } catch (e) {
        if (seq === listSeqRef.current) {
          setErr(e instanceof Error ? e.message : "Failed to load compound library");
        }
      } finally {
        if (seq === listSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [selectedProjectId, query]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCompounds(query);
    }, query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [selectedProjectId, query, loadCompounds]);

  useEffect(() => {
    mollabApi.getMemoryStatus().then(setMemStatus).catch(() => {});
  }, [compounds.length]);

  const handleSyncMemory = async () => {
    setMemSyncLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.reindexMemory(false);
      setMemStatus(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Semantic Lab Memory indexing failed");
    } finally {
      setMemSyncLoading(false);
    }
  };

  const handleSearchMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = memQuery.trim();
    const smi = memAnchorSmiles.trim();
    if (memSearchKind === "scaffold_hop" && !smi && !q) return;
    if (memSearchKind === "semantic" && !q && !smi) return;
    setMemLoading(true);
    setErr(null);
    try {
      const res = await mollabApi.searchMemory({
        query: q,
        smiles: smi || undefined,
        limit: 9,
        auto_index: true,
        mode: memSearchKind,
      });
      setMemRes(res);
      mollabApi.getMemoryStatus().then(setMemStatus).catch(() => {});
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Semantic search failed");
    } finally {
      setMemLoading(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const created = await mollabApi.createProject({
        name: newProjName,
        target_name: newProjTarget,
      });
      setNewProjName("");
      setNewProjTarget("");
      setShowNewProj(false);
      onProjectsChanged();
      setSelectedProjectId(created.id);
      onSelectProjectId?.(created.id);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not create project");
    }
  };

  const handleDeleteProject = async (pid: number) => {
    setErr(null);
    try {
      await mollabApi.deleteProject(pid);
      onProjectsChanged();
      setSelectedProjectId("all");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not delete project");
    }
  };

  const handleDeleteCompound = async (id: number) => {
    setErr(null);
    try {
      await mollabApi.deleteCompound(id);
      onProjectsChanged();
      await loadCompounds();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to delete compound");
    }
  };

  const handleSaveNotes = async (id: number) => {
    setErr(null);
    try {
      await mollabApi.updateCompound(id, { notes: notesDraft });
      setEditingNotesId(null);
      await loadCompounds();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to update notes");
    }
  };

  const handleSaveMeta = async (id: number) => {
    setErr(null);
    const cleanTags = tagsDraft
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
    const experimental: Record<string, any> = {};
    if (expIc50Draft.trim()) experimental.ic50_nm = expIc50Draft.trim();
    if (expSolDraft.trim()) experimental.sol_um = expSolDraft.trim();
    if (expClDraft.trim()) experimental.clint = expClDraft.trim();
    try {
      await mollabApi.updateCompound(id, { tags: cleanTags, experimental });
      setEditingMetaId(null);
      await loadCompounds();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to save compound tags/assays");
    }
  };

  const handleInspectTargets = async (c: CompoundRecord) => {
    const seq = ++targetSeqRef.current;
    setTargetInspectName(c.name);
    setTargetLoading(true);
    setTargetErr(null);
    setTargetRa(null);
    try {
      const res = await mollabApi.readAcross({
        smiles: c.canonical_smiles,
        min_similarity: 0.45,
        limit: 6,
        include_chembl: true,
      });
      if (seq === targetSeqRef.current) {
        setTargetRa(res);
      }
    } catch (e) {
      if (seq === targetSeqRef.current) {
        setTargetRa(null);
        setTargetErr(e instanceof Error ? e.message : "ChEMBL target lookup failed");
      }
    } finally {
      if (seq === targetSeqRef.current) {
        setTargetLoading(false);
      }
    }
  };

  const handleDownloadCsv = () => {
    const csvEscape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "Name",
      "Project",
      "Canonical_SMILES",
      "InChIKey",
      "Formula",
      "MW",
      "cLogP",
      "TPSA",
      "QED",
      "SA_Score",
      "PAINS_Count",
      "Tags",
      "Notes",
    ];
    const lines = [
      headers.join(","),
      ...compounds.map((c) =>
        [
          csvEscape(c.name),
          csvEscape(c.project_name),
          csvEscape(c.canonical_smiles),
          csvEscape(c.inchikey),
          csvEscape(c.formula),
          c.mw ?? "",
          c.clogp ?? "",
          c.tpsa ?? "",
          c.qed ?? "",
          c.sa_score ?? "",
          c.pains_count ?? 0,
          csvEscape((c.tags || []).join("; ")),
          csvEscape(c.notes || ""),
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mollab_library.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const csvUrl =
    selectedProjectId === "all"
      ? "/api/mollab/compounds/export.csv"
      : `/api/mollab/compounds/export.csv?project_id=${selectedProjectId}`;

  return (
    <div data-tour="library-panel" className="space-y-4">
      <PageTabBar
        ariaLabel="Library and Data Hub tabs"
        activeId={subView}
        onChange={setSubView}
        tabs={[
          {
            id: "library",
            label: "Library & Memory",
            icon: <Database className="w-3.5 h-3.5" />,
            badge: compounds.length > 0 ? compounds.length : null,
          },
          {
            id: "harvest",
            label: "Public Harvest",
            icon: <Globe className="w-3.5 h-3.5" />,
          },
          {
            id: "datasets",
            label: "Datasets",
            icon: <Layers className="w-3.5 h-3.5" />,
            badge: customDatasets.length > 0 ? customDatasets.length : null,
          },
          {
            id: "iuclid",
            label: "IUCLID (.i6z)",
            icon: <FileArchive className="w-3.5 h-3.5" />,
          },
          {
            id: "alerts",
            label: "SMARTS Alerts",
            icon: <ShieldAlert className="w-3.5 h-3.5" />,
            badge: customAlerts.length > 0 ? customAlerts.length : null,
          },
        ]}
        rightSlot={
          <span className="text-[11px] text-slate-400">
            {subView === "iuclid"
              ? "IUCLID 6 (.i6z) OHT XML dossiers & Klimisch provenance"
              : subView === "harvest"
              ? "On-demand ChEMBL & PubChem curated & custom harvesting"
              : subView === "datasets"
              ? "Zenodo/CSV/SDF screening pools & featurizers"
              : subView === "alerts"
              ? "Custom SMARTS run in Profiler, Discovery & Agent"
              : "Saved compounds & Semantic Lab Memory"}
          </span>
        }
      />

      {subView === "iuclid" ? (
        <IuclidImportPanel onOpenProfiler={onOpenProfiler} />
      ) : subView === "harvest" ? (
        <PublicHarvestPanel
          projects={projects}
          activeProjectId={activeProjectId}
          onOpenProfiler={onOpenProfiler}
          onOpenPbpk={onOpenPbpk}
          onOpenDocking={onOpenDocking}
          onSendToCompare={onSendProjectToCompare}
          onOpenLibraryProject={(pid) => {
            setSelectedProjectId(pid);
            onSelectProjectId?.(pid);
            setSubView("library");
          }}
          onOpenDatasetsTab={() => setSubView("datasets")}
          onImported={({ savedProject, projectId, savedDataset }) => {
            if (savedProject) {
              onProjectsChanged();
              if (typeof projectId === "number") {
                setSelectedProjectId(projectId);
                onSelectProjectId?.(projectId);
              }
              void loadCompounds();
            }
            if (savedDataset) {
              void loadCustomDatasets();
            }
          }}
        />
      ) : subView === "datasets" ? (
        <div className="space-y-4 text-xs">
          {IS_STANDALONE && (
            <div className="bg-amber-950/30 border border-amber-500/35 text-amber-200 rounded-xl px-4 py-3">
              External dataset ingestion and Zenodo syncing require a live MolLab server. Switch out of portable mode to ingest new resources.
            </div>
          )}
          {dsErr && (
            <div className="bg-rose-950/40 border border-rose-500/40 text-rose-200 rounded-xl px-4 py-2.5">
              {dsErr}
            </div>
          )}
          {dsMsg && (
            <div className="bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 rounded-xl px-4 py-2.5">
              {dsMsg}
            </div>
          )}

          {/* Curated External Literature Connectors */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-cyan-300 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <Globe className="w-4 h-4" />
                Curated External Literature Connectors (On-Demand Local Sync)
              </div>
              <button
                type="button"
                onClick={() => void loadCustomDatasets()}
                disabled={datasetsLoading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px]"
              >
                <RefreshCw className={`w-3 h-3 ${datasetsLoading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3">
              {curatedCatalog.map((item) => (
                <div
                  key={item.catalog_key}
                  className="bg-slate-900/65 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="space-y-1.5 flex-1 min-w-[260px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-100 text-sm">{item.name}</span>
                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200 text-[10px] font-semibold">
                        {item.kind}
                      </span>
                      {item.installed ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold">
                          Synced · {item.row_count.toLocaleString()} mols · {item.descriptor_count} descs
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 text-[10px]">
                          Not synced locally
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{item.description}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[10.5px] text-slate-400">
                      {item.paper_doi && (
                        <a
                          href={item.paper_url || `https://doi.org/${item.paper_doi}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                        >
                          Paper DOI: {item.paper_doi} <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {item.doi && (
                        <a
                          href={item.source_url || `https://doi.org/${item.doi}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
                        >
                          Zenodo: {item.doi} <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {item.license && <span>License: {item.license}</span>}
                    </div>
                    {item.installed && item.metadata && (
                      <div className="text-[10.5px] text-violet-200/90">
                        PCA Latent Space: {item.metadata.pca_n_components ?? "?"} dims (
                        {item.metadata.pca_explained_variance_sum != null
                          ? `${(Number(item.metadata.pca_explained_variance_sum) * 100).toFixed(1)}% var`
                          : "variance N/A"}
                        )
                        {item.metadata.student_r2_cv != null &&
                          ` · Student RDKit→PCA R²=${item.metadata.student_r2_cv}`}
                        {` · Registered featurizer: distilled:${item.slug}`}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={syncingCatalogKey !== null || IS_STANDALONE}
                      onClick={() => void handleSyncCatalogDataset(item.catalog_key)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {syncingCatalogKey === item.catalog_key
                        ? `Syncing & Fitting PCA (${formatElapsed(catalogSyncElapsed)})...`
                        : item.installed
                        ? "Re-Sync from Zenodo"
                        : "Sync from Zenodo"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Two-column Importer: File/Paste CSV-TSV-SDF vs Generic Zenodo DOI Fetch */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleImportDataset}
              className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3"
            >
              <div className="font-semibold text-emerald-300 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <Upload className="w-4 h-4" />
                Bring Your Own Dataset (CSV / TSV / SDF / SMI / .tgz)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.smi,.sdf,.gz,.tgz"
                  onChange={(e) => {
                    setDsFile(e.target.files?.[0] ?? null);
                    setDsPreview(null);
                  }}
                  className="sm:col-span-8 text-[11px] text-slate-300 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:bg-slate-800 file:text-slate-200"
                />
                <button
                  type="button"
                  disabled={dsPreviewBusy || IS_STANDALONE}
                  onClick={() => void handlePreviewDataset()}
                  className="sm:col-span-4 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold disabled:opacity-50"
                >
                  {dsPreviewBusy ? "Inspecting..." : "Preview Columns"}
                </button>
              </div>
              <textarea
                rows={3}
                value={dsRawText}
                onChange={(e) => setDsRawText(e.target.value)}
                placeholder={"Or paste CSV/TSV rows with header, e.g.:\nsmiles,name,pchembl\nO=C(O)COc1ccc(Cl)cc1Cl,2_4_D,6.2"}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-[10.5px] text-emerald-200"
              />
              {dsPreview && (
                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-2 text-[10.5px]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-cyan-200">
                    <span>
                      Detected <strong>{dsPreview.format.toUpperCase()}</strong> ({dsPreview.delimiter}) · ~
                      {dsPreview.estimated_rows.toLocaleString()} rows · {dsPreview.total_columns} cols
                    </span>
                    <span className="text-violet-300">
                      Numeric descriptor cols: {dsPreview.numeric_descriptor_count}
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-28">
                    <table className="w-full text-left border-collapse text-[10px]">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          {dsPreview.columns.slice(0, 6).map((c) => (
                            <th key={c} className="py-1 pr-2 font-mono">{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {dsPreview.sample_rows.slice(0, 3).map((row, idx) => (
                          <tr key={idx} className="border-b border-slate-900 text-slate-300">
                            {dsPreview.columns.slice(0, 6).map((c) => (
                              <td key={c} className="py-0.5 pr-2 font-mono truncate max-w-[140px]">
                                {row[c]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={dsName}
                  onChange={(e) => setDsName(e.target.value)}
                  placeholder="Dataset Name (e.g. Custom HPPD Assay Set)"
                  className="sm:col-span-6 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                />
                <select
                  value={dsKind}
                  onChange={(e) => setDsKind(e.target.value)}
                  className="sm:col-span-6 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                >
                  <option value="auto">Auto-detect Role</option>
                  <option value="labeled_endpoint">Labeled QSAR / Tox Endpoint</option>
                  <option value="screening_library">Screening Library Pool</option>
                  <option value="descriptor_space">Descriptor Space (PCA + Student Distill)</option>
                </select>
                <input
                  type="text"
                  value={dsSmilesCol}
                  onChange={(e) => setDsSmilesCol(e.target.value)}
                  placeholder="SMILES col (auto)"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-slate-200"
                />
                <input
                  type="text"
                  value={dsNameCol}
                  onChange={(e) => setDsNameCol(e.target.value)}
                  placeholder="Name col (auto)"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-slate-200"
                />
                <input
                  type="text"
                  value={dsTargetCol}
                  onChange={(e) => setDsTargetCol(e.target.value)}
                  placeholder="Target col (optional)"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-slate-200"
                />
                <input
                  type="text"
                  value={dsDoi}
                  onChange={(e) => setDsDoi(e.target.value)}
                  placeholder="DOI / Citation (optional)"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                />
                <input
                  type="text"
                  value={dsLicense}
                  onChange={(e) => setDsLicense(e.target.value)}
                  placeholder="License (e.g. CC-BY-4.0)"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                />
                <input
                  type="number"
                  min={10}
                  max={100000}
                  value={dsMaxRows}
                  onChange={(e) => setDsMaxRows(Number(e.target.value) || 50000)}
                  placeholder="Max rows"
                  className="sm:col-span-4 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dsIncludeDescriptors}
                    onChange={(e) => setDsIncludeDescriptors(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  <span>Index numeric descriptor columns (PCA + distilled student featurizer)</span>
                </label>
                <button
                  type="submit"
                  disabled={dsImportBusy || IS_STANDALONE}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  {dsImportBusy ? `Indexing (${formatElapsed(dsImportElapsed)})...` : "Import & Index Dataset"}
                </button>
              </div>
            </form>

            {/* Generic Zenodo DOI / URL Importer */}
            <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="font-semibold text-violet-300 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <Globe className="w-4 h-4" />
                Import Any Zenodo Dataset by DOI or Record ID
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={zenodoInput}
                  onChange={(e) => setZenodoInput(e.target.value)}
                  placeholder="e.g. 10.5281/zenodo.21103707 or zenodo.org/records/..."
                  className="flex-1 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100"
                />
                <button
                  type="button"
                  disabled={zenodoInspectBusy || IS_STANDALONE}
                  onClick={() => void handleInspectZenodo()}
                  className="px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold disabled:opacity-50"
                >
                  {zenodoInspectBusy ? "Inspecting..." : "Inspect"}
                </button>
              </div>
              {zenodoInfo && (
                <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-3 space-y-2 text-[11px]">
                  <div className="font-semibold text-slate-100">{zenodoInfo.title}</div>
                  <div className="text-[10.5px] text-slate-400">
                    DOI: {zenodoInfo.doi} · License: {zenodoInfo.license || "Check record"}
                  </div>
                  <select
                    value={zenodoFilename}
                    onChange={(e) => setZenodoFilename(e.target.value)}
                    className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200 font-mono text-[10.5px]"
                  >
                    {zenodoInfo.files.map((f) => (
                      <option key={f.filename} value={f.filename}>
                        {f.filename} ({(f.size_bytes / (1024 * 1024)).toFixed(2)} MB)
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={zenodoDatasetName}
                    onChange={(e) => setZenodoDatasetName(e.target.value)}
                    placeholder="Local dataset display name"
                    className="w-full px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={zenodoTargetCol}
                      onChange={(e) => setZenodoTargetCol(e.target.value)}
                      placeholder="Target col (if labeled)"
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-slate-200"
                    />
                    <input
                      type="text"
                      value={zenodoPaperDoi}
                      onChange={(e) => setZenodoPaperDoi(e.target.value)}
                      placeholder="Paper DOI (optional)"
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 font-mono text-slate-200"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={zenodoImportBusy || IS_STANDALONE}
                    onClick={() => void handleImportZenodo()}
                    className="w-full px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
                  >
                    {zenodoImportBusy
                      ? `Downloading & Indexing (${formatElapsed(dsImportElapsed)})...`
                      : "Download & Index Zenodo Resource"}
                  </button>
                </div>
              )}
              <div className="text-[10.5px] text-slate-400 leading-relaxed">
                Downloaded files and indices are stored strictly inside gitignored <code className="text-slate-300">backend/mollab_data/custom_datasets/</code> so the repo stays lean.
              </div>
            </div>
          </div>

          {/* Installed Datasets Registry & Fast Similarity Search */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="font-semibold text-slate-200 uppercase text-[11px] tracking-wider">
              Installed External &amp; Custom Datasets ({customDatasets.length})
            </div>
            {customDatasets.length === 0 ? (
              <div className="text-slate-500 text-[11px]">
                No custom or synced external datasets installed yet. Sync the curated SMPI-nog ChemDiv 33k connector or upload a CSV/TSV/SDF above.
              </div>
            ) : (
              <div className="space-y-3">
                {customDatasets.map((ds) => {
                  const isSearchingThis = searchDsId === ds.id;
                  return (
                    <div
                      key={ds.id}
                      className="bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-100 text-sm">{ds.name}</span>
                            <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 text-[10px] font-semibold">
                              {ds.kind}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-emerald-300 text-[10px] font-mono">
                              {ds.row_count.toLocaleString()} mols
                            </span>
                            {ds.descriptor_count > 0 && (
                              <span className="px-2 py-0.5 rounded bg-violet-500/15 text-violet-200 text-[10px] font-mono">
                                {ds.descriptor_count} descriptors · PCA {ds.metadata?.pca_n_components ?? 0}D
                              </span>
                            )}
                            {ds.target_col && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 text-[10px] font-mono">
                                target: {ds.target_col}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[10.5px] text-slate-400">
                            <span>Slug: <code className="text-slate-300">{ds.slug}</code></span>
                            {ds.doi && <span>DOI: {ds.doi}</span>}
                            {ds.license && <span>License: {ds.license}</span>}
                            {ds.has_student_projector && (
                              <span className="text-violet-300">
                                Featurizer: <code className="text-violet-200">distilled:{ds.slug}</code>
                                {ds.metadata?.student_r2_cv != null && ` (R²=${ds.metadata.student_r2_cv})`}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSearchDsId(isSearchingThis ? null : ds.id);
                              setSearchRes(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                          >
                            <Search className="w-3.5 h-3.5" />
                            {isSearchingThis ? "Hide Search" : "Search Similar"}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void mollabApi.deleteCustomDataset(ds.id).then(() => {
                                if (searchDsId === ds.id) {
                                  setSearchDsId(null);
                                  setSearchRes(null);
                                }
                                return loadCustomDatasets();
                              })
                            }
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-800 text-slate-400 hover:text-rose-300"
                            title="Delete dataset and local index"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isSearchingThis && (
                        <div className="bg-slate-950/75 border border-slate-800 rounded-lg p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={searchQuerySmiles}
                              onChange={(e) => setSearchQuerySmiles(e.target.value)}
                              placeholder="Query SMILES..."
                              className="flex-1 min-w-[220px] px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-cyan-200"
                            />
                            <select
                              value={searchMode}
                              onChange={(e) =>
                                setSearchMode(e.target.value as "hybrid" | "tanimoto" | "descriptor_space")
                              }
                              className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-[11px]"
                            >
                              <option value="hybrid">Hybrid (Morgan + Latent Space)</option>
                              <option value="tanimoto">Morgan-2 Tanimoto Only</option>
                              {ds.has_descriptor_space && (
                                <option value="descriptor_space">Distilled Descriptor Space Only</option>
                              )}
                            </select>
                            <button
                              type="button"
                              disabled={searchBusy}
                              onClick={() => void handleSearchDataset(ds.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold disabled:opacity-50"
                            >
                              {searchBusy ? "Searching..." : "Find Nearest Neighbors"}
                            </button>
                          </div>

                          {searchRes && searchRes.dataset_id === ds.id && (
                            <div className="space-y-2">
                              <div className="text-[10.5px] text-slate-400">
                                Searched {searchRes.searched_rows.toLocaleString()} structures (mode:{" "}
                                <strong className="text-cyan-200">{searchRes.mode_used}</strong>) · Query:{" "}
                                <code className="text-slate-300">{searchRes.query_canonical_smiles}</code>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
                                {searchRes.hits.map((h, i) => (
                                  <div
                                    key={`${h.canonical_smiles}-${i}`}
                                    className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 space-y-1.5 flex flex-col justify-between"
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-1 text-[10.5px]">
                                        <span className="font-semibold text-slate-200 truncate">{h.name}</span>
                                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">
                                          {h.combined_score.toFixed(3)}
                                        </span>
                                      </div>
                                      {h.svg && (
                                        <div
                                          className="mol-svg-dark border border-slate-700 rounded my-1.5 flex items-center justify-center overflow-hidden"
                                          dangerouslySetInnerHTML={{ __html: h.svg }}
                                        />
                                      )}
                                      <div className="text-[10px] text-slate-400 flex flex-wrap gap-2">
                                        <span>Tan: <strong className="text-cyan-200">{h.tanimoto}</strong></span>
                                        {h.descriptor_sim != null && (
                                          <span>Desc: <strong className="text-violet-200">{h.descriptor_sim}</strong></span>
                                        )}
                                        {h.target_value && (
                                          <span>Target: <strong className="text-amber-200">{h.target_value}</strong></span>
                                        )}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfiler(h.canonical_smiles, h.name)}
                                      className="w-full py-1 rounded bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-500/40 text-emerald-200 text-[10.5px] font-semibold"
                                    >
                                      Open in Profiler
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : subView === "alerts" ? (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleCreateCustomAlert}
              className="lg:col-span-7 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3"
            >
              <div className="font-semibold text-rose-300 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                Create Custom SMARTS Rule
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                <span className="text-slate-400 font-semibold mr-0.5">Quick-Try Templates:</span>
                {[...SMARTS_STARTER_TEMPLATES]
                  .sort((a, b) => {
                    const isAgro = domainProfile.startsWith("agro_");
                    const score = (d: SmartsStarterTemplate["domain"]) =>
                      d === (isAgro ? "agro" : "pharma") ? 0 : d === "all" ? 1 : 2;
                    return score(a.domain) - score(b.domain);
                  })
                  .map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => handleApplySmartsTemplate(tpl)}
                    title={`${tpl.name} (${tpl.smarts})`}
                    className={`px-2 py-0.5 rounded-md border transition font-medium ${
                      alertSmarts === tpl.smarts
                        ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                        : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-white"
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  value={alertName}
                  onChange={(e) => setAlertName(e.target.value)}
                  placeholder="Rule Name (e.g. Polyfluoroalkyl PFAS >= C2)"
                  className="sm:col-span-6 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                />
                <select
                  value={alertSeverity}
                  onChange={(e) => setAlertSeverity(e.target.value as any)}
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-amber-200"
                >
                  <option value="high">High (Blocker)</option>
                  <option value="medium">Medium (Caution)</option>
                  <option value="info">Info (Monitor)</option>
                </select>
                <select
                  value={alertDomain}
                  onChange={(e) => setAlertDomain(e.target.value as any)}
                  className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-cyan-200"
                >
                  <option value="all">Domain: All</option>
                  <option value="pharma">Pharma Only</option>
                  <option value="agro">Agro Only</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={alertSmarts}
                onChange={(e) => setAlertSmarts(e.target.value)}
                placeholder="RDKit SMARTS pattern (e.g. [CX4](F)(F)[CX4](F)(F) or [c][N+](=O)[O-])"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-emerald-200"
              />
              <input
                type="text"
                value={alertRemediation}
                onChange={(e) => setAlertRemediation(e.target.value)}
                placeholder="Optional remediation / bioisostere note..."
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={testSmiles}
                  onChange={(e) => setTestSmiles(e.target.value)}
                  placeholder="Test SMILES for live substructure preview..."
                  className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-cyan-200"
                />
                <button
                  type="button"
                  disabled={alertBusy}
                  onClick={() => void handleTestSmarts()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 font-semibold"
                >
                  Test SMARTS Live
                </button>
                <button
                  type="submit"
                  disabled={alertBusy}
                  className="px-4 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold"
                >
                  Save Rule
                </button>
              </div>
              {alertErr && (
                <div className="p-2 rounded bg-rose-500/10 border border-rose-500/35 text-rose-300">
                  {alertErr}
                </div>
              )}
            </form>

            {/* Live SMARTS Test Preview */}
            <div className="lg:col-span-5 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-cyan-300 uppercase text-[11px] tracking-wider">
                  Live SMARTS Substructure Preview
                </span>
                {testScreenRes && (
                  <span className="text-[11px] text-slate-300">
                    Draft matches:{" "}
                    <strong className={testScreenRes.test_smarts_match_count > 0 ? "text-rose-300" : "text-emerald-300"}>
                      {testScreenRes.test_smarts_match_count}
                    </strong>{" "}
                    · Total alerts: <strong>{testScreenRes.alerts.length}</strong>
                  </span>
                )}
              </div>
              {testScreenRes ? (
                <div
                  className="rounded-lg mol-svg-dark p-2 border border-slate-700 flex items-center justify-center [&>svg]:max-h-44"
                  dangerouslySetInnerHTML={{
                    __html: testScreenRes.test_smarts_svg || testScreenRes.svg_alerts,
                  }}
                />
              ) : (
                <div className="h-44 rounded-lg bg-slate-900/50 border border-slate-800 flex items-center justify-center text-slate-500 text-center p-4">
                  <span>
                    Enter a SMARTS pattern + Test SMILES and click{" "}
                    <strong className="text-slate-300">Test SMARTS Live</strong> to verify atom matching.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Saved Custom Alerts Table */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="font-semibold text-slate-200 uppercase text-[11px] tracking-wider">
              Saved Custom SMARTS Rules ({customAlerts.length})
            </div>
            {customAlerts.length === 0 ? (
              <div className="text-slate-500 py-6 text-center">
                No custom SMARTS alerts yet. Built-in PAINS, Brenk, ICH M7, Reactive/DILI, and Agro/PFAS suites are already active.
              </div>
            ) : (
              <div className="space-y-1.5">
                {customAlerts.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2"
                  >
                    <div className="space-y-0.5 min-w-[240px]">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-100">{rule.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-semibold ${
                            rule.severity === "high"
                              ? "bg-rose-500/20 text-rose-200 border border-rose-500/35"
                              : rule.severity === "medium"
                              ? "bg-amber-500/20 text-amber-200 border border-amber-500/35"
                              : "bg-cyan-500/20 text-cyan-200 border border-cyan-500/35"
                          }`}
                        >
                          {rule.severity}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] text-cyan-200">
                          {rule.domain}
                        </span>
                      </div>
                      <div className="font-mono text-[10.5px] text-emerald-300">{rule.smarts}</div>
                      {rule.remediation && (
                        <div className="text-[10.5px] text-slate-400">Fix: {rule.remediation}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const matchedTpl = SMARTS_STARTER_TEMPLATES.find(
                            (t) => t.smarts === rule.smarts || t.name === rule.name
                          );
                          const smi = matchedTpl?.testSmiles || testSmiles;
                          const dom = (rule.domain === "pharma" || rule.domain === "agro" ? rule.domain : "all") as
                            | "all"
                            | "pharma"
                            | "agro";
                          setAlertName(rule.name);
                          setAlertSmarts(rule.smarts);
                          setAlertSeverity(
                            (rule.severity === "high" || rule.severity === "info" ? rule.severity : "medium") as
                              | "high"
                              | "medium"
                              | "info"
                          );
                          setAlertDomain(dom);
                          setAlertRemediation(rule.remediation || "");
                          if (matchedTpl) setTestSmiles(matchedTpl.testSmiles);
                          void handleTestSmarts(smi, rule.smarts, dom);
                        }}
                        className="px-2.5 py-1 rounded text-[10.5px] font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 transition"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void mollabApi
                            .updateCustomAlert(rule.id, { enabled: !rule.enabled })
                            .then(loadCustomAlerts)
                        }
                        className={`px-2.5 py-1 rounded text-[10.5px] font-semibold border ${
                          rule.enabled
                            ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                            : "bg-slate-800 border-slate-700 text-slate-400"
                        }`}
                      >
                        {rule.enabled ? "Enabled" : "Disabled"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void mollabApi.deleteCustomAlert(rule.id).then(loadCustomAlerts)}
                        className="p-1.5 rounded bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
      {/* Project Bar */}
      <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300 mr-1">
              <Database className="w-4 h-4 text-emerald-400" />
              Projects:
            </span>
            <button
              type="button"
              aria-pressed={selectedProjectId === "all"}
              onClick={() => setSelectedProjectId("all")}
              className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                selectedProjectId === "all"
                  ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                  : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
              }`}
            >
              All ({projects.reduce((acc, p) => acc + p.compound_count, 0)})
            </button>
            {projects.map((p) => (
              <div key={p.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={selectedProjectId === p.id}
                  onClick={() => {
                    setSelectedProjectId(p.id);
                    onSelectProjectId?.(p.id);
                  }}
                  className={`px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                    selectedProjectId === p.id
                      ? "bg-emerald-500/20 border-emerald-500/45 text-emerald-200"
                      : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {p.name} ({p.compound_count})
                </button>
                {projects.length > 1 && selectedProjectId === p.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteProject(p.id)}
                    title={`Delete ${p.name}`}
                    className="p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewProj((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
            >
              <FolderPlus className="w-3.5 h-3.5 text-emerald-400" />
              New Project
            </button>
            {compounds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSendProjectToCompare(
                      compounds.slice(0, 50).map((c) => ({
                        name: c.name,
                        smiles: c.canonical_smiles,
                      }))
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-semibold"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  Compare All
                </button>
                {IS_STANDALONE ? (
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                ) : (
                  <a
                    href={csvUrl}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </a>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setErr(null);
                    try {
                      await mollabApi.downloadSdf(
                        compounds.slice(0, 50).map((c) => ({
                          name: c.name,
                          smiles: c.canonical_smiles,
                        }))
                      );
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : "3D SDF export failed");
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  3D SDF
                </button>
              </>
            )}
          </div>
        </div>

        {showNewProj && (
          <form onSubmit={handleCreateProject} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
            <input
              type="text"
              required
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="Project / Series name"
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <input
              type="text"
              value={newProjTarget}
              onChange={(e) => setNewProjTarget(e.target.value)}
              placeholder="Target (e.g. KRAS G12D, EGFR)"
              className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
            >
              Create Project
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter saved compounds by name, SMILES, or notes..."
              className="w-full sm:w-96 pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {memStatus && (
              <span className="text-[11px] text-slate-400 inline-flex flex-wrap items-center gap-1.5">
                <span>
                  Memory Index:{" "}
                  <strong className="text-violet-300">
                    {memStatus.indexed_compounds}/{memStatus.total_compounds}
                  </strong>{" "}
                  cmpds · {memStatus.indexed_notes ?? 0}/{memStatus.total_notes ?? 0} notes ·{" "}
                  {memStatus.indexed_reports}/{memStatus.total_reports} dossiers
                </span>
                {memStatus.needs_reindex && (
                  <span
                    title={`${memStatus.stale_model_count || 0} indexed vectors belong to a different embedding model. Click Sync Memory to re-embed.`}
                    className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/45 text-amber-200 text-[10px] font-semibold"
                  >
                    Re-index needed
                  </span>
                )}
              </span>
            )}
            <button
              type="button"
              disabled={memSyncLoading}
              onClick={() => void handleSyncMemory()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${memSyncLoading ? "animate-spin" : ""}`} />
              {memSyncLoading ? `Indexing... (${formatElapsed(memSyncElapsed)})` : "Sync Memory"}
            </button>
            <button
              type="button"
              onClick={() => setMemMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold whitespace-nowrap ${
                memMode
                  ? "bg-violet-500/20 border-violet-500/45 text-violet-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-violet-300"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              {memStatus?.model
                ? `Semantic Memory (${memStatus.model.replace(/^ollama:/, "")})`
                : "Semantic Memory"}
            </button>
          </div>
        </div>

        {memMode && (
          <form onSubmit={handleSearchMemory} className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMemSearchKind("semantic")}
                  className={`px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                    memSearchKind === "semantic"
                      ? "bg-violet-500/20 text-violet-200 border border-violet-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  Semantic Recall
                </button>
                <button
                  type="button"
                  onClick={() => setMemSearchKind("scaffold_hop")}
                  title="Find molecules with high biomedical embedding similarity and LOW RDKit chemical Tanimoto similarity"
                  className={`px-2.5 py-1 rounded-md font-semibold transition whitespace-nowrap ${
                    memSearchKind === "scaffold_hop"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  Bio Scaffold-Hop
                </button>
              </div>
              {memSearchKind === "scaffold_hop" && compounds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMemAnchorSmiles(compounds[0].canonical_smiles);
                    if (!memQuery.trim()) setMemQuery(compounds[0].name);
                  }}
                  className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 text-[10.5px] font-medium whitespace-nowrap"
                >
                  Use First Visible ({compounds[0].name})
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {memSearchKind === "scaffold_hop" && (
                <input
                  type="text"
                  value={memAnchorSmiles}
                  onChange={(e) => setMemAnchorSmiles(e.target.value)}
                  placeholder="Anchor SMILES (e.g. CC(C)Cc1ccc(C(C)C(=O)O)cc1)..."
                  aria-label="Anchor SMILES for Bio Scaffold-Hop"
                  className="flex-1 min-w-[240px] px-3 py-1.5 rounded-lg bg-slate-900 border border-emerald-500/40 text-emerald-200 font-mono text-[11px]"
                />
              )}
              <input
                type="text"
                value={memQuery}
                onChange={(e) => setMemQuery(e.target.value)}
                placeholder={
                  memSearchKind === "scaffold_hop"
                    ? "Optional biology focus (e.g. 'low hERG COX-2 anti-inflammatory')..."
                    : "Ask semantic memory (e.g. 'high BBB penetration low hERG oral NSAID' or paste SMILES)..."
                }
                className="flex-1 min-w-[260px] px-3 py-1.5 rounded-lg bg-slate-900 border border-violet-500/40 text-slate-100"
              />
              <button
                type="submit"
                disabled={memLoading}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg font-semibold disabled:opacity-50 whitespace-nowrap ${
                  memSearchKind === "scaffold_hop"
                    ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                    : "bg-violet-500 hover:bg-violet-400 text-slate-950"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {memLoading
                  ? `Searching Vectors... (${formatElapsed(memElapsed)})`
                  : memSearchKind === "scaffold_hop"
                  ? "Find Scaffold Hops"
                  : "Semantic Recall"}
              </button>
            </div>
          </form>
        )}

        {memMode && memRes && (
          <div className="bg-slate-900/60 border border-violet-500/35 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-violet-200">
                {memRes.mode === "scaffold_hop" ? "Bio Scaffold-Hop Hits" : "Top Semantic Recall Hits"} (
                {memRes.hits.length} / {memRes.total_indexed} indexed · {memRes.model} {memRes.dimensions}d)
              </span>
              <button
                type="button"
                onClick={() => setMemRes(null)}
                className="text-slate-400 hover:text-slate-200"
              >
                Clear
              </button>
            </div>
            {memRes.hits.length === 0 ? (
              <div className="text-slate-400 text-xs">
                No indexed matches yet — save compounds/notes and click Sync Memory first.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {memRes.hits.map((h) => (
                  <div
                    key={`${h.entity_type}-${h.entity_id}`}
                    className="bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      {h.svg && (
                        <div
                          className="mol-svg-dark h-24 w-full rounded border border-slate-800 p-1 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                          dangerouslySetInnerHTML={{ __html: h.svg }}
                        />
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-100 truncate">{h.title}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[9.5px] shrink-0">
                          {h.entity_type === "notebook_entry"
                            ? "Lab Note"
                            : h.entity_type === "deep_research"
                            ? "Dossier"
                            : "Compound"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 font-mono tabular-nums">
                          Bio {(h.similarity * 100).toFixed(1)}%
                        </span>
                        {h.chem_tanimoto != null && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 font-mono tabular-nums">
                            Chem {(h.chem_tanimoto * 100).toFixed(0)}%
                          </span>
                        )}
                        {h.hop_badge && (
                          <span
                            className={`px-1.5 py-0.5 rounded font-semibold ${
                              h.hop_badge === "Scaffold Hop"
                                ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-200"
                                : h.hop_badge === "Close Analog"
                                ? "bg-amber-500/20 border border-amber-500/40 text-amber-200"
                                : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {h.hop_badge}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 line-clamp-2">{h.snippet}</div>
                    </div>
                    {h.canonical_smiles && (
                      <div className="flex gap-1.5 pt-1 border-t border-slate-800/70">
                        <button
                          type="button"
                          onClick={() => onOpenProfiler(h.canonical_smiles, h.title)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-medium"
                        >
                          Open Profiler
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
            {err}
          </div>
        )}
      </div>

      {/* ChEMBL Target & Nearest Analog Inspector Drawer */}
      {targetInspectName && (
        <div className="bg-[#0d1424] border border-cyan-500/40 rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-cyan-200">
              <Network className="w-4 h-4" />
              <span>ChEMBL Targets &amp; Closest Known Bioactives for {targetInspectName}</span>
            </div>
            <button
              type="button"
              onClick={() => setTargetInspectName(null)}
              className="px-2 py-1 rounded bg-slate-800 text-slate-300"
            >
              Close
            </button>
          </div>
          {targetLoading ? (
            <div className="text-slate-400 py-4">
              Querying ChEMBL structural neighbors &amp; experimental assays... ({formatElapsed(targetElapsed)})
            </div>
          ) : targetErr ? (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300">
              {targetErr}
            </div>
          ) : targetRa && targetRa.analogs.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {targetRa.analogs.map((a, idx) => (
                <div key={`${a.source}-${a.external_id}-${idx}`} className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-100 truncate">{a.name}</span>
                    <InfoTooltip term="tanimoto">
                      <span className="font-mono text-[10px] text-emerald-300">
                        {(a.morgan_tanimoto * 100).toFixed(0)}% sim
                      </span>
                    </InfoTooltip>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {a.external_id} {a.max_phase != null ? `· Phase ${a.max_phase}` : ""}
                  </div>
                  {a.activities.slice(0, 3).map((act, idx) => (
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
                      — {act.target_name}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-slate-400">No close ChEMBL experimental bioactives found above threshold.</div>
          )}
        </div>
      )}

      {/* Compound Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {compounds.map((c) => {
          const pbpk = c.pbpk_summary || {};
          return (
            <div
              key={c.id}
              className="bg-[#0d1424] border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between gap-3 text-xs"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100 truncate">{c.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {c.project_name} · {c.formula}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCompound(c.id)}
                    title="Delete compound"
                    className="p-1 text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {c.svg && (
                  <div
                    className="rounded-lg mol-svg-dark p-1.5 border border-slate-700 flex items-center justify-center overflow-hidden [&>svg]:max-h-36"
                    dangerouslySetInnerHTML={{ __html: c.svg }}
                  />
                )}

                <div className="flex flex-wrap gap-1.5 text-[10px] tabular-nums">
                  <InfoTooltip term="mw">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      MW {c.mw}
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="clogp">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      cLogP {c.clogp}
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="tpsa">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                      TPSA {c.tpsa}
                    </span>
                  </InfoTooltip>
                  <InfoTooltip term="qed">
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300">
                      QED {c.qed}
                    </span>
                  </InfoTooltip>
                  {pbpk.bioavailability_pct != null && (
                    <InfoTooltip term="bioavailability">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300">
                        F {pbpk.bioavailability_pct}%
                      </span>
                    </InfoTooltip>
                  )}
                </div>

                {(c.tags.length > 0 ||
                  c.experimental?.ic50_nm ||
                  c.experimental?.sol_um ||
                  c.experimental?.clint ||
                  c.experimental?.hplc_purity_pct != null ||
                  c.experimental?.ir_cosine_match_pct != null ||
                  c.experimental?.atom_economy_pct != null ||
                  c.experimental?.synthesis_reaction ||
                  c.experimental?.pka_measured != null ||
                  c.experimental?.km_um != null) && (
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {c.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200"
                      >
                        #{tag}
                      </span>
                    ))}
                    {c.experimental?.ic50_nm && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200">
                        IC50{" "}
                        {/[a-zA-Z]/.test(String(c.experimental.ic50_nm))
                          ? c.experimental.ic50_nm
                          : `${c.experimental.ic50_nm} nM`}
                      </span>
                    )}
                    {c.experimental?.sol_um && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200">
                        Sol{" "}
                        {/[a-zA-Z]/.test(String(c.experimental.sol_um))
                          ? c.experimental.sol_um
                          : `${c.experimental.sol_um} uM`}
                      </span>
                    )}
                    {c.experimental?.clint && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                        CLint {c.experimental.clint}
                      </span>
                    )}
                    {c.experimental?.hplc_purity_pct != null && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/35 text-cyan-200">
                        HPLC {c.experimental.hplc_purity_pct}%
                      </span>
                    )}
                    {c.experimental?.ir_cosine_match_pct != null && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                        IR Match {c.experimental.ir_cosine_match_pct}%
                      </span>
                    )}
                    {c.experimental?.atom_economy_pct != null && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                        AE {c.experimental.atom_economy_pct}%
                      </span>
                    )}
                    {c.experimental?.synthesis_reaction && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200">
                        Via {String(c.experimental.synthesis_reaction)}
                      </span>
                    )}
                    {c.experimental?.pka_measured != null && (
                      <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200">
                        pKa {c.experimental.pka_measured}
                      </span>
                    )}
                    {c.experimental?.km_um != null && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-200">
                        Km {c.experimental.km_um} uM
                      </span>
                    )}
                  </div>
                )}

                {editingMetaId === c.id ? (
                  <div className="bg-slate-900/90 border border-slate-700 rounded-lg p-2 space-y-1.5 text-[11px]">
                    <input
                      type="text"
                      value={tagsDraft}
                      onChange={(e) => setTagsDraft(e.target.value)}
                      placeholder="Tags (comma-separated, e.g. lead, oral)"
                      className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    />
                    <div className="grid grid-cols-3 gap-1">
                      <input
                        type="text"
                        value={expIc50Draft}
                        onChange={(e) => setExpIc50Draft(e.target.value)}
                        placeholder="IC50 nM"
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                      <input
                        type="text"
                        value={expSolDraft}
                        onChange={(e) => setExpSolDraft(e.target.value)}
                        placeholder="Sol uM"
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                      <input
                        type="text"
                        value={expClDraft}
                        onChange={(e) => setExpClDraft(e.target.value)}
                        placeholder="CLint"
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingMetaId(null)}
                        className="px-2 py-0.5 rounded bg-slate-800 text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveMeta(c.id)}
                        className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMetaId(c.id);
                      setTagsDraft(c.tags.join(", "));
                      setExpIc50Draft(String(c.experimental?.ic50_nm ?? ""));
                      setExpSolDraft(String(c.experimental?.sol_um ?? ""));
                      setExpClDraft(String(c.experimental?.clint ?? ""));
                    }}
                    className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 hover:text-cyan-300"
                  >
                    <Tag className="w-3 h-3" />
                    {c.tags.length > 0 ||
                    c.experimental?.ic50_nm ||
                    c.experimental?.sol_um ||
                    c.experimental?.clint
                      ? "Edit tags & lab assays"
                      : "+ Add tags / lab assay values"}
                  </button>
                )}

                {editingNotesId === c.id ? (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      className="flex-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-100 text-[11px]"
                      placeholder="SAR notes..."
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveNotes(c.id)}
                      className="px-2 py-1 rounded bg-emerald-500 text-slate-950 font-semibold text-[11px]"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNotesId(c.id);
                      setNotesDraft(c.notes || "");
                    }}
                    className="w-full text-left text-[11px] text-slate-400 hover:text-slate-200 truncate"
                  >
                    {c.notes ? c.notes : "+ Add lab / SAR notes..."}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenProfiler(c.canonical_smiles, c.name)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold"
                >
                  <FlaskConical className="w-3 h-3" />
                  Profile
                </button>
                <button
                  type="button"
                  onClick={() => onOpenPbpk(c.canonical_smiles, c.name)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                >
                  <Activity className="w-3 h-3" />
                  PBPK
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDocking(c.canonical_smiles, c.name)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-[11px] font-semibold"
                >
                  <Box className="w-3 h-3" />
                  3D
                </button>
                <button
                  type="button"
                  onClick={() => void handleInspectTargets(c)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px]"
                >
                  <Network className="w-3 h-3" />
                  ChEMBL
                </button>
              </div>
              {(onOpenSpectra || onOpenPhysOrg || onOpenReactions || onOpenBench) && (
                <div className="grid grid-cols-4 gap-1.5">
                  {onOpenSpectra && (
                    <button
                      type="button"
                      onClick={() => onOpenSpectra(c.canonical_smiles, c.name)}
                      className="inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg bg-slate-900 hover:bg-cyan-500/15 border border-slate-800 hover:border-cyan-500/40 text-cyan-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <Waves className="w-3 h-3 shrink-0" />
                      <span>Spectra</span>
                    </button>
                  )}
                  {onOpenPhysOrg && (
                    <button
                      type="button"
                      onClick={() => onOpenPhysOrg(c.canonical_smiles, c.name)}
                      className="inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg bg-slate-900 hover:bg-violet-500/15 border border-slate-800 hover:border-violet-500/40 text-violet-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <Orbit className="w-3 h-3 shrink-0" />
                      <span>3D Lab</span>
                    </button>
                  )}
                  {onOpenReactions && (
                    <button
                      type="button"
                      onClick={() => onOpenReactions(c.canonical_smiles, c.name)}
                      className="inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg bg-slate-900 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/40 text-amber-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <Zap className="w-3 h-3 shrink-0" />
                      <span>React</span>
                    </button>
                  )}
                  {onOpenBench && (
                    <button
                      type="button"
                      onClick={() => onOpenBench(c.canonical_smiles, c.name)}
                      className="inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded-lg bg-slate-900 hover:bg-sky-500/15 border border-slate-800 hover:border-sky-500/40 text-sky-200 text-[10.5px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <Scale className="w-3 h-3 shrink-0" />
                      <span>Bench</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!loading && compounds.length === 0 && (
        <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500">
          No compounds saved in this project yet. Profile any SMILES and click Save to store it in <code className="text-slate-300">mollab.db</code>.
        </div>
      )}
        </>
      )}
    </div>
  );
};
